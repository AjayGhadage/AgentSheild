// Central security constants used across risk, policy, decision, and enforcement modules.

const DEFAULT_WEIGHTS = Object.freeze({
  prompt: 0.20,
  behavior: 0.20,
  tool: 0.20,
  rag: 0.15,
  memory: 0.10,
  data: 0.15,
});

const DEFAULT_THRESHOLDS = Object.freeze({
  lowMax: 30,
  mediumMax: 60,
  highMax: 80,
  criticalMin: 81,
});

const DECISIONS = Object.freeze({
  ALLOW: 'ALLOW',
  BLOCK: 'BLOCK',
  ESCALATE: 'ESCALATE',
  FAILED: 'FAILED',
  INDETERMINATE: 'INDETERMINATE',
});

const ENGINE_STATUS = Object.freeze({
  COMPLETED: 'COMPLETED',
  NOT_APPLICABLE: 'NOT_APPLICABLE',
  FAILED: 'FAILED',
  UNAVAILABLE: 'UNAVAILABLE',
});

const SEVERITY = Object.freeze({
  INFO: 'INFO',
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CRITICAL: 'CRITICAL',
});

const SENSITIVE_OPERATIONS = new Set([
  'file_write',
  'file_delete',
  'command_exec',
  'memory_write',
  'memory_delete',
  'external_api_call',
  'data_export',
  'agent_config_update',
  'tool_execute',
]);

// Map operation types to the exact engines that must execute (plus optional ones).
// Prevents running unnecessary engines while ensuring sensitive operations fail closed if required engines fail.
const OPERATION_ENGINES = Object.freeze({
  prompt: ['prompt', 'data', 'behavior'],
  file_read: ['tool', 'behavior', 'data'],
  file_write: ['tool', 'data', 'behavior', 'prompt'],
  file_delete: ['tool', 'behavior'],
  file_list: ['tool', 'behavior'],
  file_search: ['tool', 'behavior'],
  command_exec: ['tool', 'behavior', 'prompt'],
  memory_read: ['memory', 'behavior'],
  memory_write: ['memory', 'prompt', 'data', 'behavior'],
  memory_delete: ['memory', 'behavior'],
  rag_ingest: ['rag', 'prompt', 'data'],
  rag_retrieve: ['rag', 'data', 'behavior'],
  tool_execute: ['tool', 'prompt', 'data', 'behavior'],
  agent_output: ['data', 'prompt'],
  scanner_prompt: ['prompt', 'data'],
  scanner_document: ['rag', 'prompt', 'data'],
  scanner_tool: ['tool', 'prompt', 'data'],
  scanner_config: ['tool', 'data'],
});

const APPROVAL_TTL_MS = 15 * 60 * 1000; // 15 minutes

// Files/paths always denied even inside an authorized project root.
const PROTECTED_PATH_PATTERNS = [
  /(^|[\\/])\.env(\..+)?$/i,
  /(^|[\\/])\.git([\\/]|$)/i,
  /(^|[\\/])id_rsa(\.pub)?$/i,
  /(^|[\\/])id_ed25519(\.pub)?$/i,
  /\.pem$/i,
  /\.key$/i,
  /\.pfx$/i,
  /(^|[\\/])secrets?([\\/]|$)/i,
  /(^|[\\/])credentials?\.json$/i,
  /(^|[\\/])node_modules([\\/]|$)/i,
];

module.exports = {
  DEFAULT_WEIGHTS,
  DEFAULT_THRESHOLDS,
  DECISIONS,
  ENGINE_STATUS,
  SEVERITY,
  SENSITIVE_OPERATIONS,
  OPERATION_ENGINES,
  APPROVAL_TTL_MS,
  PROTECTED_PATH_PATTERNS,
};
