import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { downloadFile } from '../utils/download';
import { formatDateTime, statusLabel, type CohortRow } from '../utils/cohorts';
import OpenApplicationsDialog from '../components/cohorts/OpenApplicationsDialog';
import EndCohortDialog from '../components/cohorts/EndCohortDialog';
import { errorMessage, inputClass, primaryButton, primaryStyle, secondaryButton } from '../components/cohorts/ui';

const statusColours: Record<CohortRow['status'], string> = {
  open: 'bg-green-100 text-green-800',
  scheduled: 'bg-blue-100 text-blue-800',
  running: 'bg-orange-100 text-orange-800',
  ended: 'bg-gray-200 text-gray-600',
};

/** Admin: cohorts, applications, board exports and end of cohort, in one place. */
export default function Cohorts() {
  const [cohorts, setCohorts] = useState<CohortRow[]>([]);
  const [unassigned, setUnassigned] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState<{ kind: 'open' } | { kind: 'edit' | 'end'; cohort: CohortRow } | null>(null);
  const [pastNumber, setPastNumber] = useState('');
  const [showPast, setShowPast] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get('/cohorts');
      setCohorts(res.data.data.cohorts);
      setUnassigned(res.data.data.unassigned_count);
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Could not load cohorts.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const nextNumber = cohorts.reduce((max, c) => Math.max(max, c.number), 0) + 1;
  const intake = cohorts.find((c) => c.status === 'open' || c.status === 'scheduled');

  const run = async (action: () => Promise<unknown>, success: string) => {
    setError('');
    try {
      await action();
      setNotice(success);
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Something went wrong.'));
    }
  };

  const exportCsv = (cohort: CohortRow | null) =>
    run(
      () => downloadFile(cohort ? `/cohorts/${cohort.id}/export.csv` : '/cohorts/export.csv',
        cohort ? `guiding-stars-cohort-${cohort.number}.csv` : 'guiding-stars-all-cohorts.csv'),
      'Export downloaded.',
    );

  const closeDialog = () => setDialog(null);
  const afterSave = (message: string) => {
    setDialog(null);
    setNotice(message);
    load();
  };

  const linkButton = 'text-sm font-medium text-orange-600 hover:text-orange-700 hover:underline';

  return (
    <div className="min-h-screen p-4 md:p-6">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-gray-800 md:text-3xl">Cohorts</h2>
            <p className="mt-1 text-gray-600">Open applications, export board reports and close finished cohorts.</p>
          </div>
          <div className="text-right">
            <button type="button" className={primaryButton} style={primaryStyle} disabled={Boolean(intake)}
              onClick={() => setDialog({ kind: 'open' })}>
              Open applications for Cohort {nextNumber}
            </button>
            {intake && (
              <p className="mt-1 text-xs text-gray-500">Cohort {intake.number} already has applications open or scheduled.</p>
            )}
          </div>
        </div>

        {notice && (
          <div className="mb-4 flex items-center justify-between rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-green-800">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice('')} aria-label="Dismiss">×</button>
          </div>
        )}
        {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-700">{error}</div>}

        <div className="overflow-x-auto rounded-2xl bg-white shadow">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-4 py-3">Cohort</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Applications</th>
                <th className="px-4 py-3">Programme starts</th>
                <th className="px-4 py-3 text-right">Mentees</th>
                <th className="px-4 py-3 text-right">Matched</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-gray-500">Loading…</td></tr>
              )}
              {!loading && cohorts.map((c) => (
                <tr key={c.id} className="border-b last:border-0">
                  <td className="px-4 py-3 font-semibold text-gray-800">Cohort {c.number}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusColours[c.status]}`}>{statusLabel(c)}</span>
                  </td>
                  <td className="px-4 py-3 text-gray-600">
                    {c.applications_open_at
                      ? `${formatDateTime(c.applications_open_at)} – ${formatDateTime(c.applications_close_at)}`
                      : '—'}
                  </td>
                  <td className="px-4 py-3">
                    {c.status === 'ended' ? (c.programme_starts_on || '—') : (
                      <input type="date" aria-label={`Programme start for Cohort ${c.number}`}
                        className="rounded-lg border border-gray-300 px-2 py-1 text-sm focus:border-orange-400 focus:outline-none"
                        value={c.programme_starts_on || ''}
                        onChange={(e) => run(() => api.put(`/cohorts/${c.id}/programme-start`, { starts_on: e.target.value || null }),
                          e.target.value ? `Cohort ${c.number}'s programme starts ${e.target.value}. Mentees see their week on their dashboard.` : `Start date cleared for Cohort ${c.number}.`)} />
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {c.mentee_count}
                    {c.priority_count > 0 && <span className="ml-1 text-xs text-orange-600">({c.priority_count} priority)</span>}
                  </td>
                  <td className="px-4 py-3 text-right">{c.matched_count}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-3">
                      <button type="button" className={linkButton} onClick={() => exportCsv(c)}>Export</button>
                      {(c.status === 'open' || c.status === 'scheduled') && (
                        <button type="button" className={linkButton} onClick={() => setDialog({ kind: 'edit', cohort: c })}>Edit dates</button>
                      )}
                      {c.status === 'open' && (
                        <button type="button" className={linkButton}
                          onClick={() => window.confirm(`Close applications for Cohort ${c.number} now?`)
                            && run(() => api.post(`/cohorts/${c.id}/close-now`), `Applications for Cohort ${c.number} closed.`)}>
                          Close now
                        </button>
                      )}
                      {c.status === 'running' && c.mentee_count > 0 && (
                        <button type="button" className="text-sm font-medium text-red-600 hover:underline"
                          onClick={() => setDialog({ kind: 'end', cohort: c })}>
                          End cohort
                        </button>
                      )}
                      {c.status === 'ended' && c.mentee_count === 0 && (
                        <button type="button" className={linkButton}
                          onClick={() => run(() => api.post(`/cohorts/${c.id}/reopen`), `Cohort ${c.number} reopened. You can assign mentees to it now.`)}>
                          Reopen
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && (
                <tr className="bg-gray-50">
                  <td className="px-4 py-3 text-gray-700" colSpan={4}>Not assigned to a cohort</td>
                  <td className="px-4 py-3 text-right font-semibold">{unassigned}</td>
                  <td />
                  <td className="px-4 py-3">
                    {unassigned > 0 && <Link to="/mentees?cohort=none" className={linkButton}>Assign ▸</Link>}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            {!showPast ? (
              <button type="button" className="text-sm text-gray-600 hover:underline" onClick={() => setShowPast(true)}>
                Add a past cohort record (to tag earlier mentees)
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <input className={`${inputClass} w-28`} inputMode="numeric" placeholder="e.g. 5" value={pastNumber}
                  onChange={(e) => setPastNumber(e.target.value)} />
                <button type="button" className={secondaryButton}
                  onClick={() => run(() => api.post('/cohorts/past', { number: Number(pastNumber) }), `Cohort ${pastNumber} added.`)
                    .then(() => { setPastNumber(''); setShowPast(false); })}>
                  Add
                </button>
                <button type="button" className="text-sm text-gray-500" onClick={() => setShowPast(false)}>Cancel</button>
              </div>
            )}
          </div>
          <button type="button" className={secondaryButton} onClick={() => exportCsv(null)}>Export all cohorts</button>
        </div>
      </div>

      {dialog?.kind === 'open' && (
        <OpenApplicationsDialog nextNumber={nextNumber} onClose={closeDialog}
          onSaved={() => afterSave(`Applications scheduled for Cohort ${nextNumber}.`)} />
      )}
      {dialog?.kind === 'edit' && (
        <OpenApplicationsDialog nextNumber={nextNumber} editing={dialog.cohort} onClose={closeDialog}
          onSaved={() => afterSave(`Dates updated for Cohort ${dialog.cohort.number}.`)} />
      )}
      {dialog?.kind === 'end' && (
        <EndCohortDialog cohort={dialog.cohort} onClose={closeDialog} onEnded={afterSave} />
      )}
    </div>
  );
}
