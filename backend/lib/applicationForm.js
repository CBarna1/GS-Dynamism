/**
 * The mentee application form (the 17 questions of the Cohort 7 Google form).
 * validateApplication() checks a submitted body and returns the fields to store.
 * Question text and options are shown to applicants by the frontend
 * (frontend/src/utils/applicationForm.ts): keep the two lists the same.
 */
const { CohortError } = require('./cohortService');

const OTHER = 'Other';

const OPTIONS = {
  gender: ['Male', 'Female', 'Prefer not to say'],
  applicant_status: ['Student', 'Graduand/Graduate', 'Emerging Professional', OTHER],
  year_of_study: ['First Year', 'Second Year', 'Third Year', 'Fourth Year', 'Not Applicable', OTHER],
  institution: ['CBU', 'UNZA', 'UNILUS', 'Evelyn Hone', 'Mulungushi University', 'Kwame Nkrumah University', 'Not Applicable', OTHER],
  guidance_areas: ['Personal Development', 'Career Growth', 'Networking', 'Leadership Skills', 'Marketing & Branding', OTHER],
  weekly_time: ['Less than 1 hour', '1–2 hours', '3–5 hours', 'More than 5 hours'],
  has_internet: ['Yes', 'No'],
  heard_about: ['Social Media', 'Family/Friends', 'Website', OTHER],
};

const LABELS = {
  first_name: 'Please enter your First name',
  middle_name: 'Middle Name',
  last_name: 'Surname',
  gender: 'Your Gender',
  phone: 'Phone Number (Active WhatsApp Number)',
  email: 'Email Address',
  applicant_status: 'What is your current academic/professional status?',
  year_of_study: 'If applicable, kindly state your current year of study.',
  field_of_study: 'What is your current job or field of study?',
  background: 'Please provide details about your highest level of education',
  institution: 'If applicable, please state the university or college you are currently attending or attended.',
  location: 'Where are you currently located? (City, Country)',
  goals: 'Why do you want to join the Guiding Stars Mentorship Program? Briefly describe your motivation for applying.',
  guidance_areas: 'What areas do you need the most guidance or mentorship in?',
  weekly_time: 'How much time can you commit to the program each week?',
  has_internet: 'Do you have access to reliable internet and the necessary technology for virtual meetings?',
  heard_about: 'How did you hear about the Guiding Stars Mentorship Program?',
};

const STATUS_KEYS = { Student: 'student', 'Graduand/Graduate': 'graduand', 'Emerging Professional': 'emerging_professional', [OTHER]: 'other' };
const SHORT = 255;
const LONG = 5000;

const fail = (message) => { throw new CohortError(400, message); };
const clean = (value) => (typeof value === 'string' ? value.trim() : '');

function text(body, key, { required = true, max = SHORT } = {}) {
  const value = clean(body[key]);
  if (!value) return required ? fail(`Please answer: ${LABELS[key]}`) : null;
  if (value.length > max) fail(`Answer too long: ${LABELS[key]}`);
  return value;
}

/** One option; "Other" returns { other: typed text }. */
function choice(body, key) {
  const value = clean(body[key]);
  if (!value) fail(`Please answer: ${LABELS[key]}`);
  if (!OPTIONS[key].includes(value)) fail(`Please choose an option for: ${LABELS[key]}`);
  if (value !== OTHER) return value;
  const other = clean(body[`${key}_other`]);
  if (!other) fail(`Please fill in "Other" for: ${LABELS[key]}`);
  if (other.length > SHORT) fail(`Answer too long: ${LABELS[key]}`);
  return { other };
}

const withOther = (value) => (typeof value === 'string' ? value : value.other);

function validateApplication(body) {
  const status = choice(body, 'applicant_status');
  const areas = body.guidance_areas;
  if (areas !== undefined && !Array.isArray(areas)) fail(`Please choose an option for: ${LABELS.guidance_areas}`);
  const picked = [...new Set((areas || []).map(clean).filter(Boolean))];
  if (!picked.length) fail(`Please answer: ${LABELS.guidance_areas}`);
  if (picked.some((a) => !OPTIONS.guidance_areas.includes(a))) fail(`Please choose an option for: ${LABELS.guidance_areas}`);
  const guidance = picked.map((a) => (a === OTHER ? withOther(choice({ guidance_areas: OTHER, guidance_areas_other: body.guidance_areas_other }, 'guidance_areas')) : a));

  return {
    first_name: text(body, 'first_name'),
    middle_name: text(body, 'middle_name', { required: false }),
    last_name: text(body, 'last_name'),
    gender: choice(body, 'gender'),
    phone: text(body, 'phone', { max: 32 }),
    email: text(body, 'email'),
    applicant_status: STATUS_KEYS[typeof status === 'string' ? status : OTHER],
    applicant_status_other: typeof status === 'string' ? null : status.other,
    year_of_study: withOther(choice(body, 'year_of_study')),
    field_of_study: text(body, 'field_of_study'),
    background: text(body, 'background', { max: LONG }),
    institution: withOther(choice(body, 'institution')),
    location: text(body, 'location'),
    goals: text(body, 'goals', { max: LONG }),
    guidance_areas: guidance,
    weekly_time: choice(body, 'weekly_time'),
    has_internet: choice(body, 'has_internet') === 'Yes',
    heard_about: withOther(choice(body, 'heard_about')),
  };
}

module.exports = { validateApplication, OPTIONS, LABELS };
