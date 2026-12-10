# Cohorts, board export and end-of-cohort anonymisation

**Date:** 2026-12-10
**Status:** Approved 2026-12-10 (with re-applicant priority added at approval)

## Intent

Admins run the programme in numbered cohorts (currently Cohort 6; two cohorts a
year, about 80 mentees and 30 mentors each). They need:

1. **Every mentee tagged with a cohort**, so board reports can be broken down by cohort.
2. **A CSV export for board reports:** mentees, their matches and their cohort.
3. **Re-applicants who were turned down get priority** (added at approval): when
   someone whose earlier application was rejected applies again, the system
   recognises them and puts them first for the admins.
4. **A privacy-driven end-of-cohort step:** export (the backup), then block the
   cohort's mentees, then anonymise their personal details. What mentees shared
   with their mentors (messages, progress notes) stays.

The process must be **very streamlined for admins**: one place, hard to get wrong.
The user's reason for removing data is **privacy** (keep only what is needed). It
is not about disk space: the whole database is about 120 MB on a 20 GB disk.

## Goals

- A **Cohorts** admin page that manages cohorts and applications in one place.
- **Opening applications means choosing a cohort number.** Only a number higher
  than every existing cohort can be chosen, so past cohorts can't be opened.
- Applicants are **tagged automatically** with the cohort whose applications are open.
- **Export per cohort, or for all cohorts**, at any time, as a CSV that opens
  correctly in Excel.
- A guided **End cohort** flow: export → confirm → block + anonymise, in one transaction.
- Anonymised mentees **lose access immediately**, including logins that are still active.
- Messages, progress notes and matches stay, so board figures and mentors' history stay intact.
- Existing mentees can be **assigned to cohorts in bulk**.
- A previously **rejected** applicant can apply again for a later cohort, is
  recognised (even after their old record was anonymised) and is flagged **Priority**.

## Non-goals

- Cohorts for mentors. Mentors are not anonymised and may serve several cohorts.
- Mentor application dates (`mentor_apply_open_date`) are unchanged.
- Linking cohorts to graduation pages (possible later).
- Storing backups on the server. The export is downloaded by the admin and the
  server keeps no copy (privacy, and nothing to manage).
- The messages-page polling fix: a separate change, done first.
- Undo of anonymisation. It is permanent by design; the export is the only copy.

## Anti-goals

- Anonymising the wrong cohort, or anonymising without a downloaded export.
- A mentee from an ended cohort still using the portal on an old login.
- Mentors' message history breaking or showing errors after anonymisation.
- Board numbers changing after a cohort ends (counts must survive anonymisation).
- Admins having to set application dates in two places.

## Constraints

- Single VPS (1 CPU, ~1 GB RAM), Express 5 + Sequelize + MySQL, React admin.
- `sequelize.sync({ alter: false })` creates new tables but **does not add columns
  to existing tables**. New `mentees` columns need a migration script in
  `backend/scripts/` (existing pattern: `migrate*.js`), run from `deploy.sh`.
- Mentee JWTs last 7 days and `authMiddleware` / `menteAuth` trust the token
  without reading the database.
- Today the application page has only an **open** date (`apply_open_date` content
  field, checked in `ApplyPage.tsx` and `menteeController.createMentee`). There is
  no close date: applications stay open forever once opened.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A** | **One Cohorts page controls applications, export and ending (chosen)** | **One place, hard to misuse, dates can't conflict; ~2–3 days** |
| B | Cohort dropdown beside today's date field, export on Mentees page, end-cohort elsewhere | Less work, but three screens, dates and cohort can disagree, easier to end the wrong cohort |
| C | Cohort ends automatically on a date, anonymised a week later | Nothing to remember, but a permanent deletion happens with no one pressing a button |

**Chosen: A** (user), because admins want it streamlined and the deletion step needs a human gate.

## Design

### Data

New table `cohorts`:

| Column | Type | Notes |
|---|---|---|
| `id` | int PK | |
| `number` | int, unique, not null | 6, 7, … |
| `applications_open_at` | datetime, null | set when applications are opened for it |
| `applications_close_at` | datetime, null | |
| `ended_at` | datetime, null | set by End cohort |
| `ended_by` | int, null | admin `users.id` |
| timestamps | | |

New columns on `mentees` (migration script, idempotent):

| Column | Type | Notes |
|---|---|---|
| `cohort_id` | int, null, FK → cohorts.id | |
| `anonymised_at` | datetime, null | |
| `email_hash` | char(64), null, indexed | HMAC-SHA256 of the trimmed, lowercased email; kept after anonymisation |
| `priority` | boolean, default false | set for re-applicants who were rejected before |
| `previous_application_id` | int, null | the earlier rejected `mentees.id` |

The migration backfills `email_hash` for every existing, non-anonymised mentee.

**Cohort status** is derived, never stored:
- `ended` if `ended_at` is set
- `scheduled` if the open date is in the future
- `open` if now is between the open and close dates
- otherwise `running`

There is at most one cohort `open` or `scheduled` at a time.

### One-time setup (in the migration)

- Create Cohort **6** with no application dates (status `running`), unless it exists.
- Existing mentees are **not** tagged automatically; some may belong to earlier
  cohorts. Admins use bulk assign (below).
- If `apply_open_date` holds a **future** date at migration time, log a warning so
  the admin re-creates it as "Open applications for Cohort 7" (*builder's call:
  log and leave it; don't guess a cohort number*).

### Cohorts page (admin, new sidebar item "Cohorts")

```
Cohorts                                              [ Open applications ▸ ]
  #   Status               Applications           Mentees  Matched  Actions
  7   Applications open    1 Jan – 28 Feb 2027        12        0   Export · Edit dates · Close now
  6   Running              —                          78       74   Export · End cohort
  5   Ended 3 Jun 2026     —                          80       80   Export
  Not assigned to a cohort                             4            Assign ▸
                                                        [ Export all cohorts ]
```

- **Open applications:** the dialog asks for the cohort number, pre-filled with the
  highest existing number + 1, plus the open and close dates (close after open,
  close in the future).
  - The server rejects a number ≤ the highest existing number, and also rejects
    the request if any cohort is already `open` or `scheduled`.
  - It creates the cohort with those dates.
- **Edit dates / Close now:** only for an `open` or `scheduled` cohort. "Close now"
  sets the close date to now.
- **Add past cohort record** (small link under the table): creates a cohort with
  a number lower than the current one and **no application dates**. It exists
  only so admins can tag existing mentees from earlier cohorts (for example 5).
  It cannot be opened for applications.
- **"Not assigned" row:** links to the Mentees page filtered to mentees with no cohort.

### Application page and signup

- New public endpoint `GET /api/cohorts/intake` returns
  `{ state: 'open' | 'scheduled' | 'closed', number?, opens_at?, closes_at? }`.
- `ApplyPage` uses it instead of `apply_open_date`:
  - `scheduled`: the existing countdown (`ApplicationCountdown`) to `opens_at`, with "Cohort 7".
  - `open`: the form, with "Applying for Cohort 7".
  - `closed`: a "Applications are closed" message. The wording is a new content
    field so admins can edit it.
- `createMentee` rejects the request unless a cohort is `open` at the moment of
  submission, and sets `cohort_id` to it. Server time decides, not the browser.
- The `apply_open_date` field is no longer used. Remove it from the content
  manager UI if it appears there by key; keep the database row (harmless).

### Re-applicants (priority)

Today a second application with the same email fails ("Email already registered").
New behaviour in `createMentee`, using the normalised email (trim + lowercase):

1. **Same email, not rejected** (`pending`, `approved` or `active`): refused as today ("Email already registered").
2. **Same email, rejected, record still has the email** (its cohort hasn't ended):
   - The old record keeps its data and stays in its cohort for the board figures.
   - Its `email` is replaced with `reapplied-<id>@anonymised.invalid`, which frees
     the unique email. Its `email_hash` is unchanged.
   - A **new** mentee record is created for the open cohort with `priority = true`
     and `previous_application_id` = the old id.
   - Both steps run in one transaction.
3. **No email match, but an anonymised `rejected` record with the same `email_hash`:**
   the new record is created with `priority = true` and `previous_application_id`
   set. Nothing about the old person is restored.
4. **Same person, same open cohort, rejected already:** refused ("You have already
   applied for this cohort"). Re-applying only counts for a later cohort.

- **Only email identifies a re-applicant.** A different email isn't recognised
  (accepted limitation).
- "Rejected" means `application_status = 'rejected'` at the time of the new application.
- **HMAC key:** a dedicated env var `IDENTITY_HASH_SECRET`, falling back to
  `JWT_SECRET` when unset. Rotating the key means earlier rejected applicants are
  no longer recognised; the runbook says so. (*My call:* an HMAC rather than a plain
  hash, so a leaked database can't be matched against a list of emails.)
- **Privacy trade-off (accepted):** anonymised rejected records keep the
  `email_hash`, but no readable personal data.

**What "priority" means for admins (my call; the user can adjust):**
- Pending priority applicants are **sorted first** on the Mentees page.
- They carry an orange **"Priority · re-applicant"** badge, with "previously not
  accepted in Cohort N" on hover or in the details.
- A **Priority** filter.
- The Cohorts page row shows "12 mentees (3 priority)".
- An export column `Priority re-applicant` (Yes/No).
- Priority **doesn't** approve anyone automatically. It only makes sure they are
  reviewed first.

### Mentees page (existing admin page)

- New **Cohort** column and a **cohort filter** (All, each number, Not assigned).
- **Bulk assign:** checkboxes, then "Assign to cohort ▾", for cohorts that are not
  ended. Single-mentee edit also gets a cohort dropdown.
- Anonymised mentees show as "Former mentee #123", greyed out and not editable.

### Export (CSV)

`GET /api/cohorts/:id/export.csv` and `GET /api/cohorts/export.csv` (all), admin only.
Both send a `Content-Disposition` download named `guiding-stars-cohort-6-2026-12-10.csv`
or `guiding-stars-all-cohorts-2026-12-10.csv`.

**One row per mentee.** For a mentee with several matches, use their latest match.
Columns:

`Cohort, Mentee ID, First name, Last name, Email, Phone, Status, Priority re-applicant, Previous application ID, Applied on, Email verified, Background, Goals, Preferences, Mentor name, Mentor email, Matched on, Match status, Progress entries, Messages sent by mentee, Anonymised on`

- **UTF-8 with BOM** so Excel shows names with accents correctly. Comma separated,
  RFC 4180 quoting.
- **Formula-injection guard:** a cell starting with `= + - @` (or tab/CR) is
  prefixed with `'`.
- Exporting an ended cohort works. Personal columns are blank, but counts and
  match data remain.
- Generated in memory. At about 80 rows per cohort that's trivial; no streaming needed.

### End cohort (guided, for a `running` cohort)

A three-step dialog.

1. **Download the backup.** Shows the counts ("78 mentees, 74 matches, 412
   progress entries will be kept") and a **Download export** button. Step 2 stays
   locked until the download request completes and the admin ticks "I have saved
   this file somewhere safe".
2. **Confirm.** The admin types the cohort number. Warning text: this blocks
   logins and permanently erases names, emails, phone numbers and application
   answers; it cannot be undone.
3. **Run.** `POST /api/cohorts/:id/end` (admin only), body `{ confirm_number }`.
   The server checks that `confirm_number` equals the cohort number and that the
   cohort is `running`. Then, in **one transaction**, for each mentee in the
   cohort that isn't anonymised yet:
   - `first_name` = `Former`, `last_name` = `mentee`
   - `email` = `former-mentee-<id>@anonymised.invalid` (keeps the unique index)
   - `phone`, `background`, `goals`, `preferences`, `password_hash`,
     `verification_token`, `verification_token_expires` = null
   - `email_verified` = false, `anonymised_at` = now
   - `email_hash`, `priority` and `previous_application_id` are **kept**
     (re-applicant recognition; no readable personal data)
   - The cohort gets `ended_at` = now and `ended_by` = the admin.
   - **Untouched:** matches, messages (content included, as the user asked),
     progress entries, mentors.

   The response returns the counts, and the dialog shows "Cohort 6 ended. 78
   mentees anonymised."

### Blocking existing logins

- `menteAuth` (mentee portal) and `authMiddleware`, when `role === 'mentee'`, look
  up the mentee by id. If it is missing or `anonymised_at` is set, they respond
  **401** "This account has been closed". Login (`menteeAuth.js`) also rejects
  anonymised mentees, with the same message.
- Cost: one indexed primary-key query per mentee request, which is negligible at this scale.

### Messages and progress after anonymisation

- Mentors see the mentee as **"Former mentee (Cohort 6)"** wherever the mentee's
  name appeared: conversations list, message thread, dashboard. Everything keeps
  working; there are no null-name errors.
- Mentors can still read the history. Sending a message to an anonymised mentee
  is refused (400 "This mentee's account has been closed") and the input box is hidden.

## Testing

- **Backend (node:test):**
  - cohort status derivation
  - opening rules: number must be higher, only one open or scheduled
  - intake endpoint states
  - signup tagging and rejection when closed
  - CSV builder: BOM, quoting, injection guard, one row per mentee, latest match
  - end-cohort: wrong confirm number rejected, non-running rejected, fields
    erased, matches/messages/progress kept, idempotent on a re-run
  - auth middleware rejecting anonymised mentees
  - re-applicants: all four cases above, including recognition by `email_hash`
    after anonymisation, email case and whitespace normalisation, and the
    transaction leaving no half-done state
  - DB-touching tests run against a throwaway MySQL database or the in-memory
    SQLite dialect (*builder's call*)
- **Frontend (vitest):** status labels, CSV filename helper, End-cohort step gating logic.
- **Manual:**
  - open Cohort 7, apply, see the tag, close, export and open the file in Excel
  - end a test cohort on a copy of the data: the mentee is logged out on the next
    request, and the mentor still sees the messages

## Left to the builder

- File and component names; whether the End-cohort dialog lives in a new component file.
- SQLite vs a test MySQL database for backend tests.
- The exact empty-state copy, matched to the admin UI's existing tone.
- Whether the "Not assigned" filter is a query parameter or local state.
