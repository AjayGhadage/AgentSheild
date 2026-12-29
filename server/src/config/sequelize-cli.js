const env = require('./env');

const dbConfig = {
  username: env.db.user,
  password: env.db.password,
  database: env.db.name,
  host: env.db.host,
  port: env.db.port,
  dialect: 'mysql',
  dialectOptions: {
    allowPublicKeyRetrieval: true,
  },
  logging: false,
  define: {
    underscored: true,
    timestamps: true,
  },
};

module.exports = {
  development: dbConfig,
  test: dbConfig,
  production: dbConfig,
};
