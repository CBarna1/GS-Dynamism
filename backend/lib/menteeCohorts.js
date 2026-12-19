/** Admin mentee list and cohort assignment. */
const { Op } = require('sequelize');
const { CohortError } = require('./cohortService');

const PROTECTED_FIELDS = ['cohort_id', 'email_hash', 'anonymised_at', 'priority', 'previous_application_id'];

/** Fields an admin edit may change directly (cohort goes through assignCohort). */
function editableFields(body) {
  return Object.fromEntries(Object.entries(body || {}).filter(([key]) => !PROTECTED_FIELDS.includes(key)));
}

async function assignCohort(models, { menteeIds, cohortId }) {
  if (!Array.isArray(menteeIds) || menteeIds.length === 0) throw new CohortError(400, 'Select at least one mentee');
  const cohort = await models.Cohort.findByPk(cohortId);
  if (!cohort) throw new CohortError(404, 'Cohort not found');
  if (cohort.ended_at) throw new CohortError(409, 'Cannot assign to an ended cohort');
  // Round 2 files live in their cohort's folder and are deleted with it: they can't move
  const ids = menteeIds.map(Number);
  const docs = await models.Round2Document.findAll({ where: { mentee_id: { [Op.in]: ids } }, attributes: ['mentee_id'], raw: true });
  if (docs.length) {
    const movers = await models.Mentee.findAll({ where: { id: { [Op.in]: [...new Set(docs.map((d) => d.mentee_id))] }, cohort_id: { [Op.ne]: cohort.id } } });
    if (movers.length) {
      const x = movers[0];
      const from = await models.Cohort.findByPk(x.cohort_id);
      throw new CohortError(409, `${x.first_name} ${x.last_name} has Round 2 documents in Cohort ${from?.number} and cannot change cohort`);
    }
  }
  const [updated] = await models.Mentee.update(
    { cohort_id: cohort.id },
    { where: { id: { [Op.in]: ids }, anonymised_at: null } },
  );
  return { updated };
}

const isPriorityPending = (x) => Boolean(x.priority) && x.application_status === 'pending';

/** All mentees, pending re-applicants first, then newest; with cohort numbers resolved. */
async function listMenteesForAdmin(models) {
  const { Mentee, Cohort } = models;
  // Round 2 applicants appear here only once their outcome has been sent (until then: Applications page)
  const mentees = await Mentee.findAll({
    where: { [Op.or]: [{ stage: null }, { outcome_notified_at: { [Op.ne]: null } }] },
    attributes: { exclude: ['email_hash', 'password_hash', 'verification_token', 'round2_token_hash'] },
    raw: true,
  });
  const cohortNumber = new Map((await Cohort.findAll({ attributes: ['id', 'number'], raw: true })).map((c) => [c.id, c.number]));
  const byId = new Map(mentees.map((x) => [x.id, x]));

  const previousIds = mentees.map((x) => x.previous_application_id).filter((id) => id && !byId.has(id));
  if (previousIds.length) {
    const extra = await Mentee.findAll({ where: { id: { [Op.in]: previousIds } }, attributes: ['id', 'cohort_id'], raw: true });
    extra.forEach((x) => byId.set(x.id, x));
  }

  const list = mentees.map((x) => ({
    ...x,
    cohort_number: x.cohort_id ? cohortNumber.get(x.cohort_id) ?? null : null,
    previous_cohort_number: x.previous_application_id
      ? cohortNumber.get(byId.get(x.previous_application_id)?.cohort_id) ?? null
      : null,
  }));
  return list.sort((a, b) =>
    (isPriorityPending(b) - isPriorityPending(a)) || (new Date(b.created_at) - new Date(a.created_at)));
}

module.exports = { assignCohort, listMenteesForAdmin, editableFields };
