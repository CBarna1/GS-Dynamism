const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { runReminders, startReminderJob } = require('../lib/reminders');
const { scheduleInterview } = require('../lib/interviews');

const T = new Date('2027-02-02T08:00:00Z');
const H = 60 * 60 * 1000;
const MIN = 60 * 1000;
const at = (ms) => new Date(T.getTime() + ms);
let m;
let mentee;
let panelist;
let interview;
let sent;
let failFor;

const send = async (to, subject, html, extra) => {
  sent.push({ to, subject, method: extra?.icalEvent?.method, ics: extra?.icalEvent?.content });
  return failFor.includes(to) ? { success: false, error: 'SMTP down' } : { success: true };
};
const run = (now) => runReminders(m, now, { send });

beforeEach(async () => {
  m = await freshDb();
  const c7 = await m.Cohort.create({ number: 7 });
  mentee = await m.Mentee.create({ first_name: 'Ann', last_name: 'Banda', email: 'ann@x.com', application_status: 'pending', stage: 'interview_scheduled', cohort_id: c7.id });
  panelist = await m.Panelist.create({ name: 'Alice Phiri', email: 'alice@gs.org' });
  interview = await m.Interview.create({ mentee_id: mentee.id, starts_at: T, duration_minutes: 45, meeting_link: 'https://meet.google.com/x', invited_at: new Date('2027-01-25T10:00:00Z') });
  await m.InterviewPanelist.create({ interview_id: interview.id, panelist_id: panelist.id });
  sent = [];
  failFor = [];
});

test('24h reminder to applicant and panel, once, even across runs/restarts', async () => {
  const out = await run(at(-24 * H + MIN));
  assert.equal(out.sent, 2);
  assert.deepEqual(sent.map((s) => s.to).sort(), ['alice@gs.org', 'ann@x.com']);
  assert.ok(sent.every((s) => /tomorrow/i.test(s.subject)));
  assert.equal(await m.InterviewReminder.count({ where: { kind: '24h' } }), 2);
  sent = [];
  assert.equal((await run(at(-24 * H + 6 * MIN))).sent, 0);
  assert.equal(sent.length, 0);
});

test('not yet due; window passed is skipped; 1h reminder', async () => {
  assert.equal((await run(at(-24 * H - MIN))).sent, 0);
  const late = await run(at(-21 * H));
  assert.equal(late.sent, 0);
  assert.ok(late.skipped > 0);
  const one = await run(at(-1 * H + 5 * MIN));
  assert.equal(one.sent, 2);
  assert.ok(sent.every((s) => /1 hour/i.test(s.subject)));
  sent = [];
  assert.equal((await run(at(-1 * H + 21 * MIN))).sent, 0, '1h window is 20 minutes');
});

test('a failed send is retried next run for that person only', async () => {
  failFor = ['alice@gs.org'];
  const first = await run(at(-24 * H + MIN));
  assert.equal(first.sent, 1);
  assert.equal(first.failed, 1);
  failFor = [];
  sent = [];
  assert.equal((await run(at(-24 * H + 6 * MIN))).sent, 1);
  assert.deepEqual(sent.map((s) => s.to), ['alice@gs.org']);
});

test('booked less than 24h ahead: no 24h reminder, 1h still goes', async () => {
  await interview.update({ invited_at: at(-23 * H) });
  assert.equal((await run(at(-23 * H + MIN))).sent, 0);
  assert.equal((await run(at(-1 * H + MIN))).sent, 2);
});

test('rescheduled after the 24h reminder: reminders follow the new time only', async () => {
  await run(at(-24 * H + MIN));
  const T2 = new Date(T.getTime() + 48 * H);
  await mentee.update({ stage: 'documents_submitted' }); // scheduleInterview edits from either stage
  await scheduleInterview(m, { menteeId: mentee.id, startsAt: T2, minutes: 45, meetingLink: 'https://meet.google.com/x', panelistIds: [panelist.id] }, at(-23 * H), { send });
  sent = [];
  assert.equal((await run(at(-1 * H + MIN))).sent, 0, 'nothing for the old time');
  assert.equal((await run(new Date(T2.getTime() - 24 * H + MIN))).sent, 2);
  assert.ok(sent.every((s) => /tomorrow/i.test(s.subject)));
});

test('no reminders for cancelled interviews or decided applicants', async () => {
  await interview.update({ cancelled_at: new Date('2027-01-30T10:00:00Z') });
  assert.equal((await run(at(-24 * H + MIN))).sent, 0);
  await interview.update({ cancelled_at: null });
  await mentee.update({ stage: 'not_accepted' });
  assert.equal((await run(at(-24 * H + MIN))).sent, 0);
});

test('the job runs repeatedly and stops', async () => {
  let calls = 0;
  const stop = startReminderJob(m, { intervalMs: 20, run: async () => { calls += 1; } });
  await new Promise((r) => setTimeout(r, 90));
  stop();
  const seen = calls;
  assert.ok(seen >= 2, `ran ${seen} times`);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(calls, seen);
});

test('fix: accepted before the interview still gets reminders', async () => {
  await mentee.update({ stage: 'accepted' });
  assert.equal((await run(at(-24 * H + MIN))).sent, 2);
});
