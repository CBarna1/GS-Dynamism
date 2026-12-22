const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');

let app;
let m;
let mentor;
let other;
const admin = () => tokenFor({ id: 1, role: 'admin' });
const mentee = (first, type) => m.Mentee.create({ first_name: first, last_name: 'T', email: `${first.toLowerCase()}@x.com`, application_status: 'active', applicant_status: type });

before(async () => {
  m = await freshDb();
  const emailService = require('../services/emailService');
  emailService.sendMatchNotificationEmails = async () => ({ mentor: { success: true }, mentee: { success: true } });
  const u = await m.User.create({ first_name: 'Tom', last_name: 'M', email: 'tom@x.com', password_hash: 'x', role: 'mentor' });
  mentor = await m.Mentor.create({ user_id: u.id, status: 'active' });
  const u2 = await m.User.create({ first_name: 'Ann', last_name: 'M', email: 'ann@x.com', password_hash: 'x', role: 'mentor' });
  other = await m.Mentor.create({ user_id: u2.id, status: 'active' });
  app = await startApp((a) => a.use('/api/matches', require('../routes/matches')));
});
after(() => app.close());

const pair = (mentorId, menteeId) => app.request('POST', '/api/matches', { token: admin(), body: { mentor_id: mentorId, mentee_id: menteeId } });

test('a mentor can be paired with several mentees, a mentee with one mentor', async () => {
  const a = await mentee('Grad', 'graduand');
  const b = await mentee('Pro', 'emerging_professional');
  assert.equal((await pair(mentor.id, a.id)).status, 201);
  assert.equal((await pair(mentor.id, b.id)).status, 201);
  const again = await pair(other.id, a.id);
  assert.equal(again.status, 400);
  assert.equal(again.json.message, 'Mentee already has an active match');
});

test('students and untyped mentees are not paired', async () => {
  const s = await mentee('Stu', 'student');
  const refused = await pair(mentor.id, s.id);
  assert.equal(refused.status, 400);
  assert.equal(refused.json.message, 'Students are not paired with a mentor');
  const o = await mentee('Oth', 'other');
  assert.equal((await pair(mentor.id, o.id)).json.message, "Set this mentee's type to graduand or emerging professional before pairing");
});

test('the matching lists show every active mentor with their mentee count, and only mentees who can be paired', async () => {
  const free = await mentee('Free', 'graduand');
  const res = await app.request('GET', '/api/matches/unmatched', { token: admin() });
  const mentors = res.json.data.availableMentors;
  assert.equal(mentors.find((x) => x.id === mentor.id).active_mentees, 2);
  assert.equal(mentors.find((x) => x.id === other.id).active_mentees, 0);
  const names = res.json.data.unmatchedMentees.map((x) => x.first_name);
  assert.ok(names.includes('Free'));
  assert.ok(!names.includes('Stu'));
  assert.ok(!names.includes('Oth'));
  assert.ok(!names.includes('Grad'));
  assert.equal(res.json.data.unmatchedMentees.find((x) => x.id === free.id).applicant_status, 'graduand');
});

test('re-activating a pairing only conflicts with the mentee\'s other pairing', async () => {
  const c = await mentee('Back', 'graduand');
  const created = await pair(other.id, c.id);
  await app.request('PUT', `/api/matches/${created.json.data.id}`, { token: admin(), body: { status: 'completed' } });
  // the mentor gets another mentee meanwhile; re-activating is still fine
  const d = await mentee('New', 'graduand');
  await pair(other.id, d.id);
  const back = await app.request('PUT', `/api/matches/${created.json.data.id}`, { token: admin(), body: { status: 'active' } });
  assert.equal(back.status, 200);
  // but not when the mentee has been paired with someone else
  await app.request('PUT', `/api/matches/${created.json.data.id}`, { token: admin(), body: { status: 'completed' } });
  await pair(mentor.id, c.id);
  const clash = await app.request('PUT', `/api/matches/${created.json.data.id}`, { token: admin(), body: { status: 'active' } });
  assert.equal(clash.status, 400);
  assert.equal(clash.json.message, 'This mentee already has another active match');
});
