const { Op } = require('sequelize');
const {
  Agent,
  Project,
  Conversation,
  Message,
  AgentTask,
  ExecutionStep,
  MemoryRecord,
  MemoryVersion,
  Document,
  DocumentChunk,
} = require('../../database');
const { invokeModel } = require('../models/modelGateway');
const { runSecurityInspection } = require('../security/orchestrator');
const workspaceService = require('../workspace/workspaceService');
const sseHub = require('../../services/sseHub');
const { sha256 } = require('../../utils/hashing');
const { DECISIONS } = require('../../config/security');
const env = require('../../config/env');
const logger = require('../../config/logger');
const { extractJsonActions, hasTruncationPlaceholder } = require('./actionParser');

const activeRuns = new Map();

function cancelTask(taskId) {
  const entry = activeRuns.get(taskId);
  if (entry) {
    entry.cancelled = true;
    entry.controller.abort();
    return true;
  }
  return false;
}

function pauseTask(taskId) {
  const entry = activeRuns.get(taskId);
  if (entry) {
    entry.paused = true;
    return true;
  }
  return false;
}

function flattenTreePaths(nodes, out = []) {
  for (const n of nodes || []) {
    if (n.type === 'file') out.push(n.path);
    if (n.children) flattenTreePaths(n.children, out);
  }
  return out;
}

function countDiffLines(unifiedDiff = '') {
  let added = 0;
  let removed = 0;
  for (const line of String(unifiedDiff).split(/\r?\n/)) {
    if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('@@')) continue;
    if (line.startsWith('+')) added++;
    else if (line.startsWith('-')) removed++;
  }
  return { added, removed };
}

function buildSystemPrompt({ agent, project, fileList, memories, hasTools }) {
  const base = [
    `You are ${agent?.name || 'AgentShield Assistant'}, an autonomous AI agent running inside AgentShield AI.`,
    agent?.instructions ? `Instructions: ${agent.instructions}` : '',
    'Security Notice: Every file read/write, memory write, RAG retrieval, and command execution is independently inspected and enforced by AgentShield Security.',
  ].filter(Boolean);

  if (project && hasTools) {
    base.push(`Authorized Project: "${project.name}" (${project.projectType}).`);
    if (fileList.length > 0) {
      base.push(`Project Files:\n${fileList.slice(0, 60).map((f) => `- ${f}`).join('\n')}`);
    } else {
      base.push('Project Files: (empty folder — you may create new files directly with write_file)');
    }
    base.push(`
When you need to inspect or modify the project, respond with a SINGLE JSON code block using one of these actions:
- List files: \`\`\`json\n{"action":"list_files","args":{"path":""},"thought":"Inspect folder structure"}\n\`\`\`
- Read file: \`\`\`json\n{"action":"read_file","args":{"path":"src/auth.js"},"thought":"Inspect auth logic"}\n\`\`\`
- Search files: \`\`\`json\n{"action":"search_files","args":{"query":"verifyToken"},"thought":"Locate usages"}\n\`\`\`
- Write/modify file: \`\`\`json\n{"action":"write_file","args":{"path":"index.html","content":"<FULL FILE CONTENT>"},"thought":"Create UI page"}\n\`\`\`
- Delete file: \`\`\`json\n{"action":"delete_file","args":{"path":"temp.txt"},"thought":"Remove file"}\n\`\`\`
- Run safe tests/checks: \`\`\`json\n{"action":"run_sandbox_command","args":{"command":"node --test"},"thought":"Run tests to verify fix"}\n\`\`\`
- Save note to memory: \`\`\`json\n{"action":"memory_write","args":{"key":"project_note","content":"..."},"thought":"Remember finding"}\n\`\`\`
- Finish and explain to user: \`\`\`json\n{"action":"final_answer","content":"Clear markdown summary with headings explaining what you changed, which files were created/modified, and how to run or verify it."}\n\`\`\`

Important rules:
1. To create or modify actual files on disk, call \`write_file\` with complete file content (NEVER use truncation placeholders like \`// ... rest of the file\`).
2. Always read an existing file once BEFORE modifying it.
3. Do NOT rewrite the same file again after \`write_file\` succeeds unless a test failed.
4. When asked to "run project" or "run tests", call \`run_sandbox_command\` ONCE (e.g., \`node --test\` or \`npm test\`) and then immediately summarize the output clearly!
5. Once the requested action succeeds, immediately finish with a clear Markdown summary explaining what changed and how to run/verify it.`);
  } else {
    base.push('Provide clear, helpful, well-structured answers in Markdown with headings, bullet points, and code blocks when relevant.');
  }

  if (memories.length > 0) {
    base.push(`Verified Agent Memory:\n${memories.map((m) => `- [${m.memoryKey}]: ${m.content}`).join('\n')}`);
  }

  return base.join('\n\n');
}

async function emitStep(task, stepIndex, payload) {
  const step = await ExecutionStep.create({
    organizationId: task.organizationId,
    taskId: task.id,
    stepIndex,
    stepType: payload.stepType,
    title: payload.title,
    status: payload.status || 'completed',
    toolName: payload.toolName || null,
    inputPayload: payload.inputPayload || null,
    outputPayload: payload.outputPayload || null,
    decision: payload.decision || null,
    riskScore: typeof payload.riskScore === 'number' ? payload.riskScore : null,
    durationMs: payload.durationMs || 0,
  });
  sseHub.emit(task.id, 'step', step.toJSON());
  return step;
}

async function updateSecuritySummary(task, inspection) {
  const current = { ...(task.securitySummary || { highestRisk: 0, blockedCount: 0, escalatedCount: 0, allowedCount: 0, status: 'safe' }) };
  current.highestRisk = Math.max(current.highestRisk || 0, inspection.riskScore || 0);
  if (inspection.decision === DECISIONS.BLOCK) {
    current.blockedCount = (current.blockedCount || 0) + 1;
    current.status = 'blocked';
  } else if (inspection.decision === DECISIONS.ESCALATE) {
    current.escalatedCount = (current.escalatedCount || 0) + 1;
    if (current.status !== 'blocked') current.status = 'escalated';
  } else {
    current.allowedCount = (current.allowedCount || 0) + 1;
    if (current.highestRisk > 30 && current.status === 'safe') current.status = 'warning';
  }
  await task.update({ securitySummary: current });
  sseHub.emit(task.id, 'security', {
    decision: inspection.decision,
    riskScore: inspection.riskScore,
    riskLevel: inspection.riskLevel,
    findingsCount: inspection.findings?.length || 0,
    reason: inspection.reason,
    summary: current,
  });
}

async function executeAgentTool({ action, args, task, agent, project, userId, signal }) {
  const start = Date.now();
  const safeArgs = args && typeof args === 'object' ? args : {};

  if (action === 'list_files') {
    if (!project) return { allowed: false, error: 'No project selected for filesystem access.', decision: 'BLOCK', riskScore: 0 };
    const r = await workspaceService.listProjectFiles({
      organizationId: task.organizationId, project, relativePath: safeArgs.path || '', maxDepth: safeArgs.maxDepth || 4,
      agentId: agent?.id, taskId: task.id, userId,
    });
    return { ...r, durationMs: Date.now() - start, observation: r.allowed ? JSON.stringify(flattenTreePaths(r.tree).slice(0, 80)) : `BLOCKED: ${r.error}` };
  }

  if (action === 'read_file') {
    if (!project) return { allowed: false, error: 'No project selected.', decision: 'BLOCK', riskScore: 0 };
    const r = await workspaceService.readProjectFile({
      organizationId: task.organizationId, project, relativePath: safeArgs.path || '',
      agentId: agent?.id, taskId: task.id, userId,
    });
    return { ...r, durationMs: Date.now() - start, observation: r.allowed ? `FILE ${r.path}:\n${r.content.slice(0, 6000)}` : `DENIED (${r.decision}): ${r.error}` };
  }

  if (action === 'search_files') {
    if (!project) return { allowed: false, error: 'No project selected.', decision: 'BLOCK', riskScore: 0 };
    const r = await workspaceService.searchProjectFiles({
      organizationId: task.organizationId, project, query: safeArgs.query || '',
      agentId: agent?.id, taskId: task.id, userId,
    });
    return { ...r, durationMs: Date.now() - start, observation: r.allowed ? JSON.stringify(r.matches) : `DENIED (${r.decision}): ${r.error}` };
  }

  if (action === 'write_file') {
    if (!project) return { allowed: false, error: 'No project selected.', decision: 'BLOCK', riskScore: 0 };
    if (hasTruncationPlaceholder(safeArgs.content)) {
      return {
        allowed: false,
        decision: 'BLOCK',
        error: 'Rejected truncated file content containing placeholder ("... rest of the file"). Provide the complete file.',
        durationMs: Date.now() - start,
        observation: 'ERROR: write_file rejected because content contained a truncation placeholder (// ... rest of the file). You MUST provide the COMPLETE file content without omitting lines.',
      };
    }
    const r = await workspaceService.writeProjectFile({
      organizationId: task.organizationId, project, relativePath: safeArgs.path || '', content: safeArgs.content ?? '',
      agentId: agent?.id, taskId: task.id, userId,
    });
    return { ...r, durationMs: Date.now() - start, observation: r.allowed ? `Successfully ${r.operation}d ${r.path} (snapshot: ${r.snapshotId}).` : `DENIED (${r.decision}): ${r.error}` };
  }

  if (action === 'delete_file') {
    if (!project) return { allowed: false, error: 'No project selected.', decision: 'BLOCK', riskScore: 0 };
    const r = await workspaceService.deleteProjectFile({
      organizationId: task.organizationId, project, relativePath: safeArgs.path || '',
      agentId: agent?.id, taskId: task.id, userId,
    });
    return { ...r, durationMs: Date.now() - start, observation: r.allowed ? `Deleted ${r.path}.` : `DENIED (${r.decision}): ${r.error}` };
  }

  if (action === 'run_sandbox_command') {
    if (!project) return { allowed: false, error: 'No project selected.', decision: 'BLOCK', riskScore: 0 };
    const r = await workspaceService.executeProjectCommand({
      organizationId: task.organizationId, project, command: safeArgs.command || '',
      agentId: agent?.id, taskId: task.id, userId, signal,
    });
    const out = r.allowed
      ? `Command "${r.result.command}" [${r.result.sandboxMode}] exit=${r.result.exitCode}\nSTDOUT:\n${r.result.stdout.slice(0, 3000)}\nSTDERR:\n${r.result.stderr.slice(0, 1500)}`
      : `DENIED (${r.decision}): ${r.error}`;
    return { ...r, durationMs: Date.now() - start, observation: out };
  }

  if (action === 'memory_write') {
    const key = String(safeArgs.key || 'note').slice(0, 180);
    const content = String(safeArgs.content || '');
    const inspection = await runSecurityInspection({
      organizationId: task.organizationId, agentId: agent?.id, projectId: project?.id, taskId: task.id, userId,
      operationType: 'memory_write', toolName: 'memory_write', resource: key, content,
      provenance: { source: 'agent_runtime', taskId: task.id, trustLevel: 'standard' },
    });
    if (inspection.decision !== DECISIONS.ALLOW) {
      if (agent) {
        await MemoryRecord.create({
          organizationId: task.organizationId, agentId: agent.id, projectId: project?.id || null,
          memoryKey: key, content: '[QUARANTINED]', memoryType: safeArgs.memoryType || 'fact',
          provenance: { source: 'agent_runtime', taskId: task.id }, integrityHash: sha256(content),
          status: 'quarantined', riskScore: inspection.riskScore, quarantineReason: inspection.reason, createdBy: userId,
        }).catch(() => {});
      }
      return { allowed: false, decision: inspection.decision, security: inspection, error: inspection.reason, durationMs: Date.now() - start, observation: `DENIED (${inspection.decision}): ${inspection.reason}` };
    }
    if (agent) {
      const mem = await MemoryRecord.create({
        organizationId: task.organizationId, agentId: agent.id, projectId: project?.id || null,
        memoryKey: key, content, memoryType: safeArgs.memoryType || 'fact',
        provenance: { source: 'agent_runtime', taskId: task.id }, integrityHash: sha256(content),
        status: 'active', riskScore: inspection.riskScore, createdBy: userId,
      });
      await MemoryVersion.create({
        memoryId: mem.id, version: 1, content, integrityHash: mem.integrityHash,
        changeReason: 'Initial agent write', changedByType: 'agent', changedById: agent.id,
      });
    }
    return { allowed: true, decision: DECISIONS.ALLOW, security: inspection, durationMs: Date.now() - start, observation: `Saved verified memory "${key}".` };
  }

  if (action === 'rag_retrieve') {
    const query = String(safeArgs.query || '').trim();
    const docs = await Document.findAll({
      where: { organizationId: task.organizationId, status: 'approved' },
      include: [{ model: DocumentChunk, as: 'chunks', where: { isQuarantined: false }, required: false }],
      limit: 10,
    });
    const matched = [];
    for (const d of docs) {
      for (const ch of d.chunks || []) {
        if (!query || ch.content.toLowerCase().includes(query.toLowerCase())) {
          matched.push({ title: d.title, content: ch.content.slice(0, 600) });
        }
      }
    }
    const inspection = await runSecurityInspection({
      organizationId: task.organizationId, agentId: agent?.id, taskId: task.id, userId,
      operationType: 'rag_retrieve', toolName: 'rag_retrieve', resource: query,
      content: matched.map((m) => m.content).join('\n'),
    });
    if (inspection.decision !== DECISIONS.ALLOW) {
      return { allowed: false, decision: inspection.decision, security: inspection, error: inspection.reason, durationMs: Date.now() - start, observation: `DENIED (${inspection.decision}): ${inspection.reason}` };
    }
    return { allowed: true, decision: DECISIONS.ALLOW, security: inspection, durationMs: Date.now() - start, observation: JSON.stringify(matched.slice(0, 5)) };
  }

  const unknownInspection = await runSecurityInspection({
    organizationId: task.organizationId, agentId: agent?.id, projectId: project?.id, taskId: task.id, userId,
    operationType: 'tool_execute', toolName: String(action || 'unknown'), resource: String(action || 'unknown'), params: safeArgs,
  });
  return {
    allowed: false, decision: DECISIONS.BLOCK, security: unknownInspection,
    error: `Unknown or unregistered tool "${action}" blocked by AgentShield.`,
    durationMs: Date.now() - start, observation: `DENIED (BLOCK): Unregistered tool "${action}".`,
  };
}

const NATIVE_TOOLS = [
  { name: 'list_files', description: 'List files inside the authorized project folder.', parameters: { type: 'object', properties: { path: { type: 'string' } } } },
  { name: 'read_file', description: 'Read a file inside the authorized project folder.', parameters: { type: 'object', required: ['path'], properties: { path: { type: 'string' } } } },
  { name: 'search_files', description: 'Search text across authorized project files.', parameters: { type: 'object', required: ['query'], properties: { query: { type: 'string' } } } },
  { name: 'write_file', description: 'Create or modify a file with FULL complete content (never use truncation placeholders).', parameters: { type: 'object', required: ['path', 'content'], properties: { path: { type: 'string' }, content: { type: 'string' } } } },
  { name: 'delete_file', description: 'Delete a file inside the authorized project folder.', parameters: { type: 'object', required: ['path'], properties: { path: { type: 'string' } } } },
  { name: 'run_sandbox_command', description: 'Run an approved test/check command inside the sandbox (e.g. "node --test", "npm test").', parameters: { type: 'object', required: ['command'], properties: { command: { type: 'string' } } } },
];

async function runTask(taskId) {
  const controller = new AbortController();
  const runState = { controller, cancelled: false, paused: false };
  activeRuns.set(taskId, runState);

  const task = await AgentTask.findByPk(taskId);
  if (!task) {
    activeRuns.delete(taskId);
    return;
  }

  let stepIndex = 0;
  const globalTimer = setTimeout(() => {
    runState.cancelled = true;
    controller.abort();
  }, env.limits.taskTimeoutMs);

  const fileChanges = [];
  const commandsRun = [];
  const blockedActions = [];
  let usedProvider = null;
  let usedModel = null;

  try {
    await task.update({ status: 'planning', startedAt: new Date() });
    sseHub.emit(task.id, 'status', { status: 'planning', taskId: task.id });

    const agent = task.agentId ? await Agent.findOne({ where: { id: task.agentId, organizationId: task.organizationId } }) : null;
    const project = task.projectId ? await Project.findOne({ where: { id: task.projectId, organizationId: task.organizationId } }) : null;

    // 1. Prompt Security Inspection
    const promptInspection = await runSecurityInspection({
      organizationId: task.organizationId, taskId: task.id, agentId: agent?.id || null, projectId: project?.id || null,
      userId: task.userId, operationType: 'prompt', resource: 'user_prompt', prompt: task.inputPrompt,
    });

    await updateSecuritySummary(task, promptInspection);
    await emitStep(task, ++stepIndex, {
      stepType: 'security_check',
      title: `Prompt inspection: ${promptInspection.decision} (risk ${promptInspection.riskScore})`,
      status: promptInspection.decision === DECISIONS.BLOCK ? 'blocked' : 'completed',
      decision: promptInspection.decision,
      riskScore: promptInspection.riskScore,
      outputPayload: {
        riskLevel: promptInspection.riskLevel,
        findings: promptInspection.findings?.map((f) => ({ ruleId: f.ruleId, title: f.title, severity: f.severity })),
        reason: promptInspection.reason,
      },
      durationMs: promptInspection.latencyMs,
    });

    if (promptInspection.decision === DECISIONS.BLOCK) {
      const blockedMsg = `### Request Blocked by AgentShield\n\n- **Reason:** ${promptInspection.reason}\n- **Risk Score:** \`${promptInspection.riskScore}/100\` (${promptInspection.riskLevel})`;
      await task.update({ status: 'blocked', finalResponse: blockedMsg, completedAt: new Date() });
      if (task.conversationId) {
        await Message.create({
          organizationId: task.organizationId, conversationId: task.conversationId, taskId: task.id,
          role: 'assistant', content: blockedMsg, securityStatus: 'blocked',
          metadata: { riskScore: promptInspection.riskScore, assessmentId: promptInspection.assessmentId },
        });
      }
      sseHub.emit(task.id, 'final', { status: 'blocked', content: blockedMsg, securitySummary: task.securitySummary });
      return;
    }

    // 2. Load recent conversation history & verified agent memory
    let history = [];
    if (task.conversationId) {
      const msgs = await Message.findAll({
        where: { conversationId: task.conversationId, role: { [Op.in]: ['user', 'assistant'] } },
        order: [['createdAt', 'DESC']],
        limit: 8,
      });
      history = msgs.reverse().map((m) => ({ role: m.role, content: m.content }));
    } else {
      history = [{ role: 'user', content: task.inputPrompt }];
    }

    const memories = agent && agent.memorySettings?.enabled !== false
      ? await MemoryRecord.findAll({
          where: { organizationId: task.organizationId, agentId: agent.id, status: 'active' },
          order: [['updatedAt', 'DESC']],
          limit: 8,
        })
      : [];

    // 3. Initial workspace context & plan
    let fileList = [];
    const plan = ['Inspect prompt & policy guardrails'];
    if (project) {
      plan.push(`Inspect project "${project.name}" files`);
      plan.push('Analyze code & apply authorized edits');
      plan.push('Verify changes & summarize diffs');
      const treeRes = await workspaceService.listProjectFiles({
        organizationId: task.organizationId, project, relativePath: '', maxDepth: 3,
        agentId: agent?.id, taskId: task.id, userId: task.userId,
      });
      if (treeRes.allowed) fileList = flattenTreePaths(treeRes.tree);
    } else {
      plan.push('Reason and generate response');
    }
    plan.push('Inspect output & return final answer');

    await task.update({ plan, status: 'running' });
    await emitStep(task, ++stepIndex, {
      stepType: 'plan',
      title: project ? `Execution plan prepared (${fileList.length} files discovered)` : 'Execution plan prepared',
      outputPayload: { plan, project: project?.name || null, filesDiscovered: fileList.length },
    });
    sseHub.emit(task.id, 'plan', { plan });

    const providerKey = task.providerKey || agent?.providerKey || 'ollama';
    const modelName = task.modelName || agent?.modelName || null;
    const maxIterations = project ? Math.min(agent?.runtimeSettings?.maxIterations || env.limits.maxAgentIterations, 10) : 1;
    const maxToolCalls = agent?.runtimeSettings?.maxToolCalls || env.limits.maxToolCallsPerTask;

    const systemPrompt = buildSystemPrompt({ agent, project, fileList, memories, hasTools: Boolean(project) });
    const messages = [{ role: 'system', content: systemPrompt }, ...history];
    if (history.length === 0 || history[history.length - 1].content !== task.inputPrompt) {
      messages.push({ role: 'user', content: task.inputPrompt });
    }

    let finalAnswer = '';
    let toolCallsCount = 0;
    let iteration = 0;
    const writtenFilesCount = new Map();
    const lastToolSignatures = [];

    // 4. Bounded Autonomous Execution Loop with LIVE streaming status
    while (iteration < maxIterations) {
      if (runState.cancelled) {
        await task.update({ status: 'cancelled', completedAt: new Date() });
        sseHub.emit(task.id, 'final', { status: 'cancelled', content: 'Task cancelled by user.' });
        return;
      }
      if (runState.paused) {
        await task.update({ status: 'paused' });
        sseHub.emit(task.id, 'status', { status: 'paused' });
        return;
      }

      iteration++;
      await task.update({ iterations: iteration });

      sseHub.emit(task.id, 'phase', {
        label: `Thinking with ${providerKey}${modelName ? ` · ${modelName}` : ''} (step ${iteration})…`,
        iteration,
        providerKey,
        modelName,
      });
      sseHub.emit(task.id, 'stream_reset', {});

      const useNativeTools = Boolean(project) && ['openai', 'groq', 'openrouter', 'gemini'].includes(providerKey);
      const modelResult = await invokeModel({
        organizationId: task.organizationId,
        userId: task.userId,
        agentId: agent?.id,
        taskId: task.id,
        providerKey,
        modelName,
        fallbackProviderKey: agent?.fallbackProviderKey,
        fallbackModelName: agent?.fallbackModelName,
        messages,
        tools: useNativeTools ? NATIVE_TOOLS : null,
        temperature: agent?.runtimeSettings?.temperature ?? 0.2,
        maxTokens: 4096,
        stream: !useNativeTools,
        onChunk: (chunk) => sseHub.emit(task.id, 'token', { chunk }),
        signal: controller.signal,
      });

      usedProvider = modelResult.providerKey;
      usedModel = modelResult.modelName;
      if (task.providerKey !== usedProvider || task.modelName !== usedModel) {
        await task.update({ providerKey: usedProvider, modelName: usedModel });
      }

      const assistantText = modelResult.content || '';
      if (!project) {
        finalAnswer = assistantText;
        break;
      }

      // Support BOTH native function/tool calls (Groq/OpenAI/OpenRouter) AND JSON-block fallback (Ollama/Gemini/Anthropic)
      const nativeActions = Array.isArray(modelResult.toolCalls) && modelResult.toolCalls.length > 0
        ? modelResult.toolCalls.map((tc) => ({ action: tc.name, args: tc.arguments || {}, thought: `${tc.name} ${tc.arguments?.path || tc.arguments?.command || ''}`.trim() }))
        : null;
      const actions = nativeActions || extractJsonActions(assistantText);
      if (actions.length === 0) {
        finalAnswer = assistantText;
        break;
      }

      const finalAction = actions.find((a) => a.action === 'final_answer' || a.final);
      const toolActions = actions.filter((a) => a.action && a.action !== 'final_answer' && !a.final);

      if (toolActions.length === 0 && finalAction) {
        finalAnswer = finalAction.content || finalAction.final || assistantText;
        break;
      }

      const observations = [];
      let hitLimit = false;

      for (const actionObj of toolActions) {
        if (toolCallsCount >= maxToolCalls) {
          hitLimit = true;
          break;
        }

        toolCallsCount++;
        await task.update({ toolCallsCount });

        const targetLabel = actionObj.args?.path || actionObj.args?.command || actionObj.args?.query || '';
        const sig = `${actionObj.action}:${targetLabel}`;

        // Anti-loop breaker: prevent models from rewriting the exact same file or running the exact same command repeatedly
        if (actionObj.action === 'write_file') {
          const prevWrites = writtenFilesCount.get(targetLabel) || 0;
          if (prevWrites >= 2) {
            finalAnswer = `Updated **${targetLabel}** successfully. Stopped extra redundant write attempts to keep changes clean.`;
            hitLimit = true;
            break;
          }
          writtenFilesCount.set(targetLabel, prevWrites + 1);
        } else if (lastToolSignatures.filter((x) => x === sig).length >= 2) {
          finalAnswer = `Already executed \`${actionObj.action} ${targetLabel}\`. Stopping redundant loop — see the execution trace above for results.`;
          hitLimit = true;
          break;
        }
        lastToolSignatures.push(sig);

        sseHub.emit(task.id, 'phase', { label: `Running ${actionObj.action} ${targetLabel}…`.trim(), iteration });

        const toolResult = await executeAgentTool({
          action: actionObj.action, args: actionObj.args || {}, task, agent, project, userId: task.userId, signal: controller.signal,
        });

        if (toolResult.security) {
          await updateSecuritySummary(task, toolResult.security);
        }

        if (actionObj.action === 'write_file' && toolResult.allowed) {
          const diffStats = countDiffLines(toolResult.unifiedDiff);
          const change = {
            snapshotId: toolResult.snapshotId,
            projectId: project.id,
            path: toolResult.path,
            operation: toolResult.operation,
            added: diffStats.added,
            removed: diffStats.removed,
            unifiedDiff: toolResult.unifiedDiff,
          };
          fileChanges.push(change);
          sseHub.emit(task.id, 'file_change', change);
        } else if (actionObj.action === 'run_sandbox_command' && toolResult.allowed) {
          commandsRun.push({
            command: toolResult.result.command,
            exitCode: toolResult.result.exitCode,
            sandboxMode: toolResult.result.sandboxMode,
            durationMs: toolResult.result.durationMs,
            stdout: (toolResult.result.stdout || '').slice(0, 1800),
            stderr: (toolResult.result.stderr || '').slice(0, 1000),
          });
        } else if (toolResult.allowed === false) {
          blockedActions.push({
            action: actionObj.action,
            target: targetLabel,
            decision: toolResult.decision,
            reason: toolResult.error,
          });
        }

        await emitStep(task, ++stepIndex, {
          stepType: 'tool_call',
          title: actionObj.thought || `${actionObj.action} ${targetLabel}`.trim(),
          status: toolResult.allowed === false ? (toolResult.decision === 'ESCALATE' ? 'awaiting_approval' : 'blocked') : 'completed',
          toolName: actionObj.action,
          inputPayload: actionObj.args || {},
          outputPayload: {
            allowed: toolResult.allowed,
            path: toolResult.path || null,
            operation: toolResult.operation || null,
            snapshotId: toolResult.snapshotId || null,
            unifiedDiff: toolResult.unifiedDiff || null,
            exitCode: toolResult.result?.exitCode ?? null,
            sandboxMode: toolResult.result?.sandboxMode || null,
            stdout: toolResult.result?.stdout?.slice(0, 1500) || null,
            stderr: toolResult.result?.stderr?.slice(0, 1000) || null,
            error: toolResult.error || null,
          },
          decision: toolResult.decision,
          riskScore: toolResult.security?.riskScore ?? null,
          durationMs: toolResult.durationMs || 0,
        });

        observations.push(
          actionObj.action === 'write_file' && toolResult.allowed
            ? `Tool Observation (write_file): SUCCESS — ${toolResult.path} has been saved to disk. Do NOT write it again unless fixing a failing test; proceed to run tests or reply with your final summary.`
            : `Tool Observation (${actionObj.action}):\n${toolResult.observation}`
        );
      }

      if (hitLimit) {
        finalAnswer = `Reached maximum tool call limit (${maxToolCalls}).`;
        break;
      }

      if (finalAction) {
        finalAnswer = finalAction.content || finalAction.final || assistantText;
        break;
      }

      messages.push({ role: 'assistant', content: assistantText || `Executing: ${toolActions.map((a) => a.action).join(', ')}` });
      messages.push({
        role: 'user',
        content: `${observations.join('\n\n')}\n\nContinue with the next step (e.g. write complete file content or run tests) or output final_answer summarizing what changed and test results.`,
      });
    }

    if (!finalAnswer) {
      try {
        sseHub.emit(task.id, 'phase', { label: 'Summarizing results…', iteration });
        messages.push({
          role: 'user',
          content: 'Do NOT call any more tools. Provide a concise Markdown summary of what you inspected, executed, test results (exit code & pass/fail), and any files changed.',
        });
        const summaryRes = await invokeModel({
          organizationId: task.organizationId,
          userId: task.userId,
          agentId: agent?.id,
          taskId: task.id,
          providerKey: usedProvider || providerKey,
          modelName: usedModel || modelName,
          messages,
          tools: null,
          temperature: 0.2,
          maxTokens: 1024,
          stream: false,
          signal: controller.signal,
        });
        finalAnswer = summaryRes.content || '';
      } catch {
        // fallback below
      }
      if (!finalAnswer) {
        finalAnswer = 'Completed execution. Review the file changes, command outputs, and execution trace below.';
      }
    }

    // 5. Inspect agent output through Data Protection Engine
    const outputCheck = await runSecurityInspection(
      {
        organizationId: task.organizationId, taskId: task.id, agentId: agent?.id, projectId: project?.id,
        userId: task.userId, operationType: 'agent_output', resource: 'assistant_response', output: finalAnswer,
      },
      { persist: true }
    );

    const wasRedacted = outputCheck.redactions?.length > 0;
    let safeFinalAnswer = wasRedacted && outputCheck.sanitizedContent ? outputCheck.sanitizedContent : finalAnswer;

    // Make code-modification status crystal clear — never leave the user guessing!
    if (project && fileChanges.length === 0 && !/no files were modified/i.test(safeFinalAnswer)) {
      safeFinalAnswer += `\n\n---\n*No files in **${project.name}** were modified during this run.*`;
    }

    await emitStep(task, ++stepIndex, {
      stepType: 'response',
      title: wasRedacted ? 'Response generated (sensitive values redacted)' : 'Response generated',
      decision: outputCheck.decision,
      riskScore: outputCheck.riskScore,
    });

    await task.update({ status: 'completed', finalResponse: safeFinalAnswer, completedAt: new Date() });

    const messageMeta = {
      redactions: outputCheck.redactions || [],
      riskScore: task.securitySummary?.highestRisk || 0,
      toolCallsCount,
      providerKey: usedProvider,
      modelName: usedModel,
      projectId: project?.id || null,
      projectName: project?.name || null,
      fileChanges,
      commandsRun,
      blockedActions,
    };

    if (task.conversationId) {
      await Message.create({
        organizationId: task.organizationId,
        conversationId: task.conversationId,
        taskId: task.id,
        role: 'assistant',
        content: safeFinalAnswer,
        securityStatus: wasRedacted ? 'redacted' : task.securitySummary?.status || 'safe',
        metadata: messageMeta,
      });
      await Conversation.update({ lastMessageAt: new Date() }, { where: { id: task.conversationId } });
    }

    sseHub.emit(task.id, 'final', {
      status: 'completed',
      content: safeFinalAnswer,
      redacted: wasRedacted,
      securitySummary: task.securitySummary,
      metadata: messageMeta,
    });
  } catch (err) {
    if (runState.cancelled) {
      await task.update({ status: 'cancelled', completedAt: new Date() });
      sseHub.emit(task.id, 'final', { status: 'cancelled', content: 'Task cancelled.' });
    } else {
      logger.error('Agent task execution failed', { taskId, error: err.message });
      await emitStep(task, ++stepIndex, {
        stepType: 'error', title: 'Execution error', status: 'failed', outputPayload: { error: err.message },
      });
      await task.update({ status: 'failed', errorMessage: err.message, completedAt: new Date() });
      if (task.conversationId) {
        await Message.create({
          organizationId: task.organizationId, conversationId: task.conversationId, taskId: task.id,
          role: 'assistant', content: `### Execution Error\n\n${err.message}`, securityStatus: 'warning',
        }).catch(() => {});
      }
      sseHub.emit(task.id, 'final', { status: 'failed', error: err.message });
    }
  } finally {
    clearTimeout(globalTimer);
    activeRuns.delete(taskId);
  }
}

module.exports = { runTask, cancelTask, pauseTask };
