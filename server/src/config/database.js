const fs = require('fs');
const path = require('path');
const { Sequelize } = require('sequelize');
const env = require('./env');
const logger = require('./logger');

let sequelize;

if (env.db.dialect === 'sqlite') {
  fs.mkdirSync(path.dirname(env.db.storage), { recursive: true });
  sequelize = new Sequelize({
    dialect: 'sqlite',
    storage: env.db.storage,
    logging: env.db.logging ? (msg) => logger.debug(msg) : false,
    define: {
      underscored: true,
      timestamps: true,
    },
  });
} else {
  sequelize = new Sequelize(env.db.name, env.db.user, env.db.password, {
    host: env.db.host,
    port: env.db.port,
    dialect: 'mysql',
    dialectOptions: {
      allowPublicKeyRetrieval: true,
    },
    logging: env.db.logging ? (msg) => logger.debug(msg) : false,
    pool: {
      max: 15,
      min: 0,
      acquire: 30000,
      idle: 10000,
    },
    define: {
      underscored: true,
      timestamps: true,
      charset: 'utf8mb4',
      collate: 'utf8mb4_unicode_ci',
    },
  });
}

module.exports = sequelize;
