/** Approving a mentee: set-password link valid 7 days, then the welcome email. Never throws on email failure. */
const crypto = require('crypto');
const emailService = require('../services/emailService');

const LINK_DAYS = 7;

async function approveMentee(models, mentee, now = new Date(), { sendWelcome } = {}) {
  const token = crypto.randomBytes(32).toString('hex');
  await mentee.update({
    application_status: 'approved',
    verification_token: token,
    verification_token_expires: new Date(now.getTime() + LINK_DAYS * 24 * 60 * 60 * 1000),
    email_verified: false,
  });
  const send = sendWelcome || emailService.sendWelcomeEmail;
  const result = await send(mentee.email, mentee.first_name, token);
  if (!result?.success) console.error(`❌ Approval email failed for mentee ${mentee.id}:`, result?.error);
  return result?.success ? { success: true } : { success: false, error: result?.error || 'Email could not be sent' };
}

/** Accepted mentees who have not chosen a password yet (and whose record is not closed). */
const awaitingPassword = (mentee) => Boolean(mentee && mentee.application_status === 'approved' && !mentee.anonymised_at);

/** A fresh 7-day set-password link and welcome email; the previous link stops working. */
async function resendWelcome(models, menteeId, options) {
  const { CohortError } = require('./cohortService');
  const mentee = await models.Mentee.findByPk(menteeId);
  if (!mentee) throw new CohortError(404, 'Mentee not found');
  if (!awaitingPassword(mentee)) {
    throw new CohortError(409, 'A welcome link can only be sent to accepted mentees who have not set their password yet');
  }
  return approveMentee(models, mentee, new Date(), options);
}

module.exports = { approveMentee, resendWelcome, awaitingPassword, LINK_DAYS };
