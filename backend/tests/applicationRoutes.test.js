const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'round2-routes-'));
process.env.ROUND2_DIR = DIR;

const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');
const emailService = require('../services/emailService');

let app;
let m;
let c7;
let mails;
const admin = () => tokenFor({ id: 1, role: 'admin' });
const failing = new Set();

before(async () => {
  m = await freshDb();
  // Fake mail: record, and fail for addresses in `failing`
  const fake = (type) => async (to, ...rest) => {
    mails.push({ type, to, rest });
    return failing.has(to) ? { success: false, error: 'SMTP down' } : { success: true };
  };
  emailService.sendShortlistEmail = fake('shortlist');
  emailService.sendWelcomeEmail = fake('welcome');
  emailService.sendRejectionEmail = fake('rejection');
  emailService.sendEmail = async (to, subject, html, extra) => {
    mails.push({ type: 'interview', to, subject, icalEvent: extra?.icalEvent });
    return failing.has(to) ? { success: false, error: 'SMTP down' } : { success: true };
  };
  app = await startApp((a) => {
    a.use('/api/applications', require('../routes/applications'));
    a.use('/api/cohorts', require('../routes/cohorts'));
  });
});
after(() => {
  app.close();
  fs.rmSync(DIR, { recursive: true, force: true });
});
beforeEach(async () => {
  mails = [];
  failing.clear();
  await m.Round2Document.destroy({ where: {} });
  await m.Mentee.destroy({ where: {} });
  await m.Cohort.destroy({ where: {} });
  c7 = await m.Cohort.create({ number: 7 });
});

let n = 0;
const applicant = (extra = {}) => {
  n += 1;
  return m.Mentee.create({ first_name: `Ann${n}`, last_name: 'Lee', email: `ann${n}@x.com`, application_status: 'pending', stage: 'applied', cohort_id: c7.id, ...extra });
};

test('every route needs an admin', async () => {
  for (const [method, url] of [['GET', `/api/applications?cohort_id=1`], ['POST', '/api/applications/shortlist'], ['POST', '/api/applications/resend-link'],
    ['POST', '/api/applications/decide'], ['POST', '/api/applications/1/move-back'], ['POST', '/api/applications/send-outcomes'],
    ['GET', '/api/applications/documents/1'], ['PUT', '/api/cohorts/1/round2-deadline'],
    ['GET', '/api/applications/panelists'], ['POST', '/api/applications/panelists'], ['PUT', '/api/applications/panelists/1'],
    ['DELETE', '/api/applications/panelists/1'], ['POST', '/api/applications/1/interview']]) {
    assert.equal((await app.request(method, url)).status, 401, `${method} ${url}`);
    assert.equal((await app.request(method, url, { token: tokenFor({ id: 2, role: 'mentor' }) })).status, 403, `${method} ${url} as mentor`);
  }
});

test('deadline, then shortlist: one email each with a working link; failures named', async () => {
  const res = await app.request('PUT', `/api/cohorts/${c7.id}/round2-deadline`, { token: admin(), body: { deadline: '2027-02-01T21:59:00.000Z' } });
  assert.equal(res.status, 200);
  const a = await applicant();
  const b = await applicant();
  failing.add(b.email);
  const out = await app.request('POST', '/api/applications/shortlist', { token: admin(), body: { mentee_ids: [a.id, b.id] } });
  assert.equal(out.status, 200);
  assert.equal(out.json.data.shortlisted, 2);
  assert.deepEqual(out.json.data.failed, [{ id: b.id, name: `${b.first_name} ${b.last_name}` }]);
  assert.equal(mails.length, 2);
  const [, , link] = [mails[0].to, null, mails[0].rest[1]];
  assert.match(link, /\/round-2\/[0-9a-f]{64}$/);
  assert.equal((await m.Mentee.findByPk(b.id)).stage, 'shortlisted', 'stage changes even if the email failed');
  const status = await app.request('GET', `/api/applications?cohort_id=${c7.id}`, { token: admin() });
  assert.equal(status.json.data.counts.shortlisted, 2);
});

test('decide, send outcomes', async () => {
  const a = await applicant({ stage: 'interview_scheduled' });
  await m.Interview.create({ mentee_id: a.id, starts_at: new Date('2027-01-01T08:00:00Z'), meeting_link: 'https://x.com', invited_at: new Date('2026-12-20T08:00:00Z') });
  assert.equal((await app.request('POST', '/api/applications/decide', { token: admin(), body: { mentee_ids: [a.id], outcome: 'accepted' } })).status, 200);
  const out = await app.request('POST', '/api/applications/send-outcomes', { token: admin(), body: { cohort_id: c7.id } });
  assert.deepEqual(out.json.data, { sent: 1, failed: [], undecided: 0, remaining: 0 });
  assert.equal(mails[0].type, 'welcome');
  const back = await app.request('POST', `/api/applications/${a.id}/move-back`, { token: admin() });
  assert.equal(back.status, 409);
});

test('document download: admin only, attachment, safe filename', async () => {
  const a = await applicant({ stage: 'shortlisted' });
  fs.mkdirSync(path.join(DIR, '7'), { recursive: true });
  fs.writeFileSync(path.join(DIR, '7', 'stored.pdf'), Buffer.from('%PDF-1.4 hello'));
  const doc = await m.Round2Document.create({ mentee_id: a.id, kind: 'cv', stored_name: 'stored.pdf', original_name: 'my "cv"\r\n.pdf', mime: 'application/pdf', size: 14 });
  const res = await app.request('GET', `/api/applications/documents/${doc.id}`, { token: admin() });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/pdf/);
  assert.equal(res.headers.get('content-disposition'), 'attachment; filename="my _cv___.pdf"');
  assert.equal(res.text, '%PDF-1.4 hello');
  assert.equal((await app.request('GET', '/api/applications/documents/9999', { token: admin() })).status, 404);
});

test('fix: at most 10 applicants per shortlist request', async () => {
  await c7.update({ round2_deadline: new Date('2099-01-01T00:00:00Z') });
  const ids = [];
  for (let i = 0; i < 21; i += 1) ids.push((await applicant()).id);
  const res = await app.request('POST', '/api/applications/shortlist', { token: admin(), body: { mentee_ids: ids } });
  assert.equal(res.status, 400);
  assert.equal(res.json.message, 'Select at most 10 applicants at a time');
  assert.equal(mails.length, 0);
});

test('panelists CRUD and scheduling an interview through the API', async () => {
  await m.Panelist.destroy({ where: {} });
  const add = await app.request('POST', '/api/applications/panelists', { token: admin(), body: { name: 'Alice Phiri', email: 'alice@gs.org' } });
  assert.equal(add.status, 200);
  const id = add.json.data.id;
  assert.equal((await app.request('POST', '/api/applications/panelists', { token: admin(), body: { name: 'A', email: 'alice@gs.org' } })).status, 409);
  assert.equal((await app.request('PUT', `/api/applications/panelists/${id}`, { token: admin(), body: { name: 'Alice P', email: 'alice@gs.org' } })).status, 200);
  const list = await app.request('GET', '/api/applications/panelists', { token: admin() });
  assert.deepEqual(list.json.data.map((p) => p.name), ['Alice P']);

  const a = await applicant({ stage: 'documents_submitted' });
  const body = { starts_at: '2099-02-01T08:00:00.000Z', duration_minutes: 45, meeting_link: 'https://meet.google.com/x', panelist_ids: [id] };
  const bad = await app.request('POST', `/api/applications/${a.id}/interview`, { token: admin(), body: { ...body, meeting_link: 'http://x' } });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.message, 'Enter the meeting link starting with https://');
  const ok = await app.request('POST', `/api/applications/${a.id}/interview`, { token: admin(), body });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.json.data.failed, []);
  assert.equal((await m.Mentee.findByPk(a.id)).stage, 'interview_scheduled');
  assert.equal(mails.length, 2);
  assert.ok(mails.every((x) => x.icalEvent?.method === 'REQUEST'));
  const listed = await app.request('GET', `/api/applications?cohort_id=${c7.id}`, { token: admin() });
  assert.equal(listed.json.data.counts.interview_scheduled, 1);
  assert.equal(listed.json.data.rows[0].interview.panelists[0].name, 'Alice P');

  assert.equal((await app.request('DELETE', `/api/applications/panelists/${id}`, { token: admin() })).status, 200);
  assert.deepEqual((await app.request('GET', '/api/applications/panelists', { token: admin() })).json.data, []);
});

test('fix: decide takes at most 10 applicants per request (it can email panels)', async () => {
  const ids = [];
  for (let i = 0; i < 11; i += 1) ids.push((await applicant()).id);
  const res = await app.request('POST', '/api/applications/decide', { token: admin(), body: { mentee_ids: ids, outcome: 'not_accepted' } });
  assert.equal(res.status, 400);
  assert.equal(res.json.message, 'Select at most 10 applicants at a time');
});
