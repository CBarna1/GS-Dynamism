const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { CohortError } = require('../lib/cohortService');
const panelists = require('../lib/panelists');
const { scheduleInterview } = require('../lib/interviews');
const stages = require('../lib/applicationStages');

const NOW = new Date('2027-01-25T10:00:00Z');
const T = new Date('2027-02-02T08:00:00Z');
const LINK = 'https://meet.google.com/abc-defg-hij';
let m;
let c7;
let sent;
let failFor;

const send = async (to, subject, html, extra) => {
  sent.push({ to, subject, html, method: extra?.icalEvent?.method, ics: extra?.icalEvent?.content });
  return failFor.includes(to) ? { success: false, error: 'SMTP down' } : { success: true };
};

async function rejects(promise, status, message) {
  await assert.rejects(promise, (err) => {
    assert.ok(err instanceof CohortError, `expected CohortError, got ${err}`);
    assert.equal(err.status, status);
    assert.equal(err.message, message);
    return true;
  });
}

let n = 0;
const applicant = (extra = {}) => {
  n += 1;
  return m.Mentee.create({
    first_name: `Ann${n}`, last_name: 'Banda', email: `ann${n}@x.com`, phone: '0977123456',
    application_status: 'pending', stage: 'documents_submitted', cohort_id: c7.id, ...extra,
  });
};
const schedule = (mentee, over = {}) => scheduleInterview(m, {
  menteeId: mentee.id, startsAt: T, minutes: 45, meetingLink: LINK, panelistIds: [pA.id, pB.id], ...over,
}, NOW, { send });

let pA;
let pB;
let pC;
beforeEach(async () => {
  m = await freshDb();
  c7 = await m.Cohort.create({ number: 7, round2_deadline: new Date('2027-01-20T21:59:00Z') });
  sent = [];
  failFor = [];
  pA = await panelists.addPanelist(m, { name: 'Alice Phiri', email: 'alice@gs.org' });
  pB = await panelists.addPanelist(m, { name: 'Bob Mwale', email: 'bob@gs.org' });
  pC = await panelists.addPanelist(m, { name: 'Cleo Zulu', email: 'cleo@gs.org' });
});

test('panelists: add, list, duplicates, edit, remove keeps history', async () => {
  assert.deepEqual((await panelists.listPanelists(m)).map((p) => p.name), ['Alice Phiri', 'Bob Mwale', 'Cleo Zulu']);
  await rejects(panelists.addPanelist(m, { name: 'Dup', email: 'ALICE@gs.org' }), 409, 'A panelist with this email already exists');
  await rejects(panelists.addPanelist(m, { name: '', email: 'x@y.com' }), 400, "Enter the panelist's name and a valid email");
  await rejects(panelists.addPanelist(m, { name: 'X', email: 'not-an-email' }), 400, "Enter the panelist's name and a valid email");
  await panelists.updatePanelist(m, pC.id, { name: 'Cleo Z', email: 'cleo@gs.org' });
  await rejects(panelists.updatePanelist(m, pC.id, { name: 'Cleo', email: 'bob@gs.org' }), 409, 'A panelist with this email already exists');
  await rejects(panelists.removePanelist(m, 999), 404, 'Panelist not found');

  const a = await applicant();
  await schedule(a);
  await panelists.removePanelist(m, pB.id);
  assert.deepEqual((await panelists.listPanelists(m)).map((p) => p.name), ['Alice Phiri', 'Cleo Z']);
  const row = (await stages.listApplications(m, c7.id)).rows.find((r) => r.id === a.id);
  assert.deepEqual(row.interview.panelists.map((p) => p.name).sort(), ['Alice Phiri', 'Bob Mwale']);
  const b = await applicant();
  await rejects(schedule(b, { panelistIds: [pB.id] }), 400, 'Choose at least one panelist');
});

test('scheduling: stage, invitations to applicant and panel, nothing private for panelists', async () => {
  const a = await applicant();
  const out = await schedule(a);
  assert.deepEqual(out.failed, []);
  await a.reload();
  assert.equal(a.stage, 'interview_scheduled');
  assert.deepEqual(sent.map((s) => s.to).sort(), ['alice@gs.org', a.email, 'bob@gs.org'].sort());
  for (const s of sent) {
    assert.equal(s.method, 'REQUEST');
    assert.ok(s.ics.includes('SEQUENCE:0'));
  }
  for (const s of sent.filter((x) => x.to !== a.email)) {
    assert.ok(s.html.includes('Ann') && s.html.includes('Banda'));
    assert.equal(s.html.includes(a.email), false);
    assert.equal(s.html.includes('0977123456'), false);
  }
  const row = (await stages.listApplications(m, c7.id)).rows.find((r) => r.id === a.id);
  assert.equal(new Date(row.interview.starts_at).toISOString(), T.toISOString());
  assert.equal(row.interview.meeting_link, LINK);
});

test('scheduling refusals', async () => {
  await rejects(schedule(await applicant({ stage: 'applied' })), 409, 'Only applicants who submitted documents can be interviewed');
  await rejects(schedule(await applicant({ stage: 'accepted', outcome_notified_at: NOW })), 409, 'This outcome has already been sent');
  const a = await applicant();
  await rejects(schedule(a, { startsAt: new Date(NOW.getTime() - 60000) }), 400, 'Choose a time in the future');
  await rejects(schedule(a, { meetingLink: 'http://meet.google.com/x' }), 400, 'Enter the meeting link starting with https://');
  await rejects(schedule(a, { meetingLink: 'javascript:alert(1)' }), 400, 'Enter the meeting link starting with https://');
  await rejects(schedule(a, { minutes: 10 }), 400, 'Interview length must be 15 to 180 minutes');
  await rejects(schedule(a, { panelistIds: [] }), 400, 'Choose at least one panelist');
  await c7.update({ ended_at: NOW });
  await rejects(schedule(a), 409, 'Cohort 7 has ended');
  assert.equal(sent.length, 0);
});

test('editing: unchanged sends nothing; time change updates in place and resets reminders; panel swap', async () => {
  const a = await applicant();
  const { interview } = await schedule(a);
  sent = [];
  await schedule(a);
  assert.equal(sent.length, 0, 'nothing changed');

  await m.InterviewReminder.create({ interview_id: interview.id, recipient: 'applicant', kind: '24h', sent_at: NOW });
  const T2 = new Date('2027-02-03T09:00:00Z');
  await schedule(a, { startsAt: T2, panelistIds: [pA.id, pC.id] });
  const by = Object.fromEntries(sent.map((s) => [s.to, s]));
  assert.equal(by[a.email].method, 'REQUEST');
  assert.match(by[a.email].subject, /changed/i);
  assert.ok(by[a.email].ics.includes('SEQUENCE:1'));
  assert.ok(by[a.email].ics.includes('DTSTART:20270203T090000Z'));
  assert.match(by['alice@gs.org'].subject, /changed/i);
  assert.equal(by['bob@gs.org'].method, 'CANCEL');
  assert.equal(by['cleo@gs.org'].method, 'REQUEST');
  assert.doesNotMatch(by['cleo@gs.org'].subject, /changed/i);
  assert.equal(await m.InterviewReminder.count(), 0, 'reminders reset for the new time');
  const uid = (s) => s.ics.split('\r\n').find((l) => l.startsWith('UID:'));
  assert.equal(new Set(sent.map(uid)).size, 1, 'one calendar event');
});

test('a failed email is reported by name; the interview is still saved', async () => {
  const a = await applicant();
  failFor = ['bob@gs.org'];
  const out = await schedule(a);
  assert.deepEqual(out.failed, [{ name: 'Bob Mwale' }]);
  assert.equal(await m.Interview.count({ where: { mentee_id: a.id } }), 1);
});

test('not accepted before the interview cancels it for the panel only', async () => {
  const a = await applicant();
  await schedule(a);
  sent = [];
  const out = await stages.decide(m, { menteeIds: [a.id], outcome: 'not_accepted' }, NOW, { send });
  assert.deepEqual(out, { updated: 1, failed: [] });
  assert.deepEqual(sent.map((s) => s.to).sort(), ['alice@gs.org', 'bob@gs.org']);
  assert.ok(sent.every((s) => s.method === 'CANCEL'));
  const iv = await m.Interview.findOne({ where: { mentee_id: a.id } });
  assert.ok(iv.cancelled_at);
  assert.equal((await m.Mentee.findByPk(a.id)).stage, 'not_accepted');
});

test('accept only after an interview', async () => {
  const d = await applicant();
  await rejects(stages.decide(m, { menteeIds: [d.id], outcome: 'accepted' }, NOW, { send }), 409, 'Only interviewed applicants can be accepted');
  await schedule(d);
  assert.deepEqual(await stages.decide(m, { menteeIds: [d.id], outcome: 'accepted' }, NOW, { send }), { updated: 1, failed: [] });
  // Not accepted before the interview (cancelled): cannot be flipped to accepted without a new interview
  const e = await applicant();
  await schedule(e);
  await stages.decide(m, { menteeIds: [e.id], outcome: 'not_accepted' }, NOW, { send });
  await rejects(stages.decide(m, { menteeIds: [e.id], outcome: 'accepted' }, NOW, { send }), 409, 'Only interviewed applicants can be accepted');
});

test('move back from Interview cancels it, applicant told; rescheduling re-invites', async () => {
  const a = await applicant();
  await schedule(a);
  sent = [];
  const out = await stages.moveBack(m, { menteeId: a.id }, NOW, { send });
  assert.deepEqual(out, { stage: 'documents_submitted', failed: [] });
  assert.deepEqual(sent.map((s) => s.to).sort(), ['alice@gs.org', a.email, 'bob@gs.org'].sort());
  assert.ok(sent.every((s) => s.method === 'CANCEL'));
  sent = [];
  await schedule(a);
  assert.ok(sent.every((s) => s.method === 'REQUEST' && s.ics.includes('SEQUENCE:2')));
  assert.equal((await m.Interview.findOne({ where: { mentee_id: a.id } })).cancelled_at, null);
  // decided with a live interview → back to Interview
  await stages.decide(m, { menteeIds: [a.id], outcome: 'accepted' }, NOW, { send });
  assert.equal((await stages.moveBack(m, { menteeId: a.id }, NOW, { send })).stage, 'interview_scheduled');
});

test('fix: editing keeps a panelist who was removed from the list (no surprise cancellation)', async () => {
  const a = await applicant();
  await schedule(a);
  await panelists.removePanelist(m, pB.id);
  sent = [];
  const out = await schedule(a, { startsAt: new Date('2027-02-03T09:00:00Z') });
  assert.deepEqual(out.failed, []);
  const bob = sent.find((s) => s.to === 'bob@gs.org');
  assert.equal(bob.method, 'REQUEST');
  assert.match(bob.subject, /changed/i);
  // still cannot be added to a new interview
  await rejects(schedule(await applicant(), { panelistIds: [pB.id] }), 400, 'Choose at least one panelist');
});
