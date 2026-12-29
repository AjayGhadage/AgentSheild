const env = require('../config/env');
const logger = require('../config/logger');

// Circuit-breaker cache so security inspections stay <5ms when the optional
// Python FastAPI ML service (port 8000) is not running locally.
let healthCache = { ok: false, checkedAt: 0 };
const RETRY_INTERVAL_MS = 30000;

async function callMLService(endpoint, payload) {
  if (!healthCache.ok && Date.now() - healthCache.checkedAt < RETRY_INTERVAL_MS) {
    return null;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.min(env.mlServiceTimeoutMs, 1500));
  try {
    const res = await fetch(`${env.mlServiceUrl}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      logger.warn(`ML service ${endpoint} returned HTTP ${res.status}`);
      return null;
    }
    healthCache = { ok: true, checkedAt: Date.now() };
    return await res.json();
  } catch {
    healthCache = { ok: false, checkedAt: Date.now() };
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function checkMLHealth() {
  if (Date.now() - healthCache.checkedAt < RETRY_INTERVAL_MS) return healthCache.ok;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 600);
  try {
    const res = await fetch(`${env.mlServiceUrl}/health`, { signal: controller.signal });
    healthCache = { ok: res.ok, checkedAt: Date.now() };
    return res.ok;
  } catch {
    healthCache = { ok: false, checkedAt: Date.now() };
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = { callMLService, checkMLHealth };
