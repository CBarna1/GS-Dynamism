import { menteeTypeLabel } from '../../utils/menteeTypes';
import { PROGRAMME_WEEKS, sessionState, weekLabel, type Programme } from '../programme';

const stateStyle = {
  done: 'border-gray-200 bg-gray-50 text-gray-500',
  now: 'border-orange-300 bg-orange-50 text-gray-900',
  upcoming: 'border-gray-200 bg-white text-gray-700',
};

/** The mentee's 12 weeks: where they are now and the sessions for their type. */
export default function ProgrammeCard({ programme }: { programme: Programme }) {
  const { week } = programme;
  const progress = week === null ? 0 : Math.min(week, PROGRAMME_WEEKS) / PROGRAMME_WEEKS;
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Your programme</h2>
          <p className="mt-1 text-sm text-gray-500">
            {programme.cohort_number ? `Cohort ${programme.cohort_number} · ` : ''}{menteeTypeLabel(programme.type)}
          </p>
        </div>
        <span className="rounded-full bg-orange-100 px-3 py-1 text-sm font-semibold text-orange-700">{weekLabel(programme)}</span>
      </div>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-valuemin={0} aria-valuemax={PROGRAMME_WEEKS} aria-valuenow={week ?? 0}>
        <div className="h-full rounded-full bg-orange-500 transition-all" style={{ width: `${progress * 100}%` }} />
      </div>
      <ol className="mt-5 grid gap-3 sm:grid-cols-2">
        {programme.schedule.map((s) => {
          const state = sessionState(s, week);
          return (
            <li key={s.title} className={`rounded-xl border p-4 ${stateStyle[state]}`}>
              <p className="text-xs font-semibold uppercase tracking-wide text-orange-600">
                {s.from === s.to ? `Week ${s.from}` : `Weeks ${s.from}–${s.to}`}{state === 'now' ? ' · now' : state === 'done' ? ' · done' : ''}
              </p>
              <p className="mt-1 font-semibold">{s.title}</p>
              <p className="mt-1 text-sm">{s.description}</p>
            </li>
          );
        })}
      </ol>
      {!programme.has_mentor && (
        <p className="mt-4 text-sm text-gray-500">As a student you take part in the group and break-away sessions. One-on-one mentorship is for graduands and emerging professionals.</p>
      )}
    </section>
  );
}
