# learn.guidingstarszm.com Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve the mentee/mentor portal on `learn.guidingstarszm.com` and the public site and admin on `www`, from the same Express app and React build.

**Architecture:** A single JSON table (`frontend/src/portal/paths.json`) says which paths belong to the portal, which are shared, and which belong to the site. The backend uses it for 301 redirects between hosts, for a host-aware `robots.txt` and for choosing the host in email links. The frontend uses it to pick a route set per host and to lazy-load the portal. The split is off unless `PORTAL_URL` / `VITE_PORTAL_URL` are set, so local dev and any deploy before the infrastructure is ready behave exactly as today.

**Tech Stack:** Express 5 (CommonJS), React 19 + React Router 6 + Vite 7 (TypeScript), Node 24. Tests: `node:test` (backend, no new dependency), Vitest (frontend, new dev dependency).

**Spec:** `docs/superpowers/specs/2026-12-10-learn-subdomain-design.md`

## Global Constraints

- Admin pages stay on `www`. Admin password-reset links point at `www`.
- No second build, no second PM2 process, no new database, no SSO.
- Split is **off** when `PORTAL_URL` (backend) / `VITE_PORTAL_URL` (frontend) is unset: nothing redirects and every route works on every host.
- Production values: `SITE_URL=https://www.guidingstarszm.com`, `PORTAL_URL=https://learn.guidingstarszm.com` (same values for the `VITE_` variants).
- Env values are set on the server, never committed (`frontend/.env.production.local` is already git-ignored by `*.local`; `backend/.env` is untracked).
- Portal paths: `/mentee/*`, `/mentor/login`, `/mentor/portal`, `/mentor/messages`, `/mentor/edit-profile`, `/mentor/change-password`, `/activate/*`. Shared: `/`, `/forgot-password`, `/reset-password/*`, `/verify-email`, `/resend-verification`, `/api/*`, `/uploads/*`, `/assets/*`, `/.well-known/*`, any path whose last segment contains a dot. Everything else is site.
- `learn.` root shows the "I'm a mentee / I'm a mentor" chooser. Logged-in mentors and mentees skip it and go to their dashboards.
- `learn.` must not be indexed: `robots.txt` there is `User-agent: *` / `Disallow: /`.
- Work on branch `feat/learn-subdomain`. Commit the spec and this plan with Task 1.

## Review Focus

1. **Look-alike paths:** `/mentees`, `/mentors`, `/mentor-apply` and `/mentor-applications` are site/admin pages and must **not** match the `/mentee` or `/mentor/...` portal prefixes. Matching is by whole path segment. (Covered by cases in `paths.cases.json`, Task 1.)
2. **Case and trailing slashes:** Express and React Router both match routes case-insensitively, so `/Mentee/Login/` must be treated as portal. If it isn't, the page renders on the wrong host and no redirect happens. (Cases in Task 1.)
3. **Query strings survive redirects:** reset/activation links such as `/mentee/set-password/abc?x=1` arriving on `www` must land on `learn.` with path and query intact. (Task 2 test, Task 4 test.)
4. **Unknown hosts never redirect:** requests to the bare IP, the bare `guidingstarszm.com` domain or `localhost` while the split is on must be served as normal, never bounced. (Task 2 test.)
5. **Non-GET requests are never redirected:** a `POST /api/...` or a form POST must not get a 301, which would turn it into a GET. (Task 2 test.)

---

### Task 1: Shared path table and backend host helpers

**Files:**
- Create: `frontend/src/portal/paths.json`
- Create: `frontend/src/portal/paths.cases.json`
- Create: `backend/config/hosts.js`
- Create: `backend/tests/hosts.test.js`
- Modify: `backend/package.json` (add `"test": "node --test tests/"`)
- Add to commit: the spec and this plan

**Interfaces:**
- Produces `paths.json`: `{ "portal": string[], "shared": string[] }`, prefixes from Global Constraints (without `/`, which the code handles).
- Produces `paths.cases.json`: `Array<{ path: string, area: "portal" | "site" | "shared" }>`. Task 4 uses it too.
- Produces `backend/config/hosts.js` exports:
  - `areaForPath(path: string): 'portal' | 'site' | 'shared'`
  - `getSiteUrl(): string`: `SITE_URL || FRONTEND_URL || 'http://localhost:5173'`, trailing slash stripped
  - `getPortalUrl(): string`: `PORTAL_URL` if set, else `getSiteUrl()`
  - `isSplitEnabled(): boolean`: true when `PORTAL_URL` is set
  - `hostKindFor(hostname: string): 'portal' | 'site' | 'other'`: `'other'` when the split is off or the hostname matches neither URL's hostname
  - `accountBaseUrl(kind: 'user' | 'mentee', role?: string): string`: `getSiteUrl()` for `kind === 'user' && role === 'admin'`, otherwise `getPortalUrl()`
  - Every function reads `process.env` at call time (tests set env per case).

- [ ] **Step 1: Write `paths.json` and `paths.cases.json`**

The cases file must include at least these rows (path → area):
`/`→shared, `/home`→site, `/login`→site, `/dashboard`→site, `/messages`→site, `/mentees`→site, `/mentors`→site, `/mentor-apply`→site, `/mentor-applications`→site, `/mentee`→portal, `/mentee/login`→portal, `/mentee/set-password/abc`→portal, `/MENTEE/Login/`→portal, `/mentor/login`→portal, `/mentor/portal`→portal, `/mentor/edit-profile`→portal, `/activate/tok`→portal, `/forgot-password`→shared, `/reset-password/tok`→shared, `/verify-email`→shared, `/resend-verification`→shared, `/api/auth/login`→shared, `/uploads/a.jpg`→shared, `/assets/index-abc.js`→shared, `/img/HORIZONTAL.png`→shared, `/robots.txt`→shared, `/sitemap.xml`→shared, `/.well-known/security.txt`→shared.

- [ ] **Step 2: Write failing tests in `backend/tests/hosts.test.js`**

```js
const cases = require('../../frontend/src/portal/paths.cases.json');
for (const { path, area } of cases) {
  test(`areaForPath ${path}`, () => assert.equal(areaForPath(path), area));
}
// with SITE_URL=https://www.guidingstarszm.com, PORTAL_URL=https://learn.guidingstarszm.com:
assert.equal(hostKindFor('learn.guidingstarszm.com'), 'portal');
assert.equal(hostKindFor('www.guidingstarszm.com'), 'site');
assert.equal(hostKindFor('guidingstarszm.com'), 'other');
assert.equal(hostKindFor('162.0.225.181'), 'other');
assert.equal(accountBaseUrl('user', 'admin'), 'https://www.guidingstarszm.com');
assert.equal(accountBaseUrl('user', 'mentor'), 'https://learn.guidingstarszm.com');
assert.equal(accountBaseUrl('mentee'), 'https://learn.guidingstarszm.com');
// with PORTAL_URL unset:
assert.equal(isSplitEnabled(), false);
assert.equal(hostKindFor('learn.guidingstarszm.com'), 'other');
assert.equal(accountBaseUrl('mentee'), getSiteUrl());
// SITE_URL with trailing slash is normalised:
// SITE_URL='https://www.guidingstarszm.com/' → getSiteUrl() === 'https://www.guidingstarszm.com'
```

Save and restore `process.env` around each group.

- [ ] **Step 3: Run `cd backend && npm test`.** Expected: FAIL, `Cannot find module '../config/hosts'`.

- [ ] **Step 4: Implement `backend/config/hosts.js`**

`areaForPath`: lowercase the path, strip one trailing slash (except for `/`). Then: `/` → shared; matches a portal prefix (`p === prefix || p.startsWith(prefix + '/')`) → portal; matches a shared prefix the same way → shared; last segment contains `.` → shared; else site. Load the table with `require('../../frontend/src/portal/paths.json')`.

- [ ] **Step 5: Run `cd backend && npm test`.** Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/portal/paths.json frontend/src/portal/paths.cases.json backend/config/hosts.js backend/tests/hosts.test.js backend/package.json docs/superpowers
git commit -m "feat(learn): shared portal path table and backend host helpers"
```

---

### Task 2: Backend redirects and host-aware robots.txt

**Files:**
- Create: `backend/middleware/hostRedirect.js`
- Create: `backend/tests/hostRedirect.test.js`
- Modify: `backend/server.js`: mount after the body parsers, before `setupSEORoutes(app)`
- Modify: `backend/routes/seo.js`: `/robots.txt` handler

**Interfaces:**
- Consumes: `areaForPath`, `hostKindFor`, `getSiteUrl`, `getPortalUrl` from Task 1.
- Produces: `module.exports = function hostRedirect(req, res, next)`.

- [ ] **Step 1: Write failing tests.** Call the middleware with fake `req` (`{ method, hostname, path, originalUrl }`) and fake `res` (records `redirect(status, url)`), with the split env on:
  - `GET www /mentee/set-password/abc?x=1` → `redirect(301, 'https://learn.guidingstarszm.com/mentee/set-password/abc?x=1')`
  - `GET learn /about` → `redirect(301, 'https://www.guidingstarszm.com/about')`
  - `GET learn /` and `GET www /` → `next()` called, no redirect
  - `GET learn /reset-password/t` and `GET www /forgot-password` → `next()`
  - `GET learn /api/mentee-portal/me` → `next()`
  - `GET www /mentees` → `next()`
  - `POST www /mentee/login` → `next()`
  - `GET 162.0.225.181 /mentee/login` and `GET guidingstarszm.com /mentee/login` → `next()`
  - With `PORTAL_URL` unset: `GET www /mentee/login` → `next()`

- [ ] **Step 2: Run `npm test`.** Expected: FAIL, module not found.

- [ ] **Step 3: Implement `hostRedirect`.** Redirect only for `GET`/`HEAD`. Host `portal` with area `site` → `getSiteUrl() + req.originalUrl`. Host `site` with area `portal` → `getPortalUrl() + req.originalUrl`. Otherwise call `next()`.

- [ ] **Step 4: Run `npm test`.** Expected: all pass.

- [ ] **Step 5: Wire it up.** In `server.js` add `app.use(require('./middleware/hostRedirect'))` after `express.urlencoded`. In `seo.js`, at the top of the `/robots.txt` handler: if `hostKindFor(req.hostname) === 'portal'`, send `'User-agent: *\nDisallow: /\n'` as `text/plain` and return. Leave the www output unchanged.

- [ ] **Step 6: Smoke test locally.** Start the server with `PORTAL_URL=https://learn.guidingstarszm.com SITE_URL=https://www.guidingstarszm.com npm run dev`, then run:
  - `curl -sI -H "Host: www.guidingstarszm.com" localhost:5000/mentee/login`. Expected: `301` with `Location: https://learn.guidingstarszm.com/mentee/login`.
  - `curl -s -H "Host: learn.guidingstarszm.com" localhost:5000/robots.txt`. Expected: `Disallow: /`.

  If the DB is not available locally, skip this step and note it. The unit tests cover the logic.

- [ ] **Step 7: Commit** `feat(learn): redirect portal/site paths between hosts; noindex learn`

---

### Task 3: Email links point at the right host

**Files:**
- Modify: `backend/services/emailService.js:40` (mentee set-password link) → `getPortalUrl()`
- Modify: `backend/services/emailService.js:231` (match notifications) → `getPortalUrl()`
- Modify: `backend/routes/mentorApplications.js:249` (approval → `/mentor/login`) → `getPortalUrl()`
- Modify: `backend/routes/auth.js:215-231` (forgot-password) → per target `accountBaseUrl(target.kind, target.account.role)`
- Modify: `backend/routes/auth.js:272-273` (reset-password response): add `loginUrl: accountBaseUrl(kind, account.role) + loginPath` next to the existing `loginPath`
- Modify: `backend/.env.example`: add `SITE_URL` and `PORTAL_URL` with a comment that leaving `PORTAL_URL` empty turns the split off
- Test: `backend/tests/hosts.test.js` (already covers `accountBaseUrl`)

**Interfaces:**
- Consumes: `getPortalUrl`, `accountBaseUrl` (Task 1).
- Produces: the `POST /api/auth/reset-password` success JSON gains `loginUrl: string` (absolute). Task 7 uses it.

- [ ] **Step 1: Make the replacements above.** `grep -rn "FRONTEND_URL" backend --include=*.js | grep -v node_modules` must then show only `config/hosts.js` (plus the commented-out line at `mentorApplications.js:101`).
- [ ] **Step 2: Run `cd backend && npm test`.** Expected: pass. Also run `node -e "require('./routes/auth'); require('./routes/mentorApplications'); require('./services/emailService')"`. Expected: no error.
- [ ] **Step 3: Commit** `feat(learn): email links use portal or site URL per account`

---

### Task 4: Frontend host helpers and Vitest

**Files:**
- Modify: `frontend/package.json`: `npm i -D vitest`, add `"test": "vitest run"`
- Modify: `frontend/tsconfig.app.json`: add `"resolveJsonModule": true`
- Create: `frontend/src/portal/hosts.ts`
- Create: `frontend/src/portal/hosts.test.ts`

**Interfaces:**
- Consumes: `paths.json`, `paths.cases.json` (Task 1).
- Produces, from `frontend/src/portal/hosts.ts`:
  - `type Area = 'portal' | 'site' | 'shared'`
  - `type HostKind = 'portal' | 'site' | 'both'`
  - `interface HostEnv { siteUrl?: string; portalUrl?: string }`
  - `areaForPath(path: string): Area`: same rules as the backend
  - `hostKindFor(hostname: string, env: HostEnv): HostKind`: `'both'` when `portalUrl` is unset or the hostname matches neither
  - `crossHostTarget(pathWithSearch: string, kind: HostKind, env: HostEnv): string | null`: absolute URL on the other host when `kind` is `portal` and the area is `site`, or `kind` is `site` and the area is `portal`; else `null`
  - `currentHostKind(): HostKind`: `window.location.hostname` with `import.meta.env.VITE_SITE_URL` / `VITE_PORTAL_URL`
  - `siteUrl(path: string): string` / `portalUrl(path: string): string`: absolute when the split is on, the bare `path` when it is off

- [ ] **Step 1: Write failing tests** in `hosts.test.ts`:
  - every row of `paths.cases.json`: `expect(areaForPath(path)).toBe(area)`
  - env `{ siteUrl: 'https://www.guidingstarszm.com', portalUrl: 'https://learn.guidingstarszm.com' }`:
    - `hostKindFor('learn.guidingstarszm.com', env)` → `'portal'`; `hostKindFor('localhost', env)` → `'both'`
    - `crossHostTarget('/mentee/set-password/abc?x=1', 'site', env)` → `'https://learn.guidingstarszm.com/mentee/set-password/abc?x=1'`
    - `crossHostTarget('/about', 'portal', env)` → `'https://www.guidingstarszm.com/about'`
    - `crossHostTarget('/forgot-password', 'portal', env)` → `null`; `crossHostTarget('/mentee/login', 'both', env)` → `null`
  - env `{}`: `hostKindFor('learn.guidingstarszm.com', {})` → `'both'`
- [ ] **Step 2: Run `cd frontend && npm test`.** Expected: FAIL, cannot resolve `./hosts`.
- [ ] **Step 3: Implement `hosts.ts`.**
- [ ] **Step 4: Run `npm test`, then `npm run build`.** Expected: tests pass and the build succeeds (`tsc -b` accepts the JSON import).
- [ ] **Step 5: Commit** `feat(learn): frontend host helpers with shared path cases`

---

### Task 5: Split routes by host; lazy-load the portal

**Files:**
- Create: `frontend/src/routes/guards.tsx`: move `ProtectedRoute` and `GuestRoute` out of `App.tsx` unchanged
- Create: `frontend/src/routes/sharedRoutes.tsx`
- Create: `frontend/src/portal/PortalApp.tsx`
- Move with `git mv` into `frontend/src/portal/pages/`: `MenteeLogin`, `MenteeDashboard`, `MentorLogin`, `MentorPortal`, `MessagesPage`, `EditMentorProfile`, `ChangeMentorPassword`, `SetPasswordPage` (fix their relative imports)
- Modify: `frontend/src/App.tsx`

**Interfaces:**
- Consumes: `currentHostKind`, `areaForPath`, `crossHostTarget` (Task 4).
- Produces:
  - `guards.tsx`: `export function ProtectedRoute(...)`, `export function GuestRoute(...)` (same signatures as today)
  - `sharedRoutes.tsx`: `export function sharedRoutes(wrap: (el: JSX.Element) => JSX.Element): JSX.Element`, a fragment of `<Route>` elements for `/forgot-password`, `/reset-password/:token`, `/verify-email`, `/resend-verification`, each element passed through `wrap`
  - `PortalApp.tsx`: `export default function PortalApp()`, which renders its own `<Routes>`: the portal routes exactly as they are today (login, dashboard, messages, mentor pages, `/mentee/set-password/:token`, `/activate/:token` → `VerifyEmail`), plus `sharedRoutes(el => el)`, plus `*` → `<Navigate to="/" replace />`. Task 6 adds `/`.

- [ ] **Step 1: Restructure `App.tsx`.** `AppRoutes` does this in order:
  1. `kind = currentHostKind()`. `target = crossHostTarget(pathname + search, kind, env)`. If `target` is set, call `window.location.replace(target)` in an effect and render `null`.
  2. If `kind === 'portal'` or `areaForPath(pathname) === 'portal'`, render `<Suspense fallback={loading}><PortalApp /></Suspense>`, with `PortalApp` imported via `React.lazy`. No Navbar.
  3. Otherwise render today's public and admin `<Routes>` with the Navbar logic. Shared pages come from `sharedRoutes(el => <PublicLayout>{el}</PublicLayout>)`, and portal routes are removed. `/activate/:token` and `/mentee/set-password/:token` now live only in `PortalApp`.
  
  Remove the portal entries from `isPortalRoute`/`isLoginPage`/`isActivationPage` only where they are now unreachable in this branch.
- [ ] **Step 2: Run `npm run build`.** Expected: success, and `frontend/dist/assets/` contains a separate `PortalApp-*.js` chunk. Check: `ls frontend/dist/assets | grep -i portal`.
- [ ] **Step 3: Run `npm run lint && npm test`.** Expected: no new lint errors, tests pass.
- [ ] **Step 4: Manual check with the split off** (`npm run dev`, no `.env.*.local`): `/home`, `/mentee/login`, `/mentor/login`, `/login` and `/forgot-password?type=mentor` all render as before. Log in as a mentee, open the dashboard and messages, and log out.
- [ ] **Step 5: Manual check with the split on.** Create `frontend/.env.development.local` with `VITE_SITE_URL=http://localhost:5173` and `VITE_PORTAL_URL=http://learn.localhost:5173`, then restart the dev server.
  - `http://localhost:5173/mentee/login` → browser lands on `http://learn.localhost:5173/mentee/login`
  - `http://learn.localhost:5173/about` → lands on `http://localhost:5173/about`
  - `http://learn.localhost:5173/forgot-password` → renders on learn
  
  If Vite rejects the host, add `server.allowedHosts: ['.localhost']` to `vite.config.ts`. Delete the `.local` file afterwards (it is ignored anyway).
- [ ] **Step 6: Commit** `refactor(learn): host-aware routing, portal pages in src/portal, lazy-loaded`

---

### Task 6: Chooser page at learn root

**Files:**
- Create: `frontend/src/portal/pages/PortalHome.tsx`
- Modify: `frontend/src/portal/PortalApp.tsx`: add `<Route path="/" element={<PortalHome />} />`

**Interfaces:**
- Consumes: `AuthContext` (`token`, `role`, `isLoading`); `siteUrl` (Task 4).

- [ ] **Step 1: Implement `PortalHome`.**
  - While `isLoading`, render nothing.
  - If `token` is set and the role is `mentor`, `<Navigate to="/mentor/portal" replace />`. If the role is `mentee`, `<Navigate to="/mentee/dashboard" replace />`. Admins and logged-out visitors see the chooser.
  - The chooser has two large cards, "I'm a mentee" → `/mentee/login` and "I'm a mentor" → `/mentor/login`, with a one-line subtitle each.
  - Add the logo at the top and a "Back to website" link to `siteUrl('/home')`.
  - Styling copies the existing login pages (same background, card, orange `#FF9148` accent, logo asset).
- [ ] **Step 2: Run `npm run build && npm run lint`.** Expected: success.
- [ ] **Step 3: Manual check with the split on** (as in Task 5 Step 5): `learn.localhost:5173/` shows the chooser and both cards reach the right login. Logged in as a mentor, `/` goes to `/mentor/portal`. Check the page on a ~375 px wide viewport: the cards stack.
- [ ] **Step 4: Commit** `feat(learn): mentee/mentor chooser on learn root`

---

### Task 7: Cross-host links

**Files:**
- Modify: `frontend/src/components/Footer.tsx:151-158`: Mentor/Mentee Login become `<a href={portalUrl('/mentor/login')}>` / `portalUrl('/mentee/login')` (keep classes; "Become a Mentor" stays a `Link`)
- Modify: `frontend/src/portal/pages/MenteeLogin.tsx:63` (logo) and `MentorLogin.tsx:60` (logo) and `:131` ("Back to home"): `<a href={siteUrl('/home')}>`
- Modify: `frontend/src/portal/pages/MenteeLogin.tsx:162` ("Are you an administrator?") → `<a href={siteUrl('/login')}>`
- Modify: `frontend/src/portal/pages/MentorLogin.tsx:126` ("Become a mentor" → `/mentor-apply`) → `<a href={siteUrl('/mentor-apply')}>`
- Modify: `frontend/src/pages/ResetPassword.tsx:33`: if the response has `loginUrl` and its origin differs from `window.location.origin`, `window.location.assign(loginUrl)`; otherwise `navigate(loginPath)` as now
- Modify: `frontend/src/pages/ForgotPassword.tsx:93`: "Back to login" for `type=admin` → `siteUrl('/login')`, otherwise `portalUrl(LOGIN_PATHS[...])`, as `<a href>`

**Interfaces:**
- Consumes: `siteUrl`, `portalUrl` (Task 4); `loginUrl` from the reset-password API (Task 3).

- [ ] **Step 1: Make the edits above.** With the split off, `siteUrl`/`portalUrl` return the bare path, so behaviour is unchanged.
- [ ] **Step 2: Run `npm run build && npm run lint && npm test`.** Expected: success.
- [ ] **Step 3: Manual check with the split on**: the footer links go to learn; the admin link on the mentee login goes to `localhost:5173/login`; "Back to home" goes to the www home.
- [ ] **Step 4: Commit** `feat(learn): cross-host links between site and portal`

---

### Task 8: Nginx config and deployment runbook

**Files:**
- Modify: `nginx/guidingstarszm.conf`: add a `learn.guidingstarszm.com` port-80 block (ACME + 301 to https) and a 443 block identical to the `www` one, except `server_name learn.guidingstarszm.com`, its own cert paths (`/etc/letsencrypt/live/learn.guidingstarszm.com/`), its own access/error logs and an extra `add_header X-Robots-Tag "noindex, nofollow" always;`
- Create: `docs/LEARN_SUBDOMAIN_DEPLOY.md`

- [ ] **Step 1: Write the Nginx blocks.**
- [ ] **Step 2: Write the runbook.** Steps in this order:
  1. DNS `A learn 162.0.225.181`, and check with `nslookup learn.guidingstarszm.com`.
  2. Copy the conf and add the port-80 block only, then `sudo nginx -t && sudo systemctl reload nginx`.
  3. `sudo certbot certonly --webroot -w /var/www/certbot -d learn.guidingstarszm.com`.
  4. Add the 443 block, then `nginx -t`, then reload.
  5. In `backend/.env` set `SITE_URL=https://www.guidingstarszm.com` and `PORTAL_URL=https://learn.guidingstarszm.com`. Create `frontend/.env.production.local` with the `VITE_` versions.
  6. `bash deploy.sh`.
  7. Post-deploy checks: `curl -sI https://www.guidingstarszm.com/mentee/login` → 301 to learn; `curl -s https://learn.guidingstarszm.com/robots.txt` → `Disallow: /`; the chooser loads; a test mentor password reset email links to learn; an admin reset links to www.
  8. Rollback: empty `PORTAL_URL`, delete `frontend/.env.production.local`, run `deploy.sh`. The split is then off. Old 301s cached in browsers still point at learn, which keeps working because the learn host serves every route when the split is off.
- [ ] **Step 3: Commit** `docs(learn): nginx server block and deployment runbook`
