const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { freshDb } = require('./helpers/testDb');
const { startApp, tokenFor } = require('./helpers/http');

let app;
let m;
const adminToken = () => tokenFor({ id: 1, email: 'admin@x.com', role: 'admin' });

before(async () => {
  m = await freshDb();
  await m.Cohort.create({ number: 6 });
  app = await startApp((a) => a.use('/api/cohorts', require('../routes/cohorts')));
});
after(() => app.close());

test('intake is public and closed by default', async () => {
  const res = await app.request('GET', '/api/cohorts/intake');
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.data, { state: 'closed' });
});

test('admin endpoints need an admin token', async () => {
  assert.equal((await app.request('GET', '/api/cohorts')).status, 401);
  const real = await m.Mentee.create({ first_name: 'A', last_name: 'B', email: 'real@x.com' });
  const mentee = tokenFor({ id: real.id, role: 'mentee' });
  assert.equal((await app.request('GET', '/api/cohorts', { token: mentee })).status, 403);
});

test('open applications then see it in the list and intake', async () => {
  const opens = new Date(Date.now() - 60_000).toISOString();
  const closes = new Date(Date.now() + 86_400_000).toISOString();
  const created = await app.request('POST', '/api/cohorts/open', { token: adminToken(), body: { number: 7, opens_at: opens, closes_at: closes } });
  assert.equal(created.status, 201);
  const again = await app.request('POST', '/api/cohorts/open', { token: adminToken(), body: { number: 8, opens_at: opens, closes_at: closes } });
  assert.equal(again.status, 409);
  assert.equal(again.json.message, 'Cohort 7 already has applications open or scheduled');
  const list = await app.request('GET', '/api/cohorts', { token: adminToken() });
  assert.deepEqual(list.json.data.cohorts.map((c) => [c.number, c.status]), [[7, 'open'], [6, 'running']]);
  const intake = await app.request('GET', '/api/cohorts/intake');
  assert.equal(intake.json.data.state, 'open');
  assert.equal(intake.json.data.number, 7);
});
