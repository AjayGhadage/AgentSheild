const express = require('express');
const { z } = require('zod');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { authenticate, requireRoles } = require('../middleware/auth');
const { notFound } = require('../utils/errors');
const { Tool, ToolPermission, Agent } = require('../database');

const router = express.Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const tools = await Tool.findAll({ order: [['category', 'ASC'], ['name', 'ASC']] });
    const permissions = await ToolPermission.findAll({
      where: { organizationId: req.organizationId },
      order: [['updatedAt', 'DESC']],
    });
    res.json({
      success: true,
      data: tools.map((t) => ({
        ...t.toJSON(),
        permissions: permissions.filter((p) => p.toolId === t.id),
      })),
    });
  })
);

router.post(
  '/permissions',
  requireRoles('owner', 'admin', 'security_admin'),
  validate(
    z.object({
      toolId: z.string().uuid(),
      agentId: z.string().uuid().optional().nullable(),
      effect: z.enum(['allow', 'deny', 'require_approval']),
      scopeConstraints: z.object({}).passthrough().optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const tool = await Tool.findByPk(req.body.toolId);
    if (!tool) throw notFound('Tool not found');
    if (req.body.agentId) {
      const agent = await Agent.findOne({ where: { id: req.body.agentId, organizationId: req.organizationId } });
      if (!agent) throw notFound('Agent not found');
    }

    const existing = await ToolPermission.findOne({
      where: {
        organizationId: req.organizationId,
        toolId: req.body.toolId,
        agentId: req.body.agentId || null,
      },
    });
    if (existing) {
      await existing.update({ effect: req.body.effect, scopeConstraints: req.body.scopeConstraints || {}, isActive: true });
      return res.json({ success: true, data: existing });
    }

    const perm = await ToolPermission.create({
      organizationId: req.organizationId,
      toolId: req.body.toolId,
      agentId: req.body.agentId || null,
      effect: req.body.effect,
      scopeConstraints: req.body.scopeConstraints || {},
      isActive: true,
    });
    res.status(201).json({ success: true, data: perm });
  })
);

router.delete(
  '/permissions/:id',
  requireRoles('owner', 'admin', 'security_admin'),
  asyncHandler(async (req, res) => {
    const perm = await ToolPermission.findOne({ where: { id: req.params.id, organizationId: req.organizationId } });
    if (!perm) throw notFound('Permission rule not found');
    await perm.destroy();
    res.json({ success: true, data: { deleted: true } });
  })
);

module.exports = router;
