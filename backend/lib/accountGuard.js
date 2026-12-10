/** Mentee accounts closed at the end of a cohort lose access at once, even with a valid token. */
const CLOSED_MESSAGE = 'This account has been closed';

async function isMenteeOpen(models, menteeId) {
  const mentee = await models.Mentee.findByPk(menteeId, { attributes: ['id', 'anonymised_at'] });
  return Boolean(mentee && !mentee.anonymised_at);
}

module.exports = { isMenteeOpen, CLOSED_MESSAGE };
