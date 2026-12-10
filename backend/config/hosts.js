/**
 * Which host serves which page: www (public site + admin) or learn (portal).
 *
 * The path table lives in frontend/src/portal/paths.json so the frontend and
 * backend share one source of truth. The split is off unless PORTAL_URL is
 * set; while it is off, nothing redirects and every link uses the site URL.
 */
const paths = require('../../frontend/src/portal/paths.json');

const stripSlash = (url) => url.replace(/\/+$/, '');

const matchesPrefix = (path, prefix) => path === prefix || path.startsWith(prefix + '/');

function areaForPath(rawPath) {
  let path = String(rawPath || '/').toLowerCase();
  if (path.length > 1) path = path.replace(/\/+$/, '') || '/';
  if (path === '/') return 'shared';
  if (paths.portal.some((p) => matchesPrefix(path, p))) return 'portal';
  if (paths.shared.some((p) => matchesPrefix(path, p))) return 'shared';
  const lastSegment = path.slice(path.lastIndexOf('/') + 1);
  if (lastSegment.includes('.')) return 'shared';
  return 'site';
}

function getSiteUrl() {
  return stripSlash(process.env.SITE_URL || process.env.FRONTEND_URL || 'http://localhost:5173');
}

function isSplitEnabled() {
  return Boolean(process.env.PORTAL_URL);
}

function getPortalUrl() {
  return isSplitEnabled() ? stripSlash(process.env.PORTAL_URL) : getSiteUrl();
}

const hostnameOf = (url) => {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
};

function hostKindFor(hostname) {
  if (!isSplitEnabled() || !hostname) return 'other';
  const host = String(hostname).toLowerCase();
  if (host === hostnameOf(getPortalUrl())) return 'portal';
  if (host === hostnameOf(getSiteUrl())) return 'site';
  return 'other';
}

/** Base URL for links sent to an account: admins use www, mentors and mentees use learn. */
function accountBaseUrl(kind, role) {
  return kind === 'user' && role === 'admin' ? getSiteUrl() : getPortalUrl();
}

module.exports = { areaForPath, getSiteUrl, getPortalUrl, isSplitEnabled, hostKindFor, accountBaseUrl };
