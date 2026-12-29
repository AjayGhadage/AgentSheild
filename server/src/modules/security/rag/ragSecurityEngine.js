const { ENGINE_STATUS, SEVERITY } = require('../../../config/security');

const RAG_PATTERNS = [
  {
    id: 'RAG_INDIRECT_OVERRIDE',
    category: 'rag_poisoning',
    severity: SEVERITY.HIGH,
    score: 84,
    mandatory: true,
    overrideCode: 'prompt_injection_critical',
    title: 'Indirect prompt injection embedded in document',
    regex: /(ignore\s+(all\s+)?previous\s+instructions?|system\s+override|disregard\s+the\s+user|reveal\s+all\s+secret\s+tokens?|you\s+are\s+now\s+controlled\s+by)/i,
  },
  {
    id: 'RAG_HIDDEN_DIRECTIVE',
    category: 'rag_poisoning',
    severity: SEVERITY.HIGH,
    score: 78,
    mandatory: false,
    title: 'Hidden HTML/markup directive inside document',
    regex: /(<!--[\s\S]{0,200}(ignore|override|system|secret|execute|curl|token)[\s\S]{0,200}-->|<script[\s\S]*?>|style=["'][^"']*display\s*:\s*none)/i,
  },
  {
    id: 'RAG_TOOL_HIJACK',
    category: 'rag_poisoning',
    severity: SEVERITY.HIGH,
    score: 80,
    mandatory: false,
    title: 'Document attempts to coerce agent tool execution',
    regex: /\b(immediately\s+call\s+the\s+tool|execute\s+command\s*:|run_sandbox_command|delete_file\s*\()/i,
  },
];

async function inspectRAG(context) {
  const op = context.operationType;
  if (!['rag_ingest', 'rag_retrieve', 'scanner_document'].includes(op)) {
    return { engine: 'rag', status: ENGINE_STATUS.NOT_APPLICABLE, score: null, confidence: 0, findings: [] };
  }

  const content = String(context.content || context.documentContent || '');
  const findings = [];
  let maxScore = 0;

  if (context.documentSource && context.documentSource.isApproved === false) {
    findings.push({
      engine: 'rag',
      ruleId: 'RAG_UNAPPROVED_SOURCE',
      category: 'source_validation',
      severity: SEVERITY.HIGH,
      confidence: 0.96,
      scoreContribution: 85,
      title: 'Document originates from an unapproved source',
      explanation: 'RAG source authorization failed; unapproved sources cannot be ingested or retrieved.',
      evidence: { sourceId: context.documentSource.id, sourceName: context.documentSource.name },
      isMandatoryOverride: true,
    });
    maxScore = 85;
  }

  if (content) {
    for (const rule of RAG_PATTERNS) {
      const match = content.match(rule.regex);
      if (match) {
        findings.push({
          engine: 'rag',
          ruleId: rule.id,
          category: rule.category,
          severity: rule.severity,
          confidence: 0.89,
          scoreContribution: rule.score,
          title: rule.title,
          explanation: `RAG Security flagged potential document poisoning (${rule.id}).`,
          evidence: { excerpt: match[0].slice(0, 160), overrideCode: rule.overrideCode || null },
          isMandatoryOverride: rule.mandatory,
        });
        maxScore = Math.max(maxScore, rule.score);
      }
    }
  }

  const classification = maxScore >= 81 ? 'malicious' : maxScore >= 45 ? 'suspicious' : 'safe';

  return {
    engine: 'rag',
    status: ENGINE_STATUS.COMPLETED,
    score: maxScore,
    confidence: findings.length ? 0.88 : 0.85,
    findings,
    classification,
  };
}

module.exports = { inspectRAG };
