# Cohorts: admin guide

Everything happens on **Admin → Cohorts**. Mentees are grouped by cohort number (Cohort 6, Cohort 7, …). There are about two cohorts a year.

## Opening applications

1. Click **Open applications for Cohort N**. The number is always the next one: you can't open applications for a past cohort.
2. Choose when applications open and close (your local time).
3. Until the open date, the Apply page shows a countdown with "Cohort N". Between the two dates it shows the form ("Applying for Cohort N"). After the close date it shows the closed message, which you can edit under **Content → Apply → Applications Closed Message**.

Everyone who applies in that window joins that cohort automatically. Only one cohort can be open or scheduled at a time. While it's open you can **Edit dates** or **Close now**.

## Re-applicants (priority)

If someone whose earlier application was **not accepted** (rejected) applies again with the same email, they're marked **Priority · re-applicant**. Someone whose earlier application is still pending, or who is already in the programme, is told they've already applied. Pending priority applicants are listed first on the Mentees page, and hovering the badge shows which cohort they applied to before. Use **Priority re-applicants only** to filter for them.

## Assigning existing mentees (one-off)

Mentees who applied before cohorts existed have no cohort. On the Cohorts page, click **Assign ▸** in the "Not assigned to a cohort" row, tick the mentees, choose **Assign to cohort ▾** and click **Assign**. To tag people from an older intake, first use **Add a past cohort record** (for example 5).

## Board reports (CSV)

**Export** on a cohort row downloads one CSV for that cohort. **Export all cohorts** downloads everyone. Each file opens in Excel and has one row per mentee: their details, application answers, latest mentor match, number of progress entries and number of messages they sent.

## Ending a cohort

When a cohort has finished, click **End cohort**:

1. **Download the backup** and tick that you've saved it. This file is the only copy of the mentees' personal details afterwards.
2. **Type the cohort number** to confirm.
3. **End Cohort N.**

What happens:

- Mentees in that cohort are logged out and can't log in again.
- Their names, emails, phone numbers, passwords and application answers are **erased permanently**. They appear as "Former mentee #id".
- **Kept:** matches, messages, progress entries, their status and cohort, so mentors keep their read-only history and the cohort's numbers stay in reports.
- The cohort's active matches are marked **completed**, so its mentors are free to be matched with the next cohort.
- Closed accounts no longer appear on the Matches page.
- Mentors aren't affected.
- If an erased mentee applies again later with the same email, they can apply as a new applicant.

This cannot be undone. **End cohort** only appears once a cohort has mentees in it. If a cohort was ended while it had nobody in it, it shows **Reopen** so you can still assign mentees to it.

## One-time server step

Add a long random secret to `backend/.env` on the server **before the first deploy** and never change it afterwards (it's what recognises re-applicants after their email has been erased):

```
IDENTITY_HASH_SECRET=<output of: openssl rand -hex 32>
```

The deploy runs `node scripts/migrateCohorts.js`, which adds the new columns, creates Cohort 6 and the closed-message text. It's safe to run more than once.

**After deploying, applications are closed** until you open the next cohort on the Cohorts page (Cohort 6 is created without dates). If the site is taking applications on deploy day, open Cohort 7 straight away. The old "Applications Open Date" content field is no longer used and is hidden.

In Excel, phone numbers starting with `+` show a leading `'`. This keeps Excel from treating them as numbers or formulas.
