const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');
const { isMenteeOpen } = require('../lib/accountGuard');

let m;
let app;
let open;
let closed;
let match;
let mentorUser;

before(async () => {
  m = await freshDb();
  const c6 = await m.Cohort.create({ number: 6 });
  open = await m.Mentee.create({ first_name: 'Ann', last_name: 'Open', email: 'ann@x.com', application_status: 'active', email_verified: true, cohort_id: c6.id });
  closed = await m.Mentee.create({
    first_name: 'Former', last_name: 'mentee (Cohort 6)', email: 'former-mentee-2@anonymised.invalid',
    application_status: 'active', cohort_id: c6.id, anonymised_at: new Date(),
  });
  mentorUser = await m.User.create({ first_name: 'Tom', last_name: 'Mentor', email: 'tom@x.com', password_hash: 'x', role: 'mentor' });
  const mentor = await m.Mentor.create({ user_id: mentorUser.id });
  match = await m.Match.create({ mentor_id: mentor.id, mentee_id: closed.id, match_date: new Date(), status: 'active' });
  await m.Message.create({ sender_id: closed.id, sender_role: 'mentee', recipient_id: mentor.id, match_id: match.id, content: 'Thank you for everything' });

  app = await startApp((a) => {
    a.use('/api/messages', require('../routes/messages'));
    a.use('/api/mentee-portal', require('../routes/menteePortal'));
  });
});
after(() => app.close());

test('isMenteeOpen', async () => {
  assert.equal(await isMenteeOpen(m, open.id), true);
  assert.equal(await isMenteeOpen(m, closed.id), false);
  assert.equal(await isMenteeOpen(m, 999999), false);
});

test('a closed mentee is refused on shared routes even with a valid token', async () => {
  const res = await app.request('GET', '/api/messages/conversations/all', { token: tokenFor({ id: closed.id, role: 'mentee' }) });
  assert.equal(res.status, 401);
  assert.equal(res.json.message, 'This account has been closed');
});

test('a closed mentee is refused on the mentee portal', async () => {
  const res = await app.request('GET', '/api/mentee-portal/dashboard', { token: tokenFor({ id: closed.id, role: 'mentee' }) });
  assert.equal(res.status, 401);
  assert.equal(res.json.message, 'This account has been closed');
});

test('an open mentee still gets through', async () => {
  const res = await app.request('GET', '/api/messages/conversations/all', { token: tokenFor({ id: open.id, role: 'mentee' }) });
  assert.equal(res.status, 200);
});

test('the mentor still sees the conversation, labelled and read-only', async () => {
  const token = tokenFor({ id: mentorUser.id, role: 'mentor' });
  const list = await app.request('GET', '/api/messages/conversations/all', { token });
  assert.equal(list.status, 200);
  const convo = list.json.data.find((c) => c.matchId === match.id);
  assert.equal(convo.otherPerson.name, 'Former mentee (Cohort 6)');
  assert.equal(convo.partnerClosed, true);
  assert.equal(convo.lastMessage.content, 'Thank you for everything');

  const thread = await app.request('GET', `/api/messages/${match.id}`, { token });
  assert.equal(thread.status, 200);

  const send = await app.request('POST', '/api/messages', { token, body: { match_id: match.id, content: 'Hello?' } });
  assert.equal(send.status, 400);
  assert.equal(send.json.message, "This mentee's account has been closed");
});
