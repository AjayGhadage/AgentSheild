const BaseModelAdapter = require('./baseAdapter');

class AnthropicAdapter extends BaseModelAdapter {
  constructor(config = {}) {
    super({ ...config, baseUrl: config.baseUrl || 'https://api.anthropic.com' });
  }

  async listModels() {
    if (!this.apiKey) throw new Error('Anthropic API key is required');
    // Use Anthropic models endpoint when available
    const res = await fetch(`${this.baseUrl}/v1/models`, {
      headers: {
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Anthropic error (${res.status}): ${text.slice(0, 200)}`);
    }
    const data = await res.json();
    const list = Array.isArray(data.data) ? data.data : [];
    return list.map((m) => ({
      modelId: m.id,
      displayName: m.display_name || m.id,
      contextWindow: 200000,
      supportsTools: true,
      supportsStreaming: true,
      isLocal: false,
    }));
  }

  _splitSystem(messages) {
    const systemParts = [];
    const rest = [];
    for (const m of messages) {
      if (m.role === 'system') systemParts.push(m.content);
      else rest.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '') });
    }
    return { system: systemParts.join('\n\n'), messages: rest };
  }

  async generateResponse({ model, messages, temperature = 0.2, maxTokens = 2048, signal }) {
    if (!this.apiKey) throw new Error('Anthropic API key is required');
    const split = this._splitSystem(messages);
    const res = await fetch(`${this.baseUrl}/v1/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      signal,
      body: JSON.stringify({
        model,
        system: split.system || undefined,
        messages: split.messages,
        max_tokens: maxTokens,
        temperature,
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Anthropic completion failed (${res.status}): ${text.slice(0, 240)}`);
    }
    const data = await res.json();
    const content = (data.content || [])
      .filter((c) => c.type === 'text')
      .map((c) => c.text)
      .join('');
    return {
      content,
      toolCalls: [],
      usage: {
        promptTokens: data.usage?.input_tokens || 0,
        completionTokens: data.usage?.output_tokens || 0,
        totalTokens: (data.usage?.input_tokens || 0) + (data.usage?.output_tokens || 0),
      },
    };
  }

  async streamResponse(params, onChunk) {
    const result = await this.generateResponse(params);
    if (result.content && onChunk) onChunk(result.content);
    return result;
  }
}

module.exports = AnthropicAdapter;
