const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const Conversation = sequelize.define(
    'Conversation',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      userId: { type: DataTypes.UUID, allowNull: false },
      agentId: { type: DataTypes.UUID, allowNull: true },
      projectId: { type: DataTypes.UUID, allowNull: true },
      title: { type: DataTypes.STRING(200), defaultValue: 'New conversation' },
      isArchived: { type: DataTypes.BOOLEAN, defaultValue: false },
      lastMessageAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
    },
    { tableName: 'conversations', indexes: [{ fields: ['organization_id', 'user_id'] }] }
  );

  const Message = sequelize.define(
    'Message',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      conversationId: { type: DataTypes.UUID, allowNull: false },
      taskId: { type: DataTypes.UUID, allowNull: true },
      role: { type: DataTypes.ENUM('user', 'assistant', 'system', 'tool'), allowNull: false },
      content: { type: DataTypes.TEXT('long'), allowNull: false },
      securityStatus: { type: DataTypes.ENUM('safe', 'warning', 'blocked', 'escalated', 'redacted'), defaultValue: 'safe' },
      metadata: { type: DataTypes.JSON, defaultValue: {} },
    },
    { tableName: 'messages', indexes: [{ fields: ['conversation_id'] }] }
  );

  const AgentTask = sequelize.define(
    'AgentTask',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      conversationId: { type: DataTypes.UUID, allowNull: true },
      agentId: { type: DataTypes.UUID, allowNull: true },
      projectId: { type: DataTypes.UUID, allowNull: true },
      userId: { type: DataTypes.UUID, allowNull: false },
      idempotencyKey: { type: DataTypes.STRING(128), allowNull: true, unique: true },
      inputPrompt: { type: DataTypes.TEXT('long'), allowNull: false },
      status: {
        type: DataTypes.ENUM('queued', 'planning', 'running', 'awaiting_approval', 'paused', 'completed', 'blocked', 'cancelled', 'failed'),
        defaultValue: 'queued',
      },
      plan: { type: DataTypes.JSON, defaultValue: [] },
      finalResponse: { type: DataTypes.TEXT('long'), allowNull: true },
      errorMessage: { type: DataTypes.TEXT, allowNull: true },
      providerKey: { type: DataTypes.STRING(60), allowNull: true },
      modelName: { type: DataTypes.STRING(160), allowNull: true },
      iterations: { type: DataTypes.INTEGER, defaultValue: 0 },
      toolCallsCount: { type: DataTypes.INTEGER, defaultValue: 0 },
      securitySummary: {
        type: DataTypes.JSON,
        defaultValue: { highestRisk: 0, blockedCount: 0, escalatedCount: 0, allowedCount: 0, status: 'safe' },
      },
      startedAt: { type: DataTypes.DATE, allowNull: true },
      completedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'agent_tasks', indexes: [{ fields: ['organization_id', 'status'] }] }
  );

  const ExecutionStep = sequelize.define(
    'ExecutionStep',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      taskId: { type: DataTypes.UUID, allowNull: false },
      stepIndex: { type: DataTypes.INTEGER, allowNull: false },
      stepType: {
        type: DataTypes.ENUM('plan', 'thought', 'tool_call', 'security_check', 'approval_wait', 'observation', 'response', 'error'),
        allowNull: false,
      },
      title: { type: DataTypes.STRING(220), allowNull: false },
      status: {
        type: DataTypes.ENUM('pending', 'running', 'completed', 'blocked', 'awaiting_approval', 'failed', 'skipped'),
        defaultValue: 'completed',
      },
      toolName: { type: DataTypes.STRING(80), allowNull: true },
      inputPayload: { type: DataTypes.JSON, defaultValue: null },
      outputPayload: { type: DataTypes.JSON, defaultValue: null },
      decision: { type: DataTypes.STRING(30), allowNull: true },
      riskScore: { type: DataTypes.FLOAT, allowNull: true },
      durationMs: { type: DataTypes.INTEGER, defaultValue: 0 },
    },
    { tableName: 'execution_steps', indexes: [{ fields: ['task_id', 'step_index'] }] }
  );

  const ExecutionRecord = sequelize.define(
    'ExecutionRecord',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      taskId: { type: DataTypes.UUID, allowNull: true },
      agentId: { type: DataTypes.UUID, allowNull: true },
      projectId: { type: DataTypes.UUID, allowNull: true },
      operationType: { type: DataTypes.STRING(60), allowNull: false },
      resource: { type: DataTypes.STRING(500), allowNull: true },
      command: { type: DataTypes.TEXT, allowNull: true },
      sandboxMode: { type: DataTypes.STRING(40), allowNull: true },
      decision: { type: DataTypes.STRING(30), allowNull: false },
      exitCode: { type: DataTypes.INTEGER, allowNull: true },
      durationMs: { type: DataTypes.INTEGER, defaultValue: 0 },
      stdoutPreview: { type: DataTypes.TEXT, allowNull: true },
      stderrPreview: { type: DataTypes.TEXT, allowNull: true },
      metadata: { type: DataTypes.JSON, defaultValue: {} },
    },
    { tableName: 'execution_records', indexes: [{ fields: ['organization_id', 'operation_type'] }] }
  );

  return { Conversation, Message, AgentTask, ExecutionStep, ExecutionRecord };
};
