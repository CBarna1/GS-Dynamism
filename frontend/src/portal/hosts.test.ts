import { describe, expect, test } from 'vitest';
import cases from './paths.cases.json';
import { areaForPath, crossHostTarget, hostKindFor, type Area, type HostEnv } from './hosts';

const env: HostEnv = {
  siteUrl: 'https://www.guidingstarszm.com',
  portalUrl: 'https://learn.guidingstarszm.com',
};

describe('areaForPath', () => {
  test.each(cases as { path: string; area: Area }[])('$path -> $area', ({ path, area }) => {
    expect(areaForPath(path)).toBe(area);
  });
});

describe('hostKindFor', () => {
  test('split on', () => {
    expect(hostKindFor('learn.guidingstarszm.com', env)).toBe('portal');
    expect(hostKindFor('www.guidingstarszm.com', env)).toBe('site');
    expect(hostKindFor('localhost', env)).toBe('both');
  });
  test('split off', () => {
    expect(hostKindFor('learn.guidingstarszm.com', {})).toBe('both');
  });
});

describe('crossHostTarget', () => {
  test('portal page on site goes to learn, query kept', () => {
    expect(crossHostTarget('/mentee/set-password/abc?x=1', 'site', env)).toBe(
      'https://learn.guidingstarszm.com/mentee/set-password/abc?x=1',
    );
  });
  test('site page on learn goes to www', () => {
    expect(crossHostTarget('/about', 'portal', env)).toBe('https://www.guidingstarszm.com/about');
  });
  test('shared pages and root stay put', () => {
    expect(crossHostTarget('/forgot-password', 'portal', env)).toBeNull();
    expect(crossHostTarget('/', 'portal', env)).toBeNull();
    expect(crossHostTarget('/', 'site', env)).toBeNull();
  });
  test('nothing moves when the host is unknown or split is off', () => {
    expect(crossHostTarget('/mentee/login', 'both', env)).toBeNull();
  });
});
