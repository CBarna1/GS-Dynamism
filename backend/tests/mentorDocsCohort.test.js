const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.PORTAL_FILES_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-mdocs-'));
const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');
const { endCohort } = require('../lib/endCohort');
const { filePath } = require('../lib/portalFiles');

let app;
let m;
let c7;
let c8;
const as = (u) => tokenFor({ id: u.id, role: u.role });
const PDF = Buffer.from('%PDF-1.4 doc');
const upload = (token, fields) => app.request('POST', '/api/documents', { token, fields, file: { name: 'notes.pdf', bytes: PDF } });

async function mentor(email) {
  const user = await m.User.create({ first_name: 'T', last_name: 'M', email, password_hash: 'x', role: 'mentor' });
  const profile = await m.Mentor.create({ user_id: user.id, status: 'active' });
  return { user, profile };
}
async function pairWith(mentorProfile, cohort, email) {
  const mentee = await m.Mentee.create({ first_name: 'G', last_name: 'G', email, application_status: 'active', applicant_status: 'graduand', cohort_id: cohort.id });
  await m.Match.create({ mentor_id: mentorProfile.id, mentee_id: mentee.id, match_date: '2027-03-01', status: 'active' });
  return mentee;
}

before(async () => {
  m = await freshDb();
  c7 = await m.Cohort.create({ number: 7 });
  c8 = await m.Cohort.create({ number: 8 });
  app = await startApp((a) => a.use('/api/documents', require('../routes/documents')));
});
after(async () => {
  await app.close();
  fs.rmSync(process.env.PORTAL_FILES_DIR, { recursive: true, force: true });
});

test("a mentor's document for all their mentees is filed under their mentees' cohort", async () => {
  const tom = await mentor('tom@x.com');
  await pairWith(tom.profile, c7, 'g1@x.com');
  const res = await upload(as(tom.user), { title: 'Reading list' });
  assert.equal(res.status, 201);
  const doc = await m.PortalDocument.findOne({ where: { title: 'Reading list' } });
  assert.equal(doc.cohort_id, c7.id);
  assert.equal(doc.file_folder, '7');
  assert.ok(fs.existsSync(filePath(doc.stored_name, 7)), 'the file is in the cohort 7 folder');
});

test('with mentees in two open cohorts, the newest cohort is used', async () => {
  const ann = await mentor('ann@x.com');
  await pairWith(ann.profile, c7, 'g2@x.com');
  await pairWith(ann.profile, c8, 'g3@x.com');
  assert.equal((await upload(as(ann.user), { title: 'Ann list' })).status, 201);
  const doc = await m.PortalDocument.findOne({ where: { title: 'Ann list' } });
  assert.equal(doc.cohort_id, c8.id);
  assert.equal(doc.file_folder, '8');
});

test('a mentor with no mentees yet cannot share a document with all their mentees', async () => {
  const lone = await mentor('lone@x.com');
  const res = await upload(as(lone.user), { title: 'Nobody sees this' });
  assert.equal(res.status, 409);
  assert.match(res.json.message, /no mentees/i);
  assert.equal(await m.PortalDocument.count({ where: { title: 'Nobody sees this' } }), 0);
});

test("ending the cohort deletes the mentor's document and its file", async () => {
  const doc = await m.PortalDocument.findOne({ where: { title: 'Reading list' } });
  const file = filePath(doc.stored_name, 7);
  await endCohort(m, { cohortId: c7.id, confirmNumber: 7, adminId: 1 }, new Date());
  assert.equal(await m.PortalDocument.findByPk(doc.id), null);
  assert.equal(fs.existsSync(file), false);
});

test('the one-off script files older mentor documents under the cohort, and only with --apply', async () => {
  const { fileMentorDocs } = require('../scripts/fileMentorDocsUnderCohort');
  const ben = await mentor('ben@x.com');
  await pairWith(ben.profile, c8, 'g4@x.com');
  const lone = await mentor('lone2@x.com');
  const file = filePath('old.pdf', null);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'x');
  const old = await m.PortalDocument.create({ owner_role: 'mentor', owner_id: ben.user.id, mentor_id: ben.profile.id, title: 'Old list', stored_name: 'old.pdf', original_name: 'o.pdf', mime: 'application/pdf', size: 1, file_folder: 'none' });
  const orphan = await m.PortalDocument.create({ owner_role: 'mentor', owner_id: lone.user.id, mentor_id: lone.profile.id, title: 'Orphan', stored_name: 'orphan.pdf', original_name: 'o.pdf', mime: 'application/pdf', size: 1, file_folder: 'none' });
  const quiet = () => {};

  const dry = await fileMentorDocs(m, { log: quiet });
  assert.deepEqual(dry, { moved: 1, left: 1 });
  await old.reload();
  assert.equal(old.cohort_id, null, 'a dry run changes nothing');
  assert.ok(fs.existsSync(file));

  await fileMentorDocs(m, { apply: true, log: quiet });
  await old.reload();
  await orphan.reload();
  assert.equal(old.cohort_id, c8.id);
  assert.equal(old.file_folder, '8');
  assert.equal(fs.existsSync(file), false);
  assert.ok(fs.existsSync(filePath('old.pdf', 8)), 'the file moved to the cohort folder');
  assert.equal(orphan.cohort_id, null);
  assert.deepEqual(await fileMentorDocs(m, { apply: true, log: quiet }), { moved: 0, left: 1 }, 'safe to re-run');
});
