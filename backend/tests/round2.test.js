const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'round2-'));
process.env.ROUND2_DIR = DIR;

const { freshDb } = require('./helpers/testDb');
const { startApp } = require('./helpers/http');
const { hashToken } = require('../lib/applicationStages');
const round2 = require('../lib/round2');
const { CohortError } = require('../lib/cohortService');

const DEADLINE = new Date('2027-02-01T21:59:00Z');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n');
const DOCX = Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
const DOC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1]);
const EXE = Buffer.from('MZ\x90\x00 this is not a pdf');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);

let m;
let app;
let c7;
let mentee;
const TOKEN = 'a'.repeat(64);

before(async () => {
  m = await freshDb();
  app = await startApp((a) => {
    a.use('/uploads', express.static(path.join(__dirname, '..', 'public', 'uploads')));
    a.use('/api/round2', require('../routes/round2'));
  });
});
after(() => {
  app.close();
  fs.rmSync(DIR, { recursive: true, force: true });
});

beforeEach(async () => {
  for (const entry of fs.readdirSync(DIR)) fs.rmSync(path.join(DIR, entry), { recursive: true, force: true });
  await m.Round2Document.destroy({ where: {} });
  await m.Mentee.destroy({ where: {} });
  await m.Cohort.destroy({ where: {} });
  // Far-future deadline for route tests; deadline edges are tested on the library with a fixed clock
  c7 = await m.Cohort.create({ number: 7, round2_deadline: new Date('2099-01-01T00:00:00Z') });
  mentee = await m.Mentee.create({ first_name: 'Jane', last_name: 'Doe', email: 'jane@x.com', cohort_id: c7.id, stage: 'shortlisted', round2_token_hash: hashToken(TOKEN) });
});

const upload = (kind, name, bytes, token = TOKEN) => app.request('POST', `/api/round2/${token}/${kind}`, { file: { name, bytes } });
const filesOnDisk = () => (fs.existsSync(path.join(DIR, '7')) ? fs.readdirSync(path.join(DIR, '7')) : []);

test('status: unknown link and valid link', async () => {
  const bad = await app.request('GET', `/api/round2/${'b'.repeat(64)}`);
  assert.equal(bad.status, 404);
  assert.equal(bad.json.message, 'This link is not valid');
  const ok = await app.request('GET', `/api/round2/${TOKEN}`);
  assert.equal(ok.status, 200);
  assert.equal(ok.json.data.first_name, 'Jane');
  assert.equal(ok.json.data.cohort_number, 7);
  assert.equal(ok.json.data.open, true);
  assert.deepEqual(ok.json.data.documents, { cv: null, ps: null });
  assert.equal('last_name' in ok.json.data, false);
});

test('upload a CV: stored privately under a random name', async () => {
  const res = await upload('cv', 'cv.pdf', PDF);
  assert.equal(res.status, 200);
  const files = filesOnDisk();
  assert.equal(files.length, 1);
  assert.doesNotMatch(files[0], /cv/);
  assert.match(files[0], /\.pdf$/);
  const row = await m.Round2Document.findOne({ where: { mentee_id: mentee.id, kind: 'cv' } });
  assert.equal(row.original_name, 'cv.pdf');
  assert.equal(row.mime, 'application/pdf');
  assert.ok(fs.readFileSync(path.join(DIR, '7', row.stored_name)).equals(PDF));
});

test('re-upload replaces the old file', async () => {
  await upload('cv', 'cv.pdf', PDF);
  await upload('cv', 'cv-v2.docx', DOCX);
  assert.equal(await m.Round2Document.count({ where: { mentee_id: mentee.id } }), 1);
  assert.equal(filesOnDisk().length, 1);
  assert.match(filesOnDisk()[0], /\.docx$/);
});

test('CV and PS together move the applicant to Documents submitted', async () => {
  await upload('cv', 'cv.pdf', PDF);
  assert.equal((await m.Mentee.findByPk(mentee.id)).stage, 'shortlisted');
  await upload('ps', 'statement.doc', DOC);
  assert.equal((await m.Mentee.findByPk(mentee.id)).stage, 'documents_submitted');
  const status = await app.request('GET', `/api/round2/${TOKEN}`);
  assert.equal(status.json.data.documents.ps.original_name, 'statement.doc');
});

test('disguised and wrong file types are refused and nothing is written', async () => {
  for (const [name, bytes] of [['evil.pdf', EXE], ['photo.docx', PNG], ['cv.txt', Buffer.from('hello')], ['cv', PDF]]) {
    const res = await upload('cv', name, bytes);
    assert.equal(res.status, 400, name);
    assert.equal(res.json.message, 'Upload a PDF or Word document');
  }
  assert.equal(filesOnDisk().length, 0);
  assert.equal(await m.Round2Document.count(), 0);
});

test('files over 5 MB are refused', async () => {
  const big = Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024 + 1 - PDF.length)]);
  const res = await upload('cv', 'big.pdf', big);
  assert.equal(res.status, 400);
  assert.equal(res.json.message, 'Files must be 5 MB or smaller');
  assert.equal(filesOnDisk().length, 0);
});

test('a missing file and an unknown kind', async () => {
  const none = await app.request('POST', `/api/round2/${TOKEN}/cv`, { body: {} });
  assert.equal(none.status, 400);
  assert.equal(none.json.message, 'Choose a file to upload');
  assert.equal((await upload('photo', 'cv.pdf', PDF)).status, 404);
});

test('hostile filenames never leave the cohort folder', async () => {
  const res = await upload('cv', '../../etc/passwd.pdf', PDF);
  assert.equal(res.status, 200);
  assert.equal(filesOnDisk().length, 1);
  const row = await m.Round2Document.findOne({ where: { mentee_id: mentee.id } });
  assert.equal(path.dirname(path.resolve(DIR, '7', row.stored_name)), path.resolve(DIR, '7'));
});

test('uploaded files are not reachable through /uploads', async () => {
  await upload('cv', 'cv.pdf', PDF);
  const [stored] = filesOnDisk();
  assert.equal((await app.request('GET', `/uploads/${stored}`)).status, 404);
  assert.equal((await app.request('GET', `/uploads/round2/7/${stored}`)).status, 404);
});

test('deadline is exclusive; decided applicants are closed', async () => {
  await c7.update({ round2_deadline: DEADLINE });
  const save = (now) => round2.saveDocument(m, { token: TOKEN, kind: 'cv', buffer: PDF, originalName: 'cv.pdf' }, now);
  const closed = (err) => err instanceof CohortError && err.status === 409 && err.message === 'Round 2 is closed';
  await save(new Date(DEADLINE.getTime() - 1000));
  await assert.rejects(save(DEADLINE), closed);
  assert.equal((await round2.round2Status(m, TOKEN, DEADLINE)).open, false);

  await c7.update({ round2_deadline: new Date('2099-01-01T00:00:00Z') });
  await mentee.update({ stage: 'not_accepted' });
  await assert.rejects(save(new Date()), closed);
});

test('fix: an invalid link is refused before the body is read (no memory use)', async () => {
  const big = Buffer.concat([PDF, Buffer.alloc(6 * 1024 * 1024)]);
  const res = await upload('cv', 'big.pdf', big, 'b'.repeat(64));
  assert.equal(res.status, 404);
  assert.equal(res.json.message, 'This link is not valid');
  await mentee.update({ stage: 'not_accepted' });
  const closed = await upload('cv', 'big.pdf', big);
  assert.equal(closed.status, 409);
  assert.equal(closed.json.message, 'Round 2 is closed');
});

test('uploads stop when the server is nearly full, and nothing is written', async () => {
  const files = () => fs.readdirSync(DIR, { recursive: true }).length;
  const before = files();
  process.env.UPLOAD_MIN_FREE_MB = String(1024 * 1024 * 1024);
  try {
    const res = await upload('cv', 'cv.pdf', PDF);
    assert.equal(res.status, 507);
    assert.equal(res.json.message, 'Uploads are paused because the server is almost full. Please let the Guiding Stars team know.');
    assert.equal(files(), before);
  } finally {
    delete process.env.UPLOAD_MIN_FREE_MB;
  }
});
