// Common interface that every LLM provider adapter must implement.
// The Agent Runtime depends exclusively on this contract.
class BaseModelAdapter {
  constructor(config = {}) {
    this.apiKey = config.apiKey || null;
    this.baseUrl = (config.baseUrl || '').replace(/\/+$/, '');
    this.timeoutMs = config.timeoutMs || 60000;
  }

  async listModels() {
    throw new Error('listModels() must be implemented by adapter');
  }

  async validateConnection() {
    try {
      const models = await this.listModels();
      return { ok: true, modelCount: models.length, message: `Connected (${models.length} models available)` };
    } catch (err) {
      return { ok: false, modelCount: 0, message: err.message };
    }
  }

  // eslint-disable-next-line no-unused-vars
  async generateResponse(params) {
    throw new Error('generateResponse() must be implemented by adapter');
  }

  // eslint-disable-next-line no-unused-vars
  async streamResponse(params, onChunk) {
    throw new Error('streamResponse() must be implemented by adapter');
  }

  async generateWithTools(params) {
    // Default implementation falls back to generateResponse with structured JSON tool guidance.
    return this.generateResponse(params);
  }
}

module.exports = BaseModelAdapter;
