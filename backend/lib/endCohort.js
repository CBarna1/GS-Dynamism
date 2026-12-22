/**
 * End of cohort: block and anonymise every mentee in it, keeping matches,
 * messages and progress entries. Permanent; the admin's CSV export is the backup.
 */
const { Op } = require('sequelize');
const { cohortStatus } = require('./cohortStatus');
const fs = require('fs');
const { CohortError, findCohort } = require('./cohortService');
const path = require('path');
const { documentPath, round2Dir } = require('./round2');
const { portalFilesDir, folderFor } = require('./portalFiles');

async function cohortSummary(models, cohortId, now = new Date()) {
  const { Mentee, Match, ProgressEntry, Message } = models;
  const cohort = await findCohort(models, cohortId);
  const ids = (await Mentee.findAll({ where: { cohort_id: cohort.id }, attributes: ['id'], raw: true })).map((r) => r.id);
  const matchIds = (await Match.findAll({ where: { mentee_id: { [Op.in]: ids } }, attributes: ['id'], raw: true })).map((r) => r.id);
  return {
    number: cohort.number,
    status: cohortStatus(cohort, now),
    mentees: ids.length,
    matches: matchIds.length,
    progress_entries: await ProgressEntry.count({ where: { mentee_id: { [Op.in]: ids } } }),
    messages: await Message.count({ where: { match_id: { [Op.in]: matchIds } } }),
  };
}

async function endCohort(models, { cohortId, confirmNumber, adminId }, now = new Date()) {
  const { Cohort, Mentee, Match, sequelize } = models;
  const cohort = await findCohort(models, cohortId);
  if (String(confirmNumber ?? '').trim() !== String(cohort.number)) {
    throw new CohortError(400, 'Type the cohort number to confirm');
  }
  if (cohortStatus(cohort, now) !== 'running') {
    throw new CohortError(409, 'Only a running cohort can be ended');
  }
  if ((await Mentee.count({ where: { cohort_id: cohort.id } })) === 0) {
    throw new CohortError(409, `Cohort ${cohort.number} has no mentees. Assign mentees before ending it.`);
  }

  const filesToDelete = [];
  const result = await sequelize.transaction(async (transaction) => {
    // Claim the cohort atomically: of two simultaneous requests only one updates the row
    const [claimed] = await Cohort.update(
      { ended_at: now, ended_by: adminId },
      { where: { id: cohort.id, ended_at: null }, transaction },
    );
    if (claimed !== 1) throw new CohortError(409, 'Only a running cohort can be ended');

    const mentees = await Mentee.findAll({ where: { cohort_id: cohort.id, anonymised_at: null }, transaction });
    for (const mentee of mentees) {
      await mentee.update({
        first_name: 'Former',
        last_name: `mentee (Cohort ${cohort.number})`,
        email: `former-mentee-${mentee.id}@anonymised.invalid`,
        phone: null,
        background: null,
        goals: null,
        preferences: null,
        // Application answers go too; the applicant type (student, graduand, ...) stays for reports
        middle_name: null,
        gender: null,
        applicant_status_other: null,
        year_of_study: null,
        field_of_study: null,
        institution: null,
        location: null,
        guidance_areas: null,
        weekly_time: null,
        has_internet: null,
        heard_about: null,
        password_hash: null,
        verification_token: null,
        verification_token_expires: null,
        email_verified: false,
        anonymised_at: now,
      }, { transaction });
    }
    // Finish the cohort's pairings so its mentors can be matched with the next cohort (records kept)
    if (mentees.length) {
      await Match.update(
        { status: 'completed' },
        { where: { mentee_id: { [Op.in]: mentees.map((x) => x.id) }, status: 'active' }, transaction },
      );
    }
    // Round 2: documents (CVs, statements) go with the personal data; stages stay for reports
    const ids = (await Mentee.findAll({ where: { cohort_id: cohort.id }, attributes: ['id'], raw: true, transaction })).map((x) => x.id);
    if (ids.length) {
      const docs = await models.Round2Document.findAll({ where: { mentee_id: { [Op.in]: ids } }, transaction });
      docs.forEach((doc) => filesToDelete.push(documentPath(doc, cohort.number)));
      await models.Round2Document.destroy({ where: { mentee_id: { [Op.in]: ids } }, transaction });
      await Mentee.update({ round2_token_hash: null }, { where: { id: { [Op.in]: ids } }, transaction });
      // Interviews: dates stay for reports; meeting links and the reminder log go
      const interviewIds = (await models.Interview.findAll({ where: { mentee_id: { [Op.in]: ids } }, attributes: ['id'], raw: true, transaction })).map((i) => i.id);
      if (interviewIds.length) {
        await models.Interview.update({ meeting_link: null }, { where: { id: { [Op.in]: interviewIds } }, transaction });
        await models.InterviewReminder.destroy({ where: { interview_id: { [Op.in]: interviewIds } }, transaction });
      }
      // Challenges: the work, its files and notes go; pass/fail and grading dates stay for reports
      await models.ChallengeSubmission.update(
        { body: null, stored_name: null, original_name: null, mime: null, size: null, feedback: null, supervisor_note: null },
        { where: { mentee_id: { [Op.in]: ids } }, transaction },
      );
    }
    // Portal documents stored with this cohort (its resources, mentees' uploads, mentors' files for them)
    await models.PortalDocument.destroy({ where: { file_folder: String(cohort.number) }, transaction });
    return { anonymised: mentees.length };
  });

  // Files after commit: a file left behind is logged, never undoes the anonymisation
  for (const file of filesToDelete) {
    await fs.promises.rm(file, { force: true }).catch((err) => console.error('Could not delete Round 2 file:', err.message));
  }
  // ...and the cohort's whole folder, so no file survives without a database row pointing at it
  const cohortDir = path.join(round2Dir(), String((await findCohort(models, cohortId)).number));
  await fs.promises.rm(cohortDir, { recursive: true, force: true }).catch((err) => console.error('Could not delete Round 2 folder:', err.message));
  // ...and the cohort's portal files (challenge submissions)
  const portalDir = path.join(portalFilesDir(), folderFor((await findCohort(models, cohortId)).number));
  await fs.promises.rm(portalDir, { recursive: true, force: true }).catch((err) => console.error('Could not delete portal folder:', err.message));
  return result;
}

/** Undo an end that changed nobody: allowed only while the cohort has no mentees at all. */
async function reopenCohort(models, cohortId) {
  const cohort = await findCohort(models, cohortId);
  const hasMentees = (await models.Mentee.count({ where: { cohort_id: cohort.id } })) > 0;
  if (!cohort.ended_at || hasMentees) {
    throw new CohortError(409, 'Only an ended cohort with no mentees can be reopened');
  }
  await cohort.update({ ended_at: null, ended_by: null });
  return { reopened: true };
}

module.exports = { endCohort, cohortSummary, reopenCohort };
