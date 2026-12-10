/**
 * Derived status of a cohort at `now`:
 *   ended     - ended_at is set
 *   scheduled - applications open in the future
 *   open      - open_at <= now < close_at
 *   running   - anything else (applications closed, programme under way)
 */
function cohortStatus(cohort, now = new Date()) {
  if (cohort.ended_at) return 'ended';
  const opens = cohort.applications_open_at ? new Date(cohort.applications_open_at) : null;
  const closes = cohort.applications_close_at ? new Date(cohort.applications_close_at) : null;
  if (opens && now < opens) return 'scheduled';
  if (opens && closes && now >= opens && now < closes) return 'open';
  return 'running';
}

module.exports = { cohortStatus };
