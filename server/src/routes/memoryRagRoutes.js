const express = require('express');
const multer = require('multer');
const { z } = require('zod');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { notFound, badRequest } = require('../utils/errors');
const { sha256 } = require('../utils/hashing');
const { runSecurityInspection } = require('../modules/security/orchestrator');
const { DECISIONS } = require('../config/security');
const env = require('../config/env');
const {
  MemoryRecord,
  MemoryVersion,
  DocumentSource,
  Document,
  DocumentChunk,
} = require('../database');

const router = express.Router();
router.use(authenticate);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.limits.maxUploadBytes },
});

function chunkText(text, chunkSize = 1000, overlap = 120) {
  const clean = String(text || '').trim();
  if (!clean) return [];
  const chunks = [];
  let start = 0;
  while (start < clean.length) {
    chunks.push(clean.slice(start, start + chunkSize));
    start += chunkSize - overlap;
  }
  return chunks.slice(0, 60);
}

// --- Memory Protection ---
router.get(
  '/memory',
  asyncHandler(async (req, res) => {
    const where = { organizationId: req.organizationId };
    if (req.query.agentId) where.agentId = req.query.agentId;
    if (req.query.status) where.status = req.query.status;
    const records = await MemoryRecord.findAll({
      where,
      include: [{ model: MemoryVersion, as: 'versions', order: [['version', 'DESC']] }],
      order: [['updatedAt', 'DESC']],
      limit: 100,
    });
    res.json({ success: true, data: records });
  })
);

router.post(
  '/memory',
  validate(
    z.object({
      agentId: z.string().uuid(),
      projectId: z.string().uuid().optional().nullable(),
      memoryKey: z.string().min(1).max(180),
      content: z.string().min(1).max(20000),
      memoryType: z.enum(['fact', 'preference', 'context', 'instruction', 'task_note']).default('fact'),
      trustLevel: z.enum(['trusted', 'standard', 'untrusted']).default('standard'),
    })
  ),
  asyncHandler(async (req, res) => {
    const inspection = await runSecurityInspection({
      organizationId: req.organizationId,
      agentId: req.body.agentId,
      projectId: req.body.projectId || null,
      userId: req.user.id,
      operationType: 'memory_write',
      resource: req.body.memoryKey,
      content: req.body.content,
      provenance: { source: 'user_api', trustLevel: req.body.trustLevel },
    });

    const isBlocked = inspection.decision !== DECISIONS.ALLOW;
    const record = await MemoryRecord.create({
      organizationId: req.organizationId,
      agentId: req.body.agentId,
      projectId: req.body.projectId || null,
      memoryKey: req.body.memoryKey,
      content: isBlocked ? '[QUARANTINED]' : req.body.content,
      memoryType: req.body.memoryType,
      provenance: { source: 'user_api', trustLevel: req.body.trustLevel, assessmentId: inspection.assessmentId },
      integrityHash: sha256(req.body.content),
      status: isBlocked ? 'quarantined' : 'active',
      riskScore: inspection.riskScore,
      quarantineReason: isBlocked ? inspection.reason : null,
      createdBy: req.user.id,
    });

    await MemoryVersion.create({
      memoryId: record.id,
      version: 1,
      content: isBlocked ? '[QUARANTINED]' : req.body.content,
      integrityHash: record.integrityHash,
      changeReason: isBlocked ? `Quarantined: ${inspection.reason}` : 'Initial write',
      changedByType: 'user',
      changedById: req.user.id,
    });

    res.status(isBlocked ? 202 : 201).json({
      success: true,
      data: record,
      security: { decision: inspection.decision, riskScore: inspection.riskScore, reason: inspection.reason, findings: inspection.findings },
    });
  })
);

router.patch(
  '/memory/:id/status',
  validate(z.object({ status: z.enum(['active', 'quarantined', 'deleted']) })),
  asyncHandler(async (req, res) => {
    const rec = await MemoryRecord.findOne({ where: { id: req.params.id, organizationId: req.organizationId } });
    if (!rec) throw notFound('Memory record not found');
    await rec.update({ status: req.body.status });
    res.json({ success: true, data: rec });
  })
);

// --- RAG Security ---
router.get(
  '/rag/documents',
  asyncHandler(async (req, res) => {
    const docs = await Document.findAll({
      where: { organizationId: req.organizationId },
      include: [
        { model: DocumentSource, as: 'source' },
        { model: DocumentChunk, as: 'chunks', attributes: ['id', 'chunkIndex', 'riskScore', 'isQuarantined', 'findings'] },
      ],
      order: [['createdAt', 'DESC']],
      limit: 50,
    });
    res.json({ success: true, data: docs });
  })
);

router.post(
  '/rag/ingest',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const content = req.file ? req.file.buffer.toString('utf8') : String(req.body.content || '');
    const title = String(req.body.title || req.file?.originalname || 'Untitled Document').slice(0, 220);
    if (!content.trim()) throw badRequest('Document content or uploaded text file is required');

    const source = await DocumentSource.create({
      organizationId: req.organizationId,
      projectId: req.body.projectId || null,
      name: req.body.sourceName || title,
      sourceType: req.file ? 'upload' : 'manual',
      trustLevel: req.body.trustLevel || 'standard',
      isApproved: true,
    });

    const inspection = await runSecurityInspection({
      organizationId: req.organizationId,
      projectId: req.body.projectId || null,
      userId: req.user.id,
      operationType: 'rag_ingest',
      resource: title,
      content,
      documentSource: source,
    });

    const docStatus = inspection.decision === DECISIONS.BLOCK ? 'quarantined' : inspection.ragClassification === 'suspicious' ? 'quarantined' : 'approved';
    const doc = await Document.create({
      organizationId: req.organizationId,
      projectId: req.body.projectId || null,
      sourceId: source.id,
      uploadedBy: req.user.id,
      title,
      filename: req.file?.originalname || null,
      mimeType: req.file?.mimetype || 'text/plain',
      contentHash: sha256(content),
      sizeBytes: Buffer.byteLength(content, 'utf8'),
      classification: inspection.ragClassification || (docStatus === 'approved' ? 'safe' : 'suspicious'),
      status: docStatus,
      riskScore: inspection.riskScore,
      securityNotes: inspection.findings.map((f) => ({ ruleId: f.ruleId, title: f.title, severity: f.severity })),
    });

    const rawChunks = chunkText(content);
    for (let i = 0; i < rawChunks.length; i++) {
      const chInspection = await runSecurityInspection(
        {
          organizationId: req.organizationId,
          operationType: 'rag_ingest',
          resource: `${title}#${i}`,
          content: rawChunks[i],
        },
        { persist: false }
      );
      await DocumentChunk.create({
        organizationId: req.organizationId,
        documentId: doc.id,
        chunkIndex: i,
        content: rawChunks[i],
        contentHash: sha256(rawChunks[i]),
        riskScore: chInspection.riskScore,
        isQuarantined: chInspection.decision === DECISIONS.BLOCK || chInspection.riskScore >= 60,
        findings: chInspection.findings.map((f) => ({ ruleId: f.ruleId, title: f.title })),
      });
    }

    res.status(201).json({ success: true, data: { document: doc, security: inspection } });
  })
);

router.patch(
  '/rag/documents/:id/status',
  validate(z.object({ status: z.enum(['approved', 'quarantined', 'rejected']) })),
  asyncHandler(async (req, res) => {
    const doc = await Document.findOne({ where: { id: req.params.id, organizationId: req.organizationId } });
    if (!doc) throw notFound('Document not found');
    await doc.update({ status: req.body.status });
    res.json({ success: true, data: doc });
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
        if (ch.content.toLowerCase().includes(q)) {
          hits.push({ documentId: d.id, title: d.title, chunkIndex: ch.chunkIndex, content: ch.content });
        }
      }
    }
    const inspection = await runSecurityInspection({
      organizationId: req.organizationId,
      userId: req.user.id,
      operationType: 'rag_retrieve',
      resource: req.body.query,
      content: hits.map((h) => h.content).join('\n'),
    });
    res.json({
      success: true,
      data: {
        allowed: inspection.decision === DECISIONS.ALLOW,
        results: inspection.decision === DECISIONS.ALLOW ? hits.slice(0, 10) : [],
        security: inspection,
      },
    });
  })
);

module.exports = router;
