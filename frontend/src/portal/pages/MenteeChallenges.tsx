import { useCallback, useEffect, useState } from 'react';
import { GraduationCap, Paperclip } from 'lucide-react';
import api from '../../services/api';
import { errorMessage } from '../../components/cohorts/ui';
import PortalShell from '../components/PortalShell';
import StatusChip from '../../challenges/StatusChip';
import SubmissionView from '../../challenges/SubmissionView';
import { formatDate, submissionStatus, type ChallengeWithSubmission } from '../../challenges/types';

interface Mine { challenges: ChallengeWithSubmission[]; progress: { total: number; passed: number; ready: boolean }; graduated_at: string | null }

/** The mentee's challenges: what to do, the criteria, handing in work and the grade. */
export default function MenteeChallenges() {
  const [data, setData] = useState<Mine | null>(null);
  const [error, setError] = useState('');

  // Bumping `version` reloads the page data
  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    api.get('/challenges/mine').then((res) => {
      setData(res.data.data);
      setError('');
    }).catch((err) => setError(errorMessage(err, 'Could not load your challenges.')));
  }, [version]);

  const progress = data?.progress;
  return (
    <PortalShell role="mentee" title="Challenges" subtitle="Hand in your work for each challenge. It passes when every criterion is met.">
      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-700">{error}</div>}
      {!data && !error && <p className="text-stone-500">Loading…</p>}
      {data && (
        <div className="space-y-5">
          {data.graduated_at ? (
            <div className="flex items-center gap-3 rounded-2xl bg-emerald-600 p-5 text-white">
              <GraduationCap className="h-8 w-8" aria-hidden="true" />
              <div><p className="text-lg font-semibold">You have graduated!</p><p className="text-emerald-50">Congratulations from the Guiding Stars team.</p></div>
            </div>
          ) : progress && progress.total > 0 && (
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="font-semibold text-stone-900">{progress.passed} of {progress.total} challenges passed</p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-stone-100">
                <div className="h-full rounded-full bg-emerald-500" style={{ width: `${(progress.passed / progress.total) * 100}%` }} />
              </div>
              <p className="mt-2 text-sm text-stone-500">{progress.ready ? 'All passed. The team will confirm your graduation.' : 'Pass every challenge to graduate.'}</p>
            </div>
          )}
          {data.challenges.length === 0 && (
            <p className="rounded-2xl border border-dashed border-stone-300 p-8 text-center text-stone-500">No challenges yet. They will appear here when the team or your mentor sets them.</p>
          )}
          {data.challenges.map((c) => <ChallengeCard key={c.id} challenge={c} onChanged={load} />)}
        </div>
      )}
    </PortalShell>
  );
}

function ChallengeCard({ challenge, onChanged }: { challenge: ChallengeWithSubmission; onChanged: () => void }) {
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const status = submissionStatus(challenge.submission);
  const canSubmit = status !== 'passed';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const form = new FormData();
      form.append('body', text);
      if (file) form.append('file', file);
      await api.post(`/challenges/${challenge.id}/submit`, form);
      setText('');
      setFile(null);
      onChanged();
    } catch (err) {
      setError(errorMessage(err, 'Could not hand in your work.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <article className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-orange-600">{challenge.kind === 'programme' ? 'Programme challenge' : 'From your mentor'}</p>
          <h2 className="mt-1 text-lg font-semibold text-stone-900">{challenge.title}</h2>
          {challenge.due_at && <p className="text-sm text-stone-500">Due {formatDate(challenge.due_at)}</p>}
        </div>
        <StatusChip submission={challenge.submission} />
      </div>
      {challenge.description && <p className="mt-3 whitespace-pre-wrap text-stone-700">{challenge.description}</p>}
      <div className="mt-3">
        <p className="text-sm font-medium text-stone-700">Criteria</p>
        <ul className="mt-1 list-inside list-disc text-sm text-stone-600">{challenge.criteria.map((c) => <li key={c}>{c}</li>)}</ul>
      </div>
      {challenge.submission && (
        <div className="mt-4 border-t border-stone-100 pt-4">
          <p className="mb-2 text-sm font-medium text-stone-700">Your work</p>
          <SubmissionView submission={challenge.submission} criteria={challenge.criteria} />
        </div>
      )}
      {canSubmit && (
        <form onSubmit={submit} className="mt-4 space-y-3 border-t border-stone-100 pt-4">
          <p className="text-sm font-medium text-stone-700">{challenge.submission ? 'Hand in again' : 'Hand in your work'}</p>
          <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write your answer, or add a link to your work"
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none focus:ring-2 focus:ring-orange-100" />
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">
            <Paperclip className="h-4 w-4" aria-hidden="true" />
            {file ? file.name : 'Attach a file (PDF, Word, PowerPoint, Excel or image, up to 10 MB)'}
            <input type="file" className="sr-only" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div>
            <button type="submit" disabled={saving || (!text.trim() && !file)}
              className="rounded-lg bg-orange-500 px-5 py-2.5 font-semibold text-white hover:bg-orange-600 disabled:opacity-50">
              {saving ? 'Sending…' : 'Hand in'}
            </button>
          </div>
        </form>
      )}
    </article>
  );
}
