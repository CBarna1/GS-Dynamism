/**
 * Round 2 interviews: schedule, edit and cancel, with emails (and calendar invites)
 * to the applicant and each panelist, one recipient at a time. Database first,
 * then emails; failures are returned by name, never thrown.
 */
const { Op } = require('sequelize');
const emailService = require('../services/emailService');
const { CohortError, findCohort } = require('./cohortService');
const { interviewMessage } = require('./interviewEmails');

const LINK_MESSAGE = 'Enter the meeting link starting with https://';

function checkLink(link) {
  let url;
  try { url = new URL(String(link ?? '').trim()); } catch { throw new CohortError(400, LINK_MESSAGE); }
  if (url.protocol !== 'https:') throw new CohortError(400, LINK_MESSAGE);
  return url.toString();
}

const loadInterview = (models, menteeId) => models.Interview.findOne({
  where: { mentee_id: menteeId },
  include: [{ model: models.Panelist, as: 'Panel', through: { attributes: [] } }],
});

/** Sends one kind of email to each recipient; returns [{ name }] for those that failed. */
async function notify(mentee, interview, recipients, send) {
  const failed = [];
  for (const r of recipients) {
    const msg = interviewMessage({
      kind: r.kind,
      role: r.role,
      recipientName: r.name,
      recipientEmail: r.email,
      applicantFirstName: mentee.first_name,
      applicantLastName: mentee.last_name,
      interview,
    });
    const result = await send(r.email, msg.subject, msg.html, { icalEvent: msg.icalEvent });
    if (!result?.success) {
      console.error(`❌ Interview email (${r.kind}) failed for ${r.email}:`, result?.error);
      failed.push({ name: r.fullName || r.name });
    }
  }
  return failed;
}

const applicantTo = (mentee, kind) => ({ kind, role: 'applicant', name: mentee.first_name, fullName: `${mentee.first_name} ${mentee.last_name}`, email: mentee.email });
const panelistTo = (p, kind) => ({ kind, role: 'panelist', name: p.name, email: p.email });

async function scheduleInterview(models, { menteeId, startsAt, minutes = 45, meetingLink, panelistIds }, now = new Date(), { send } = {}) {
  const sendFn = send || emailService.sendEmail;
  const mentee = await models.Mentee.findOne({ where: { id: Number(menteeId), anonymised_at: null } });
  if (!mentee) throw new CohortError(404, 'Applicant not found');
  if (mentee.outcome_notified_at) throw new CohortError(409, 'This outcome has already been sent');
  if (!['documents_submitted', 'interview_scheduled'].includes(mentee.stage)) {
    throw new CohortError(409, 'Only applicants who submitted documents can be interviewed');
  }
  const cohort = await findCohort(models, mentee.cohort_id);
  if (cohort.ended_at) throw new CohortError(409, `Cohort ${cohort.number} has ended`);

  const start = new Date(startsAt);
  if (Number.isNaN(start.getTime()) || start <= now) throw new CohortError(400, 'Choose a time in the future');
  const link = checkLink(meetingLink);
  const length = Number(minutes);
  if (!Number.isInteger(length) || length < 15 || length > 180) throw new CohortError(400, 'Interview length must be 15 to 180 minutes');
  const existing = await loadInterview(models, mentee.id);
  // Active panelists, plus anyone already on this panel (removed from the list but kept on their interviews)
  const current = new Set((existing?.Panel || []).map((p) => p.id));
  const ids = [...new Set((Array.isArray(panelistIds) ? panelistIds : []).map(Number))];
  const found = ids.length ? await models.Panelist.findAll({ where: { id: { [Op.in]: ids } } }) : [];
  const panel = found.filter((p) => !p.removed_at || current.has(p.id));
  if (!ids.length || panel.length !== ids.length) throw new CohortError(400, 'Choose at least one panelist');

  let recipients;
  let interview;
  await models.sequelize.transaction(async (transaction) => {
    if (!existing) {
      interview = await models.Interview.create({
        mentee_id: mentee.id, starts_at: start, duration_minutes: length, meeting_link: link, sequence: 0, invited_at: now,
      }, { transaction });
      for (const p of panel) await models.InterviewPanelist.create({ interview_id: interview.id, panelist_id: p.id }, { transaction });
      recipients = [applicantTo(mentee, 'invitation'), ...panel.map((p) => panelistTo(p, 'invitation'))];
    } else {
      interview = existing;
      const before = new Map(existing.Panel.map((p) => [p.id, p]));
      const timeChanged = new Date(existing.starts_at).getTime() !== start.getTime();
      const changed = timeChanged || existing.duration_minutes !== length || existing.meeting_link !== link
        || existing.cancelled_at || ids.length !== before.size || ids.some((id) => !before.has(id));
      if (!changed) { recipients = []; return; }

      const revived = Boolean(existing.cancelled_at);
      await existing.update({
        starts_at: start, duration_minutes: length, meeting_link: link,
        sequence: existing.sequence + 1, invited_at: now, cancelled_at: null,
      }, { transaction });
      if (timeChanged || revived) await models.InterviewReminder.destroy({ where: { interview_id: existing.id }, transaction });
      const removed = [...before.values()].filter((p) => !ids.includes(p.id));
      const added = panel.filter((p) => !before.has(p.id));
      const stayed = panel.filter((p) => before.has(p.id));
      await models.InterviewPanelist.destroy({ where: { interview_id: existing.id, panelist_id: { [Op.notIn]: ids } }, transaction });
      for (const p of added) await models.InterviewPanelist.create({ interview_id: existing.id, panelist_id: p.id }, { transaction });
      // A cancelled interview brought back is a fresh invitation for everyone on it
      const kind = revived ? 'invitation' : 'update';
      recipients = [
        applicantTo(mentee, kind),
        ...stayed.map((p) => panelistTo(p, kind)),
        ...added.map((p) => panelistTo(p, 'invitation')),
        ...(revived ? [] : removed.map((p) => panelistTo(p, 'cancellation'))),
      ];
    }
    if (mentee.stage !== 'interview_scheduled') await mentee.update({ stage: 'interview_scheduled' }, { transaction });
  });

  const failed = await notify(mentee, interview.get({ plain: true }), recipients, sendFn);
  return { interview: await loadInterview(models, mentee.id), failed };
}

/** Cancels a future, live interview: panel always told, the applicant only if `notifyApplicant`. */
async function cancelInterview(models, mentee, { notifyApplicant }, now = new Date(), { send } = {}) {
  const interview = await loadInterview(models, mentee.id);
  if (!interview || interview.cancelled_at || new Date(interview.starts_at) <= now) return { failed: [] };
  await interview.update({ cancelled_at: now, sequence: interview.sequence + 1 });
  const recipients = [
    ...(notifyApplicant ? [applicantTo(mentee, 'cancellation')] : []),
    ...interview.Panel.map((p) => panelistTo(p, 'cancellation')),
  ];
  return { failed: await notify(mentee, interview.get({ plain: true }), recipients, send || emailService.sendEmail) };
}

/** A live interview (not cancelled) exists for this applicant. */
const hasLiveInterview = async (models, menteeId) => Boolean(await models.Interview.findOne({ where: { mentee_id: menteeId, cancelled_at: null } }));

module.exports = { scheduleInterview, cancelInterview, hasLiveInterview, checkLink, LINK_MESSAGE };
