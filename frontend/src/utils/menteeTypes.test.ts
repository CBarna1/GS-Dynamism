import { describe, expect, it } from 'vitest';
import { menteeTypeLabel, hasMentor } from './menteeTypes';

describe('mentee types', () => {
  it('labels each type and says when none is set', () => {
    expect(menteeTypeLabel('emerging_professional')).toBe('Emerging Professional');
    expect(menteeTypeLabel(null)).toBe('Type not set');
  });
  it('only graduands and emerging professionals have a mentor', () => {
    expect(hasMentor('graduand')).toBe(true);
    expect(hasMentor('student')).toBe(false);
    expect(hasMentor(undefined)).toBe(false);
  });
});
