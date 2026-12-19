# Round 2 and interviews — design

Date: 2026-12-19 · Status: draft for approval (builder check done)

## Intent

Guiding Stars selects mentees in stages. Today, Round 1 (expression of interest) is the website's application form, and everything after it (CV and personal statement collection, interview scheduling, decisions) runs on Google Forms, Drive and Calendar. The team wants **everything in one place**: each applicant's record on the website shows their documents, interview and decision, and the website does the emailing.

Cohort 7 needs this: Round 1 opens 4 January 2027, so Round 2 follows soon after.

## The process this supports

1. **Applied:** the applicant submits the Round 1 form (exists today).
2. **Shortlisted:** the team shortlists from Round 1. Each shortlisted applicant gets an email with a **private upload link**.
3. **Documents submitted:** the applicant uploads a **CV** and a **personal statement (PS)** through the link before the cohort's **Round 2 deadline**. No account or password.
4. **Interview scheduled:** an admin assigns a date, time and meeting link (Meet or Zoom) and picks panelists. The applicant and the panelists get an invitation, then reminders 24 hours and 1 hour before.
5. **Decision:** after the interview, **Accepted** or **Not accepted**. Decisions are recorded quietly.
6. **Outcome emails, once the cohort's application process is done:** an admin clicks **Send outcome emails**. Accepted people get today's set-password email (so their portal account); everyone not accepted (at any stage) gets the rejection email and is a priority if they apply again. *(User's decision.)*

Only accepted applicants get accounts (existing rule).

## Goals

- An **Applications** page in the admin, per cohort, organised by stage, with bulk actions for each stage.
- Private upload links for Round 2, one per shortlisted applicant, closing at the cohort's Round 2 deadline.
- CV and PS stored on the server, privately (admins only), and deleted when the cohort ends.
- Interview scheduling with automatic emails to the applicant and selected panelists: invitation, time-change notice, reminders at 24h and 1h.
- A reusable **Panelists** list (name, email).
- Decisions wired into the existing account and re-applicant logic, with outcome emails held until an admin sends them for the whole cohort.
- Interview emails carry a calendar invite (.ics) so interviews land in applicant and panelist calendars and follow changes. *(User's decision.)*

## Non-goals (this project)

- Panelists seeing CVs or PS, in any form. They receive only the interview details and the meeting link (user's decision).
- Applicants booking their own interview slots (admin assigns; self-booking may come later).
- Mentee types (student / emerging professional / graduand), one mentor to many mentees, challenges, supervisors, portal restyling. Separate projects, in that later order.
- Google Drive storage (user chose the server).

## Anti-goals

- **No CV or PS ever reachable by a public URL.** `backend/public/uploads` is served statically to anyone, so Round 2 files must never go there.
- No emails with attachments containing applicant documents. (The .ics calendar invite holds only title, time, meeting link and attendees.)
- No duplicate or skipped reminders after a server restart or deploy.
- The Mentees page must not get more crowded: it is for official mentees.

## Constraints

- Express 5 / Sequelize 6 / MySQL (SQLite in tests), React 19 + Vite. One small server (1 CPU, ~1 GB RAM, 8.9 GB free disk) running one PM2 process.
- Email goes through Zoho SMTP (`emailService`). Email functions return `{success:false}` instead of throwing, so callers must check the result.
- Time zone: Zambia, UTC+2, no daylight saving. All times shown to people are Zambia time; stored as UTC.
- Schema changes must ship through the idempotent startup migration (`lib/prepareDatabase.js` runs migrations before `sync()`), never by `sync()` alone. That ordering broke one deploy.
- Files: PDF or Word (.pdf, .doc, .docx) only, 5 MB each maximum, checked by content type and extension. Typical cohort ~200 MB; worst case ~3 GB.

## Approaches considered

- **A. A new Applications page (chosen by the user).** One page per cohort with stage tabs and per-stage actions; the Mentees page stays for official mentees. Keeps each screen to one job, and shows counts per stage for board reporting.
- **B. Extend the Mentees page.** Same features as more statuses, filters and buttons on the existing list. One fewer page, but that page already mixes applicants and mentees and was found confusing when assigning cohorts.
- Not pursued: keeping Google Forms and only importing links (fails "one place"); storing files in Google Drive (user chose the server; Drive needs a Workspace shared drive or one person's token).

## Design

### Stages

New `stage` on each mentee (application) record:
`applied → shortlisted → documents_submitted → interview_scheduled → accepted | not_accepted`.

- `application_status` remains the decision field the rest of the system already uses. A decision sets the stage (`accepted` / `not_accepted`) and records `outcome_notified_at = null`; `application_status` stays `pending` until the outcome is sent.
- **Send outcome emails** (Decided tab, per cohort): for each decided, not-yet-notified applicant, Accepted → `application_status='approved'` and today's approval path (token + set-password email); Not accepted → `application_status='rejected'` (existing re-applicant priority rule keeps working) + rejection email. `outcome_notified_at` is set only when that person's email succeeded; failures are listed to the admin and can be retried by clicking again. The button shows how many are still undecided and asks for confirmation if any are.
- The set-password link in the acceptance email lasts **7 days** (today: 24 hours).
- On first startup, pending applicants (`application_status='pending'`, not anonymised) in any cohort that has not ended get `stage='applied'`, so Cohort 7 applicants who apply before this ships still enter Round 2. Other existing records have no stage and are shown on the Mentees page only, as today. *(Builder-check call.)*
- **Applicants with a stage are managed only on the Applications page.** The Mentees page lists records without a stage, plus accepted ones; its status control and `PUT /api/mentees/:id` refuse status changes for records with an undecided stage (409, "Use the Applications page"). One path for decisions. *(Builder-check call.)*
- An admin can move someone back one stage (e.g. un-shortlist by mistake) while no decision has been made.

### Applications page (admin)

`/applications`, sidebar item under Cohorts. Cohort picker (defaults to the cohort currently taking applications or the newest running one). Shows the cohort's **Round 2 deadline** with Edit.

Tabs with counts: **Applied · Shortlisted · Documents in · Interview · Decided**. Each row: name, email, priority badge, documents (CV ✓ / PS ✓ with download links for admins), interview time and panelist count, stage. Row detail shows the Round 1 answers.

Per-tab actions on ticked rows:
- Applied: **Shortlist** (sends upload-link email), **Not accepted** (recorded; no email until outcomes are sent).
- Shortlisted: **Resend link**, **Not accepted**. Shows who has uploaded what.
- Documents in: **Schedule interview** (date, time, meeting link, panelists), **Not accepted**.
- Interview: **Edit interview**, **Accept**, **Not accepted**.
- Decided: outcome and whether it has been sent; **Send outcome emails**; a decision can be changed until its email has been sent.

When an action's email fails, the admin sees a warning naming who did not get it (no silent "success").

### Round 2 upload link (public)

- Shortlisting generates a random, unguessable token per applicant (stored hashed). Email contains `https://www.guidingstarszm.com/round-2/<token>`.
- The page shows the applicant's first name, cohort, deadline, and two upload boxes (CV, PS) with current status. Re-uploading replaces the file until the deadline.
- After the deadline, or once the applicant has a decision, the page shows "Round 2 is closed" and accepts nothing.
- Uploads are stored under a private directory outside `public/` (e.g. `backend/private/round2/<cohort>/<random name>`), with the original filename kept only in the database. Admin downloads go through an admin-only route that streams the file with `Content-Disposition: attachment`.
- Upload size and type are enforced by multer before anything is written.

### Interviews and panelists

- **Panelists** list (name, email), managed on the Applications page (simple add/edit/remove). Removing a panelist does not change past interviews' history.
- Scheduling: date + time (Zambia), meeting link (must be `https://`), one or more panelists. Bulk scheduling sets the same link and panelists, each applicant with their own time.
- Emails, to the applicant and each selected panelist:
  - **Invitation** at scheduling.
  - **Updated** when time, link or panel changes (removed panelists get a cancellation).
  - **Reminders** 24h and 1h before.
  - **Cancelled** to panelists (not the applicant, whose outcome is held) if the applicant is marked Not accepted before the interview.
- Panelist emails contain applicant's name, time, link. Nothing else.
- Every interview email carries an iCalendar invite (`text/calendar`, METHOD:REQUEST, or CANCEL for cancellations) with a stable UID per interview and an increasing SEQUENCE on each change, so calendars update in place. Times in UTC; title "Guiding Stars interview — <first name>"; location = meeting link; 45 minutes unless the admin sets a length.

### Reminder sender

An in-process job in the backend checks every 5 minutes for interviews with a reminder due and not yet sent, sends it, and records the send (per interview, per recipient, per reminder type). Recording happens only after a successful send; failures are retried on the next run and logged. A reminder whose time has passed by more than its window (e.g. server down) is skipped rather than sent late. Restart-safe because state is in the database.

### End of cohort

Ending a cohort (existing feature) also deletes every Round 2 file for that cohort from disk, and clears interview meeting links and upload tokens. Interview dates and outcomes stay (no personal data). The board CSV gains columns: Stage, Documents submitted (Yes/No), Interview date, Outcome.

### Board export

Adds the columns above to the existing CSV.

## Release order *(builder-check call)*

1. Stages, Applications page (Applied / Shortlisted / Documents in tabs), Round 2 deadline, shortlisting, upload links, private storage, admin downloads, decisions, email-failure warnings, end-of-cohort file deletion.
2. Panelists, interview scheduling, invitation/update/cancellation emails with calendar invites, reminder sender, Interview tab, CSV columns.

Each ships on its own; part 1 is needed first for Cohort 7.

## Left to the builder

Table and column names; exact email wording (friendly, short, Guiding Stars branding as in existing emails); page layout details within the sketch; the private directory's exact path; how bulk scheduling chooses times (one by one in a dialog is fine).

## Testing

Backend tests (SQLite) for: stage transitions and refusals, token links (valid, wrong, expired after deadline, closed after decision), upload type and size limits, files never reachable through `/uploads`, admin-only download, reminder sender (due, not due, already sent, failed send retried, restart), end-cohort file deletion, CSV columns. Frontend unit tests for date handling and stage filtering. Manual: a full run-through on the live site with a test cohort and real emails before Cohort 7.
