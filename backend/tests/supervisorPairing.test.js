const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');

let app;
let m;
let sup;
let sent;
let fail = false;
const admin = () => tokenFor({ id: 1, role: 'admin' });
const assign = (menteeId, body) => app.request('PUT', '/api/supervisors/assign', { token: admin(), body: { mentee_id: menteeId, ...body } });

before(async () => {
  m = await freshDb();
  const emailService = require('../services/emailService');
  sent = [];
  emailService.sendSupervisorPairingEmails = async ({ supervisor, mentee }) => {
    sent.push({ supervisor: supervisor.email, mentee: mentee.email });
    return fail ? { supervisor: { success: true }, mentee: { success: false, error: 'mail down' } } : { supervisor: { success: true }, mentee: { success: true } };
  };
  const c7 = await m.Cohort.create({ number: 7 });
  sup = await m.User.create({ first_name: 'Sue', last_name: 'Banda', email: 'sue@example.com', password_hash: 'x', role: 'supervisor' });
  for (let i = 1; i <= 3; i += 1) {
    await m.Mentee.create({ first_name: `M${i}`, last_name: 'X', email: `m${i}@x.com`, application_status: 'active', applicant_status: 'student', cohort_id: c7.id });
  }
  app = await startApp((a) => { a.use('/api/supervisors', require('../routes/supervisors')); });
});
after(() => app.close());

test('with notify on, assigning a supervisor emails the supervisor and the mentee', async () => {
  const res = await assign(1, { supervisor_id: sup.id, notify: true });
  assert.equal(res.status, 200);
  assert.deepEqual(sent, [{ supervisor: 'sue@example.com', mentee: 'm1@x.com' }]);
  assert.equal(res.json.data.emails_sent, true);
});

test('with notify off nothing is emailed, and assigning the same supervisor again sends nothing', async () => {
  sent.length = 0;
  assert.equal((await assign(2, { supervisor_id: sup.id, notify: false })).status, 200);
  assert.equal((await assign(2, { supervisor_id: sup.id })).status, 200);
  assert.equal((await assign(1, { supervisor_id: sup.id, notify: true })).status, 200, 'already their supervisor');
  assert.equal(sent.length, 0);
});

test('removing a supervisor sends nothing', async () => {
  sent.length = 0;
  const res = await assign(1, { supervisor_id: null, notify: true });
  assert.equal(res.status, 200);
  assert.equal(sent.length, 0);
});

test('a failed email keeps the assignment and warns the admin', async () => {
  fail = true;
  const res = await assign(3, { supervisor_id: sup.id, notify: true });
  fail = false;
  assert.equal(res.status, 200);
  assert.equal(res.json.data.supervisor_id, sup.id);
  assert.equal(res.json.data.emails_sent, false);
  assert.match(res.json.data.email_warning, /M3 X/);
  assert.match(res.json.data.email_warning, /mail down/);
  assert.equal((await m.Mentee.findByPk(3)).supervisor_id, sup.id);
});
