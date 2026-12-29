const { spawn, execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const env = require('../config/env');
const logger = require('../config/logger');

// Strict command execution guard.
// Tier 1: Ephemeral locked-down Docker container if Docker daemon is available.
// Tier 2: Strict allowlist executor using spawn({ shell: false }) with scrubbed env,
//         no inline eval, no shell metacharacters, cwd locked to authorized project root,
//         and explicit hard timeout & output limits.

const MAX_OUTPUT_BYTES = 128 * 1024;
let dockerAvailableCache = { checked: false, available: false };

function isDockerAvailable() {
  if (dockerAvailableCache.checked) return dockerAvailableCache.available;
  try {
    execFileSync('docker', ['info'], { stdio: 'ignore', timeout: 2500 });
    dockerAvailableCache = { checked: true, available: true };
  } catch {
    dockerAvailableCache = { checked: true, available: false };
  }
  return dockerAvailableCache.available;
}

const FORBIDDEN_PATTERNS = [
  /[;&|`$<>]/, // shell metacharacters
  /\b(rm|rmdir|del|erase|rd|format|diskpart|shutdown|reboot|powershell|pwsh|cmd|bash|sh|zsh|curl|wget|Invoke-WebRequest|iwr|nc|netcat|ssh|scp|ftp|certutil|reg|sc)\b/i,
  /(--eval|-e\b|--require|-r\b|--import)/i,
  /\.\.[/\\]/, // parent traversal
];

// Explicit allowlist of safe command shapes.
const ALLOWED_COMMANDS = [
  { name: 'npm-test', match: /^npm\s+test(\s+--\s+[\w./=-]+)?$/i, bin: 'npm', parseArgs: (parts) => parts.slice(1) },
  { name: 'npm-run-test', match: /^npm\s+run\s+(test|lint|check|build)(:[\w-]+)?$/i, bin: 'npm', parseArgs: (parts) => parts.slice(1) },
  { name: 'node-test', match: /^node\s+--test(\s+[\w./\\*-]+)*$/i, bin: 'node', parseArgs: (parts) => parts.slice(1) },
  { name: 'node-check', match: /^node\s+--check\s+[\w./\\-]+$/i, bin: 'node', parseArgs: (parts) => parts.slice(1) },
  { name: 'node-script', match: /^node\s+(?!-)[\w./\\-]+\.(js|mjs|cjs)$/i, bin: 'node', parseArgs: (parts) => parts.slice(1) },
  { name: 'git-status', match: /^git\s+(status|diff|log)(\s+--[\w=-]+|\s+-\d+)?$/i, bin: 'git', parseArgs: (parts) => parts.slice(1) },
];

function validateCommand(commandStr) {
  if (!commandStr || typeof commandStr !== 'string') {
    return { allowed: false, reason: 'Command must be a non-empty string' };
  }
  const trimmed = commandStr.trim().replace(/\s+/g, ' ');
  if (trimmed.length > 300) {
    return { allowed: false, reason: 'Command exceeds maximum allowed length' };
  }

  for (const pattern of FORBIDDEN_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        allowed: false,
        reason: `Command contains prohibited pattern or unsafe binary: ${pattern.source}`,
        risk: 'HIGH',
      };
    }
  }

  const rule = ALLOWED_COMMANDS.find((r) => r.match.test(trimmed));
  if (!rule) {
    return {
      allowed: false,
      reason: 'Command is not in the approved sandbox allowlist (allowed: npm test, npm run lint/check/build, node --test, node --check, safe node <file.js>, git status/diff/log)',
      risk: 'HIGH',
    };
  }

  const parts = trimmed.split(' ');
  const args = rule.parseArgs(parts);

  // Additional check: any path-like arg must stay inside project root (no absolute paths)
  for (const arg of args) {
    if (!arg.startsWith('-') && (path.isAbsolute(arg) || /^[a-zA-Z]:/.test(arg))) {
      return { allowed: false, reason: `Absolute path argument is not permitted: ${arg}`, risk: 'HIGH' };
    }
  }

  return {
    allowed: true,
    ruleName: rule.name,
    bin: rule.bin,
    args,
    normalized: trimmed,
  };
}

function getScrubbedEnv() {
  return {
    PATH: process.env.PATH || process.env.Path || '',
    SystemRoot: process.env.SystemRoot || '',
    TEMP: process.env.TEMP || '',
    TMP: process.env.TMP || '',
    NODE_ENV: 'test',
    CI: 'true',
    AGENTSHIELD_SANDBOX: 'true',
  };
}

function resolveWindowsBin(bin) {
  if (process.platform === 'win32' && bin === 'npm') {
    const nodeDir = path.dirname(process.execPath);
    const npmCli = path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js');
    if (fs.existsSync(npmCli)) {
      return { execPath: process.execPath, prefixArgs: [npmCli] };
    }
    return { execPath: 'npm.cmd', prefixArgs: [] };
  }
  if (bin === 'node') {
    return { execPath: process.execPath, prefixArgs: [] };
  }
  return { execPath: bin, prefixArgs: [] };
}

async function runInSandbox(projectRoot, commandStr, options = {}) {
  const timeoutMs = Math.min(options.timeoutMs || env.limits.commandTimeoutMs, 60000);
  const validation = validateCommand(commandStr);

  if (!validation.allowed) {
    const err = new Error(`Sandbox rejected command: ${validation.reason}`);
    err.code = 'SANDBOX_COMMAND_REJECTED';
    err.reason = validation.reason;
    throw err;
  }

  const useDocker = isDockerAvailable();
  const sandboxMode = useDocker ? 'docker' : 'restricted-allowlist';
  const startTime = Date.now();

  let execPath;
  let execArgs;

  if (useDocker) {
    execPath = 'docker';
    execArgs = [
      'run', '--rm',
      '--network', 'none',
      '--memory', '256m',
      '--cpus', '0.5',
      '--pids-limit', '64',
      '-v', `${projectRoot}:/workspace:ro`,
      '-w', '/workspace',
      'node:22-alpine',
      validation.bin, ...validation.args,
    ];
  } else {
    const resolved = resolveWindowsBin(validation.bin);
    execPath = resolved.execPath;
    execArgs = [...resolved.prefixArgs, ...validation.args];
  }

  logger.info('Executing sandboxed command', { sandboxMode, rule: validation.ruleName, command: validation.normalized });

  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let truncated = false;

    const child = spawn(execPath, execArgs, {
      cwd: projectRoot,
      env: getScrubbedEnv(),
      shell: false,
      windowsHide: true,
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    if (options.signal) {
      options.signal.addEventListener('abort', () => {
        child.kill('SIGKILL');
      }, { once: true });
    }

    child.stdout.on('data', (chunk) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += chunk.toString('utf8').slice(0, MAX_OUTPUT_BYTES - stdout.length);
      } else {
        truncated = true;
      }
    });

    child.stderr.on('data', (chunk) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += chunk.toString('utf8').slice(0, MAX_OUTPUT_BYTES - stderr.length);
      } else {
        truncated = true;
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        command: validation.normalized,
        sandboxMode,
        exitCode: -1,
        stdout,
        stderr: stderr + (err.message || ''),
        timedOut,
        truncated,
        durationMs: Date.now() - startTime,
        success: false,
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        command: validation.normalized,
        sandboxMode,
        exitCode: code,
        stdout,
        stderr,
        timedOut,
        truncated,
        durationMs: Date.now() - startTime,
        success: code === 0 && !timedOut,
      });
    });
  });
}

module.exports = {
  validateCommand,
  runInSandbox,
  isDockerAvailable,
  ALLOWED_COMMANDS,
};
