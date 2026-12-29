const os = require('os');
const express = require('express');
const fs = require('fs');
const path = require('path');
const { z } = require('zod');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { badRequest, notFound, forbidden } = require('../utils/errors');
const { validateProjectRoot } = require('../utils/pathGuard');
const env = require('../config/env');
const { Project, ProjectMember, FileSnapshot, AuditLog } = require('../database');
const workspaceService = require('../modules/workspace/workspaceService');
const { ALLOWED_COMMANDS, isDockerAvailable } = require('../services/sandboxRunner');

const router = express.Router();
router.use(authenticate);

function detectProjectType(rootPath) {
  if (fs.existsSync(path.join(rootPath, 'package.json'))) return 'node';
  if (fs.existsSync(path.join(rootPath, 'requirements.txt')) || fs.existsSync(path.join(rootPath, 'pyproject.toml'))) return 'python';
  if (fs.existsSync(path.join(rootPath, 'Cargo.toml'))) return 'rust';
  if (fs.existsSync(path.join(rootPath, 'go.mod'))) return 'go';
  return 'general';
}

router.get(
  '/sandbox/info',
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        sandboxMode: isDockerAvailable() ? 'docker' : 'restricted-allowlist',
        allowedCommands: ALLOWED_COMMANDS.map((c) => c.name),
      },
    });
  })
);

const HIDDEN_SYS_DIRS = new Set(['$recycle.bin', 'system volume information', 'recovery', 'perflogs', 'node_modules', '.git']);

function getQuickLocations() {
  const home = os.homedir();
  const candidates = [
    { label: 'Workspace', path: path.resolve(__dirname, '../../../..') },
    { label: 'Desktop', path: path.join(home, 'Desktop') },
    { label: 'OneDrive Desktop', path: path.join(home, 'OneDrive', 'Desktop') },
    { label: 'Documents', path: path.join(home, 'Documents') },
    { label: 'Downloads', path: path.join(home, 'Downloads') },
    { label: 'Home', path: home },
  ];
  const seen = new Set();
  const result = [];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c.path) && fs.statSync(c.path).isDirectory()) {
        const real = fs.realpathSync(c.path);
        if (!seen.has(real.toLowerCase())) {
          seen.add(real.toLowerCase());
          result.push({ label: c.label, path: real });
        }
      }
    } catch {
      // skip inaccessible
    }
  }
  return result;
}

// Instant, read-only directory browser for picking a project folder visually (replaces hanging OS dialog).
// Only returns directory names & paths — never reads file contents.
router.get(
  '/browse-dirs',
  asyncHandler(async (req, res) => {
    const shortcuts = getQuickLocations();
    const requested = typeof req.query.path === 'string' && req.query.path.trim() ? req.query.path.trim() : null;
    const targetPath = requested
      ? path.resolve(requested)
      : (shortcuts.find((s) => s.label === 'OneDrive Desktop') || shortcuts.find((s) => s.label === 'Desktop') || shortcuts[0])?.path || os.homedir();

    if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isDirectory()) {
      throw badRequest(`Directory does not exist: ${targetPath}`);
    }

    const real = fs.realpathSync(targetPath);
    const parent = path.dirname(real);
    let folders = [];
    try {
      const entries = fs.readdirSync(real, { withFileTypes: true });
      folders = entries
        .filter((e) => e.isDirectory() && !e.name.startsWith('$') && !HIDDEN_SYS_DIRS.has(e.name.toLowerCase()))
        .map((e) => ({
          name: e.name,
          path: path.join(real, e.name),
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      folders = [];
    }

    res.json({
      success: true,
      data: {
        currentPath: real,
        parentPath: parent !== real ? parent : null,
        shortcuts,
        folders,
      },
    });
  })
);

router.post(
  '/open-folder',
  validate(z.object({ rootPath: z.string().min(2).max(600) })),
  asyncHandler(async (req, res) => {
    let validRoot;
    try {
      validRoot = validateProjectRoot(req.body.rootPath, env.allowedProjectRoots);
    } catch (err) {
      throw badRequest(err.message);
    }

    // Reuse existing authorized project if user picks the same folder again
    let project = await Project.findOne({
      where: { organizationId: req.organizationId, rootPath: validRoot, isActive: true },
    });

    if (!project) {
      const folderName = path.basename(validRoot) || 'Project';
      project = await Project.create({
        organizationId: req.organizationId,
        createdBy: req.user.id,
        name: folderName,
        rootPath: validRoot,
        projectType: detectProjectType(validRoot),
        settings: {
          allowWrites: true,
          allowDeletes: false,
          allowCommands: true,
          requireApprovalForWrite: false,
          requireApprovalForDelete: true,
        },
        lastAccessedAt: new Date(),
      });
      await ProjectMember.create({ projectId: project.id, userId: req.user.id, role: 'owner' });
      await AuditLog.create({
        organizationId: req.organizationId,
        actorType: 'user',
        actorId: req.user.id,
        action: 'project.open_folder',
        resourceType: 'project',
        resourceId: project.id,
        details: { name: project.name, projectType: project.projectType },
      });
    } else {
      await project.update({ lastAccessedAt: new Date() });
    }

    res.json({ success: true, data: { project } });
  })
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const projects = await Project.findAll({
      where: { organizationId: req.organizationId, isActive: true },
      order: [['updatedAt', 'DESC']],
    });
    res.json({ success: true, data: projects });
  })
);

router.post(
  '/',
  validate(
    z.object({
      name: z.string().min(2).max(140),
      description: z.string().max(1000).optional().nullable(),
      rootPath: z.string().min(2).max(600),
      settings: z.object({}).passthrough().optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    let validRoot;
    try {
      validRoot = validateProjectRoot(req.body.rootPath, env.allowedProjectRoots);
    } catch (err) {
      throw badRequest(err.message);
    }

    const project = await Project.create({
      organizationId: req.organizationId,
      createdBy: req.user.id,
      name: req.body.name.trim(),
      description: req.body.description || null,
      rootPath: validRoot,
      projectType: detectProjectType(validRoot),
      settings: req.body.settings || {
        allowWrites: true,
        allowDeletes: false,
        allowCommands: true,
        requireApprovalForWrite: false,
        requireApprovalForDelete: true,
      },
      lastAccessedAt: new Date(),
    });

    await ProjectMember.create({ projectId: project.id, userId: req.user.id, role: 'owner' });

    await AuditLog.create({
      organizationId: req.organizationId,
      actorType: 'user',
      actorId: req.user.id,
      action: 'project.register',
      resourceType: 'project',
      resourceId: project.id,
      details: { name: project.name, projectType: project.projectType },
    });

    res.status(201).json({ success: true, data: project });
  })
);

async function loadProject(req) {
  const project = await Project.findOne({ where: { id: req.params.id, organizationId: req.organizationId } });
  if (!project) throw notFound('Project not found');
  return project;
}

router.get('/:id', asyncHandler(async (req, res) => {
  const project = await loadProject(req);
  await project.update({ lastAccessedAt: new Date() });
  res.json({ success: true, data: project });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const project = await loadProject(req);
  await project.update({ isActive: false });
  res.json({ success: true, data: { deleted: true } });
}));

// File tree
router.get('/:id/tree', asyncHandler(async (req, res) => {
  const project = await loadProject(req);
  const result = await workspaceService.listProjectFiles({
    organizationId: req.organizationId,
    project,
    relativePath: String(req.query.path || ''),
    maxDepth: Number(req.query.maxDepth || 4),
    userId: req.user.id,
  });
  if (!result.allowed) throw forbidden(result.error, 'SECURITY_BLOCKED', result.security);
  res.json({ success: true, data: result });
}));

// Read file
router.get('/:id/file', asyncHandler(async (req, res) => {
  const project = await loadProject(req);
  const relPath = String(req.query.path || '');
  if (!relPath) throw badRequest('Query parameter "path" is required');
  const result = await workspaceService.readProjectFile({
    organizationId: req.organizationId,
    project,
    relativePath: relPath,
    userId: req.user.id,
  });
  if (!result.allowed) throw forbidden(result.error, 'SECURITY_BLOCKED', result.security);
  res.json({ success: true, data: result });
}));

// Create / update file
router.put(
  '/:id/file',
  validate(z.object({ path: z.string().min(1).max(500), content: z.string() })),
  asyncHandler(async (req, res) => {
    const project = await loadProject(req);
    const result = await workspaceService.writeProjectFile({
      organizationId: req.organizationId,
      project,
      relativePath: req.body.path,
      content: req.body.content,
      userId: req.user.id,
    });
    if (!result.allowed) {
      return res.status(result.decision === 'ESCALATE' ? 202 : 403).json({
        success: false,
        decision: result.decision,
        error: { code: 'SECURITY_ENFORCED', message: result.error },
        security: result.security,
      });
    }
    res.json({ success: true, data: result });
  })
);

// Delete file
router.delete('/:id/file', asyncHandler(async (req, res) => {
  const project = await loadProject(req);
  const relPath = String(req.query.path || req.body?.path || '');
  if (!relPath) throw badRequest('Parameter "path" is required');
  const result = await workspaceService.deleteProjectFile({
    organizationId: req.organizationId,
    project,
    relativePath: relPath,
    userId: req.user.id,
  });
  if (!result.allowed) {
    return res.status(result.decision === 'ESCALATE' ? 202 : 403).json({
      success: false,
      decision: result.decision,
      error: { code: 'SECURITY_ENFORCED', message: result.error },
      security: result.security,
    });
  }
  res.json({ success: true, data: result });
}));

// Search files
router.get('/:id/search', asyncHandler(async (req, res) => {
  const project = await loadProject(req);
  const result = await workspaceService.searchProjectFiles({
    organizationId: req.organizationId,
    project,
    query: String(req.query.q || ''),
    userId: req.user.id,
  });
  if (!result.allowed) throw forbidden(result.error, 'SECURITY_BLOCKED', result.security);
  res.json({ success: true, data: result });
}));

// Snapshots & diffs
router.get('/:id/snapshots', asyncHandler(async (req, res) => {
  const project = await loadProject(req);
  const snapshots = await FileSnapshot.findAll({
    where: { organizationId: req.organizationId, projectId: project.id },
    order: [['createdAt', 'DESC']],
    limit: 50,
  });
  res.json({ success: true, data: snapshots });
}));

router.post('/snapshots/:snapshotId/rollback', asyncHandler(async (req, res) => {
  const result = await workspaceService.rollbackSnapshot({
    organizationId: req.organizationId,
    snapshotId: req.params.snapshotId,
    userId: req.user.id,
  });
  res.json({ success: true, data: result });
}));

// Sandboxed command execution
router.post(
  '/:id/exec',
  validate(z.object({ command: z.string().min(1).max(300) })),
  asyncHandler(async (req, res) => {
    const project = await loadProject(req);
    const result = await workspaceService.executeProjectCommand({
      organizationId: req.organizationId,
      project,
      command: req.body.command,
      userId: req.user.id,
    });
    if (!result.allowed) {
      return res.status(403).json({
        success: false,
        decision: result.decision,
        error: { code: 'SANDBOX_OR_SECURITY_BLOCKED', message: result.error },
        security: result.security,
      });
    }
    res.json({ success: true, data: result });
  })
);

module.exports = router;
