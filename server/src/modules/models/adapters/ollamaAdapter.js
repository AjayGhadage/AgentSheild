const BaseModelAdapter = require('./baseAdapter');
const env = require('../../../config/env');

class OllamaAdapter extends BaseModelAdapter {
  constructor(config = {}) {
    super({ ...config, baseUrl: config.baseUrl || env.ollamaBaseUrl });
  }

  async listModels() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetch(`${this.baseUrl}/api/tags`, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`Ollama server returned HTTP ${res.status}`);
      }
      const data = await res.json();
      const models = Array.isArray(data.models) ? data.models : [];
      return models.map((m) => ({
        modelId: m.name,
        displayName: m.name,
        contextWindow: null,
        supportsTools: true,
        supportsStreaming: true,
        isLocal: true,
        sizeBytes: m.size || null,
      }));
    } catch (err) {
      throw new Error(`Cannot reach Ollama at ${this.baseUrl}: ${err.message}`);
    } finally {
      clearTimeout(timer);
    }
  }

  async generateResponse({ model, messages, temperature = 0.2, signal }) {
    const res = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        keep_alive: '15m',
        options: { temperature, num_ctx: 4096, num_predict: 2048 },
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Ollama error (${res.status}): ${text.slice(0, 240)}`);
    }
    const data = await res.json();
    const promptTokens = data.prompt_eval_count || Math.ceil(JSON.stringify(messages).length / 4);
    const completionTokens = data.eval_count || Math.ceil((data.message?.content || '').length / 4);
    return {
      content: data.message?.content || '',
      toolCalls: [],
      usage: { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens },
    };
  }

  async streamResponse({ model, messages, temperature = 0.2, signal }, onChunk) {
    const res = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        model,
        messages,
        stream: true,
        keep_alive: '15m',
        options: { temperature, num_ctx: 4096, num_predict: 2048 },
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Ollama stream error (${res.status}): ${text.slice(0, 240)}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullContent = '';
    let promptTokens = 0;
    let completionTokens = 0;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const parsed = JSON.parse(line);
          const chunk = parsed.message?.content || '';
          if (chunk) {
            fullContent += chunk;
            if (onChunk) onChunk(chunk);
          }
          if (parsed.done) {
            promptTokens = parsed.prompt_eval_count || Math.ceil(JSON.stringify(messages).length / 4);
            completionTokens = parsed.eval_count || Math.ceil(fullContent.length / 4);
          }
        } catch {
          // skip partial json
        }
      }
    }

    return {
      content: fullContent,
      usage: { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens },
    };
  }
}

module.exports = OllamaAdapter;
