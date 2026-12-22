const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { startApp } = require('./helpers/http');
const { generateCaptcha } = require('../utils/captcha');

let app;
let m;

const DAY = 24 * 60 * 60 * 1000;
function captcha() {
  const { question, token } = generateCaptcha();
  const [a, b] = question.split(' + ').map(Number);
  return { captcha_token: token, captcha_answer: String(a + b) };
}
const form = (extra = {}) => ({
  first_name: 'Jane', last_name: 'Doe', gender: 'Female', phone: '0977', email: 'apply@x.com',
  applicant_status: 'Graduand/Graduate', year_of_study: 'Not Applicable', field_of_study: 'Accounting',
  background: 'BAcc', institution: 'CBU', location: 'Kitwe, Zambia', goals: 'Grow',
  guidance_areas: ['Career Growth'], weekly_time: 'More than 5 hours', has_internet: 'Yes', heard_about: 'Website',
  ...captcha(), ...extra,
});

before(async () => {
  m = await freshDb();
  await m.Cohort.create({ number: 7, applications_open_at: new Date(Date.now() - DAY), applications_close_at: new Date(Date.now() + DAY) });
  app = await startApp((a) => a.use('/api/mentees', require('../routes/mentees')));
});
after(() => app.close());

test('an unanswered question is refused with its wording, and nothing is saved', async () => {
  const res = await app.request('POST', '/api/mentees', { body: form({ weekly_time: '' }) });
  assert.equal(res.status, 400);
  assert.equal(res.json.message, 'Please answer: How much time can you commit to the program each week?');
  assert.equal(await m.Mentee.count(), 0);
});

test('a complete application is saved with every answer', async () => {
  const res = await app.request('POST', '/api/mentees', { body: form() });
  assert.equal(res.status, 201);
  const saved = await m.Mentee.findByPk(res.json.data.id);
  assert.equal(saved.applicant_status, 'graduand');
  assert.equal(saved.institution, 'CBU');
  assert.deepEqual(saved.guidance_areas, ['Career Growth']);
  assert.equal(saved.has_internet, true);
  assert.equal(saved.background, 'BAcc');
  assert.equal(saved.stage, 'applied');
});

test('a wrong captcha is still refused first', async () => {
  const res = await app.request('POST', '/api/mentees', { body: form({ email: 'other@x.com', captcha_answer: '999' }) });
  assert.equal(res.status, 400);
  assert.match(res.json.message, /captcha/);
});
