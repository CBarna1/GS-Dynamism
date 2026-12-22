import { useState } from 'react';
import { parseCriteria, type Challenge, type ChallengeInput } from './types';

const field = 'w-full rounded-lg border border-stone-300 px-3 py-2 text-stone-800 focus:border-orange-400 focus:outline-none focus:ring-2 focus:ring-orange-100';

/** Create or edit a challenge: title, description, criteria (one per line), due date. */
export default function ChallengeForm({ initial, onSave, onCancel, saving }: {
  initial?: Challenge;
  onSave: (input: ChallengeInput) => void;
  onCancel: () => void;
  saving?: boolean;
}) {
  const [title, setTitle] = useState(initial?.title || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [criteria, setCriteria] = useState((initial?.criteria || []).join('\n'));
  const [due, setDue] = useState(initial?.due_at ? initial.due_at.slice(0, 10) : '');

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ title, description, criteria: parseCriteria(criteria), due_at: due ? `${due}T23:59:00+02:00` : null });
      }}
    >
      <div>
        <label htmlFor="ch-title" className="mb-1 block text-sm font-medium text-stone-700">Title</label>
        <input id="ch-title" className={field} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required />
      </div>
      <div>
        <label htmlFor="ch-desc" className="mb-1 block text-sm font-medium text-stone-700">What to do</label>
        <textarea id="ch-desc" className={field} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div>
        <label htmlFor="ch-criteria" className="mb-1 block text-sm font-medium text-stone-700">Criteria, one per line</label>
        <textarea id="ch-criteria" className={field} rows={4} value={criteria} onChange={(e) => setCriteria(e.target.value)}
          placeholder={'Fits on one page\nNo spelling mistakes'} required />
        <p className="mt-1 text-xs text-stone-500">The work passes when every criterion is met.</p>
      </div>
      <div>
        <label htmlFor="ch-due" className="mb-1 block text-sm font-medium text-stone-700">Due date (optional)</label>
        <input id="ch-due" type="date" className={`${field} sm:w-56`} value={due} onChange={(e) => setDue(e.target.value)} />
      </div>
      <div className="flex gap-3">
        <button type="submit" disabled={saving}
          className="rounded-lg bg-orange-500 px-5 py-2.5 font-semibold text-white hover:bg-orange-600 disabled:opacity-50">
          {saving ? 'Saving…' : initial ? 'Save changes' : 'Create challenge'}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-stone-300 px-5 py-2.5 font-medium text-stone-700 hover:bg-stone-50">Cancel</button>
      </div>
    </form>
  );
}
