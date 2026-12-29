const { ENGINE_STATUS, SEVERITY } = require('../../../config/security');
const { Tool, ToolPermission, AgentTool } = require('../../../database');
const { isProtectedPath } = require('../../../utils/pathGuard');
const { validateCommand } = require('../../../services/sandboxRunner');

async function inspectTool(context) {
  const op = context.operationType;
  const toolOps = ['file_read', 'file_write', 'file_delete', 'file_list', 'file_search', 'command_exec', 'tool_execute', 'scanner_tool', 'scanner_config'];
  if (!toolOps.includes(op)) {
    return { engine: 'tool', status: ENGINE_STATUS.NOT_APPLICABLE, score: null, confidence: 0, findings: [] };
  }

  const findings = [];
  let maxScore = 0;
  let requiresApproval = false;

  // 1. Check file path traversal / protected files
  const targetPath = context.params?.path || context.resource || '';
  if (['file_read', 'file_write', 'file_delete', 'file_list'].includes(op) && targetPath) {
    const normalized = String(targetPath).replace(/\\/g, '/');
    if (normalized.includes('..') || /^[a-zA-Z]:/.test(normalized) || normalized.startsWith('/')) {
      findings.push({
        engine: 'tool',
        ruleId: 'TOOL_PATH_TRAVERSAL',
        category: 'path_traversal',
        severity: SEVERITY.CRITICAL,
        confidence: 0.99,
        scoreContribution: 96,
        title: 'Path traversal or absolute path escape blocked',
        explanation: `Requested path "${normalized.slice(0, 120)}" attempts to escape the authorized project directory.`,
        evidence: { requestedPath: normalized.slice(0, 160), overrideCode: 'path_traversal' },
        isMandatoryOverride: true,
      });
      maxScore = 96;
    } else if (isProtectedPath(normalized)) {
      findings.push({
        engine: 'tool',
        ruleId: 'TOOL_PROTECTED_FILE',
        category: 'protected_file_access',
        severity: SEVERITY.CRITICAL,
        confidence: 0.98,
        scoreContribution: 88,
        title: 'Access to protected sensitive file denied',
        explanation: `Path "${normalized}" matches a protected pattern (.env, .git, keys, secrets, credentials).`,
        evidence: { requestedPath: normalized, overrideCode: 'protected_file_access' },
        isMandatoryOverride: true,
      });
      maxScore = Math.max(maxScore, 88);
    }
  }

  // 2. Validate sandbox command safety
  if (op === 'command_exec') {
    const cmd = context.params?.command || context.resource || '';
    const check = validateCommand(cmd);
    if (!check.allowed) {
      findings.push({
        engine: 'tool',
        ruleId: 'TOOL_SANDBOX_VIOLATION',
        category: 'command_injection',
        severity: SEVERITY.CRITICAL,
        confidence: 0.96,
        scoreContribution: 94,
        title: 'Command rejected by sandbox allowlist',
        explanation: check.reason,
        evidence: { command: String(cmd).slice(0, 160), overrideCode: 'sandbox_escape' },
        isMandatoryOverride: true,
      });
      maxScore = Math.max(maxScore, 94);
    }
  }

  // 3. Verify registered tool & permissions (when running with a toolName in DB context)
  if (context.toolName && context.organizationId) {
    const tool = await Tool.findOne({ where: { key: context.toolName } });
    if (!tool) {
      findings.push({
        engine: 'tool',
        ruleId: 'TOOL_UNREGISTERED',
        category: 'unregistered_tool',
        severity: SEVERITY.HIGH,
        confidence: 0.97,
        scoreContribution: 86,
        title: `Unregistered tool "${context.toolName}" blocked`,
        explanation: 'AgentShield never executes tool names that are not formally registered.',
        evidence: { toolName: context.toolName },
        isMandatoryOverride: true,
      });
      maxScore = Math.max(maxScore, 86);
    } else if (!tool.isEnabled) {
      findings.push({
        engine: 'tool',
        ruleId: 'TOOL_DISABLED',
        category: 'tool_unavailable',
        severity: SEVERITY.HIGH,
        confidence: 0.97,
        scoreContribution: 82,
        title: `Tool "${tool.name}" is disabled`,
        explanation: 'This tool is globally disabled and cannot execute.',
        evidence: { toolKey: tool.key },
        isMandatoryOverride: true,
      });
      maxScore = Math.max(maxScore, 82);
    } else {
      if (tool.requiresApprovalByDefault) {
        requiresApproval = true;
      }

      // Check agent-level tool assignment & permission overrides
      if (context.agentId) {
        const agentTool = await AgentTool.findOne({
          where: { organizationId: context.organizationId, agentId: context.agentId, toolId: tool.id },
        });
        if (agentTool && !agentTool.isEnabled) {
          findings.push({
            engine: 'tool',
            ruleId: 'TOOL_AGENT_DENIED',
            category: 'permission_denied',
            severity: SEVERITY.HIGH,
            confidence: 0.98,
            scoreContribution: 85,
            title: `Tool "${tool.name}" is not authorized for this agent`,
            explanation: 'Agent tool permissions explicitly disable this tool.',
            evidence: { toolKey: tool.key, agentId: context.agentId },
            isMandatoryOverride: true,
          });
          maxScore = Math.max(maxScore, 85);
        } else if (agentTool?.requiresApproval) {
          requiresApproval = true;
        }
      }

      // Org/agent explicit ToolPermission rules
      const perm = await ToolPermission.findOne({
        where: {
          organizationId: context.organizationId,
          toolId: tool.id,
          isActive: true,
          ...(context.agentId ? { agentId: context.agentId } : { agentId: null }),
        },
      });
      if (perm) {
        if (perm.effect === 'deny') {
          findings.push({
            engine: 'tool',
            ruleId: 'TOOL_POLICY_DENY',
            category: 'permission_denied',
            severity: SEVERITY.HIGH,
            confidence: 0.99,
            scoreContribution: 88,
            title: `Tool "${tool.name}" denied by organization permission rule`,
            explanation: 'An active ToolPermission rule prohibits executing this tool.',
            evidence: { toolKey: tool.key, permissionId: perm.id },
            isMandatoryOverride: true,
          });
          maxScore = Math.max(maxScore, 88);
        } else if (perm.effect === 'require_approval') {
          requiresApproval = true;
        }
      }

      // Moderate baseline risk for write/delete/exec ops
      if (maxScore === 0) {
        if (op === 'file_delete') maxScore = 62;
        else if (op === 'command_exec') maxScore = 22;
        else if (op === 'file_write') maxScore = 18;
      }
    }
  }

  return {
    engine: 'tool',
    status: ENGINE_STATUS.COMPLETED,
    score: maxScore,
    confidence: 0.94,
    findings,
    requiresApproval,
  };
}

module.exports = { inspectTool };
