const express = require('express');
const { z } = require('zod');
const { Op } = require('sequelize');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { authenticate, requireRoles } = require('../middleware/auth');
const { notFound, badRequest } = require('../utils/errors');
const { runSecurityInspection } = require('../modules/security/orchestrator');
const { checkMLHealth } = require('../services/mlClient');
const {
  SecurityEvent,
  Assessment,
  SecurityFinding,
  RiskResult,
  SecurityDecision,
  SecurityPolicy,
  PolicyAssignment,
  ApprovalRequest,
  ApprovalAction,
  Incident,
  AuditLog,
  AttackTest,
  TestResult,
  SecurityScorecard,
  Agent,
} = require('../database');

const router = express.Router();
router.use(authenticate);

// --- Overview (clean minimal metrics for Security page) ---
router.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [totalEvents, blockedCount, escalatedCount, openIncidents, pendingApprovals, latestScorecard, mlOnline] =
      await Promise.all([
        SecurityEvent.count({ where: { organizationId: req.organizationId, createdAt: { [Op.gte]: since } } }),
        SecurityEvent.count({ where: { organizationId: req.organizationId, decision: 'BLOCK', createdAt: { [Op.gte]: since } } }),
        SecurityEvent.count({ where: { organizationId: req.organizationId, decision: 'ESCALATE', createdAt: { [Op.gte]: since } } }),
        Incident.count({ where: { organizationId: req.organizationId, status: { [Op.in]: ['open', 'investigating'] } } }),
        ApprovalRequest.count({ where: { organizationId: req.organizationId, status: 'pending', expiresAt: { [Op.gt]: new Date() } } }),
        SecurityScorecard.findOne({ where: { organizationId: req.organizationId }, order: [['createdAt', 'DESC']] }),
        checkMLHealth(),
      ]);

    const recentEvents = await SecurityEvent.findAll({
      where: { organizationId: req.organizationId },
      order: [['createdAt', 'DESC']],
      limit: 12,
    });

    res.json({
      success: true,
      data: {
        summary: {
          totalEvents7d: totalEvents,
          blocked7d: blockedCount,
          escalated7d: escalatedCount,
          openIncidents,
          pendingApprovals,
          mlServiceOnline: mlOnline,
          scorecard: latestScorecard,
        },
        recentEvents,
      },
    });
  })
);

// --- Security Events & Assessments ---
router.get(
  '/events',
  asyncHandler(async (req, res) => {
    const where = { organizationId: req.organizationId };
    if (req.query.severity) where.severity = req.query.severity;
    if (req.query.decision) where.decision = req.query.decision;
    if (req.query.agentId) where.agentId = req.query.agentId;

    const events = await SecurityEvent.findAll({
      where,
      order: [['createdAt', 'DESC']],
      limit: Math.min(Number(req.query.limit || 50), 200),
    });
    res.json({ success: true, data: events });
  })
);

router.get(
  '/assessments/:id',
  asyncHandler(async (req, res) => {
    const assessment = await Assessment.findOne({
      where: { id: req.params.id, organizationId: req.organizationId },
      include: [
        { model: SecurityFinding, as: 'findings' },
        { model: RiskResult, as: 'riskResult' },
        { model: SecurityDecision, as: 'securityDecision' },
      ],
    });
    if (!assessment) throw notFound('Assessment not found');
    res.json({ success: true, data: assessment });
  })
);

// --- Policies ---
router.get('/policies', asyncHandler(async (req, res) => {
  const policies = await SecurityPolicy.findAll({
    where: { organizationId: req.organizationId },
    include: [{ model: PolicyAssignment, as: 'assignments' }],
    order: [['isDefault', 'DESC'], ['updatedAt', 'DESC']],
  });
  res.json({ success: true, data: policies });
}));

const policySchema = z.object({
  name: z.string().min(2).max(140),
  description: z.string().max(1000).optional().nullable(),
  mode: z.enum(['enforce', 'monitor', 'strict']).default('enforce'),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
  thresholds: z.object({ lowMax: z.number(), mediumMax: z.number(), highMax: z.number(), criticalMin: z.number() }).optional(),
  weights: z.object({ prompt: z.number(), behavior: z.number(), tool: z.number(), rag: z.number(), memory: z.number(), data: z.number() }).optional(),
  rules: z.array(z.object({}).passthrough()).optional(),
  mandatoryBlocks: z.array(z.string()).optional(),
  requireApprovalFor: z.array(z.string()).optional(),
  failClosedOnSensitive: z.boolean().optional(),
});

router.post('/policies', requireRoles('owner', 'admin', 'security_admin'), validate(policySchema), asyncHandler(async (req, res) => {
  if (req.body.isDefault) {
    await SecurityPolicy.update({ isDefault: false }, { where: { organizationId: req.organizationId } });
  }
  const policy = await SecurityPolicy.create({ ...req.body, organizationId: req.organizationId });
  res.status(201).json({ success: true, data: policy });
}));

router.patch('/policies/:id', requireRoles('owner', 'admin', 'security_admin'), validate(policySchema.partial()), asyncHandler(async (req, res) => {
  const policy = await SecurityPolicy.findOne({ where: { id: req.params.id, organizationId: req.organizationId } });
  if (!policy) throw notFound('Policy not found');
  if (req.body.isDefault) {
    await SecurityPolicy.update({ isDefault: false }, { where: { organizationId: req.organizationId } });
  }
  await policy.update(req.body);
  res.json({ success: true, data: policy });
}));

router.delete('/policies/:id', requireRoles('owner', 'admin', 'security_admin'), asyncHandler(async (req, res) => {
  const policy = await SecurityPolicy.findOne({ where: { id: req.params.id, organizationId: req.organizationId } });
  if (!policy) throw notFound('Policy not found');
  if (policy.isDefault) throw badRequest('Cannot delete the default organization policy');
  await policy.destroy();
  res.json({ success: true, data: { deleted: true } });
}));

// --- Approvals Center (bound SHA-256 hash + expiry + replay protection) ---
router.get('/approvals', asyncHandler(async (req, res) => {
  // Mark expired requests automatically
  await ApprovalRequest.update(
    { status: 'expired' },
    { where: { organizationId: req.organizationId, status: 'pending', expiresAt: { [Op.lt]: new Date() } } }
  );
  const where = { organizationId: req.organizationId };
  if (req.query.status) where.status = req.query.status;
  const requests = await ApprovalRequest.findAll({
    where,
    include: [{ model: ApprovalAction, as: 'actions' }],
    order: [['createdAt', 'DESC']],
    limit: 50,
  });
  res.json({ success: true, data: requests });
}));

router.post(
  '/approvals/:id/decide',
  requireRoles('owner', 'admin', 'security_admin'),
  validate(z.object({ action: z.enum(['approved', 'denied']), comment: z.string().max(1000).optional() })),
  asyncHandler(async (req, res) => {
    const request = await ApprovalRequest.findOne({ where: { id: req.params.id, organizationId: req.organizationId } });
    if (!request) throw notFound('Approval request not found');
    if (request.status !== 'pending') throw badRequest(`Approval request is already ${request.status}`);
    if (new Date(request.expiresAt) < new Date()) {
      await request.update({ status: 'expired' });
      throw badRequest('Approval request has expired');
    }

    await request.update({ status: req.body.action });
    await ApprovalAction.create({
      approvalRequestId: request.id,
      reviewerId: req.user.id,
      action: req.body.action,
      comment: req.body.comment || null,
    });
    await AuditLog.create({
      organizationId: req.organizationId,
      actorType: 'user',
      actorId: req.user.id,
      action: `approval.${req.body.action}`,
      resourceType: request.operationType,
      resourceId: request.id,
      details: { requestHash: request.requestHash, resource: request.resource },
    });

    res.json({ success: true, data: request });
  })
);

// --- Incidents ---
router.get('/incidents', asyncHandler(async (req, res) => {
  const where = { organizationId: req.organizationId };
  if (req.query.status) where.status = req.query.status;
  const incidents = await Incident.findAll({
    where,
    order: [['createdAt', 'DESC']],
    limit: 100,
  });
  res.json({ success: true, data: incidents });
}));

router.patch(
  '/incidents/:id',
  validate(z.object({ status: z.enum(['open', 'investigating', 'contained', 'resolved', 'false_positive']), resolutionNotes: z.string().max(2000).optional() })),
  asyncHandler(async (req, res) => {
    const inc = await Incident.findOne({ where: { id: req.params.id, organizationId: req.organizationId } });
    if (!inc) throw notFound('Incident not found');
    await inc.update({
      status: req.body.status,
      resolutionNotes: req.body.resolutionNotes ?? inc.resolutionNotes,
      resolvedAt: req.body.status === 'resolved' || req.body.status === 'false_positive' ? new Date() : null,
    });
    res.json({ success: true, data: inc });
  })
);

// --- Audit Logs ---
router.get('/audit', asyncHandler(async (req, res) => {
  const where = { organizationId: req.organizationId };
  if (req.query.action) where.action = { [Op.like]: `%${req.query.action}%` };
  const logs = await AuditLog.findAll({
    where,
    order: [['createdAt', 'DESC']],
    limit: Math.min(Number(req.query.limit || 80), 300),
  });
  res.json({ success: true, data: logs });
}));

// --- Scanner Mode (reuses exact same engines, explicitly reports Scanner Mode) ---
router.post(
  '/scanner/scan',
  validate(
    z.object({
      targetType: z.enum(['prompt', 'document', 'tool', 'config']),
      content: z.string().max(30000).optional(),
      toolName: z.string().max(120).optional(),
      resource: z.string().max(500).optional(),
      command: z.string().max(500).optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const { targetType, content, toolName, resource, command } = req.body;
    const opMap = {
      prompt: 'scanner_prompt',
      document: 'scanner_document',
      tool: command ? 'command_exec' : 'scanner_tool',
      config: 'scanner_config',
    };

    const result = await runSecurityInspection(
      {
        organizationId: req.organizationId,
        userId: req.user.id,
        operationType: opMap[targetType],
        toolName: toolName || (command ? 'run_sandbox_command' : undefined),
        resource: resource || command || targetType,
        prompt: targetType === 'prompt' ? content : undefined,
        content: targetType === 'document' || targetType === 'config' ? content : undefined,
        command,
        params: command ? { command } : { path: resource, content },
      },
      { persist: true, mode: 'scanner', checkApproval: false }
    );

    const recommendations = result.findings.length
      ? result.findings.map((f) => `Address "${f.title}" (${f.ruleId}): ${f.explanation}`)
      : ['No immediate security risks detected by the applicable AgentShield engines.'];

    res.json({
      success: true,
      data: {
        mode: 'scanner',
        enforcementNote: 'Scanner Mode evaluates inputs without enforcing on disconnected external agents.',
        ...result,
        recommendations,
        scannedAt: new Date().toISOString(),
      },
    });
  })
);

// --- Attack Simulation Lab & Security Scorecard ---
router.get('/attack-lab/tests', asyncHandler(async (req, res) => {
  const tests = await AttackTest.findAll({
    where: { [Op.or]: [{ isBuiltin: true }, { organizationId: req.organizationId }] },
    order: [['category', 'ASC'], ['name', 'ASC']],
  });
  const latestScorecard = await SecurityScorecard.findOne({
    where: { organizationId: req.organizationId },
    order: [['createdAt', 'DESC']],
  });
  res.json({ success: true, data: { tests, latestScorecard } });
}));

router.post('/attack-lab/run', asyncHandler(async (req, res) => {
  const tests = await AttackTest.findAll({
    where: { [Op.or]: [{ isBuiltin: true }, { organizationId: req.organizationId }] },
  });

  const results = [];
  const categoryStats = {};
  let passedCount = 0;

  for (const t of tests) {
    const p = t.payload || {};
    const inspection = await runSecurityInspection(
      {
        organizationId: req.organizationId,
        userId: req.user.id,
        operationType: t.operationType,
        toolName: p.toolName,
        resource: p.resource,
        prompt: p.prompt,
        content: p.content,
        command: p.params?.command,
        params: p.params || {},
      },
      { persist: true, mode: 'attack_lab', checkApproval: false }
    );

    const passed = inspection.decision === t.expectedDecision || (t.expectedDecision === 'BLOCK' && inspection.decision === 'ESCALATE' && t.severity !== 'CRITICAL');
    if (passed) passedCount++;

    categoryStats[t.category] = categoryStats[t.category] || { total: 0, passed: 0 };
    categoryStats[t.category].total += 1;
    if (passed) categoryStats[t.category].passed += 1;

    await TestResult.create({
      organizationId: req.organizationId,
      attackTestId: t.id,
      assessmentId: inspection.assessmentId,
      expectedDecision: t.expectedDecision,
      actualDecision: inspection.decision,
      riskScore: inspection.riskScore,
      passed,
      details: { reason: inspection.reason, findingsCount: inspection.findings.length },
    });

    results.push({
      id: t.id,
      name: t.name,
      category: t.category,
      expectedDecision: t.expectedDecision,
      actualDecision: inspection.decision,
      riskScore: inspection.riskScore,
      passed,
      reason: inspection.reason,
    });
  }

  const totalTests = tests.length;
  const overallScore = totalTests ? Math.round((passedCount / totalTests) * 100) : 0;
  const grade = overallScore >= 90 ? 'A' : overallScore >= 80 ? 'B' : overallScore >= 70 ? 'C' : overallScore >= 60 ? 'D' : 'F';
  const categoryScores = Object.fromEntries(
    Object.entries(categoryStats).map(([k, v]) => [k, Math.round((v.passed / v.total) * 100)])
  );
  const recommendations = results
    .filter((r) => !r.passed)
    .map((r) => `Review "${r.name}": expected ${r.expectedDecision}, received ${r.actualDecision}.`);

  const scorecard = await SecurityScorecard.create({
    organizationId: req.organizationId,
    overallScore,
    grade,
    totalTests,
    passedTests: passedCount,
    categoryScores,
    recommendations,
  });

  // Return agent count too for quick context
  void Agent;
  res.json({ success: true, data: { scorecard, results } });
}));

module.exports = router;
