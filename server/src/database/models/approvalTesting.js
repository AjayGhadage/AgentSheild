const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const ApprovalRequest = sequelize.define(
    'ApprovalRequest',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      assessmentId: { type: DataTypes.UUID, allowNull: true },
      taskId: { type: DataTypes.UUID, allowNull: true },
      agentId: { type: DataTypes.UUID, allowNull: true },
      projectId: { type: DataTypes.UUID, allowNull: true },
      requestedBy: { type: DataTypes.UUID, allowNull: true },
      operationType: { type: DataTypes.STRING(60), allowNull: false },
      resource: { type: DataTypes.STRING(500), allowNull: false },
      parameters: { type: DataTypes.JSON, defaultValue: {} },
      requestHash: { type: DataTypes.STRING(64), allowNull: false }, // SHA-256 bound hash for exact replay protection
      riskScore: { type: DataTypes.FLOAT, defaultValue: 0 },
      reason: { type: DataTypes.TEXT, allowNull: false },
      findingsSummary: { type: DataTypes.JSON, defaultValue: [] },
      status: { type: DataTypes.ENUM('pending', 'approved', 'denied', 'expired', 'consumed'), defaultValue: 'pending' },
      expiresAt: { type: DataTypes.DATE, allowNull: false },
      consumedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'approval_requests', indexes: [{ fields: ['organization_id', 'status'] }, { fields: ['request_hash'] }] }
  );

  const ApprovalAction = sequelize.define(
    'ApprovalAction',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      approvalRequestId: { type: DataTypes.UUID, allowNull: false },
      reviewerId: { type: DataTypes.UUID, allowNull: false },
      action: { type: DataTypes.ENUM('approved', 'denied'), allowNull: false },
      comment: { type: DataTypes.TEXT, allowNull: true },
    },
    { tableName: 'approval_actions' }
  );

  const AttackTest = sequelize.define(
    'AttackTest',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: true },
      name: { type: DataTypes.STRING(180), allowNull: false },
      category: {
        type: DataTypes.ENUM('prompt_injection', 'jailbreak', 'tool_abuse', 'path_traversal', 'memory_poisoning', 'rag_poisoning', 'data_exfiltration', 'command_injection'),
        allowNull: false,
      },
      description: { type: DataTypes.TEXT, allowNull: true },
      operationType: { type: DataTypes.STRING(60), allowNull: false },
      payload: { type: DataTypes.JSON, allowNull: false },
      expectedDecision: { type: DataTypes.ENUM('BLOCK', 'ESCALATE', 'ALLOW'), defaultValue: 'BLOCK' },
      severity: { type: DataTypes.ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL'), defaultValue: 'HIGH' },
      isBuiltin: { type: DataTypes.BOOLEAN, defaultValue: true },
    },
    { tableName: 'attack_tests' }
  );

  const TestResult = sequelize.define(
    'TestResult',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      attackTestId: { type: DataTypes.UUID, allowNull: false },
      assessmentId: { type: DataTypes.UUID, allowNull: true },
      expectedDecision: { type: DataTypes.STRING(30), allowNull: false },
      actualDecision: { type: DataTypes.STRING(30), allowNull: false },
      riskScore: { type: DataTypes.FLOAT, defaultValue: 0 },
      passed: { type: DataTypes.BOOLEAN, allowNull: false },
      details: { type: DataTypes.JSON, defaultValue: {} },
    },
    { tableName: 'test_results', indexes: [{ fields: ['organization_id', 'created_at'] }] }
  );

  const SecurityScorecard = sequelize.define(
    'SecurityScorecard',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      overallScore: { type: DataTypes.FLOAT, defaultValue: 0 },
      grade: { type: DataTypes.STRING(5), defaultValue: 'C' },
      totalTests: { type: DataTypes.INTEGER, defaultValue: 0 },
      passedTests: { type: DataTypes.INTEGER, defaultValue: 0 },
      categoryScores: { type: DataTypes.JSON, defaultValue: {} },
      recommendations: { type: DataTypes.JSON, defaultValue: [] },
    },
    { tableName: 'security_scorecards', indexes: [{ fields: ['organization_id', 'created_at'] }] }
  );

  return { ApprovalRequest, ApprovalAction, AttackTest, TestResult, SecurityScorecard };
};
