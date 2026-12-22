/** Shared helpers for the admin Cohorts and Mentees pages. */

export type CohortStatus = 'scheduled' | 'open' | 'running' | 'ended';

export interface CohortRow {
  id: number;
  number: number;
  status: CohortStatus;
  applications_open_at: string | null;
  applications_close_at: string | null;
  ended_at: string | null;
  programme_starts_on?: string | null;
  mentee_count: number;
  matched_count: number;
  priority_count: number;
}

export interface CohortSummary {
  number: number;
  status: CohortStatus;
  mentees: number;
  matches: number;
  progress_entries: number;
  messages: number;
}

/** "1 Jan 2027" */
export function formatDay(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** "1 Jan 2027, 08:00" */
export function formatDateTime(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

export function statusLabel(cohort: CohortRow): string {
  switch (cohort.status) {
    case 'open': return 'Applications open';
    case 'scheduled': return `Opens ${formatDay(cohort.applications_open_at)}`;
    case 'ended': return `Ended ${formatDay(cohort.ended_at)}`;
    default: return 'Running';
  }
}

/**
 * A <input type="datetime-local"> value ("2027-01-01T08:00") is the admin's
 * local wall-clock time; convert it to an absolute ISO time for the API.
 * `offsetMinutes` (minutes east of UTC, e.g. 120 for Zambia) is for tests;
 * by default the browser's own offset for that date is used.
 */
export function localInputToIso(value: string, offsetMinutes?: number): string {
  const [datePart, timePart = '00:00'] = value.split('T');
  const [y, mo, d] = datePart.split('-').map(Number);
  const [h, mi] = timePart.split(':').map(Number);
  if (offsetMinutes === undefined) return new Date(y, mo - 1, d, h, mi).toISOString();
  return new Date(Date.UTC(y, mo - 1, d, h, mi) - offsetMinutes * 60_000).toISOString();
}

/** ISO time → value for <input type="datetime-local"> in the browser's time zone. */
export function isoToLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * End-cohort dialog gating:
 *  1 = download the backup and tick "saved"
 *  2 = type the cohort number
 *  3 = ready to run
 */
export function endCohortStep(
  state: { downloaded: boolean; savedConfirmed: boolean; typedNumber: string },
  cohortNumber: number,
): 1 | 2 | 3 {
  if (!state.downloaded || !state.savedConfirmed) return 1;
  return state.typedNumber.trim() === String(cohortNumber) ? 3 : 2;
}

export function filenameFromDisposition(header: string | undefined | null, fallback: string): string {
  const match = header?.match(/filename="?([^";]+)"?/i);
  return match ? match[1] : fallback;
}

export type CohortFilter = 'all' | 'none' | number;

/** Reads the Mentees page's ?cohort= value: "none", a cohort number, or anything else → all. */
export function parseCohortParam(value: string | null): CohortFilter {
  if (value === 'none') return 'none';
  const n = Number(value);
  return value && Number.isInteger(n) && n > 0 ? n : 'all';
}

interface FilterableMentee {
  cohort_number?: number | null;
  priority?: boolean;
  application_status: string;
  anonymised_at?: string | null;
}

/** Mentees page filters. "none" means waiting for a cohort, so closed accounts are left out. */
export function filterMentees<T extends FilterableMentee>(
  mentees: T[],
  { cohort, priorityOnly, status }: { cohort: CohortFilter; priorityOnly: boolean; status: string },
): T[] {
  return mentees.filter((m) => {
    if (cohort === 'none' && (m.cohort_number != null || m.anonymised_at)) return false;
    if (typeof cohort === 'number' && m.cohort_number !== cohort) return false;
    if (priorityOnly && !m.priority) return false;
    return status === 'all' || m.application_status === status;
  });
}
