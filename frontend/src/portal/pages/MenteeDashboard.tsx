import { Link } from 'react-router-dom';
import { Briefcase, ListChecks, Mail, MessageSquare, Phone, TrendingUp, UserRound } from 'lucide-react';
import PortalShell from '../components/PortalShell';
import ProgrammeCard from '../components/ProgrammeCard';
import Card, { EmptyState, Field, Stat } from '../components/Card';
import { usePortalData } from '../usePortalData';
import { PROGRESS_LABEL, PROGRESS_STYLE, longDate } from '../progressStatus';
import type { Programme } from '../programme';
import { StatusBadge } from '../../challenges/StatusChip';
import { formatDate, type ChallengeCounts, type SubmissionStatus } from '../../challenges/types';

interface DashboardData {
  programme?: Programme;
  challenges?: ChallengeCounts & { ready: boolean; pending: Array<{ id: number; title: string; due_at: string | null; status: SubmissionStatus }> };
  mentee: { first_name: string; last_name: string; email: string; phone: string | null; goals: string | null; graduated_at?: string | null };
  mentor: null | {
    phone: string | null; bio: string | null; expertise_areas: string | null;
    User: { first_name: string; last_name: string; email: string };
  };
  recentProgress: Array<{ id: number; entry_date: string; description: string; status: string; notes: string | null }>;
  stats: { totalProgress: number; milestonesCompleted: number };
}

/** The mentee's home: programme week, challenges, mentor, profile and progress notes. */
export default function MenteeDashboard() {
  const { data, error } = usePortalData<DashboardData>('/mentee-portal/dashboard', 'mentee');
  const challenges = data?.challenges;

  return (
    <PortalShell role="mentee" title={data ? `Welcome back, ${data.mentee.first_name}` : 'Dashboard'} subtitle="Your programme at a glance.">
      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-700">{error}</div>}
      {!data && !error && <p className="text-stone-500">Loading…</p>}
      {data && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {data.programme && <ProgrammeCard programme={data.programme} />}

            <Card title="Recent progress" Icon={TrendingUp}>
              {data.recentProgress.length === 0 ? (
                <EmptyState>No progress notes yet. Your mentor adds them after your sessions.</EmptyState>
              ) : (
                <ul className="space-y-4">
                  {data.recentProgress.map((entry) => (
                    <li key={entry.id} className="border-l-2 border-orange-300 pl-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm text-stone-500">{longDate(entry.entry_date)}</p>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${PROGRESS_STYLE[entry.status] || 'bg-stone-100 text-stone-700'}`}>
                          {PROGRESS_LABEL[entry.status] || entry.status}
                        </span>
                      </div>
                      <p className="mt-1 text-stone-800">{entry.description}</p>
                      {entry.notes && <p className="mt-1 text-sm text-stone-500">{entry.notes}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <div className="space-y-6">
            <Card title="Challenges" Icon={ListChecks} action={<Link to="/mentee/challenges" className="text-sm font-medium text-orange-600 hover:underline">Open</Link>}>
              {challenges && challenges.total > 0 ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <Stat label="Passed" value={`${challenges.passed} of ${challenges.total}`} />
                    <Stat label="Waiting for grading" value={challenges.waiting} />
                  </div>
                  {challenges.pending.length > 0 && (
                    <ul className="mt-4 divide-y divide-stone-100 border-t border-stone-100">
                      {challenges.pending.map((p) => (
                        <li key={p.id} className="flex items-start justify-between gap-3 py-2.5">
                          <div className="min-w-0">
                            <Link to="/mentee/challenges" className="block truncate text-sm font-medium text-stone-800 hover:text-orange-600">{p.title}</Link>
                            {p.due_at && p.status !== 'submitted' && <p className="text-xs text-stone-500">Due {formatDate(p.due_at)}</p>}
                          </div>
                          <StatusBadge status={p.status} />
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-3 text-sm text-stone-500">
                    {data.mentee.graduated_at ? 'You have graduated. Congratulations!' : challenges.ready ? 'All passed. The team will confirm your graduation.' : 'Pass every challenge to graduate.'}
                  </p>
                </>
              ) : <EmptyState>No challenges yet.</EmptyState>}
            </Card>

            {data.programme?.has_mentor !== false && (
              <Card title="Your mentor" Icon={UserRound}>
                {data.mentor ? (
                  <div className="space-y-3">
                    <p className="text-lg font-semibold text-stone-900">{data.mentor.User.first_name} {data.mentor.User.last_name}</p>
                    <a href={`mailto:${data.mentor.User.email}`} className="flex items-center gap-2 text-sm text-stone-700 hover:text-orange-600"><Mail className="h-4 w-4" /> {data.mentor.User.email}</a>
                    {data.mentor.phone && <a href={`tel:${data.mentor.phone}`} className="flex items-center gap-2 text-sm text-stone-700 hover:text-orange-600"><Phone className="h-4 w-4" /> {data.mentor.phone}</a>}
                    {data.mentor.expertise_areas && <p className="flex items-start gap-2 text-sm text-stone-700"><Briefcase className="mt-0.5 h-4 w-4 shrink-0" /> {data.mentor.expertise_areas}</p>}
                    {data.mentor.bio && <p className="text-sm text-stone-600">{data.mentor.bio}</p>}
                    <Link to="/mentee/messages" className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 font-semibold text-white hover:bg-orange-600">
                      <MessageSquare className="h-4 w-4" /> Message {data.mentor.User.first_name}
                    </Link>
                  </div>
                ) : <EmptyState>Your mentor will be assigned before one-on-one mentorship starts in week 5.</EmptyState>}
              </Card>
            )}

            <Card title="Your profile">
              <div className="space-y-3">
                <Field label="Name">{data.mentee.first_name} {data.mentee.last_name}</Field>
                <Field label="Email">{data.mentee.email}</Field>
                {data.mentee.phone && <Field label="Phone">{data.mentee.phone}</Field>}
                {data.mentee.goals && <Field label="Why I applied"><span className="text-sm text-stone-700">{data.mentee.goals}</span></Field>}
              </div>
            </Card>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
