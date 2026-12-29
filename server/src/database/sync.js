const mysql = require('mysql2/promise');
const env = require('../config/env');
const logger = require('../config/logger');
const { sequelize } = require('./index');
const { runSeed } = require('./seed');

async function ensureDatabaseAndSync({ alter = false } = {}) {
  if (env.db.dialect === 'mysql') {
    if (!/^[a-zA-Z0-9_]+$/.test(env.db.name)) {
      throw new Error(`Unsafe database name: ${env.db.name}`);
    }
    const conn = await mysql.createConnection({
      host: env.db.host,
      port: env.db.port,
      user: env.db.user,
      password: env.db.password,
      allowPublicKeyRetrieval: true,
    });
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${env.db.name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
    await conn.end();
  }

  await sequelize.authenticate();
  if (env.db.dialect === 'sqlite') {
    await sequelize.query('PRAGMA foreign_keys = OFF;');
  }
  await sequelize.sync({ alter });
  if (env.db.dialect === 'sqlite') {
    await sequelize.query('PRAGMA foreign_keys = ON;');
  }
  await runSeed();
  const target = env.db.dialect === 'sqlite' ? env.db.storage : env.db.name;
  logger.info(`Database (${env.db.dialect}: "${target}") connected, synced, and seeded.`);
}

if (require.main === module) {
  ensureDatabaseAndSync({ alter: false })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Database sync failed:', err.message);
      process.exit(1);
    });
}

module.exports = { ensureDatabaseAndSync };
