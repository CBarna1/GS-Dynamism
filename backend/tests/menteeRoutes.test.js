const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');

let app;
let m;
let c6;
let ended;
const admin = () => tokenFor({ id: 1, role: 'admin' });

before(async () => {
  m = await freshDb();
  c6 = await m.Cohort.create({ number: 6 });
  ended = await m.Cohort.create({ number: 5, ended_at: new Date() });
  app = await startApp((a) => a.use('/api/mentees', require('../routes/mentees')));
});
after(() => app.close());

test('bulk assign route', async () => {
  const a = await m.Mentee.create({ first_name: 'A', last_name: 'A', email: 'a@x.com' });
  const res = await app.request('PUT', '/api/mentees/cohort', { token: admin(), body: { mentee_ids: [a.id], cohort_id: c6.id } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.data, { updated: 1 });
  const list = await app.request('GET', '/api/mentees', { token: admin() });
  assert.equal(list.json.data.find((x) => x.id === a.id).cohort_number, 6);
});

test('editing a mentee: cohort rules apply, protected fields ignored, closed accounts locked', async () => {
  const b = await m.Mentee.create({ first_name: 'B', last_name: 'B', email: 'b@x.com' });
  const toEnded = await app.request('PUT', `/api/mentees/${b.id}`, { token: admin(), body: { cohort_id: ended.id } });
  assert.equal(toEnded.status, 409);
  const sneaky = await app.request('PUT', `/api/mentees/${b.id}`, { token: admin(), body: { first_name: 'Bee', priority: true, anonymised_at: new Date().toISOString() } });
  assert.equal(sneaky.status, 200);
  await b.reload();
  assert.equal(b.first_name, 'Bee');
  assert.equal(b.priority, false);
  assert.equal(b.anonymised_at, null);

  const gone = await m.Mentee.create({ first_name: 'Former', last_name: 'mentee (Cohort 5)', email: 'g@anonymised.invalid', anonymised_at: new Date() });
  const locked = await app.request('PUT', `/api/mentees/${gone.id}`, { token: admin(), body: { first_name: 'Back' } });
  assert.equal(locked.status, 409);
});

test('applicants in Round 2 are managed on the Applications page only', async () => {
  const emailService = require('../services/emailService');
  const c7 = await m.Cohort.create({ number: 7 });
  const staged = await m.Mentee.create({ first_name: 'Stage', last_name: 'D', email: 'staged@x.com', application_status: 'pending', stage: 'shortlisted', cohort_id: c7.id });
  const notified = await m.Mentee.create({ first_name: 'Done', last_name: 'D', email: 'done@x.com', application_status: 'approved', stage: 'accepted', outcome_notified_at: new Date(), cohort_id: c7.id });
  const list = await app.request('GET', '/api/mentees', { token: admin() });
  const ids = list.json.data.map((x) => x.id);
  assert.ok(!ids.includes(staged.id));
  assert.ok(ids.includes(notified.id));
  const refused = await app.request('PUT', `/api/mentees/${staged.id}`, { token: admin(), body: { application_status: 'approved' } });
  assert.equal(refused.status, 409);
  assert.equal(refused.json.message, 'Use the Applications page for this applicant');

  // Older records still use this page, and email failures are reported
  const original = emailService.sendWelcomeEmail;
  emailService.sendWelcomeEmail = async () => ({ success: false, error: 'SMTP down' });
  try {
    const old = await m.Mentee.create({ first_name: 'Old', last_name: 'R', email: 'old@x.com', application_status: 'pending' });
    const res = await app.request('PUT', `/api/mentees/${old.id}`, { token: admin(), body: { application_status: 'approved' } });
    assert.equal(res.status, 200);
    assert.equal(res.json.email_warning, 'The email to Old R could not be sent: SMTP down');
    assert.equal((await m.Mentee.findByPk(old.id)).application_status, 'approved');
  } finally {
    emailService.sendWelcomeEmail = original;
  }
});
