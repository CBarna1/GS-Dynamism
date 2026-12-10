// Point the models at an in-memory SQLite database. Must run before anything
// requires ../../models (node --test runs each test file in its own process).
process.env.DB_DIALECT = 'sqlite';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';

const models = require('../../models');

/** Empty database with every table created; returns the models (and sequelize). */
async function freshDb() {
  await models.sequelize.sync({ force: true });
  return models;
}

module.exports = { freshDb };
