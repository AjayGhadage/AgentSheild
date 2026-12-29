const BaseModelAdapter = require('./baseAdapter');

// Shared helper for OpenAI-compatible chat completions APIs (OpenAI, Groq, OpenRouter).
class OpenAICompatibleAdapter extends BaseModelAdapter {
  constructor(config = {}) {
    super(config);
    this.providerName = config.providerName || 'OpenAI-Compatible';
    this.extraHeaders = config.extraHeaders || {};
  }

  _headers() {
    const h = { 'Content-Type': 'application/json', ...this.extraHeaders };
    if (this.apiKey) h.Authorization = `Bearer ${this.apiKey}`;
    return h;
  }

  async listModels() {
    if (!this.apiKey) throw new Error(`${this.providerName} API key is required`);
    const res = await fetch(`${this.baseUrl}/models`, { headers: this._headers() });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`${this.providerName} error (${res.status}): ${text.slice(0, 200)}`);
    }
    const data = await res.json();
    const list = Array.isArray(data.data) ? data.data : [];
    return list
      .filter((m) => m.id)
      .slice(0, 80)
      .map((m) => ({
        modelId: m.id,
        displayName: m.name || m.id,
        contextWindow: m.context_length || m.context_window || null,
        supportsTools: true,
        supportsStreaming: true,
        isLocal: false,
      }));
  }

  async generateResponse({ model, messages, temperature = 0.2, maxTokens = 2048, signal }) {
    if (!this.apiKey) throw new Error(`${this.providerName} API key is required`);
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: this._headers(),
      signal,
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
        stream: false,
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`${this.providerName} completion failed (${res.status}): ${text.slice(0, 240)}`);
    }
    const data = await res.json();
    const choice = data.choices?.[0];
    return {
      content: choice?.message?.content || '',
      toolCalls: choice?.message?.tool_calls || [],
      usage: {
        promptTokens: data.usage?.prompt_tokens || 0,
        completionTokens: data.usage?.completion_tokens || 0,
        totalTokens: data.usage?.total_tokens || 0,
      },
      raw: data,
    };
  }

  async streamResponse({ model, messages, temperature = 0.2, maxTokens = 2048, signal }, onChunk) {
    if (!this.apiKey) throw new Error(`${this.providerName} API key is required`);
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: this._headers(),
      signal,
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
        stream: true,
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`${this.providerName} stream failed (${res.status}): ${text.slice(0, 240)}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullContent = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const dataStr = trimmed.slice(5).trim();
        if (dataStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(dataStr);
          const delta = parsed.choices?.[0]?.delta?.content || '';
          if (delta) {
            fullContent += delta;
            if (onChunk) onChunk(delta);
          }
        } catch {
          // ignore malformed SSE chunk
        }
      }
    }

    return {
      content: fullContent,
      usage: {
        promptTokens: Math.ceil(JSON.stringify(messages).length / 4),
        completionTokens: Math.ceil(fullContent.length / 4),
        totalTokens: Math.ceil((JSON.stringify(messages).length + fullContent.length) / 4),
      },
    };
  }

  async generateWithTools({ model, messages, tools, temperature = 0.2, maxTokens = 2048, signal }) {
    if (!this.apiKey) throw new Error(`${this.providerName} API key is required`);
    const body = {
      model,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: false,
    };
    if (Array.isArray(tools) && tools.length > 0) {
      body.tools = tools.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters || { type: 'object', properties: {} },
        },
      }));
      body.tool_choice = 'auto';
    }
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: this._headers(),
      signal,
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`${this.providerName} tool completion failed (${res.status}): ${text.slice(0, 240)}`);
    }
    const data = await res.json();
    const msg = data.choices?.[0]?.message || {};
    const toolCalls = (msg.tool_calls || []).map((tc) => {
      let args = {};
      try {
        args = typeof tc.function?.arguments === 'string' ? JSON.parse(tc.function.arguments) : tc.function?.arguments || {};
      } catch {
        args = {};
      }
      return {
        id: tc.id,
        name: tc.function?.name,
        arguments: args,
      };
    });
    return {
      content: msg.content || '',
      toolCalls,
      usage: {
        promptTokens: data.usage?.prompt_tokens || 0,
        completionTokens: data.usage?.completion_tokens || 0,
        totalTokens: data.usage?.total_tokens || 0,
      },
    };
  }
}

module.exports = OpenAICompatibleAdapter;
