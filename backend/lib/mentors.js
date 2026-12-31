/**
 * Mentors added by an admin: the login account (users, role mentor) plus the
 * mentor profile, and edits that keep the two in step.
 */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { CohortError } = require('./cohortService');
const { createResetToken } = require('./passwordLinks');
const { accountBaseUrl } = require('../config/hosts');
const { Op } = require('sequelize');
const { deleteChallenge } = require('./challenges');
const { removeFile } = require('./portalFiles');

const WELCOME_LINK_TTL = '7d';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PROFILE_FIELDS = ['phone', 'bio', 'expertise_areas', 'professional_background', 'availability', 'preferences'];
const STATUSES = ['active', 'inactive'];

const clean = (v) => String(v ?? '').trim();

function checkName(value) {
  const name = clean(value);
  if (!name) throw new CohortError(400, 'Enter the first and last name');
  if (name.length > 50) throw new CohortError(400, 'Names must be 50 characters or fewer');
  return name;
}

function checkEmail(value) {
  const address = clean(value).toLowerCase();
  if (!EMAIL_RE.test(address) || address.length > 100) throw new CohortError(400, 'Enter a valid email address');
  return address;
}

function profileFrom(body) {
  const profile = {};
  PROFILE_FIELDS.forEach((f) => { if (body[f] !== undefined) profile[f] = body[f] === null ? null : String(body[f]); });
  if (profile.phone && profile.phone.length > 20) throw new CohortError(400, 'Phone must be 20 characters or fewer');
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) throw new CohortError(400, 'Status must be active or inactive');
    profile.status = body.status;
  }
  return profile;
}

async function emailTaken(models, address, exceptUserId) {
  const user = await models.User.findOne({ where: { email: address } });
  return Boolean(user && user.id !== exceptUserId);
}

/** Creates the account and profile, then emails a link to choose a password. */
async function createMentor(models, body, emailService) {
  const first = checkName(body.first_name);
  const last = checkName(body.last_name);
  const address = checkEmail(body.email);
  const profile = profileFrom(body);
  if (await emailTaken(models, address)) throw new CohortError(409, 'An account with this email already exists');

  const { user, mentor } = await models.sequelize.transaction(async (transaction) => {
    const u = await models.User.create({
      first_name: first,
      last_name: last,
      email: address,
      // Nobody knows this password; the mentor chooses theirs through the emailed link
      password_hash: await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10),
      role: 'mentor',
    }, { transaction });
    const p = await models.Mentor.create({ ...profile, user_id: u.id }, { transaction });
    return { user: u, mentor: p };
  });
  const link = `${accountBaseUrl('user', 'mentor')}/reset-password/${createResetToken(user, 'user', WELCOME_LINK_TTL)}`;
  const result = await emailService.sendMentorWelcomeEmail(address, first, link);
  return { mentor: { id: mentor.id, user_id: user.id, first_name: first, last_name: last, email: address }, emailSent: Boolean(result?.success), emailError: result?.error };
}

/** Saves profile fields and the name and email on the mentor's account. The account itself never changes. */
async function updateMentor(models, id, body) {
  const mentor = await models.Mentor.findByPk(id);
  if (!mentor) throw new CohortError(404, 'Mentor not found');
  const profile = profileFrom(body);
  const account = {};
  if (body.first_name !== undefined) account.first_name = checkName(body.first_name);
  if (body.last_name !== undefined) account.last_name = checkName(body.last_name);
  if (body.email !== undefined) {
    account.email = checkEmail(body.email);
    if (await emailTaken(models, account.email, mentor.user_id)) throw new CohortError(409, 'An account with this email already exists');
  }
  await models.sequelize.transaction(async (transaction) => {
    await mentor.update(profile, { transaction });
    if (Object.keys(account).length) {
      await models.User.update(account, { where: { id: mentor.user_id }, transaction });
    }
  });
  return mentor;
}

/**
 * Deletes a mentor for good: their login, profile, past pairings and those pairings'
 * messages, the progress notes they wrote, their documents and the challenges they set
 * (with mentees' hand-ins and files). Refused while they still have current mentees.
 */
async function deleteMentor(models, id) {
  const mentor = await models.Mentor.findByPk(id);
  if (!mentor) throw new CohortError(404, 'Mentor not found');
  const current = await models.Match.findAll({
    where: { mentor_id: mentor.id, status: 'active' },
    include: [{ model: models.Mentee, as: 'Mentee', attributes: ['first_name', 'last_name'] }],
  });
  if (current.length) {
    const names = current.map((x) => (x.Mentee ? `${x.Mentee.first_name} ${x.Mentee.last_name}` : 'a mentee')).join(', ');
    throw new CohortError(409, `This mentor is still paired with ${names}. End or change these pairings on the Matches page first.`);
  }

  // Files first (outside the transaction); a file that cannot be removed is only logged
  for (const challenge of await models.Challenge.findAll({ where: { mentor_id: mentor.id } })) {
    await deleteChallenge(models, challenge);
  }
  const docs = await models.PortalDocument.findAll({ where: { owner_role: 'mentor', [Op.or]: [{ mentor_id: mentor.id }, { owner_id: mentor.user_id }] } });
  for (const d of docs) await removeFile(d.stored_name, d.file_folder === 'none' ? null : d.file_folder);

  await models.sequelize.transaction(async (transaction) => {
    if (docs.length) await models.PortalDocument.destroy({ where: { id: { [Op.in]: docs.map((d) => d.id) } }, transaction });
    const matchIds = (await models.Match.findAll({ where: { mentor_id: mentor.id }, attributes: ['id'], raw: true, transaction })).map((x) => x.id);
    if (matchIds.length) await models.Message.destroy({ where: { match_id: { [Op.in]: matchIds } }, transaction });
    await models.Message.destroy({ where: { sender_role: 'mentor', sender_id: mentor.id }, transaction });
    await models.Match.destroy({ where: { mentor_id: mentor.id }, transaction });
    await models.ProgressEntry.destroy({ where: { mentor_id: mentor.id }, transaction });
    await mentor.destroy({ transaction });
    await models.User.destroy({ where: { id: mentor.user_id, role: 'mentor' }, transaction });
  });
}

module.exports = { createMentor, updateMentor, deleteMentor };
