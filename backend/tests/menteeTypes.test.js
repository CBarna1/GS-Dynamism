const { test } = require('node:test');
const assert = require('node:assert/strict');
const { canHaveMentor, pairingRefusal, programmeWeek, programmeSchedule, isMenteeType } = require('../lib/menteeTypes');

test('only graduands and emerging professionals get a mentor', () => {
  assert.equal(canHaveMentor({ applicant_status: 'graduand' }), true);
  assert.equal(canHaveMentor({ applicant_status: 'emerging_professional' }), true);
  assert.equal(canHaveMentor({ applicant_status: 'student' }), false);
  assert.equal(canHaveMentor({ applicant_status: 'other' }), false);
  assert.equal(canHaveMentor({ applicant_status: null }), false);
  assert.equal(pairingRefusal({ applicant_status: 'graduand' }), null);
  assert.equal(pairingRefusal({ applicant_status: 'student' }), 'Students are not paired with a mentor');
  assert.equal(pairingRefusal({ applicant_status: 'other' }), "Set this mentee's type to graduand or emerging professional before pairing");
  assert.equal(pairingRefusal({ applicant_status: null }), "Set this mentee's type to graduand or emerging professional before pairing");
});

test('mentee types an admin can set', () => {
  for (const t of ['student', 'graduand', 'emerging_professional', 'other']) assert.equal(isMenteeType(t), true);
  assert.equal(isMenteeType('alumni'), false);
  assert.equal(isMenteeType(''), false);
});

test('programme week counts from the start date: 0 before, 1 to 12 during, 13 after', () => {
  const start = '2027-02-01';
  assert.equal(programmeWeek(null, new Date('2027-02-10')), null);
  assert.equal(programmeWeek(start, new Date('2027-01-31T12:00:00Z')), 0);
  assert.equal(programmeWeek(start, new Date('2027-02-01T08:00:00Z')), 1);
  assert.equal(programmeWeek(start, new Date('2027-02-07T20:00:00Z')), 1);
  assert.equal(programmeWeek(start, new Date('2027-02-08T08:00:00Z')), 2);
  assert.equal(programmeWeek(start, new Date('2027-04-25T08:00:00Z')), 12);
  assert.equal(programmeWeek(start, new Date('2027-04-26T08:00:00Z')), 13);
});

test('schedule: everyone has speakers, presentations and break-away; only paired types have one-on-one', () => {
  const titles = (type) => programmeSchedule(type).map((s) => `${s.from}-${s.to} ${s.title}`);
  assert.deepEqual(titles('student'), [
    '1-7 Guest speaker presentations',
    '8-8 Group presentations',
    '9-12 Focused learning (break-away sessions)',
  ]);
  assert.deepEqual(titles('graduand'), [
    '1-7 Guest speaker presentations',
    '5-12 One-on-one mentorship',
    '8-8 Group presentations',
    '9-12 Focused learning (break-away sessions)',
  ]);
  assert.deepEqual(titles('emerging_professional'), titles('graduand'));
});
