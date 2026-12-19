import { Fragment, useCallback, useEffect, useState } from 'react';
import api from '../services/api';
import { downloadFile } from '../utils/download';
import { isoToLocalInput, localInputToIso, type CohortRow } from '../utils/cohorts';
import {
  EMAIL_BATCH, TABS, failureMessage, formatZambiaTime, inBatches, noticeTone, rowsForTab, stageLabel,
  type ApplicationRow, type Panelist, type Stage, type TabKey,
} from '../utils/applications';
import ScheduleInterviewDialog from '../components/applications/ScheduleInterviewDialog';
import PanelistsDialog from '../components/applications/PanelistsDialog';
import { errorMessage, inputClass, primaryButton, primaryStyle, secondaryButton } from '../components/cohorts/ui';

interface ApplicationsData {
  cohort: { id: number; number: number; round2_deadline: string | null };
  counts: Record<Stage, number>;
  rows: ApplicationRow[];
}

const stageColours: Record<Stage, string> = {
  applied: 'bg-gray-100 text-gray-700',
  shortlisted: 'bg-blue-100 text-blue-800',
  documents_submitted: 'bg-orange-100 text-orange-800',
  interview_scheduled: 'bg-purple-100 text-purple-800',
  accepted: 'bg-green-100 text-green-800',
  not_accepted: 'bg-red-100 text-red-700',
};

/** Admin: Round 2 for one cohort — shortlist, documents, decisions, outcome emails. */
export default function Applications() {
  const [cohorts, setCohorts] = useState<CohortRow[]>([]);
  const [cohortId, setCohortId] = useState<number | null>(null);
  const [data, setData] = useState<ApplicationsData | null>(null);
  const [tab, setTab] = useState<TabKey>('applied');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [expanded, setExpanded] = useState<number | null>(null);
  const [panelists, setPanelists] = useState<Panelist[]>([]);
  // Applicants in the open schedule dialog (a snapshot: reloading the list doesn't change it)
  const [scheduling, setScheduling] = useState<ApplicationRow[] | null>(null);
  const [managingPanel, setManagingPanel] = useState(false);

  const loadPanelists = useCallback(async () => {
    try {
      setPanelists((await api.get('/applications/panelists')).data.data);
    } catch (err) {
      setError(errorMessage(err, 'Could not load panelists.'));
    }
  }, []);

  useEffect(() => {
    loadPanelists();
  }, [loadPanelists]);
  const [deadlineInput, setDeadlineInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [tone, setTone] = useState<'success' | 'warning'>('success');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');

  // Cohorts: not ended; default to the one taking applications, else the newest
  useEffect(() => {
    api.get('/cohorts')
      .then((res) => {
        const open = (res.data.data.cohorts as CohortRow[]).filter((c) => c.status !== 'ended');
        setCohorts(open);
        const preferred = open.find((c) => c.status === 'open') ?? open[0];
        if (preferred) setCohortId(preferred.id);
      })
      .catch((err) => setError(errorMessage(err, 'Could not load cohorts.')));
  }, []);

  const load = useCallback(async () => {
    if (!cohortId) return;
    try {
      const res = await api.get('/applications', { params: { cohort_id: cohortId } });
      setData(res.data.data);
      setDeadlineInput(isoToLocalInput(res.data.data.cohort.round2_deadline));
      setSelected(new Set());
    } catch (err) {
      setError(errorMessage(err, 'Could not load applications.'));
    }
  }, [cohortId]);

  useEffect(() => {
    load();
  }, [load]);

  /** An action returns its message and whether anyone was missed (warning instead of success). */
  const run = async (action: () => Promise<string | { text: string; failed: unknown[] }>) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const out = await action();
      setNotice(typeof out === 'string' ? out : out.text);
      setTone(typeof out === 'string' ? 'success' : noticeTone(out.failed));
    } catch (err) {
      setError(errorMessage(err, 'Something went wrong.'));
    } finally {
      setProgress('');
      setBusy(false);
      await load();
    }
  };

  const ids = [...selected];
  const visible = data ? rowsForTab(data.rows, tab) : [];
  const allSelected = visible.length > 0 && visible.every((r) => selected.has(r.id));
  const toggle = (id: number) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const saveDeadline = () => run(async () => {
    await api.put(`/cohorts/${cohortId}/round2-deadline`, { deadline: deadlineInput ? localInputToIso(deadlineInput) : null });
    return 'Round 2 deadline saved.';
  });

  const shortlist = (resend: boolean) => run(async () => {
    // Batches of EMAIL_BATCH, one after another, so no request runs long
    let shortlisted = 0;
    const failed: Array<{ name: string }> = [];
    for (let i = 0; i < ids.length; i += EMAIL_BATCH) {
      setProgress(`Sending ${Math.min(i + EMAIL_BATCH, ids.length)} of ${ids.length}…`);
      const res = await api.post(resend ? '/applications/resend-link' : '/applications/shortlist', { mentee_ids: ids.slice(i, i + EMAIL_BATCH) });
      shortlisted += res.data.data.shortlisted;
      failed.push(...res.data.data.failed);
    }
    const text = failureMessage(failed, resend ? `New link sent to ${shortlisted}.` : `Shortlisted ${shortlisted}. Upload links sent.`);
    return { text: failed.length ? `${text} Use Resend link on the Shortlisted tab for them.` : text, failed };
  });

  const decide = (outcome: 'accepted' | 'not_accepted') => run(async () => {
    // Batches: Not accepted can email panels (cancellations)
    let updated = 0;
    const failed: Array<{ name: string }> = [];
    const batches = inBatches(ids, EMAIL_BATCH);
    for (const [i, batch] of batches.entries()) {
      if (batches.length > 1) setProgress(`Saving ${Math.min((i + 1) * EMAIL_BATCH, ids.length)} of ${ids.length}…`);
      const res = await api.post('/applications/decide', { mentee_ids: batch, outcome });
      updated += res.data.data.updated;
      failed.push(...res.data.data.failed);
    }
    const text = `${updated} marked ${outcome === 'accepted' ? 'Accepted' : 'Not accepted'}. Applicants are not emailed until you send outcome emails.`;
    // Not accepted before an interview cancels it for the panel; name any panelist the email missed
    return { text: failed.length ? `${text} The cancellation to ${failed.map((f) => f.name).join(', ')} could not be sent.` : text, failed };
  });

  const unsent = data ? data.rows.filter((r) => (r.stage === 'accepted' || r.stage === 'not_accepted') && !r.outcome_notified_at).length : 0;
  const undecided = data ? data.counts.applied + data.counts.shortlisted + data.counts.documents_submitted + data.counts.interview_scheduled : 0;

  const sendOutcomes = () => {
    const warning = undecided > 0 ? `\n\n${undecided} applicants have no decision yet and will not be emailed.` : '';
    if (!window.confirm(`Send outcome emails to ${unsent} applicants of Cohort ${data?.cohort.number}?${warning}`)) return;
    run(async () => {
      // Batches until nobody is left; people who fail are skipped for the rest of this click
      let sent = 0;
      const failed: Array<{ id: number; name: string }> = [];
      for (;;) {
        setProgress(`Sent ${sent} so far…`);
        const res = await api.post('/applications/send-outcomes', { cohort_id: cohortId, skip_ids: failed.map((f) => f.id) });
        sent += res.data.data.sent;
        failed.push(...res.data.data.failed);
        if (res.data.data.remaining === 0) break;
      }
      return { text: failureMessage(failed, `Sent ${sent} outcome emails.${failed.length ? ' Click again to retry the failed ones.' : ''}`), failed };
    });
  };

  const moveBack = (row: ApplicationRow) => run(async () => {
    const res = await api.post(`/applications/${row.id}/move-back`);
    const { stage, failed } = res.data.data;
    const cancelled = row.stage === 'interview_scheduled' ? ' Their interview was cancelled and everyone was told.' : '';
    return { text: failureMessage(failed, `${row.first_name} ${row.last_name} moved back to ${stageLabel(stage)}.${cancelled}`), failed };
  });

  const actionBar = () => {
    const none = ids.length === 0 || busy;
    const notAccepted = (
      <button type="button" className={secondaryButton} disabled={none} onClick={() => decide('not_accepted')}>Not accepted</button>
    );
    switch (tab) {
      case 'applied':
        return (
          <>
            <button type="button" className={primaryButton} style={primaryStyle} disabled={none || !data?.cohort.round2_deadline}
              title={data?.cohort.round2_deadline ? '' : 'Set the Round 2 deadline first'} onClick={() => shortlist(false)}>
              Shortlist & send upload links
            </button>
            {notAccepted}
          </>
        );
      case 'shortlisted':
        return (
          <>
            <button type="button" className={secondaryButton} disabled={none} onClick={() => shortlist(true)}>Resend link</button>
            {notAccepted}
          </>
        );
      case 'documents':
        return (
          <>
            <button type="button" className={primaryButton} style={primaryStyle} disabled={none} onClick={() => setScheduling(data ? data.rows.filter((r) => selected.has(r.id)) : null)}>Schedule interview</button>
            {notAccepted}
          </>
        );
      case 'interview':
        return (
          <>
            <button type="button" className={secondaryButton} disabled={busy || ids.length !== 1} title="Select one applicant"
              onClick={() => setScheduling(data ? data.rows.filter((r) => selected.has(r.id)) : null)}>
              Edit interview
            </button>
            <button type="button" className={primaryButton} style={primaryStyle} disabled={none} onClick={() => decide('accepted')}>Accept</button>
            {notAccepted}
          </>
        );
      default:
        return (
          <button type="button" className={primaryButton} style={primaryStyle} disabled={busy || unsent === 0} onClick={sendOutcomes}>
            Send outcome emails ({unsent})
          </button>
        );
    }
  };

  const documentLinks = (row: ApplicationRow) => (['cv', 'ps'] as const).map((kind) => {
    const doc = row.documents.find((d) => d.kind === kind);
    const label = kind === 'cv' ? 'CV' : 'PS';
    return doc ? (
      <button key={kind} type="button" className="mr-3 text-sm font-medium text-orange-600 hover:underline"
        onClick={(e) => { e.stopPropagation(); downloadFile(`/applications/documents/${doc.id}`, doc.original_name).catch((err) => setError(errorMessage(err, 'Download failed.'))); }}>
        {label} ✓
      </button>
    ) : <span key={kind} className="mr-3 text-sm text-gray-400">{label} –</span>;
  });

  return (
    <div className="min-h-screen p-4 md:p-6">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-gray-800 md:text-3xl">Applications</h2>
            <p className="mt-1 text-gray-600">Shortlist, collect CVs and personal statements, decide, then send outcome emails.</p>
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            Cohort
            <select className={`${inputClass} w-36`} value={cohortId ?? ''} onChange={(e) => setCohortId(Number(e.target.value))}>
              {cohorts.map((c) => <option key={c.id} value={c.id}>Cohort {c.number}</option>)}
            </select>
          </label>
        </div>

        {progress && <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-blue-800">{progress} Keep this page open.</div>}
        {notice && (
          <div className={`mb-4 rounded-lg border px-4 py-3 ${tone === 'warning' ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-green-200 bg-green-50 text-green-800'}`}>
            {notice}
          </div>
        )}
        {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-700">{error}</div>}
        {!cohorts.length && !error && <p className="text-gray-600">No running cohorts. Open applications on the Cohorts page first.</p>}

        {data && (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl bg-white p-4 shadow">
              <span className="text-sm font-medium text-gray-700">Round 2 deadline</span>
              <input type="datetime-local" className={`${inputClass} w-56`} value={deadlineInput} onChange={(e) => setDeadlineInput(e.target.value)} />
              <button type="button" className={secondaryButton} disabled={busy} onClick={saveDeadline}>Save</button>
              <span className="text-sm text-gray-500">
                {data.cohort.round2_deadline ? `Uploads close ${formatZambiaTime(data.cohort.round2_deadline)}` : 'Not set: needed before shortlisting.'}
              </span>
            </div>

            <div className="overflow-hidden rounded-2xl bg-white shadow">
              <div className="flex flex-wrap border-b">
                {TABS.map((t) => {
                  const count = t.stages.reduce((sum, s) => sum + (data.counts[s] || 0), 0);
                  return (
                    <button key={t.key} type="button" onClick={() => { setTab(t.key); setSelected(new Set()); }}
                      className="px-4 py-3 text-sm font-medium"
                      style={tab === t.key ? { borderBottom: '2px solid #FF9148', color: '#E8722E' } : { color: '#6b7280' }}>
                      {t.label} ({count})
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-3 border-b bg-gray-50 px-4 py-3">
                {tab !== 'decided' && <span className="text-sm text-gray-600">{ids.length} selected</span>}
                {actionBar()}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="border-b text-xs uppercase text-gray-500">
                    <tr>
                      <th className="w-10 px-4 py-3">
                        {tab !== 'decided' && <input type="checkbox" aria-label="Select all" checked={allSelected}
                          onChange={() => setSelected(allSelected ? new Set() : new Set(visible.map((r) => r.id)))} />}
                      </th>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Documents</th>
                      <th className="px-4 py-3">Stage</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {visible.length === 0 && (
                      <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-500">Nobody here yet.</td></tr>
                    )}
                    {visible.map((row) => (
                      <Fragment key={row.id}>
                        <tr className="cursor-pointer border-b hover:bg-gray-50" onClick={() => setExpanded(expanded === row.id ? null : row.id)}>
                          <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                            {tab !== 'decided' && <input type="checkbox" aria-label={`Select ${row.first_name} ${row.last_name}`}
                              checked={selected.has(row.id)} onChange={() => toggle(row.id)} />}
                          </td>
                          <td className="px-4 py-3 font-medium text-gray-900">
                            {row.first_name} {row.last_name}
                            {row.priority && (
                              <span className="ml-2 rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: 'rgba(255,145,72,0.15)', color: '#E8722E' }}>
                                Priority · re-applicant
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-gray-600">{row.email}</td>
                          <td className="px-4 py-3">{documentLinks(row)}</td>
                          <td className="px-4 py-3">
                            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${stageColours[row.stage]}`}>{stageLabel(row.stage)}</span>
                            {row.outcome_notified_at && <span className="ml-2 text-xs text-gray-500">emailed</span>}
                            {row.interview && !row.interview.cancelled_at && (
                              <span className="mt-1 block text-xs text-gray-500">
                                {formatZambiaTime(row.interview.starts_at)} · {row.interview.panelists.length} panelist{row.interview.panelists.length === 1 ? '' : 's'}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                            {row.stage !== 'applied' && !row.outcome_notified_at && (
                              <button type="button" className="text-xs text-gray-500 hover:underline" disabled={busy} onClick={() => moveBack(row)}>
                                Move back
                              </button>
                            )}
                          </td>
                        </tr>
                        {expanded === row.id && (
                          <tr className="border-b bg-orange-50/30">
                            <td />
                            <td colSpan={5} className="space-y-2 px-4 py-4 text-gray-700">
                              {row.phone && <p><span className="font-medium">Phone:</span> {row.phone}</p>}
                              <p><span className="font-medium">Background:</span> {row.background || '—'}</p>
                              <p><span className="font-medium">Goals:</span> {row.goals || '—'}</p>
                              <p><span className="font-medium">Preferences:</span> {row.preferences || '—'}</p>
                              <p className="text-xs text-gray-500">Applied {new Date(row.created_at).toLocaleDateString('en-GB')}</p>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>

      {scheduling && (
        <ScheduleInterviewDialog
          rows={scheduling}
          panelists={panelists}
          onClose={() => setScheduling(null)}
          onManagePanelists={() => setManagingPanel(true)}
          onDone={(scheduled, failed, finished) => {
            const text = failureMessage(failed, `${scheduled} interview${scheduled === 1 ? '' : 's'} saved; emails sent.`);
            setNotice(finished ? text : `${text} Some are not scheduled yet: see the dialog.`);
            setTone(finished ? noticeTone(failed) : 'warning');
            if (finished) {
              setScheduling(null);
              setTab('interview');
            }
            load();
          }}
        />
      )}
      {managingPanel && (
        <PanelistsDialog panelists={panelists} onClose={() => setManagingPanel(false)} onChanged={loadPanelists} />
      )}
    </div>
  );
}
