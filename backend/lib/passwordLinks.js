/**
 * Password links (reset, and the first password of a new supervisor account).
 * The token is a JWT signed with JWT_SECRET plus the account's current password
 * hash, so it stops working as soon as the password changes (single use).
 */
const jwt = require('jsonwebtoken');

const resetSecret = (account) => `${process.env.JWT_SECRET}:${account.password_hash}`;

function createResetToken(account, kind, expiresIn = '1h') {
  return jwt.sign({ sub: account.id, kind, purpose: 'password_reset' }, resetSecret(account), { expiresIn });
}

async function findAccountForToken(models, token) {
  const decoded = jwt.decode(token);
  if (!decoded || decoded.purpose !== 'password_reset') return null;
  const account = decoded.kind === 'mentee'
    ? await models.Mentee.findByPk(decoded.sub)
    : decoded.kind === 'user' ? await models.User.findByPk(decoded.sub) : null;
  if (!account || !account.password_hash) return null;
  try {
    jwt.verify(token, resetSecret(account));
  } catch {
    return null;
  }
  return { account, kind: decoded.kind };
}

module.exports = { createResetToken, findAccountForToken };
