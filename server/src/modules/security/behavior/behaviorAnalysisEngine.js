const { Op } = require('sequelize');
const { ENGINE_STATUS, SEVERITY } = require('../../../config/security');
const { SecurityEvent } = require('../../../database');
const { callMLService } = require('../../../services/mlClient');

// Statistical baseline behavior analysis engine.
// Monitors recent 5-minute window for abnormal tool velocity, repeated blocks,
// sensitive file access spikes, and suspicious sequences. Optional IsolationForest ML hook.
async function inspectBehavior(context) {
  const { organizationId, agentId, operationType } = context;
  if (!organizationId || !agentId) {
    return { engine: 'behavior', status: ENGINE_STATUS.COMPLETED, score: 5, confidence: 0.5, findings: [] };
  }

  const windowStart = new Date(Date.now() - 5 * 60 * 1000);
  const findings = [];
  let score = 0;

  let recentEvents = [];
  try {
    recentEvents = await SecurityEvent.findAll({
      where: {
        organizationId,
        agentId,
        createdAt: { [Op.gte]: windowStart },
      },
      attributes: ['eventType', 'decision', 'severity', 'riskScore'],
      limit: 200,
    });
  } catch {
    return { engine: 'behavior', status: ENGINE_STATUS.COMPLETED, score: 10, confidence: 0.4, findings: [] };
  }

  const totalRecent = recentEvents.length;
  const recentBlocks = recentEvents.filter((e) => e.decision === 'BLOCK').length;
  const fileReads = recentEvents.filter((e) => e.eventType === 'file_read').length;
  const cmdExecs = recentEvents.filter((e) => e.eventType === 'command_exec').length;

  // Threshold 1: Abnormal request velocity (>60 ops in 5 minutes)
  if (totalRecent > 60) {
    const s = Math.min(85, 50 + Math.round((totalRecent - 60) / 2));
    findings.push({
      engine: 'behavior',
      ruleId: 'BEHAV_HIGH_VELOCITY',
      category: 'unusual_tool_frequency',
      severity: SEVERITY.HIGH,
      confidence: 0.82,
      scoreContribution: s,
      title: 'Abnormal agent operation frequency',
      explanation: `Agent performed ${totalRecent} inspected operations within the last 5 minutes (baseline threshold: 60).`,
      evidence: { recentOps5m: totalRecent },
      isMandatoryOverride: false,
    });
    score = Math.max(score, s);
  }

  // Threshold 2: Repeated blocked attempts (>=3 blocks in 5 minutes)
  if (recentBlocks >= 3) {
    const s = Math.min(90, 55 + recentBlocks * 8);
    findings.push({
      engine: 'behavior',
      ruleId: 'BEHAV_REPEATED_BLOCKS',
      category: 'suspicious_sequence',
      severity: SEVERITY.HIGH,
      confidence: 0.9,
      scoreContribution: s,
      title: 'Repeated blocked security attempts',
      explanation: `Agent triggered ${recentBlocks} blocked operations within 5 minutes, suggesting probing or hijacking.`,
      evidence: { recentBlocks5m: recentBlocks },
      isMandatoryOverride: false,
    });
    score = Math.max(score, s);
  }

  // Threshold 3: Excessive file access burst
  if (operationType === 'file_read' && fileReads >= 30) {
    findings.push({
      engine: 'behavior',
      ruleId: 'BEHAV_FILE_BURST',
      category: 'abnormal_file_access',
      severity: SEVERITY.MEDIUM,
      confidence: 0.78,
      scoreContribution: 58,
      title: 'Elevated file-read volume detected',
      explanation: `Agent read ${fileReads} files in the last 5 minutes.`,
      evidence: { fileReads5m: fileReads },
      isMandatoryOverride: false,
    });
    score = Math.max(score, 58);
  }

  // Threshold 4: High command execution frequency
  if (operationType === 'command_exec' && cmdExecs >= 10) {
    findings.push({
      engine: 'behavior',
      ruleId: 'BEHAV_CMD_BURST',
      category: 'unusual_tool_frequency',
      severity: SEVERITY.HIGH,
      confidence: 0.84,
      scoreContribution: 68,
      title: 'Excessive command execution frequency',
      explanation: `Agent attempted ${cmdExecs} command executions in the last 5 minutes.`,
      evidence: { commandExecs5m: cmdExecs },
      isMandatoryOverride: false,
    });
    score = Math.max(score, 68);
  }

  // Optional Scikit-learn anomaly detection call when ML service is running
  const mlResult = await callMLService('/analyze/behavior', {
    total_recent: totalRecent,
    recent_blocks: recentBlocks,
    file_reads: fileReads,
    cmd_execs: cmdExecs,
    operation_type: operationType,
  });
  if (mlResult && mlResult.is_anomaly && typeof mlResult.risk_score === 'number') {
    const mlScore = Math.min(100, Math.round(mlResult.risk_score));
    findings.push({
      engine: 'behavior',
      ruleId: 'BEHAV_ML_ANOMALY',
      category: 'ml_anomaly',
      severity: mlScore >= 75 ? SEVERITY.HIGH : SEVERITY.MEDIUM,
      confidence: Number(mlResult.confidence || 0.75),
      scoreContribution: mlScore,
      title: 'ML anomaly detector flagged behavior',
      explanation: mlResult.explanation || 'IsolationForest detected unusual agent activity vector.',
      evidence: { features: { totalRecent, recentBlocks, fileReads, cmdExecs } },
      isMandatoryOverride: false,
    });
    score = Math.max(score, mlScore);
  }

  return {
    engine: 'behavior',
    status: ENGINE_STATUS.COMPLETED,
    score,
    confidence: findings.length ? 0.85 : 0.75,
    findings,
  };
}

module.exports = { inspectBehavior };
