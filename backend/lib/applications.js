/**
 * Mentee application intake: tags each applicant with the open cohort and
 * gives priority to people whose earlier application was rejected.
 * Duplicates are found by email_hash, so case, whitespace and anonymised
 * records can't hide a match.
 */
const { currentIntake, CohortError } = require('./cohortService');
const { normaliseEmail, emailHash } = require('./identity');

const PLACEHOLDER_DOMAIN = '@anonymised.invalid';

async function registerApplication(models, fields, now = new Date()) {
  const { Mentee, sequelize } = models;

  const intake = await currentIntake(models, now);
  if (intake.state !== 'open') throw new CohortError(403, 'Applications are not open yet.');
  const cohort = intake.cohort;

  const email = normaliseEmail(fields.email);
  const hash = emailHash(email);
  const previous = await Mentee.findAll({ where: { email_hash: hash }, order: [['id', 'DESC']] });

  if (previous.some((p) => !p.anonymised_at && p.application_status !== 'rejected')) {
    throw new CohortError(400, 'Email already registered.');
  }
  const rejected = previous.filter((p) => p.application_status === 'rejected');
  if (rejected.some((p) => p.cohort_id === cohort.id)) {
    throw new CohortError(400, 'You have already applied for this cohort');
  }
  const earlier = rejected[0] || null;

  return sequelize.transaction(async (transaction) => {
    // Free the unique email held by an earlier record that hasn't been anonymised
    for (const p of previous) {
      if (!p.email.endsWith(PLACEHOLDER_DOMAIN)) {
        await p.update({ email: `reapplied-${p.id}${PLACEHOLDER_DOMAIN}` }, { transaction });
      }
    }
    return Mentee.create({
      first_name: fields.first_name,
      last_name: fields.last_name,
      email,
      email_hash: hash,
      phone: fields.phone || null,
      background: fields.background || '',
      goals: fields.goals || '',
      preferences: fields.preferences || '',
      middle_name: fields.middle_name ?? null,
      gender: fields.gender ?? null,
      applicant_status: fields.applicant_status ?? null,
      applicant_status_other: fields.applicant_status_other ?? null,
      year_of_study: fields.year_of_study ?? null,
      field_of_study: fields.field_of_study ?? null,
      institution: fields.institution ?? null,
      location: fields.location ?? null,
      guidance_areas: fields.guidance_areas ?? null,
      weekly_time: fields.weekly_time ?? null,
      has_internet: fields.has_internet ?? null,
      heard_about: fields.heard_about ?? null,
      password_hash: null,
      application_status: 'pending',
      stage: 'applied',
      email_verified: false,
      verification_token: null,
      verification_token_expires: null,
      cohort_id: cohort.id,
      priority: Boolean(earlier),
      previous_application_id: earlier ? earlier.id : null,
    }, { transaction });
  });
}

module.exports = { registerApplication, PLACEHOLDER_DOMAIN };
