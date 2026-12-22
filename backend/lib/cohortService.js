/**
 * Cohort rules for the admin Cohorts page and the public application intake.
 * Every function takes the models and an explicit `now` so it can be tested.
 */
const { Op } = require('sequelize');
const { cohortStatus } = require('./cohortStatus');

class CohortError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const toDate = (value, label) => {
  const date = value instanceof Date ? value : new Date(value);
  if (!value || isNaN(date.getTime())) throw new CohortError(400, `${label} is not a valid date`);
  return date;
};

function checkDates(opensAt, closesAt, now) {
  const opens = toDate(opensAt, 'Open date');
  const closes = toDate(closesAt, 'Close date');
  if (closes <= opens) throw new CohortError(400, 'Close date must be after open date');
  if (closes <= now) throw new CohortError(400, 'Close date must be in the future');
  return { opens, closes };
}

async function findCohort(models, id) {
  const cohort = await models.Cohort.findByPk(id);
  if (!cohort) throw new CohortError(404, 'Cohort not found');
  return cohort;
}

async function maxNumber(models) {
  return (await models.Cohort.max('number')) || 0;
}

/** The cohort whose applications are open or scheduled, if any. */
async function activeIntakeCohort(models, now) {
  const candidates = await models.Cohort.findAll({ where: { ended_at: null, applications_open_at: { [Op.ne]: null } } });
  return candidates.find((c) => ['open', 'scheduled'].includes(cohortStatus(c, now))) || null;
}

async function listCohorts(models, now = new Date()) {
  const { Cohort, Mentee, Match } = models;
  const cohorts = await Cohort.findAll({ order: [['number', 'DESC']] });
  const mentees = await Mentee.findAll({ attributes: ['id', 'cohort_id', 'priority', 'application_status', 'anonymised_at'], raw: true });
  const matched = new Set((await Match.findAll({ attributes: ['mentee_id'], raw: true })).map((r) => r.mentee_id));

  const rows = cohorts.map((c) => {
    const inCohort = mentees.filter((x) => x.cohort_id === c.id);
    return {
      id: c.id,
      number: c.number,
      status: cohortStatus(c, now),
      applications_open_at: c.applications_open_at,
      applications_close_at: c.applications_close_at,
      ended_at: c.ended_at,
      programme_starts_on: c.programme_starts_on,
      mentee_count: inCohort.length,
      matched_count: inCohort.filter((x) => matched.has(x.id)).length,
      priority_count: inCohort.filter((x) => x.priority && x.application_status === 'pending').length,
    };
  });
  const unassigned_count = mentees.filter((x) => !x.cohort_id && !x.anonymised_at).length;
  return { cohorts: rows, unassigned_count };
}

async function openApplications(models, { number, opensAt, closesAt }, now = new Date()) {
  const n = Number(number);
  const max = await maxNumber(models);
  if (!Number.isInteger(n) || n <= max) throw new CohortError(400, `Cohort number must be higher than ${max}`);
  const { opens, closes } = checkDates(opensAt, closesAt, now);
  const active = await activeIntakeCohort(models, now);
  if (active) throw new CohortError(409, `Cohort ${active.number} already has applications open or scheduled`);
  return models.Cohort.create({ number: n, applications_open_at: opens, applications_close_at: closes });
}

async function updateDates(models, id, { opensAt, closesAt }, now = new Date()) {
  const cohort = await findCohort(models, id);
  if (!['open', 'scheduled'].includes(cohortStatus(cohort, now))) {
    throw new CohortError(409, 'Only a cohort with applications open or scheduled can change its dates');
  }
  const { opens, closes } = checkDates(opensAt, closesAt, now);
  return cohort.update({ applications_open_at: opens, applications_close_at: closes });
}

async function closeNow(models, id, now = new Date()) {
  const cohort = await findCohort(models, id);
  if (cohortStatus(cohort, now) !== 'open') throw new CohortError(409, 'Applications for this cohort are not open');
  return cohort.update({ applications_close_at: now });
}

async function addPastCohort(models, { number }) {
  const n = Number(number);
  if (!Number.isInteger(n) || n < 1) throw new CohortError(400, 'Cohort number must be a whole number');
  if (await models.Cohort.findOne({ where: { number: n } })) throw new CohortError(409, `Cohort ${n} already exists`);
  const max = await maxNumber(models);
  if (n >= max) throw new CohortError(400, `Past cohorts must be numbered below ${max}`);
  return models.Cohort.create({ number: n });
}

async function currentIntake(models, now = new Date()) {
  const cohort = await activeIntakeCohort(models, now);
  if (!cohort) return { state: 'closed' };
  return { state: cohortStatus(cohort, now), cohort };
}

/** Round 2 uploads are accepted while now < deadline; null clears it. */
async function setRound2Deadline(models, cohortId, deadline) {
  const cohort = await findCohort(models, cohortId);
  if (deadline !== null && (!(deadline instanceof Date) || isNaN(deadline.getTime()))) {
    throw new CohortError(400, 'Choose a valid deadline');
  }
  if (cohort.ended_at) throw new CohortError(409, `Cohort ${cohort.number} has ended`);
  await cohort.update({ round2_deadline: deadline });
  return { round2_deadline: deadline };
}

/** Week 1 of the programme ('YYYY-MM-DD'); null clears it. */
async function setProgrammeStart(models, cohortId, startsOn) {
  const cohort = await findCohort(models, cohortId);
  if (startsOn !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(String(startsOn)) || Number.isNaN(Date.parse(startsOn)))) {
    throw new CohortError(400, 'Choose a valid start date');
  }
  if (cohort.ended_at) throw new CohortError(409, `Cohort ${cohort.number} has ended`);
  await cohort.update({ programme_starts_on: startsOn });
  return { programme_starts_on: startsOn };
}

module.exports = {
  setProgrammeStart,
  setRound2Deadline,
  CohortError,
  listCohorts,
  openApplications,
  updateDates,
  closeNow,
  addPastCohort,
  currentIntake,
  findCohort,
};
