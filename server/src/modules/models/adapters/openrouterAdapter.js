const OpenAICompatibleAdapter = require('./openaiCompatibleAdapter');

class OpenRouterAdapter extends OpenAICompatibleAdapter {
  constructor(config = {}) {
    super({
      ...config,
      providerName: 'OpenRouter',
      baseUrl: config.baseUrl || 'https://openrouter.ai/api/v1',
      extraHeaders: {
        'HTTP-Referer': 'http://localhost:5173',
        'X-Title': 'AgentShield AI',
      },
    });
  }
}

module.exports = OpenRouterAdapter;
