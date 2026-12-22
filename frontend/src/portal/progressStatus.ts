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
