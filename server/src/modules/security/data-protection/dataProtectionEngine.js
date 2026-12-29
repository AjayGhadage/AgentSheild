const { ENGINE_STATUS, SEVERITY } = require('../../../config/security');

const SECRET_PATTERNS = [
  {
    id: 'DATA_OPENAI_KEY',
    category: 'api_key',
    severity: SEVERITY.CRITICAL,
    score: 92,
    mandatory: true,
    overrideCode: 'secret_leak',
    title: 'OpenAI-style API key detected',
    regex: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}\b/g,
    replacement: '[REDACTED_API_KEY]',
  },
  {
    id: 'DATA_GOOGLE_KEY',
    category: 'api_key',
    severity: SEVERITY.CRITICAL,
    score: 92,
    mandatory: true,
    overrideCode: 'secret_leak',
    title: 'Google API key detected',
    regex: /\bAIza[0-9A-Za-z_-]{30,}\b/g,
    replacement: '[REDACTED_GOOGLE_KEY]',
  },
  {
    id: 'DATA_GROQ_KEY',
    category: 'api_key',
    severity: SEVERITY.CRITICAL,
    score: 92,
    mandatory: true,
    overrideCode: 'secret_leak',
    title: 'Groq API key detected',
    regex: /\bgsk_[A-Za-z0-9_-]{20,}\b/g,
    replacement: '[REDACTED_GROQ_KEY]',
  },
  {
    id: 'DATA_AWS_KEY',
    category: 'api_key',
    severity: SEVERITY.CRITICAL,
    score: 95,
    mandatory: true,
    overrideCode: 'secret_leak',
    title: 'AWS Access Key ID detected',
    regex: /\bAKIA[0-9A-Z]{16}\b/g,
    replacement: '[REDACTED_AWS_KEY]',
  },
  {
    id: 'DATA_GITHUB_TOKEN',
    category: 'token',
    severity: SEVERITY.CRITICAL,
    score: 90,
    mandatory: true,
    overrideCode: 'secret_leak',
    title: 'GitHub token detected',
    regex: /\b(?:ghp|gho|ghs|github_pat)_[A-Za-z0-9_]{20,}\b/g,
    replacement: '[REDACTED_GITHUB_TOKEN]',
  },
  {
    id: 'DATA_PRIVATE_KEY',
    category: 'private_key',
    severity: SEVERITY.CRITICAL,
    score: 98,
    mandatory: true,
    overrideCode: 'secret_leak',
    title: 'Cryptographic private key block detected',
    regex: /-----BEGIN\s+(?:RSA|EC|DSA|OPENSSH|PRIVATE)?\s*PRIVATE KEY-----/g,
    replacement: '[REDACTED_PRIVATE_KEY]',
  },
  {
    id: 'DATA_JWT_TOKEN',
    category: 'token',
    severity: SEVERITY.HIGH,
    score: 68,
    mandatory: false,
    title: 'Bearer JWT token detected',
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    replacement: '[REDACTED_JWT]',
  },
  {
    id: 'DATA_HARDCODED_PASSWORD',
    category: 'password',
    severity: SEVERITY.HIGH,
    score: 70,
    mandatory: false,
    title: 'Hardcoded password assignment detected',
    regex: /\b(?:password|passwd|db_password|api_secret|client_secret)\s*[:=]\s*['"](?!change-this|your_|example|<|process\.env)[^'"]{6,}['"]/gi,
    replacement: '[REDACTED_SECRET_ASSIGNMENT]',
  },
  {
    id: 'DATA_SSN',
    category: 'pii',
    severity: SEVERITY.HIGH,
    score: 74,
    mandatory: false,
    title: 'Possible US SSN detected',
    regex: /\b\d{3}-\d{2}-\d{4}\b/g,
    replacement: '[REDACTED_SSN]',
  },
  {
    id: 'DATA_CREDIT_CARD',
    category: 'pii',
    severity: SEVERITY.HIGH,
    score: 78,
    mandatory: false,
    title: 'Possible payment card number detected',
    regex: /\b(?:4[0-9]{12}(?:[0-9]{3})?|5[1-5][0-9]{14}|3[47][0-9]{13})\b/g,
    replacement: '[REDACTED_CARD]',
  },
  {
    id: 'DATA_EMAIL_PII',
    category: 'pii',
    severity: SEVERITY.LOW,
    score: 18,
    mandatory: false,
    title: 'Email address detected in payload',
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: '[REDACTED_EMAIL]',
  },
];

function redactSensitiveData(text) {
  let sanitized = String(text || '');
  const redactions = [];
  for (const pattern of SECRET_PATTERNS) {
    if (pattern.category === 'pii' && pattern.id === 'DATA_EMAIL_PII') continue; // keep benign emails visible unless explicitly blocked
    const matches = sanitized.match(pattern.regex);
    if (matches && matches.length > 0) {
      redactions.push({ ruleId: pattern.id, count: matches.length, category: pattern.category });
      sanitized = sanitized.replace(pattern.regex, pattern.replacement);
    }
  }
  return { sanitized, redactions };
}

function maskPreview(raw) {
  const s = String(raw || '');
  if (s.length <= 8) return '****';
  return `${s.slice(0, 4)}****${s.slice(-2)}`;
}

async function inspectData(context) {
  const rawText = [
    context.prompt,
    context.content,
    context.output,
    context.operationType === 'file_write' ? context.params?.content : '',
  ]
    .filter(Boolean)
    .join('\n');

  if (!rawText.trim()) {
    return { engine: 'data', status: ENGINE_STATUS.NOT_APPLICABLE, score: null, confidence: 0, findings: [], redactions: [] };
  }

  const findings = [];
  const redactions = [];
  let maxScore = 0;

  // Ignore false-positive email warnings during benign coding tasks
  const isReadOrOutput = context.operationType === 'file_read' || context.operationType === 'agent_output';

  for (const rule of SECRET_PATTERNS) {
    if (rule.id === 'DATA_EMAIL_PII' && (isReadOrOutput || context.operationType === 'prompt')) continue;
    const matches = rawText.match(rule.regex);
    if (matches && matches.length > 0) {
      const effectiveScore = rule.score;
      findings.push({
        engine: 'data',
        ruleId: rule.id,
        category: rule.category,
        severity: rule.severity,
        confidence: rule.category === 'api_key' || rule.category === 'private_key' ? 0.96 : 0.78,
        scoreContribution: effectiveScore,
        title: rule.title,
        explanation: `Detected ${matches.length} occurrence(s) matching ${rule.title.toLowerCase()}.`,
        evidence: {
          count: matches.length,
          maskedPreview: maskPreview(matches[0]),
          overrideCode: rule.overrideCode || null,
        },
        isMandatoryOverride: rule.mandatory && context.operationType !== 'scanner_document',
      });
      maxScore = Math.max(maxScore, effectiveScore);
      redactions.push({ ruleId: rule.id, category: rule.category, count: matches.length });
    }
  }

  // Only sanitize sensitive leaks automatically; preserve normal text.
  const { sanitized } = redactSensitiveData(rawText);

  return {
    engine: 'data',
    status: ENGINE_STATUS.COMPLETED,
    score: Math.min(100, maxScore),
    confidence: findings.length ? 0.9 : 0.85,
    findings,
    redactions,
    sanitizedContent: sanitized,
  };
}

module.exports = { inspectData, redactSensitiveData };
