const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const Project = sequelize.define(
    'Project',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      createdBy: { type: DataTypes.UUID, allowNull: true },
      name: { type: DataTypes.STRING(140), allowNull: false },
      description: { type: DataTypes.TEXT, allowNull: true },
      rootPath: { type: DataTypes.STRING(600), allowNull: false },
      projectType: { type: DataTypes.STRING(60), defaultValue: 'node' },
      isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
      settings: {
        type: DataTypes.JSON,
        defaultValue: {
          allowWrites: true,
          allowDeletes: false,
          allowCommands: true,
          requireApprovalForWrite: false,
          requireApprovalForDelete: true,
        },
      },
      lastAccessedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'projects', indexes: [{ fields: ['organization_id'] }] }
  );

  const ProjectMember = sequelize.define(
    'ProjectMember',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      projectId: { type: DataTypes.UUID, allowNull: false },
      userId: { type: DataTypes.UUID, allowNull: false },
      role: { type: DataTypes.ENUM('owner', 'editor', 'viewer'), defaultValue: 'owner' },
    },
    {
      tableName: 'project_members',
      indexes: [{ unique: true, fields: ['project_id', 'user_id'] }],
    }
  );

  const WorkspaceSession = sequelize.define(
    'WorkspaceSession',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      projectId: { type: DataTypes.UUID, allowNull: false },
      userId: { type: DataTypes.UUID, allowNull: false },
      agentId: { type: DataTypes.UUID, allowNull: true },
      status: { type: DataTypes.ENUM('active', 'closed'), defaultValue: 'active' },
      openFiles: { type: DataTypes.JSON, defaultValue: [] },
      metadata: { type: DataTypes.JSON, defaultValue: {} },
    },
    { tableName: 'workspace_sessions' }
  );

  // Stores before/after content for every authorized file modification to enable diffs and rollback.
  const FileSnapshot = sequelize.define(
    'FileSnapshot',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      projectId: { type: DataTypes.UUID, allowNull: false },
      taskId: { type: DataTypes.UUID, allowNull: true },
      agentId: { type: DataTypes.UUID, allowNull: true },
      userId: { type: DataTypes.UUID, allowNull: true },
      relativePath: { type: DataTypes.STRING(500), allowNull: false },
      operation: { type: DataTypes.ENUM('create', 'modify', 'delete', 'rollback'), allowNull: false },
      beforeContent: { type: DataTypes.TEXT('long'), allowNull: true },
      afterContent: { type: DataTypes.TEXT('long'), allowNull: true },
      unifiedDiff: { type: DataTypes.TEXT('long'), allowNull: true },
      beforeHash: { type: DataTypes.STRING(64), allowNull: true },
      afterHash: { type: DataTypes.STRING(64), allowNull: true },
      rolledBack: { type: DataTypes.BOOLEAN, defaultValue: false },
    },
    { tableName: 'file_snapshots', indexes: [{ fields: ['project_id', 'task_id'] }] }
  );

  return { Project, ProjectMember, WorkspaceSession, FileSnapshot };
};
