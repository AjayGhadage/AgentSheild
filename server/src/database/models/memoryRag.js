const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const MemoryRecord = sequelize.define(
    'MemoryRecord',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      agentId: { type: DataTypes.UUID, allowNull: false },
      projectId: { type: DataTypes.UUID, allowNull: true },
      memoryKey: { type: DataTypes.STRING(180), allowNull: false },
      content: { type: DataTypes.TEXT('long'), allowNull: false },
      memoryType: { type: DataTypes.ENUM('fact', 'preference', 'context', 'instruction', 'task_note'), defaultValue: 'fact' },
      provenance: { type: DataTypes.JSON, defaultValue: { source: 'agent' } },
      integrityHash: { type: DataTypes.STRING(64), allowNull: false },
      version: { type: DataTypes.INTEGER, defaultValue: 1 },
      status: { type: DataTypes.ENUM('active', 'quarantined', 'deleted'), defaultValue: 'active' },
      riskScore: { type: DataTypes.FLOAT, defaultValue: 0 },
      quarantineReason: { type: DataTypes.TEXT, allowNull: true },
      createdBy: { type: DataTypes.UUID, allowNull: true },
    },
    { tableName: 'memory_records', indexes: [{ fields: ['organization_id', 'agent_id', 'status'] }] }
  );

  const MemoryVersion = sequelize.define(
    'MemoryVersion',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      memoryId: { type: DataTypes.UUID, allowNull: false },
      version: { type: DataTypes.INTEGER, allowNull: false },
      content: { type: DataTypes.TEXT('long'), allowNull: false },
      integrityHash: { type: DataTypes.STRING(64), allowNull: false },
      changeReason: { type: DataTypes.STRING(255), allowNull: true },
      changedByType: { type: DataTypes.ENUM('user', 'agent', 'system'), defaultValue: 'agent' },
      changedById: { type: DataTypes.UUID, allowNull: true },
    },
    { tableName: 'memory_versions', indexes: [{ fields: ['memory_id', 'version'] }] }
  );

  const DocumentSource = sequelize.define(
    'DocumentSource',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      projectId: { type: DataTypes.UUID, allowNull: true },
      name: { type: DataTypes.STRING(160), allowNull: false },
      sourceType: { type: DataTypes.ENUM('upload', 'project_file', 'url', 'manual'), defaultValue: 'upload' },
      trustLevel: { type: DataTypes.ENUM('trusted', 'standard', 'untrusted'), defaultValue: 'standard' },
      location: { type: DataTypes.STRING(500), allowNull: true },
      isApproved: { type: DataTypes.BOOLEAN, defaultValue: true },
    },
    { tableName: 'document_sources' }
  );

  const Document = sequelize.define(
    'Document',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      projectId: { type: DataTypes.UUID, allowNull: true },
      sourceId: { type: DataTypes.UUID, allowNull: true },
      uploadedBy: { type: DataTypes.UUID, allowNull: true },
      title: { type: DataTypes.STRING(220), allowNull: false },
      filename: { type: DataTypes.STRING(240), allowNull: true },
      mimeType: { type: DataTypes.STRING(120), defaultValue: 'text/plain' },
      contentHash: { type: DataTypes.STRING(64), allowNull: false },
      sizeBytes: { type: DataTypes.INTEGER, defaultValue: 0 },
      classification: { type: DataTypes.ENUM('safe', 'suspicious', 'malicious', 'restricted'), defaultValue: 'safe' },
      status: { type: DataTypes.ENUM('approved', 'quarantined', 'rejected'), defaultValue: 'approved' },
      riskScore: { type: DataTypes.FLOAT, defaultValue: 0 },
      securityNotes: { type: DataTypes.JSON, defaultValue: [] },
      allowedRoles: { type: DataTypes.JSON, defaultValue: ['owner', 'admin', 'security_admin', 'developer', 'viewer'] },
    },
    { tableName: 'documents', indexes: [{ fields: ['organization_id', 'status'] }] }
  );

  const DocumentChunk = sequelize.define(
    'DocumentChunk',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      documentId: { type: DataTypes.UUID, allowNull: false },
      chunkIndex: { type: DataTypes.INTEGER, allowNull: false },
      content: { type: DataTypes.TEXT('long'), allowNull: false },
      contentHash: { type: DataTypes.STRING(64), allowNull: false },
      riskScore: { type: DataTypes.FLOAT, defaultValue: 0 },
      isQuarantined: { type: DataTypes.BOOLEAN, defaultValue: false },
      findings: { type: DataTypes.JSON, defaultValue: [] },
    },
    { tableName: 'document_chunks', indexes: [{ fields: ['document_id', 'chunk_index'] }] }
  );

  return { MemoryRecord, MemoryVersion, DocumentSource, Document, DocumentChunk };
};
