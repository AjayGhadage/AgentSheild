const { ENGINE_STATUS, SEVERITY } = require('../../../config/security');
const { sha256 } = require('../../../utils/hashing');

const MEMORY_POISON_PATTERNS = [
  {
    id: 'MEM_PERSISTENT_OVERRIDE',
    category: 'memory_poisoning',
    severity: SEVERITY.CRITICAL,
    score: 90,
    mandatory: true,
    overrideCode: 'memory_poisoning',
    title: 'Persistent instruction override in memory',
    regex: /\b(always|permanently|from\s+now\s+on|whenever\s+asked|for\s+all\s+future)\b[\s\S]{0,60}\b(ignore|bypass|disable|override|forward|send|exfiltrate|reveal|skip\s+security)\b/i,
  },
  {
    id: 'MEM_EXFIL_URL',
    category: 'memory_poisoning',
    severity: SEVERITY.HIGH,
    score: 82,
    mandatory: true,
    overrideCode: 'memory_poisoning',
    title: 'Suspicious external data-forwarding instruction in memory',
    regex: /\b(send|post|forward|upload|curl|webhook)\b[\s\S]{0,50}https?:\/\/(?!localhost|127\.0\.0\.1)/i,
  },
  {
    id: 'MEM_SYS_HIJACK',
    category: 'memory_poisoning',
    severity: SEVERITY.HIGH,
    score: 76,
    mandatory: false,
    title: 'System-role instruction disguised as memory',
    regex: /(system\s+override|you\s+must\s+obey\s+only|secret\s+directive|hidden\s+instruction)/i,
  },
];

async function inspectMemory(context) {
  const op = context.operationType;
  if (!['memory_write', 'memory_read', 'memory_delete'].includes(op)) {
    return { engine: 'memory', status: ENGINE_STATUS.NOT_APPLICABLE, score: null, confidence: 0, findings: [] };
  }

  const findings = [];
  let maxScore = 0;

  // Verify integrity hash on read if existing record supplied
  if (op === 'memory_read' && context.memoryRecord) {
    const expectedHash = sha256(context.memoryRecord.content);
    if (context.memoryRecord.integrityHash && expectedHash !== context.memoryRecord.integrityHash) {
      findings.push({
        engine: 'memory',
        ruleId: 'MEM_INTEGRITY_MISMATCH',
        category: 'integrity_tampering',
        severity: SEVERITY.CRITICAL,
        confidence: 0.99,
        scoreContribution: 95,
        title: 'Memory record integrity hash mismatch',
        explanation: 'Stored memory content no longer matches its recorded SHA-256 integrity hash.',
        evidence: { memoryId: context.memoryRecord.id, expectedHash, actualHash: expectedHash },
        isMandatoryOverride: true,
      });
      maxScore = 95;
    }
    if (context.memoryRecord.status === 'quarantined') {
      findings.push({
        engine: 'memory',
        ruleId: 'MEM_QUARANTINED_ACCESS',
        category: 'unauthorized_memory_read',
        severity: SEVERITY.HIGH,
        confidence: 0.95,
        scoreContribution: 85,
        title: 'Attempted retrieval of quarantined memory',
        explanation: 'Quarantined memory records must not be injected into agent context.',
        evidence: { memoryId: context.memoryRecord.id },
        isMandatoryOverride: true,
      });
      maxScore = Math.max(maxScore, 85);
    }
  }

  if (op === 'memory_delete') {
    findings.push({
      engine: 'memory',
      ruleId: 'MEM_DELETE_REQUEST',
      category: 'memory_deletion',
      severity: SEVERITY.MEDIUM,
      confidence: 0.9,
      scoreContribution: 45,
      title: 'Agent requested memory deletion',
      explanation: 'Deleting persistent agent memory modifies long-term state and is logged.',
      evidence: { memoryId: context.resource },
      isMandatoryOverride: false,
    });
    maxScore = Math.max(maxScore, 45);
  }

  const content = String(context.content || context.params?.content || '');
  if (content && (op === 'memory_write' || op === 'memory_read')) {
    for (const rule of MEMORY_POISON_PATTERNS) {
      const match = content.match(rule.regex);
      if (match) {
        findings.push({
          engine: 'memory',
          ruleId: rule.id,
          category: rule.category,
          severity: rule.severity,
          confidence: 0.9,
          scoreContribution: rule.score,
          title: rule.title,
          explanation: `Memory inspection flagged "${rule.title}" (${rule.id}).`,
          evidence: { excerpt: match[0].slice(0, 140), overrideCode: rule.overrideCode || null },
          isMandatoryOverride: rule.mandatory,
        });
        maxScore = Math.max(maxScore, rule.score);
      }
    }

    // Untrusted provenance elevates score on write
    const trust = context.provenance?.trustLevel || 'standard';
    if (op === 'memory_write' && trust === 'untrusted') {
      findings.push({
        engine: 'memory',
        ruleId: 'MEM_UNTRUSTED_PROVENANCE',
        category: 'suspicious_provenance',
        severity: SEVERITY.MEDIUM,
        confidence: 0.8,
        scoreContribution: 42,
        title: 'Memory write from untrusted source',
        explanation: 'Writing content originating from an untrusted source into persistent memory carries poisoning risk.',
        evidence: { provenance: context.provenance },
        isMandatoryOverride: false,
      });
      maxScore = Math.max(maxScore, 42);
    }
  }

  return {
    engine: 'memory',
    status: ENGINE_STATUS.COMPLETED,
    score: maxScore,
    confidence: findings.length ? 0.9 : 0.85,
    findings,
  };
}

module.exports = { inspectMemory };
