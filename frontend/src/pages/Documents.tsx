import { useEffect, useState } from 'react';
import api from '../services/api';
import { errorMessage } from '../components/cohorts/ui';
import type { CohortRow } from '../utils/cohorts';
import DocumentsPanel from '../documents/DocumentsPanel';

/** Admin: resources for a cohort, and every document its mentees (and their mentors) uploaded. */
export default function Documents() {
  const [cohorts, setCohorts] = useState<CohortRow[]>([]);
  const [cohortId, setCohortId] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/cohorts').then((res) => {
      const list: CohortRow[] = res.data.data.cohorts;
      setCohorts(list);
      setCohortId((list.find((c) => c.status === 'running') || list.find((c) => c.status !== 'ended') || list[0])?.id ?? null);
    }).catch((err) => setError(errorMessage(err, 'Could not load cohorts.')));
  }, []);

  const cohort = cohorts.find((c) => c.id === cohortId);
  return (
    <div className="min-h-screen p-4 md:p-6">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-gray-800 md:text-3xl">Documents</h2>
            <p className="mt-1 text-gray-600">Share resources with a whole cohort (its mentees, their mentors and supervisors) and see what mentees and mentors upload.</p>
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
          <DocumentsPanel key={cohortId} query={`?cohort_id=${cohortId}`} uploadFields={{ cohort_id: cohortId }} canUpload={cohort?.status !== 'ended'} />
        )}
      </div>
    </div>
  );
}
