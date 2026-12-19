# Cohorts: admin guide

Everything happens on **Admin → Cohorts**. Mentees are grouped by cohort number (Cohort 6, Cohort 7, …). There are about two cohorts a year.

## Opening applications

1. Click **Open applications for Cohort N**. The number is always the next one: you can't open applications for a past cohort.
2. Choose when applications open and close (your local time).
3. Until the open date, the Apply page shows a countdown with "Cohort N". Between the two dates it shows the form ("Applying for Cohort N"). After the close date it shows the closed message, which you can edit under **Content → Apply → Applications Closed Message**.

Everyone who applies in that window joins that cohort automatically. Only one cohort can be open or scheduled at a time. While it's open you can **Edit dates** or **Close now**.

## Round 2: CVs, personal statements and decisions

Everything happens on **Admin → Applications**. Pick the cohort at the top.

1. **Set the Round 2 deadline** (your local time) and click **Save**. Shortlisting isn't possible until it's set. Uploads close exactly at that time.
2. **Applied** tab: tick the people you want and click **Shortlist & send upload links**. Each gets an email with a private link (no account needed) to upload a **CV** and a **personal statement**: PDF or Word, up to 5 MB each.
3. **Shortlisted** tab: who has uploaded what. If someone lost their email, **Resend link** sends a new one (the old link stops working).
4. When both documents are in, the person moves to **Documents in**. Click **CV ✓** or **PS ✓** to download them. Click a row to see their Round 1 answers.
5. **Schedule interviews** (Documents in tab): tick people and click **Schedule interview**.
   - Give each person a date and time in **Zambia time**, whatever your computer's clock says.
   - Add one meeting link (Google Meet or Zoom, starting with https://), a length (45 minutes unless you change it) and the panelists.
   - The first time, click **Manage panelists** to add the panel's names and emails. The list is kept for next time. Removing someone keeps their name on past interviews.
   - The applicant and each panelist get an invitation with a **calendar invite**, then reminders **24 hours** and **1 hour** before.
   - Panelists see only the applicant's name, the time and the link, **never the CV or statement**.
   - People booked less than 24 hours ahead get only the 1-hour reminder.
6. To change an interview, go to the **Interview** tab, select one person and click **Edit interview**. Everyone gets an update, and their calendars change in place. A panelist you take off gets a cancellation.
7. Decide: **Accept** (Interview tab, after the interview) or **Not accepted** (from any tab). **Applicants are not emailed yet.**
   - Marking someone Not accepted before their interview cancels it for the panelists only.
   - **Move back** from the Interview tab cancels the interview and tells everyone, including the applicant.
   - You can change a decision until the outcome is sent.
8. When the cohort's application process is done, go to **Decided** and click **Send outcome emails**:
   - Accepted people get the "set your password" email (link valid for 7 days) and become mentees with portal accounts. They then appear on the Mentees page.
   - Everyone not accepted gets the rejection email, and is a priority if they apply to a later cohort.
   - If an email fails, you'll see who it was. Click the button again to retry only those people.

Emails go out 10 at a time, so a big batch takes a minute or two. Keep the page open until the blue "Sending…" box goes away. A yellow box means some emails failed: it names who.

People with Round 2 documents can't be moved to another cohort. Deleting a mentee deletes their documents too. Open CVs only in Word or a PDF reader.

Applicants going through Round 2 can't be approved or rejected on the Mentees page; that page is for official mentees and older records.

Only admins can open the CVs and statements. They are deleted when the cohort is ended.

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
- Their names, emails, phone numbers, passwords and application answers are **erased permanently**. Their Round 2 CVs and personal statements are deleted from the server. Interview meeting links are cleared (interview dates are kept for reports). They appear as "Former mentee #id".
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
