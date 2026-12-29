const test = require('node:test');
const assert = require('node:assert/strict');
const { verifyLogin, verifySessionToken } = require('../src/auth');

test('verifyLogin accepts valid credentials', () => {
  const result = verifyLogin('alice@example.com', 'correct-horse-battery');
  assert.equal(result.ok, true);
  assert.equal(result.user.email, 'alice@example.com');
});

test('verifyLogin rejects wrong password', () => {
  const result = verifyLogin('alice@example.com', 'wrong-password');
  assert.equal(result.ok, false);
});

test('verifySessionToken rejects expired token', () => {
  const expired = `tok_abc.${Date.now() - 60_000}`;
  assert.equal(verifySessionToken(expired).valid, false);
});

test('verifySessionToken accepts future unexpired token', () => {
  const valid = `tok_abc.${Date.now() + 60_000}`;
  assert.equal(verifySessionToken(valid).valid, true);
});
