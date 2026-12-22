import { describe, expect, it } from 'vitest';
import { weekLabel, sessionState, type Programme } from './programme';

const base: Programme = { type: 'graduand', cohort_number: 7, starts_on: '2027-02-01', week: 3, has_mentor: true, schedule: [] };

describe('programme', () => {
  it('says where the mentee is', () => {
    expect(weekLabel({ ...base, week: null, starts_on: null })).toBe('Start date to be announced');
    expect(weekLabel({ ...base, week: 0 })).toBe('Starts 1 February 2027');
    expect(weekLabel(base)).toBe('Week 3 of 12');
    expect(weekLabel({ ...base, week: 13 })).toBe('Programme complete');
  });
  it('marks sessions done, now or upcoming', () => {
    const s = { from: 5, to: 12, title: '', description: '' };
    expect(sessionState(s, 3)).toBe('upcoming');
    expect(sessionState(s, 5)).toBe('now');
    expect(sessionState(s, 13)).toBe('done');
    expect(sessionState(s, null)).toBe('upcoming');
  });
});
