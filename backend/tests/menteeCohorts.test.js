const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { assignCohort, listMenteesForAdmin, editableFields } = require('../lib/menteeCohorts');
const { CohortError } = require('../lib/cohortService');

let m;
let c6;
let ended;

beforeEach(async () => {
  m = await freshDb();
  c6 = await m.Cohort.create({ number: 6 });
  ended = await m.Cohort.create({ number: 5, ended_at: new Date() });
});

const mk = (n, extra = {}) => m.Mentee.create({ first_name: 'M', last_name: String(n), email: `m${n}@x.com`, ...extra });

test('bulk assign', async () => {
  const a = await mk(1);
  const b = await mk(2);
  const gone = await mk(3, { anonymised_at: new Date() });
  assert.deepEqual(await assignCohort(m, { menteeIds: [a.id, b.id, gone.id], cohortId: c6.id }), { updated: 2 });
  await a.reload();
  await gone.reload();
  assert.equal(a.cohort_id, c6.id);
  assert.equal(gone.cohort_id, null);
});

test('assign refuses ended cohorts, missing cohorts and empty lists', async () => {
  const a = await mk(1);
  await assert.rejects(assignCohort(m, { menteeIds: [a.id], cohortId: ended.id }),
    (e) => e instanceof CohortError && e.status === 409 && e.message === 'Cannot assign to an ended cohort');
  await assert.rejects(assignCohort(m, { menteeIds: [a.id], cohortId: 9999 }), (e) => e.status === 404);
  await assert.rejects(assignCohort(m, { menteeIds: [], cohortId: c6.id }), (e) => e.status === 400);
});

test('admin list: pending priority first, then newest; cohort numbers resolved', async () => {
  const old = await mk(1, { application_status: 'rejected', cohort_id: c6.id });
  const newest = await mk(2, { application_status: 'pending' });
  await new Promise((r) => setTimeout(r, 5));
  const priorityPending = await mk(3, { application_status: 'pending', priority: true, previous_application_id: old.id });
  const priorityRejected = await mk(4, { application_status: 'rejected', priority: true });
  // make the priority applicant the oldest record
  await m.Mentee.update({ created_at: new Date('2020-01-01') }, { where: { id: priorityPending.id } });

  const list = await listMenteesForAdmin(m);
  assert.equal(list[0].id, priorityPending.id);
  assert.equal(list[0].previous_cohort_number, 6);
  assert.equal(list.find((x) => x.id === newest.id).previous_cohort_number, null);
  assert.equal(list.find((x) => x.id === old.id).cohort_number, 6);
  assert.ok(list.findIndex((x) => x.id === priorityRejected.id) > 0, 'rejected priority does not jump the queue');
  assert.equal('email_hash' in list[0], false);
});

test('editableFields strips protected columns', () => {
  const body = { first_name: 'X', cohort_id: 3, email_hash: 'h', anonymised_at: 'now', priority: true, previous_application_id: 1, application_status: 'approved' };
  assert.deepEqual(editableFields(body), { first_name: 'X', application_status: 'approved' });
});
