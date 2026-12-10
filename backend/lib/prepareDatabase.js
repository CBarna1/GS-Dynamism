/**
 * Startup database step. The cohorts migration runs BEFORE sync() because sync()
 * creates model indexes (e.g. on mentees.email_hash) and crashes if the column
 * is missing; it runs again after sync() so a brand-new database gets Cohort 6.
 * Both runs are idempotent and quick when there is nothing to do.
 */
const { migrateCohorts } = require('../scripts/migrateCohorts');

async function prepareDatabase(models, log = console.log) {
  const { sequelize } = models;
  const tables = (await sequelize.getQueryInterface().showAllTables())
    .map((t) => (typeof t === 'string' ? t : t.tableName).toLowerCase());
  if (tables.includes('mentees')) await migrateCohorts({ sequelize, models, log });
  await sequelize.sync({ alter: false });
  await migrateCohorts({ sequelize, models, log });
}

module.exports = { prepareDatabase };
