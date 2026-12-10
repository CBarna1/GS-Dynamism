const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const hostRedirect = require('../middleware/hostRedirect');

const WWW = 'www.guidingstarszm.com';
const LEARN = 'learn.guidingstarszm.com';

function run(method, hostname, originalUrl) {
  const req = { method, hostname, originalUrl, path: originalUrl.split('?')[0] };
  const out = { redirected: null, nexted: false };
  const res = { redirect: (status, url) => { out.redirected = [status, url]; } };
  hostRedirect(req, res, () => { out.nexted = true; });
  return out;
}

const passes = (out) => {
  assert.equal(out.redirected, null);
  assert.equal(out.nexted, true);
};

let saved;
beforeEach(() => {
  saved = { SITE_URL: process.env.SITE_URL, PORTAL_URL: process.env.PORTAL_URL };
  process.env.SITE_URL = 'https://www.guidingstarszm.com';
  process.env.PORTAL_URL = 'https://learn.guidingstarszm.com';
});
afterEach(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe('hostRedirect with split on', () => {
  test('portal path on www goes to learn, query kept', () => {
    const out = run('GET', WWW, '/mentee/set-password/abc?x=1');
    assert.deepEqual(out.redirected, [301, 'https://learn.guidingstarszm.com/mentee/set-password/abc?x=1']);
    assert.equal(out.nexted, false);
  });

  test('site path on learn goes to www', () => {
    assert.deepEqual(run('GET', LEARN, '/about').redirected, [301, 'https://www.guidingstarszm.com/about']);
  });

  test('HEAD is redirected too', () => {
    assert.deepEqual(run('HEAD', LEARN, '/about').redirected, [301, 'https://www.guidingstarszm.com/about']);
  });

  test('root is served on both hosts', () => {
    passes(run('GET', LEARN, '/'));
    passes(run('GET', WWW, '/'));
  });

  test('shared pages are served on both hosts', () => {
    passes(run('GET', LEARN, '/reset-password/t'));
    passes(run('GET', WWW, '/forgot-password'));
    passes(run('GET', LEARN, '/api/mentee-portal/me'));
    passes(run('GET', LEARN, '/assets/index-abc.js'));
  });

  test('look-alike admin path stays on www', () => passes(run('GET', WWW, '/mentees')));

  test('non-GET requests are never redirected', () => passes(run('POST', WWW, '/mentee/login')));

  test('unknown hosts are never redirected', () => {
    passes(run('GET', '162.0.225.181', '/mentee/login'));
    passes(run('GET', 'guidingstarszm.com', '/mentee/login'));
  });
});

test('split off: nothing redirects', () => {
  delete process.env.PORTAL_URL;
  passes(run('GET', WWW, '/mentee/login'));
});
