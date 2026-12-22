// Mentee types: the applicant type from the application form.
// Graduands and emerging professionals get a mentor; students do not.

export const MENTEE_TYPES = [
  { value: 'student', label: 'Student' },
  { value: 'graduand', label: 'Graduand/Graduate' },
  { value: 'emerging_professional', label: 'Emerging Professional' },
  { value: 'other', label: 'Other' },
] as const;

export function menteeTypeLabel(type: string | null | undefined): string {
  return MENTEE_TYPES.find((t) => t.value === type)?.label || 'Type not set';
}

export const hasMentor = (type: string | null | undefined) => type === 'graduand' || type === 'emerging_professional';
