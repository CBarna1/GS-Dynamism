/** Helpers for the admin Applications page and the applicant's Round 2 upload page. */
import type { StoredAnswers } from './applicationForm';

export type Stage = 'applied' | 'shortlisted' | 'documents_submitted' | 'interview_scheduled' | 'accepted' | 'not_accepted';
export type TabKey = 'applied' | 'shortlisted' | 'documents' | 'interview' | 'decided';

export interface ApplicationDocument {
  id: number;
  kind: 'cv' | 'ps';
  original_name: string;
  size: number;
  updated_at: string;
}

export interface ApplicationRow extends StoredAnswers {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  background: string | null;
  goals: string | null;
  preferences: string | null;
  priority: boolean;
  stage: Stage;
  created_at: string;
  outcome_notified_at: string | null;
  documents: ApplicationDocument[];
  interview: ApplicationInterview | null;
}

export interface ApplicationInterview {
  id: number;
  starts_at: string;
  duration_minutes: number;
  meeting_link: string | null;
  cancelled_at: string | null;
  panelists: Array<{ id: number; name: string }>;
}

export interface Panelist {
  id: number;
  name: string;
  email: string;
}

export const TABS: Array<{ key: TabKey; label: string; stages: Stage[] }> = [
  { key: 'applied', label: 'Applied', stages: ['applied'] },
  { key: 'shortlisted', label: 'Shortlisted', stages: ['shortlisted'] },
  { key: 'documents', label: 'Documents in', stages: ['documents_submitted'] },
  { key: 'interview', label: 'Interview', stages: ['interview_scheduled'] },
  { key: 'decided', label: 'Decided', stages: ['accepted', 'not_accepted'] },
];

export function rowsForTab<T extends { stage: Stage }>(rows: T[], tab: TabKey): T[] {
  const stages = TABS.find((t) => t.key === tab)?.stages ?? [];
  return rows.filter((r) => stages.includes(r.stage));
}

const LABELS: Record<Stage, string> = {
  applied: 'Applied',
  shortlisted: 'Shortlisted',
  documents_submitted: 'Documents submitted',
  interview_scheduled: 'Interview scheduled',
  accepted: 'Accepted',
  not_accepted: 'Not accepted',
};

export const stageLabel = (stage: Stage): string => LABELS[stage];

/** "Shortlisted 5. The emails to A B, C D and E F could not be sent." */
export function failureMessage(failed: Array<{ name: string }>, done: string): string {
  if (!failed.length) return done;
  const names = failed.map((f) => f.name);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${done} The email${names.length === 1 ? '' : 's'} to ${list} could not be sent.`;
}

/** Emails go in batches of this size (the server refuses more per request). */
export const EMAIL_BATCH = 10;

export const noticeTone = (failed: unknown[]): 'success' | 'warning' => (failed.length ? 'warning' : 'success');

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Client-side check before uploading (the server checks again, including the file's contents). */
export function validateUpload(file: { name: string; size: number }): string | null {
  if (!/\.(pdf|docx?)$/i.test(file.name)) return 'Upload a PDF or Word document';
  if (file.size > MAX_UPLOAD_BYTES) return 'Files must be 5 MB or smaller';
  return null;
}

/** "Monday, 1 February 2027 at 23:59 (Zambia time)" */
export function formatZambiaTime(iso: string | null): string {
  if (!iso) return '';
  return `${new Date(iso).toLocaleString('en-GB', {
    timeZone: 'Africa/Lusaka', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })} (Zambia time)`;
}

/** Zambia is UTC+2 all year (no daylight saving): plain arithmetic, never the browser's time zone. */
const ZAMBIA_OFFSET_MS = 2 * 60 * 60 * 1000;

/** '2027-02-01T10:00' (Zambia) → '2027-02-01T08:00:00.000Z'. */
export function zambiaInputToIso(local: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) return '';
  const utc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])) - ZAMBIA_OFFSET_MS;
  return new Date(utc).toISOString();
}

/** '2027-02-01T08:00:00.000Z' → '2027-02-01T10:00' (for a datetime-local input showing Zambia time). */
export function isoToZambiaInput(iso: string | null): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  return new Date(t + ZAMBIA_OFFSET_MS).toISOString().slice(0, 16);
}

export const MEETING_LINK_MESSAGE = 'Enter the meeting link starting with https://';

export function validateMeetingLink(link: string): string | null {
  try {
    return new URL(link.trim()).protocol === 'https:' ? null : MEETING_LINK_MESSAGE;
  } catch {
    return MEETING_LINK_MESSAGE;
  }
}

/** Splits ids into request-sized batches. */
export function inBatches<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

type Named = { id: number; first_name: string; last_name: string };

/**
 * Schedules applicants one by one; stops at the first refusal so the admin can fix it.
 * Returns what was saved, emails that failed, the refusal (if any) and the rows still to do.
 */
export async function scheduleAll<T extends Named>(
  rows: T[],
  post: (id: number) => Promise<{ failed: Array<{ name: string }> }>,
  onStep: (index: number) => void = () => {},
): Promise<{ scheduled: number; failed: Array<{ name: string }>; stopped: string | null; remaining: T[] }> {
  let scheduled = 0;
  const failed: Array<{ name: string }> = [];
  for (const [i, row] of rows.entries()) {
    onStep(i);
    try {
      failed.push(...(await post(row.id)).failed);
      scheduled += 1;
    } catch (err) {
      const message = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Could not schedule.';
      return { scheduled, failed, stopped: `${row.first_name} ${row.last_name}: ${message}`, remaining: rows.slice(i) };
    }
  }
  return { scheduled, failed, stopped: null, remaining: [] };
}
