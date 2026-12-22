/**
 * One-off clean start before the first real cohort: removes every mentee and
 * everything that hangs off them, every cohort, mentee logins and the uploaded
 * Round 2 and portal files, challenges. Mentors and supervisors (with their logins,
 * applications and reports) go only when includeMentors is set. Admin accounts, panelists
 * and website content are never touched. Permanent.
 */
const fs = require('fs');
const path = require('path');
const { Op } = require('sequelize');
const { round2Dir } = require('./round2');
const { portalFilesDir } = require('./portalFiles');

async function countTestData(models) {
  const { Mentee, Match, Message, ProgressEntry, Round2Document, Interview, Cohort, User, Mentor, MentorApplication } = models;
  const mentors = await Mentor.findAll({ attributes: ['user_id'], raw: true });
  const mentorUsers = await User.findAll({
    where: { id: { [Op.in]: mentors.map((x) => x.user_id) } },
    attributes: ['first_name', 'last_name', 'email'],
    raw: true,
  });
  return {
    mentees: await Mentee.count(),
    menteeLogins: await User.count({ where: { role: 'mentee' } }),
    matches: await Match.count(),
    messages: await Message.count(),
    progressEntries: await ProgressEntry.count(),
    round2Documents: await Round2Document.count(),
    challenges: await models.Challenge.count(),
    challengeSubmissions: await models.ChallengeSubmission.count(),
    supervisors: await User.count({ where: { role: 'supervisor' } }),
    interviews: await Interview.count(),
    cohorts: await Cohort.count(),
    mentors: mentors.length,
    mentorApplications: await MentorApplication.count(),
    mentorNames: mentorUsers.map((u) => `${u.first_name} ${u.last_name} (${u.email})`),
    admins: await User.count({ where: { role: 'admin' } }),
  };
}

async function resetTestData(models, { includeMentors }) {
  const { sequelize } = models;
  await sequelize.transaction(async (transaction) => {
    const all = { where: {}, transaction };
    // Children before parents; plain DELETE so the transaction can roll back
    await models.PortalDocument.destroy(all);
    await models.ChallengeSubmission.destroy(all);
    await models.Challenge.destroy(all);
    await models.InterviewReminder.destroy(all);
    await models.InterviewPanelist.destroy(all);
    await models.Interview.destroy(all);
    await models.Round2Document.destroy(all);
    await models.Message.destroy(all);
    await models.ProgressEntry.destroy(all);
    await models.Match.destroy(all);
    await models.Mentee.destroy(all);
    await models.User.destroy({ where: { role: 'mentee' }, transaction });
    await models.Cohort.destroy(all);
    if (includeMentors) {
      await models.Mentor.destroy(all);
      await models.MentorApplication.destroy(all);
      await models.User.destroy({ where: { role: 'mentor' }, transaction });
      await models.SupervisorReport.destroy(all);
      await models.User.destroy({ where: { role: 'supervisor' }, transaction });
    }
  });

  // Only once the database change has committed: the files belong to deleted rows
  for (const dir of [round2Dir(), portalFilesDir()]) {
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir)) fs.rmSync(path.join(dir, entry), { recursive: true, force: true });
  }
}

module.exports = { countTestData, resetTestData };
