const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');

let app;
let m;
let mentor;
let open;
let gone;
const admin = () => tokenFor({ id: 1, role: 'admin' });

before(async () => {
  m = await freshDb();
  const u = await m.User.create({ first_name: 'Tom', last_name: 'M', email: 'tom@x.com', password_hash: 'x', role: 'mentor' });
  mentor = await m.Mentor.create({ user_id: u.id, status: 'active' });
  open = await m.Mentee.create({ first_name: 'Open', last_name: 'A', email: 'open@x.com', application_status: 'approved', applicant_status: 'graduand' });
  gone = await m.Mentee.create({ first_name: 'Former', last_name: 'mentee (Cohort 6)', email: 'former-mentee-2@anonymised.invalid', application_status: 'approved', applicant_status: 'graduand', anonymised_at: new Date() });
  app = await startApp((a) => a.use('/api/matches', require('../routes/matches')));
});
after(() => app.close());

test('closed accounts are not offered for matching', async () => {
  const res = await app.request('GET', '/api/matches/unmatched', { token: admin() });
  const ids = res.json.data.unmatchedMentees.map((x) => x.id);
  assert.ok(ids.includes(open.id));
  assert.ok(!ids.includes(gone.id));
});

test('a closed account cannot be matched', async () => {
  const res = await app.request('POST', '/api/matches', { token: admin(), body: { mentor_id: mentor.id, mentee_id: gone.id } });
  assert.equal(res.status, 400);
  assert.equal(res.json.message, "This mentee's account has been closed");
  assert.equal(await m.Match.count(), 0);
});
