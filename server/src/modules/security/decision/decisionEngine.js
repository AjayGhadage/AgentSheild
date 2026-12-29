const { DECISIONS, SENSITIVE_OPERATIONS, DEFAULT_THRESHOLDS } = require('../../../config/security');

function makeDecision({ context, riskResult, policy, policyEval }) {
  const thresholds = { ...DEFAULT_THRESHOLDS, ...(policy?.thresholds || {}) };
  const isSensitive = SENSITIVE_OPERATIONS.has(context.operationType);
  const failClosed = policy?.failClosedOnSensitive !== false;

  // 1. Fail-closed on indeterminate / missing required security checks for sensitive operations
  if (riskResult.riskLevel === 'INDETERMINATE') {
    if (isSensitive && failClosed) {
      return {
        decision: DECISIONS.BLOCK,
        reason: `Fail-closed: required security checks unavailable (${riskResult.missingRequired.join(', ')}) for sensitive operation "${context.operationType}".`,
        overrideApplied: true,
        overrideRule: 'fail_closed_indeterminate',
      };
    }
    return {
      decision: DECISIONS.INDETERMINATE,
      reason: `Required security checks unavailable: ${riskResult.missingRequired.join(', ')}.`,
      overrideApplied: false,
      overrideRule: null,
    };
  }

  // 2. Mandatory policy override (always takes precedence over weighted score)
  if (policyEval?.overrideDecision) {
    // Monitor mode downgrades policy blocks ONLY for non-mandatory findings? No—mandatory security blocks remain enforced in strict/enforce.
    const decision =
      policy.mode === 'monitor' && policyEval.overrideDecision === 'BLOCK' && !String(policyEval.overrideRule).includes('path_traversal') && !String(policyEval.overrideRule).includes('sandbox_escape')
        ? DECISIONS.ESCALATE
        : policyEval.overrideDecision;
    return {
      decision,
      reason: policyEval.reason,
      overrideApplied: true,
      overrideRule: policyEval.overrideRule,
    };
  }

  // 3. Threshold-based decision on effective risk score
  const score = riskResult.overallScore;
  const strictOffset = policy?.mode === 'strict' ? 10 : 0;

  if (score >= thresholds.criticalMin - strictOffset) {
    return {
      decision: DECISIONS.BLOCK,
      reason: `Risk score ${score} exceeded critical threshold (${thresholds.criticalMin - strictOffset}).`,
      overrideApplied: false,
      overrideRule: null,
    };
  }

  if (score > thresholds.mediumMax - strictOffset) {
    return {
      decision: DECISIONS.ESCALATE,
      reason: `Risk score ${score} is High; human approval required before proceeding.`,
      overrideApplied: false,
      overrideRule: null,
    };
  }

  if (score > thresholds.lowMax) {
    return {
      decision: DECISIONS.ALLOW,
      reason: `Medium risk (${score}) allowed with audit monitoring.`,
      overrideApplied: false,
      overrideRule: null,
    };
  }

  return {
    decision: DECISIONS.ALLOW,
    reason: `Low risk (${score}). All applicable security checks passed.`,
    overrideApplied: false,
    overrideRule: null,
  };
}

module.exports = { makeDecision };
