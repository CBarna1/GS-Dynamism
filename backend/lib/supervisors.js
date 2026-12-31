/**
 * Supervisors: accounts (users with role supervisor), the 2-4 mentees each looks
 * after (mentees.supervisor_id) and their reports to management.
 */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const { CohortError } = require('./cohortService');
const { listForMentee } = require('./progress');
const { createResetToken } = require('./passwordLinks');
const { accountBaseUrl } = require('../config/hosts');
const { challengesWithSubmissions, isAccepted } = require('./challenges');

const MIN_MENTEES = 2;
const MAX_MENTEES = 4;
const WELCOME_LINK_TTL = '7d';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Creates the account and emails a link to choose a password. */
async function createSupervisor(models, { first_name, last_name, email }, emailService) {
  const first = String(first_name ?? '').trim();
  const last = String(last_name ?? '').trim();
  const address = String(email ?? '').trim().toLowerCase();
  if (!first || !last) throw new CohortError(400, 'Enter the first and last name');
  if (first.length > 50 || last.length > 50) throw new CohortError(400, 'Names must be 50 characters or fewer');
  if (!EMAIL_RE.test(address) || address.length > 100) throw new CohortError(400, 'Enter a valid email address');
  if (await models.User.findOne({ where: { email: address } })) throw new CohortError(409, 'An account with this email already exists');

  const user = await models.User.create({
    first_name: first,
    last_name: last,
    email: address,
    // Nobody knows this password; the supervisor chooses theirs through the emailed link
    password_hash: await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10),
    role: 'supervisor',
  });
  const link = `${accountBaseUrl('user', 'supervisor')}/reset-password/${createResetToken(user, 'user', WELCOME_LINK_TTL)}`;
  const result = await emailService.sendSupervisorWelcomeEmail(address, first, link);
  return { supervisor: { id: user.id, first_name: first, last_name: last, email: address }, emailSent: Boolean(result?.success), emailError: result?.error };
}

const menteeName = (m) => `${m.first_name} ${m.last_name}`;

/** Every supervisor with their mentees, a flag when they have too few, and their reports. */
async function listSupervisors(models) {
  const users = await models.User.findAll({ where: { role: 'supervisor' }, order: [['first_name', 'ASC']] });
  const ids = users.map((u) => u.id);
  const mentees = ids.length
    ? await models.Mentee.findAll({ where: { supervisor_id: { [Op.in]: ids }, anonymised_at: null }, attributes: ['id', 'first_name', 'last_name', 'supervisor_id', 'applicant_status', 'cohort_id'] })
    : [];
  const reports = ids.length
    ? await models.SupervisorReport.findAll({ where: { supervisor_id: { [Op.in]: ids } }, order: [['created_at', 'DESC']] })
    : [];
  return users.map((u) => {
    const own = mentees.filter((m) => m.supervisor_id === u.id);
    return {
      id: u.id,
      first_name: u.first_name,
      last_name: u.last_name,
      email: u.email,
      mentees: own.map((m) => ({ id: m.id, name: menteeName(m), applicant_status: m.applicant_status })),
      too_few: own.length < MIN_MENTEES,
      reports: reports.filter((r) => r.supervisor_id === u.id).map((r) => ({ id: r.id, body: r.body, created_at: r.createdAt })),
    };
  });
}

/** Accepted mentees who can be given a supervisor, with who supervises them now. */
async function assignableMentees(models) {
  const mentees = await models.Mentee.findAll({
    where: { anonymised_at: null, application_status: { [Op.in]: ['approved', 'active'] } },
    attributes: ['id', 'first_name', 'last_name', 'supervisor_id', 'applicant_status', 'cohort_id'],
    order: [['first_name', 'ASC']],
  });
  return mentees.map((m) => ({ id: m.id, name: menteeName(m), supervisor_id: m.supervisor_id, applicant_status: m.applicant_status, cohort_id: m.cohort_id }));
}

/** Gives a mentee a supervisor (or none). At most 4 mentees each. With notify, a new pairing is emailed to both. */
async function assignSupervisor(models, { menteeId, supervisorId, notify = false }, emailService = null) {
  const mentee = await models.Mentee.findByPk(menteeId);
  if (!isAccepted(mentee)) throw new CohortError(404, 'Mentee not found');
  if (supervisorId == null || supervisorId === '') {
    await mentee.update({ supervisor_id: null });
    return { supervisor_id: null };
  }
  const supervisor = await models.User.findOne({ where: { id: supervisorId, role: 'supervisor' } });
  if (!supervisor) throw new CohortError(404, 'Supervisor not found');
  if (mentee.supervisor_id === supervisor.id) return { supervisor_id: supervisor.id };
  const count = await models.Mentee.count({ where: { supervisor_id: supervisor.id, anonymised_at: null } });
  if (count >= MAX_MENTEES) throw new CohortError(409, `A supervisor can look after at most ${MAX_MENTEES} mentees`);
  await mentee.update({ supervisor_id: supervisor.id });
  if (!notify || !emailService) return { supervisor_id: supervisor.id };

  // A failed email never undoes the assignment
  let results = null;
  try {
    results = await emailService.sendSupervisorPairingEmails({ supervisor, mentee });
  } catch (err) {
    results = { supervisor: { success: false, error: err.message }, mentee: { success: false, error: err.message } };
  }
  const failed = [['supervisor', `${supervisor.first_name} ${supervisor.last_name}`], ['mentee', menteeName(mentee)]]
    .filter(([side]) => !results?.[side]?.success)
    .map(([side, name]) => `${name} (${results?.[side]?.error || 'unknown error'})`);
  return failed.length
    ? { supervisor_id: supervisor.id, emails_sent: false, email_warning: `Supervisor assigned, but the email could not be sent to ${failed.join(' and ')}.` }
    : { supervisor_id: supervisor.id, emails_sent: true };
}

/** Removes a supervisor account; their mentees are left without a supervisor. */
async function deleteSupervisor(models, supervisorId) {
  const supervisor = await models.User.findOne({ where: { id: supervisorId, role: 'supervisor' } });
  if (!supervisor) throw new CohortError(404, 'Supervisor not found');
  await models.Mentee.update({ supervisor_id: null }, { where: { supervisor_id: supervisor.id } });
  await models.SupervisorReport.destroy({ where: { supervisor_id: supervisor.id } });
  await supervisor.destroy();
  return { deleted: true };
}

/** The supervisor's own page: their mentees, each with every challenge and submission. */
async function supervisorDashboard(models, supervisorId) {
  const user = await models.User.findOne({ where: { id: supervisorId, role: 'supervisor' } });
  if (!user) throw new CohortError(404, 'Supervisor not found');
  const mentees = await models.Mentee.findAll({ where: { supervisor_id: user.id, anonymised_at: null }, order: [['first_name', 'ASC']] });
  const rows = [];
  for (const m of mentees) {
    rows.push({
      id: m.id,
      name: menteeName(m),
      email: m.email,
      phone: m.phone,
      applicant_status: m.applicant_status,
      graduated_at: m.graduated_at,
      challenges: await challengesWithSubmissions(models, m),
      recent_progress: await listForMentee(models, m.id, 3),
    });
  }
  const reports = await models.SupervisorReport.findAll({ where: { supervisor_id: user.id }, order: [['created_at', 'DESC']] });
  return {
    supervisor: { id: user.id, first_name: user.first_name, last_name: user.last_name, email: user.email },
    mentees: rows,
    reports: reports.map((r) => ({ id: r.id, body: r.body, created_at: r.createdAt })),
  };
}

async function addReport(models, { supervisorId, body }) {
  const text = String(body ?? '').trim();
  if (!text) throw new CohortError(400, 'Write your report first');
  if (text.length > 10000) throw new CohortError(400, 'The report is too long');
  const report = await models.SupervisorReport.create({ supervisor_id: supervisorId, body: text });
  return { id: report.id, body: report.body, created_at: report.createdAt };
}

module.exports = { MIN_MENTEES, MAX_MENTEES, createSupervisor, listSupervisors, assignableMentees, assignSupervisor, deleteSupervisor, supervisorDashboard, addReport };
