const OpenAICompatibleAdapter = require('./openaiCompatibleAdapter');

class GroqAdapter extends OpenAICompatibleAdapter {
  constructor(config = {}) {
    super({ ...config, providerName: 'Groq', baseUrl: config.baseUrl || 'https://api.groq.com/openai/v1' });
  }
}

module.exports = GroqAdapter;
