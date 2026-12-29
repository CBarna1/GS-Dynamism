const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');

let app;
let m;
let c7;
const admin = () => tokenFor({ id: 1, role: 'admin' });

before(async () => {
  m = await freshDb();
  c7 = await m.Cohort.create({ number: 7 });
  app = await startApp((a) => {
    a.use('/api/cohorts', require('../routes/cohorts'));
    a.use('/api/mentees', require('../routes/mentees'));
    a.use('/api/mentee-portal', require('../routes/menteePortal'));
  });
});
after(() => app.close());

test('admins set and clear a cohort\'s programme start date; the cohort list shows it', async () => {
  const set = await app.request('PUT', `/api/cohorts/${c7.id}/programme-start`, { token: admin(), body: { starts_on: '2027-02-01' } });
  assert.equal(set.status, 200);
  const list = await app.request('GET', '/api/cohorts', { token: admin() });
  assert.equal(list.json.data.cohorts.find((c) => c.id === c7.id).programme_starts_on, '2027-02-01');
  const bad = await app.request('PUT', `/api/cohorts/${c7.id}/programme-start`, { token: admin(), body: { starts_on: 'soon' } });
  assert.equal(bad.status, 400);
  const cleared = await app.request('PUT', `/api/cohorts/${c7.id}/programme-start`, { token: admin(), body: { starts_on: null } });
  assert.equal(cleared.status, 200);
  await c7.reload();
  assert.equal(c7.programme_starts_on, null);
});

test('admins change a mentee\'s type, only to a known type', async () => {
  const x = await m.Mentee.create({ first_name: 'X', last_name: 'Y', email: 'x@x.com', applicant_status: 'other', applicant_status_other: 'Intern' });
  const ok = await app.request('PUT', `/api/mentees/${x.id}`, { token: admin(), body: { applicant_status: 'emerging_professional' } });
  assert.equal(ok.status, 200);
  await x.reload();
  assert.equal(x.applicant_status, 'emerging_professional');
  const bad = await app.request('PUT', `/api/mentees/${x.id}`, { token: admin(), body: { applicant_status: 'alumni' } });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.message, 'Choose a valid mentee type');
});

test('the mentee dashboard shows their programme: type, start date, week and schedule', async () => {
  await c7.update({ programme_starts_on: '2020-01-06' });
  const s = await m.Mentee.create({ first_name: 'S', last_name: 'T', email: 's@x.com', application_status: 'active', applicant_status: 'student', cohort_id: c7.id });
  const res = await app.request('GET', '/api/mentee-portal/dashboard', { token: tokenFor({ id: s.id, role: 'mentee' }) });
  assert.equal(res.status, 200);
  const p = res.json.data.programme;
  assert.equal(p.type, 'student');
  assert.equal(p.cohort_number, 7);
  assert.equal(p.starts_on, '2020-01-06');
  assert.equal(p.week, 13);
  assert.equal(p.has_mentor, false);
  assert.equal(p.schedule.length, 3);
  assert.deepEqual(res.json.data.challenges, { total: 0, passed: 0, waiting: 0, needs_work: 0, not_submitted: 0, ready: false, pending: [] });
});
