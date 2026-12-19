const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const stages = require('../lib/applicationStages');
const { setRound2Deadline, CohortError } = require('../lib/cohortService');

const NOW = new Date('2027-01-20T10:00:00Z');
let m;
let c7;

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
  return m.Mentee.create({ first_name: `A${n}`, last_name: 'X', email: `a${n}@x.com`, application_status: 'pending', stage: 'applied', cohort_id: c7.id, ...extra });
};
const docs = async (mentee, kinds = ['cv', 'ps']) => {
  for (const kind of kinds) {
    await m.Round2Document.create({ mentee_id: mentee.id, kind, stored_name: `${mentee.id}-${kind}.pdf`, original_name: `${kind}.pdf`, mime: 'application/pdf', size: 10 });
  }
};

beforeEach(async () => {
  m = await freshDb();
  c7 = await m.Cohort.create({ number: 7, round2_deadline: new Date('2027-02-01T21:59:00Z') });
});

test('shortlist needs a Round 2 deadline', async () => {
  await c7.update({ round2_deadline: null });
  const a = await applicant();
  await rejects(stages.shortlist(m, { menteeIds: [a.id] }, NOW), 409, 'Set the Round 2 deadline for Cohort 7 first');
});

test('shortlist only from Applied', async () => {
  const a = await applicant({ stage: 'shortlisted' });
  await rejects(stages.shortlist(m, { menteeIds: [a.id] }, NOW), 409, 'Only applicants at the Applied stage can be shortlisted');
});

test('shortlist issues a token per applicant and stores only its hash', async () => {
  const a = await applicant();
  const b = await applicant();
  const result = await stages.shortlist(m, { menteeIds: [a.id, b.id] }, NOW);
  assert.equal(result.length, 2);
  for (const { mentee, token } of result) {
    assert.match(token, /^[0-9a-f]{64}$/);
    const row = await m.Mentee.findByPk(mentee.id);
    assert.equal(row.stage, 'shortlisted');
    assert.equal(row.round2_token_hash, stages.hashToken(token));
    assert.notEqual(row.round2_token_hash, token);
  }
});

test('resending issues a new token and the old one stops matching', async () => {
  const a = await applicant();
  const [{ token: first }] = await stages.shortlist(m, { menteeIds: [a.id] }, NOW);
  const [{ token: second }] = await stages.shortlist(m, { menteeIds: [a.id], regenerate: true }, NOW);
  assert.notEqual(first, second);
  const row = await m.Mentee.findByPk(a.id);
  assert.equal(row.round2_token_hash, stages.hashToken(second));
  assert.notEqual(row.round2_token_hash, stages.hashToken(first));
});

test('decide: not accepted from any undecided stage; accepted only after an interview', async () => {
  const applied = await applicant();
  const shortlisted = await applicant({ stage: 'shortlisted' });
  const submitted = await applicant({ stage: 'interview_scheduled' });
  await m.Interview.create({ mentee_id: submitted.id, starts_at: NOW, meeting_link: 'https://x.com', invited_at: NOW });
  await rejects(stages.decide(m, { menteeIds: [shortlisted.id], outcome: 'accepted' }), 409, 'Only interviewed applicants can be accepted');
  assert.deepEqual(await stages.decide(m, { menteeIds: [applied.id, shortlisted.id], outcome: 'not_accepted' }), { updated: 2, failed: [] });
  assert.deepEqual(await stages.decide(m, { menteeIds: [submitted.id], outcome: 'accepted' }), { updated: 1, failed: [] });
  await submitted.reload();
  assert.equal(submitted.stage, 'accepted');
  assert.equal(submitted.application_status, 'pending', 'held until outcomes are sent');
  await rejects(stages.decide(m, { menteeIds: [submitted.id], outcome: 'maybe' }), 400, 'Unknown outcome');
});

test('a decision can change until its outcome is sent', async () => {
  const a = await applicant({ stage: 'accepted' });
  assert.deepEqual(await stages.decide(m, { menteeIds: [a.id], outcome: 'not_accepted' }), { updated: 1, failed: [] });
  await a.update({ outcome_notified_at: NOW });
  await rejects(stages.decide(m, { menteeIds: [a.id], outcome: 'accepted' }), 409, 'This outcome has already been sent');
});

test('move back', async () => {
  const s = await applicant({ stage: 'shortlisted', round2_token_hash: 'h' });
  assert.deepEqual(await stages.moveBack(m, { menteeId: s.id }), { stage: 'applied', failed: [] });
  assert.equal((await m.Mentee.findByPk(s.id)).round2_token_hash, null);

  const d = await applicant({ stage: 'documents_submitted', round2_token_hash: 'h' });
  assert.deepEqual(await stages.moveBack(m, { menteeId: d.id }), { stage: 'shortlisted', failed: [] });

  const withDocs = await applicant({ stage: 'accepted', round2_token_hash: 'h' });
  await docs(withDocs);
  assert.deepEqual(await stages.moveBack(m, { menteeId: withDocs.id }), { stage: 'documents_submitted', failed: [] });
  const tokenOnly = await applicant({ stage: 'not_accepted', round2_token_hash: 'h' });
  assert.deepEqual(await stages.moveBack(m, { menteeId: tokenOnly.id }), { stage: 'shortlisted', failed: [] });
  const neither = await applicant({ stage: 'not_accepted', failed: [] });
  assert.deepEqual(await stages.moveBack(m, { menteeId: neither.id }), { stage: 'applied', failed: [] });

  const sent = await applicant({ stage: 'accepted', outcome_notified_at: NOW });
  await rejects(stages.moveBack(m, { menteeId: sent.id }), 409, 'This outcome has already been sent');
  const first = await applicant();
  await rejects(stages.moveBack(m, { menteeId: first.id }), 409, 'Already at the first stage');
});

test('listApplications: counts, documents, no secrets, only staged and open records', async () => {
  const a = await applicant({ email_hash: 'secret', round2_token_hash: 'tok', priority: true });
  await applicant({ stage: 'shortlisted' });
  const d = await applicant({ stage: 'documents_submitted' });
  await docs(d);
  await applicant({ stage: null, application_status: 'approved' });
  await applicant({ anonymised_at: NOW });

  const out = await stages.listApplications(m, c7.id);
  assert.equal(out.cohort.number, 7);
  assert.equal(out.counts.applied, 1);
  assert.equal(out.counts.shortlisted, 1);
  assert.equal(out.counts.documents_submitted, 1);
  assert.equal(out.counts.accepted, 0);
  assert.equal(out.rows.length, 3);
  const rowA = out.rows.find((r) => r.id === a.id);
  for (const key of ['email_hash', 'round2_token_hash', 'password_hash']) assert.equal(key in rowA, false, key);
  assert.equal(rowA.priority, true);
  assert.deepEqual(out.rows.find((r) => r.id === d.id).documents.map((x) => x.kind).sort(), ['cv', 'ps']);
});

test('Round 2 deadline: set, clear, refused on an ended cohort', async () => {
  const when = new Date('2027-02-10T21:59:00Z');
  await setRound2Deadline(m, c7.id, when);
  assert.equal((await m.Cohort.findByPk(c7.id)).round2_deadline.getTime(), when.getTime());
  await setRound2Deadline(m, c7.id, null);
  assert.equal((await m.Cohort.findByPk(c7.id)).round2_deadline, null);
  await rejects(setRound2Deadline(m, c7.id, new Date('nope')), 400, 'Choose a valid deadline');
  const c5 = await m.Cohort.create({ number: 5, ended_at: NOW });
  await rejects(setRound2Deadline(m, c5.id, when), 409, 'Cohort 5 has ended');
});
