const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { endCohort, cohortSummary } = require('../lib/endCohort');
const { CohortError } = require('../lib/cohortService');
const { isMenteeOpen } = require('../lib/accountGuard');
const { emailHash } = require('../lib/identity');

const NOW = new Date('2027-06-30T10:00:00Z');
let m;
let c6;
let c7;
let jane;
let sam;
let earlier;
let other;
let match;
let mentorUser;

async function rejects(promise, status, message) {
  await assert.rejects(promise, (err) => {
    assert.ok(err instanceof CohortError, `expected CohortError, got ${err}`);
    assert.equal(err.status, status);
    assert.equal(err.message, message);
    return true;
  });
}

beforeEach(async () => {
  m = await freshDb();
  c6 = await m.Cohort.create({ number: 6 });
  c7 = await m.Cohort.create({ number: 7, applications_open_at: new Date('2027-06-01'), applications_close_at: new Date('2027-07-31') });
  jane = await m.Mentee.create({
    first_name: 'Jane', last_name: 'Doe', email: 'jane@x.com', email_hash: emailHash('jane@x.com'), phone: '0977',
    background: 'b', goals: 'g', preferences: 'p', password_hash: 'hash', middle_name: 'M', gender: 'Female', applicant_status: 'other',
    applicant_status_other: 'Intern', year_of_study: 'First Year', field_of_study: 'Law', institution: 'UNZA', location: 'Lusaka',
    guidance_areas: ['Networking'], weekly_time: '1–2 hours', has_internet: true, heard_about: 'Website', verification_token: 't',
    verification_token_expires: NOW, email_verified: true, application_status: 'active', cohort_id: c6.id,
  });
  sam = await m.Mentee.create({ first_name: 'Sam', last_name: 'Lee', email: 'sam@x.com', application_status: 'rejected', cohort_id: c6.id, priority: true, previous_application_id: 1 });
  earlier = await m.Mentee.create({ first_name: 'Former', last_name: 'mentee (Cohort 6)', email: 'reapplied-9@anonymised.invalid', cohort_id: c6.id, anonymised_at: new Date('2027-01-01') });
  other = await m.Mentee.create({ first_name: 'Olive', last_name: 'Seven', email: 'olive@x.com', cohort_id: c7.id });
  mentorUser = await m.User.create({ first_name: 'Tom', last_name: 'Mentor', email: 'tom@x.com', password_hash: 'x', role: 'mentor' });
  const mentor = await m.Mentor.create({ user_id: mentorUser.id });
  match = await m.Match.create({ mentor_id: mentor.id, mentee_id: jane.id, match_date: NOW, status: 'active' });
  await m.Message.create({ sender_id: jane.id, sender_role: 'mentee', recipient_id: mentor.id, match_id: match.id, content: 'My story' });
  await m.ProgressEntry.create({ mentee_id: jane.id, mentor_id: mentor.id, entry_date: NOW, description: 'Session 1' });
});

test('wrong confirmation number changes nothing', async () => {
  await rejects(endCohort(m, { cohortId: c6.id, confirmNumber: '7', adminId: 1 }, NOW), 400, 'Type the cohort number to confirm');
  await jane.reload();
  assert.equal(jane.first_name, 'Jane');
});

test('only a running cohort can be ended', async () => {
  await rejects(endCohort(m, { cohortId: c7.id, confirmNumber: 7, adminId: 1 }, NOW), 409, 'Only a running cohort can be ended');
});

test('anonymises the cohort and keeps what was shared', async () => {
  const result = await endCohort(m, { cohortId: c6.id, confirmNumber: ' 6 ', adminId: 42 }, NOW);
  assert.deepEqual(result, { anonymised: 2 });

  await jane.reload();
  assert.equal(jane.first_name, 'Former');
  assert.equal(jane.last_name, 'mentee (Cohort 6)');
  assert.equal(jane.email, `former-mentee-${jane.id}@anonymised.invalid`);
  for (const f of ['phone', 'background', 'goals', 'preferences', 'password_hash', 'verification_token', 'verification_token_expires',
    'middle_name', 'gender', 'applicant_status_other', 'year_of_study', 'field_of_study', 'institution', 'location', 'guidance_areas',
    'weekly_time', 'has_internet', 'heard_about']) {
    assert.equal(jane[f], null, `${f} should be erased`);
  }
  assert.equal(jane.email_verified, false);
  assert.equal(new Date(jane.anonymised_at).getTime(), NOW.getTime());
  assert.equal(jane.email_hash, emailHash('jane@x.com'));
  assert.equal(jane.application_status, 'active');
  assert.equal(jane.applicant_status, 'other', 'the applicant type stays for reports');
  assert.equal(jane.cohort_id, c6.id);

  await sam.reload();
  assert.equal(sam.priority, true);
  assert.equal(sam.previous_application_id, 1);
  assert.equal(sam.application_status, 'rejected');

  const msg = await m.Message.findOne({ where: { match_id: match.id } });
  assert.equal(msg.content, 'My story');
  assert.equal(await m.ProgressEntry.count({ where: { mentee_id: jane.id } }), 1);
  assert.equal(await m.Match.count({ where: { mentee_id: jane.id } }), 1);
  assert.equal((await m.Match.findByPk(match.id)).status, 'completed', 'active matches complete so the mentor is free');

  await c6.reload();
  assert.equal(new Date(c6.ended_at).getTime(), NOW.getTime());
  assert.equal(c6.ended_by, 42);

  await other.reload();
  assert.equal(other.first_name, 'Olive');
  assert.equal((await m.User.findByPk(mentorUser.id)).first_name, 'Tom');
  assert.equal(await isMenteeOpen(m, jane.id), false);
});

test('a second request is refused and changes nothing', async () => {
  await endCohort(m, { cohortId: c6.id, confirmNumber: 6, adminId: 1 }, NOW);
  await rejects(endCohort(m, { cohortId: c6.id, confirmNumber: 6, adminId: 2 }, NOW), 409, 'Only a running cohort can be ended');
  await c6.reload();
  assert.equal(c6.ended_by, 1);
});

test('a request that read the cohort before another ended it is still refused', async () => {
  // Simulates two clicks racing: the second request saw the cohort as running
  const stale = await m.Cohort.findByPk(c6.id);
  await endCohort(m, { cohortId: c6.id, confirmNumber: 6, adminId: 1 }, NOW);
  const originalFind = m.Cohort.findByPk;
  m.Cohort.findByPk = async () => stale;
  try {
    await rejects(endCohort(m, { cohortId: c6.id, confirmNumber: 6, adminId: 2 }, NOW), 409, 'Only a running cohort can be ended');
  } finally {
    m.Cohort.findByPk = originalFind;
  }
  await c6.reload();
  assert.equal(c6.ended_by, 1);
});

test('summary counts', async () => {
  assert.deepEqual(await cohortSummary(m, c6.id, NOW), {
    number: 6, status: 'running', mentees: 3, matches: 1, progress_entries: 1, messages: 1,
  });
});

test('an empty cohort cannot be ended', async () => {
  const empty = await m.Cohort.create({ number: 4 });
  await rejects(endCohort(m, { cohortId: empty.id, confirmNumber: 4, adminId: 1 }, NOW), 409,
    'Cohort 4 has no mentees. Assign mentees before ending it.');
  await empty.reload();
  assert.equal(empty.ended_at, null);
});

test('an ended cohort with no mentees can be reopened; one with mentees cannot', async () => {
  const { reopenCohort } = require('../lib/endCohort');
  const empty = await m.Cohort.create({ number: 4, ended_at: NOW, ended_by: 1 });
  await reopenCohort(m, empty.id);
  await empty.reload();
  assert.equal(empty.ended_at, null);
  assert.equal(empty.ended_by, null);

  await endCohort(m, { cohortId: c6.id, confirmNumber: 6, adminId: 1 }, NOW);
  await rejects(reopenCohort(m, c6.id), 409, 'Only an ended cohort with no mentees can be reopened');
  await rejects(reopenCohort(m, c7.id), 409, 'Only an ended cohort with no mentees can be reopened');
});

test('ending a cohort deletes its Round 2 files and links, keeps stages', async () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'end-round2-'));
  process.env.ROUND2_DIR = dir;
  try {
    await jane.update({ stage: 'accepted', round2_token_hash: 'h'.repeat(64) });
    fs.mkdirSync(path.join(dir, '6'), { recursive: true });
    fs.mkdirSync(path.join(dir, '7'), { recursive: true });
    fs.writeFileSync(path.join(dir, '6', 'jane-cv.pdf'), '%PDF');
    fs.writeFileSync(path.join(dir, '7', 'olive-cv.pdf'), '%PDF');
    await m.Round2Document.create({ mentee_id: jane.id, kind: 'cv', stored_name: 'jane-cv.pdf', original_name: 'cv.pdf', mime: 'application/pdf', size: 4 });
    await m.Round2Document.create({ mentee_id: other.id, kind: 'cv', stored_name: 'olive-cv.pdf', original_name: 'cv.pdf', mime: 'application/pdf', size: 4 });

    await endCohort(m, { cohortId: c6.id, confirmNumber: 6, adminId: 1 }, NOW);

    assert.equal(fs.existsSync(path.join(dir, '6', 'jane-cv.pdf')), false);
    assert.equal(await m.Round2Document.count({ where: { mentee_id: jane.id } }), 0);
    await jane.reload();
    assert.equal(jane.round2_token_hash, null);
    assert.equal(jane.stage, 'accepted');
    assert.equal(fs.existsSync(path.join(dir, '7', 'olive-cv.pdf')), true, 'other cohorts untouched');
    assert.equal(await m.Round2Document.count({ where: { mentee_id: other.id } }), 1);
  } finally {
    delete process.env.ROUND2_DIR;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('fix: ending a cohort removes its whole Round 2 folder, including files no row points to', async () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'end-orphans-'));
  process.env.ROUND2_DIR = dir;
  try {
    fs.mkdirSync(path.join(dir, '6'), { recursive: true });
    fs.writeFileSync(path.join(dir, '6', 'orphan-from-deleted-mentee.pdf'), '%PDF');
    await endCohort(m, { cohortId: c6.id, confirmNumber: 6, adminId: 1 }, NOW);
    assert.equal(fs.existsSync(path.join(dir, '6')), false);
  } finally {
    delete process.env.ROUND2_DIR;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('ending a cohort clears interview meeting links and reminder log, keeps dates', async () => {
  const when = new Date('2027-02-02T08:00:00Z');
  const iv = await m.Interview.create({ mentee_id: jane.id, starts_at: when, meeting_link: 'https://meet.google.com/x', invited_at: when });
  await m.InterviewReminder.create({ interview_id: iv.id, recipient: 'applicant', kind: '24h', sent_at: when });
  await endCohort(m, { cohortId: c6.id, confirmNumber: 6, adminId: 1 }, NOW);
  await iv.reload();
  assert.equal(iv.meeting_link, null);
  assert.equal(iv.starts_at.toISOString(), when.toISOString());
  assert.equal(await m.InterviewReminder.count({ where: { interview_id: iv.id } }), 0);
});

test('ending a cohort removes challenge work, files and notes; keeps pass/fail and graduation', async () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'portal-'));
  process.env.PORTAL_FILES_DIR = dir;
  try {
    fs.mkdirSync(path.join(dir, '6'), { recursive: true });
    fs.writeFileSync(path.join(dir, '6', 'work.pdf'), '%PDF');
    const graduated = new Date('2027-01-05T08:00:00Z');
    await jane.update({ graduated_at: graduated });
    const challenge = await m.Challenge.create({ cohort_id: c6.id, title: 'CV', criteria: ['One page'] });
    const sub = await m.ChallengeSubmission.create({
      challenge_id: challenge.id, mentee_id: jane.id, body: 'My CV', stored_name: 'work.pdf', original_name: 'jane-cv.pdf',
      submitted_at: NOW, criteria_met: [true], passed: true, feedback: 'Good, Jane', supervisor_note: 'Checked with Jane',
    });
    await m.PortalDocument.create({ owner_role: 'mentee', owner_id: jane.id, cohort_id: c6.id, title: 'CV', stored_name: 'work.pdf', original_name: 'cv.pdf', mime: 'application/pdf', size: 4, file_folder: '6' });
    await m.PortalDocument.create({ owner_role: 'mentor', owner_id: 9, mentor_id: 9, title: 'Reading list', stored_name: 'r.pdf', original_name: 'r.pdf', mime: 'application/pdf', size: 4, file_folder: 'none' });
    await endCohort(m, { cohortId: c6.id, confirmNumber: 6, adminId: 1 }, NOW);
    assert.deepEqual((await m.PortalDocument.findAll()).map((d) => d.title), ['Reading list'], 'only documents stored with the cohort go');
    await sub.reload();
    assert.deepEqual([sub.body, sub.stored_name, sub.original_name, sub.feedback, sub.supervisor_note], [null, null, null, null, null]);
    assert.equal(sub.passed, true);
    await jane.reload();
    assert.equal(jane.graduated_at.toISOString(), graduated.toISOString());
    assert.equal(fs.existsSync(path.join(dir, '6')), false);
  } finally {
    delete process.env.PORTAL_FILES_DIR;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
