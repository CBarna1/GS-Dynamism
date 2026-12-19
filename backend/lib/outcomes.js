/**
 * "Send outcome emails" for a cohort: every decided applicant not yet told gets
 * the welcome (accepted → account) or rejection email. Each person is claimed with a
 * conditional update first, so two runs at once never email anyone twice; a failed
 * email releases the claim so the next run retries just that person.
 */
const { Op } = require('sequelize');
const emailService = require('../services/emailService');
const { approveMentee } = require('./approval');
const { UNDECIDED, DECIDED } = require('./applicationStages');

async function sendOutcomes(models, cohortId, { email = {} } = {}, now = new Date()) {
  const { Mentee } = models;
  const sendWelcome = email.sendWelcome || emailService.sendWelcomeEmail;
  const sendRejection = email.sendRejection || emailService.sendRejectionEmail;
  const base = { cohort_id: cohortId, anonymised_at: null };

  const pending = await Mentee.findAll({ where: { ...base, stage: { [Op.in]: DECIDED }, outcome_notified_at: null } });
  const result = { sent: 0, failed: [], undecided: 0 };
  for (const mentee of pending) {
    const [claimed] = await Mentee.update({ outcome_notified_at: now }, { where: { id: mentee.id, outcome_notified_at: null } });
    if (claimed !== 1) continue; // another run is handling this person

    let outcome;
    if (mentee.stage === 'accepted') {
      outcome = await approveMentee(models, mentee, now, { sendWelcome });
    } else {
      await mentee.update({ application_status: 'rejected' });
      const sent = await sendRejection(mentee.email, mentee.first_name);
      outcome = sent?.success ? { success: true } : { success: false, error: sent?.error || 'Email could not be sent' };
    }

    if (outcome.success) {
      result.sent += 1;
    } else {
      await Mentee.update({ outcome_notified_at: null }, { where: { id: mentee.id } });
      result.failed.push({ id: mentee.id, name: `${mentee.first_name} ${mentee.last_name}`, error: outcome.error });
    }
  }
  result.undecided = await Mentee.count({ where: { ...base, stage: { [Op.in]: UNDECIDED } } });
  return result;
}

module.exports = { sendOutcomes };
