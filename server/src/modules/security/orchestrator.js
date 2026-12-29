const { OPERATION_ENGINES, ENGINE_STATUS, APPROVAL_TTL_MS, DECISIONS } = require('../../config/security');
const {
  Assessment,
  SecurityFinding,
  RiskResult,
  SecurityDecision,
  SecurityEvent,
  Incident,
  ApprovalRequest,
  AuditLog,
} = require('../../database');
const { sha256 } = require('../../utils/hashing');
const logger = require('../../config/logger');

const { inspectPrompt } = require('./prompt/promptSecurityEngine');
const { inspectMemory } = require('./memory/memoryProtectionEngine');
const { inspectRAG } = require('./rag/ragSecurityEngine');
const { inspectBehavior } = require('./behavior/behaviorAnalysisEngine');
const { inspectTool } = require('./tool-verification/toolVerificationEngine');
const { inspectData } = require('./data-protection/dataProtectionEngine');
const { calculateRisk } = require('./risk/riskEngine');
const { resolvePolicy, evaluatePolicy } = require('./policy/policyEngine');
const { makeDecision } = require('./decision/decisionEngine');

const ENGINE_MAP = {
  prompt: inspectPrompt,
  memory: inspectMemory,
  rag: inspectRAG,
  behavior: inspectBehavior,
  tool: inspectTool,
  data: inspectData,
};

function computeBoundRequestHash(context) {
  return sha256({
    organizationId: context.organizationId || null,
    agentId: context.agentId || null,
    projectId: context.projectId || null,
    operationType: context.operationType,
    toolName: context.toolName || null,
    resource: context.resource || null,
    params: context.params || {},
  });
}

/**
 * Checks whether there is a valid, unconsumed, unexpired human approval
 * bound to the exact SHA-256 request hash. Consumes it atomically (replay protection).
 */
async function checkAndConsumeBoundApproval(organizationId, requestHash) {
  if (!organizationId || !requestHash) return null;
  const approval = await ApprovalRequest.findOne({
    where: { organizationId, requestHash, status: 'approved' },
    order: [['updatedAt', 'DESC']],
  });
  if (!approval) return null;
  if (new Date(approval.expiresAt) < new Date()) {
    await approval.update({ status: 'expired' });
    return null;
  }
  // Single-use replay protection
  const [updatedCount] = await ApprovalRequest.update(
    { status: 'consumed', consumedAt: new Date() },
    { where: { id: approval.id, status: 'approved' } }
  );
  return updatedCount === 1 ? approval : null;
}

/**
 * Main Security Inspection Pipeline:
 *   Request -> Policy Lookup -> Applicable Engines -> Findings Aggregator ->
 *   Risk Engine -> Policy Evaluation -> Decision Engine -> Persist & Enforce
 */
async function runSecurityInspection(context, options = {}) {
  const start = Date.now();
  const { persist = true, mode = 'live', checkApproval = true } = options;

  const operationType = context.operationType || 'prompt';
  const requiredEngines = OPERATION_ENGINES[operationType] || ['prompt', 'data', 'behavior'];
  const requestHash = computeBoundRequestHash(context);

  // If the caller holds a valid, bound human approval for this exact operation, honor and consume it once.
  if (checkApproval && persist && context.organizationId) {
    const consumedApproval = await checkAndConsumeBoundApproval(context.organizationId, requestHash);
    if (consumedApproval) {
      await AuditLog.create({
        organizationId: context.organizationId,
        actorType: context.agentId ? 'agent' : 'user',
        actorId: context.agentId || context.userId || null,
        action: 'security.approval.consumed',
        resourceType: operationType,
        resourceId: context.resource || null,
        status: 'allowed',
        details: { approvalId: consumedApproval.id, requestHash },
      });
      return {
        decision: DECISIONS.ALLOW,
        reason: 'Executed under valid single-use human approval.',
        riskScore: consumedApproval.riskScore,
        riskLevel: 'APPROVED',
        confidence: 1,
        findings: [],
        redactions: [],
        requestHash,
        approvalConsumedId: consumedApproval.id,
        latencyMs: Date.now() - start,
      };
    }
  }

  const policy = await resolvePolicy({
    organizationId: context.organizationId,
    agentId: context.agentId,
    projectId: context.projectId,
  });

  // Execute applicable engines concurrently; record NOT_APPLICABLE for non-selected ones.
  const engineResults = await Promise.all(
    Object.entries(ENGINE_MAP).map(async ([engineName, fn]) => {
      if (!requiredEngines.includes(engineName)) {
        return { engine: engineName, status: ENGINE_STATUS.NOT_APPLICABLE, score: null, confidence: null, findings: [] };
      }
      try {
        return await fn({ ...context, operationType });
      } catch (err) {
        logger.error(`Security engine "${engineName}" failed`, { error: err.message });
        return { engine: engineName, status: ENGINE_STATUS.FAILED, score: null, confidence: 0, findings: [], error: err.message };
      }
    })
  );

  const findings = engineResults.flatMap((r) => r.findings || []);
  const dataEngineResult = engineResults.find((r) => r.engine === 'data');
  const redactions = dataEngineResult?.redactions || [];
  const sanitizedContent = dataEngineResult?.sanitizedContent;
  const ragClassification = engineResults.find((r) => r.engine === 'rag')?.classification;

  const riskResult = calculateRisk(engineResults, {
    weights: policy.weights,
    thresholds: policy.thresholds,
    requiredEngines,
  });

  const policyEval = evaluatePolicy(policy, { ...context, operationType }, findings, engineResults);
  const decisionResult = makeDecision({ context: { ...context, operationType }, riskResult, policy, policyEval });

  const engineStatuses = Object.fromEntries(engineResults.map((r) => [r.engine, r.status]));
  const latencyMs = Date.now() - start;

  let assessmentId = null;
  let approvalRequest = null;
  let incident = null;

  if (persist && context.organizationId) {
    try {
      const assessment = await Assessment.create({
        organizationId: context.organizationId,
        taskId: context.taskId || null,
        agentId: context.agentId || null,
        projectId: context.projectId || null,
        userId: context.userId || null,
        mode,
        operationType,
        resource: context.resource ? String(context.resource).slice(0, 500) : null,
        requestHash,
        applicableEngines: requiredEngines,
        engineStatuses,
        latencyMs,
      });
      assessmentId = assessment.id;

      if (findings.length > 0) {
        await SecurityFinding.bulkCreate(
          findings.map((f) => ({
            organizationId: context.organizationId,
            assessmentId,
            engine: f.engine,
            ruleId: f.ruleId,
            category: f.category,
            severity: f.severity,
            confidence: f.confidence ?? 0.8,
            scoreContribution: f.scoreContribution ?? 0,
            title: f.title,
            explanation: f.explanation,
            evidence: f.evidence || {},
            isMandatoryOverride: Boolean(f.isMandatoryOverride),
          }))
        );
      }

      await RiskResult.create({
        organizationId: context.organizationId,
        assessmentId,
        overallScore: riskResult.overallScore,
        riskLevel: riskResult.riskLevel,
        confidence: riskResult.confidence,
        moduleScores: riskResult.moduleScores,
        weightsUsed: riskResult.weightsUsed,
        applicableWeightSum: riskResult.applicableWeightSum,
        formula: riskResult.formula,
      });

      await SecurityDecision.create({
        organizationId: context.organizationId,
        assessmentId,
        policyId: policy.id || null,
        decision: decisionResult.decision,
        reason: decisionResult.reason,
        overrideApplied: decisionResult.overrideApplied,
        overrideRule: decisionResult.overrideRule,
        redactionsApplied: redactions,
      });

      const severity =
        decisionResult.decision === DECISIONS.BLOCK
          ? riskResult.overallScore >= 81 ? 'CRITICAL' : 'HIGH'
          : decisionResult.decision === DECISIONS.ESCALATE
          ? 'HIGH'
          : riskResult.riskLevel === 'MEDIUM'
          ? 'MEDIUM'
          : 'INFO';

      // Log security event
      await SecurityEvent.create({
        organizationId: context.organizationId,
        assessmentId,
        taskId: context.taskId || null,
        agentId: context.agentId || null,
        projectId: context.projectId || null,
        eventType: operationType,
        severity,
        decision: decisionResult.decision,
        riskScore: riskResult.overallScore,
        title:
          findings[0]?.title ||
          `${operationType.replace(/_/g, ' ')} — ${decisionResult.decision}`,
        summary: decisionResult.reason,
        metadata: {
          mode,
          resource: context.resource || null,
          toolName: context.toolName || null,
          findingsCount: findings.length,
          overrideRule: decisionResult.overrideRule,
        },
      });

      // Create ApprovalRequest on ESCALATE (skip in scanner/attack_lab mode)
      if (decisionResult.decision === DECISIONS.ESCALATE && mode === 'live') {
        approvalRequest = await ApprovalRequest.create({
          organizationId: context.organizationId,
          assessmentId,
          taskId: context.taskId || null,
          agentId: context.agentId || null,
          projectId: context.projectId || null,
          requestedBy: context.userId || null,
          operationType,
          resource: String(context.resource || context.toolName || operationType).slice(0, 500),
          parameters: context.params || {},
          requestHash,
          riskScore: riskResult.overallScore,
          reason: decisionResult.reason,
          findingsSummary: findings.map((f) => ({ ruleId: f.ruleId, title: f.title, severity: f.severity })),
          status: 'pending',
          expiresAt: new Date(Date.now() + APPROVAL_TTL_MS),
        });
      }

      // Create Incident on BLOCK in live/external gateway mode
      if (decisionResult.decision === DECISIONS.BLOCK && (mode === 'live' || mode === 'external_gateway')) {
        incident = await Incident.create({
          organizationId: context.organizationId,
          assessmentId,
          agentId: context.agentId || null,
          taskId: context.taskId || null,
          title: `Blocked: ${findings[0]?.title || operationType}`,
          description: decisionResult.reason,
          severity: riskResult.overallScore >= 81 ? 'CRITICAL' : 'HIGH',
          status: 'open',
        });
      }

      await AuditLog.create({
        organizationId: context.organizationId,
        actorType: context.actorType || (context.agentId ? 'agent' : 'user'),
        actorId: context.agentId || context.userId || null,
        action: `security.inspect.${operationType}`,
        resourceType: context.toolName || operationType,
        resourceId: context.resource ? String(context.resource).slice(0, 120) : assessmentId,
        status: decisionResult.decision.toLowerCase(),
        details: {
          mode,
          assessmentId,
          riskScore: riskResult.overallScore,
          overrideRule: decisionResult.overrideRule,
          findingsCount: findings.length,
        },
      });
    } catch (err) {
      logger.error('Failed to persist security assessment', { error: err.message });
    }
  }

  return {
    assessmentId,
    decision: decisionResult.decision,
    reason: decisionResult.reason,
    overrideApplied: decisionResult.overrideApplied,
    overrideRule: decisionResult.overrideRule,
    riskScore: riskResult.overallScore,
    riskLevel: riskResult.riskLevel,
    confidence: riskResult.confidence,
    moduleScores: riskResult.moduleScores,
    formula: riskResult.formula,
    applicableEngines: requiredEngines,
    engineStatuses,
    findings,
    redactions,
    sanitizedContent,
    ragClassification,
    requestHash,
    approvalRequest,
    incident,
    policyName: policy.name,
    latencyMs,
  };
}

module.exports = { runSecurityInspection, computeBoundRequestHash };
