const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');

let app;
let m;
let sent;
const admin = () => tokenFor({ id: 1, role: 'admin' });

before(async () => {
  m = await freshDb();
  const emailService = require('../services/emailService');
  sent = [];
  await m.User.create({ first_name: 'Ad', last_name: 'Min', email: 'admin@example.com', password_hash: 'x', role: 'admin' });
  emailService.sendMentorWelcomeEmail = async (email, name, link) => { sent.push({ email, name, link }); return { success: true }; };
  app = await startApp((a) => {
    a.use('/api/auth', require('../routes/auth'));
    a.use('/api/mentors', require('../routes/mentors'));
  });
});
after(() => app.close());

let mentorId;

test('an admin adds a mentor, who gets a link to choose a password and can then sign in', async () => {
  const bad = await app.request('POST', '/api/mentors', { token: admin(), body: { first_name: 'Ann', last_name: 'P', email: 'nope' } });
  assert.equal(bad.status, 400);
  const noName = await app.request('POST', '/api/mentors', { token: admin(), body: { first_name: '', last_name: 'P', email: 'a@x.com' } });
  assert.equal(noName.status, 400);

  const res = await app.request('POST', '/api/mentors', {
    token: admin(),
    body: { first_name: 'Ann', last_name: 'Phiri', email: 'Ann@Example.com', phone: '0977', expertise_areas: 'Law', user_id: '1', status: 'active' },
  });
  assert.equal(res.status, 201);
  assert.equal(res.json.data.email_sent, true);
  mentorId = res.json.data.id;
  const mentor = await m.Mentor.findByPk(mentorId, { include: [{ model: m.User, as: 'User' }] });
  assert.equal(mentor.phone, '0977');
  assert.equal(mentor.expertise_areas, 'Law');
  assert.equal(mentor.User.email, 'ann@example.com');
  assert.equal(mentor.User.role, 'mentor');
  assert.notEqual(mentor.user_id, 1, 'user_id from the form is ignored');

  const dup = await app.request('POST', '/api/mentors', { token: admin(), body: { first_name: 'Ann', last_name: 'B', email: 'ann@example.com' } });
  assert.equal(dup.status, 409);

  assert.equal(sent.length, 1);
  const token = sent[0].link.split('/reset-password/')[1];
  const reset = await app.request('POST', '/api/auth/reset-password', { body: { token, password: 'secret123', confirmPassword: 'secret123' } });
  assert.equal(reset.status, 200);
  const login = await app.request('POST', '/api/auth/login', { body: { email: 'ann@example.com', password: 'secret123', expectedRole: 'mentor' } });
  assert.equal(login.status, 200);
  assert.equal(login.json.user.role, 'mentor');
});

test('only admins can add a mentor', async () => {
  const res = await app.request('POST', '/api/mentors', { token: tokenFor({ id: 99, role: 'mentor' }), body: { first_name: 'X', last_name: 'Y', email: 'x@y.com' } });
  assert.equal(res.status, 403);
});

test('editing a mentor saves the name and email, and cannot move the profile to another account', async () => {
  const before = await m.Mentor.findByPk(mentorId);
  const res = await app.request('PUT', `/api/mentors/${mentorId}`, {
    token: admin(),
    body: { first_name: 'Anne', last_name: 'Phiri-Banda', email: 'anne@example.com', phone: '0966', user_id: '1', status: 'inactive' },
  });
  assert.equal(res.status, 200);
  const mentor = await m.Mentor.findByPk(mentorId, { include: [{ model: m.User, as: 'User' }] });
  assert.equal(mentor.user_id, before.user_id);
  assert.equal(mentor.phone, '0966');
  assert.equal(mentor.status, 'inactive');
  assert.equal(mentor.User.first_name, 'Anne');
  assert.equal(mentor.User.last_name, 'Phiri-Banda');
  assert.equal(mentor.User.email, 'anne@example.com');

  const other = await m.User.create({ first_name: 'O', last_name: 'T', email: 'taken@example.com', password_hash: 'x', role: 'mentor' });
  assert.ok(other);
  const clash = await app.request('PUT', `/api/mentors/${mentorId}`, { token: admin(), body: { email: 'taken@example.com' } });
  assert.equal(clash.status, 409);
  const badStatus = await app.request('PUT', `/api/mentors/${mentorId}`, { token: admin(), body: { status: 'bogus' } });
  assert.equal(badStatus.status, 400);
});
