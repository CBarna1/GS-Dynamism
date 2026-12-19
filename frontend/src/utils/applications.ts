/** Helpers for the admin Applications page and the applicant's Round 2 upload page. */

export type Stage = 'applied' | 'shortlisted' | 'documents_submitted' | 'accepted' | 'not_accepted';
export type TabKey = 'applied' | 'shortlisted' | 'documents' | 'decided';

export interface ApplicationDocument {
  id: number;
  kind: 'cv' | 'ps';
  original_name: string;
  size: number;
  updated_at: string;
}

export interface ApplicationRow {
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
}

export const TABS: Array<{ key: TabKey; label: string; stages: Stage[] }> = [
  { key: 'applied', label: 'Applied', stages: ['applied'] },
  { key: 'shortlisted', label: 'Shortlisted', stages: ['shortlisted'] },
  { key: 'documents', label: 'Documents in', stages: ['documents_submitted'] },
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
