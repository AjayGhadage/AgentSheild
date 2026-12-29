const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const Tool = sequelize.define(
    'Tool',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      key: { type: DataTypes.STRING(80), allowNull: false, unique: true },
      name: { type: DataTypes.STRING(120), allowNull: false },
      description: { type: DataTypes.TEXT, allowNull: false },
      category: {
        type: DataTypes.ENUM('filesystem', 'execution', 'memory', 'rag', 'analysis', 'external'),
        allowNull: false,
      },
      operationType: { type: DataTypes.STRING(60), allowNull: false },
      riskLevel: { type: DataTypes.ENUM('low', 'medium', 'high', 'critical'), defaultValue: 'low' },
      requiresApprovalByDefault: { type: DataTypes.BOOLEAN, defaultValue: false },
      inputSchema: { type: DataTypes.JSON, defaultValue: {} },
      isSystem: { type: DataTypes.BOOLEAN, defaultValue: true },
      isEnabled: { type: DataTypes.BOOLEAN, defaultValue: true },
    },
    { tableName: 'tools' }
  );

  const ToolPermission = sequelize.define(
    'ToolPermission',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      toolId: { type: DataTypes.UUID, allowNull: false },
      agentId: { type: DataTypes.UUID, allowNull: true },
      effect: { type: DataTypes.ENUM('allow', 'deny', 'require_approval'), defaultValue: 'allow' },
      scopeConstraints: { type: DataTypes.JSON, defaultValue: {} },
      isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
    },
    { tableName: 'tool_permissions', indexes: [{ fields: ['organization_id', 'tool_id'] }] }
  );

  const SecurityPolicy = sequelize.define(
    'SecurityPolicy',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      name: { type: DataTypes.STRING(140), allowNull: false },
      description: { type: DataTypes.TEXT, allowNull: true },
      mode: { type: DataTypes.ENUM('enforce', 'monitor', 'strict'), defaultValue: 'enforce' },
      isDefault: { type: DataTypes.BOOLEAN, defaultValue: false },
      isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
      thresholds: {
        type: DataTypes.JSON,
        defaultValue: { lowMax: 30, mediumMax: 60, highMax: 80, criticalMin: 81 },
      },
      weights: {
        type: DataTypes.JSON,
        defaultValue: { prompt: 0.2, behavior: 0.2, tool: 0.2, rag: 0.15, memory: 0.1, data: 0.15 },
      },
      rules: { type: DataTypes.JSON, defaultValue: [] },
      mandatoryBlocks: {
        type: DataTypes.JSON,
        defaultValue: ['prompt_injection_critical', 'secret_leak', 'path_traversal', 'protected_file_access', 'sandbox_escape', 'memory_poisoning'],
      },
      requireApprovalFor: {
        type: DataTypes.JSON,
        defaultValue: ['file_delete'],
      },
      failClosedOnSensitive: { type: DataTypes.BOOLEAN, defaultValue: true },
    },
    { tableName: 'security_policies', indexes: [{ fields: ['organization_id'] }] }
  );

  const PolicyAssignment = sequelize.define(
    'PolicyAssignment',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      policyId: { type: DataTypes.UUID, allowNull: false },
      targetType: { type: DataTypes.ENUM('organization', 'agent', 'project'), allowNull: false },
      targetId: { type: DataTypes.UUID, allowNull: false },
      priority: { type: DataTypes.INTEGER, defaultValue: 10 },
    },
    { tableName: 'policy_assignments', indexes: [{ fields: ['organization_id', 'target_type', 'target_id'] }] }
  );

  return { Tool, ToolPermission, SecurityPolicy, PolicyAssignment };
};
