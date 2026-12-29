import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, KeyRound, ListChecks, Mail, MessageSquare, NotebookPen, Pencil, Phone, Trash2, TrendingUp, UsersRound } from 'lucide-react';
import { challengeCountsLine, formatDate, type ChallengeCounts } from '../../challenges/types';
import api from '../../services/api';
import { errorMessage } from '../../components/cohorts/ui';
import ProgressNoteForm from '../components/ProgressNoteForm';
import PortalShell from '../components/PortalShell';
import Card, { EmptyState, Field, Stat } from '../components/Card';
import { usePortalData } from '../usePortalData';
import { PROGRESS_LABEL, PROGRESS_STYLE, longDate } from '../progressStatus';
import { menteeTypeLabel } from '../../utils/menteeTypes';

interface DashboardData {
  mentor: { phone: string | null; bio: string | null; expertise_areas: string | null; professional_background: string | null; availability: string | null; status: string };
  user: { email: string; first_name: string; last_name: string };
  matches: Array<{
    id: number; match_date: string; status: string;
    Mentee?: { id: number; first_name: string; last_name: string; email: string; phone: string | null; applicant_status?: string | null };
  }>;
  recentProgress: Array<{ id: number; entry_date: string; description: string; status: string; notes: string | null; Mentee?: { first_name: string; last_name: string } }>;
  stats: { totalMentees: number; activePairings: number; progressUpdates: number };
  challenges?: {
    to_grade: Array<{ submission_id: number; challenge_id: number; challenge_title: string; mentee_id: number; mentee_name: string; submitted_at: string }>;
    by_mentee: Record<number, ChallengeCounts>;
  };
}

/** The mentor's home: their mentees, recent progress notes and profile. */
export default function MentorPortal() {
  const { data, error, reload } = usePortalData<DashboardData>('/mentor-portal/dashboard', 'mentor');
  // Which form is open: 'add-<menteeId>' or 'edit-<entryId>'.
  const [open, setOpen] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const saved = () => { setOpen(null); reload(); };
  const remove = async (id: number) => {
    if (!window.confirm('Delete this progress note?')) return;
    try {
      await api.delete(`/progress/${id}`);
      setActionError('');
      reload();
    } catch (err) {
      setActionError(errorMessage(err, 'Could not delete the note.'));
    }
  };
  const active = data?.matches.filter((m) => m.status === 'active') || [];
  const past = data?.matches.filter((m) => m.status !== 'active') || [];

  return (
    <PortalShell role="mentor" title={data ? `Welcome, ${data.user.first_name}` : 'Dashboard'} subtitle="Your mentees and their progress.">
      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-700">{error}</div>}
      {!data && !error && <p className="text-stone-500">Loading…</p>}
      {data && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Current mentees" value={data.stats.activePairings} />
            <Stat label="All-time mentees" value={data.stats.totalMentees} />
            <Stat label="Work to grade" value={data.challenges?.to_grade.length ?? 0} />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <Card title="Your mentees" Icon={UsersRound}>
                {active.length === 0 ? (
                  <EmptyState>No mentees yet. The team will pair you with graduands and emerging professionals.</EmptyState>
                ) : (
                  <ul className="grid gap-4 sm:grid-cols-2">
                    {active.map((match) => (
                      <li key={match.id} className="rounded-xl border border-stone-200 p-4">
                        <p className="text-xs font-semibold uppercase tracking-wide text-orange-600">{menteeTypeLabel(match.Mentee?.applicant_status)}</p>
                        <p className="mt-1 text-lg font-semibold text-stone-900">{match.Mentee?.first_name} {match.Mentee?.last_name}</p>
                        <p className="text-xs text-stone-500">Paired {longDate(match.match_date)}</p>
                        {match.Mentee && data.challenges?.by_mentee[match.Mentee.id] && (
                          <p className="mt-2 flex items-start gap-1.5 text-xs text-stone-600">
                            <ListChecks className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-500" aria-hidden="true" />
                            <span>Challenges: {challengeCountsLine(data.challenges.by_mentee[match.Mentee.id])}</span>
                          </p>
                        )}
                        <div className="mt-3 space-y-1 text-sm">
                          {match.Mentee?.email && <a href={`mailto:${match.Mentee.email}`} className="flex items-center gap-2 text-stone-700 hover:text-orange-600"><Mail className="h-4 w-4" /> {match.Mentee.email}</a>}
                          {match.Mentee?.phone && <a href={`tel:${match.Mentee.phone}`} className="flex items-center gap-2 text-stone-700 hover:text-orange-600"><Phone className="h-4 w-4" /> {match.Mentee.phone}</a>}
                        </div>
                        <div className="mt-4 flex flex-wrap gap-2">
                          <Link to="/mentor/messages" className="inline-flex items-center gap-2 rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-50">
                            <MessageSquare className="h-4 w-4" /> Message
                          </Link>
                          {match.Mentee && open !== `add-${match.Mentee.id}` && (
                            <button type="button" onClick={() => setOpen(`add-${match.Mentee!.id}`)} className="inline-flex items-center gap-2 rounded-lg border border-orange-300 px-3 py-1.5 text-sm font-medium text-orange-700 hover:bg-orange-50">
                              <NotebookPen className="h-4 w-4" /> Add progress note
                            </button>
                          )}
                        </div>
                        {match.Mentee && open === `add-${match.Mentee.id}` && (
                          <ProgressNoteForm menteeId={match.Mentee.id} onSaved={saved} onCancel={() => setOpen(null)} />
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {past.length > 0 && (
                  <p className="mt-4 text-sm text-stone-500">Earlier mentees: {past.map((m) => `${m.Mentee?.first_name} ${m.Mentee?.last_name}`).join(', ')}</p>
                )}
              </Card>

              {data.challenges && data.challenges.to_grade.length > 0 && (
                <Card title="Waiting for you to grade" Icon={ClipboardCheck} action={<Link to="/mentor/challenges" className="text-sm font-medium text-orange-600 hover:underline">Grade work</Link>}>
                  <ul className="divide-y divide-stone-100">
                    {data.challenges.to_grade.map((w) => (
                      <li key={w.submission_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <div>
                          <p className="font-medium text-stone-800">{w.challenge_title}</p>
                          <p className="text-xs text-stone-500">{w.mentee_name} · handed in {formatDate(w.submitted_at)}</p>
                        </div>
                        <span className="rounded-full bg-sky-100 px-2.5 py-1 text-xs font-semibold text-sky-800">Waiting for grading</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}

              <Card title="Recent progress" Icon={TrendingUp}>
                {actionError && <p className="mb-3 text-sm text-red-600">{actionError}</p>}
                {data.recentProgress.length === 0 ? <EmptyState>No progress notes yet. Use "Add progress note" on a mentee after each session.</EmptyState> : (
                  <ul className="space-y-4">
                    {data.recentProgress.map((entry) => (
                      <li key={entry.id} className="border-l-2 border-orange-300 pl-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm text-stone-500">{entry.Mentee ? `${entry.Mentee.first_name} ${entry.Mentee.last_name} · ` : ''}{longDate(entry.entry_date)}</p>
                          <div className="flex items-center gap-1">
                            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${PROGRESS_STYLE[entry.status] || 'bg-stone-100 text-stone-700'}`}>{PROGRESS_LABEL[entry.status] || entry.status}</span>
                            <button type="button" onClick={() => setOpen(`edit-${entry.id}`)} className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700" aria-label="Edit note" title="Edit note"><Pencil className="h-4 w-4" /></button>
                            <button type="button" onClick={() => remove(entry.id)} className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600" aria-label="Delete note" title="Delete note"><Trash2 className="h-4 w-4" /></button>
                          </div>
                        </div>
                        {open === `edit-${entry.id}` ? (
                          <ProgressNoteForm entry={entry} onSaved={saved} onCancel={() => setOpen(null)} />
                        ) : (
                          <>
                            <p className="mt-1 text-stone-800">{entry.description}</p>
                            {entry.notes && <p className="mt-1 text-sm text-stone-500">{entry.notes}</p>}
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            <Card title="Your profile" action={
              <div className="flex gap-1">
                <Link to="/mentor/edit-profile" className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-800" aria-label="Edit profile" title="Edit profile"><Pencil className="h-4 w-4" /></Link>
                <Link to="/mentor/change-password" className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-800" aria-label="Change password" title="Change password"><KeyRound className="h-4 w-4" /></Link>
              </div>
            }>
              <div className="space-y-3">
                <Field label="Name">{data.user.first_name} {data.user.last_name}</Field>
                <Field label="Email">{data.user.email}</Field>
                <Field label="Phone">{data.mentor.phone || 'Not provided'}</Field>
                {data.mentor.availability && <Field label="Availability">{data.mentor.availability}</Field>}
                {data.mentor.expertise_areas && <Field label="Expertise"><span className="text-sm">{data.mentor.expertise_areas}</span></Field>}
                {data.mentor.bio && <Field label="Bio"><span className="text-sm text-stone-700">{data.mentor.bio}</span></Field>}
              </div>
            </Card>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
