const sequelize = require('../config/database');
const initIdentity = require('./models/identity');
const initAgents = require('./models/agents');
const initProjects = require('./models/projects');
const initModels = require('./models/models');
const initToolsPolicies = require('./models/toolsPolicies');
const initExecution = require('./models/execution');
const initSecurity = require('./models/security');
const initMemoryRag = require('./models/memoryRag');
const initApprovalTesting = require('./models/approvalTesting');

const models = {
  ...initIdentity(sequelize),
  ...initAgents(sequelize),
  ...initProjects(sequelize),
  ...initModels(sequelize),
  ...initToolsPolicies(sequelize),
  ...initExecution(sequelize),
  ...initSecurity(sequelize),
  ...initMemoryRag(sequelize),
  ...initApprovalTesting(sequelize),
};

const {
  User,
  Organization,
  OrganizationMember,
  Agent,
  AgentCredential,
  AgentTool,
  Project,
  ProjectMember,
  WorkspaceSession,
  FileSnapshot,
  ModelProvider,
  AvailableModel,
  UserModelConnection,
  AgentModelConfig,
  ModelUsageLog,
  Tool,
  ToolPermission,
  SecurityPolicy,
  PolicyAssignment,
  Conversation,
  Message,
  AgentTask,
  ExecutionStep,
  ExecutionRecord,
  Assessment,
  SecurityFinding,
  RiskResult,
  SecurityDecision,
  SecurityEvent,
  Incident,
  AuditLog,
  MemoryRecord,
  MemoryVersion,
  DocumentSource,
  Document,
  DocumentChunk,
  ApprovalRequest,
  ApprovalAction,
  AttackTest,
  TestResult,
  SecurityScorecard,
} = models;

// Associations
Organization.hasMany(OrganizationMember, { foreignKey: 'organizationId', as: 'members' });
OrganizationMember.belongsTo(Organization, { foreignKey: 'organizationId', as: 'organization' });
OrganizationMember.belongsTo(User, { foreignKey: 'userId', as: 'user' });
User.hasMany(OrganizationMember, { foreignKey: 'userId', as: 'memberships' });

Organization.hasMany(Agent, { foreignKey: 'organizationId', as: 'agents' });
Agent.belongsTo(Organization, { foreignKey: 'organizationId', as: 'organization' });
Agent.hasMany(AgentCredential, { foreignKey: 'agentId', as: 'credentials' });
Agent.hasMany(AgentTool, { foreignKey: 'agentId', as: 'agentTools' });
AgentTool.belongsTo(Tool, { foreignKey: 'toolId', as: 'tool' });
Agent.belongsTo(SecurityPolicy, { foreignKey: 'securityPolicyId', as: 'securityPolicy' });
Agent.hasMany(AgentModelConfig, { foreignKey: 'agentId', as: 'modelConfigs' });

Project.hasMany(ProjectMember, { foreignKey: 'projectId', as: 'members' });
ProjectMember.belongsTo(User, { foreignKey: 'userId', as: 'user' });
Project.hasMany(WorkspaceSession, { foreignKey: 'projectId', as: 'sessions' });
Project.hasMany(FileSnapshot, { foreignKey: 'projectId', as: 'snapshots' });

ModelProvider.hasMany(AvailableModel, { foreignKey: 'providerId', as: 'models' });
AvailableModel.belongsTo(ModelProvider, { foreignKey: 'providerId', as: 'provider' });

Tool.hasMany(ToolPermission, { foreignKey: 'toolId', as: 'permissions' });
ToolPermission.belongsTo(Tool, { foreignKey: 'toolId', as: 'tool' });

SecurityPolicy.hasMany(PolicyAssignment, { foreignKey: 'policyId', as: 'assignments' });
PolicyAssignment.belongsTo(SecurityPolicy, { foreignKey: 'policyId', as: 'policy' });

Conversation.hasMany(Message, { foreignKey: 'conversationId', as: 'messages' });
Message.belongsTo(Conversation, { foreignKey: 'conversationId', as: 'conversation' });
Conversation.belongsTo(Agent, { foreignKey: 'agentId', as: 'agent' });
Conversation.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });

AgentTask.hasMany(ExecutionStep, { foreignKey: 'taskId', as: 'steps' });
ExecutionStep.belongsTo(AgentTask, { foreignKey: 'taskId', as: 'task' });
AgentTask.belongsTo(Agent, { foreignKey: 'agentId', as: 'agent' });
AgentTask.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });
AgentTask.hasMany(FileSnapshot, { foreignKey: 'taskId', as: 'fileSnapshots' });

Assessment.hasMany(SecurityFinding, { foreignKey: 'assessmentId', as: 'findings' });
Assessment.hasOne(RiskResult, { foreignKey: 'assessmentId', as: 'riskResult' });
Assessment.hasOne(SecurityDecision, { foreignKey: 'assessmentId', as: 'securityDecision' });
SecurityDecision.belongsTo(Assessment, { foreignKey: 'assessmentId', as: 'assessment' });

MemoryRecord.hasMany(MemoryVersion, { foreignKey: 'memoryId', as: 'versions' });
MemoryVersion.belongsTo(MemoryRecord, { foreignKey: 'memoryId', as: 'memory' });

Document.hasMany(DocumentChunk, { foreignKey: 'documentId', as: 'chunks' });
DocumentChunk.belongsTo(Document, { foreignKey: 'documentId', as: 'document' });
Document.belongsTo(DocumentSource, { foreignKey: 'sourceId', as: 'source' });

ApprovalRequest.hasMany(ApprovalAction, { foreignKey: 'approvalRequestId', as: 'actions' });
ApprovalAction.belongsTo(ApprovalRequest, { foreignKey: 'approvalRequestId', as: 'request' });

AttackTest.hasMany(TestResult, { foreignKey: 'attackTestId', as: 'results' });
TestResult.belongsTo(AttackTest, { foreignKey: 'attackTestId', as: 'attackTest' });

// Note: Unused refs are exported for downstream modules.
void ExecutionRecord;
void SecurityEvent;
void Incident;
void AuditLog;
void UserModelConnection;
void ModelUsageLog;
void SecurityScorecard;

module.exports = {
  sequelize,
  ...models,
};
