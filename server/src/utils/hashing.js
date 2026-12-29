const crypto = require('crypto');
const { canonicalJson } = require('./canonicalJson');

function sha256(input) {
  const data = typeof input === 'string' || Buffer.isBuffer(input)
    ? input
    : canonicalJson(input);
  return crypto.createHash('sha256').update(data).digest('hex');
}

function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''));
  const bufB = Buffer.from(String(b || ''));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

module.exports = { sha256, randomToken, safeEqual };
