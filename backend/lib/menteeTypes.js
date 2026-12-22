/**
 * Mentee types (the applicant type from the application form) and the 12-week programme.
 * Graduands and emerging professionals get a mentor (one-on-one, weeks 5-12); students do not.
 */
const TYPES = ['student', 'graduand', 'emerging_professional', 'other'];
const PAIRED_TYPES = ['graduand', 'emerging_professional'];
const PROGRAMME_WEEKS = 12;
const LUSAKA_OFFSET_MS = 2 * 60 * 60 * 1000; // Zambia is UTC+2 all year

const isMenteeType = (value) => TYPES.includes(value);
const canHaveMentor = (mentee) => PAIRED_TYPES.includes(mentee?.applicant_status);

/** Why this mentee cannot be paired, or null if they can. */
function pairingRefusal(mentee) {
  if (canHaveMentor(mentee)) return null;
  if (mentee?.applicant_status === 'student') return 'Students are not paired with a mentor';
  return "Set this mentee's type to graduand or emerging professional before pairing";
}

/** 0 before the start date, 1-12 during the programme, 13 once it is over; null without a start date. */
function programmeWeek(startsOn, now = new Date()) {
  if (!startsOn) return null;
  const start = Date.parse(`${String(startsOn).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(start)) return null;
  const today = Math.floor((now.getTime() + LUSAKA_OFFSET_MS) / 86400000) * 86400000;
  const days = Math.floor((today - start) / 86400000);
  if (days < 0) return 0;
  return Math.min(Math.floor(days / 7) + 1, PROGRAMME_WEEKS + 1);
}

const SESSIONS = [
  { from: 1, to: 7, title: 'Guest speaker presentations', description: 'Weekly online sessions with guest speakers, for the whole cohort.' },
  { from: 5, to: 12, title: 'One-on-one mentorship', description: 'Regular meetings with your mentor.', pairedOnly: true },
  { from: 8, to: 8, title: 'Group presentations', description: 'Groups present their work to the cohort.' },
  { from: 9, to: 12, title: 'Focused learning (break-away sessions)', description: 'Smaller sessions on focused topics.' },
];

/** The sessions a mentee of this type takes part in, in order of their first week. */
function programmeSchedule(type) {
  const paired = PAIRED_TYPES.includes(type);
  return SESSIONS.filter((s) => paired || !s.pairedOnly).map(({ pairedOnly, ...s }) => s);
}

module.exports = { TYPES, PAIRED_TYPES, PROGRAMME_WEEKS, isMenteeType, canHaveMentor, pairingRefusal, programmeWeek, programmeSchedule };
