const express = require('express');
const authRoutes = require('./authRoutes');
const orgRoutes = require('./orgRoutes');
const agentRoutes = require('./agentRoutes');
const modelRoutes = require('./modelRoutes');
const projectRoutes = require('./projectRoutes');
const toolRoutes = require('./toolRoutes');
const executionRoutes = require('./executionRoutes');
const memoryRagRoutes = require('./memoryRagRoutes');
const securityRoutes = require('./securityRoutes');
const gatewayRoutes = require('./gatewayRoutes');

const router = express.Router();

router.get('/health', (req, res) => {
  res.json({ success: true, service: 'agentshield-api', status: 'ok', timestamp: new Date().toISOString() });
});

router.use('/auth', authRoutes);
router.use('/organizations', orgRoutes);
router.use('/agents', agentRoutes);
router.use('/models', modelRoutes);
router.use('/projects', projectRoutes);
router.use('/tools', toolRoutes);
router.use('/execution', executionRoutes);
router.use('/knowledge', memoryRagRoutes);
router.use('/security', securityRoutes);
router.use('/gateway', gatewayRoutes);

module.exports = router;
