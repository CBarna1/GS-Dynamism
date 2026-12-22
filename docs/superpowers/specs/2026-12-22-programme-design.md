# The programme after acceptance: mentee types, challenges, supervisors, graduation, portal

Date: 2026-12-22. The user asked for all three later projects to be built one after the other, merged and deployed without stopping for questions, so the calls marked **(call)** below are Claude's and should be checked.

## How Guiding Stars runs (from the user)

- 12 weeks. Weeks 1–7 guest speaker presentations, week 8 group presentations, weeks 9–12 focused learning (break-away sessions).
- Weeks 5–12: one-on-one mentorship, only for emerging professionals and graduands. Students have the break-away sessions, no mentor.
- One mentor can have many mentees; a mentee has one mentor.
- Before pairing, mentees get programme challenges, graded against each challenge's criteria. After pairing, mentors also set challenges. Mentees who submit and meet the criteria graduate.
- Supervisors help mentees with challenges: each looks after 2 to 4 mentees, checks that they really did the challenges, and reports to management.
- Mentors and mentees should be able to upload documents in the portal.

## Part A: mentee types and one mentor to many mentees

- A mentee's type is the applicant type from the form (`applicant_status`): student, graduand or emerging professional. Admins can change it on the Mentees page, needed for "Other" applicants. **(call)**
- Only graduands and emerging professionals can be paired. Students, "Other" and untyped mentees are refused with a message saying why. **(call)**
- A mentor can have any number of active pairings (no cap). A mentee still has at most one active pairing.
- Cohorts get a programme start date, set on the Cohorts page. The mentee dashboard shows the current week and the 12-week schedule for that mentee's type. **(call)**

## Part B: challenges, supervisors, graduation

- **Challenges.** Title, description, a list of criteria, an optional due date.
  - Programme challenges are set by admins for a cohort and apply to all its accepted mentees.
  - Mentor challenges are set by a mentor and apply to the mentees they are paired with (worked out at view time, so a mentee paired later still gets them). **(call)**
- **Submissions.** One per mentee per challenge: text plus an optional file (PDF, Word, PowerPoint, Excel, PNG or JPG, at most 10 MB).
  - A mentee can resubmit until the submission passes. Resubmitting clears the grade.
- **Grading.** The grader ticks each criterion met and can leave feedback. A submission passes when every criterion is met.
  - Admins grade programme challenges; the challenge's mentor grades theirs. Admins can grade any challenge. **(call)**
- **Supervisors.** A new account type, with its own login on learn.
  - An admin creates a supervisor account (name, email). The supervisor gets an email with a link to set their password; the link lasts 7 days.
  - Admins assign mentees to supervisors. Assigning a fifth mentee is refused; a supervisor with fewer than 2 mentees is flagged.
  - The supervisor portal lists their mentees and each mentee's challenges and submissions. The supervisor can mark a submission "checked" with a note, and can write reports to management, which admins read on the Supervisors page. **(call)**
- **Graduation.** A mentee is ready to graduate when they have at least one challenge and have passed every challenge that applies to them. An admin then marks them graduated (`graduated_at`). Admins cannot mark a mentee who is not ready. **(call)**
- **End of cohort.** Anonymising deletes submission text and files and supervisor notes. Grades, pass/fail results and `graduated_at` stay for reports.

## Part C: portal restyle and documents

- **Documents.**
  - Mentees upload documents. These are visible to the mentee, their mentor, their supervisor and admins.
  - Mentors upload documents for one mentee or for all their mentees.
  - Admins upload resources for a cohort, visible to everyone in it (its mentees, their mentors and supervisors).
  - The file rules are the same as for submissions. Uploaders can delete their own documents.
- **Restyle.**
  - One portal layout for mentees, mentors and supervisors: a top bar with the logo, page tabs (Dashboard, Challenges, Documents, Messages) and sign-out.
  - Emoji icons are replaced with line icons (lucide-react).
  - Pages use the site's orange accent, clear headings and cards. **(call)**

## Not doing

- Session scheduling or attendance (the schedule is shown, not booked).
- Numeric scores (pass is all criteria met).
- Messaging between supervisors and mentees.

## Release

Three branches and PRs, merged in order (A, B, C), then one deploy. Every new column and table is created by the startup migration (`migrateRound2`), so the deploy needs no manual step.
