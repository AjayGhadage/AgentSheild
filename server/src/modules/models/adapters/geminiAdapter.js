const BaseModelAdapter = require('./baseAdapter');

class GeminiAdapter extends BaseModelAdapter {
  constructor(config = {}) {
    super({ ...config, baseUrl: config.baseUrl || 'https://generativelanguage.googleapis.com/v1beta' });
  }

  async listModels() {
    if (!this.apiKey) throw new Error('Google Gemini API key is required');
    const res = await fetch(`${this.baseUrl}/models?key=${encodeURIComponent(this.apiKey)}`);
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Gemini error (${res.status}): ${text.slice(0, 200)}`);
    }
    const data = await res.json();
    const models = Array.isArray(data.models) ? data.models : [];
    return models
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => ({
        modelId: String(m.name || '').replace(/^models\//, ''),
        displayName: m.displayName || m.name,
        contextWindow: m.inputTokenLimit || null,
        supportsTools: true,
        supportsStreaming: true,
        isLocal: false,
      }));
  }

  _buildRequestBody({ messages, tools = null, temperature = 0.2, maxTokens = 4096 }) {
    const systemText = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    const contents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(m.content || '') }],
      }));

    const body = {
      contents,
      generationConfig: { temperature, maxOutputTokens: maxTokens },
    };
    if (systemText) {
      body.systemInstruction = { parts: [{ text: systemText }] };
    }
    if (Array.isArray(tools) && tools.length > 0) {
      body.tools = [
        {
          functionDeclarations: tools.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: t.parameters || { type: 'object', properties: {} },
          })),
        },
      ];
    }
    return body;
  }

  async generateResponse(params) {
    if (!this.apiKey) throw new Error('Google Gemini API key is required');
    const body = this._buildRequestBody(params);
    const res = await fetch(
      `${this.baseUrl}/models/${encodeURIComponent(params.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: params.signal,
        body: JSON.stringify(body),
      }
    );
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Gemini completion failed (${res.status}): ${text.slice(0, 240)}`);
    }
    const data = await res.json();
    const parts = data.candidates?.[0]?.content?.parts || [];
    const content = parts.filter((p) => typeof p.text === 'string').map((p) => p.text).join('');
    const toolCalls = parts
      .filter((p) => p.functionCall)
      .map((p, idx) => ({
        id: `gemini-tc-${Date.now()}-${idx}`,
        name: p.functionCall.name,
        arguments: p.functionCall.args || {},
      }));
    return {
      content,
      toolCalls,
      usage: {
        promptTokens: data.usageMetadata?.promptTokenCount || 0,
        completionTokens: data.usageMetadata?.candidatesTokenCount || 0,
        totalTokens: data.usageMetadata?.totalTokenCount || 0,
      },
    };
  }

  async generateWithTools(params) {
    return this.generateResponse(params);
  }

  async streamResponse(params, onChunk) {
    const result = await this.generateResponse(params);
    if (result.content && onChunk) onChunk(result.content);
    return result;
  }
}

module.exports = GeminiAdapter;
