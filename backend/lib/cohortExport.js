/** Board report: one row per mentee with cohort, latest match and activity counts. */
const { Op } = require('sequelize');
const { toCsv } = require('./csv');
const { parseGuidanceAreas } = require('../models/Mentee');

const APPLICANT_TYPES = { student: 'Student', graduand: 'Graduand/Graduate', emerging_professional: 'Emerging Professional' };
const applicantType = (x) => (x.applicant_status === 'other' ? `Other: ${x.applicant_status_other || ''}`.trim() : APPLICANT_TYPES[x.applicant_status] || null);
const yesNo = (value) => (value == null ? null : value ? 'Yes' : 'No');

const EXPORT_COLUMNS = [
  'Cohort', 'Mentee ID', 'First name', 'Middle name', 'Last name', 'Email', 'Phone', 'Gender',
  'Applicant type', 'Year of study', 'Job or field of study', 'Highest education', 'University or college',
  'Location', 'Motivation', 'Guidance areas', 'Weekly time', 'Internet access', 'Heard about us from', 'Status',
  'Priority re-applicant', 'Previous application ID', 'Applied on', 'Email verified', 'Mentor name', 'Mentor email', 'Matched on',
  'Match status', 'Progress entries', 'Messages sent by mentee', 'Anonymised on',
  'Stage', 'CV submitted', 'Personal statement submitted', 'Interview date', 'Outcome',
];

const isoDay = (date) => date.toISOString().slice(0, 10);
/** "2027-02-02 10:00" in Zambia time (UTC+2, no daylight saving). */
const zambiaDateTime = (date) => new Date(new Date(date).getTime() + 2 * 60 * 60 * 1000).toISOString().slice(0, 16).replace('T', ' ');

function exportFilename(cohortNumber, today = new Date()) {
  const label = cohortNumber === null ? 'all-cohorts' : `cohort-${cohortNumber}`;
  return `guiding-stars-${label}-${isoDay(today)}.csv`;
}

const countBy = (rows, key) => rows.reduce((acc, r) => acc.set(r[key], (acc.get(r[key]) || 0) + 1), new Map());

async function buildCohortExport(models, cohortId) {
  const { Cohort, Mentee, Match, Mentor, User, ProgressEntry, Message } = models;

  const cohorts = await Cohort.findAll({ raw: true });
  const cohortNumber = new Map(cohorts.map((c) => [c.id, c.number]));
  const where = cohortId === null ? {} : { cohort_id: cohortId };
  const mentees = await Mentee.findAll({ where, raw: true });

  // Cohort order (highest first), unassigned last, then by id
  mentees.sort((a, b) => {
    const na = a.cohort_id ? cohortNumber.get(a.cohort_id) : -Infinity;
    const nb = b.cohort_id ? cohortNumber.get(b.cohort_id) : -Infinity;
    return nb - na || a.id - b.id;
  });

  const ids = mentees.map((x) => x.id);
  const matches = await Match.findAll({
    where: { mentee_id: { [Op.in]: ids } },
    include: [{ model: Mentor, as: 'Mentor', include: [{ model: User, as: 'User', attributes: ['first_name', 'last_name', 'email'] }] }],
    order: [['match_date', 'DESC'], ['id', 'DESC']],
  });
  const latestMatch = new Map();
  for (const match of matches) if (!latestMatch.has(match.mentee_id)) latestMatch.set(match.mentee_id, match);

  const progress = countBy(await ProgressEntry.findAll({ where: { mentee_id: { [Op.in]: ids } }, attributes: ['mentee_id'], raw: true }), 'mentee_id');
  const STAGE_LABELS = {
    applied: 'Applied', shortlisted: 'Shortlisted', documents_submitted: 'Documents submitted', interview_scheduled: 'Interview scheduled', accepted: 'Accepted', not_accepted: 'Not accepted',
  };
  const docKinds = new Map();
  for (const d of await models.Round2Document.findAll({ where: { mentee_id: { [Op.in]: ids } }, attributes: ['mentee_id', 'kind'], raw: true })) {
    if (!docKinds.has(d.mentee_id)) docKinds.set(d.mentee_id, new Set());
    docKinds.get(d.mentee_id).add(d.kind);
  }
  const interviewAt = new Map((await models.Interview.findAll({ where: { mentee_id: { [Op.in]: ids }, cancelled_at: null }, attributes: ['mentee_id', 'starts_at'], raw: true }))
    .map((i) => [i.mentee_id, i.starts_at]));
  const sent = countBy(await Message.findAll({ where: { sender_role: 'mentee', sender_id: { [Op.in]: ids } }, attributes: ['sender_id'], raw: true }), 'sender_id');

  const rows = mentees.map((x) => {
    const gone = Boolean(x.anonymised_at);
    const personal = (value) => (gone ? null : value);
    const match = latestMatch.get(x.id);
    const mentorUser = match?.Mentor?.User;
    return [
      x.cohort_id ? cohortNumber.get(x.cohort_id) : null,
      x.id,
      personal(x.first_name),
      personal(x.middle_name),
      personal(x.last_name),
      personal(x.email),
      personal(x.phone),
      personal(x.gender),
      applicantType(x),
      personal(x.year_of_study),
      personal(x.field_of_study),
      personal(x.background),
      personal(x.institution),
      personal(x.location),
      personal(x.goals),
      personal((parseGuidanceAreas(x.guidance_areas) || []).join('; ') || null),
      personal(x.weekly_time),
      personal(yesNo(x.has_internet)),
      personal(x.heard_about),
      x.application_status,
      Boolean(x.priority),
      x.previous_application_id,
      x.created_at ? new Date(x.created_at) : null,
      Boolean(x.email_verified),
      mentorUser ? `${mentorUser.first_name} ${mentorUser.last_name}` : null,
      mentorUser ? mentorUser.email : null,
      match?.match_date ? new Date(match.match_date) : null,
      match ? match.status : null,
      progress.get(x.id) || 0,
      sent.get(x.id) || 0,
      x.anonymised_at ? new Date(x.anonymised_at) : null,
      STAGE_LABELS[x.stage] || null,
      Boolean(docKinds.get(x.id)?.has('cv')),
      Boolean(docKinds.get(x.id)?.has('ps')),
      interviewAt.has(x.id) ? zambiaDateTime(interviewAt.get(x.id)) : null,
      { accepted: 'Accepted', not_accepted: 'Not accepted' }[x.stage] || null,
    ];
  });

  const number = cohortId === null ? null : cohortNumber.get(Number(cohortId));
  return { filename: exportFilename(number), csv: toCsv(EXPORT_COLUMNS, rows) };
}

module.exports = { buildCohortExport, exportFilename, EXPORT_COLUMNS };
