const express = require('express');
const { z } = require('zod');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { authenticateAgent } = require('../middleware/auth');
const { runSecurityInspection } = require('../modules/security/orchestrator');
const { DECISIONS } = require('../config/security');
const { MemoryRecord, Document, DocumentChunk } = require('../database');
const { sha256 } = require('../utils/hashing');

// Protected Gateway for External AI Agents (LangChain, LangGraph, CrewAI, Node/Python SDKs).
// Enforces the exact same security pipeline as built-in agents.
const router = express.Router();
router.use(authenticateAgent);

router.post(
  '/inspect',
  validate(
    z.object({
      operationType: z.enum(['prompt', 'tool_execute', 'file_read', 'file_write', 'file_delete', 'command_exec', 'memory_write', 'memory_read', 'rag_ingest', 'rag_retrieve', 'agent_output']),
      toolName: z.string().optional(),
      resource: z.string().optional(),
      prompt: z.string().optional(),
      content: z.string().optional(),
      output: z.string().optional(),
      command: z.string().optional(),
      params: z.object({}).passthrough().optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const result = await runSecurityInspection(
      {
        organizationId: req.organizationId,
        agentId: req.agent.id,
        actorType: 'external_agent',
        ...req.body,
      },
      { persist: true, mode: 'external_gateway' }
    );
    res.json({ success: true, data: result });
  })
);

router.post(
  '/memory/write',
  validate(z.object({ key: z.string().min(1).max(180), content: z.string().min(1).max(20000), memoryType: z.string().optional() })),
  asyncHandler(async (req, res) => {
    const inspection = await runSecurityInspection(
      {
        organizationId: req.organizationId,
        agentId: req.agent.id,
        actorType: 'external_agent',
        operationType: 'memory_write',
        toolName: 'memory_write',
        resource: req.body.key,
        content: req.body.content,
        provenance: { source: 'external_sdk', agentName: req.agent.name },
      },
      { persist: true, mode: 'external_gateway' }
    );

    if (inspection.decision !== DECISIONS.ALLOW) {
      return res.status(403).json({ success: false, decision: inspection.decision, security: inspection });
    }

    const record = await MemoryRecord.create({
      organizationId: req.organizationId,
      agentId: req.agent.id,
      memoryKey: req.body.key,
      content: req.body.content,
      memoryType: req.body.memoryType || 'fact',
      provenance: { source: 'external_sdk', agentName: req.agent.name },
      integrityHash: sha256(req.body.content),
      status: 'active',
      riskScore: inspection.riskScore,
    });
    res.status(201).json({ success: true, data: { record, security: inspection } });
  })
);

router.post(
  '/rag/retrieve',
  validate(z.object({ query: z.string().min(1).max(1000) })),
  asyncHandler(async (req, res) => {
    const docs = await Document.findAll({
      where: { organizationId: req.organizationId, status: 'approved' },
      include: [{ model: DocumentChunk, as: 'chunks', where: { isQuarantined: false }, required: false }],
    });
    const q = req.body.query.toLowerCase();
    const hits = [];
    for (const d of docs) {
      for (const ch of d.chunks || []) {
        if (ch.content.toLowerCase().includes(q)) hits.push({ title: d.title, content: ch.content });
      }
    }
    const inspection = await runSecurityInspection(
      {
        organizationId: req.organizationId,
        agentId: req.agent.id,
        actorType: 'external_agent',
        operationType: 'rag_retrieve',
        resource: req.body.query,
        content: hits.map((h) => h.content).join('\n'),
      },
      { persist: true, mode: 'external_gateway' }
    );
    if (inspection.decision !== DECISIONS.ALLOW) {
      return res.status(403).json({ success: false, decision: inspection.decision, security: inspection });
    }
    res.json({ success: true, data: { results: hits.slice(0, 10), security: inspection } });
  })
);

module.exports = router;
