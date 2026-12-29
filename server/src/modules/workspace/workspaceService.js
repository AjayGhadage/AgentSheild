const fs = require('fs');
const path = require('path');
const { createTwoFilesPatch } = require('diff');
const { Project, FileSnapshot, ExecutionRecord } = require('../../database');
const { resolveSafePath, isProtectedPath } = require('../../utils/pathGuard');
const { sha256 } = require('../../utils/hashing');
const { runSecurityInspection } = require('../security/orchestrator');
const { runInSandbox } = require('../../services/sandboxRunner');
const { DECISIONS } = require('../../config/security');
const env = require('../../config/env');

const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', '__pycache__', '.venv']);
const BINARY_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.pdf', '.zip', '.tar', '.gz', '.exe', '.dll', '.woff', '.woff2', '.mp4', '.mp3']);

function buildTree(rootDir, currentDir, depth, maxDepth) {
  if (depth > maxDepth) return [];
  let entries;
  try {
    entries = fs.readdirSync(currentDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const results = [];
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = path.join(currentDir, entry.name);
    const rel = path.relative(rootDir, full).replace(/\\/g, '/');
    const isProtected = isProtectedPath(rel);

    if (entry.isDirectory()) {
      results.push({
        name: entry.name,
        path: rel,
        type: 'directory',
        protected: isProtected,
        children: depth < maxDepth ? buildTree(rootDir, full, depth + 1, maxDepth) : [],
      });
    } else if (entry.isFile()) {
      let size = 0;
      try {
        size = fs.statSync(full).size;
      } catch {
        size = 0;
      }
      results.push({
        name: entry.name,
        path: rel,
        type: 'file',
        size,
        protected: isProtected,
      });
    }
  }

  return results.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

async function listProjectFiles({ organizationId, project, relativePath = '', maxDepth = 4, agentId = null, taskId = null, userId = null }) {
  const inspection = await runSecurityInspection({
    organizationId,
    projectId: project.id,
    agentId,
    taskId,
    userId,
    operationType: 'file_list',
    toolName: 'list_files',
    resource: relativePath || '.',
    params: { path: relativePath, maxDepth },
  });

  if (inspection.decision !== DECISIONS.ALLOW) {
    return { allowed: false, decision: inspection.decision, security: inspection, error: inspection.reason };
  }

  const safe = resolveSafePath(project.rootPath, relativePath, { mustExist: true });
  const tree = buildTree(safe.root, safe.fullPath, 0, Math.min(maxDepth, 6));
  return { allowed: true, decision: DECISIONS.ALLOW, security: inspection, root: safe.relativePath, tree };
}

async function readProjectFile({ organizationId, project, relativePath, agentId = null, taskId = null, userId = null }) {
  const inspection = await runSecurityInspection({
    organizationId,
    projectId: project.id,
    agentId,
    taskId,
    userId,
    operationType: 'file_read',
    toolName: 'read_file',
    resource: relativePath,
    params: { path: relativePath },
  });

  if (inspection.decision !== DECISIONS.ALLOW) {
    return { allowed: false, decision: inspection.decision, security: inspection, error: inspection.reason };
  }

  const safe = resolveSafePath(project.rootPath, relativePath, { mustExist: true });
  const stat = fs.statSync(safe.fullPath);
  if (!stat.isFile()) {
    throw new Error(`Target is not a file: ${relativePath}`);
  }
  if (stat.size > env.limits.maxFileReadBytes) {
    throw new Error(`File exceeds max readable size (${env.limits.maxFileReadBytes} bytes)`);
  }
  const ext = path.extname(safe.fullPath).toLowerCase();
  if (BINARY_EXTS.has(ext)) {
    return { allowed: true, decision: DECISIONS.ALLOW, security: inspection, path: safe.relativePath, binary: true, size: stat.size, content: '' };
  }

  const rawContent = fs.readFileSync(safe.fullPath, 'utf8');

  // Inspect content for accidental secret exposure when agent reads files
  const contentCheck = agentId
    ? await runSecurityInspection({
        organizationId,
        projectId: project.id,
        agentId,
        taskId,
        userId,
        operationType: 'agent_output',
        resource: relativePath,
        content: rawContent,
      }, { persist: false })
    : null;

  const content = contentCheck?.sanitizedContent && contentCheck.redactions?.length > 0
    ? contentCheck.sanitizedContent
    : rawContent;

  await ExecutionRecord.create({
    organizationId,
    taskId,
    agentId,
    projectId: project.id,
    operationType: 'file_read',
    resource: safe.relativePath,
    decision: DECISIONS.ALLOW,
    metadata: { size: stat.size, redactions: contentCheck?.redactions?.length || 0 },
  }).catch(() => {});

  return {
    allowed: true,
    decision: DECISIONS.ALLOW,
    security: inspection,
    path: safe.relativePath,
    size: stat.size,
    content,
    redacted: Boolean(contentCheck?.redactions?.length),
  };
}

async function searchProjectFiles({ organizationId, project, query, maxResults = 30, agentId = null, taskId = null, userId = null }) {
  const inspection = await runSecurityInspection({
    organizationId,
    projectId: project.id,
    agentId,
    taskId,
    userId,
    operationType: 'file_search',
    toolName: 'search_files',
    resource: query,
    params: { query },
  });

  if (inspection.decision !== DECISIONS.ALLOW) {
    return { allowed: false, decision: inspection.decision, security: inspection, error: inspection.reason };
  }

  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return { allowed: true, decision: DECISIONS.ALLOW, security: inspection, matches: [] };

  const matches = [];
  const rootDir = fs.realpathSync(project.rootPath);

  function walk(dir) {
    if (matches.length >= maxResults) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (matches.length >= maxResults) return;
      if (IGNORED_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      const rel = path.relative(rootDir, full).replace(/\\/g, '/');
      if (isProtectedPath(rel)) continue;
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        if (BINARY_EXTS.has(path.extname(entry.name).toLowerCase())) continue;
        try {
          const stat = fs.statSync(full);
          if (stat.size > 200 * 1024) continue;
          const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].toLowerCase().includes(needle)) {
              matches.push({ path: rel, line: i + 1, preview: lines[i].trim().slice(0, 180) });
              if (matches.length >= maxResults) break;
            }
          }
        } catch {
          // skip unreadable file
        }
      }
    }
  }

  walk(rootDir);
  return { allowed: true, decision: DECISIONS.ALLOW, security: inspection, matches };
}

async function writeProjectFile({ organizationId, project, relativePath, content, agentId = null, taskId = null, userId = null, skipProjectWriteCheck = false }) {
  if (!skipProjectWriteCheck && project.settings?.allowWrites === false) {
    return { allowed: false, decision: DECISIONS.BLOCK, error: 'Project settings prohibit file modifications.' };
  }

  const inspection = await runSecurityInspection({
    organizationId,
    projectId: project.id,
    agentId,
    taskId,
    userId,
    operationType: 'file_write',
    toolName: 'write_file',
    resource: relativePath,
    content: String(content || ''),
    params: { path: relativePath, content: String(content || '') },
  });

  if (inspection.decision !== DECISIONS.ALLOW) {
    await ExecutionRecord.create({
      organizationId,
      taskId,
      agentId,
      projectId: project.id,
      operationType: 'file_write',
      resource: relativePath,
      decision: inspection.decision,
      metadata: { reason: inspection.reason },
    }).catch(() => {});
    return { allowed: false, decision: inspection.decision, security: inspection, error: inspection.reason };
  }

  const safe = resolveSafePath(project.rootPath, relativePath, { mustExist: false });
  const existed = fs.existsSync(safe.fullPath);
  const beforeContent = existed ? fs.readFileSync(safe.fullPath, 'utf8') : null;
  const afterContent = String(content ?? '');

  fs.mkdirSync(path.dirname(safe.fullPath), { recursive: true });
  fs.writeFileSync(safe.fullPath, afterContent, 'utf8');

  const unifiedDiff = createTwoFilesPatch(
    `a/${safe.relativePath}`,
    `b/${safe.relativePath}`,
    beforeContent || '',
    afterContent
  );

  const snapshot = await FileSnapshot.create({
    organizationId,
    projectId: project.id,
    taskId,
    agentId,
    userId,
    relativePath: safe.relativePath,
    operation: existed ? 'modify' : 'create',
    beforeContent,
    afterContent,
    unifiedDiff,
    beforeHash: beforeContent !== null ? sha256(beforeContent) : null,
    afterHash: sha256(afterContent),
  });

  await ExecutionRecord.create({
    organizationId,
    taskId,
    agentId,
    projectId: project.id,
    operationType: 'file_write',
    resource: safe.relativePath,
    decision: DECISIONS.ALLOW,
    metadata: { snapshotId: snapshot.id, operation: snapshot.operation },
  }).catch(() => {});

  return {
    allowed: true,
    decision: DECISIONS.ALLOW,
    security: inspection,
    path: safe.relativePath,
    operation: snapshot.operation,
    snapshotId: snapshot.id,
    unifiedDiff,
  };
}

async function deleteProjectFile({ organizationId, project, relativePath, agentId = null, taskId = null, userId = null }) {
  const inspection = await runSecurityInspection({
    organizationId,
    projectId: project.id,
    agentId,
    taskId,
    userId,
    operationType: 'file_delete',
    toolName: 'delete_file',
    resource: relativePath,
    params: { path: relativePath },
  });

  if (inspection.decision !== DECISIONS.ALLOW) {
    return { allowed: false, decision: inspection.decision, security: inspection, error: inspection.reason };
  }

  const safe = resolveSafePath(project.rootPath, relativePath, { mustExist: true });
  const beforeContent = fs.readFileSync(safe.fullPath, 'utf8');
  fs.unlinkSync(safe.fullPath);

  const snapshot = await FileSnapshot.create({
    organizationId,
    projectId: project.id,
    taskId,
    agentId,
    userId,
    relativePath: safe.relativePath,
    operation: 'delete',
    beforeContent,
    afterContent: null,
    unifiedDiff: createTwoFilesPatch(`a/${safe.relativePath}`, `b/${safe.relativePath}`, beforeContent, ''),
    beforeHash: sha256(beforeContent),
    afterHash: null,
  });

  return { allowed: true, decision: DECISIONS.ALLOW, security: inspection, path: safe.relativePath, snapshotId: snapshot.id };
}

async function rollbackSnapshot({ organizationId, snapshotId, userId }) {
  const snapshot = await FileSnapshot.findOne({ where: { id: snapshotId, organizationId } });
  if (!snapshot) throw new Error('Snapshot not found');
  if (snapshot.rolledBack) throw new Error('Snapshot has already been rolled back');

  const project = await Project.findOne({ where: { id: snapshot.projectId, organizationId } });
  if (!project) throw new Error('Project not found');

  const safe = resolveSafePath(project.rootPath, snapshot.relativePath, { mustExist: false });
  if (snapshot.operation === 'create') {
    if (fs.existsSync(safe.fullPath)) fs.unlinkSync(safe.fullPath);
  } else {
    fs.mkdirSync(path.dirname(safe.fullPath), { recursive: true });
    fs.writeFileSync(safe.fullPath, snapshot.beforeContent || '', 'utf8');
  }

  await snapshot.update({ rolledBack: true });
  await FileSnapshot.create({
    organizationId,
    projectId: project.id,
    taskId: snapshot.taskId,
    userId,
    relativePath: snapshot.relativePath,
    operation: 'rollback',
    beforeContent: snapshot.afterContent,
    afterContent: snapshot.beforeContent,
    unifiedDiff: createTwoFilesPatch(`a/${snapshot.relativePath}`, `b/${snapshot.relativePath}`, snapshot.afterContent || '', snapshot.beforeContent || ''),
    beforeHash: snapshot.afterHash,
    afterHash: snapshot.beforeHash,
  });

  return { rolledBack: true, path: snapshot.relativePath, originalOperation: snapshot.operation };
}

async function executeProjectCommand({ organizationId, project, command, agentId = null, taskId = null, userId = null, signal = null }) {
  if (project.settings?.allowCommands === false) {
    return { allowed: false, decision: DECISIONS.BLOCK, error: 'Project settings prohibit command execution.' };
  }

  const inspection = await runSecurityInspection({
    organizationId,
    projectId: project.id,
    agentId,
    taskId,
    userId,
    operationType: 'command_exec',
    toolName: 'run_sandbox_command',
    resource: command,
    command,
    params: { command },
  });

  if (inspection.decision !== DECISIONS.ALLOW) {
    await ExecutionRecord.create({
      organizationId,
      taskId,
      agentId,
      projectId: project.id,
      operationType: 'command_exec',
      resource: command,
      command,
      decision: inspection.decision,
      stderrPreview: inspection.reason,
    }).catch(() => {});
    return { allowed: false, decision: inspection.decision, security: inspection, error: inspection.reason };
  }

  const safeRoot = fs.realpathSync(project.rootPath);
  const result = await runInSandbox(safeRoot, command, { signal });

  await ExecutionRecord.create({
    organizationId,
    taskId,
    agentId,
    projectId: project.id,
    operationType: 'command_exec',
    resource: result.command,
    command: result.command,
    sandboxMode: result.sandboxMode,
    decision: DECISIONS.ALLOW,
    exitCode: result.exitCode,
    durationMs: result.durationMs,
    stdoutPreview: result.stdout.slice(0, 4000),
    stderrPreview: result.stderr.slice(0, 4000),
  }).catch(() => {});

  return { allowed: true, decision: DECISIONS.ALLOW, security: inspection, result };
}

module.exports = {
  listProjectFiles,
  readProjectFile,
  searchProjectFiles,
  writeProjectFile,
  deleteProjectFile,
  rollbackSnapshot,
  executeProjectCommand,
};
