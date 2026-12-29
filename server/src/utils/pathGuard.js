const fs = require('fs');
const path = require('path');
const { PROTECTED_PATH_PATTERNS } = require('../config/security');

/**
 * Validates and resolves a relative path inside an authorized project root.
 * Blocks path traversal, null bytes, UNC/drive escapes, and symlink escapes.
 */
function resolveSafePath(projectRoot, relativePath = '', options = {}) {
  const { allowProtected = false, mustExist = false } = options;

  if (!projectRoot || typeof projectRoot !== 'string') {
    throw new Error('PATH_GUARD: Project root is required');
  }
  if (typeof relativePath !== 'string') {
    throw new Error('PATH_GUARD: Path must be a string');
  }
  if (relativePath.includes('\0')) {
    throw new Error('PATH_GUARD: Null byte detected in path');
  }

  // Reject explicit absolute paths or Windows drive prefixes when expecting project-relative paths.
  if (path.isAbsolute(relativePath) || /^[a-zA-Z]:/.test(relativePath) || /^\\\\/.test(relativePath)) {
    throw new Error('PATH_GUARD: Absolute paths are not permitted; use paths relative to project root');
  }

  const normalizedRoot = fs.existsSync(projectRoot)
    ? fs.realpathSync(projectRoot)
    : path.resolve(projectRoot);

  const cleaned = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const candidate = path.resolve(normalizedRoot, cleaned);

  const rel = path.relative(normalizedRoot, candidate);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('PATH_GUARD: Path traversal outside authorized project root is blocked');
  }

  // Check symlink escape for existing targets or nearest existing parent directory.
  let checkTarget = candidate;
  while (!fs.existsSync(checkTarget)) {
    const parent = path.dirname(checkTarget);
    if (parent === checkTarget) break;
    checkTarget = parent;
  }
  if (fs.existsSync(checkTarget)) {
    const realTarget = fs.realpathSync(checkTarget);
    const realRel = path.relative(normalizedRoot, realTarget);
    if (realRel.startsWith('..') || path.isAbsolute(realRel)) {
      throw new Error('PATH_GUARD: Symlink target escapes authorized project root');
    }
  }

  if (mustExist && !fs.existsSync(candidate)) {
    throw new Error(`PATH_GUARD: Path does not exist: ${relativePath}`);
  }

  const posixRel = rel.replace(/\\/g, '/');
  if (!allowProtected && posixRel) {
    for (const pattern of PROTECTED_PATH_PATTERNS) {
      if (pattern.test(posixRel)) {
        const err = new Error(`PATH_GUARD: Access to protected path is denied: ${posixRel}`);
        err.isProtectedPath = true;
        throw err;
      }
    }
  }

  return {
    root: normalizedRoot,
    fullPath: candidate,
    relativePath: posixRel || '.',
  };
}

function isProtectedPath(relativePath) {
  const posix = String(relativePath || '').replace(/\\/g, '/');
  return PROTECTED_PATH_PATTERNS.some((p) => p.test(posix));
}

function validateProjectRoot(rootPath, allowedRoots = []) {
  if (!rootPath || typeof rootPath !== 'string' || rootPath.includes('\0')) {
    throw new Error('Invalid project directory path');
  }
  const resolved = path.resolve(rootPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Directory does not exist: ${resolved}`);
  }
  const stat = fs.statSync(resolved);
  if (!stat.isDirectory()) {
    throw new Error(`Path is not a directory: ${resolved}`);
  }
  const real = fs.realpathSync(resolved);

  // Prevent registering OS/system root folders.
  const parsed = path.parse(real);
  if (real === parsed.root) {
    throw new Error('Cannot register filesystem root directory as a project');
  }
  const lower = real.toLowerCase();
  const forbiddenRoots = ['c:\\windows', 'c:\\program files', 'c:\\program files (x86)', '/etc', '/usr', '/bin', '/sbin', '/var', '/root'];
  if (forbiddenRoots.some((f) => lower === f || lower.startsWith(f + path.sep))) {
    throw new Error('Cannot register system directory as a project');
  }

  if (allowedRoots && allowedRoots.length > 0) {
    const insideAllowed = allowedRoots.some((allowed) => {
      const realAllowed = fs.existsSync(allowed) ? fs.realpathSync(allowed) : path.resolve(allowed);
      const r = path.relative(realAllowed, real);
      return !r.startsWith('..') && !path.isAbsolute(r);
    });
    if (!insideAllowed) {
      throw new Error('Project directory is outside configured ALLOWED_PROJECT_ROOTS');
    }
  }

  return real;
}

module.exports = { resolveSafePath, isProtectedPath, validateProjectRoot };
