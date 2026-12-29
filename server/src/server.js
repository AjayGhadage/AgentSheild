const app = require('./app');
const env = require('./config/env');
const logger = require('./config/logger');
const { ensureDatabaseAndSync } = require('./database/sync');

async function start() {
  try {
    await ensureDatabaseAndSync({ alter: false });
    app.listen(env.port, () => {
      logger.info(`AgentShield AI API listening on http://localhost:${env.port}/api/v1`);
    });
  } catch (err) {
    logger.error('Failed to start AgentShield AI server', { error: err.message });
    process.exit(1);
  }
}

start();
