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

test('fix: deleting a mentee deletes their Round 2 documents; moving cohorts is refused once documents exist', async () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'del-round2-'));
  process.env.ROUND2_DIR = dir;
  try {
    const c9 = await m.Cohort.create({ number: 9 });
    const c10 = await m.Cohort.create({ number: 10 });
    const x = await m.Mentee.create({ first_name: 'Del', last_name: 'X', email: 'del@x.com', application_status: 'rejected', stage: 'not_accepted', outcome_notified_at: new Date(), cohort_id: c9.id });
    fs.mkdirSync(path.join(dir, '9'), { recursive: true });
    fs.writeFileSync(path.join(dir, '9', 'del-cv.pdf'), '%PDF');
    await m.Round2Document.create({ mentee_id: x.id, kind: 'cv', stored_name: 'del-cv.pdf', original_name: 'cv.pdf', mime: 'application/pdf', size: 4 });

    const move = await app.request('PUT', '/api/mentees/cohort', { token: admin(), body: { mentee_ids: [x.id], cohort_id: c10.id } });
    assert.equal(move.status, 409);
    assert.equal(move.json.message, 'Del X has Round 2 documents in Cohort 9 and cannot change cohort');

    assert.equal((await app.request('DELETE', `/api/mentees/${x.id}`, { token: admin() })).status, 200);
    assert.equal(fs.existsSync(path.join(dir, '9', 'del-cv.pdf')), false);
    assert.equal(await m.Round2Document.count({ where: { mentee_id: x.id } }), 0);
  } finally {
    delete process.env.ROUND2_DIR;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('fix: deleting a mentee also deletes their pairings, messages, progress notes and interviews', async () => {
  const user = await m.User.create({ first_name: 'Men', last_name: 'Tor', email: 'mentor-del@x.com', password_hash: 'x', role: 'mentor' });
  const mentor = await m.Mentor.create({ user_id: user.id, status: 'active' });
  const gone = await m.Mentee.create({ first_name: 'Gone', last_name: 'X', email: 'gone@x.com', application_status: 'active', applicant_status: 'graduand' });
  const kept = await m.Mentee.create({ first_name: 'Kept', last_name: 'Y', email: 'kept@x.com', application_status: 'active', applicant_status: 'graduand' });
  const goneMatch = await m.Match.create({ mentor_id: mentor.id, mentee_id: gone.id, match_date: '2026-12-01', status: 'active' });
  const keptMatch = await m.Match.create({ mentor_id: mentor.id, mentee_id: kept.id, match_date: '2026-12-01', status: 'active' });
  await m.Message.create({ sender_id: gone.id, sender_role: 'mentee', recipient_id: mentor.id, match_id: goneMatch.id, content: 'hi' });
  await m.Message.create({ sender_id: user.id, sender_role: 'mentor', recipient_id: gone.id, match_id: goneMatch.id, content: 'hello' });
  await m.Message.create({ sender_id: user.id, sender_role: 'mentor', recipient_id: kept.id, match_id: keptMatch.id, content: 'stays' });
  await m.ProgressEntry.create({ mentee_id: gone.id, mentor_id: mentor.id, entry_date: '2026-12-02', description: 'x' });
  await m.ProgressEntry.create({ mentee_id: kept.id, mentor_id: mentor.id, entry_date: '2026-12-02', description: 'stays' });
  const interview = await m.Interview.create({ mentee_id: gone.id, starts_at: new Date('2026-12-10T09:00:00Z'), meeting_link: 'https://meet.example/x', invited_at: new Date('2026-12-01T09:00:00Z') });
  await m.InterviewReminder.create({ interview_id: interview.id, recipient: 'applicant', kind: '24h', sent_at: new Date() });
  await m.InterviewPanelist.create({ interview_id: interview.id, panelist_id: user.id });

  assert.equal((await app.request('DELETE', `/api/mentees/${gone.id}`, { token: admin() })).status, 200);

  assert.equal(await m.Match.count({ where: { mentee_id: gone.id } }), 0);
  assert.equal(await m.Message.count({ where: { match_id: goneMatch.id } }), 0);
  assert.equal(await m.ProgressEntry.count({ where: { mentee_id: gone.id } }), 0);
  assert.equal(await m.Interview.count({ where: { mentee_id: gone.id } }), 0);
  assert.equal(await m.InterviewReminder.count({ where: { interview_id: interview.id } }), 0);
  assert.equal(await m.InterviewPanelist.count({ where: { interview_id: interview.id } }), 0);
  // the other mentee's records are untouched
  assert.equal(await m.Match.count({ where: { mentee_id: kept.id } }), 1);
  assert.equal(await m.Message.count({ where: { match_id: keptMatch.id } }), 1);
  assert.equal(await m.ProgressEntry.count({ where: { mentee_id: kept.id } }), 1);
});
