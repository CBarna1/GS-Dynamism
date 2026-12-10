import { describe, expect, test } from 'vitest';
import { endCohortStep, filterMentees, parseCohortParam, localInputToIso, statusLabel, filenameFromDisposition, type CohortRow } from './cohorts';

const row = (over: Partial<CohortRow>): CohortRow => ({
  id: 1, number: 7, status: 'running', applications_open_at: null, applications_close_at: null, ended_at: null,
  mentee_count: 0, matched_count: 0, priority_count: 0, ...over,
});

describe('localInputToIso', () => {
  test('treats the picked time as the admin\'s local time', () => {
    // Offset-independent: the ISO string must round-trip to the same local wall-clock time
    const iso = localInputToIso('2027-01-01T08:00');
    const back = new Date(iso);
    expect(back.getFullYear()).toBe(2027);
    expect(back.getMonth()).toBe(0);
    expect(back.getDate()).toBe(1);
    expect(back.getHours()).toBe(8);
    expect(back.getMinutes()).toBe(0);
    expect(iso.endsWith('Z')).toBe(true);
  });
  test('in Zambia (UTC+2) 08:00 is 06:00Z', () => {
    expect(localInputToIso('2027-01-01T08:00', 120)).toBe('2027-01-01T06:00:00.000Z');
  });
});

describe('statusLabel', () => {
  test('labels', () => {
    expect(statusLabel(row({ status: 'open' }))).toBe('Applications open');
    expect(statusLabel(row({ status: 'scheduled', applications_open_at: '2027-01-01T06:00:00.000Z' }))).toMatch(/^Opens 1 Jan 2027$/);
    expect(statusLabel(row({ status: 'running' }))).toBe('Running');
    expect(statusLabel(row({ status: 'ended', ended_at: '2026-06-03T10:00:00.000Z' }))).toBe('Ended 3 Jun 2026');
  });
});

describe('endCohortStep', () => {
  test('download and tick unlock step 2; the right number unlocks step 3', () => {
    expect(endCohortStep({ downloaded: false, savedConfirmed: false, typedNumber: '' }, 6)).toBe(1);
    expect(endCohortStep({ downloaded: true, savedConfirmed: false, typedNumber: '6' }, 6)).toBe(1);
    expect(endCohortStep({ downloaded: false, savedConfirmed: true, typedNumber: '6' }, 6)).toBe(1);
    expect(endCohortStep({ downloaded: true, savedConfirmed: true, typedNumber: '' }, 6)).toBe(2);
    expect(endCohortStep({ downloaded: true, savedConfirmed: true, typedNumber: '7' }, 6)).toBe(2);
    expect(endCohortStep({ downloaded: true, savedConfirmed: true, typedNumber: ' 6 ' }, 6)).toBe(3);
  });
});

test('filenameFromDisposition', () => {
  expect(filenameFromDisposition('attachment; filename="guiding-stars-cohort-6-2026-12-10.csv"', 'x.csv')).toBe('guiding-stars-cohort-6-2026-12-10.csv');
  expect(filenameFromDisposition(undefined, 'fallback.csv')).toBe('fallback.csv');
});

describe('filterMentees', () => {
  const list = [
    { id: 1, cohort_number: 6, priority: false, application_status: 'active', anonymised_at: null },
    { id: 2, cohort_number: null, priority: true, application_status: 'pending', anonymised_at: null },
    { id: 3, cohort_number: null, priority: false, application_status: 'rejected', anonymised_at: '2026-06-01' },
    { id: 4, cohort_number: 7, priority: true, application_status: 'pending', anonymised_at: null },
  ];
  const ids = (xs: { id: number }[]) => xs.map((x) => x.id);

  test('all', () => {
    expect(ids(filterMentees(list, { cohort: 'all', priorityOnly: false, status: 'all' }))).toEqual([1, 2, 3, 4]);
  });
  test('none: no cohort, anonymised excluded', () => {
    expect(ids(filterMentees(list, { cohort: 'none', priorityOnly: false, status: 'all' }))).toEqual([2]);
  });
  test('a cohort number', () => {
    expect(ids(filterMentees(list, { cohort: 7, priorityOnly: false, status: 'all' }))).toEqual([4]);
  });
  test('priority only, combined with status', () => {
    expect(ids(filterMentees(list, { cohort: 'all', priorityOnly: true, status: 'all' }))).toEqual([2, 4]);
    expect(ids(filterMentees(list, { cohort: 'all', priorityOnly: false, status: 'active' }))).toEqual([1]);
  });
  test('parseCohortParam', () => {
    expect(parseCohortParam(null)).toBe('all');
    expect(parseCohortParam('none')).toBe('none');
    expect(parseCohortParam('6')).toBe(6);
    expect(parseCohortParam('abc')).toBe('all');
  });
});
