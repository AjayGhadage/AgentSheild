const crypto = require('crypto');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production';

// In development, derive deterministic process-local keys only if env vars are unset so secrets are never hardcoded in source.
// In production, refuse to start without explicit secrets.
function requireSecret(name, minLen = 32) {
  const value = process.env[name];
  if (value && value.length >= minLen && !value.startsWith('change-this-')) {
    return value;
  }
  if (isProd) {
    throw new Error(`Missing or insecure required environment variable: ${name}`);
  }
  return crypto.createHash('sha256').update(`agentshield-dev-ephemeral:${name}:${process.cwd()}`).digest('hex');
}

const env = {
  nodeEnv,
  isProd,
  port: parseInt(process.env.PORT || '5000', 10),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  frontendUrl: (process.env.FRONTEND_URL || 'http://localhost:5174').replace(/\/+$/, ''),
  googleOAuth: {
    clientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
    clientSecret: (process.env.GOOGLE_CLIENT_SECRET || '').trim(),
    redirectUri: (process.env.GOOGLE_REDIRECT_URI || `http://localhost:${parseInt(process.env.PORT || '5000', 10)}/api/v1/auth/google/callback`).trim(),
  },
  db: {
    dialect: (process.env.DB_DIALECT || 'mysql').toLowerCase(),
    storage: process.env.DB_STORAGE || path.resolve(__dirname, '../../data/agentshield.sqlite'),
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    name: process.env.DB_NAME || 'agentshield_ai',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    logging: process.env.DB_LOGGING === 'true',
  },
  jwt: {
    secret: requireSecret('JWT_SECRET', 32),
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },
  encryptionKey: requireSecret('ENCRYPTION_KEY', 32),
  ollamaBaseUrl: (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, ''),
  mlServiceUrl: (process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, ''),
  mlServiceTimeoutMs: parseInt(process.env.ML_SERVICE_TIMEOUT_MS || '2500', 10),
  limits: {
    maxAgentIterations: parseInt(process.env.MAX_AGENT_ITERATIONS || '10', 10),
    maxToolCallsPerTask: parseInt(process.env.MAX_TOOL_CALLS_PER_TASK || '20', 10),
    taskTimeoutMs: parseInt(process.env.TASK_TIMEOUT_MS || '300000', 10),
    commandTimeoutMs: parseInt(process.env.COMMAND_TIMEOUT_MS || '30000', 10),
    maxUploadBytes: parseInt(process.env.MAX_UPLOAD_BYTES || String(5 * 1024 * 1024), 10),
    maxFileReadBytes: 512 * 1024,
  },
  allowedProjectRoots: (process.env.ALLOWED_PROJECT_ROOTS || '')
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => path.resolve(p)),
};

module.exports = env;
