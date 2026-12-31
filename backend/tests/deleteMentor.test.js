const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.PORTAL_FILES_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-delmentor-'));

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');
const { filePath } = require('../lib/portalFiles');

let app;
let m;
let c7;
const admin = () => tokenFor({ id: 1, role: 'admin' });
const AT = new Date('2026-12-01T10:00:00Z');

function putFile(name, folder) {
  const file = filePath(name, folder);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'x');
  return file;
}

async function mentorWith(email) {
  const user = await m.User.create({ first_name: 'Tom', last_name: 'Banda', email, password_hash: 'x', role: 'mentor' });
  const mentor = await m.Mentor.create({ user_id: user.id });
  return { user, mentor };
}

before(async () => {
  m = await freshDb();
  c7 = await m.Cohort.create({ number: 7 });
  app = await startApp((a) => {
    a.use('/api/mentors', require('../routes/mentors'));
  });
});
after(() => {
  app.close();
  fs.rmSync(process.env.PORTAL_FILES_DIR, { recursive: true, force: true });
});

test('a mentor who still has current mentees cannot be deleted', async () => {
  const { mentor } = await mentorWith('busy@example.com');
  const grace = await m.Mentee.create({ first_name: 'Grace', last_name: 'Phiri', email: 'grace@x.com', application_status: 'active', cohort_id: c7.id });
  await m.Match.create({ mentor_id: mentor.id, mentee_id: grace.id, match_date: '2026-11-01', status: 'active' });
  const res = await app.request('DELETE', `/api/mentors/${mentor.id}`, { token: admin() });
  assert.equal(res.status, 409);
  assert.match(res.json.message, /Grace Phiri/);
  assert.match(res.json.message, /Matches page/);
  assert.ok(await m.Mentor.findByPk(mentor.id), 'nothing was deleted');
});

test('deleting a mentor removes their account and everything of theirs, and leaves other people alone', async () => {
  const { user, mentor } = await mentorWith('gone@example.com');
  const other = await mentorWith('stays@example.com');
  const john = await m.Mentee.create({ first_name: 'John', last_name: 'Tembo', email: 'john@x.com', application_status: 'active', cohort_id: c7.id });

  const past = await m.Match.create({ mentor_id: mentor.id, mentee_id: john.id, match_date: '2026-10-01', status: 'completed' });
  const keptMatch = await m.Match.create({ mentor_id: other.mentor.id, mentee_id: john.id, match_date: '2026-11-01', status: 'active' });
  await m.Message.create({ sender_id: mentor.id, sender_role: 'mentor', recipient_id: john.id, match_id: past.id, content: 'hi' });
  await m.Message.create({ sender_id: john.id, sender_role: 'mentee', recipient_id: mentor.id, match_id: past.id, content: 'hello' });
  const keptMessage = await m.Message.create({ sender_id: john.id, sender_role: 'mentee', recipient_id: other.mentor.id, match_id: keptMatch.id, content: 'to the other mentor' });
  await m.ProgressEntry.create({ mentee_id: john.id, mentor_id: mentor.id, entry_date: '2026-10-05', description: 'Good start' });
  const keptNote = await m.ProgressEntry.create({ mentee_id: john.id, mentor_id: other.mentor.id, entry_date: '2026-11-05', description: 'Kept' });

  const task = await m.Challenge.create({ mentor_id: mentor.id, title: 'Mentor task', criteria: ['Done'] });
  const programme = await m.Challenge.create({ mentor_id: null, cohort_id: c7.id, title: 'CV', criteria: ['Clear'] });
  const workFile = putFile('work.pdf', 7);
  await m.ChallengeSubmission.create({ challenge_id: task.id, mentee_id: john.id, body: 'mine', stored_name: 'work.pdf', original_name: 'w.pdf', submitted_at: AT });
  const keptWork = await m.ChallengeSubmission.create({ challenge_id: programme.id, mentee_id: john.id, body: 'cv', submitted_at: AT });

  const docFile = putFile('doc.pdf', null);
  await m.PortalDocument.create({ owner_role: 'mentor', owner_id: user.id, mentor_id: mentor.id, title: 'Reading list', stored_name: 'doc.pdf', original_name: 'r.pdf', mime: 'application/pdf', size: 1, file_folder: 'none' });
  const keptDoc = await m.PortalDocument.create({ owner_role: 'mentee', owner_id: john.id, cohort_id: c7.id, title: 'My CV', stored_name: 'cv.pdf', original_name: 'cv.pdf', mime: 'application/pdf', size: 1, file_folder: '7' });

  const res = await app.request('DELETE', `/api/mentors/${mentor.id}`, { token: admin() });
  assert.equal(res.status, 200);

  assert.equal(await m.Mentor.findByPk(mentor.id), null);
  assert.equal(await m.User.findByPk(user.id), null, 'the login account is gone, so they cannot sign in');
  assert.equal(await m.Match.count({ where: { mentor_id: mentor.id } }), 0);
  assert.equal(await m.Message.count({ where: { match_id: past.id } }), 0);
  assert.equal(await m.ProgressEntry.count({ where: { mentor_id: mentor.id } }), 0);
  assert.equal(await m.Challenge.findByPk(task.id), null);
  assert.equal(await m.ChallengeSubmission.count({ where: { challenge_id: task.id } }), 0);
  assert.equal(await m.PortalDocument.count({ where: { mentor_id: mentor.id } }), 0);
  assert.equal(fs.existsSync(workFile), false);
  assert.equal(fs.existsSync(docFile), false);

  // Other people's things stay
  assert.ok(await m.Mentee.findByPk(john.id));
  assert.ok(await m.Mentor.findByPk(other.mentor.id));
  assert.ok(await m.Match.findByPk(keptMatch.id));
  assert.ok(await m.Message.findByPk(keptMessage.id));
  assert.ok(await m.ProgressEntry.findByPk(keptNote.id));
  assert.ok(await m.Challenge.findByPk(programme.id));
  assert.ok(await m.ChallengeSubmission.findByPk(keptWork.id));
  assert.ok(await m.PortalDocument.findByPk(keptDoc.id));
});

test('only admins can delete a mentor, and an unknown mentor is a 404', async () => {
  const { mentor } = await mentorWith('safe@example.com');
  assert.equal((await app.request('DELETE', `/api/mentors/${mentor.id}`, { token: tokenFor({ id: 5, role: 'mentor' }) })).status, 403);
  assert.equal((await app.request('DELETE', '/api/mentors/99999', { token: admin() })).status, 404);
});
