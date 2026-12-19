const { test } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { migrateRound2 } = require('../scripts/migrateRound2');
const { prepareDatabase } = require('../lib/prepareDatabase');

const INTERVIEW_TABLES = ['panelists', 'interviews', 'interview_panelists', 'interview_reminders'];
const MENTEE_COLUMNS = ['stage', 'round2_token_hash', 'outcome_notified_at'];

/** A database shaped like production before Round 2: no stage/token columns, no documents table. */
async function preRound2Db() {
  const models = await freshDb();
  const qi = models.sequelize.getQueryInterface();
  await qi.dropTable('round2_documents');
  for (const t of INTERVIEW_TABLES) await qi.dropTable(t);
  for (const col of MENTEE_COLUMNS) await qi.removeColumn('mentees', col);
  await qi.removeColumn('cohorts', 'round2_deadline');
  return models;
}

const insertMentee = (models, row) => models.sequelize.getQueryInterface().bulkInsert('mentees', [{
  last_name: 'X', email_verified: false, priority: false, created_at: new Date(), updated_at: new Date(), ...row,
}]);

test('adds Round 2 columns and table; safe to run twice', async () => {
  const models = await preRound2Db();
  await migrateRound2({ sequelize: models.sequelize, models, log: () => {} });
  await migrateRound2({ sequelize: models.sequelize, models, log: () => {} });
  const qi = models.sequelize.getQueryInterface();
  const mentees = await qi.describeTable('mentees');
  for (const c of MENTEE_COLUMNS) assert.ok(mentees[c], `missing mentees.${c}`);
  assert.ok((await qi.describeTable('cohorts')).round2_deadline);
  assert.ok(await qi.describeTable('round2_documents'));
});

test('backfill: only undecided applicants in cohorts that have not ended become Applied', async () => {
  const models = await preRound2Db();
  const { Cohort, Mentee } = models;
  const c7 = await Cohort.create({ number: 7 });
  const c5 = await Cohort.create({ number: 5, ended_at: new Date() });
  await insertMentee(models, { first_name: 'Pending7', email: 'p7@x.com', application_status: 'pending', cohort_id: c7.id });
  await insertMentee(models, { first_name: 'Approved7', email: 'a7@x.com', application_status: 'approved', cohort_id: c7.id });
  await insertMentee(models, { first_name: 'Pending5', email: 'p5@x.com', application_status: 'pending', cohort_id: c5.id });
  await insertMentee(models, { first_name: 'NoCohort', email: 'n@x.com', application_status: 'pending' });
  await insertMentee(models, { first_name: 'Gone7', email: 'g@x.com', application_status: 'pending', cohort_id: c7.id, anonymised_at: new Date() });

  await migrateRound2({ sequelize: models.sequelize, models, log: () => {} });
  const stage = async (name) => (await Mentee.findOne({ where: { first_name: name } })).stage ?? null;
  assert.equal(await stage('Pending7'), 'applied');
  assert.equal(await stage('Approved7'), null);
  assert.equal(await stage('Pending5'), null);
  assert.equal(await stage('NoCohort'), null);
  assert.equal(await stage('Gone7'), null);
});

test('startup on a pre-Round-2 database succeeds', async () => {
  const models = await preRound2Db();
  await prepareDatabase(models, () => {});
  assert.ok((await models.sequelize.getQueryInterface().describeTable('mentees')).stage);
});

test('creates the interview tables; a third run changes nothing', async () => {
  const models = await preRound2Db();
  await migrateRound2({ sequelize: models.sequelize, models, log: () => {} });
  await migrateRound2({ sequelize: models.sequelize, models, log: () => {} });
  const qi = models.sequelize.getQueryInterface();
  for (const t of INTERVIEW_TABLES) assert.ok(await qi.describeTable(t), `missing ${t}`);
  const logged = [];
  await migrateRound2({ sequelize: models.sequelize, models, log: (m) => logged.push(m) });
  assert.deepEqual(logged, []);
});
