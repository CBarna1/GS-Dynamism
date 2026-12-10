const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const cases = require('../../frontend/src/portal/paths.cases.json');
const {
  areaForPath,
  getSiteUrl,
  getPortalUrl,
  isSplitEnabled,
  hostKindFor,
  accountBaseUrl,
} = require('../config/hosts');

const ENV_KEYS = ['SITE_URL', 'PORTAL_URL', 'FRONTEND_URL'];
let saved;
beforeEach(() => {
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  ENV_KEYS.forEach((k) => delete process.env[k]);
});
afterEach(() => {
  ENV_KEYS.forEach((k) => {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  });
});

describe('areaForPath', () => {
  for (const { path, area } of cases) {
    test(`${path} -> ${area}`, () => assert.equal(areaForPath(path), area));
  }
});

describe('split on', () => {
  beforeEach(() => {
    process.env.SITE_URL = 'https://www.guidingstarszm.com';
    process.env.PORTAL_URL = 'https://learn.guidingstarszm.com';
  });

  test('isSplitEnabled', () => assert.equal(isSplitEnabled(), true));

  test('hostKindFor', () => {
    assert.equal(hostKindFor('learn.guidingstarszm.com'), 'portal');
    assert.equal(hostKindFor('www.guidingstarszm.com'), 'site');
    assert.equal(hostKindFor('guidingstarszm.com'), 'other');
    assert.equal(hostKindFor('162.0.225.181'), 'other');
    assert.equal(hostKindFor('localhost'), 'other');
  });

  test('accountBaseUrl', () => {
    assert.equal(accountBaseUrl('user', 'admin'), 'https://www.guidingstarszm.com');
    assert.equal(accountBaseUrl('user', 'mentor'), 'https://learn.guidingstarszm.com');
    assert.equal(accountBaseUrl('mentee'), 'https://learn.guidingstarszm.com');
  });

  test('getPortalUrl', () => assert.equal(getPortalUrl(), 'https://learn.guidingstarszm.com'));
});

describe('split off', () => {
  beforeEach(() => {
    process.env.SITE_URL = 'https://www.guidingstarszm.com';
  });

  test('isSplitEnabled', () => assert.equal(isSplitEnabled(), false));
  test('hostKindFor is other', () => assert.equal(hostKindFor('learn.guidingstarszm.com'), 'other'));
  test('portal links fall back to site', () => {
    assert.equal(accountBaseUrl('mentee'), getSiteUrl());
    assert.equal(getPortalUrl(), getSiteUrl());
  });
});

describe('getSiteUrl', () => {
  test('strips trailing slash', () => {
    process.env.SITE_URL = 'https://www.guidingstarszm.com/';
    assert.equal(getSiteUrl(), 'https://www.guidingstarszm.com');
  });
  test('falls back to FRONTEND_URL then localhost', () => {
    process.env.FRONTEND_URL = 'https://example.test';
    assert.equal(getSiteUrl(), 'https://example.test');
    delete process.env.FRONTEND_URL;
    assert.equal(getSiteUrl(), 'http://localhost:5173');
  });
});
