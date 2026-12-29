const winston = require('winston');
const env = require('./env');

const SECRET_KEYS = /api[-_]?key|password|token|secret|authorization|credential/i;

function redactObject(value, depth = 0) {
  if (depth > 5 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value
      .replace(/sk-[a-zA-Z0-9_-]{16,}/g, '[REDACTED_API_KEY]')
      .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_API_KEY]')
      .replace(/gsk_[a-zA-Z0-9_-]{16,}/g, '[REDACTED_API_KEY]')
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
  }
  if (Array.isArray(value)) return value.map((item) => redactObject(item, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SECRET_KEYS.test(k) ? '[REDACTED]' : redactObject(v, depth + 1);
    }
    return out;
  }
  return value;
}

const redactFormat = winston.format((info) => {
  const cleaned = redactObject(info);
  return Object.assign(info, cleaned);
});

const logger = winston.createLogger({
  level: env.isProd ? 'info' : 'debug',
  format: winston.format.combine(
    winston.format.timestamp(),
    redactFormat(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console({
      format: env.isProd
        ? winston.format.json()
        : winston.format.combine(
            winston.format.colorize(),
            winston.format.printf(({ timestamp, level, message, ...meta }) => {
              const extra = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
              return `${timestamp} [${level}] ${message}${extra}`;
            })
          ),
    }),
  ],
});

module.exports = logger;
