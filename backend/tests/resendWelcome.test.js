const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');

let app;
let m;
let welcomes;
let resets;
let failNext = false;
const admin = () => tokenFor({ id: 1, role: 'admin' });
const mentee = (over) => m.Mentee.create({ first_name: 'Mo', last_name: 'Z', email: `${Math.random().toString(36).slice(2)}@x.com`, ...over });

before(async () => {
  m = await freshDb();
  const emailService = require('../services/emailService');
  welcomes = [];
  resets = [];
  emailService.sendWelcomeEmail = async (email, name, token) => {
    if (failNext) { failNext = false; return { success: false, error: 'mail down' }; }
    welcomes.push({ email, token });
    return { success: true };
  };
  emailService.sendPasswordResetEmail = async (email) => { resets.push(email); return { success: true }; };
  app = await startApp((a) => {
    a.use('/api/auth', require('../routes/auth'));
    a.use('/api/mentees', require('../routes/mentees'));
  });
});
after(() => app.close());

test('an admin resends the welcome link to an accepted mentee; the old link stops working and the new one sets the password', async () => {
  const mo = await mentee({ application_status: 'approved', verification_token: 'old-token', verification_token_expires: new Date(Date.now() - 1000) });
  const res = await app.request('POST', `/api/mentees/${mo.id}/resend-welcome`, { token: admin() });
  assert.equal(res.status, 200);
  assert.equal(res.json.data.email_sent, true);
  assert.equal(welcomes.length, 1);
  assert.equal(welcomes[0].email, mo.email);
  const fresh = welcomes[0].token;
  assert.notEqual(fresh, 'old-token');
  await mo.reload();
  assert.ok(mo.verification_token_expires > new Date(Date.now() + 6 * 24 * 3600 * 1000), 'valid for 7 days');

  const old = await app.request('POST', '/api/mentees/verify/old-token', { body: { password: 'secret123' } });
  assert.equal(old.status, 400);
  const ok = await app.request('POST', `/api/mentees/verify/${fresh}`, { body: { password: 'secret123' } });
  assert.equal(ok.status, 200);
  await mo.reload();
  assert.equal(mo.application_status, 'active');
});

test('the welcome link is only resent to accepted mentees who have not set a password', async () => {
  for (const status of ['pending', 'rejected', 'active']) {
    const other = await mentee({ application_status: status });
    const res = await app.request('POST', `/api/mentees/${other.id}/resend-welcome`, { token: admin() });
    assert.equal(res.status, 409, status);
  }
  const closed = await mentee({ application_status: 'approved', anonymised_at: new Date() });
  assert.equal((await app.request('POST', `/api/mentees/${closed.id}/resend-welcome`, { token: admin() })).status, 409);
  assert.equal((await app.request('POST', '/api/mentees/99999/resend-welcome', { token: admin() })).status, 404);
  const mo = await mentee({ application_status: 'approved' });
  assert.equal((await app.request('POST', `/api/mentees/${mo.id}/resend-welcome`, { token: tokenFor({ id: 5, role: 'mentor' }) })).status, 403);
});

test('if the email fails, the admin is told', async () => {
  const mo = await mentee({ application_status: 'approved' });
  failNext = true;
  const res = await app.request('POST', `/api/mentees/${mo.id}/resend-welcome`, { token: admin() });
  assert.equal(res.status, 200);
  assert.equal(res.json.data.email_sent, false);
  assert.match(res.json.data.email_warning, /mail down/);
});

test('"Forgot password" sends an accepted mentee who has not set a password a fresh welcome link', async () => {
  welcomes.length = 0;
  resets.length = 0;
  const mo = await mentee({ application_status: 'approved', email: 'late@x.com' });
  const res = await app.request('POST', '/api/auth/forgot-password', { body: { email: 'LATE@x.com', accountType: 'mentee' } });
  assert.equal(res.status, 200);
  assert.equal(res.json.message, 'If an account exists for that email, a reset link has been sent.');
  assert.equal(welcomes.length, 1);
  assert.equal(welcomes[0].email, 'late@x.com');
  assert.equal(resets.length, 0);
  await mo.reload();
  assert.equal(mo.verification_token, welcomes[0].token);

  // Applicants still waiting, rejected or closed get nothing, with the same reply
  await mentee({ application_status: 'pending', email: 'wait@x.com' });
  await mentee({ application_status: 'approved', email: 'gone@x.com', anonymised_at: new Date() });
  for (const email of ['wait@x.com', 'gone@x.com']) {
    const r = await app.request('POST', '/api/auth/forgot-password', { body: { email, accountType: 'mentee' } });
    assert.equal(r.json.message, 'If an account exists for that email, a reset link has been sent.');
  }
  assert.equal(welcomes.length, 1);
});
