// Challenges as the API returns them (backend lib/challenges.js).

export interface Submission {
  id: number;
  body: string | null;
  file_name: string | null;
  has_file: boolean;
  submitted_at: string;
  criteria_met: boolean[] | null;
  feedback: string | null;
  passed: boolean | null;
  graded_at: string | null;
  checked_at: string | null;
  supervisor_note: string | null;
}

export interface Challenge {
  id: number;
  cohort_id: number | null;
  mentor_id: number | null;
  kind: 'programme' | 'mentor';
  title: string;
  description: string | null;
  criteria: string[];
  due_at: string | null;
  created_at: string;
}

export interface ChallengeWithSubmission extends Challenge { submission: Submission | null }

export interface Board extends Challenge {
  mentees: Array<{ id: number; name: string; submission: Submission | null }>;
}

export interface ChallengeInput { title: string; description: string; criteria: string[]; due_at: string | null }

export type SubmissionStatus = 'not_submitted' | 'submitted' | 'needs_work' | 'passed';

export function submissionStatus(s: Submission | null | undefined): SubmissionStatus {
  if (!s) return 'not_submitted';
  if (s.passed === true) return 'passed';
  if (s.passed === false) return 'needs_work';
  return 'submitted';
}

export const STATUS_LABEL: Record<SubmissionStatus, string> = {
  not_submitted: 'Not submitted',
  submitted: 'Waiting for grading',
  needs_work: 'Needs more work',
  passed: 'Passed',
};

export const STATUS_STYLE: Record<SubmissionStatus, string> = {
  not_submitted: 'bg-stone-100 text-stone-600',
  submitted: 'bg-sky-100 text-sky-800',
  needs_work: 'bg-amber-100 text-amber-800',
  passed: 'bg-emerald-100 text-emerald-800',
};

/** Criteria typed one per line → a clean list. */
export const parseCriteria = (text: string) => text.split('\n').map((c) => c.trim()).filter(Boolean);

export const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

/** How many of a board's mentees are in each state. */
export function boardCounts(board: Board): Record<SubmissionStatus, number> {
  const counts: Record<SubmissionStatus, number> = { not_submitted: 0, submitted: 0, needs_work: 0, passed: 0 };
  for (const m of board.mentees) counts[submissionStatus(m.submission)] += 1;
  return counts;
}

/** A mentee's challenge counts by status, as the dashboards receive them. */
export interface ChallengeCounts { total: number; passed: number; waiting: number; needs_work: number; not_submitted: number }

/** The non-zero counts as one line, e.g. "1 passed · 1 waiting for grading". */
export function challengeCountsLine(c: ChallengeCounts): string {
  if (!c.total) return 'No challenges yet';
  const parts = [
    c.passed ? `${c.passed} passed` : '',
    c.waiting ? `${c.waiting} waiting for grading` : '',
    c.needs_work ? `${c.needs_work} need${c.needs_work === 1 ? 's' : ''} more work` : '',
    c.not_submitted ? `${c.not_submitted} not handed in` : '',
  ];
  return parts.filter(Boolean).join(' · ');
}
