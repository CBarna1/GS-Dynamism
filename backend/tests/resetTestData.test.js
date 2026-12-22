const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { freshDb } = require('./helpers/testDb');
const { countTestData, resetTestData } = require('../lib/resetTestData');

const NOW = new Date('2027-01-10T08:00:00Z');
let m;
let dir;
let portalDir;

beforeEach(async () => {
  m = await freshDb();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'round2-'));
  process.env.ROUND2_DIR = dir;
  fs.mkdirSync(path.join(dir, '6'));
  fs.writeFileSync(path.join(dir, '6', 'cv.pdf'), 'x');

  const c6 = await m.Cohort.create({ number: 6 });
  const c7 = await m.Cohort.create({ number: 7 });
  const jane = await m.Mentee.create({ first_name: 'Jane', last_name: 'Doe', email: 'jane@x.com', cohort_id: c6.id });
  await m.Mentee.create({ first_name: 'Olive', last_name: 'Seven', email: 'olive@x.com', cohort_id: c7.id });
  await m.User.create({ first_name: 'Jane', last_name: 'Doe', email: 'jane-login@x.com', password_hash: 'x', role: 'mentee' });
  await m.User.create({ first_name: 'Ada', last_name: 'Admin', email: 'admin@x.com', password_hash: 'x', role: 'admin' });
  const tomUser = await m.User.create({ first_name: 'Tom', last_name: 'Mentor', email: 'tom@x.com', password_hash: 'x', role: 'mentor' });
  const tom = await m.Mentor.create({ user_id: tomUser.id });
  await m.MentorApplication.create({
    first_name: 'Tom', last_name: 'Mentor', email: 'tom@x.com', professional_title: 't', expertise_areas: 'e',
    professional_background: 'b', bio: 'b', availability: 'a',
  });
  const match = await m.Match.create({ mentor_id: tom.id, mentee_id: jane.id, match_date: NOW, status: 'active' });
  await m.Message.create({ sender_id: jane.id, sender_role: 'mentee', recipient_id: tom.id, match_id: match.id, content: 'hi' });
  await m.ProgressEntry.create({ mentee_id: jane.id, mentor_id: tom.id, entry_date: NOW, description: 'Session 1' });
  await m.Round2Document.create({ mentee_id: jane.id, kind: 'cv', stored_name: 'cv.pdf', original_name: 'cv.pdf', mime: 'application/pdf', size: 1 });
  const interview = await m.Interview.create({ mentee_id: jane.id, starts_at: NOW, meeting_link: 'https://x.com', invited_at: NOW });
  const panelist = await m.Panelist.create({ name: 'Pat', email: 'pat@x.com' });
  await m.InterviewPanelist.create({ interview_id: interview.id, panelist_id: panelist.id });
  await m.InterviewReminder.create({ interview_id: interview.id, recipient: 'mentee', kind: '24h', sent_at: NOW });
  const challenge = await m.Challenge.create({ cohort_id: c6.id, title: 'CV', criteria: ['x'] });
  await m.ChallengeSubmission.create({ challenge_id: challenge.id, mentee_id: jane.id, body: 'b', submitted_at: NOW });
  await m.PortalDocument.create({ owner_role: 'mentee', owner_id: jane.id, title: 'CV', stored_name: 'work.pdf', original_name: 'cv.pdf', mime: 'application/pdf', size: 1, file_folder: '6' });
  const sue = await m.User.create({ first_name: 'Sue', last_name: 'Sup', email: 'sue@x.com', password_hash: 'x', role: 'supervisor' });
  await m.SupervisorReport.create({ supervisor_id: sue.id, body: 'All good' });
  portalDir = fs.mkdtempSync(path.join(os.tmpdir(), 'portal-'));
  process.env.PORTAL_FILES_DIR = portalDir;
  fs.mkdirSync(path.join(portalDir, '6'));
  fs.writeFileSync(path.join(portalDir, '6', 'work.pdf'), 'x');
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(portalDir, { recursive: true, force: true });
  delete process.env.PORTAL_FILES_DIR;
  delete process.env.ROUND2_DIR;
});

test('counting changes nothing and lists the mentors', async () => {
  const counts = await countTestData(m);
  assert.equal(counts.mentees, 2);
  assert.equal(counts.cohorts, 2);
  assert.equal(counts.interviews, 1);
  assert.equal(counts.round2Documents, 1);
  assert.equal(counts.challengeSubmissions, 1);
  assert.equal(counts.supervisors, 1);
  assert.equal(counts.menteeLogins, 1);
  assert.deepEqual(counts.mentorNames, ['Tom Mentor (tom@x.com)']);
  assert.equal(await m.Mentee.count(), 2);
});

test('removes every mentee, every cohort and everything hanging off them, keeps mentors and admins', async () => {
  await resetTestData(m, { includeMentors: false });
  for (const model of ['PortalDocument', 'Challenge', 'ChallengeSubmission', 'Mentee', 'Match', 'Message', 'ProgressEntry', 'Round2Document', 'Interview', 'InterviewPanelist', 'InterviewReminder']) {
    assert.equal(await m[model].count(), 0, model);
  }
  assert.equal(await m.Cohort.count(), 0);
  assert.equal(await m.User.count({ where: { role: 'mentee' } }), 0);
  assert.equal(await m.User.count({ where: { role: 'admin' } }), 1);
  assert.equal(await m.User.count({ where: { role: 'mentor' } }), 1);
  assert.equal(await m.Mentor.count(), 1);
  assert.equal(await m.MentorApplication.count(), 1);
  assert.equal(await m.Panelist.count(), 1, 'panelists are people, not test records');
  assert.equal(await m.User.count({ where: { role: 'supervisor' } }), 1);
});

test('deletes the uploaded Round 2 and portal files', async () => {
  await resetTestData(m, { includeMentors: false });
  assert.deepEqual(fs.readdirSync(dir), []);
  assert.deepEqual(fs.readdirSync(portalDir), []);
});

test('includeMentors also removes mentors, their logins and their applications, never admins', async () => {
  await resetTestData(m, { includeMentors: true });
  assert.equal(await m.Mentor.count(), 0);
  assert.equal(await m.MentorApplication.count(), 0);
  assert.equal(await m.User.count({ where: { role: 'mentor' } }), 0);
  assert.equal(await m.User.count({ where: { role: 'supervisor' } }), 0);
  assert.equal(await m.SupervisorReport.count(), 0);
  assert.equal(await m.User.count({ where: { role: 'admin' } }), 1);
});

test('a failure part-way rolls everything back and keeps the files', async () => {
  const original = m.Interview.destroy;
  m.Interview.destroy = async () => { throw new Error('boom'); };
  try {
    await assert.rejects(resetTestData(m, { includeMentors: false }), /boom/);
  } finally {
    m.Interview.destroy = original;
  }
  assert.equal(await m.Mentee.count(), 2);
  assert.equal(await m.Cohort.count(), 2);
  assert.ok(fs.existsSync(path.join(dir, '6', 'cv.pdf')));
});
