// Mentor progress entries (on track, needs attention, milestone completed).

export const PROGRESS_LABEL: Record<string, string> = {
  on_track: 'On track',
  needs_attention: 'Needs attention',
  milestone_completed: 'Milestone completed',
};

export const PROGRESS_STYLE: Record<string, string> = {
  on_track: 'bg-emerald-100 text-emerald-800',
  needs_attention: 'bg-amber-100 text-amber-800',
  milestone_completed: 'bg-sky-100 text-sky-800',
};

export const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export interface NoteForm { entry_date: string; description: string; status: string; notes: string }

const pad = (n: number) => String(n).padStart(2, '0');

/** A blank note dated today (local date), on track. */
export function emptyNote(now = new Date()): NoteForm {
  return { entry_date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`, description: '', status: 'on_track', notes: '' };
}

/** An existing note's values, ready to edit. */
export function noteFromEntry(e: { entry_date: string; description: string; status: string; notes: string | null }): NoteForm {
  return { entry_date: e.entry_date, description: e.description, status: e.status, notes: e.notes || '' };
}

/** The trimmed body to send, or the reason it can't be sent. */
export function notePayload(f: NoteForm): { ok: true; body: NoteForm } | { ok: false; error: string } {
  const description = f.description.trim();
  if (!description) return { ok: false, error: 'Describe the progress' };
  return { ok: true, body: { entry_date: f.entry_date, description, status: f.status, notes: f.notes.trim() } };
}
