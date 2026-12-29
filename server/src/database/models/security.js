const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const Assessment = sequelize.define(
    'Assessment',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      taskId: { type: DataTypes.UUID, allowNull: true },
      agentId: { type: DataTypes.UUID, allowNull: true },
      projectId: { type: DataTypes.UUID, allowNull: true },
      userId: { type: DataTypes.UUID, allowNull: true },
      mode: { type: DataTypes.ENUM('live', 'scanner', 'external_gateway', 'attack_lab'), defaultValue: 'live' },
      operationType: { type: DataTypes.STRING(60), allowNull: false },
      resource: { type: DataTypes.STRING(500), allowNull: true },
      requestHash: { type: DataTypes.STRING(64), allowNull: false },
      applicableEngines: { type: DataTypes.JSON, defaultValue: [] },
      engineStatuses: { type: DataTypes.JSON, defaultValue: {} },
      latencyMs: { type: DataTypes.INTEGER, defaultValue: 0 },
    },
    { tableName: 'assessments', indexes: [{ fields: ['organization_id', 'operation_type'] }] }
  );

  const SecurityFinding = sequelize.define(
    'SecurityFinding',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      assessmentId: { type: DataTypes.UUID, allowNull: false },
      engine: { type: DataTypes.STRING(40), allowNull: false },
      ruleId: { type: DataTypes.STRING(80), allowNull: false },
      category: { type: DataTypes.STRING(80), allowNull: false },
      severity: { type: DataTypes.ENUM('INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'), allowNull: false },
      confidence: { type: DataTypes.FLOAT, defaultValue: 0.8 },
      scoreContribution: { type: DataTypes.FLOAT, defaultValue: 0 },
      title: { type: DataTypes.STRING(220), allowNull: false },
      explanation: { type: DataTypes.TEXT, allowNull: false },
      evidence: { type: DataTypes.JSON, defaultValue: {} },
      isMandatoryOverride: { type: DataTypes.BOOLEAN, defaultValue: false },
    },
    { tableName: 'security_findings', indexes: [{ fields: ['assessment_id'] }] }
  );

  const RiskResult = sequelize.define(
    'RiskResult',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      assessmentId: { type: DataTypes.UUID, allowNull: false },
      overallScore: { type: DataTypes.FLOAT, allowNull: false },
      riskLevel: { type: DataTypes.ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'INDETERMINATE'), allowNull: false },
      confidence: { type: DataTypes.FLOAT, defaultValue: 0.8 },
      moduleScores: { type: DataTypes.JSON, defaultValue: {} },
      weightsUsed: { type: DataTypes.JSON, defaultValue: {} },
      applicableWeightSum: { type: DataTypes.FLOAT, defaultValue: 0 },
      formula: { type: DataTypes.STRING(255), allowNull: true },
    },
    { tableName: 'risk_results', indexes: [{ fields: ['assessment_id'] }] }
  );

  const SecurityDecision = sequelize.define(
    'SecurityDecision',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      assessmentId: { type: DataTypes.UUID, allowNull: false },
      policyId: { type: DataTypes.UUID, allowNull: true },
      decision: {
        type: DataTypes.ENUM('ALLOW', 'BLOCK', 'ESCALATE', 'FAILED', 'INDETERMINATE'),
        allowNull: false,
      },
      reason: { type: DataTypes.TEXT, allowNull: false },
      overrideApplied: { type: DataTypes.BOOLEAN, defaultValue: false },
      overrideRule: { type: DataTypes.STRING(120), allowNull: true },
      redactionsApplied: { type: DataTypes.JSON, defaultValue: [] },
    },
    { tableName: 'security_decisions', indexes: [{ fields: ['assessment_id'] }] }
  );

  const SecurityEvent = sequelize.define(
    'SecurityEvent',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      assessmentId: { type: DataTypes.UUID, allowNull: true },
      taskId: { type: DataTypes.UUID, allowNull: true },
      agentId: { type: DataTypes.UUID, allowNull: true },
      projectId: { type: DataTypes.UUID, allowNull: true },
      eventType: { type: DataTypes.STRING(80), allowNull: false },
      severity: { type: DataTypes.ENUM('INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'), defaultValue: 'INFO' },
      decision: { type: DataTypes.STRING(30), allowNull: true },
      riskScore: { type: DataTypes.FLOAT, defaultValue: 0 },
      title: { type: DataTypes.STRING(240), allowNull: false },
      summary: { type: DataTypes.TEXT, allowNull: true },
      metadata: { type: DataTypes.JSON, defaultValue: {} },
    },
    { tableName: 'security_events', indexes: [{ fields: ['organization_id', 'severity', 'created_at'] }] }
  );

  const Incident = sequelize.define(
    'Incident',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      assessmentId: { type: DataTypes.UUID, allowNull: true },
      agentId: { type: DataTypes.UUID, allowNull: true },
      taskId: { type: DataTypes.UUID, allowNull: true },
      title: { type: DataTypes.STRING(240), allowNull: false },
      description: { type: DataTypes.TEXT, allowNull: true },
      severity: { type: DataTypes.ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL'), defaultValue: 'HIGH' },
      status: { type: DataTypes.ENUM('open', 'investigating', 'contained', 'resolved', 'false_positive'), defaultValue: 'open' },
      assignedTo: { type: DataTypes.UUID, allowNull: true },
      resolutionNotes: { type: DataTypes.TEXT, allowNull: true },
      resolvedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'incidents', indexes: [{ fields: ['organization_id', 'status'] }] }
  );

  const AuditLog = sequelize.define(
    'AuditLog',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: true },
      actorType: { type: DataTypes.ENUM('user', 'agent', 'system', 'external_agent'), defaultValue: 'user' },
      actorId: { type: DataTypes.UUID, allowNull: true },
      action: { type: DataTypes.STRING(120), allowNull: false },
      resourceType: { type: DataTypes.STRING(80), allowNull: true },
      resourceId: { type: DataTypes.STRING(120), allowNull: true },
      status: { type: DataTypes.STRING(40), defaultValue: 'success' },
      ipAddress: { type: DataTypes.STRING(64), allowNull: true },
      requestId: { type: DataTypes.STRING(64), allowNull: true },
      details: { type: DataTypes.JSON, defaultValue: {} },
    },
    { tableName: 'audit_logs', indexes: [{ fields: ['organization_id', 'action', 'created_at'] }] }
  );

  return { Assessment, SecurityFinding, RiskResult, SecurityDecision, SecurityEvent, Incident, AuditLog };
};
