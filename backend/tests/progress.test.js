const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');

let app;
let m;
let tom; // mentor paired with grace
let ann; // mentor with no mentees
let tomUser;
let annUser;
let grace;
let john; // not paired with tom
let supUser;

const admin = () => tokenFor({ id: 1, role: 'admin' });
const mentorToken = (u) => tokenFor({ id: u.id, role: 'mentor' });
const menteeToken = (x) => tokenFor({ id: x.id, role: 'mentee' });

before(async () => {
  m = await freshDb();
  tomUser = await m.User.create({ first_name: 'Tom', last_name: 'Banda', email: 'tom@x.com', password_hash: 'x', role: 'mentor' });
  tom = await m.Mentor.create({ user_id: tomUser.id, status: 'active' });
  annUser = await m.User.create({ first_name: 'Ann', last_name: 'Mwale', email: 'ann@x.com', password_hash: 'x', role: 'mentor' });
  ann = await m.Mentor.create({ user_id: annUser.id, status: 'active' });
  supUser = await m.User.create({ first_name: 'Sue', last_name: 'S', email: 'sue@x.com', password_hash: 'x', role: 'supervisor' });
  grace = await m.Mentee.create({ first_name: 'Grace', last_name: 'Phiri', email: 'g@x.com', application_status: 'active', applicant_status: 'graduand', supervisor_id: supUser.id });
  john = await m.Mentee.create({ first_name: 'John', last_name: 'Tembo', email: 'j@x.com', application_status: 'active', applicant_status: 'graduand' });
  await m.Match.create({ mentor_id: tom.id, mentee_id: grace.id, match_date: '2026-12-01', status: 'active' });
  await m.Match.create({ mentor_id: ann.id, mentee_id: john.id, match_date: '2026-12-01', status: 'active' });
  app = await startApp((a) => {
    a.use('/api/progress', require('../routes/progress'));
    a.use('/api/supervisors', require('../routes/supervisors'));
  });
});
after(() => app.close());

let tomNoteId;

test("a mentor adds a note for their own mentee, saved under the mentor's profile", async () => {
  const res = await app.request('POST', '/api/progress', {
    token: mentorToken(tomUser),
    body: { mentee_id: grace.id, description: 'Set goals', status: 'on_track', notes: 'Good start', mentor_id: ann.id },
  });
  assert.equal(res.status, 201);
  assert.equal(res.json.data.mentor_id, tom.id, 'the mentor cannot post as someone else');
  assert.equal(res.json.data.mentor_name, 'Tom Banda');
  assert.equal(res.json.data.mentee_name, 'Grace Phiri');
  assert.match(res.json.data.entry_date, /^\d{4}-\d{2}-\d{2}$/, 'the date defaults to today');
  tomNoteId = res.json.data.id;
});

test("a mentor cannot add notes for someone else's mentee", async () => {
  const res = await app.request('POST', '/api/progress', { token: mentorToken(tomUser), body: { mentee_id: john.id, description: 'x' } });
  assert.equal(res.status, 403);
  assert.equal(res.json.message, 'You can only add notes for your own mentees');
});

test('notes need a description and a valid status', async () => {
  const noText = await app.request('POST', '/api/progress', { token: mentorToken(tomUser), body: { mentee_id: grace.id, description: '  ' } });
  assert.equal(noText.status, 400);
  assert.equal(noText.json.message, 'Describe the progress');
  const badStatus = await app.request('POST', '/api/progress', { token: mentorToken(tomUser), body: { mentee_id: grace.id, description: 'x', status: 'great' } });
  assert.equal(badStatus.status, 400);
  assert.equal(badStatus.json.message, 'Choose a valid status');
});

test('an admin note is saved under the mentor the admin picks', async () => {
  const noMentor = await app.request('POST', '/api/progress', { token: admin(), body: { mentee_id: john.id, description: 'x' } });
  assert.equal(noMentor.status, 400);
  assert.equal(noMentor.json.message, 'Choose a mentor');
  const res = await app.request('POST', '/api/progress', {
    token: admin(),
    body: { mentee_id: john.id, mentor_id: ann.id, description: 'Missed a session', status: 'needs_attention', entry_date: '2026-12-20' },
  });
  assert.equal(res.status, 201);
  assert.equal(res.json.data.mentor_id, ann.id);
  assert.equal(res.json.data.mentor_name, 'Ann Mwale');
  const list = await app.request('GET', '/api/progress', { token: admin() });
  assert.equal(list.status, 200);
  assert.deepEqual(list.json.data.map((e) => e.mentee_name).sort(), ['Grace Phiri', 'John Tembo']);
});

test('mentees, mentors and supervisors only read notes they are entitled to', async () => {
  const read = (token, mentee) => app.request('GET', `/api/progress/mentee/${mentee.id}`, { token });
  assert.equal((await read(menteeToken(grace), grace)).status, 200);
  assert.equal((await read(menteeToken(grace), john)).status, 403);
  assert.equal((await read(mentorToken(tomUser), grace)).json.data.length, 1);
  assert.equal((await read(mentorToken(tomUser), john)).status, 403);
  assert.equal((await read(tokenFor({ id: supUser.id, role: 'supervisor' }), grace)).status, 200);
  assert.equal((await read(tokenFor({ id: supUser.id, role: 'supervisor' }), john)).status, 403);
  assert.equal((await read(admin(), john)).status, 200);
  assert.equal((await app.request('GET', '/api/progress', { token: mentorToken(tomUser) })).status, 403);
});

test('mentees cannot write notes, and mentors only change their own', async () => {
  const menteePost = await app.request('POST', '/api/progress', { token: menteeToken(grace), body: { mentee_id: grace.id, mentor_id: tom.id, description: 'I am great' } });
  assert.equal(menteePost.status, 403);
  const menteeEdit = await app.request('PUT', `/api/progress/${tomNoteId}`, { token: menteeToken(grace), body: { status: 'milestone_completed' } });
  assert.equal(menteeEdit.status, 403);

  const annEdit = await app.request('PUT', `/api/progress/${tomNoteId}`, { token: mentorToken(annUser), body: { description: 'hacked' } });
  assert.equal(annEdit.status, 403);
  const annDelete = await app.request('DELETE', `/api/progress/${tomNoteId}`, { token: mentorToken(annUser) });
  assert.equal(annDelete.status, 403);

  const edit = await app.request('PUT', `/api/progress/${tomNoteId}`, { token: mentorToken(tomUser), body: { description: 'Set three goals', status: 'milestone_completed', mentee_id: john.id, mentor_id: ann.id } });
  assert.equal(edit.status, 200);
  assert.equal(edit.json.data.description, 'Set three goals');
  assert.equal(edit.json.data.status, 'milestone_completed');
  assert.equal(edit.json.data.mentee_id, grace.id, 'the mentee and mentor of a note do not change');
  assert.equal(edit.json.data.mentor_id, tom.id);
});

test("a supervisor's dashboard shows each mentee's latest notes", async () => {
  const res = await app.request('GET', '/api/supervisors/me', { token: tokenFor({ id: supUser.id, role: 'supervisor' }) });
  assert.equal(res.status, 200);
  const g = res.json.data.mentees.find((x) => x.id === grace.id);
  assert.deepEqual(g.recent_progress.map((e) => e.description), ['Set three goals']);
  assert.equal(g.recent_progress[0].mentor_name, 'Tom Banda');
});

test('mentors delete their own notes and admins delete any', async () => {
  assert.equal((await app.request('DELETE', `/api/progress/${tomNoteId}`, { token: mentorToken(tomUser) })).status, 200);
  const list = await app.request('GET', '/api/progress', { token: admin() });
  assert.equal(list.json.data.length, 1);
  assert.equal((await app.request('DELETE', `/api/progress/${list.json.data[0].id}`, { token: admin() })).status, 200);
  assert.equal((await app.request('DELETE', '/api/progress/99999', { token: admin() })).status, 404);
  assert.equal(await m.ProgressEntry.count(), 0);
});
