const express = require('express');
const { z } = require('zod');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { notFound } = require('../utils/errors');
const { encrypt, decrypt, maskSecret } = require('../services/encryption');
const { createAdapter, discoverModels } = require('../modules/models/modelGateway');
const { ModelProvider, AvailableModel, UserModelConnection, ModelUsageLog } = require('../database');
const env = require('../config/env');

const router = express.Router();
router.use(authenticate);

// List all supported providers + user's masked connections (NEVER exposes full API keys!)
router.get(
  '/providers',
  asyncHandler(async (req, res) => {
    const providers = await ModelProvider.findAll({
      include: [{ model: AvailableModel, as: 'models', required: false }],
      order: [['providerType', 'DESC'], ['name', 'ASC']],
    });
    const connections = await UserModelConnection.findAll({
      where: { organizationId: req.organizationId },
      attributes: ['id', 'providerKey', 'label', 'apiKeyMasked', 'baseUrl', 'usageMode', 'status', 'lastTestedAt', 'lastError', 'isActive', 'updatedAt'],
      order: [['updatedAt', 'DESC']],
    });

    res.json({
      success: true,
      data: providers.map((p) => {
        const json = p.toJSON();
        json.connections = connections.filter((c) => c.providerKey === p.key);
        return json;
      }),
    });
  })
);

// Live model discovery for a provider (uses stored encrypted key or local Ollama endpoint)
router.get(
  '/discover/:providerKey',
  asyncHandler(async (req, res) => {
    const { providerKey } = req.params;
    const conn = await UserModelConnection.findOne({
      where: { organizationId: req.organizationId, providerKey, isActive: true },
      order: [['updatedAt', 'DESC']],
    });

    const apiKey = conn?.apiKeyEncrypted ? decrypt(conn.apiKeyEncrypted) : null;
    const baseUrl = conn?.baseUrl || (providerKey === 'ollama' ? env.ollamaBaseUrl : undefined);

    const models = await discoverModels({
      organizationId: req.organizationId,
      providerKey,
      apiKey,
      baseUrl,
    });

    res.json({ success: true, data: { providerKey, models } });
  })
);

// Save / update encrypted provider connection
router.post(
  '/connections',
  validate(
    z.object({
      providerKey: z.enum(['openai', 'anthropic', 'gemini', 'groq', 'openrouter', 'ollama']),
      label: z.string().min(1).max(120),
      apiKey: z.string().max(400).optional().nullable(),
      baseUrl: z.string().max(500).optional().nullable(),
      usageMode: z.enum(['byok', 'free_tier', 'local']).default('byok'),
    })
  ),
  asyncHandler(async (req, res) => {
    const { providerKey, label, apiKey, baseUrl, usageMode } = req.body;
    if (providerKey !== 'ollama' && !apiKey?.trim()) {
      return res.status(400).json({
        success: false,
        error: { code: 'API_KEY_REQUIRED', message: `Please provide an API key for ${providerKey}.` },
      });
    }
    const encryptedKey = apiKey ? encrypt(apiKey.trim()) : null;
    const maskedKey = apiKey ? maskSecret(apiKey.trim()) : null;

    // Test connection immediately without leaking secrets
    const adapter = createAdapter(providerKey, {
      apiKey: apiKey?.trim() || null,
      baseUrl: baseUrl || (providerKey === 'ollama' ? env.ollamaBaseUrl : undefined),
    });
    const testResult = await adapter.validateConnection();

    // Only persist failed connections when useful; avoid stacking duplicates on retry.
    const existing = await UserModelConnection.findOne({
      where: { organizationId: req.organizationId, providerKey, label: label.trim() },
    });
    const connectionData = {
      organizationId: req.organizationId,
      userId: req.user.id,
      providerKey,
      label: label.trim(),
      apiKeyEncrypted: encryptedKey,
      apiKeyMasked: maskedKey,
      baseUrl: baseUrl || null,
      usageMode: providerKey === 'ollama' ? 'local' : usageMode,
      status: testResult.ok ? 'connected' : 'error',
      lastTestedAt: new Date(),
      lastError: testResult.ok ? null : testResult.message.slice(0, 480),
      isActive: true,
    };
    const connection = existing ? await existing.update(connectionData) : await UserModelConnection.create(connectionData);

    if (testResult.ok) {
      await discoverModels({
        organizationId: req.organizationId,
        providerKey,
        apiKey: apiKey?.trim() || null,
        baseUrl: baseUrl || (providerKey === 'ollama' ? env.ollamaBaseUrl : undefined),
      }).catch(() => {});
    }

    res.status(201).json({
      success: true,
      data: {
        id: connection.id,
        providerKey: connection.providerKey,
        label: connection.label,
        apiKeyMasked: connection.apiKeyMasked,
        baseUrl: connection.baseUrl,
        usageMode: connection.usageMode,
        status: connection.status,
        lastError: connection.lastError,
        testResult,
      },
    });
  })
);

router.post(
  '/connections/:id/test',
  asyncHandler(async (req, res) => {
    const conn = await UserModelConnection.findOne({ where: { id: req.params.id, organizationId: req.organizationId } });
    if (!conn) throw notFound('Connection not found');
    const apiKey = conn.apiKeyEncrypted ? decrypt(conn.apiKeyEncrypted) : null;
    const adapter = createAdapter(conn.providerKey, {
      apiKey,
      baseUrl: conn.baseUrl || (conn.providerKey === 'ollama' ? env.ollamaBaseUrl : undefined),
    });
    const testResult = await adapter.validateConnection();
    await conn.update({
      status: testResult.ok ? 'connected' : 'error',
      lastTestedAt: new Date(),
      lastError: testResult.ok ? null : testResult.message.slice(0, 480),
    });
    res.json({ success: true, data: testResult });
  })
);

router.delete(
  '/connections/:id',
  asyncHandler(async (req, res) => {
    const conn = await UserModelConnection.findOne({ where: { id: req.params.id, organizationId: req.organizationId } });
    if (!conn) throw notFound('Connection not found');
    await conn.destroy();
    res.json({ success: true, data: { deleted: true } });
  })
);

router.get(
  '/usage',
  asyncHandler(async (req, res) => {
    const logs = await ModelUsageLog.findAll({
      where: { organizationId: req.organizationId },
      order: [['createdAt', 'DESC']],
      limit: 100,
    });
    const summary = logs.reduce(
      (acc, l) => {
        acc.totalRequests += 1;
        acc.totalTokens += l.totalTokens || 0;
        acc.estimatedCostUsd += l.estimatedCostUsd || 0;
        if (l.status === 'error') acc.errors += 1;
        return acc;
      },
      { totalRequests: 0, totalTokens: 0, estimatedCostUsd: 0, errors: 0 }
    );
    summary.estimatedCostUsd = Number(summary.estimatedCostUsd.toFixed(6));
    res.json({ success: true, data: { summary, logs } });
  })
);

module.exports = router;
