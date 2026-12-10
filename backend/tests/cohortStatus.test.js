const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { cohortStatus } = require('../lib/cohortStatus');
const { freshDb } = require('./helpers/testDb');

const opens = new Date('2027-01-01T06:00:00Z');
const closes = new Date('2027-02-28T22:00:00Z');
const dated = { applications_open_at: opens, applications_close_at: closes, ended_at: null };

describe('cohortStatus', () => {
  test('before opening is scheduled', () => assert.equal(cohortStatus(dated, new Date('2026-12-31T00:00:00Z')), 'scheduled'));
  test('exactly at opening is open', () => assert.equal(cohortStatus(dated, opens), 'open'));
  test('exactly at closing is running', () => assert.equal(cohortStatus(dated, closes), 'running'));
  test('after closing is running', () => assert.equal(cohortStatus(dated, new Date('2027-03-01T00:00:00Z')), 'running'));
  test('no dates is running', () =>
    assert.equal(cohortStatus({ applications_open_at: null, applications_close_at: null, ended_at: null }, new Date()), 'running'));
  test('ended wins over dates', () =>
    assert.equal(cohortStatus({ ...dated, ended_at: new Date('2027-01-15T00:00:00Z') }, new Date('2027-01-20T00:00:00Z')), 'ended'));
});

test('freshDb links mentees to cohorts', async () => {
  const { Cohort, Mentee } = await freshDb();
  const cohort = await Cohort.create({ number: 6 });
  await Mentee.create({ first_name: 'A', last_name: 'B', email: 'a@b.com', cohort_id: cohort.id });
  const mentee = await Mentee.findOne({ include: 'Cohort' });
  assert.equal(mentee.Cohort.number, 6);
  assert.equal(mentee.priority, false);
});
