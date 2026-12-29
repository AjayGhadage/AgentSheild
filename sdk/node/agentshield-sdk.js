/**
 * AgentShield AI — Node.js SDK for External Agents
 * Works with LangChain.js, LangGraph.js, and custom Node.js agents.
 */
class AgentShieldClient {
  constructor({ apiKey, baseUrl = 'http://localhost:5000/api/v1' }) {
    if (!apiKey) throw new Error('AgentShieldClient requires an agent API key (ask_...)');
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  async _post(path, body) {
    const res = await fetch(`${this.baseUrl}/gateway${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-AgentShield-Key': this.apiKey,
      },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    return { status: res.status, ...json };
  }

  inspect(payload) {
    return this._post('/inspect', payload);
  }

  inspectPrompt(prompt) {
    return this.inspect({ operationType: 'prompt', prompt });
  }

  inspectToolCall(toolName, params = {}, resource = null) {
    return this.inspect({ operationType: 'tool_execute', toolName, params, resource: resource || toolName });
  }

  writeMemory(key, content, memoryType = 'fact') {
    return this._post('/memory/write', { key, content, memoryType });
  }

  retrieveRAG(query) {
    return this._post('/rag/retrieve', { query });
  }

  /**
   * Wraps any protected tool function so AgentShield enforces policy before execution.
   */
  protectTool(toolName, fn) {
    return async (params) => {
      const check = await this.inspectToolCall(toolName, params);
      if (!check.success || check.data?.decision !== 'ALLOW') {
        const reason = check.data?.reason || check.error?.message || 'Blocked by AgentShield';
        throw new Error(`AgentShield blocked tool "${toolName}": ${reason}`);
      }
      return fn(params);
    };
  }
}

module.exports = { AgentShieldClient };
