import { useState } from 'react';
import api from '../../services/api';
import { errorMessage } from '../../components/cohorts/ui';
import { PROGRESS_LABEL, emptyNote, noteFromEntry, notePayload, type NoteForm } from '../progressStatus';

const field = 'w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none';

/**
 * Adds a progress note for `menteeId`, or edits `entry` when given. Calls
 * `onSaved` after a successful save.
 */
export default function ProgressNoteForm({ menteeId, entry, onSaved, onCancel }: {
  menteeId?: number;
  entry?: { id: number; entry_date: string; description: string; status: string; notes: string | null };
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<NoteForm>(entry ? noteFromEntry(entry) : emptyNote());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k: keyof NoteForm) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = notePayload(form);
    if (!payload.ok) { setError(payload.error); return; }
    setSaving(true);
    try {
      if (entry) await api.put(`/progress/${entry.id}`, payload.body);
      else await api.post('/progress', { ...payload.body, mentee_id: menteeId });
      onSaved();
    } catch (err) {
      setError(errorMessage(err, 'Could not save the note. Please try again.'));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="mt-3 space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-stone-700">Date
          <input type="date" value={form.entry_date} onChange={set('entry_date')} className={`${field} mt-1 bg-white`} required />
        </label>
        <label className="block text-sm font-medium text-stone-700">Status
          <select value={form.status} onChange={set('status')} className={`${field} mt-1 bg-white`}>
            {Object.entries(PROGRESS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>
      <label className="block text-sm font-medium text-stone-700">What happened
        <textarea value={form.description} onChange={set('description')} rows={3} className={`${field} mt-1 bg-white`} placeholder="e.g. Set three goals for the programme" />
      </label>
      <label className="block text-sm font-medium text-stone-700">Notes (optional)
        <textarea value={form.notes} onChange={set('notes')} rows={2} className={`${field} mt-1 bg-white`} placeholder="Anything to follow up next time" />
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50">
          {saving ? 'Saving…' : entry ? 'Save changes' : 'Add note'}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-white">Cancel</button>
      </div>
    </form>
  );
}
