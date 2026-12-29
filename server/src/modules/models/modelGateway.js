const OpenAIAdapter = require('./adapters/openaiAdapter');
const AnthropicAdapter = require('./adapters/anthropicAdapter');
const GeminiAdapter = require('./adapters/geminiAdapter');
const GroqAdapter = require('./adapters/groqAdapter');
const OpenRouterAdapter = require('./adapters/openrouterAdapter');
const OllamaAdapter = require('./adapters/ollamaAdapter');
const { UserModelConnection, ModelProvider, AvailableModel, ModelUsageLog } = require('../../database');
const { decrypt } = require('../../services/encryption');
const env = require('../../config/env');
const logger = require('../../config/logger');

const ADAPTER_REGISTRY = {
  openai: OpenAIAdapter,
  anthropic: AnthropicAdapter,
  gemini: GeminiAdapter,
  groq: GroqAdapter,
  openrouter: OpenRouterAdapter,
  ollama: OllamaAdapter,
};

function estimateCost(providerKey, modelName, promptTokens, completionTokens) {
  if (providerKey === 'ollama') return 0;
  const lower = String(modelName || '').toLowerCase();
  if (lower.includes('free') || providerKey === 'groq') return 0;
  const inRate = lower.includes('mini') || lower.includes('flash') || lower.includes('haiku') ? 0.00015 : 0.003;
  const outRate = lower.includes('mini') || lower.includes('flash') || lower.includes('haiku') ? 0.0006 : 0.015;
  return Number((((promptTokens / 1000) * inRate) + ((completionTokens / 1000) * outRate)).toFixed(6));
}

function createAdapter(providerKey, config = {}) {
  const AdapterClass = ADAPTER_REGISTRY[providerKey];
  if (!AdapterClass) {
    throw new Error(`Unsupported model provider: ${providerKey}`);
  }
  return new AdapterClass(config);
}

async function resolveConnection({ organizationId, providerKey }) {
  const key = providerKey || 'ollama';
  const conn = await UserModelConnection.findOne({
    where: { organizationId, providerKey: key, isActive: true },
    order: [['updatedAt', 'DESC']],
  });

  if (conn) {
    return {
      connection: conn,
      providerKey: key,
      apiKey: conn.apiKeyEncrypted ? decrypt(conn.apiKeyEncrypted) : null,
      baseUrl: conn.baseUrl || undefined,
    };
  }

  if (key === 'ollama') {
    return { connection: null, providerKey: 'ollama', apiKey: null, baseUrl: env.ollamaBaseUrl };
  }

  throw new Error(`No active API connection configured for provider "${key}". Configure it in Settings → Models.`);
}

async function discoverModels({ organizationId, providerKey, apiKey, baseUrl }) {
  const adapter = createAdapter(providerKey, { apiKey, baseUrl });
  const models = await adapter.listModels();

  const provider = await ModelProvider.findOne({ where: { key: providerKey } });
  if (provider && models.length > 0) {
    for (const m of models.slice(0, 60)) {
      await AvailableModel.upsert({
        providerId: provider.id,
        modelId: m.modelId,
        displayName: m.displayName || m.modelId,
        contextWindow: m.contextWindow || null,
        supportsTools: Boolean(m.supportsTools),
        supportsStreaming: Boolean(m.supportsStreaming),
        isLocal: Boolean(m.isLocal),
        lastDiscoveredAt: new Date(),
      });
    }
  }
  return models;
}

function combineSignals(userSignal, timeoutMs) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`Provider request timed out after ${Math.round(timeoutMs / 1000)}s`));
  }, timeoutMs);
  const onUserAbort = () => controller.abort(userSignal.reason || new Error('Cancelled by user'));
  if (userSignal) {
    if (userSignal.aborted) onUserAbort();
    else userSignal.addEventListener('abort', onUserAbort, { once: true });
  }
  return {
    signal: controller.signal,
    wasTimedOut: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (userSignal) userSignal.removeEventListener('abort', onUserAbort);
    },
  };
}

async function getAutoFallbackAttempts(organizationId, primaryProvider) {
  const fallbacks = [];
  const candidates = [
    { providerKey: 'groq', modelName: 'openai/gpt-oss-20b' },
    { providerKey: 'gemini', modelName: 'gemini-3.1-flash-lite' },
    { providerKey: 'groq', modelName: 'openai/gpt-oss-120b' },
  ];
  const activeConns = await UserModelConnection.findAll({
    where: { organizationId, status: 'connected', isActive: true },
    attributes: ['providerKey'],
  }).catch(() => []);
  const activeSet = new Set(activeConns.map((c) => c.providerKey));

  for (const c of candidates) {
    if (c.providerKey !== primaryProvider && activeSet.has(c.providerKey)) {
      fallbacks.push(c);
    }
  }
  return fallbacks;
}

async function invokeModel({
  organizationId,
  userId,
  agentId,
  taskId,
  providerKey,
  modelName,
  fallbackProviderKey,
  fallbackModelName,
  messages,
  temperature = 0.2,
  maxTokens = 2048,
  stream = false,
  tools = null,
  onChunk = null,
  signal = null,
}) {
  const attempts = [{ providerKey: providerKey || 'ollama', modelName }];
  if (fallbackProviderKey && fallbackModelName && !(fallbackProviderKey === attempts[0].providerKey && fallbackModelName === attempts[0].modelName)) {
    attempts.push({ providerKey: fallbackProviderKey, modelName: fallbackModelName });
  }
  // Always append a healthy cross-provider cloud fallback so 503/rate-limits/hangs NEVER stall the user!
  const autoFallbacks = await getAutoFallbackAttempts(organizationId, attempts[0].providerKey);
  for (const fb of autoFallbacks) {
    if (!attempts.some((a) => a.providerKey === fb.providerKey && a.modelName === fb.modelName)) {
      attempts.push(fb);
    }
  }

  let lastError = null;
  for (let i = 0; i < attempts.length; i++) {
    if (signal?.aborted) throw new Error('Cancelled by user');
    const attempt = attempts[i];
    const start = Date.now();
    // Cloud providers fail over fast at 18s (instead of hanging 90+ seconds on 503 spikes!).
    const perCallTimeoutMs = attempt.providerKey === 'ollama' ? 180000 : 18000;
    const callSig = combineSignals(signal, perCallTimeoutMs);
    try {
      const resolved = await resolveConnection({ organizationId, providerKey: attempt.providerKey });
      const adapter = createAdapter(resolved.providerKey, { apiKey: resolved.apiKey, baseUrl: resolved.baseUrl });

      // If no model was explicitly selected for Ollama, discover first available model dynamically.
      let targetModel = attempt.modelName;
      if (!targetModel && resolved.providerKey === 'ollama') {
        const discovered = await adapter.listModels();
        if (discovered.length === 0) {
          throw new Error('Ollama is reachable, but no local models are installed.');
        }
        targetModel = discovered[0].modelId;
      }
      if (!targetModel) {
        throw new Error(`No model selected for provider "${resolved.providerKey}".`);
      }

      const hasNativeTools = Array.isArray(tools) && tools.length > 0 && ['openai', 'groq', 'openrouter', 'gemini'].includes(resolved.providerKey);
      const result = hasNativeTools
        ? await adapter.generateWithTools({ model: targetModel, messages, tools, temperature, maxTokens, signal: callSig.signal })
        : stream
        ? await adapter.streamResponse({ model: targetModel, messages, temperature, maxTokens, signal: callSig.signal }, onChunk)
        : await adapter.generateResponse({ model: targetModel, messages, temperature, maxTokens, signal: callSig.signal });

      const latencyMs = Date.now() - start;
      const usage = result.usage || { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
      const estimatedCostUsd = estimateCost(resolved.providerKey, targetModel, usage.promptTokens, usage.completionTokens);

      await ModelUsageLog.create({
        organizationId,
        userId: userId || null,
        agentId: agentId || null,
        taskId: taskId || null,
        providerKey: resolved.providerKey,
        modelName: targetModel,
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        totalTokens: usage.totalTokens || usage.promptTokens + usage.completionTokens,
        estimatedCostUsd,
        latencyMs,
        status: i > 0 ? 'fallback' : 'success',
      }).catch(() => {});

      return {
        ...result,
        providerKey: resolved.providerKey,
        modelName: targetModel,
        latencyMs,
        estimatedCostUsd,
      };
    } catch (err) {
      lastError = err;
      logger.warn(`Model invocation failed for ${attempt.providerKey}/${attempt.modelName}`, { error: err.message });
      await ModelUsageLog.create({
        organizationId,
        userId: userId || null,
        agentId: agentId || null,
        taskId: taskId || null,
        providerKey: attempt.providerKey,
        modelName: attempt.modelName || 'unspecified',
        latencyMs: Date.now() - start,
        status: 'error',
        errorMessage: String(callSig.wasTimedOut() ? `Timed out after ${Math.round(perCallTimeoutMs / 1000)}s (auto-failing over)` : err.message || '').slice(0, 480),
      }).catch(() => {});
      if (signal?.aborted) throw err;
    } finally {
      callSig.cleanup();
    }
  }

  throw lastError || new Error('All configured model providers failed.');
}

module.exports = {
  createAdapter,
  resolveConnection,
  discoverModels,
  invokeModel,
  ADAPTER_REGISTRY,
};
