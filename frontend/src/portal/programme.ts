// The 12-week programme as the mentee dashboard receives it (see backend lib/menteeTypes.js).

export interface Session { from: number; to: number; title: string; description: string }

export interface Programme {
  type: string | null;
  cohort_number: number | null;
  starts_on: string | null;
  week: number | null; // 0 before the start, 1-12 during, 13 after; null without a start date
  has_mentor: boolean;
  schedule: Session[];
}

export const PROGRAMME_WEEKS = 12;

/** One line saying where the mentee is in the programme. */
export function weekLabel(p: Programme): string {
  if (p.week === null) return 'Start date to be announced';
  if (p.week === 0) return `Starts ${new Date(`${p.starts_on}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`;
  if (p.week > PROGRAMME_WEEKS) return 'Programme complete';
  return `Week ${p.week} of ${PROGRAMME_WEEKS}`;
}

export type SessionState = 'done' | 'now' | 'upcoming';

export function sessionState(s: Session, week: number | null): SessionState {
  if (week === null || week < s.from) return 'upcoming';
  return week > s.to ? 'done' : 'now';
}
