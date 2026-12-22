const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { registerApplication } = require('../lib/applications');
const { CohortError } = require('../lib/cohortService');
const { emailHash } = require('../lib/identity');

const NOW = new Date('2027-01-15T10:00:00Z');
const fields = (email, extra = {}) => ({ first_name: 'Jane', last_name: 'Doe', email, goals: 'Grow', ...extra });
let m;
let c6;
let c7;

async function rejects(promise, status, message) {
  await assert.rejects(promise, (err) => {
    assert.ok(err instanceof CohortError, `expected CohortError, got ${err}`);
    assert.equal(err.status, status);
    assert.equal(err.message, message);
    return true;
  });
}

beforeEach(async () => {
  m = await freshDb();
  c6 = await m.Cohort.create({ number: 6 });
  c7 = await m.Cohort.create({ number: 7, applications_open_at: new Date('2027-01-01T00:00:00Z'), applications_close_at: new Date('2027-02-01T00:00:00Z') });
});

const oldRecord = (extra) => m.Mentee.create({
  first_name: 'Jane', last_name: 'Doe', email: 'jane@mail.com', email_hash: emailHash('jane@mail.com'),
  application_status: 'rejected', cohort_id: c6.id, ...extra,
});

test('closed intake refuses', async () => {
  await rejects(registerApplication(m, fields('a@b.com'), new Date('2027-03-01T00:00:00Z')), 403, 'Applications are not open yet.');
});

test('new applicant is tagged with the open cohort', async () => {
  const mentee = await registerApplication(m, fields(' New@Mail.com '), NOW);
  assert.equal(mentee.cohort_id, c7.id);
  assert.equal(mentee.priority, false);
  assert.equal(mentee.email, 'new@mail.com');
  assert.equal(mentee.email_hash, emailHash('new@mail.com'));
  assert.equal(mentee.application_status, 'pending');
  assert.equal(mentee.email_verified, false);
  assert.equal(mentee.password_hash ?? null, null);
});

test('pending duplicate (any case/whitespace) is refused', async () => {
  await oldRecord({ application_status: 'pending' });
  await rejects(registerApplication(m, fields(' Jane@Mail.com '), NOW), 400, 'Email already registered.');
});

test('rejected in an earlier cohort, not anonymised: new priority application', async () => {
  const old = await oldRecord();
  const mentee = await registerApplication(m, fields('JANE@mail.com'), NOW);
  await old.reload();
  assert.equal(old.email, `reapplied-${old.id}@anonymised.invalid`);
  assert.equal(old.cohort_id, c6.id);
  assert.equal(old.application_status, 'rejected');
  assert.equal(old.email_hash, emailHash('jane@mail.com'));
  assert.equal(mentee.priority, true);
  assert.equal(mentee.previous_application_id, old.id);
  assert.equal(mentee.email, 'jane@mail.com');
  assert.equal(mentee.cohort_id, c7.id);
});

test('rejected and anonymised: recognised by email hash', async () => {
  const old = await oldRecord({ email: 'former-mentee-1@anonymised.invalid', first_name: 'Former', last_name: 'mentee (Cohort 6)', anonymised_at: NOW });
  const mentee = await registerApplication(m, fields('jane@mail.com'), NOW);
  assert.equal(mentee.priority, true);
  assert.equal(mentee.previous_application_id, old.id);
});

test('rejected in the same open cohort cannot apply again', async () => {
  await oldRecord({ cohort_id: c7.id });
  await rejects(registerApplication(m, fields('jane@mail.com'), NOW), 400, 'You have already applied for this cohort');
});

test('re-application is all-or-nothing', async () => {
  const old = await oldRecord();
  const original = m.Mentee.create;
  m.Mentee.create = async () => { throw new Error('boom'); };
  try {
    await assert.rejects(registerApplication(m, fields('jane@mail.com'), NOW), /boom/);
  } finally {
    m.Mentee.create = original;
  }
  await old.reload();
  assert.equal(old.email, 'jane@mail.com');
});

test('a new application starts at the Applied stage', async () => {
  const mentee = await registerApplication(m, fields('stage@x.com'), NOW);
  assert.equal((await m.Mentee.findByPk(mentee.id)).stage, 'applied');
});

test('the full form is saved with the application', async () => {
  const answers = {
    middle_name: 'Mary', gender: 'Female', phone: '0977', applicant_status: 'other', applicant_status_other: 'Intern',
    year_of_study: 'Second Year', field_of_study: 'Law', background: 'Diploma', institution: 'ZCAS', location: 'Ndola, Zambia',
    goals: 'Grow', guidance_areas: ['Networking', 'Public speaking'], weekly_time: '3–5 hours', has_internet: false, heard_about: 'Church',
  };
  const mentee = await registerApplication(m, fields('full@x.com', answers), NOW);
  const saved = await m.Mentee.findByPk(mentee.id);
  for (const [key, value] of Object.entries(answers)) assert.deepEqual(saved[key], value, key);
});
