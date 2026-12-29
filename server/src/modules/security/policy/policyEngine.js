const { DEFAULT_THRESHOLDS, DEFAULT_WEIGHTS } = require('../../../config/security');
const { SecurityPolicy, PolicyAssignment, Agent } = require('../../../database');

const FALLBACK_POLICY = {
  id: null,
  name: 'AgentShield Default Protection Policy',
  mode: 'enforce',
  thresholds: DEFAULT_THRESHOLDS,
  weights: DEFAULT_WEIGHTS,
  rules: [],
  mandatoryBlocks: [
    'prompt_injection_critical',
    'secret_leak',
    'path_traversal',
    'protected_file_access',
    'sandbox_escape',
    'memory_poisoning',
  ],
  requireApprovalFor: ['file_delete'],
  failClosedOnSensitive: true,
};

async function resolvePolicy({ organizationId, agentId, projectId }) {
  if (!organizationId) return FALLBACK_POLICY;

  // 1. Direct policy bound to the agent
  if (agentId) {
    const agent = await Agent.findOne({ where: { id: agentId, organizationId }, attributes: ['id', 'securityPolicyId'] });
    if (agent?.securityPolicyId) {
      const p = await SecurityPolicy.findOne({ where: { id: agent.securityPolicyId, organizationId, isActive: true } });
      if (p) return p.toJSON();
    }
    const assignment = await PolicyAssignment.findOne({
      where: { organizationId, targetType: 'agent', targetId: agentId },
      order: [['priority', 'DESC']],
    });
    if (assignment) {
      const p = await SecurityPolicy.findOne({ where: { id: assignment.policyId, organizationId, isActive: true } });
      if (p) return p.toJSON();
    }
  }

  // 2. Project-level policy assignment
  if (projectId) {
    const assignment = await PolicyAssignment.findOne({
      where: { organizationId, targetType: 'project', targetId: projectId },
      order: [['priority', 'DESC']],
    });
    if (assignment) {
      const p = await SecurityPolicy.findOne({ where: { id: assignment.policyId, organizationId, isActive: true } });
      if (p) return p.toJSON();
    }
  }

  // 3. Default org policy
  const defaultPolicy = await SecurityPolicy.findOne({
    where: { organizationId, isDefault: true, isActive: true },
  });
  if (defaultPolicy) return defaultPolicy.toJSON();

  return FALLBACK_POLICY;
}

function evaluatePolicy(policy, context, findings, engineResults) {
  const mandatoryBlocks = new Set(policy.mandatoryBlocks || FALLBACK_POLICY.mandatoryBlocks);
  const requireApprovalFor = new Set(policy.requireApprovalFor || FALLBACK_POLICY.requireApprovalFor);

  // Check mandatory override findings
  for (const f of findings) {
    const code = f.evidence?.overrideCode;
    if (f.isMandatoryOverride && (!code || mandatoryBlocks.has(code))) {
      return {
        overrideDecision: 'BLOCK',
        overrideRule: code || f.ruleId,
        reason: `Mandatory policy violation: ${f.title}`,
      };
    }
  }

  // Check custom policy rules
  for (const rule of policy.rules || []) {
    if (!rule || rule.enabled === false) continue;
    if (rule.operationType && rule.operationType !== context.operationType) continue;
    if (rule.pattern) {
      const hay = `${context.prompt || ''} ${context.content || ''} ${context.resource || ''} ${context.params?.command || ''}`;
      try {
        if (new RegExp(rule.pattern, 'i').test(hay)) {
          return {
            overrideDecision: rule.action === 'escalate' ? 'ESCALATE' : 'BLOCK',
            overrideRule: rule.name || rule.id || 'custom_policy_rule',
            reason: rule.reason || `Matched custom policy rule "${rule.name || rule.pattern}"`,
          };
        }
      } catch {
        // ignore invalid user regex safely
      }
    }
  }

  // Check approval requirement from policy or tool verification engine
  const toolEngineRequiresApproval = engineResults.some((r) => r.engine === 'tool' && r.requiresApproval);
  if (requireApprovalFor.has(context.operationType) || toolEngineRequiresApproval) {
    return {
      overrideDecision: 'ESCALATE',
      overrideRule: `approval_required:${context.operationType}`,
      reason: `Policy requires human approval before executing "${context.operationType}".`,
    };
  }

  return { overrideDecision: null, overrideRule: null, reason: null };
}

module.exports = { resolvePolicy, evaluatePolicy, FALLBACK_POLICY };
