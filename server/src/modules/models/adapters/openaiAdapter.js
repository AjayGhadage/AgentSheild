const OpenAICompatibleAdapter = require('./openaiCompatibleAdapter');

class OpenAIAdapter extends OpenAICompatibleAdapter {
  constructor(config = {}) {
    super({ ...config, providerName: 'OpenAI', baseUrl: config.baseUrl || 'https://api.openai.com/v1' });
  }
}

module.exports = OpenAIAdapter;
