import PortalShell from '../components/PortalShell';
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

/** Documents for a mentee, mentor or supervisor (supervisors can read but not upload). */
export default function DocumentsPage({ role }: { role: PortalRole }) {
  return (
    <PortalShell role={role} title="Documents">
      {role === 'mentor' ? <MentorTargets /> : <DocumentsPanel intro={INTRO[role]} canUpload={role !== 'supervisor'} />}
    </PortalShell>
  );
}
