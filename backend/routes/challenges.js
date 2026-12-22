/**
 * Challenges. Admins set programme challenges for a cohort and grade them; mentors set
 * and grade their own; mentees submit; supervisors check their mentees' work.
 */
const express = require('express');
const models = require('../models');
const { authMiddleware, requireRole } = require('../middleware/auth');
const { CohortError, findCohort } = require('../lib/cohortService');
const ch = require('../lib/challenges');
const { sendStoredFile } = require('../lib/portalFiles');
const { handle, singleUpload, uploadedFile } = require('../lib/routeHelpers');

const router = express.Router();
router.use(authMiddleware);
const admin = requireRole('admin');

async function mentorProfile(req) {
  const mentor = await models.Mentor.findOne({ where: { user_id: req.user.id } });
  if (!mentor) throw new CohortError(403, 'Mentor profile not found');
  return mentor;
}

/** The challenge, if this admin or mentor may change it and see its submissions. */
async function ownedChallenge(req) {
  const challenge = await models.Challenge.findByPk(req.params.id);
  if (!challenge) throw new CohortError(404, 'Challenge not found');
  if (req.user.role === 'admin') return challenge;
  if (req.user.role === 'mentor' && challenge.mentor_id != null && challenge.mentor_id === (await mentorProfile(req)).id) return challenge;
  throw new CohortError(403, 'This is not your challenge');
}

const currentMentee = async (req) => {
  const mentee = await models.Mentee.findByPk(req.user.id);
  if (!mentee) throw new CohortError(404, 'Mentee not found');
  return mentee;
};

// ---- Admin ----
router.get('/cohort/:cohortId', admin, handle(async (req) => {
  const cohort = await findCohort(models, req.params.cohortId);
  const challenges = await models.Challenge.findAll({ where: { cohort_id: cohort.id, mentor_id: null }, order: [['created_at', 'ASC'], ['id', 'ASC']] });
  const boards = [];
  for (const c of challenges) boards.push(await ch.challengeBoard(models, c));
  return boards;
}));

router.get('/graduation/:cohortId', admin, handle(async (req) => {
  const cohort = await findCohort(models, req.params.cohortId);
  const mentees = await models.Mentee.findAll({
    where: { cohort_id: cohort.id, anonymised_at: null, application_status: ['approved', 'active'] },
    order: [['first_name', 'ASC']],
  });
  const rows = [];
  for (const m of mentees) {
    rows.push({ id: m.id, name: `${m.first_name} ${m.last_name}`, applicant_status: m.applicant_status, graduated_at: m.graduated_at, ...(await ch.challengeProgress(models, m)) });
  }
  return rows;
}));

router.post('/graduate/:menteeId', admin, handle(async (req) => {
  const mentee = await ch.graduateMentee(models, req.params.menteeId);
  return { id: mentee.id, graduated_at: mentee.graduated_at };
}));

// ---- Mentor ----
router.get('/mentor', requireRole('mentor'), handle(async (req) => {
  const mentor = await mentorProfile(req);
  const challenges = await models.Challenge.findAll({ where: { mentor_id: mentor.id }, order: [['created_at', 'ASC'], ['id', 'ASC']] });
  const boards = [];
  for (const c of challenges) boards.push(await ch.challengeBoard(models, c));
  return boards;
}));

// ---- Mentee ----
router.get('/mine', requireRole('mentee'), handle(async (req) => {
  const mentee = await currentMentee(req);
  return {
    challenges: await ch.challengesWithSubmissions(models, mentee),
    progress: await ch.challengeProgress(models, mentee),
    graduated_at: mentee.graduated_at,
  };
}));

router.post('/:id/submit', requireRole('mentee'), singleUpload, handle(async (req) => {
  const mentee = await currentMentee(req);
  const s = await ch.submitWork(models, { mentee, challengeId: req.params.id, body: req.body?.body, file: uploadedFile(req) });
  return ch.submissionView(s);
}));

// ---- Grading and checking ----
router.put('/submissions/:id/grade', requireRole('admin', 'mentor'), handle(async (req) => {
  const mentorId = req.user.role === 'mentor' ? (await mentorProfile(req)).id : null;
  const s = await ch.gradeSubmission(models, { user: req.user, mentorId, submissionId: req.params.id, criteriaMet: req.body?.criteria_met, feedback: req.body?.feedback });
  return ch.submissionView(s);
}));

router.put('/submissions/:id/check', requireRole('supervisor'), handle(async (req) => {
  const s = await ch.checkSubmission(models, { supervisorId: req.user.id, submissionId: req.params.id, note: req.body?.note });
  return ch.submissionView(s);
}));

/** The submitted file: for admins, the challenge's mentor, the mentee and their supervisor. */
router.get('/submissions/:id/file', handle(async (req, res) => {
  const s = await models.ChallengeSubmission.findByPk(req.params.id);
  const notFound = new CohortError(404, 'File not found');
  if (!s || !s.stored_name) throw notFound;
  const mentee = await models.Mentee.findByPk(s.mentee_id);
  const challenge = await models.Challenge.findByPk(s.challenge_id);
  if (!mentee || !challenge) throw notFound;
  const { role, id } = req.user;
  let allowed = role === 'admin'
    || (role === 'mentee' && mentee.id === id)
    || (role === 'supervisor' && mentee.supervisor_id === id);
  if (!allowed && role === 'mentor' && challenge.mentor_id != null) {
    const mentor = await models.Mentor.findOne({ where: { user_id: id } });
    allowed = Boolean(mentor && mentor.id === challenge.mentor_id);
  }
  if (!allowed) throw notFound;
  return sendStoredFile(res, { storedName: s.stored_name, cohortNumber: await ch.cohortNumberFor(models, mentee), originalName: s.original_name, mime: s.mime });
}));

// ---- Setting challenges (admins: programme; mentors: their own) ----
router.post('/', requireRole('admin', 'mentor'), handle(async (req) => {
  const fields = ch.cleanChallenge(req.body);
  if (req.user.role === 'admin') {
    const cohort = await findCohort(models, req.body?.cohort_id);
    if (cohort.ended_at) throw new CohortError(409, `Cohort ${cohort.number} has ended`);
    return ch.challengeView(await models.Challenge.create({ ...fields, cohort_id: cohort.id, mentor_id: null, created_by: req.user.id }));
  }
  const mentor = await mentorProfile(req);
  return ch.challengeView(await models.Challenge.create({ ...fields, cohort_id: null, mentor_id: mentor.id, created_by: req.user.id }));
}, 201));

router.get('/:id/board', requireRole('admin', 'mentor'), handle(async (req) => ch.challengeBoard(models, await ownedChallenge(req))));

router.put('/:id', requireRole('admin', 'mentor'), handle(async (req) => {
  const challenge = await ownedChallenge(req);
  const fields = ch.cleanChallenge(req.body);
  const graded = await models.ChallengeSubmission.count({ where: { challenge_id: challenge.id, graded_at: { [require('sequelize').Op.ne]: null } } });
  if (graded && fields.criteria.length !== challenge.criteria.length) {
    throw new CohortError(409, 'Some work is already graded, so the number of criteria cannot change');
  }
  await challenge.update(fields);
  return ch.challengeView(challenge);
}));

router.delete('/:id', requireRole('admin', 'mentor'), handle(async (req) => {
  await ch.deleteChallenge(models, await ownedChallenge(req));
  return { deleted: true };
}));

module.exports = router;
