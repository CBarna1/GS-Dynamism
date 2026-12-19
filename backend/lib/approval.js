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

module.exports = { approveMentee, LINK_DAYS };
