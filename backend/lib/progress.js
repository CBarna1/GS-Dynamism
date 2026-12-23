// Progress notes: short dated notes on a mentee (on track, needs attention,
// milestone completed). Mentors write them for their own mentees; admins
// write them for any mentee under the mentor they pick. Mentees read their
// own, supervisors read their mentees', admins read everything.
const { Op } = require('sequelize');
const { CohortError } = require('./cohortService');

const STATUSES = ['on_track', 'needs_attention', 'milestone_completed'];
const PAIRING_STATUSES = ['active', 'completed'];

const fullName = (x) => (x ? `${x.first_name || ''} ${x.last_name || ''}`.trim() : null);
const today = () => new Date().toISOString().slice(0, 10);

const includes = (models) => [
  { model: models.Mentee, as: 'Mentee', attributes: ['id', 'first_name', 'last_name'] },
  { model: models.Mentor, as: 'Mentor', include: [{ model: models.User, as: 'User', attributes: ['first_name', 'last_name'] }] },
];

function serialize(e) {
  return {
    id: e.id,
    mentee_id: e.mentee_id,
    mentor_id: e.mentor_id,
    entry_date: e.entry_date,
    description: e.description,
    status: e.status,
    notes: e.notes,
    created_at: e.createdAt,
    mentee_name: fullName(e.Mentee),
    mentor_name: fullName(e.Mentor && e.Mentor.User),
  };
}

/** Validates the editable fields; `partial` allows leaving fields out (for edits). */
function cleanFields(body, { partial = false } = {}) {
  const out = {};
  if (!partial || body.description !== undefined) {
    const text = String(body.description ?? '').trim();
    if (!text) throw new CohortError(400, 'Describe the progress');
    if (text.length > 5000) throw new CohortError(400, 'The description is too long');
    out.description = text;
  }
  if (!partial || body.status !== undefined) {
    const status = body.status ?? 'on_track';
    if (!STATUSES.includes(status)) throw new CohortError(400, 'Choose a valid status');
    out.status = status;
  }
  if (!partial || body.entry_date !== undefined) {
    const date = body.entry_date || today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new CohortError(400, 'Enter a valid date');
    out.entry_date = date;
  }
  if (!partial || body.notes !== undefined) {
    const notes = String(body.notes ?? '').trim();
    if (notes.length > 5000) throw new CohortError(400, 'The notes are too long');
    out.notes = notes || null;
  }
  return out;
}

async function mentorFor(models, userId) {
  const mentor = await models.Mentor.findOne({ where: { user_id: userId } });
  if (!mentor) throw new CohortError(403, 'Mentor profile not found');
  return mentor;
}

async function isPaired(models, mentorId, menteeId) {
  const match = await models.Match.findOne({ where: { mentor_id: mentorId, mentee_id: menteeId, status: { [Op.in]: PAIRING_STATUSES } } });
  return Boolean(match);
}

async function findSerialized(models, id) {
  return serialize(await models.ProgressEntry.findByPk(id, { include: includes(models) }));
}

async function listAll(models) {
  const entries = await models.ProgressEntry.findAll({ include: includes(models), order: [['entry_date', 'DESC'], ['id', 'DESC']] });
  return entries.map(serialize);
}

async function listForMentee(models, menteeId, limit) {
  const entries = await models.ProgressEntry.findAll({
    where: { mentee_id: menteeId },
    include: includes(models),
    order: [['entry_date', 'DESC'], ['id', 'DESC']],
    ...(limit ? { limit } : {}),
  });
  return entries.map(serialize);
}

/** Throws 403 unless `actor` ({ id, role }) may read this mentee's notes. */
async function assertCanRead(models, actor, menteeId) {
  const id = Number(menteeId);
  if (actor.role === 'admin') return;
  if (actor.role === 'mentee' && actor.id === id) return;
  if (actor.role === 'mentor') {
    const mentor = await mentorFor(models, actor.id);
    if (await isPaired(models, mentor.id, id)) return;
  }
  if (actor.role === 'supervisor') {
    const mentee = await models.Mentee.findByPk(id);
    if (mentee && mentee.supervisor_id === actor.id) return;
  }
  throw new CohortError(403, 'You cannot see these notes');
}

async function addEntry(models, actor, body) {
  const menteeId = Number(body.mentee_id);
  const mentee = menteeId ? await models.Mentee.findByPk(menteeId) : null;
  if (!mentee) throw new CohortError(400, 'Choose a mentee');
  let mentorId;
  if (actor.role === 'mentor') {
    const mentor = await mentorFor(models, actor.id);
    if (!(await isPaired(models, mentor.id, menteeId))) throw new CohortError(403, 'You can only add notes for your own mentees');
    mentorId = mentor.id;
  } else if (actor.role === 'admin') {
    const mentor = body.mentor_id ? await models.Mentor.findByPk(Number(body.mentor_id)) : null;
    if (!mentor) throw new CohortError(400, 'Choose a mentor');
    mentorId = mentor.id;
  } else {
    throw new CohortError(403, 'You cannot add progress notes');
  }
  const entry = await models.ProgressEntry.create({ ...cleanFields(body), mentee_id: menteeId, mentor_id: mentorId });
  return findSerialized(models, entry.id);
}

/** Loads a note the actor may change: admins any, mentors their own. */
async function ownedEntry(models, actor, id) {
  const entry = await models.ProgressEntry.findByPk(Number(id));
  if (!entry) throw new CohortError(404, 'Progress note not found');
  if (actor.role === 'admin') return entry;
  if (actor.role === 'mentor') {
    const mentor = await mentorFor(models, actor.id);
    if (entry.mentor_id === mentor.id) return entry;
  }
  throw new CohortError(403, 'You can only change your own notes');
}

async function updateEntry(models, actor, id, body) {
  const entry = await ownedEntry(models, actor, id);
  await entry.update(cleanFields(body, { partial: true }));
  return findSerialized(models, entry.id);
}

async function deleteEntry(models, actor, id) {
  const entry = await ownedEntry(models, actor, id);
  await entry.destroy();
  return { id: entry.id };
}

module.exports = { STATUSES, serialize, listAll, listForMentee, assertCanRead, addEntry, updateEntry, deleteEntry };
