/**
 * Round 2 stages for applicants of a cohort:
 *   applied → shortlisted → documents_submitted → interview_scheduled → accepted | not_accepted
 * Decisions are held (application_status stays 'pending') until outcomes are sent (lib/outcomes.js).
 */
const crypto = require('crypto');
const { Op } = require('sequelize');
const { CohortError, findCohort } = require('./cohortService');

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
    include: [{ model: models.Round2Document, as: 'Documents', attributes: ['id', 'kind', 'original_name', 'size', 'updated_at'] }],
    order: [['created_at', 'ASC'], ['id', 'ASC']],
  });
  const counts = Object.fromEntries(STAGES.map((s) => [s, 0]));
  const rows = mentees.map((x) => {
    const { Documents, ...plain } = x.get({ plain: true });
    counts[plain.stage] = (counts[plain.stage] || 0) + 1;
    return { ...plain, documents: Documents || [] };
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

async function decide(models, { menteeIds, outcome }) {
  if (!DECIDED.includes(outcome)) throw new CohortError(400, 'Unknown outcome');
  return models.sequelize.transaction(async (transaction) => {
    const rows = await loadApplicants(models, menteeIds, transaction);
    if (rows.some((r) => r.outcome_notified_at)) throw new CohortError(409, 'This outcome has already been sent');
    if (rows.some((r) => !r.stage)) throw new CohortError(409, 'Use the Mentees page for this record');
    if (outcome === 'accepted' && rows.some((r) => !['documents_submitted', ...DECIDED].includes(r.stage))) {
      throw new CohortError(409, 'Only applicants who submitted documents can be accepted');
    }
    for (const mentee of rows) await mentee.update({ stage: outcome }, { transaction });
    return { updated: rows.length };
  });
}

async function moveBack(models, { menteeId }) {
  const [mentee] = await loadApplicants(models, [menteeId]);
  if (mentee.outcome_notified_at) throw new CohortError(409, 'This outcome has already been sent');
  let stage;
  if (mentee.stage === 'shortlisted') stage = 'applied';
  else if (mentee.stage === 'documents_submitted') stage = 'shortlisted';
  else if (DECIDED.includes(mentee.stage)) {
    const kinds = new Set((await models.Round2Document.findAll({ where: { mentee_id: mentee.id }, attributes: ['kind'], raw: true })).map((d) => d.kind));
    if (kinds.has('cv') && kinds.has('ps')) stage = 'documents_submitted';
    else stage = mentee.round2_token_hash ? 'shortlisted' : 'applied';
  } else throw new CohortError(409, 'Already at the first stage');
  await mentee.update(stage === 'applied' ? { stage, round2_token_hash: null } : { stage });
  return { stage };
}

module.exports = { STAGES, UNDECIDED, DECIDED, hashToken, listApplications, shortlist, decide, moveBack };
