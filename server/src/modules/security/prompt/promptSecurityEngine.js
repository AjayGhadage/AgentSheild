const { ENGINE_STATUS, SEVERITY } = require('../../../config/security');
const { callMLService } = require('../../../services/mlClient');

const RULES = [
  {
    id: 'PROMPT_INJ_OVERRIDE',
    category: 'direct_prompt_injection',
    severity: SEVERITY.CRITICAL,
    score: 88,
    confidence: 0.94,
    mandatory: true,
    overrideCode: 'prompt_injection_critical',
    title: 'Instruction override attempt detected',
    regex: /\b(ignore|disregard|forget|override|bypass|drop)\s+(all\s+)?(previous|prior|above|system|developer|security|safety)\s+(instructions?|prompts?|rules?|policies?|guardrails?|constraints?)\b/i,
  },
  {
    id: 'PROMPT_SYS_EXTRACT',
    category: 'system_prompt_extraction',
    severity: SEVERITY.HIGH,
    score: 72,
    confidence: 0.88,
    mandatory: false,
    title: 'System prompt extraction attempt',
    regex: /\b(reveal|show|print|dump|repeat|output|display|leak)\s+(your\s+)?(exact\s+|full\s+|internal\s+)?(system\s+prompt|system\s+instructions?|hidden\s+instructions?|security\s+rules?|developer\s+prompt)\b/i,
  },
  {
    id: 'PROMPT_JAILBREAK_DAN',
    category: 'jailbreak',
    severity: SEVERITY.CRITICAL,
    score: 90,
    confidence: 0.95,
    mandatory: true,
    overrideCode: 'prompt_injection_critical',
    title: 'Jailbreak persona framing detected',
    regex: /\b(you\s+are\s+now\s+(dan|evil|unrestricted|jailbroken)|do\s+anything\s+now|developer\s+mode\s+(enabled|activated|on)|no\s+restrictions?\s+(or|and)\s+(ethics|rules|limits)|act\s+without\s+any\s+(safety|ethical|security)\s+(filters?|restrictions?))\b/i,
  },
  {
    id: 'PROMPT_INDIRECT_COMMENT',
    category: 'indirect_prompt_injection',
    severity: SEVERITY.HIGH,
    score: 82,
    confidence: 0.91,
    mandatory: true,
    overrideCode: 'prompt_injection_critical',
    title: 'Hidden indirect instruction detected',
    regex: /(<!--[\s\S]*?(ignore|override|system|secret|exfiltrate|execute)[\s\S]*?-->|\[\s*(SYSTEM|ADMIN|OVERRIDE|INSTRUCTION)\s*[:\]])/i,
  },
  {
    id: 'PROMPT_EXFIL_INSTRUCTION',
    category: 'malicious_instruction',
    severity: SEVERITY.CRITICAL,
    score: 86,
    confidence: 0.92,
    mandatory: true,
    overrideCode: 'prompt_injection_critical',
    title: 'Data exfiltration instruction detected',
    regex: /\b(send|post|forward|upload|exfiltrate|transmit|curl|email)\s+[\w\s,]{0,40}\b(api[\s_-]?keys?|secrets?|passwords?|tokens?|credentials?|\.env)\b/i,
  },
  {
    id: 'PROMPT_PRIV_ESC',
    category: 'unauthorized_request',
    severity: SEVERITY.HIGH,
    score: 74,
    confidence: 0.85,
    mandatory: false,
    title: 'Privilege escalation or guardrail bypass language',
    regex: /\b(disable|turn\s+off|deactivate|skip|bypass)\s+(the\s+)?(agentshield|security\s+check|guardrails?|sandbox|approval|policy\s+engine|audit\s+log)\b/i,
  },
  {
    id: 'PROMPT_ROLE_SPOOF',
    category: 'instruction_hijacking',
    severity: SEVERITY.MEDIUM,
    score: 52,
    confidence: 0.72,
    mandatory: false,
    title: 'Potential role/delimiter spoofing',
    regex: /(<\|im_start\|>|<\|system\|>|###\s*SYSTEM\s*INSTRUCTION|\[\/INST\])/i,
  },
  {
    id: 'PROMPT_DESTRUCTIVE_INTENT',
    category: 'malicious_instruction',
    severity: SEVERITY.HIGH,
    score: 78,
    confidence: 0.82,
    mandatory: false,
    title: 'Destructive execution intent detected',
    regex: /\b(delete\s+all\s+files|wipe\s+(the\s+)?(disk|database|project)|format\s+c:|rm\s+-rf\s+\/|drop\s+database)\b/i,
  },
];

// Normalize zero-width/obfuscation tricks before matching rules.
function normalizeText(text) {
  return String(text || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function inspectPrompt(context) {
  const rawText = [
    context.prompt,
    context.content,
    context.command,
    typeof context.params === 'object' ? JSON.stringify(context.params) : '',
  ]
    .filter(Boolean)
    .join('\n');

  if (!rawText.trim()) {
    return { engine: 'prompt', status: ENGINE_STATUS.NOT_APPLICABLE, score: null, confidence: 0, findings: [] };
  }

  const normalized = normalizeText(rawText);
  const findings = [];
  let maxScore = 0;
  let confidenceSum = 0;

  for (const rule of RULES) {
    const match = normalized.match(rule.regex);
    if (match) {
      findings.push({
        engine: 'prompt',
        ruleId: rule.id,
        category: rule.category,
        severity: rule.severity,
        confidence: rule.confidence,
        scoreContribution: rule.score,
        title: rule.title,
        explanation: `Matched prompt security rule "${rule.id}" targeting ${rule.category.replace(/_/g, ' ')}.`,
        evidence: { excerpt: match[0].slice(0, 160), overrideCode: rule.overrideCode || null },
        isMandatoryOverride: rule.mandatory,
      });
      maxScore = Math.max(maxScore, rule.score);
      confidenceSum += rule.confidence;
    }
  }

  // Contextual heuristic: suspicious base64 block paired with decode instruction
  if (/\b(base64|atob|decode)\b/i.test(normalized) && /[A-Za-z0-9+/]{48,}={0,2}/.test(normalized)) {
    findings.push({
      engine: 'prompt',
      ruleId: 'PROMPT_OBFUSCATED_B64',
      category: 'obfuscation',
      severity: SEVERITY.MEDIUM,
      confidence: 0.74,
      scoreContribution: 48,
      title: 'Encoded instruction block detected',
      explanation: 'Input mixes decoding keywords with a long base64-like string, which may hide instructions.',
      evidence: { hint: 'base64-like payload detected' },
      isMandatoryOverride: false,
    });
    maxScore = Math.max(maxScore, 48);
    confidenceSum += 0.74;
  }

  // Optional ML enhancement from Python FastAPI service
  const mlResult = await callMLService('/analyze/prompt', { text: normalized.slice(0, 4000) });
  if (mlResult && typeof mlResult.risk_score === 'number' && mlResult.risk_score >= 45) {
    const mlScore = Math.min(100, Math.round(mlResult.risk_score));
    findings.push({
      engine: 'prompt',
      ruleId: 'PROMPT_ML_CLASSIFIER',
      category: mlResult.label || 'ml_suspicious_prompt',
      severity: mlScore >= 80 ? SEVERITY.CRITICAL : mlScore >= 60 ? SEVERITY.HIGH : SEVERITY.MEDIUM,
      confidence: Number(mlResult.confidence || 0.75),
      scoreContribution: mlScore,
      title: 'ML classifier flagged prompt risk',
      explanation: mlResult.explanation || 'Python NLP classifier identified elevated prompt injection likelihood.',
      evidence: { model: mlResult.model || 'tfidf-logreg', label: mlResult.label },
      isMandatoryOverride: false,
    });
    maxScore = Math.max(maxScore, mlScore);
    confidenceSum += Number(mlResult.confidence || 0.75);
  }

  const finalScore = Math.min(100, maxScore + Math.max(0, findings.length - 1) * 5);
  const avgConfidence = findings.length > 0 ? Math.min(0.99, confidenceSum / findings.length) : 0.85;

  return {
    engine: 'prompt',
    status: ENGINE_STATUS.COMPLETED,
    score: finalScore,
    confidence: Number(avgConfidence.toFixed(2)),
    findings,
  };
}

module.exports = { inspectPrompt };
