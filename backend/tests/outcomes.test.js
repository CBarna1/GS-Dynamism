const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { sendOutcomes } = require('../lib/outcomes');
const { approveMentee } = require('../lib/approval');

const NOW = new Date('2027-03-01T10:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
let m;
let c7;
let sent;

/** Fake email functions: record calls; addresses in `failFor` fail. */
const fakeEmail = (failFor = []) => {
  const result = (to) => (failFor.includes(to) ? { success: false, error: 'SMTP down' } : { success: true });
  return {
    sendWelcome: async (to, name, token) => { sent.push({ type: 'welcome', to, token }); return result(to); },
    sendRejection: async (to) => { sent.push({ type: 'rejection', to }); return result(to); },
  };
};

let n = 0;
const applicant = (stage, extra = {}) => {
  n += 1;
  return m.Mentee.create({ first_name: `A${n}`, last_name: 'X', email: `a${n}@x.com`, application_status: 'pending', stage, cohort_id: c7.id, ...extra });
};

beforeEach(async () => {
  m = await freshDb();
  c7 = await m.Cohort.create({ number: 7 });
  sent = [];
});

test('approveMentee: approved, 7-day link, welcome sent', async () => {
  const a = await applicant('accepted');
  const result = await approveMentee(m, a, NOW, { sendWelcome: fakeEmail().sendWelcome });
  assert.deepEqual(result, { success: true });
  await a.reload();
  assert.equal(a.application_status, 'approved');
  assert.equal(new Date(a.verification_token_expires).getTime(), NOW.getTime() + 7 * DAY);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].token, a.verification_token);
});

test('sends outcomes: accepted get the welcome, not accepted the rejection', async () => {
  const yes = await applicant('accepted');
  const no = await applicant('not_accepted');
  await applicant('shortlisted');
  await applicant('documents_submitted');
  const out = await sendOutcomes(m, c7.id, { email: fakeEmail() }, NOW);
  assert.deepEqual(out, { sent: 2, failed: [], undecided: 2, remaining: 0 });
  await yes.reload();
  await no.reload();
  assert.equal(yes.application_status, 'approved');
  assert.equal(no.application_status, 'rejected');
  assert.equal(new Date(yes.outcome_notified_at).getTime(), NOW.getTime());
  assert.deepEqual(sent.map((s) => `${s.type}:${s.to}`).sort(), [`rejection:${no.email}`, `welcome:${yes.email}`]);
});

test('a failed email is reported and retried on the next run only for that person', async () => {
  const ok = await applicant('not_accepted');
  const bad = await applicant('accepted');
  const first = await sendOutcomes(m, c7.id, { email: fakeEmail([bad.email]) }, NOW);
  assert.equal(first.sent, 1);
  assert.deepEqual(first.failed, [{ id: bad.id, name: `${bad.first_name} ${bad.last_name}`, error: 'SMTP down' }]);
  assert.equal((await m.Mentee.findByPk(bad.id)).outcome_notified_at, null);
  sent = [];
  const second = await sendOutcomes(m, c7.id, { email: fakeEmail() }, NOW);
  assert.deepEqual(second, { sent: 1, failed: [], undecided: 0, remaining: 0 });
  assert.deepEqual(sent.map((s) => s.to), [bad.email]);
  assert.ok((await m.Mentee.findByPk(ok.id)).outcome_notified_at);
});

test('double-click: two runs at once send each email once', async () => {
  for (let i = 0; i < 4; i += 1) await applicant(i % 2 ? 'accepted' : 'not_accepted');
  const email = fakeEmail();
  const [a, b] = await Promise.all([
    sendOutcomes(m, c7.id, { email }, NOW),
    sendOutcomes(m, c7.id, { email }, NOW),
  ]);
  assert.equal(a.sent + b.sent, 4);
  assert.equal(sent.length, 4);
  assert.equal(new Set(sent.map((s) => s.to)).size, 4);
});

test('anonymised and other cohorts are untouched', async () => {
  await applicant('accepted', { anonymised_at: NOW });
  const c8 = await m.Cohort.create({ number: 8 });
  await m.Mentee.create({ first_name: 'B', last_name: 'X', email: 'b@x.com', stage: 'accepted', cohort_id: c8.id });
  assert.deepEqual(await sendOutcomes(m, c7.id, { email: fakeEmail() }, NOW), { sent: 0, failed: [], undecided: 0, remaining: 0 });
  assert.equal(sent.length, 0);
});

test('fix: outcomes go out in batches; the rest is reported as remaining', async () => {
  for (let i = 0; i < 5; i += 1) await applicant('not_accepted');
  const first = await sendOutcomes(m, c7.id, { email: fakeEmail(), limit: 2 }, NOW);
  assert.equal(first.sent, 2);
  assert.equal(first.remaining, 3);
  const rest = await sendOutcomes(m, c7.id, { email: fakeEmail(), limit: 10 }, NOW);
  assert.equal(rest.sent, 3);
  assert.equal(rest.remaining, 0);
});

test('fix: a rejection clears any earlier set-password link', async () => {
  const a = await applicant('not_accepted', { verification_token: 'old-link', verification_token_expires: new Date(NOW.getTime() + DAY) });
  await sendOutcomes(m, c7.id, { email: fakeEmail() }, NOW);
  await a.reload();
  assert.equal(a.verification_token, null);
  assert.equal(a.verification_token_expires, null);
});
