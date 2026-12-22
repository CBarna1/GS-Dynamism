const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');

let app;
let m;
let c7;
let sent;
const admin = () => tokenFor({ id: 1, role: 'admin' });

before(async () => {
  m = await freshDb();
  const emailService = require('../services/emailService');
  sent = [];
  emailService.sendSupervisorWelcomeEmail = async (email, name, link) => { sent.push({ email, name, link }); return { success: true }; };
  c7 = await m.Cohort.create({ number: 7 });
  app = await startApp((a) => {
    a.use('/api/auth', require('../routes/auth'));
    a.use('/api/supervisors', require('../routes/supervisors'));
    a.use('/api/challenges', require('../routes/challenges'));
  });
});
after(() => app.close());

let supId;

test('an admin creates a supervisor, who gets a link to choose a password and can then sign in', async () => {
  const bad = await app.request('POST', '/api/supervisors', { token: admin(), body: { first_name: 'Sue', last_name: 'S', email: 'nope' } });
  assert.equal(bad.status, 400);
  const res = await app.request('POST', '/api/supervisors', { token: admin(), body: { first_name: 'Sue', last_name: 'Banda', email: 'Sue@Example.com' } });
  assert.equal(res.status, 201);
  assert.equal(res.json.data.email, 'sue@example.com');
  assert.equal(res.json.data.email_sent, true);
  supId = res.json.data.id;
  assert.equal(sent.length, 1);
  const token = sent[0].link.split('/reset-password/')[1];
  const dup = await app.request('POST', '/api/supervisors', { token: admin(), body: { first_name: 'Sue', last_name: 'B', email: 'sue@example.com' } });
  assert.equal(dup.status, 409);

  const reset = await app.request('POST', '/api/auth/reset-password', { body: { token, password: 'secret123', confirmPassword: 'secret123' } });
  assert.equal(reset.status, 200);
  assert.equal(reset.json.loginPath, '/supervisor/login');
  const login = await app.request('POST', '/api/auth/login', { body: { email: 'sue@example.com', password: 'secret123', expectedRole: 'supervisor' } });
  assert.equal(login.status, 200);
  assert.equal(login.json.user.role, 'supervisor');
  const wrongPage = await app.request('POST', '/api/auth/login', { body: { email: 'sue@example.com', password: 'secret123', expectedRole: 'mentor' } });
  assert.equal(wrongPage.status, 403);
  assert.equal(wrongPage.json.message, 'This account cannot sign in here. Please use the Supervisor Login page.');
});

test('each supervisor looks after at most 4 mentees, and is flagged with fewer than 2', async () => {
  const mentees = [];
  for (let i = 1; i <= 5; i += 1) {
    mentees.push(await m.Mentee.create({ first_name: `M${i}`, last_name: 'X', email: `m${i}@x.com`, application_status: 'active', applicant_status: 'student', cohort_id: c7.id }));
  }
  const assign = (mentee) => app.request('PUT', '/api/supervisors/assign', { token: admin(), body: { mentee_id: mentee.id, supervisor_id: supId } });
  assert.equal((await assign(mentees[0])).status, 200);
  let list = await app.request('GET', '/api/supervisors', { token: admin() });
  assert.equal(list.json.data.supervisors[0].too_few, true);
  for (const x of mentees.slice(1, 4)) assert.equal((await assign(x)).status, 200);
  const fifth = await assign(mentees[4]);
  assert.equal(fifth.status, 409);
  assert.equal(fifth.json.message, 'A supervisor can look after at most 4 mentees');
  list = await app.request('GET', '/api/supervisors', { token: admin() });
  const s = list.json.data.supervisors[0];
  assert.equal(s.mentees.length, 4);
  assert.equal(s.too_few, false);
  assert.equal(list.json.data.mentees.find((x) => x.id === mentees[4].id).supervisor_id, null);
  // unassigning frees a place
  await app.request('PUT', '/api/supervisors/assign', { token: admin(), body: { mentee_id: mentees[0].id, supervisor_id: null } });
  assert.equal((await assign(mentees[4])).status, 200);
});

test('a supervisor sees their mentees with their challenges, and reports to management', async () => {
  const sup = tokenFor({ id: supId, role: 'supervisor' });
  await m.Challenge.create({ cohort_id: c7.id, title: 'CV', criteria: ['One page'] });
  const me = await app.request('GET', '/api/supervisors/me', { token: sup });
  assert.equal(me.status, 200);
  assert.equal(me.json.data.mentees.length, 4);
  assert.deepEqual(me.json.data.mentees[0].challenges.map((c) => c.title), ['CV']);
  const empty = await app.request('POST', '/api/supervisors/me/reports', { token: sup, body: { body: '' } });
  assert.equal(empty.status, 400);
  const rep = await app.request('POST', '/api/supervisors/me/reports', { token: sup, body: { body: 'M2 has not started the CV.' } });
  assert.equal(rep.status, 201);
  const list = await app.request('GET', '/api/supervisors', { token: admin() });
  assert.deepEqual(list.json.data.supervisors[0].reports.map((r) => r.body), ['M2 has not started the CV.']);
  assert.ok(!Number.isNaN(Date.parse(list.json.data.supervisors[0].reports[0].created_at)), 'reports have a date');
  assert.ok(!Number.isNaN(Date.parse(rep.json.data.created_at)));
  assert.ok(!Number.isNaN(Date.parse(me.json.data.mentees[0].challenges[0].created_at)));
  // mentees and admins cannot use the supervisor page; supervisors cannot use the admin one
  assert.equal((await app.request('GET', '/api/supervisors/me', { token: admin() })).status, 403);
  assert.equal((await app.request('GET', '/api/supervisors', { token: sup })).status, 403);
});

test('deleting a supervisor leaves their mentees without one', async () => {
  const del = await app.request('DELETE', `/api/supervisors/${supId}`, { token: admin() });
  assert.equal(del.status, 200);
  assert.equal(await m.Mentee.count({ where: { supervisor_id: supId } }), 0);
  assert.equal(await m.User.count({ where: { id: supId } }), 0);
});
