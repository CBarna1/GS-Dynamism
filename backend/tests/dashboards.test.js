const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');

let app;
let m;
let c7;
let tom;
let tomUser;
let ann;
let annUser;
let grace;
let john;
let cv; // programme challenge
let pitch; // programme challenge
let tomTask; // Tom's own challenge
let annTask; // Ann's own challenge

const admin = () => tokenFor({ id: 1, role: 'admin' });
const asMentee = (x) => tokenFor({ id: x.id, role: 'mentee' });
const asMentor = (u) => tokenFor({ id: u.id, role: 'mentor' });

before(async () => {
  m = await freshDb();
  c7 = await m.Cohort.create({ number: 7 });
  tomUser = await m.User.create({ first_name: 'Tom', last_name: 'Banda', email: 'tom@x.com', password_hash: 'x', role: 'mentor' });
  tom = await m.Mentor.create({ user_id: tomUser.id, status: 'active', phone: '+260 97 000 0000' });
  annUser = await m.User.create({ first_name: 'Ann', last_name: 'Mwale', email: 'ann@x.com', password_hash: 'x', role: 'mentor' });
  ann = await m.Mentor.create({ user_id: annUser.id, status: 'active' });
  grace = await m.Mentee.create({ first_name: 'Grace', last_name: 'Phiri', email: 'g@x.com', application_status: 'active', applicant_status: 'graduand', cohort_id: c7.id });
  john = await m.Mentee.create({ first_name: 'John', last_name: 'Tembo', email: 'j@x.com', application_status: 'active', applicant_status: 'graduand', cohort_id: c7.id });
  await m.Match.create({ mentor_id: tom.id, mentee_id: grace.id, match_date: '2026-12-01', status: 'active' });
  await m.Match.create({ mentor_id: ann.id, mentee_id: john.id, match_date: '2026-12-01', status: 'active' });

  cv = await m.Challenge.create({ cohort_id: c7.id, mentor_id: null, title: 'CV', criteria: ['One page'], created_by: 1 });
  pitch = await m.Challenge.create({ cohort_id: c7.id, mentor_id: null, title: 'Pitch', criteria: ['Short'], due_at: new Date('2027-01-10T17:00:00Z'), created_by: 1 });
  tomTask = await m.Challenge.create({ cohort_id: c7.id, mentor_id: tom.id, title: 'Read a report', criteria: ['Summary'], created_by: tomUser.id });
  annTask = await m.Challenge.create({ cohort_id: c7.id, mentor_id: ann.id, title: 'Ann task', criteria: ['x'], created_by: annUser.id });
  const at = new Date('2026-12-20T10:00:00Z');
  // Grace: CV passed, Pitch needs more work, Tom's task waiting for grading
  await m.ChallengeSubmission.create({ challenge_id: cv.id, mentee_id: grace.id, body: 'cv', submitted_at: at, passed: true, criteria_met: [true], graded_at: at });
  await m.ChallengeSubmission.create({ challenge_id: pitch.id, mentee_id: grace.id, body: 'pitch', submitted_at: at, passed: false, criteria_met: [false], graded_at: at });
  await m.ChallengeSubmission.create({ challenge_id: tomTask.id, mentee_id: grace.id, body: 'report', submitted_at: at });
  // John: CV waiting for grading (admin's to grade), Ann's task waiting (Ann's to grade)
  await m.ChallengeSubmission.create({ challenge_id: cv.id, mentee_id: john.id, body: 'cv', submitted_at: at });
  await m.ChallengeSubmission.create({ challenge_id: annTask.id, mentee_id: john.id, body: 'x', submitted_at: at });

  app = await startApp((a) => {
    a.use('/api/mentee-portal', require('../routes/menteePortal'));
    a.use('/api/mentor-portal', require('../routes/mentorPortal'));
    a.use('/api/dashboard', require('../routes/dashboard'));
    a.use('/api/mentors', require('../routes/mentors'));
    a.use('/api/mentees', require('../routes/mentees'));
  });
});
after(() => app.close());

test("the mentee dashboard lists what is still to do on each challenge", async () => {
  const res = await app.request('GET', '/api/mentee-portal/dashboard', { token: asMentee(grace) });
  assert.equal(res.status, 200);
  const c = res.json.data.challenges;
  assert.equal(c.total, 3);
  assert.equal(c.passed, 1);
  assert.equal(c.waiting, 1);
  assert.equal(c.needs_work, 1);
  assert.equal(c.not_submitted, 0);
  assert.equal(c.ready, false);
  // passed ones are left out; needs-more-work first, then not submitted, then waiting
  assert.deepEqual(c.pending.map((p) => [p.title, p.status]), [['Pitch', 'needs_work'], ['Read a report', 'submitted']]);
  assert.equal(c.pending[0].due_at, '2027-01-10T17:00:00.000Z');
});

test("the mentor dashboard shows work waiting for that mentor to grade, and each mentee's challenge status", async () => {
  const res = await app.request('GET', '/api/mentor-portal/dashboard', { token: asMentor(tomUser) });
  assert.equal(res.status, 200);
  const c = res.json.data.challenges;
  assert.deepEqual(c.to_grade.map((x) => [x.challenge_title, x.mentee_name]), [['Read a report', 'Grace Phiri']], 'only work on challenges Tom set');
  assert.equal(c.to_grade[0].challenge_id, tomTask.id);
  assert.deepEqual(c.by_mentee[grace.id], { total: 3, passed: 1, waiting: 1, needs_work: 1, not_submitted: 0 });
  assert.equal(c.by_mentee[john.id], undefined, "another mentor's mentee is not included");
});

test('the admin dashboard counts programme work waiting for grading and no longer lists mentors by name', async () => {
  const res = await app.request('GET', '/api/dashboard/stats', { token: admin() });
  assert.equal(res.status, 200);
  assert.equal(res.json.data.challenges.to_grade, 1, "John's CV; mentors grade their own challenges");
  assert.equal(res.json.data.mentors.list, undefined);
  assert.equal(res.json.data.mentors.total, 2);
  assert.equal(res.json.data.mentors.paired, 2);
});

test('the mentors list needs an admin login, and shows each mentor\'s current mentees', async () => {
  assert.equal((await app.request('GET', '/api/mentors')).status, 401);
  assert.equal((await app.request('GET', `/api/mentors/${tom.id}`)).status, 401);
  assert.equal((await app.request('GET', '/api/mentors', { token: asMentor(tomUser) })).status, 403);
  const res = await app.request('GET', '/api/mentors', { token: admin() });
  assert.equal(res.status, 200);
  const t = res.json.data.find((x) => x.id === tom.id);
  assert.deepEqual(t.current_mentees, ['Grace Phiri']);
  assert.equal(t.User.first_name, 'Tom');
});

test('former mentees (from an ended cohort) can be deleted permanently', async () => {
  const former = await m.Mentee.create({ first_name: 'Former', last_name: 'X', email: 'f@x.com', application_status: 'rejected', anonymised_at: new Date() });
  const res = await app.request('DELETE', `/api/mentees/${former.id}`, { token: admin() });
  assert.equal(res.status, 200);
  assert.equal(await m.Mentee.count({ where: { id: former.id } }), 0);
});
