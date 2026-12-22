const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateApplication, OPTIONS } = require('../lib/applicationForm');
const { CohortError } = require('../lib/cohortService');

const body = (extra = {}) => ({
  first_name: ' Jane ', middle_name: '', last_name: 'Doe', gender: 'Female', phone: '0977 000 000', email: 'jane@x.com',
  applicant_status: 'Student', year_of_study: 'Second Year', field_of_study: 'Civil Engineering',
  background: 'Diploma in Civil Engineering', institution: 'UNZA', location: 'Lusaka, Zambia',
  goals: 'I want a mentor', guidance_areas: ['Career Growth', 'Networking'], weekly_time: '1–2 hours',
  has_internet: 'Yes', heard_about: 'Social Media',
  ...extra,
});

function refuses(input, message) {
  assert.throws(() => validateApplication(input), (err) => {
    assert.ok(err instanceof CohortError, `expected CohortError, got ${err}`);
    assert.equal(err.status, 400);
    assert.equal(err.message, message);
    return true;
  });
}

test('a complete application is cleaned up into the fields that are stored', () => {
  assert.deepEqual(validateApplication(body()), {
    first_name: 'Jane', middle_name: null, last_name: 'Doe', gender: 'Female', phone: '0977 000 000', email: 'jane@x.com',
    applicant_status: 'student', applicant_status_other: null, year_of_study: 'Second Year', field_of_study: 'Civil Engineering',
    background: 'Diploma in Civil Engineering', institution: 'UNZA', location: 'Lusaka, Zambia', goals: 'I want a mentor',
    guidance_areas: ['Career Growth', 'Networking'], weekly_time: '1–2 hours', has_internet: true, heard_about: 'Social Media',
  });
});

test('the three applicant types are stored as fixed keys', () => {
  assert.equal(validateApplication(body({ applicant_status: 'Graduand/Graduate' })).applicant_status, 'graduand');
  assert.equal(validateApplication(body({ applicant_status: 'Emerging Professional' })).applicant_status, 'emerging_professional');
  assert.equal(validateApplication(body({ has_internet: 'No' })).has_internet, false);
});

test('"Other" keeps what the applicant typed', () => {
  const v = validateApplication(body({
    applicant_status: 'Other', applicant_status_other: ' Intern ', year_of_study: 'Other', year_of_study_other: 'Fifth Year',
    institution: 'Other', institution_other: 'ZCAS', heard_about: 'Other', heard_about_other: 'Church',
    guidance_areas: ['Leadership Skills', 'Other'], guidance_areas_other: 'Public speaking',
  }));
  assert.equal(v.applicant_status, 'other');
  assert.equal(v.applicant_status_other, 'Intern');
  assert.equal(v.year_of_study, 'Fifth Year');
  assert.equal(v.institution, 'ZCAS');
  assert.equal(v.heard_about, 'Church');
  assert.deepEqual(v.guidance_areas, ['Leadership Skills', 'Public speaking']);
});

test('middle name is optional and kept when given', () => {
  assert.equal(validateApplication(body({ middle_name: ' Mary ' })).middle_name, 'Mary');
});

test('every other question must be answered', () => {
  refuses(body({ gender: '' }), 'Please answer: Your Gender');
  refuses(body({ phone: '  ' }), 'Please answer: Phone Number (Active WhatsApp Number)');
  refuses(body({ background: undefined }), 'Please answer: Please provide details about your highest level of education');
  refuses(body({ guidance_areas: [] }), 'Please answer: What areas do you need the most guidance or mentorship in?');
  refuses(body({ has_internet: undefined }), 'Please answer: Do you have access to reliable internet and the necessary technology for virtual meetings?');
});

test('"Other" needs the typed answer', () => {
  refuses(body({ institution: 'Other', institution_other: ' ' }), 'Please fill in "Other" for: If applicable, please state the university or college you are currently attending or attended.');
  refuses(body({ guidance_areas: ['Other'] }), 'Please fill in "Other" for: What areas do you need the most guidance or mentorship in?');
});

test('answers outside the options are refused', () => {
  refuses(body({ gender: 'Robot' }), 'Please choose an option for: Your Gender');
  refuses(body({ weekly_time: '20 hours' }), 'Please choose an option for: How much time can you commit to the program each week?');
  refuses(body({ guidance_areas: ['Career Growth', 'Cooking'] }), 'Please choose an option for: What areas do you need the most guidance or mentorship in?');
  refuses(body({ guidance_areas: 'Career Growth' }), 'Please choose an option for: What areas do you need the most guidance or mentorship in?');
});

test('overlong answers are refused', () => {
  refuses(body({ location: 'x'.repeat(256) }), 'Answer too long: Where are you currently located? (City, Country)');
  refuses(body({ goals: 'x'.repeat(5001) }), 'Answer too long: Why do you want to join the Guiding Stars Mentorship Program? Briefly describe your motivation for applying.');
});

test('the option lists match the Google form', () => {
  assert.deepEqual(OPTIONS.gender, ['Male', 'Female', 'Prefer not to say']);
  assert.deepEqual(OPTIONS.institution, ['CBU', 'UNZA', 'UNILUS', 'Evelyn Hone', 'Mulungushi University', 'Kwame Nkrumah University', 'Not Applicable', 'Other']);
  assert.deepEqual(OPTIONS.weekly_time, ['Less than 1 hour', '1–2 hours', '3–5 hours', 'More than 5 hours']);
});
