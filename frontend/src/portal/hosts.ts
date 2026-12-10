/**
 * Which host serves which page: www (public site + admin) or learn (portal).
 * Mirrors backend/config/hosts.js; both read paths.json and are tested
 * against paths.cases.json. The split is off unless VITE_PORTAL_URL is set.
 */
import paths from './paths.json';

export type Area = 'portal' | 'site' | 'shared';
export type HostKind = 'portal' | 'site' | 'both';
export interface HostEnv {
  siteUrl?: string;
  portalUrl?: string;
}

const stripSlash = (url: string) => url.replace(/\/+$/, '');
const matchesPrefix = (path: string, prefix: string) => path === prefix || path.startsWith(prefix + '/');

export function areaForPath(rawPath: string): Area {
  let path = (rawPath || '/').toLowerCase();
  if (path.length > 1) path = path.replace(/\/+$/, '') || '/';
  if (path === '/') return 'shared';
  if (paths.portal.some((p) => matchesPrefix(path, p))) return 'portal';
  if (paths.shared.some((p) => matchesPrefix(path, p))) return 'shared';
  const lastSegment = path.slice(path.lastIndexOf('/') + 1);
  return lastSegment.includes('.') ? 'shared' : 'site';
}

const hostnameOf = (url?: string) => {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
};

export function hostKindFor(hostname: string, env: HostEnv): HostKind {
  if (!env.portalUrl) return 'both';
  const host = hostname.toLowerCase();
  if (host === hostnameOf(env.portalUrl)) return 'portal';
  if (host === hostnameOf(env.siteUrl)) return 'site';
  return 'both';
}

/** Absolute URL on the other host when this page belongs there, else null. */
export function crossHostTarget(pathWithSearch: string, kind: HostKind, env: HostEnv): string | null {
  const area = areaForPath(pathWithSearch.split(/[?#]/)[0]);
  if (kind === 'portal' && area === 'site' && env.siteUrl) return stripSlash(env.siteUrl) + pathWithSearch;
  if (kind === 'site' && area === 'portal' && env.portalUrl) return stripSlash(env.portalUrl) + pathWithSearch;
  return null;
}

export const hostEnv: HostEnv = {
  siteUrl: import.meta.env.VITE_SITE_URL || undefined,
  portalUrl: import.meta.env.VITE_PORTAL_URL || undefined,
};

export function currentHostKind(): HostKind {
  return hostKindFor(window.location.hostname, hostEnv);
}

const isSplit = () => Boolean(hostEnv.portalUrl && hostEnv.siteUrl);

/** Link to a public/admin page: absolute when the split is on. */
export function siteUrl(path: string): string {
  return isSplit() ? stripSlash(hostEnv.siteUrl!) + path : path;
}

/** Link to a portal page: absolute when the split is on. */
export function portalUrl(path: string): string {
  return isSplit() ? stripSlash(hostEnv.portalUrl!) + path : path;
}
