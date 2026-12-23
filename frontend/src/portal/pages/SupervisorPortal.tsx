import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Mail, Phone, Send } from 'lucide-react';
import api from '../../services/api';
import { errorMessage } from '../../components/cohorts/ui';
import { menteeTypeLabel } from '../../utils/menteeTypes';
import PortalShell from '../components/PortalShell';
import StatusChip from '../../challenges/StatusChip';
import SubmissionView from '../../challenges/SubmissionView';
import { formatDate, type ChallengeWithSubmission, type Submission } from '../../challenges/types';
import { PROGRESS_LABEL, PROGRESS_STYLE, longDate } from '../progressStatus';

interface ProgressNote { id: number; entry_date: string; description: string; status: string; notes: string | null; mentor_name: string | null }

interface MenteeRow { id: number; name: string; email: string; phone: string | null; applicant_status: string | null; graduated_at: string | null; challenges: ChallengeWithSubmission[]; recent_progress: ProgressNote[] }
interface Dashboard {
  supervisor: { first_name: string };
  mentees: MenteeRow[];
  reports: Array<{ id: number; body: string; created_at: string }>;
}

/** Supervisors: their mentees' challenge work (mark it checked) and reports to management. */
export default function SupervisorPortal() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');
  const [report, setReport] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');

  // Bumping `version` reloads the page data
  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    api.get('/supervisors/me').then((res) => {
      setData(res.data.data);
      setError('');
    }).catch((err) => setError(errorMessage(err, 'Could not load your page.')));
  }, [version]);

  const sendReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      await api.post('/supervisors/me/reports', { body: report });
      setReport('');
      setNotice('Report sent to the team.');
      load();
    } catch (err) {
      setError(errorMessage(err, 'Could not send the report.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <PortalShell role="supervisor" title={data ? `Welcome, ${data.supervisor.first_name}` : 'My mentees'}
      subtitle="Help your mentees with their challenges, confirm they did the work, and keep the team informed.">
      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-700">{error}</div>}
      {notice && <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800">{notice}</div>}
      {data && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            {data.mentees.length === 0 && <p className="rounded-2xl border border-dashed border-stone-300 p-8 text-center text-stone-500">No mentees assigned to you yet.</p>}
            {data.mentees.map((m) => (
              <section key={m.id} className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold text-stone-900">{m.name}</h2>
                    <p className="text-sm text-stone-500">{menteeTypeLabel(m.applicant_status)}{m.graduated_at ? ` · graduated ${formatDate(m.graduated_at)}` : ''}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1 text-sm text-stone-600">
                    <a href={`mailto:${m.email}`} className="inline-flex items-center gap-1 hover:text-orange-600"><Mail className="h-4 w-4" /> {m.email}</a>
                    {m.phone && <a href={`tel:${m.phone}`} className="inline-flex items-center gap-1 hover:text-orange-600"><Phone className="h-4 w-4" /> {m.phone}</a>}
                  </div>
                </div>
                <ul className="mt-4 divide-y divide-stone-100">
                  {m.challenges.length === 0 && <li className="py-3 text-sm text-stone-500">No challenges yet.</li>}
                  {m.challenges.map((c) => (
                    <li key={c.id} className="py-3">
                      <div className="flex items-center justify-between gap-3">
                        <p className="font-medium text-stone-800">{c.title}</p>
                        <StatusChip submission={c.submission} />
                      </div>
                      {c.submission && <CheckPanel submission={c.submission} criteria={c.criteria} onChanged={load} />}
                    </li>
                  ))}
                </ul>
                <div className="mt-4 border-t border-stone-100 pt-4">
                  <p className="text-sm font-semibold text-stone-700">Latest progress notes from the mentor</p>
                  {m.recent_progress.length === 0 ? (
                    <p className="mt-2 text-sm text-stone-500">No progress notes yet.</p>
                  ) : (
                    <ul className="mt-2 space-y-3">
                      {m.recent_progress.map((n) => (
                        <li key={n.id} className="border-l-2 border-orange-300 pl-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs text-stone-500">{longDate(n.entry_date)}{n.mentor_name ? ` · ${n.mentor_name}` : ''}</p>
                            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${PROGRESS_STYLE[n.status] || 'bg-stone-100 text-stone-700'}`}>{PROGRESS_LABEL[n.status] || n.status}</span>
                          </div>
                          <p className="mt-1 text-sm text-stone-800">{n.description}</p>
                          {n.notes && <p className="text-xs text-stone-500">{n.notes}</p>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            ))}
          </div>
          <aside className="space-y-4">
            <form onSubmit={sendReport} className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <h2 className="font-semibold text-stone-900">Report to the team</h2>
              <p className="mt-1 text-sm text-stone-500">Progress, concerns, anything management should know.</p>
              <textarea rows={5} value={report} onChange={(e) => setReport(e.target.value)} required
                className="mt-3 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none" />
              <button type="submit" disabled={sending || !report.trim()}
                className="mt-3 inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2 font-semibold text-white hover:bg-orange-600 disabled:opacity-50">
                <Send className="h-4 w-4" /> {sending ? 'Sending…' : 'Send report'}
              </button>
            </form>
            {data.reports.length > 0 && (
              <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                <h2 className="font-semibold text-stone-900">Your reports</h2>
                <ul className="mt-3 space-y-3">
                  {data.reports.map((r) => (
                    <li key={r.id} className="text-sm"><p className="text-xs text-stone-500">{formatDate(r.created_at)}</p><p className="whitespace-pre-wrap text-stone-800">{r.body}</p></li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
        </div>
      )}
    </PortalShell>
  );
}

function CheckPanel({ submission, criteria, onChanged }: { submission: Submission; criteria: string[]; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(submission.supervisor_note || '');
  const [error, setError] = useState('');
  const check = async () => {
    try {
      await api.put(`/challenges/submissions/${submission.id}/check`, { note });
      setOpen(false);
      onChanged();
    } catch (err) {
      setError(errorMessage(err, 'Could not save.'));
    }
  };
  return (
    <div className="mt-2">
      <button type="button" onClick={() => setOpen(!open)} className="text-sm font-medium text-orange-600 hover:underline">
        {open ? 'Hide work' : submission.checked_at ? 'View work (checked)' : 'View and check work'}
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          <SubmissionView submission={submission} criteria={criteria} />
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for the team (optional)"
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none" />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button type="button" onClick={check} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700">
            <CheckCircle2 className="h-4 w-4" /> {submission.checked_at ? 'Update check' : 'Mark as checked: the mentee did this work'}
          </button>
        </div>
      )}
    </div>
  );
}
