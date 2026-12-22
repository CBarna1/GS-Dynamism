const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.PORTAL_FILES_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-portal-'));
const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');

let app;
let m;
let c7;
let mentor;
let mentorUser;
let otherMentorUser;
let grad;
let stu;
let pending;
let sup;
const admin = () => tokenFor({ id: 1, role: 'admin' });
const as = (who) => tokenFor({ id: who.id, role: who.role || 'mentee' });
const PDF = Buffer.from('%PDF-1.4 test');

before(async () => {
  m = await freshDb();
  c7 = await m.Cohort.create({ number: 7 });
  mentorUser = await m.User.create({ first_name: 'Tom', last_name: 'M', email: 'tom@x.com', password_hash: 'x', role: 'mentor' });
  mentor = await m.Mentor.create({ user_id: mentorUser.id, status: 'active' });
  otherMentorUser = await m.User.create({ first_name: 'Ann', last_name: 'M', email: 'ann@x.com', password_hash: 'x', role: 'mentor' });
  await m.Mentor.create({ user_id: otherMentorUser.id, status: 'active' });
  sup = await m.User.create({ first_name: 'Sue', last_name: 'S', email: 'sue@x.com', password_hash: 'x', role: 'supervisor' });
  grad = await m.Mentee.create({ first_name: 'Grad', last_name: 'G', email: 'g@x.com', application_status: 'active', applicant_status: 'graduand', cohort_id: c7.id, supervisor_id: sup.id });
  stu = await m.Mentee.create({ first_name: 'Stu', last_name: 'S', email: 's@x.com', application_status: 'active', applicant_status: 'student', cohort_id: c7.id });
  pending = await m.Mentee.create({ first_name: 'Pen', last_name: 'P', email: 'p@x.com', application_status: 'pending', cohort_id: c7.id });
  await m.Match.create({ mentor_id: mentor.id, mentee_id: grad.id, match_date: '2027-03-01', status: 'active' });
  app = await startApp((a) => a.use('/api/challenges', require('../routes/challenges')));
});
after(async () => {
  await app.close();
  fs.rmSync(process.env.PORTAL_FILES_DIR, { recursive: true, force: true });
});

let programme;
let mentorChallenge;

test('admins set programme challenges for a cohort; title and criteria are required', async () => {
  const noCriteria = await app.request('POST', '/api/challenges', { token: admin(), body: { cohort_id: c7.id, title: 'CV', criteria: ['  '] } });
  assert.equal(noCriteria.status, 400);
  assert.equal(noCriteria.json.message, 'Add at least one criterion');
  const noTitle = await app.request('POST', '/api/challenges', { token: admin(), body: { cohort_id: c7.id, criteria: ['x'] } });
  assert.equal(noTitle.json.message, 'Give the challenge a title');
  const res = await app.request('POST', '/api/challenges', { token: admin(), body: { cohort_id: c7.id, title: 'Write your CV', description: 'One page', criteria: ['One page', 'No typos'], due_at: '2027-03-01T17:00:00Z' } });
  assert.equal(res.status, 201);
  assert.equal(res.json.data.kind, 'programme');
  assert.deepEqual(res.json.data.criteria, ['One page', 'No typos']);
  programme = res.json.data;
  const mentee = await app.request('POST', '/api/challenges', { token: as(grad), body: { cohort_id: c7.id, title: 'x', criteria: ['x'] } });
  assert.equal(mentee.status, 403);
});

test('mentors set challenges for their own mentees', async () => {
  const res = await app.request('POST', '/api/challenges', { token: as(mentorUser), body: { title: 'LinkedIn profile', criteria: ['Photo', 'Headline', 'Summary'] } });
  assert.equal(res.status, 201);
  assert.equal(res.json.data.kind, 'mentor');
  mentorChallenge = res.json.data;
  const board = await app.request('GET', '/api/challenges/mentor', { token: as(mentorUser) });
  assert.deepEqual(board.json.data[0].mentees.map((x) => x.name), ['Grad G']);
});

test('each mentee sees the challenges that apply to them', async () => {
  const g = await app.request('GET', '/api/challenges/mine', { token: as(grad) });
  assert.deepEqual(g.json.data.challenges.map((c) => c.title), ['Write your CV', 'LinkedIn profile']);
  assert.deepEqual(g.json.data.progress, { total: 2, passed: 0, ready: false });
  const s = await app.request('GET', '/api/challenges/mine', { token: as(stu) });
  assert.deepEqual(s.json.data.challenges.map((c) => c.title), ['Write your CV']);
  const p = await app.request('GET', '/api/challenges/mine', { token: as(pending) });
  assert.deepEqual(p.json.data.challenges, []);
});

test('mentees submit text and a file; empty or unknown submissions are refused', async () => {
  const empty = await app.request('POST', `/api/challenges/${programme.id}/submit`, { token: as(grad), body: { body: ' ' } });
  assert.equal(empty.status, 400);
  assert.equal(empty.json.message, 'Write your answer or attach a file');
  const other = await app.request('POST', `/api/challenges/${mentorChallenge.id}/submit`, { token: as(stu), body: { body: 'hi' } });
  assert.equal(other.status, 404);
  const badFile = await app.request('POST', `/api/challenges/${programme.id}/submit`, { token: as(grad), file: { name: 'cv.pdf', bytes: Buffer.from('not a pdf') } });
  assert.equal(badFile.status, 400);
  assert.equal(badFile.json.message, 'Upload a PDF, Word, PowerPoint, Excel, PNG or JPG file');
  const ok = await app.request('POST', `/api/challenges/${programme.id}/submit`, { token: as(grad), file: { name: 'cv.pdf', bytes: PDF } });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.data.file_name, 'cv.pdf');
  assert.equal(ok.json.data.has_file, true);
});

test('the file is only for admins, the mentee, their supervisor and the challenge\'s mentor', async () => {
  const sub = await m.ChallengeSubmission.findOne({ where: { mentee_id: grad.id, challenge_id: programme.id } });
  const url = `/api/challenges/submissions/${sub.id}/file`;
  assert.equal((await app.request('GET', url, { token: admin() })).status, 200);
  const own = await app.request('GET', url, { token: as(grad) });
  assert.equal(own.status, 200);
  assert.ok(own.buffer.equals(PDF));
  assert.equal((await app.request('GET', url, { token: as(sup) })).status, 200);
  assert.equal((await app.request('GET', url, { token: as(stu) })).status, 404);
  // a programme challenge's file is not for mentors
  assert.equal((await app.request('GET', url, { token: as(mentorUser) })).status, 404);
});

test('grading: admins grade programme work, mentors only their own; all criteria met = passed', async () => {
  const sub = await m.ChallengeSubmission.findOne({ where: { mentee_id: grad.id, challenge_id: programme.id } });
  const byMentor = await app.request('PUT', `/api/challenges/submissions/${sub.id}/grade`, { token: as(mentorUser), body: { criteria_met: [true, true] } });
  assert.equal(byMentor.status, 403);
  const wrongCount = await app.request('PUT', `/api/challenges/submissions/${sub.id}/grade`, { token: admin(), body: { criteria_met: [true] } });
  assert.equal(wrongCount.status, 400);
  const notYet = await app.request('PUT', `/api/challenges/submissions/${sub.id}/grade`, { token: admin(), body: { criteria_met: [true, false], feedback: 'Fix the typos' } });
  assert.equal(notYet.json.data.passed, false);
  assert.equal(notYet.json.data.feedback, 'Fix the typos');

  // resubmitting clears the grade
  const again = await app.request('POST', `/api/challenges/${programme.id}/submit`, { token: as(grad), body: { body: 'Fixed now' } });
  assert.equal(again.json.data.passed, null);
  assert.equal(again.json.data.has_file, true, 'the earlier file is kept when only text is sent');
  const pass = await app.request('PUT', `/api/challenges/submissions/${sub.id}/grade`, { token: admin(), body: { criteria_met: [true, true] } });
  assert.equal(pass.json.data.passed, true);
  const locked = await app.request('POST', `/api/challenges/${programme.id}/submit`, { token: as(grad), body: { body: 'more' } });
  assert.equal(locked.status, 409);
  assert.equal(locked.json.message, 'This challenge is already passed');

  await app.request('POST', `/api/challenges/${mentorChallenge.id}/submit`, { token: as(grad), body: { body: 'linkedin.com/in/grad' } });
  const ms = await m.ChallengeSubmission.findOne({ where: { mentee_id: grad.id, challenge_id: mentorChallenge.id } });
  const otherMentor = await app.request('PUT', `/api/challenges/submissions/${ms.id}/grade`, { token: as(otherMentorUser), body: { criteria_met: [true, true, true] } });
  assert.equal(otherMentor.status, 403);
  const own = await app.request('PUT', `/api/challenges/submissions/${ms.id}/grade`, { token: as(mentorUser), body: { criteria_met: [true, true, true] } });
  assert.equal(own.json.data.passed, true);
});

test('supervisors check work of their own mentees only', async () => {
  const sub = await m.ChallengeSubmission.findOne({ where: { mentee_id: grad.id, challenge_id: programme.id } });
  const ok = await app.request('PUT', `/api/challenges/submissions/${sub.id}/check`, { token: as(sup), body: { note: 'Saw the draft in our call' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.data.supervisor_note, 'Saw the draft in our call');
  assert.ok(ok.json.data.checked_at);
  const other = await m.User.create({ first_name: 'Ola', last_name: 'S', email: 'ola@x.com', password_hash: 'x', role: 'supervisor' });
  const refused = await app.request('PUT', `/api/challenges/submissions/${sub.id}/check`, { token: as(other), body: {} });
  assert.equal(refused.status, 403);
});

test('graduation: only once every challenge is passed', async () => {
  const list = await app.request('GET', `/api/challenges/graduation/${c7.id}`, { token: admin() });
  const g = list.json.data.find((x) => x.id === grad.id);
  assert.deepEqual([g.total, g.passed, g.ready], [2, 2, true]);
  const s = list.json.data.find((x) => x.id === stu.id);
  assert.deepEqual([s.total, s.passed, s.ready], [1, 0, false]);
  assert.ok(!list.json.data.some((x) => x.id === pending.id));

  const refused = await app.request('POST', `/api/challenges/graduate/${stu.id}`, { token: admin() });
  assert.equal(refused.status, 409);
  assert.equal(refused.json.message, 'Not every challenge is passed yet');
  const ok = await app.request('POST', `/api/challenges/graduate/${grad.id}`, { token: admin() });
  assert.equal(ok.status, 200);
  assert.ok(ok.json.data.graduated_at);
});

test('changing and deleting challenges', async () => {
  const fewer = await app.request('PUT', `/api/challenges/${programme.id}`, { token: admin(), body: { title: 'CV', criteria: ['One page'] } });
  assert.equal(fewer.status, 409);
  const renamed = await app.request('PUT', `/api/challenges/${programme.id}`, { token: admin(), body: { title: 'Your CV', criteria: ['One page', 'No typos'] } });
  assert.equal(renamed.json.data.title, 'Your CV');
  const notYours = await app.request('DELETE', `/api/challenges/${mentorChallenge.id}`, { token: as(otherMentorUser) });
  assert.equal(notYours.status, 403);
  const sub = await m.ChallengeSubmission.findOne({ where: { mentee_id: grad.id, challenge_id: programme.id } });
  const file = path.join(process.env.PORTAL_FILES_DIR, '7', sub.stored_name);
  assert.ok(fs.existsSync(file));
  const del = await app.request('DELETE', `/api/challenges/${programme.id}`, { token: admin() });
  assert.equal(del.status, 200);
  assert.equal(await m.ChallengeSubmission.count({ where: { challenge_id: programme.id } }), 0);
  assert.ok(!fs.existsSync(file));
});
