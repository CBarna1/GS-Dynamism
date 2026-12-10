const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');

let app;
let m;
let c6;
let ended;
const admin = () => tokenFor({ id: 1, role: 'admin' });

before(async () => {
  m = await freshDb();
  c6 = await m.Cohort.create({ number: 6 });
  ended = await m.Cohort.create({ number: 5, ended_at: new Date() });
  app = await startApp((a) => a.use('/api/mentees', require('../routes/mentees')));
});
after(() => app.close());

test('bulk assign route', async () => {
  const a = await m.Mentee.create({ first_name: 'A', last_name: 'A', email: 'a@x.com' });
  const res = await app.request('PUT', '/api/mentees/cohort', { token: admin(), body: { mentee_ids: [a.id], cohort_id: c6.id } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.data, { updated: 1 });
  const list = await app.request('GET', '/api/mentees', { token: admin() });
  assert.equal(list.json.data.find((x) => x.id === a.id).cohort_number, 6);
});

test('editing a mentee: cohort rules apply, protected fields ignored, closed accounts locked', async () => {
  const b = await m.Mentee.create({ first_name: 'B', last_name: 'B', email: 'b@x.com' });
  const toEnded = await app.request('PUT', `/api/mentees/${b.id}`, { token: admin(), body: { cohort_id: ended.id } });
  assert.equal(toEnded.status, 409);
  const sneaky = await app.request('PUT', `/api/mentees/${b.id}`, { token: admin(), body: { first_name: 'Bee', priority: true, anonymised_at: new Date().toISOString() } });
  assert.equal(sneaky.status, 200);
  await b.reload();
  assert.equal(b.first_name, 'Bee');
  assert.equal(b.priority, false);
  assert.equal(b.anonymised_at, null);

  const gone = await m.Mentee.create({ first_name: 'Former', last_name: 'mentee (Cohort 5)', email: 'g@anonymised.invalid', anonymised_at: new Date() });
  const locked = await app.request('PUT', `/api/mentees/${gone.id}`, { token: admin(), body: { first_name: 'Back' } });
  assert.equal(locked.status, 409);
});
