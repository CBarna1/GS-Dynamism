const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { buildCohortExport, exportFilename, EXPORT_COLUMNS } = require('../lib/cohortExport');

const HEADER = 'Cohort,Mentee ID,First name,Middle name,Last name,Email,Phone,Gender,Applicant type,Year of study,Job or field of study,Highest education,University or college,Location,Motivation,Guidance areas,Weekly time,Internet access,Heard about us from,Status,Priority re-applicant,Previous application ID,Applied on,Email verified,Mentor name,Mentor email,Matched on,Match status,Progress entries,Messages sent by mentee,Anonymised on,Stage,CV submitted,Personal statement submitted,Interview date,Outcome';

let m;
let c6;
let jane;
let gone;

/** Parse our own CSV output: quoted fields may hold commas and doubled quotes (no quoted newlines in these fixtures). */
const splitLine = (line) => [...line.matchAll(/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g)]
  .map(([, cell]) => (cell.startsWith('"') ? cell.slice(1, -1).replace(/""/g, '"') : cell));
const parse = (csv) => csv.slice(1).trim().split('\r\n').map(splitLine);

before(async () => {
  m = await freshDb();
  c6 = await m.Cohort.create({ number: 6 });
  const c7 = await m.Cohort.create({ number: 7 });
  const u1 = await m.User.create({ first_name: 'Old', last_name: 'Mentor', email: 'old@x.com', password_hash: 'x', role: 'mentor' });
  const u2 = await m.User.create({ first_name: 'New', last_name: 'Mentor', email: 'new@x.com', password_hash: 'x', role: 'mentor' });
  const mentor1 = await m.Mentor.create({ user_id: u1.id });
  const mentor2 = await m.Mentor.create({ user_id: u2.id });

  jane = await m.Mentee.create({ first_name: 'Jane', last_name: 'Doe', email: 'jane@x.com', application_status: 'active', email_verified: true, cohort_id: c6.id, goals: 'Grow' });
  gone = await m.Mentee.create({ first_name: 'Former', last_name: 'mentee (Cohort 6)', email: 'former-mentee-2@anonymised.invalid', application_status: 'active', cohort_id: c6.id, anonymised_at: new Date('2026-12-01T00:00:00Z') });
  await m.Mentee.create({ first_name: 'Other', last_name: 'Cohort', email: 'o@x.com', cohort_id: c7.id });
  await m.Mentee.create({ first_name: 'No', last_name: 'Cohort', email: 'n@x.com' });

  await m.Match.create({ mentor_id: mentor1.id, mentee_id: jane.id, match_date: new Date('2026-01-01'), status: 'ended' });
  const latest = await m.Match.create({ mentor_id: mentor2.id, mentee_id: jane.id, match_date: new Date('2026-06-01'), status: 'active' });
  await m.ProgressEntry.create({ mentee_id: jane.id, mentor_id: mentor2.id, entry_date: new Date(), description: 'x' });
  await m.ProgressEntry.create({ mentee_id: jane.id, mentor_id: mentor2.id, entry_date: new Date(), description: 'y' });
  await m.Message.create({ sender_id: jane.id, sender_role: 'mentee', recipient_id: mentor2.id, match_id: latest.id, content: 'hi' });
  await m.Message.create({ sender_id: mentor2.id, sender_role: 'mentor', recipient_id: jane.id, match_id: latest.id, content: 'hello' });
});

test('header matches the agreed columns', async () => {
  assert.equal(EXPORT_COLUMNS.join(','), HEADER);
  const { csv } = await buildCohortExport(m, c6.id);
  assert.equal(csv.slice(1).split('\r\n')[0], HEADER);
});

test('one row per mentee in the cohort, latest match, counts', async () => {
  const rows = parse((await buildCohortExport(m, c6.id)).csv).slice(1);
  assert.equal(rows.length, 2);
  const r = rows.find((x) => x[1] === String(jane.id));
  const col = (name) => r[EXPORT_COLUMNS.indexOf(name)];
  assert.equal(col('Cohort'), '6');
  assert.equal(col('Mentor name'), 'New Mentor');
  assert.equal(col('Mentor email'), 'new@x.com');
  assert.equal(col('Matched on'), '2026-06-01');
  assert.equal(col('Match status'), 'active');
  assert.equal(col('Progress entries'), '2');
  assert.equal(col('Messages sent by mentee'), '1');
  assert.equal(col('Priority re-applicant'), 'No');
});

test('the application answers have a column each', async () => {
  await jane.update({ middle_name: 'Mary', gender: 'Female', applicant_status: 'emerging_professional', year_of_study: 'Not Applicable',
    field_of_study: 'Banking', background: 'Degree', institution: 'UNZA', location: 'Lusaka, Zambia', goals: 'Grow',
    guidance_areas: ['Networking', 'Public speaking'], weekly_time: '1–2 hours', has_internet: true, heard_about: 'Website' });
  const other = await m.Mentee.create({ first_name: 'O', last_name: 'T', email: 'answers-other@x.com', cohort_id: c6.id, applicant_status: 'other', applicant_status_other: 'Intern' });
  const rows = parse((await buildCohortExport(m, c6.id)).csv).slice(1);
  const col = (id, name) => rows.find((x) => x[1] === String(id))[EXPORT_COLUMNS.indexOf(name)];
  assert.equal(col(jane.id, 'Middle name'), 'Mary');
  assert.equal(col(jane.id, 'Applicant type'), 'Emerging Professional');
  assert.equal(col(jane.id, 'Highest education'), 'Degree');
  assert.equal(col(jane.id, 'Motivation'), 'Grow');
  assert.equal(col(jane.id, 'Guidance areas'), 'Networking; Public speaking');
  assert.equal(col(jane.id, 'Internet access'), 'Yes');
  assert.equal(col(other.id, 'Applicant type'), 'Other: Intern');
  assert.equal(col(other.id, 'Internet access'), '');
  await other.destroy();
});

test('anonymised mentee: personal cells empty, counts and date kept', async () => {
  const rows = parse((await buildCohortExport(m, c6.id)).csv).slice(1);
  const r = rows.find((x) => x[1] === String(gone.id));
  const col = (name) => r[EXPORT_COLUMNS.indexOf(name)];
  assert.equal(col('First name'), '');
  assert.equal(col('Last name'), '');
  assert.equal(col('Email'), '');
  assert.equal(col('Anonymised on'), '2026-12-01');
  assert.equal(col('Progress entries'), '0');
});

test('all cohorts: unassigned last with an empty cohort cell', async () => {
  const { csv, filename } = await buildCohortExport(m, null);
  const rows = parse(csv).slice(1);
  assert.equal(rows.length, 4);
  assert.equal(rows[rows.length - 1][0], '');
  assert.match(filename, /^guiding-stars-all-cohorts-\d{4}-\d{2}-\d{2}\.csv$/);
});

test('filenames', () => {
  assert.equal(exportFilename(6, new Date('2026-12-10T12:00:00Z')), 'guiding-stars-cohort-6-2026-12-10.csv');
  assert.equal(exportFilename(null, new Date('2026-12-10T12:00:00Z')), 'guiding-stars-all-cohorts-2026-12-10.csv');
});

test('Round 2 columns: stage label and documents', async () => {
  await jane.update({ stage: 'documents_submitted' });
  await m.Round2Document.create({ mentee_id: jane.id, kind: 'cv', stored_name: 'x.pdf', original_name: 'cv.pdf', mime: 'application/pdf', size: 4 });
  const rows = parse((await buildCohortExport(m, c6.id)).csv).slice(1);
  const col = (r, name) => r[EXPORT_COLUMNS.indexOf(name)];
  const j = rows.find((x) => x[1] === String(jane.id));
  assert.equal(col(j, 'Stage'), 'Documents submitted');
  assert.equal(col(j, 'CV submitted'), 'Yes');
  assert.equal(col(j, 'Personal statement submitted'), 'No');
  const g = rows.find((x) => x[1] === String(gone.id));
  assert.equal(col(g, 'Stage'), '');
});

test('interview date and outcome columns', async () => {
  await jane.update({ stage: 'accepted' });
  await m.Interview.create({ mentee_id: jane.id, starts_at: new Date('2027-02-02T08:00:00Z'), meeting_link: 'https://x.com', invited_at: new Date('2027-01-25T08:00:00Z') });
  const rows = parse((await buildCohortExport(m, c6.id)).csv).slice(1);
  const col = (r, name) => r[EXPORT_COLUMNS.indexOf(name)];
  const j = rows.find((x) => x[1] === String(jane.id));
  assert.match(col(j, 'Interview date'), /^2027-02-02/);
  assert.equal(col(j, 'Outcome'), 'Accepted');
  assert.equal(col(j, 'Stage'), 'Accepted');
  const g = rows.find((x) => x[1] === String(gone.id));
  assert.equal(col(g, 'Interview date'), '');
  assert.equal(col(g, 'Outcome'), '');
});
