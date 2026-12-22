import { useEffect, useState } from 'react';
import { GraduationCap } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../components/cohorts/ui';
import type { CohortRow } from '../utils/cohorts';
import { menteeTypeLabel } from '../utils/menteeTypes';
import ChallengeManager from '../challenges/ChallengeManager';
import { formatDate } from '../challenges/types';

interface GraduationRow { id: number; name: string; applicant_status: string | null; graduated_at: string | null; total: number; passed: number; ready: boolean }

/** Admin: programme challenges for a cohort, grading, and graduation. */
export default function Challenges() {
  const [cohorts, setCohorts] = useState<CohortRow[]>([]);
  const [cohortId, setCohortId] = useState<number | null>(null);
  const [tab, setTab] = useState<'challenges' | 'graduation'>('challenges');
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/cohorts').then((res) => {
      const list: CohortRow[] = res.data.data.cohorts;
      setCohorts(list);
      const current = list.find((c) => c.status === 'running') || list.find((c) => c.status !== 'ended') || list[0];
      setCohortId(current?.id ?? null);
    }).catch((err) => setError(errorMessage(err, 'Could not load cohorts.')));
  }, []);

  const tabClass = (t: string) => `rounded-lg px-4 py-2 text-sm font-semibold ${tab === t ? 'bg-orange-500 text-white' : 'text-gray-600 hover:bg-gray-100'}`;

  return (
    <div className="min-h-screen p-4 md:p-6">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-gray-800 md:text-3xl">Challenges</h2>
            <p className="mt-1 text-gray-600">Set programme challenges for a cohort, grade the work and mark graduates. Mentors set and grade their own challenges in the portal.</p>
          </div>
          <label className="text-sm text-gray-700">
            <span className="mr-2">Cohort</span>
            <select className="rounded-lg border border-gray-300 px-3 py-2" value={cohortId ?? ''} onChange={(e) => setCohortId(Number(e.target.value))}>
              {cohorts.map((c) => <option key={c.id} value={c.id}>Cohort {c.number}{c.status === 'ended' ? ' (ended)' : ''}</option>)}
            </select>
          </label>
        </div>
        {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-700">{error}</div>}
        {!cohortId && !error && <p className="text-gray-500">Create a cohort first.</p>}
        {cohortId && (
          <>
            <div className="mb-5 flex gap-2">
              <button type="button" className={tabClass('challenges')} onClick={() => setTab('challenges')}>Challenges</button>
              <button type="button" className={tabClass('graduation')} onClick={() => setTab('graduation')}>Graduation</button>
            </div>
            {tab === 'challenges'
              ? <ChallengeManager key={cohortId} listPath={`/challenges/cohort/${cohortId}`} extra={{ cohort_id: cohortId }}
                  emptyText="No programme challenges for this cohort yet." />
              : <Graduation cohortId={cohortId} />}
          </>
        )}
      </div>
    </div>
  );
}

function Graduation({ cohortId }: { cohortId: number }) {
  const [rows, setRows] = useState<GraduationRow[]>([]);
  const [error, setError] = useState('');
  // Bumping `version` reloads the list
  const [version, setVersion] = useState(0);
  useEffect(() => {
    api.get(`/challenges/graduation/${cohortId}`)
      .then((res) => setRows(res.data.data))
      .catch((err) => setError(errorMessage(err, 'Could not load mentees.')));
  }, [cohortId, version]);

  const graduate = async (row: GraduationRow) => {
    if (!window.confirm(`Mark ${row.name} as graduated?`)) return;
    try {
      await api.post(`/challenges/graduate/${row.id}`);
      setVersion((v) => v + 1);
    } catch (err) {
      setError(errorMessage(err, 'Could not mark as graduated.'));
    }
  };

  return (
    <div className="overflow-x-auto rounded-2xl bg-white shadow">
      {error && <p className="p-4 text-red-600">{error}</p>}
      <p className="px-4 pt-4 text-sm text-gray-600">A mentee can graduate once they have passed every challenge that applies to them (programme challenges, plus their mentor's).</p>
      <table className="mt-2 w-full min-w-[600px] text-left text-sm">
        <thead className="border-b bg-gray-50 text-xs uppercase text-gray-500">
          <tr><th className="px-4 py-3">Mentee</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Challenges passed</th><th className="px-4 py-3" /></tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-center text-gray-500">No accepted mentees in this cohort.</td></tr>}
          {rows.map((r) => (
            <tr key={r.id} className="border-b last:border-0">
              <td className="px-4 py-3 font-medium text-gray-800">{r.name}</td>
              <td className="px-4 py-3 text-gray-600">{menteeTypeLabel(r.applicant_status)}</td>
              <td className="px-4 py-3">{r.passed} of {r.total}</td>
              <td className="px-4 py-3 text-right">
                {r.graduated_at ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700"><GraduationCap className="h-4 w-4" /> Graduated {formatDate(r.graduated_at)}</span>
                ) : (
                  <button type="button" disabled={!r.ready} onClick={() => graduate(r)}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-gray-300">
                    Mark graduated
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
