const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.PORTAL_FILES_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-docs-'));
const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');

let app;
let m;
let c7;
let c8;
let tomUser;
let annUser;
let grad;
let other;
let stranger;
let sup;
const admin = () => tokenFor({ id: 1, role: 'admin' });
const as = (who) => tokenFor({ id: who.id, role: who.role || 'mentee' });
const PDF = Buffer.from('%PDF-1.4 doc');
const upload = (token, fields, name = 'notes.pdf') => app.request('POST', '/api/documents', { token, fields, file: { name, bytes: PDF } });
const titles = async (token, query = '') => (await app.request('GET', `/api/documents${query}`, { token })).json.data.map((d) => d.title).sort();

before(async () => {
  m = await freshDb();
  c7 = await m.Cohort.create({ number: 7 });
  c8 = await m.Cohort.create({ number: 8 });
  tomUser = await m.User.create({ first_name: 'Tom', last_name: 'M', email: 'tom@x.com', password_hash: 'x', role: 'mentor' });
  const tom = await m.Mentor.create({ user_id: tomUser.id, status: 'active' });
  annUser = await m.User.create({ first_name: 'Ann', last_name: 'M', email: 'ann@x.com', password_hash: 'x', role: 'mentor' });
  await m.Mentor.create({ user_id: annUser.id, status: 'active' });
  sup = await m.User.create({ first_name: 'Sue', last_name: 'S', email: 'sue@x.com', password_hash: 'x', role: 'supervisor' });
  grad = await m.Mentee.create({ first_name: 'Grad', last_name: 'G', email: 'g@x.com', application_status: 'active', applicant_status: 'graduand', cohort_id: c7.id, supervisor_id: sup.id });
  other = await m.Mentee.create({ first_name: 'Oth', last_name: 'O', email: 'o@x.com', application_status: 'active', applicant_status: 'graduand', cohort_id: c7.id });
  stranger = await m.Mentee.create({ first_name: 'Str', last_name: 'S', email: 'st@x.com', application_status: 'active', cohort_id: c8.id });
  await m.Match.create({ mentor_id: tom.id, mentee_id: grad.id, match_date: '2027-03-01', status: 'active' });
  await m.Match.create({ mentor_id: tom.id, mentee_id: other.id, match_date: '2027-03-01', status: 'active' });
  app = await startApp((a) => a.use('/api/documents', require('../routes/documents')));
});
after(async () => {
  await app.close();
  fs.rmSync(process.env.PORTAL_FILES_DIR, { recursive: true, force: true });
});

test('uploads: mentees their own, mentors for all or one mentee, admins for a cohort', async () => {
  assert.equal((await upload(as(grad), { title: 'My CV' })).status, 201);
  assert.equal((await upload(as(tomUser), { title: 'Reading list' })).status, 201);
  assert.equal((await upload(as(tomUser), { title: 'For Grad only', mentee_id: grad.id })).status, 201);
  const notMine = await upload(as(tomUser), { title: 'x', mentee_id: stranger.id });
  assert.equal(notMine.status, 403);
  assert.equal((await upload(admin(), { title: 'Cohort 7 handbook', cohort_id: c7.id })).status, 201);
  assert.equal((await upload(admin(), { title: 'Cohort 8 handbook', cohort_id: c8.id })).status, 201);
  assert.equal((await upload(as(sup), { title: 'x' })).status, 403);
  const bad = await upload(as(grad), { title: 'x' }, 'virus.exe');
  assert.equal(bad.status, 400);
});

test('each person sees only what is meant for them', async () => {
  assert.deepEqual(await titles(as(grad)), ['Cohort 7 handbook', 'For Grad only', 'My CV', 'Reading list']);
  assert.deepEqual(await titles(as(other)), ['Cohort 7 handbook', 'Reading list']);
  assert.deepEqual(await titles(as(stranger)), ['Cohort 8 handbook']);
  assert.deepEqual(await titles(as(tomUser)), ['Cohort 7 handbook', 'For Grad only', 'My CV', 'Reading list']);
  assert.deepEqual(await titles(as(annUser)), []);
  assert.deepEqual(await titles(as(sup)), ['Cohort 7 handbook', 'My CV']);
  assert.deepEqual(await titles(admin(), `?cohort_id=${c7.id}`), ['Cohort 7 handbook', 'For Grad only', 'My CV', 'Reading list']);
  assert.deepEqual(await titles(admin(), `?cohort_id=${c8.id}`), ['Cohort 8 handbook']);
});

test('downloads follow the same rule', async () => {
  const cv = await m.PortalDocument.findOne({ where: { title: 'My CV' } });
  const url = `/api/documents/${cv.id}/file`;
  const own = await app.request('GET', url, { token: as(grad) });
  assert.equal(own.status, 200);
  assert.ok(own.buffer.equals(PDF));
  assert.equal((await app.request('GET', url, { token: as(tomUser) })).status, 200);
  assert.equal((await app.request('GET', url, { token: as(sup) })).status, 200);
  assert.equal((await app.request('GET', url, { token: as(other) })).status, 404);
  assert.equal((await app.request('GET', url, { token: as(annUser) })).status, 404);
});

test('only the uploader (or an admin) deletes a document, and the file goes too', async () => {
  const list = (await app.request('GET', '/api/documents', { token: as(grad) })).json.data;
  assert.equal(list.find((d) => d.title === 'My CV').can_delete, true);
  assert.ok(!Number.isNaN(Date.parse(list[0].created_at)), 'each document has its upload date');
  assert.equal(list.find((d) => d.title === 'Reading list').can_delete, false);
  const reading = await m.PortalDocument.findOne({ where: { title: 'Reading list' } });
  assert.equal((await app.request('DELETE', `/api/documents/${reading.id}`, { token: as(grad) })).status, 403);
  const cv = await m.PortalDocument.findOne({ where: { title: 'My CV' } });
  const file = path.join(process.env.PORTAL_FILES_DIR, '7', cv.stored_name);
  assert.ok(fs.existsSync(file));
  assert.equal((await app.request('DELETE', `/api/documents/${cv.id}`, { token: as(grad) })).status, 200);
  assert.ok(!fs.existsSync(file));
  assert.equal((await app.request('DELETE', `/api/documents/${reading.id}`, { token: admin() })).status, 200);
});
