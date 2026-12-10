const crypto = require('crypto');

/** Trimmed, lowercased email: the form every duplicate check compares. */
function normaliseEmail(email) {
  return String(email || '').trim().toLowerCase();
}

/**
 * Keyed hash of a normalised email. It survives anonymisation so a rejected
 * applicant who applies again is recognised, without keeping the address.
 * Keyed (HMAC) so a leaked database can't be matched against an email list.
 * Changing IDENTITY_HASH_SECRET stops earlier applicants being recognised.
 */
function emailHash(email) {
  const key = process.env.IDENTITY_HASH_SECRET || process.env.JWT_SECRET;
  if (!key) throw new Error('IDENTITY_HASH_SECRET or JWT_SECRET must be set');
  return crypto.createHmac('sha256', key).update(normaliseEmail(email)).digest('hex');
}

module.exports = { normaliseEmail, emailHash };
