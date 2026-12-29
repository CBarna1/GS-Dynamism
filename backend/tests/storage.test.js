const { test, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.PORTAL_FILES_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-storage-'));
const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');

let app;
let m;
let c7;
let grace;
let cv;
let pitch;
const admin = () => tokenFor({ id: 1, role: 'admin' });
const asGrace = () => tokenFor({ id: grace.id, role: 'mentee' });
const pdf = (bytes) => Buffer.concat([Buffer.from('%PDF-1.4 '), Buffer.alloc(bytes, 'a')]);

before(async () => {
  m = await freshDb();
  c7 = await m.Cohort.create({ number: 7 });
  grace = await m.Mentee.create({ first_name: 'Grace', last_name: 'Phiri', email: 'g@x.com', application_status: 'active', applicant_status: 'graduand', cohort_id: c7.id });
  cv = await m.Challenge.create({ cohort_id: c7.id, mentor_id: null, title: 'CV', criteria: ['One page'], created_by: 1 });
  pitch = await m.Challenge.create({ cohort_id: c7.id, mentor_id: null, title: 'Pitch', criteria: ['Short'], created_by: 1 });
  app = await startApp((a) => {
    a.use('/api/challenges', require('../routes/challenges'));
    a.use('/api/documents', require('../routes/documents'));
    a.use('/api/dashboard', require('../routes/dashboard'));
  });
});
afterEach(() => {
  delete process.env.MENTEE_STORAGE_MB;
  delete process.env.UPLOAD_MIN_FREE_MB;
});
after(async () => {
  await app.close();
  fs.rmSync(process.env.PORTAL_FILES_DIR, { recursive: true, force: true });
});

test('a mentee hands in once; again only after it is marked as needing more work', async () => {
  const first = await app.request('POST', `/api/challenges/${cv.id}/submit`, { token: asGrace(), body: { body: 'My CV' } });
  assert.equal(first.status, 200);
  const again = await app.request('POST', `/api/challenges/${cv.id}/submit`, { token: asGrace(), body: { body: 'Changed my mind' } });
  assert.equal(again.status, 409);
  assert.equal(again.json.message, 'You have already handed this in. You can hand in again only if it is marked as needing more work.');
  const sub = await m.ChallengeSubmission.findOne({ where: { challenge_id: cv.id, mentee_id: grace.id } });
  assert.equal(sub.body, 'My CV', 'the first hand-in is unchanged');

  await app.request('PUT', `/api/challenges/submissions/${sub.id}/grade`, { token: admin(), body: { criteria_met: [false], feedback: 'Too long' } });
  const retry = await app.request('POST', `/api/challenges/${cv.id}/submit`, { token: asGrace(), body: { body: 'Shorter CV' } });
  assert.equal(retry.status, 200);
  assert.equal(retry.json.data.passed, null);
  const twice = await app.request('POST', `/api/challenges/${cv.id}/submit`, { token: asGrace(), body: { body: 'x' } });
  assert.equal(twice.status, 409, 'the new hand-in is locked again until it is graded');
});

test("each mentee's challenge files and documents share one storage limit", async () => {
  process.env.MENTEE_STORAGE_MB = String(3000 / (1024 * 1024)); // 3000 bytes
  const doc = await app.request('POST', '/api/documents', { token: asGrace(), file: { name: 'a.pdf', bytes: pdf(1500) }, fields: { title: 'A' } });
  assert.equal(doc.status, 201);
  const usage = await app.request('GET', '/api/documents/usage', { token: asGrace() });
  assert.equal(usage.status, 200);
  assert.equal(usage.json.data.used, 1509);
  assert.equal(usage.json.data.limit, 3000);

  const tooBig = await app.request('POST', `/api/challenges/${pitch.id}/submit`, { token: asGrace(), file: { name: 'pitch.pdf', bytes: pdf(2000) } });
  assert.equal(tooBig.status, 413);
  assert.match(tooBig.json.message, /storage limit/);
  assert.equal(await m.ChallengeSubmission.count({ where: { challenge_id: pitch.id } }), 0);

  // deleting a document makes room
  await app.request('DELETE', `/api/documents/${doc.json.data.id}`, { token: asGrace() });
  const fits = await app.request('POST', `/api/challenges/${pitch.id}/submit`, { token: asGrace(), file: { name: 'pitch.pdf', bytes: pdf(2000) } });
  assert.equal(fits.status, 200);
});

test('uploads stop, with a clear message, when the server is nearly full', async () => {
  process.env.UPLOAD_MIN_FREE_MB = String(1024 * 1024 * 1024); // more than any disk has
  const before = fs.readdirSync(process.env.PORTAL_FILES_DIR, { recursive: true }).length;
  const doc = await app.request('POST', '/api/documents', { token: admin(), file: { name: 'h.pdf', bytes: pdf(10) }, fields: { title: 'Handbook', cohort_id: c7.id } });
  assert.equal(doc.status, 507);
  assert.equal(doc.json.message, 'Uploads are paused because the server is almost full. Please let the Guiding Stars team know.');
  assert.equal(fs.readdirSync(process.env.PORTAL_FILES_DIR, { recursive: true }).length, before, 'nothing was written');
});

test('admins see how much space uploads use and how much is free', async () => {
  const res = await app.request('GET', '/api/dashboard/stats', { token: admin() });
  assert.equal(res.status, 200);
  const s = res.json.data.storage;
  assert.equal(s.uploaded_bytes, 2009, 'the pitch file is the only upload left');
  assert.ok(s.disk_total > 0 && s.disk_free > 0 && s.disk_free <= s.disk_total);
  assert.equal(s.min_free_bytes, 2048 * 1024 * 1024);
  assert.equal(s.mentee_limit_bytes, 50 * 1024 * 1024);
  assert.equal(s.low, false);
});
