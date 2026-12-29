const crypto = require('crypto');

const USERS = new Map([
  ['alice@example.com', { id: 'u1', email: 'alice@example.com', passwordHash: crypto.createHash('sha256').update('correct-horse-battery').digest('hex'), role: 'developer' }],
]);

function hashPassword(password) {
  return crypto.createHash('sha256').update(String(password)).digest('hex');
}

/**
 * Verify login credentials securely.
 * Returns { ok: true, user } on success, otherwise { ok: false, error }.
 */
function verifyLogin(email, password) {
  const user = USERS.get(String(email || '').toLowerCase());
  if (!user) {
    // Do not reveal whether email exists.
    return { ok: false, error: 'Invalid credentials' };
  }

  // Guard against missing or non‑string passwords.
  if (typeof password !== 'string' || password.length === 0) {
    return { ok: false, error: 'Invalid credentials' };
  }

  const providedHash = Buffer.from(hashPassword(password), 'hex');
  const storedHash = Buffer.from(user.passwordHash, 'hex');

  // Use timing‑safe comparison to mitigate timing attacks.
  const hashesMatch =
    providedHash.length === storedHash.length &&
    crypto.timingSafeEqual(providedHash, storedHash);

  if (!hashesMatch) {
    return { ok: false, error: 'Invalid credentials' };
  }

  return { ok: true, user: { id: user.id, email: user.email, role: user.role } };
}

/**
 * Verify a session token of the form "prefix.timestamp".
 * The token is considered valid if the prefix starts with "tok_" and the timestamp is in the future.
 */
function verifySessionToken(token, nowMs = Date.now()) {
  if (!token || typeof token !== 'string') return { valid: false };
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };
  const [prefix, ts] = parts;
  if (!prefix.startsWith('tok_')) return { valid: false };
  const expiresAt = Number(ts);
  if (!Number.isFinite(expiresAt)) return { valid: false };
  // Token is valid only if current time is before the expiry timestamp.
  if (nowMs >= expiresAt) return { valid: false };
  return { valid: true, prefix };
}

module.exports = { hashPassword, verifyLogin, verifySessionToken };
