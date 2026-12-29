const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const ModelProvider = sequelize.define(
    'ModelProvider',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      key: { type: DataTypes.STRING(60), allowNull: false, unique: true },
      name: { type: DataTypes.STRING(120), allowNull: false },
      providerType: { type: DataTypes.ENUM('cloud', 'local'), allowNull: false },
      defaultBaseUrl: { type: DataTypes.STRING(500), allowNull: true },
      requiresApiKey: { type: DataTypes.BOOLEAN, defaultValue: true },
      supportsStreaming: { type: DataTypes.BOOLEAN, defaultValue: true },
      supportsTools: { type: DataTypes.BOOLEAN, defaultValue: true },
      supportsDiscovery: { type: DataTypes.BOOLEAN, defaultValue: true },
      isEnabled: { type: DataTypes.BOOLEAN, defaultValue: true },
      metadata: { type: DataTypes.JSON, defaultValue: {} },
    },
    { tableName: 'model_providers' }
  );

  const AvailableModel = sequelize.define(
    'AvailableModel',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      providerId: { type: DataTypes.UUID, allowNull: false },
      modelId: { type: DataTypes.STRING(160), allowNull: false },
      displayName: { type: DataTypes.STRING(180), allowNull: false },
      contextWindow: { type: DataTypes.INTEGER, allowNull: true },
      supportsTools: { type: DataTypes.BOOLEAN, defaultValue: true },
      supportsStreaming: { type: DataTypes.BOOLEAN, defaultValue: true },
      inputCostPer1k: { type: DataTypes.FLOAT, defaultValue: 0 },
      outputCostPer1k: { type: DataTypes.FLOAT, defaultValue: 0 },
      isLocal: { type: DataTypes.BOOLEAN, defaultValue: false },
      lastDiscoveredAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
    },
    {
      tableName: 'available_models',
      indexes: [{ unique: true, fields: ['provider_id', 'model_id'] }],
    }
  );

  const UserModelConnection = sequelize.define(
    'UserModelConnection',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      userId: { type: DataTypes.UUID, allowNull: false },
      providerKey: { type: DataTypes.STRING(60), allowNull: false },
      label: { type: DataTypes.STRING(120), allowNull: false },
      apiKeyEncrypted: { type: DataTypes.TEXT, allowNull: true },
      apiKeyMasked: { type: DataTypes.STRING(60), allowNull: true },
      baseUrl: { type: DataTypes.STRING(500), allowNull: true },
      usageMode: { type: DataTypes.ENUM('byok', 'free_tier', 'local'), defaultValue: 'byok' },
      status: { type: DataTypes.ENUM('connected', 'error', 'untested'), defaultValue: 'untested' },
      lastTestedAt: { type: DataTypes.DATE, allowNull: true },
      lastError: { type: DataTypes.STRING(500), allowNull: true },
      isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
    },
    { tableName: 'user_model_connections', indexes: [{ fields: ['organization_id', 'provider_key'] }] }
  );

  const AgentModelConfig = sequelize.define(
    'AgentModelConfig',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      agentId: { type: DataTypes.UUID, allowNull: false },
      connectionId: { type: DataTypes.UUID, allowNull: true },
      providerKey: { type: DataTypes.STRING(60), allowNull: false },
      modelName: { type: DataTypes.STRING(160), allowNull: false },
      temperature: { type: DataTypes.FLOAT, defaultValue: 0.2 },
      maxTokens: { type: DataTypes.INTEGER, defaultValue: 2048 },
      isFallback: { type: DataTypes.BOOLEAN, defaultValue: false },
    },
    { tableName: 'agent_model_configs' }
  );

  const ModelUsageLog = sequelize.define(
    'ModelUsageLog',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      userId: { type: DataTypes.UUID, allowNull: true },
      agentId: { type: DataTypes.UUID, allowNull: true },
      taskId: { type: DataTypes.UUID, allowNull: true },
      providerKey: { type: DataTypes.STRING(60), allowNull: false },
      modelName: { type: DataTypes.STRING(160), allowNull: false },
      promptTokens: { type: DataTypes.INTEGER, defaultValue: 0 },
      completionTokens: { type: DataTypes.INTEGER, defaultValue: 0 },
      totalTokens: { type: DataTypes.INTEGER, defaultValue: 0 },
      estimatedCostUsd: { type: DataTypes.FLOAT, defaultValue: 0 },
      latencyMs: { type: DataTypes.INTEGER, defaultValue: 0 },
      status: { type: DataTypes.ENUM('success', 'error', 'fallback'), defaultValue: 'success' },
      errorMessage: { type: DataTypes.STRING(500), allowNull: true },
    },
    { tableName: 'model_usage_logs', indexes: [{ fields: ['organization_id', 'created_at'] }] }
  );

  return { ModelProvider, AvailableModel, UserModelConnection, AgentModelConfig, ModelUsageLog };
};
