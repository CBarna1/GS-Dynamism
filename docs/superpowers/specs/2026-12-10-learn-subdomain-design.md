# learn.guidingstarszm.com — portal subdomain

**Date:** 2026-12-10
**Status:** Approved 2026-12-10

## Intent

Move the mentee and mentor portal to `learn.guidingstarszm.com` so the
public site (`www`) and the portal are clearly separated. The goal is a cleaner,
more structured setup, not a new product. Nothing about how the portal works
changes for users except its address.

## Goals

- Mentee and mentor pages live only on `learn.`; public pages live only on `www`.
- Old links and bookmarks keep working: they redirect (301) to the right domain.
- Every email link (set-password, reset-password, match notification, mentor
  approval) points at the correct domain for the recipient.
- The portal code has its own home in the frontend source, separate from public pages.
- Public visitors on `www` do not download portal code (lazy-loaded).
- `learn.` is not indexed by search engines.

## Non-goals

- Admin dashboard stays on `www` exactly as it is (decided).
- No separate frontend build, no second PM2 process, no new database (approach C, later if ever).
- No single sign-on across subdomains. Logins stay in `localStorage`.
- Alumni subdomain: on hold.
- Tightening `cors()` in `server.js`: worth doing, but separate work. Both hosts
  call `/api` on their own origin, so this change does not depend on it.

## Anti-goals

- Admin links or admin password resets landing on `learn.`.
- Redirect loops between the two hosts.
- Breaking local development (`localhost:5173`).

## Constraints

- One VPS (162.0.225.181), Nginx → one Express app on port 5000, PM2, memory limit ~300 MB.
- Express serves the React build and the API for every host.
- Nginx config in `nginx/guidingstarszm.conf` is copied to the server by hand;
  `deploy.sh` deploys everything else.
- Users currently logged in will have to log in once more on `learn.` (accepted
  consequence of origin-scoped `localStorage`).

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| A | Same app; Nginx-only redirects | Least work, but the split lives only in config; code no more structured |
| **B** | **Same app and build; host-aware routing in React + server-side redirects; portal code in its own section, lazy-loaded** | **Clear boundary in code, still one build/process/deploy. ~1 day.** |
| C | Separate `learn/` frontend build + shared package | Cleanest split, but double builds, shared-code extraction, more strain on small VPS. Premature. |

**Chosen: B**, because it gives the structure wanted without a second app, and moves toward C if the portal grows.

## Design

### Which page belongs where

| Host | Paths |
|---|---|
| `learn.` (portal) | `/mentee/*` (login, dashboard, messages, set-password), `/mentor/login`, `/mentor/portal`, `/mentor/messages`, `/mentor/edit-profile`, `/mentor/change-password`, `/activate/*` |
| `www` (public + admin) | everything else: public pages, `/mentor-apply`, `/login`, `/admin-login`, all admin routes |
| both | `/forgot-password`, `/reset-password/*`, `/verify-email`, `/resend-verification`, `/api/*`, `/uploads/*`, static assets |

`learn.` root (`/`) is a small chooser page, "I'm a mentee" / "I'm a mentor",
linking to `/mentee/login` and `/mentor/login` (decided). A logged-in mentee or
mentor visiting `/` goes straight to their dashboard. The chooser uses the
same look as the existing login pages, with the logo and a "Back to website"
link to `www`.

This list is defined **once** in a shared module (e.g. `frontend/src/portal/hosts.ts`,
mirrored or imported by the backend) so frontend and backend agree.

### Configuration

- Backend env: `SITE_URL=https://www.guidingstarszm.com` (already used by SEO),
  new `PORTAL_URL=https://learn.guidingstarszm.com`. `FRONTEND_URL` is replaced by
  these two (keep reading it as a fallback for `SITE_URL` during transition).
- Frontend env: `VITE_SITE_URL`, `VITE_PORTAL_URL`.
- If the portal URL is not set (local dev), the split is **off**: every route is
  served on every host, nothing redirects. Local dev keeps working unchanged.

### Server-side redirects (Express)

A middleware runs before the static/SPA handler. Based on `req.hostname` and the
path table above:
- portal path requested on `www` → 301 to the same path + query on `learn.`
- public/admin path requested on `learn.` → 301 to the same path + query on `www`
- shared paths, `/api`, `/uploads`, assets → never redirected

Must be loop-free by construction (a path belongs to exactly one host or to both).

### Frontend

- Portal pages move into their own folder (e.g. `src/portal/`) with their own
  route list, lazy-loaded with `React.lazy` so `www` visitors don't download them.
- `App.tsx` picks the route set by host: on `learn.` portal + shared routes;
  on `www` public + admin + shared routes. Unknown route on a host → that host's
  home (as now). A route belonging to the other host does a full-page
  redirect (`window.location.assign`) as a backstop to the server redirect.
- Links that cross hosts become absolute URLs via a small helper
  (e.g. `portalUrl('/mentor/login')`, `siteUrl('/login')`): Footer mentor/mentee
  login links, MenteeLogin's "Are you an administrator?" link, any "back to
  website" links in the portal.
- `ResetPassword` uses the `loginPath` the API returns; it must send admins to
  `www` and mentors/mentees to `learn.` (absolute URL when crossing hosts).

### Emails (backend)

| Email | Link host |
|---|---|
| Mentee set-password (`emailService.js`) | `PORTAL_URL` |
| Match notifications | `PORTAL_URL` |
| Mentor approval → `/mentor/login` | `PORTAL_URL` |
| Password reset (`auth.js`) | admin `User` → `SITE_URL`; mentor `User` or mentee → `PORTAL_URL` |

### SEO

- `robots.txt` on `learn.` returns `Disallow: /`.
- Sitemap on `www` lists no portal URLs.
- `index.html` canonical/og tags remain `www` (portal is not indexed anyway).

### Infrastructure (manual, on the server)

1. DNS: `A  learn  162.0.225.181`.
2. Nginx: add `learn.guidingstarszm.com` HTTP→HTTPS redirect block and an HTTPS
   block identical to the `www` one (same proxy to 5000, headers, gzip), with its
   own logs. Update `nginx/guidingstarszm.conf` in the repo to match.
3. `sudo certbot --nginx -d learn.guidingstarszm.com`
4. Add `PORTAL_URL` (and `VITE_*` for the build) to the server's env files.
5. `nginx -t && systemctl reload nginx`, then `deploy.sh`.

Order: infrastructure and env first, then deploy the code. If code ships before
`PORTAL_URL` is set, the split is simply off, so the order is safe either way.

### Testing

- Unit tests for the host/path table and the redirect middleware (each host × path
  type, query strings preserved, no loops, split off when unset).
- Unit tests for email link selection per account kind.
- Manual check after deploy: old bookmarks on `www`, each email type, admin
  reset stays on `www`, `learn.` robots.txt, `www` public page bundle excludes portal chunks.

## Left to the builder

- Exact folder names and helper names.
- Whether the backend imports the path table from the frontend or keeps a mirrored copy with a test asserting they match.
