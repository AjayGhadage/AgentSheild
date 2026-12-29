const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const User = sequelize.define(
    'User',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      email: { type: DataTypes.STRING(190), allowNull: false, unique: true },
      passwordHash: { type: DataTypes.STRING(255), allowNull: false },
      fullName: { type: DataTypes.STRING(120), allowNull: false },
      avatarUrl: { type: DataTypes.STRING(500), allowNull: true },
      globalRole: { type: DataTypes.ENUM('user', 'super_admin'), defaultValue: 'user' },
      isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
      lastLoginAt: { type: DataTypes.DATE, allowNull: true },
      preferences: { type: DataTypes.JSON, defaultValue: { theme: 'system' } },
    },
    { tableName: 'users' }
  );

  const Organization = sequelize.define(
    'Organization',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      name: { type: DataTypes.STRING(120), allowNull: false },
      slug: { type: DataTypes.STRING(140), allowNull: false, unique: true },
      plan: { type: DataTypes.ENUM('free', 'team', 'enterprise'), defaultValue: 'free' },
      securitySettings: {
        type: DataTypes.JSON,
        defaultValue: {
          mode: 'live',
          failClosedOnSensitive: true,
          riskThresholds: { lowMax: 30, mediumMax: 60, highMax: 80, criticalMin: 81 },
          weights: { prompt: 0.2, behavior: 0.2, tool: 0.2, rag: 0.15, memory: 0.1, data: 0.15 },
        },
      },
      ownerId: { type: DataTypes.UUID, allowNull: false },
    },
    { tableName: 'organizations' }
  );

  const OrganizationMember = sequelize.define(
    'OrganizationMember',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      userId: { type: DataTypes.UUID, allowNull: false },
      role: { type: DataTypes.ENUM('owner', 'admin', 'security_admin', 'developer', 'viewer'), defaultValue: 'owner' },
    },
    {
      tableName: 'organization_members',
      indexes: [{ unique: true, fields: ['organization_id', 'user_id'] }],
    }
  );

  return { User, Organization, OrganizationMember };
};
