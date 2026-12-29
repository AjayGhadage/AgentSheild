const express = require('express');
const { z } = require('zod');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { authenticate, requireRoles } = require('../middleware/auth');
const { Organization, OrganizationMember, User, SecurityPolicy } = require('../database');
const { DEFAULT_THRESHOLDS, DEFAULT_WEIGHTS } = require('../config/security');

const router = express.Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: req.memberships.map((m) => ({
        id: m.organization.id,
        name: m.organization.name,
        slug: m.organization.slug,
        plan: m.organization.plan,
        role: m.role,
        securitySettings: m.organization.securitySettings,
      })),
    });
  })
);

router.post(
  '/',
  validate(z.object({ name: z.string().min(2).max(120) })),
  asyncHandler(async (req, res) => {
    const slug = `${req.body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
    const org = await Organization.create({ name: req.body.name.trim(), slug, ownerId: req.user.id });
    await OrganizationMember.create({ organizationId: org.id, userId: req.user.id, role: 'owner' });
    await SecurityPolicy.create({
      organizationId: org.id,
      name: 'Default Protection Policy',
      mode: 'enforce',
      isDefault: true,
      isActive: true,
      thresholds: DEFAULT_THRESHOLDS,
      weights: DEFAULT_WEIGHTS,
    });
    res.status(201).json({ success: true, data: org });
  })
);

router.get(
  '/current/members',
  asyncHandler(async (req, res) => {
    const members = await OrganizationMember.findAll({
      where: { organizationId: req.organizationId },
      include: [{ model: User, as: 'user', attributes: ['id', 'email', 'fullName', 'lastLoginAt'] }],
    });
    res.json({ success: true, data: members });
  })
);

router.patch(
  '/current/settings',
  requireRoles('owner', 'admin', 'security_admin'),
  validate(
    z.object({
      name: z.string().min(2).max(120).optional(),
      securitySettings: z.object({}).passthrough().optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const updates = {};
    if (req.body.name) updates.name = req.body.name.trim();
    if (req.body.securitySettings) {
      updates.securitySettings = { ...(req.organization.securitySettings || {}), ...req.body.securitySettings };
    }
    await req.organization.update(updates);
    res.json({ success: true, data: req.organization });
  })
);

module.exports = router;
