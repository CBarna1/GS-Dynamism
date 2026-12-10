const { test } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { migrateCohorts } = require('../scripts/migrateCohorts');
const { emailHash, normaliseEmail } = require('../lib/identity');

const NEW_COLUMNS = ['cohort_id', 'anonymised_at', 'email_hash', 'priority', 'previous_application_id'];

/** A database shaped like production before this change: no cohorts table, no new mentee columns. */
async function oldSchemaDb() {
  const models = await freshDb();
  const qi = models.sequelize.getQueryInterface();
  await qi.dropTable('cohorts');
  for (const col of NEW_COLUMNS) await qi.removeColumn('mentees', col);
  await qi.bulkInsert('mentees', [
    { first_name: 'Jane', last_name: 'Doe', email: 'Jane@Mail.com', application_status: 'active', email_verified: true, created_at: new Date(), updated_at: new Date() },
    { first_name: 'Sam', last_name: 'Lee', email: 'sam@mail.com', application_status: 'pending', email_verified: false, created_at: new Date(), updated_at: new Date() },
  ]);
  return models;
}

test('identity: normalised email and keyed hash', () => {
  assert.equal(normaliseEmail('  Jane@Mail.COM '), 'jane@mail.com');
  assert.equal(emailHash(' A@B.com '), emailHash('a@b.com'));
  assert.match(emailHash('a@b.com'), /^[0-9a-f]{64}$/);
  const before = emailHash('a@b.com');
  process.env.IDENTITY_HASH_SECRET = 'another-secret';
  assert.notEqual(emailHash('a@b.com'), before);
  delete process.env.IDENTITY_HASH_SECRET;
});

test('migration adds columns, cohort 6, hashes and is idempotent', async () => {
  const models = await oldSchemaDb();
  const { sequelize, Cohort, Content } = models;
  await Content.create({ key: 'apply_open_date', title: 'x', content_type: 'date', value: '2099-01-01T00:00:00Z', section: 'apply', page: 'apply' });

  const logs = [];
  const log = (m) => logs.push(String(m));
  await migrateCohorts({ sequelize, models, log });
  await migrateCohorts({ sequelize, models, log });

  const cols = await sequelize.getQueryInterface().describeTable('mentees');
  for (const c of NEW_COLUMNS) assert.ok(cols[c], `missing column ${c}`);

  const cohorts = await Cohort.findAll();
  assert.equal(cohorts.length, 1);
  assert.equal(cohorts[0].number, 6);
  assert.equal(cohorts[0].applications_open_at, null);

  const [rows] = await sequelize.query('SELECT email, email_hash, cohort_id FROM mentees ORDER BY id');
  assert.equal(rows[0].email_hash, emailHash('Jane@Mail.com'));
  assert.equal(rows[1].email_hash, emailHash('sam@mail.com'));
  assert.equal(rows[0].cohort_id, null);

  assert.ok(logs.some((l) => l.includes('apply_open_date')), 'warns about a future apply_open_date');
  const closed = await Content.findAll({ where: { key: 'apply_closed_message' } });
  assert.equal(closed.length, 1, 'apply_closed_message created once');
  assert.equal(closed[0].page, 'apply');
  assert.equal(closed[0].value, 'Applications are currently closed. Follow us for the next intake.');
  assert.ok(!logs.some((l) => /error/i.test(l)));
});

test('warns when applications were open under the old date', async () => {
  const models = await oldSchemaDb();
  await models.Content.create({ key: 'apply_open_date', title: 'x', content_type: 'date', value: '2020-01-01T00:00:00Z', section: 'apply', page: 'apply' });
  const logs = [];
  await migrateCohorts({ sequelize: models.sequelize, models, log: (l) => logs.push(String(l)) });
  assert.ok(logs.some((l) => /now closed/.test(l) && /Cohort 7/.test(l)), logs.join(' | '));
});

test('startup: an old database is migrated before sync (no crash loop)', async () => {
  const { prepareDatabase } = require('../lib/prepareDatabase');
  const models = await oldSchemaDb();
  await prepareDatabase(models, () => {});
  const cols = await models.sequelize.getQueryInterface().describeTable('mentees');
  assert.ok(cols.email_hash);
  assert.equal(await models.Cohort.count(), 1);
});

test('startup: a brand-new empty database', async () => {
  const { prepareDatabase } = require('../lib/prepareDatabase');
  const models = await freshDb();
  await models.sequelize.getQueryInterface().dropAllTables();
  await prepareDatabase(models, () => {});
  assert.equal((await models.Cohort.findAll())[0].number, 6);
});
