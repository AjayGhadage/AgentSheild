const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const Agent = sequelize.define(
    'Agent',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      createdBy: { type: DataTypes.UUID, allowNull: true },
      name: { type: DataTypes.STRING(120), allowNull: false },
      description: { type: DataTypes.TEXT, allowNull: true },
      purpose: { type: DataTypes.STRING(255), allowNull: true },
      profileType: {
        type: DataTypes.ENUM('coding', 'research', 'data_analysis', 'document', 'general', 'custom'),
        defaultValue: 'general',
      },
      agentSource: { type: DataTypes.ENUM('builtin', 'external'), defaultValue: 'builtin' },
      status: { type: DataTypes.ENUM('active', 'paused', 'archived'), defaultValue: 'active' },
      instructions: { type: DataTypes.TEXT('long'), allowNull: true },
      providerKey: { type: DataTypes.STRING(60), allowNull: true },
      modelName: { type: DataTypes.STRING(160), allowNull: true },
      fallbackProviderKey: { type: DataTypes.STRING(60), allowNull: true },
      fallbackModelName: { type: DataTypes.STRING(160), allowNull: true },
      projectAccess: { type: DataTypes.JSON, defaultValue: { allowAllProjects: false, projectIds: [] } },
      memorySettings: {
        type: DataTypes.JSON,
        defaultValue: { enabled: true, maxItems: 50, requireInspection: true },
      },
      securityPolicyId: { type: DataTypes.UUID, allowNull: true },
      runtimeSettings: {
        type: DataTypes.JSON,
        defaultValue: { temperature: 0.2, maxIterations: 8, maxToolCalls: 16 },
      },
      metadata: { type: DataTypes.JSON, defaultValue: {} },
    },
    { tableName: 'agents', indexes: [{ fields: ['organization_id'] }] }
  );

  const AgentCredential = sequelize.define(
    'AgentCredential',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      agentId: { type: DataTypes.UUID, allowNull: false },
      name: { type: DataTypes.STRING(120), allowNull: false },
      keyPrefix: { type: DataTypes.STRING(24), allowNull: false },
      keyHash: { type: DataTypes.STRING(128), allowNull: false, unique: true },
      scopes: { type: DataTypes.JSON, defaultValue: ['inspect', 'tools:execute', 'memory', 'rag'] },
      isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
      lastUsedAt: { type: DataTypes.DATE, allowNull: true },
      expiresAt: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'agent_credentials', indexes: [{ fields: ['agent_id'] }] }
  );

  const AgentTool = sequelize.define(
    'AgentTool',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      agentId: { type: DataTypes.UUID, allowNull: false },
      toolId: { type: DataTypes.UUID, allowNull: false },
      isEnabled: { type: DataTypes.BOOLEAN, defaultValue: true },
      requiresApproval: { type: DataTypes.BOOLEAN, defaultValue: false },
      constraints: { type: DataTypes.JSON, defaultValue: {} },
    },
    {
      tableName: 'agent_tools',
      indexes: [{ unique: true, fields: ['agent_id', 'tool_id'] }],
    }
  );

  return { Agent, AgentCredential, AgentTool };
};
