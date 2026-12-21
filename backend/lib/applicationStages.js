/**
 * Round 2 stages for applicants of a cohort:
 *   applied → shortlisted → documents_submitted → interview_scheduled → accepted | not_accepted
 * Decisions are held (application_status stays 'pending') until outcomes are sent (lib/outcomes.js).
 */
const crypto = require('crypto');
const { Op } = require('sequelize');
const { CohortError, findCohort } = require('./cohortService');
const { cancelInterview, hasLiveInterview } = require('./interviews');

const STAGES = ['applied', 'shortlisted', 'documents_submitted', 'interview_scheduled', 'accepted', 'not_accepted'];
const UNDECIDED = ['applied', 'shortlisted', 'documents_submitted', 'interview_scheduled'];
const DECIDED = ['accepted', 'not_accepted'];
const HIDDEN = ['email_hash', 'round2_token_hash', 'password_hash', 'verification_token', 'verification_token_expires'];

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('hex');

/** Loads the given open (non-anonymised) applicants or refuses if any is missing. */
async function loadApplicants(models, menteeIds, transaction) {
  const ids = (Array.isArray(menteeIds) ? menteeIds : []).map(Number);
  if (!ids.length) throw new CohortError(400, 'Select at least one applicant');
  const rows = await models.Mentee.findAll({ where: { id: { [Op.in]: ids }, anonymised_at: null }, transaction });
  if (rows.length !== new Set(ids).size) throw new CohortError(404, 'Applicant not found');
  return rows;
}

async function listApplications(models, cohortId) {
  const cohort = await findCohort(models, cohortId);
  const mentees = await models.Mentee.findAll({
    where: { cohort_id: cohort.id, stage: { [Op.ne]: null }, anonymised_at: null },
    attributes: { exclude: HIDDEN },
    include: [
      { model: models.Round2Document, as: 'Documents', attributes: ['id', 'kind', 'original_name', 'size', 'updated_at'] },
      {
        model: models.Interview,
        as: 'Interview',
        attributes: ['id', 'starts_at', 'duration_minutes', 'meeting_link', 'cancelled_at'],
        include: [{ model: models.Panelist, as: 'Panel', attributes: ['id', 'name'], through: { attributes: [] } }],
      },
    ],
    order: [['created_at', 'ASC'], ['id', 'ASC']],
  });
  const counts = Object.fromEntries(STAGES.map((s) => [s, 0]));
  const rows = mentees.map((x) => {
    const { Documents, Interview, ...plain } = x.get({ plain: true });
    counts[plain.stage] = (counts[plain.stage] || 0) + 1;
    const interview = Interview ? (({ Panel, ...rest }) => ({ ...rest, panelists: Panel || [] }))(Interview) : null;
    return { ...plain, documents: Documents || [], interview };
  });
  return {
    cohort: { id: cohort.id, number: cohort.number, round2_deadline: cohort.round2_deadline },
    counts,
    rows,
  };
}

/** applied → shortlisted with a new upload token; `regenerate` re-issues tokens for shortlisted applicants. */
async function shortlist(models, { menteeIds, regenerate = false }) {
  return models.sequelize.transaction(async (transaction) => {
    const rows = await loadApplicants(models, menteeIds, transaction);
    const allowed = regenerate ? 'shortlisted' : 'applied';
    if (rows.some((r) => r.stage !== allowed)) {
      throw new CohortError(409, regenerate
        ? 'Only shortlisted applicants can be sent a new link'
        : 'Only applicants at the Applied stage can be shortlisted');
    }
    for (const cohortId of new Set(rows.map((r) => r.cohort_id))) {
      const cohort = await findCohort(models, cohortId);
      if (!cohort.round2_deadline) throw new CohortError(409, `Set the Round 2 deadline for Cohort ${cohort.number} first`);
    }
    const issued = [];
    for (const mentee of rows) {
      const token = newToken();
      await mentee.update({ stage: 'shortlisted', round2_token_hash: hashToken(token) }, { transaction });
      issued.push({ mentee, token });
    }
    return issued;
  });
}

/**
 * Records a decision (held until outcome emails). Accepting needs an interview: the applicant is
 * at the Interview stage, or already decided with an interview that wasn't cancelled.
 * Not accepted cancels a future interview for the panel (the applicant hears with the outcome).
 */
async function decide(models, { menteeIds, outcome }, now = new Date(), { send } = {}) {
  if (!DECIDED.includes(outcome)) throw new CohortError(400, 'Unknown outcome');
  const rows = await models.sequelize.transaction(async (transaction) => {
    const found = await loadApplicants(models, menteeIds, transaction);
    if (found.some((r) => r.outcome_notified_at)) throw new CohortError(409, 'This outcome has already been sent');
    if (found.some((r) => !r.stage)) throw new CohortError(409, 'Use the Mentees page for this record');
    if (outcome === 'accepted') {
      for (const r of found) {
        const ok = r.stage === 'interview_scheduled' || (DECIDED.includes(r.stage) && await hasLiveInterview(models, r.id));
        if (!ok) throw new CohortError(409, 'Only interviewed applicants can be accepted');
      }
    }
    for (const mentee of found) await mentee.update({ stage: outcome }, { transaction });
    return found;
  });
  const failed = [];
  if (outcome === 'not_accepted') {
    for (const mentee of rows) failed.push(...(await cancelInterview(models, mentee, { notifyApplicant: false }, now, { send })).failed);
  }
  return { updated: rows.length, failed };
}

async function moveBack(models, { menteeId }, now = new Date(), { send } = {}) {
  const [mentee] = await loadApplicants(models, [menteeId]);
  if (mentee.outcome_notified_at) throw new CohortError(409, 'This outcome has already been sent');
  let stage;
  let failed = [];
  if (mentee.stage === 'shortlisted') stage = 'applied';
  else if (mentee.stage === 'documents_submitted') stage = 'shortlisted';
  else if (mentee.stage === 'interview_scheduled') {
    stage = 'documents_submitted';
    ({ failed } = await cancelInterview(models, mentee, { notifyApplicant: true }, now, { send }));
  } else if (DECIDED.includes(mentee.stage) && await hasLiveInterview(models, mentee.id)) {
    stage = 'interview_scheduled';
  } else if (DECIDED.includes(mentee.stage)) {
    const kinds = new Set((await models.Round2Document.findAll({ where: { mentee_id: mentee.id }, attributes: ['kind'], raw: true })).map((d) => d.kind));
    if (kinds.has('cv') && kinds.has('ps')) stage = 'documents_submitted';
    else stage = mentee.round2_token_hash ? 'shortlisted' : 'applied';
  } else throw new CohortError(409, 'Already at the first stage');
  await mentee.update(stage === 'applied' ? { stage, round2_token_hash: null } : { stage });
  return { stage, failed };
}

module.exports = { STAGES, UNDECIDED, DECIDED, hashToken, listApplications, shortlist, decide, moveBack };
