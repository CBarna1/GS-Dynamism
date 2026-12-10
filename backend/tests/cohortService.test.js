const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const svc = require('../lib/cohortService');

const NOW = new Date('2026-12-10T10:00:00Z');
const d = (s) => new Date(s);
let m;

async function rejects(promise, status, message) {
  await assert.rejects(promise, (err) => {
    assert.ok(err instanceof svc.CohortError, `expected CohortError, got ${err}`);
    assert.equal(err.status, status);
    if (message) assert.equal(err.message, message);
    return true;
  });
}

beforeEach(async () => {
  m = await freshDb();
  await m.Cohort.create({ number: 6 });
});

test('opening rules', async () => {
  await rejects(svc.openApplications(m, { number: 6, opensAt: d('2027-01-01'), closesAt: d('2027-02-01') }, NOW), 400, 'Cohort number must be higher than 6');
  await rejects(svc.openApplications(m, { number: 7, opensAt: d('2027-02-01'), closesAt: d('2027-01-01') }, NOW), 400, 'Close date must be after open date');
  await rejects(svc.openApplications(m, { number: 7, opensAt: d('2026-11-01'), closesAt: d('2026-12-01') }, NOW), 400, 'Close date must be in the future');
  const c7 = await svc.openApplications(m, { number: 7, opensAt: d('2027-01-01'), closesAt: d('2027-02-01') }, NOW);
  assert.equal(c7.number, 7);
  await rejects(svc.openApplications(m, { number: 8, opensAt: d('2027-03-01'), closesAt: d('2027-04-01') }, NOW), 409, 'Cohort 7 already has applications open or scheduled');
});

test('closeNow only for an open cohort; updateDates only for open/scheduled', async () => {
  const c7 = await svc.openApplications(m, { number: 7, opensAt: d('2027-01-01'), closesAt: d('2027-02-01') }, NOW);
  await rejects(svc.closeNow(m, c7.id, NOW), 409);
  const inWindow = d('2027-01-15T00:00:00Z');
  const closed = await svc.closeNow(m, c7.id, inWindow);
  assert.equal(new Date(closed.applications_close_at).getTime(), inWindow.getTime());
  await rejects(svc.updateDates(m, c7.id, { opensAt: d('2027-03-01'), closesAt: d('2027-04-01') }, inWindow), 409);
  const c6 = await m.Cohort.findOne({ where: { number: 6 } });
  await rejects(svc.updateDates(m, c6.id, { opensAt: d('2027-03-01'), closesAt: d('2027-04-01') }, NOW), 409);
});

test('updateDates moves a scheduled cohort and keeps the date rules', async () => {
  const c7 = await svc.openApplications(m, { number: 7, opensAt: d('2027-01-01'), closesAt: d('2027-02-01') }, NOW);
  await rejects(svc.updateDates(m, c7.id, { opensAt: d('2027-03-01'), closesAt: d('2027-02-01') }, NOW), 400, 'Close date must be after open date');
  const moved = await svc.updateDates(m, c7.id, { opensAt: d('2027-01-10'), closesAt: d('2027-02-10') }, NOW);
  assert.equal(new Date(moved.applications_open_at).toISOString(), '2027-01-10T00:00:00.000Z');
});

test('past cohort records', async () => {
  const c5 = await svc.addPastCohort(m, { number: 5 });
  assert.equal(c5.number, 5);
  assert.equal(c5.applications_open_at ?? null, null);
  await rejects(svc.addPastCohort(m, { number: 5 }), 409);
  await rejects(svc.addPastCohort(m, { number: 9 }), 400, 'Past cohorts must be numbered below 6');
});

test('currentIntake across scheduled, open and running', async () => {
  assert.equal((await svc.currentIntake(m, NOW)).state, 'closed');
  await svc.openApplications(m, { number: 7, opensAt: d('2027-01-01'), closesAt: d('2027-02-01') }, NOW);
  const scheduled = await svc.currentIntake(m, NOW);
  assert.equal(scheduled.state, 'scheduled');
  assert.equal(scheduled.cohort.number, 7);
  assert.equal((await svc.currentIntake(m, d('2027-01-05'))).state, 'open');
  assert.equal((await svc.currentIntake(m, d('2027-03-01'))).state, 'closed');
});

test('listCohorts counts', async () => {
  const c6 = await m.Cohort.findOne({ where: { number: 6 } });
  const mk = (n, extra = {}) => m.Mentee.create({ first_name: 'M', last_name: String(n), email: `m${n}@x.com`, cohort_id: c6.id, ...extra });
  const a = await mk(1);
  await mk(2, { priority: true, application_status: 'pending' });
  await mk(3, { anonymised_at: NOW });
  await m.Mentee.create({ first_name: 'U', last_name: 'N', email: 'u@x.com' });
  await m.Mentee.create({ first_name: 'U', last_name: 'A', email: 'ua@x.com', anonymised_at: NOW });
  const mentor = await m.Mentor.create({ user_id: (await m.User.create({ first_name: 'T', last_name: 'R', email: 't@x.com', password_hash: 'x', role: 'mentor' })).id });
  await m.Match.create({ mentor_id: mentor.id, mentee_id: a.id, match_date: NOW });
  await m.Match.create({ mentor_id: mentor.id, mentee_id: a.id, match_date: NOW });

  const { cohorts, unassigned_count } = await svc.listCohorts(m, NOW);
  assert.equal(cohorts[0].number, 6);
  assert.equal(cohorts[0].status, 'running');
  assert.equal(cohorts[0].mentee_count, 3);
  assert.equal(cohorts[0].matched_count, 1);
  assert.equal(cohorts[0].priority_count, 1);
  assert.equal(unassigned_count, 1);
});
