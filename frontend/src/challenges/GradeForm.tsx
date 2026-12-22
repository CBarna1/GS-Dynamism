import { useState } from 'react';
import api from '../services/api';
import { errorMessage } from '../components/cohorts/ui';
import type { Submission } from './types';

/** Tick each criterion met and leave feedback. All met = passed. */
export default function GradeForm({ submission, criteria, onGraded }: { submission: Submission; criteria: string[]; onGraded: () => void }) {
  const [met, setMet] = useState<boolean[]>(criteria.map((_, i) => Boolean(submission.criteria_met?.[i])));
  const [feedback, setFeedback] = useState(submission.feedback || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const all = met.every(Boolean);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await api.put(`/challenges/submissions/${submission.id}/grade`, { criteria_met: met, feedback });
      onGraded();
    } catch (err) {
      setError(errorMessage(err, 'Could not save the grade.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
      <p className="text-sm font-semibold text-stone-800">Grade this work</p>
      {criteria.map((c, i) => (
        <label key={c} className="flex items-start gap-2 text-sm text-stone-700">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-orange-500" checked={met[i]}
            onChange={(e) => setMet((prev) => prev.map((v, j) => (j === i ? e.target.checked : v)))} />
          {c}
        </label>
      ))}
      <textarea rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="Feedback for the mentee (optional)"
        className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none" />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button type="button" onClick={save} disabled={saving}
        className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${all ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-amber-600 hover:bg-amber-700'}`}>
        {saving ? 'Saving…' : all ? 'Save: passed' : 'Save: needs more work'}
      </button>
    </div>
  );
}
