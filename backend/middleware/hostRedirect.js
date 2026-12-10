const { areaForPath, hostKindFor, getSiteUrl, getPortalUrl } = require('../config/hosts');

/**
 * Sends portal pages requested on www to learn, and site pages requested on
 * learn to www (301, path and query kept). Shared paths, unknown hosts and
 * non-GET requests pass through. Does nothing while PORTAL_URL is unset.
 */
module.exports = function hostRedirect(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();

  const host = hostKindFor(req.hostname);
  if (host === 'other') return next();

  const area = areaForPath(req.path);
  if (host === 'portal' && area === 'site') return res.redirect(301, getSiteUrl() + req.originalUrl);
  if (host === 'site' && area === 'portal') return res.redirect(301, getPortalUrl() + req.originalUrl);
  return next();
};
