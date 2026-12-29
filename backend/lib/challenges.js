/**
 * Challenges, submissions, grading and graduation.
 *
 * Who a challenge applies to is worked out when asked, never stored:
 *  - a programme challenge (mentor_id null) applies to every accepted mentee of its cohort;
 *  - a mentor challenge applies to every mentee paired with that mentor (active or
 *    completed pairing), so a mentee paired later still gets it.
 * A submission passes when the grader ticks every criterion. A mentee is ready to
 * graduate once they have at least one challenge and have passed all of them.
 */
const { Op } = require('sequelize');
const { CohortError } = require('./cohortService');
const { storeFile, removeFile } = require('./portalFiles');
const { assertMenteeRoom } = require('./storage');

const ACCEPTED = ['approved', 'active'];
const PAIRING_STATUSES = ['active', 'completed'];
const MAX_TITLE = 200;
const MAX_TEXT = 10000;
const MAX_CRITERIA = 20;

const isAccepted = (mentee) => Boolean(mentee && !mentee.anonymised_at && ACCEPTED.includes(mentee.application_status));

/** Checks the editable fields of a challenge; returns them cleaned. */
function cleanChallenge(body) {
  const title = String(body?.title ?? '').trim();
  if (!title) throw new CohortError(400, 'Give the challenge a title');
  if (title.length > MAX_TITLE) throw new CohortError(400, 'The title is too long');
  const description = String(body?.description ?? '').trim();
  if (description.length > MAX_TEXT) throw new CohortError(400, 'The description is too long');
  const criteria = (Array.isArray(body?.criteria) ? body.criteria : [])
    .map((c) => String(c ?? '').trim()).filter(Boolean);
  if (!criteria.length) throw new CohortError(400, 'Add at least one criterion');
  if (criteria.length > MAX_CRITERIA) throw new CohortError(400, `Use at most ${MAX_CRITERIA} criteria`);
  if (criteria.some((c) => c.length > 500)) throw new CohortError(400, 'A criterion is too long');
  let dueAt = null;
  if (body?.due_at) {
    dueAt = new Date(body.due_at);
    if (Number.isNaN(dueAt.getTime())) throw new CohortError(400, 'Choose a valid due date');
  }
  return { title, description: description || null, criteria, due_at: dueAt };
}

/** The mentor profile ids a mentee is or was paired with. */
async function mentorIdsFor(models, menteeId) {
  const matches = await models.Match.findAll({
    where: { mentee_id: menteeId, status: { [Op.in]: PAIRING_STATUSES } },
    attributes: ['mentor_id'],
    raw: true,
  });
  return [...new Set(matches.map((m) => m.mentor_id))];
}

/** Every challenge that applies to this mentee, oldest first. */
async function challengesForMentee(models, mentee) {
  if (!isAccepted(mentee)) return [];
  const mentorIds = await mentorIdsFor(models, mentee.id);
  const or = [];
  if (mentee.cohort_id) or.push({ mentor_id: null, cohort_id: mentee.cohort_id });
  if (mentorIds.length) or.push({ mentor_id: { [Op.in]: mentorIds } });
  if (!or.length) return [];
  return models.Challenge.findAll({ where: { [Op.or]: or }, order: [['created_at', 'ASC'], ['id', 'ASC']] });
}

/** Every mentee a challenge applies to. */
async function menteesForChallenge(models, challenge) {
  const base = { anonymised_at: null, application_status: { [Op.in]: ACCEPTED } };
  if (challenge.mentor_id == null) {
    return models.Mentee.findAll({ where: { ...base, cohort_id: challenge.cohort_id }, order: [['first_name', 'ASC']] });
  }
  const matches = await models.Match.findAll({
    where: { mentor_id: challenge.mentor_id, status: { [Op.in]: PAIRING_STATUSES } },
    attributes: ['mentee_id'],
    raw: true,
  });
  const ids = [...new Set(matches.map((m) => m.mentee_id))];
  if (!ids.length) return [];
  return models.Mentee.findAll({ where: { ...base, id: { [Op.in]: ids } }, order: [['first_name', 'ASC']] });
}

async function appliesTo(models, challenge, mentee) {
  return (await challengesForMentee(models, mentee)).some((c) => c.id === challenge.id);
}

/** Passed and total challenges for one mentee; ready = can graduate. */
async function challengeProgress(models, mentee) {
  const challenges = await challengesForMentee(models, mentee);
  const passed = challenges.length
    ? await models.ChallengeSubmission.count({
      where: { mentee_id: mentee.id, passed: true, challenge_id: { [Op.in]: challenges.map((c) => c.id) } },
    })
    : 0;
  return { total: challenges.length, passed, ready: challenges.length > 0 && passed === challenges.length };
}

/** A submission's status: not_submitted, submitted (waiting for grading), needs_work or passed. */
function statusOf(sub) {
  if (!sub) return 'not_submitted';
  if (sub.passed === true) return 'passed';
  if (sub.passed === false) return 'needs_work';
  return 'submitted';
}

function countStatuses(statuses) {
  return {
    total: statuses.length,
    passed: statuses.filter((x) => x === 'passed').length,
    waiting: statuses.filter((x) => x === 'submitted').length,
    needs_work: statuses.filter((x) => x === 'needs_work').length,
    not_submitted: statuses.filter((x) => x === 'not_submitted').length,
  };
}

const PENDING_ORDER = { needs_work: 0, not_submitted: 1, submitted: 2 };

/**
 * For the mentee dashboard: counts by status, whether all are passed, and the
 * challenges still open (needs more work first, then not handed in, then waiting).
 */
async function challengeSummary(models, mentee) {
  const challenges = await challengesForMentee(models, mentee);
  const subs = challenges.length
    ? await models.ChallengeSubmission.findAll({ where: { mentee_id: mentee.id, challenge_id: { [Op.in]: challenges.map((c) => c.id) } } })
    : [];
  const rows = challenges.map((c) => ({ c, status: statusOf(subs.find((x) => x.challenge_id === c.id)) }));
  const counts = countStatuses(rows.map((r) => r.status));
  const pending = rows
    .filter((r) => r.status !== 'passed')
    .sort((a, b) => PENDING_ORDER[a.status] - PENDING_ORDER[b.status])
    .map(({ c, status }) => ({ id: c.id, title: c.title, due_at: c.due_at, status }));
  return { ...counts, ready: counts.total > 0 && counts.passed === counts.total, pending };
}

/**
 * For the mentor dashboard: work on this mentor's own challenges waiting for them to
 * grade, and the challenge counts by status for each of the given mentee ids.
 */
async function mentorChallengeOverview(models, mentor, menteeIds) {
  const byMentee = {};
  const mentees = menteeIds.length ? await models.Mentee.findAll({ where: { id: { [Op.in]: menteeIds } } }) : [];
  for (const mentee of mentees) {
    const challenges = await challengesForMentee(models, mentee);
    const subs = challenges.length
      ? await models.ChallengeSubmission.findAll({ where: { mentee_id: mentee.id, challenge_id: { [Op.in]: challenges.map((c) => c.id) } } })
      : [];
    byMentee[mentee.id] = countStatuses(challenges.map((c) => statusOf(subs.find((x) => x.challenge_id === c.id))));
  }
  const own = await models.Challenge.findAll({ where: { mentor_id: mentor.id }, attributes: ['id', 'title'] });
  const waiting = own.length
    ? await models.ChallengeSubmission.findAll({
      where: { challenge_id: { [Op.in]: own.map((c) => c.id) }, passed: null },
      include: [{ model: models.Mentee, as: 'Mentee', attributes: ['id', 'first_name', 'last_name', 'anonymised_at'] }],
      order: [['submitted_at', 'ASC']],
    })
    : [];
  const toGrade = waiting
    .filter((x) => x.Mentee && !x.Mentee.anonymised_at)
    .map((x) => ({
      submission_id: x.id,
      challenge_id: x.challenge_id,
      challenge_title: own.find((c) => c.id === x.challenge_id).title,
      mentee_id: x.mentee_id,
      mentee_name: `${x.Mentee.first_name} ${x.Mentee.last_name}`,
      submitted_at: x.submitted_at,
    }));
  return { to_grade: toGrade, by_mentee: byMentee };
}

/** Programme (admin-set) work waiting for grading, for the admin dashboard. */
async function programmeWorkToGrade(models) {
  const programme = await models.Challenge.findAll({ where: { mentor_id: null }, attributes: ['id'] });
  if (!programme.length) return 0;
  return models.ChallengeSubmission.count({
    where: { challenge_id: { [Op.in]: programme.map((c) => c.id) }, passed: null },
    include: [{ model: models.Mentee, as: 'Mentee', where: { anonymised_at: null }, attributes: [] }],
  });
}

async function cohortNumberFor(models, mentee) {
  if (!mentee.cohort_id) return null;
  return (await models.Cohort.findByPk(mentee.cohort_id))?.number ?? null;
}

/**
 * A mentee hands in (or replaces) their work. Text, a file or both. Replacing clears
 * the grade and the supervisor's check; a passed submission cannot be replaced.
 */
async function submitWork(models, { mentee, challengeId, body, file }, now = new Date()) {
  const challenge = await models.Challenge.findByPk(challengeId);
  if (!challenge || !(await appliesTo(models, challenge, mentee))) throw new CohortError(404, 'Challenge not found');
  const text = String(body ?? '').trim();
  if (text.length > MAX_TEXT) throw new CohortError(400, 'Your answer is too long');
  const existing = await models.ChallengeSubmission.findOne({ where: { challenge_id: challenge.id, mentee_id: mentee.id } });
  if (existing?.passed) throw new CohortError(409, 'This challenge is already passed');
  // One hand-in: it is locked until graded, and can be replaced only after "needs more work"
  if (existing && existing.passed !== false) {
    throw new CohortError(409, 'You have already handed this in. You can hand in again only if it is marked as needing more work.');
  }
  if (!text && !file?.buffer && !existing?.stored_name) throw new CohortError(400, 'Write your answer or attach a file');

  if (file?.buffer) await assertMenteeRoom(models, mentee.id, file.buffer.length, existing?.stored_name ? Number(existing.size || 0) : 0);
  const cohortNumber = await cohortNumberFor(models, mentee);
  const stored = file?.buffer ? await storeFile({ buffer: file.buffer, originalName: file.originalName, cohortNumber }) : null;
  const fields = {
    body: text || null,
    submitted_at: now,
    criteria_met: null,
    feedback: null,
    passed: null,
    graded_by: null,
    graded_at: null,
    checked_by: null,
    checked_at: null,
    supervisor_note: null,
    ...(stored || {}),
  };
  if (existing) {
    const oldFile = stored ? existing.stored_name : null;
    await existing.update(fields);
    if (oldFile) await removeFile(oldFile, cohortNumber);
    return existing;
  }
  return models.ChallengeSubmission.create({ challenge_id: challenge.id, mentee_id: mentee.id, ...fields });
}

/** Admins grade any submission; a mentor grades submissions for their own challenges. */
async function gradeSubmission(models, { user, mentorId, submissionId, criteriaMet, feedback }, now = new Date()) {
  const submission = await models.ChallengeSubmission.findByPk(submissionId);
  if (!submission) throw new CohortError(404, 'Submission not found');
  const challenge = await models.Challenge.findByPk(submission.challenge_id);
  const allowed = user.role === 'admin' || (user.role === 'mentor' && challenge?.mentor_id != null && challenge.mentor_id === mentorId);
  if (!allowed) throw new CohortError(403, 'You cannot grade this challenge');
  const criteria = challenge.criteria;
  if (!Array.isArray(criteriaMet) || criteriaMet.length !== criteria.length || criteriaMet.some((v) => typeof v !== 'boolean')) {
    throw new CohortError(400, 'Mark each criterion as met or not met');
  }
  const note = String(feedback ?? '').trim();
  if (note.length > MAX_TEXT) throw new CohortError(400, 'The feedback is too long');
  await submission.update({
    criteria_met: criteriaMet,
    passed: criteriaMet.every(Boolean),
    feedback: note || null,
    graded_by: user.id,
    graded_at: now,
  });
  return submission;
}

/** A supervisor marks a submission of one of their mentees as checked, with an optional note. */
async function checkSubmission(models, { supervisorId, submissionId, note }, now = new Date()) {
  const submission = await models.ChallengeSubmission.findByPk(submissionId);
  if (!submission) throw new CohortError(404, 'Submission not found');
  const mentee = await models.Mentee.findByPk(submission.mentee_id);
  if (!mentee || mentee.supervisor_id !== supervisorId) throw new CohortError(403, 'This mentee is not one of yours');
  const text = String(note ?? '').trim();
  if (text.length > MAX_TEXT) throw new CohortError(400, 'The note is too long');
  await submission.update({ checked_by: supervisorId, checked_at: now, supervisor_note: text || null });
  return submission;
}

/** Marks a mentee graduated; only once every challenge is passed. */
async function graduateMentee(models, menteeId, now = new Date()) {
  const mentee = await models.Mentee.findByPk(menteeId);
  if (!mentee || mentee.anonymised_at) throw new CohortError(404, 'Mentee not found');
  if (mentee.graduated_at) return mentee;
  const progress = await challengeProgress(models, mentee);
  if (!progress.ready) throw new CohortError(409, 'Not every challenge is passed yet');
  await mentee.update({ graduated_at: now });
  return mentee;
}

/** Deletes a challenge and its submissions (with their files). */
async function deleteChallenge(models, challenge) {
  const submissions = await models.ChallengeSubmission.findAll({ where: { challenge_id: challenge.id } });
  for (const s of submissions) {
    const mentee = await models.Mentee.findByPk(s.mentee_id);
    await removeFile(s.stored_name, mentee ? await cohortNumberFor(models, mentee) : null);
  }
  await models.ChallengeSubmission.destroy({ where: { challenge_id: challenge.id } });
  await challenge.destroy();
}

/** Deletes one mentee's submissions and files (used when an admin deletes the mentee). */
async function deleteMenteeSubmissions(models, mentee) {
  const submissions = await models.ChallengeSubmission.findAll({ where: { mentee_id: mentee.id } });
  const cohortNumber = await cohortNumberFor(models, mentee);
  for (const s of submissions) await removeFile(s.stored_name, cohortNumber);
  await models.ChallengeSubmission.destroy({ where: { mentee_id: mentee.id } });
}

/** What a submission looks like to the people who read it (no stored file name). */
function submissionView(s) {
  if (!s) return null;
  return {
    id: s.id,
    body: s.body,
    file_name: s.original_name,
    has_file: Boolean(s.stored_name),
    submitted_at: s.submitted_at,
    criteria_met: s.criteria_met,
    feedback: s.feedback,
    passed: s.passed,
    graded_at: s.graded_at,
    checked_at: s.checked_at,
    supervisor_note: s.supervisor_note,
  };
}

function challengeView(c) {
  return {
    id: c.id,
    cohort_id: c.cohort_id,
    mentor_id: c.mentor_id,
    kind: c.mentor_id == null ? 'programme' : 'mentor',
    title: c.title,
    description: c.description,
    criteria: c.criteria,
    due_at: c.due_at,
    created_at: c.createdAt,
  };
}

/** Challenges with the mentee's own submission on each. */
async function challengesWithSubmissions(models, mentee) {
  const challenges = await challengesForMentee(models, mentee);
  const subs = challenges.length
    ? await models.ChallengeSubmission.findAll({ where: { mentee_id: mentee.id, challenge_id: { [Op.in]: challenges.map((c) => c.id) } } })
    : [];
  return challenges.map((c) => ({ ...challengeView(c), submission: submissionView(subs.find((s) => s.challenge_id === c.id)) }));
}

/** One challenge with every mentee it applies to and their submission, for the grader. */
async function challengeBoard(models, challenge) {
  const mentees = await menteesForChallenge(models, challenge);
  const subs = mentees.length
    ? await models.ChallengeSubmission.findAll({ where: { challenge_id: challenge.id, mentee_id: { [Op.in]: mentees.map((m) => m.id) } } })
    : [];
  return {
    ...challengeView(challenge),
    mentees: mentees.map((m) => ({
      id: m.id,
      name: `${m.first_name} ${m.last_name}`,
      submission: submissionView(subs.find((s) => s.mentee_id === m.id)),
    })),
  };
}

module.exports = {
  cleanChallenge,
  challengesForMentee,
  menteesForChallenge,
  challengeProgress,
  challengeSummary,
  mentorChallengeOverview,
  programmeWorkToGrade,
  submitWork,
  gradeSubmission,
  checkSubmission,
  graduateMentee,
  deleteChallenge,
  deleteMenteeSubmissions,
  challengesWithSubmissions,
  challengeBoard,
  challengeView,
  submissionView,
  cohortNumberFor,
  isAccepted,
};
