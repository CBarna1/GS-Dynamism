import { useEffect, useState } from 'react';
import api from '../../services/api';
import PortalShell from '../components/PortalShell';
import { storageUse } from '../../documents/types';
import DocumentsPanel from '../../documents/DocumentsPanel';
import { usePortalData } from '../usePortalData';
import type { PortalRole } from '../nav';

const INTRO: Record<PortalRole, string> = {
  mentee: 'Share documents with your mentor, your supervisor and the team, and find the files they share with you.',
  mentor: 'Share files with all your mentees or with one of them, and see what they upload.',
  supervisor: 'Documents your mentees upload, and resources the team shares with their cohort.',
};

interface MentorDashboard { matches: Array<{ status: string; Mentee?: { id: number; first_name: string; last_name: string } }> }

function MentorTargets() {
  const { data } = usePortalData<MentorDashboard>('/mentor-portal/dashboard', 'mentor');
  const targets = (data?.matches || []).filter((m) => m.status === 'active' && m.Mentee)
    .map((m) => ({ id: m.Mentee!.id, name: `${m.Mentee!.first_name} ${m.Mentee!.last_name}` }));
  return <DocumentsPanel intro={INTRO.mentor} targets={targets} />;
}

/** The mentee's documents with their storage use (challenge files and documents share one limit). */
function MenteeDocuments() {
  const [usage, setUsage] = useState<{ used: number; limit: number } | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    api.get('/documents/usage').then((res) => setUsage(res.data.data)).catch(() => setUsage(null));
  }, [version]);
  const use = usage ? storageUse(usage.used, usage.limit) : null;
  const header = use && (
    <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="font-medium text-stone-800">Your storage</p>
        <p className={use.near ? 'font-semibold text-amber-700' : 'text-stone-500'}>{use.label}</p>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-stone-100">
        <div className={`h-full rounded-full ${use.near ? 'bg-amber-500' : 'bg-orange-500'}`} style={{ width: `${use.percent}%` }} />
      </div>
      <p className="mt-2 text-xs text-stone-500">
        {use.near ? 'You are close to your limit. Delete documents you no longer need to make room. ' : ''}
        Your challenge files and documents count towards this.
      </p>
    </div>
  );
  return <DocumentsPanel intro={INTRO.mentee} header={header} onChange={() => setVersion((v) => v + 1)} />;
}

/** Documents for a mentee, mentor or supervisor (supervisors can read but not upload). */
export default function DocumentsPage({ role }: { role: PortalRole }) {
  return (
    <PortalShell role={role} title="Documents">
      {role === 'mentor' ? <MentorTargets /> : role === 'mentee' ? <MenteeDocuments /> : <DocumentsPanel intro={INTRO[role]} canUpload={false} />}
    </PortalShell>
  );
}
