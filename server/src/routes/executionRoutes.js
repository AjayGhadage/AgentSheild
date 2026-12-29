const express = require('express');
const { z } = require('zod');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { notFound } = require('../utils/errors');
const sseHub = require('../services/sseHub');
const { runTask, cancelTask, pauseTask } = require('../modules/execution/agentRuntime');
const {
  Conversation,
  Message,
  AgentTask,
  ExecutionStep,
  FileSnapshot,
  Agent,
  Project,
} = require('../database');

const router = express.Router();
router.use(authenticate);

// --- Conversations ---
router.get(
  '/conversations',
  asyncHandler(async (req, res) => {
    const conversations = await Conversation.findAll({
      where: { organizationId: req.organizationId, userId: req.user.id, isArchived: false },
      include: [
        { model: Agent, as: 'agent', attributes: ['id', 'name', 'profileType', 'providerKey', 'modelName'] },
        { model: Project, as: 'project', attributes: ['id', 'name', 'projectType'] },
      ],
      order: [['lastMessageAt', 'DESC']],
      limit: 50,
    });
    res.json({ success: true, data: conversations });
  })
);

router.post(
  '/conversations',
  validate(
    z.object({
      title: z.string().min(1).max(200).optional(),
      agentId: z.string().uuid().optional().nullable(),
      projectId: z.string().uuid().optional().nullable(),
    })
  ),
  asyncHandler(async (req, res) => {
    const conv = await Conversation.create({
      organizationId: req.organizationId,
      userId: req.user.id,
      title: req.body.title || 'New conversation',
      agentId: req.body.agentId || null,
      projectId: req.body.projectId || null,
      lastMessageAt: new Date(),
    });
    res.status(201).json({ success: true, data: conv });
  })
);

router.get(
  '/conversations/:id',
  asyncHandler(async (req, res) => {
    const conv = await Conversation.findOne({
      where: { id: req.params.id, organizationId: req.organizationId, userId: req.user.id },
      include: [
        { model: Message, as: 'messages', order: [['createdAt', 'ASC']] },
        { model: Agent, as: 'agent', attributes: ['id', 'name', 'profileType', 'providerKey', 'modelName'] },
        { model: Project, as: 'project', attributes: ['id', 'name', 'rootPath', 'projectType'] },
      ],
    });
    if (!conv) throw notFound('Conversation not found');
    conv.messages.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    res.json({ success: true, data: conv });
  })
);

router.patch(
  '/conversations/:id',
  validate(z.object({ title: z.string().min(1).max(200).optional(), agentId: z.string().uuid().optional().nullable(), projectId: z.string().uuid().optional().nullable(), isArchived: z.boolean().optional() })),
  asyncHandler(async (req, res) => {
    const conv = await Conversation.findOne({ where: { id: req.params.id, organizationId: req.organizationId, userId: req.user.id } });
    if (!conv) throw notFound('Conversation not found');
    await conv.update(req.body);
    res.json({ success: true, data: conv });
  })
);

router.delete(
  '/conversations/:id',
  asyncHandler(async (req, res) => {
    const conv = await Conversation.findOne({ where: { id: req.params.id, organizationId: req.organizationId, userId: req.user.id } });
    if (!conv) throw notFound('Conversation not found');
    await conv.update({ isArchived: true });
    res.json({ success: true, data: { archived: true } });
  })
);

// --- Tasks & Streaming Execution ---
router.get(
  '/tasks',
  asyncHandler(async (req, res) => {
    const tasks = await AgentTask.findAll({
      where: { organizationId: req.organizationId },
      include: [
        { model: Agent, as: 'agent', attributes: ['id', 'name', 'profileType'] },
        { model: Project, as: 'project', attributes: ['id', 'name'] },
      ],
      order: [['createdAt', 'DESC']],
      limit: 50,
    });
    res.json({ success: true, data: tasks });
  })
);

router.post(
  '/tasks',
  validate(
    z.object({
      prompt: z.string().min(1).max(20000),
      conversationId: z.string().uuid().optional().nullable(),
      agentId: z.string().uuid().optional().nullable(),
      projectId: z.string().uuid().optional().nullable(),
      providerKey: z.string().max(60).optional().nullable(),
      modelName: z.string().max(160).optional().nullable(),
      idempotencyKey: z.string().max(128).optional().nullable(),
    })
  ),
  asyncHandler(async (req, res) => {
    // Idempotency guard
    if (req.body.idempotencyKey) {
      const existing = await AgentTask.findOne({
        where: { organizationId: req.organizationId, idempotencyKey: req.body.idempotencyKey },
      });
      if (existing) {
        return res.json({ success: true, data: existing, deduplicated: true });
      }
    }

    let conversation = null;
    if (req.body.conversationId) {
      conversation = await Conversation.findOne({
        where: { id: req.body.conversationId, organizationId: req.organizationId, userId: req.user.id },
      });
    }
    if (!conversation) {
      const title = req.body.prompt.trim().slice(0, 64) + (req.body.prompt.trim().length > 64 ? '…' : '');
      conversation = await Conversation.create({
        organizationId: req.organizationId,
        userId: req.user.id,
        agentId: req.body.agentId || null,
        projectId: req.body.projectId || null,
        title,
        lastMessageAt: new Date(),
      });
    }

    const userMsg = await Message.create({
      organizationId: req.organizationId,
      conversationId: conversation.id,
      role: 'user',
      content: req.body.prompt,
      securityStatus: 'safe',
    });

    const task = await AgentTask.create({
      organizationId: req.organizationId,
      conversationId: conversation.id,
      agentId: req.body.agentId || conversation.agentId || null,
      projectId: req.body.projectId || conversation.projectId || null,
      userId: req.user.id,
      idempotencyKey: req.body.idempotencyKey || null,
      inputPrompt: req.body.prompt,
      providerKey: req.body.providerKey || null,
      modelName: req.body.modelName || null,
      status: 'queued',
    });

    await userMsg.update({ taskId: task.id });
    await conversation.update({ lastMessageAt: new Date(), agentId: task.agentId, projectId: task.projectId });

    // Kick off asynchronous real agent execution
    setImmediate(() => {
      runTask(task.id).catch(() => {});
    });

    res.status(201).json({
      success: true,
      data: {
        task,
        conversationId: conversation.id,
        streamUrl: `/api/v1/execution/tasks/${task.id}/stream`,
      },
    });
  })
);

router.get(
  '/tasks/:id',
  asyncHandler(async (req, res) => {
    const task = await AgentTask.findOne({
      where: { id: req.params.id, organizationId: req.organizationId },
      include: [
        { model: ExecutionStep, as: 'steps' },
        { model: FileSnapshot, as: 'fileSnapshots' },
        { model: Agent, as: 'agent', attributes: ['id', 'name', 'profileType'] },
        { model: Project, as: 'project', attributes: ['id', 'name', 'rootPath'] },
      ],
    });
    if (!task) throw notFound('Task not found');
    task.steps.sort((a, b) => a.stepIndex - b.stepIndex);
    res.json({ success: true, data: task });
  })
);

// SSE real-time stream
router.get(
  '/tasks/:id/stream',
  asyncHandler(async (req, res) => {
    const task = await AgentTask.findOne({ where: { id: req.params.id, organizationId: req.organizationId } });
    if (!task) throw notFound('Task not found');

    sseHub.subscribe(task.id, res);
    res.write(`event: status\ndata: ${JSON.stringify({ status: task.status, taskId: task.id, plan: task.plan })}\n\n`);

    const existingSteps = await ExecutionStep.findAll({
      where: { taskId: task.id },
      order: [['stepIndex', 'ASC']],
    });
    for (const s of existingSteps) {
      res.write(`event: step\ndata: ${JSON.stringify(s.toJSON())}\n\n`);
    }

    if (['completed', 'blocked', 'failed', 'cancelled'].includes(task.status)) {
      res.write(`event: final\ndata: ${JSON.stringify({ status: task.status, content: task.finalResponse, error: task.errorMessage, securitySummary: task.securitySummary })}\n\n`);
    }
  })
);

router.post('/tasks/:id/cancel', asyncHandler(async (req, res) => {
  const task = await AgentTask.findOne({ where: { id: req.params.id, organizationId: req.organizationId } });
  if (!task) throw notFound('Task not found');
  const signalled = cancelTask(task.id);
  if (!signalled && ['queued', 'planning', 'running', 'paused'].includes(task.status)) {
    await task.update({ status: 'cancelled', completedAt: new Date() });
  }
  res.json({ success: true, data: { cancelled: true } });
}));

router.post('/tasks/:id/pause', asyncHandler(async (req, res) => {
  const task = await AgentTask.findOne({ where: { id: req.params.id, organizationId: req.organizationId } });
  if (!task) throw notFound('Task not found');
  pauseTask(task.id);
  res.json({ success: true, data: { paused: true } });
}));

module.exports = router;
