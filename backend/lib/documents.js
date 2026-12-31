/**
 * Portal documents: who can upload what, who can see it. See models/PortalDocument.js.
 */
const { Op } = require('sequelize');
const { CohortError, findCohort } = require('./cohortService');
const { storeFile, removeFile, folderFor } = require('./portalFiles');
const { assertMenteeRoom } = require('./storage');

const PAIRING_STATUSES = ['active', 'completed'];

const mentorProfile = (models, userId) => models.Mentor.findOne({ where: { user_id: userId } });

async function pairedMenteeIds(models, mentorId) {
  const rows = await models.Match.findAll({ where: { mentor_id: mentorId, status: { [Op.in]: PAIRING_STATUSES } }, attributes: ['mentee_id'], raw: true });
  return [...new Set(rows.map((r) => r.mentee_id))];
}

async function mentorIdsOf(models, menteeId) {
  const rows = await models.Match.findAll({ where: { mentee_id: menteeId, status: { [Op.in]: PAIRING_STATUSES } }, attributes: ['mentor_id'], raw: true });
  return [...new Set(rows.map((r) => r.mentor_id))];
}

const openMentees = (models, ids) => (ids.length
  ? models.Mentee.findAll({ where: { id: { [Op.in]: ids }, anonymised_at: null }, attributes: ['id', 'cohort_id'] })
  : []);

/**
 * The cohort a mentor's "all my mentees" document belongs to: that of their current
 * mentees (newest open cohort if they span two). Null when they have none.
 */
async function mentorCohort(models, mentorId) {
  const mentees = await openMentees(models, await pairedMenteeIds(models, mentorId));
  const ids = [...new Set(mentees.map((x) => x.cohort_id).filter(Boolean))];
  if (!ids.length) return null;
  const cohorts = await models.Cohort.findAll({ where: { id: { [Op.in]: ids }, ended_at: null }, order: [['number', 'DESC']] });
  return cohorts[0] || null;
}

/** The `where` for every document this account may see (admins: one cohort). */
async function visibleWhere(models, user, { cohortId } = {}) {
  if (user.role === 'admin') {
    const cohort = await findCohort(models, cohortId);
    const ids = (await models.Mentee.findAll({ where: { cohort_id: cohort.id }, attributes: ['id'], raw: true })).map((m) => m.id);
    return { [Op.or]: [{ owner_role: 'admin', cohort_id: cohort.id }, { owner_role: 'mentor', mentee_id: null, cohort_id: cohort.id }, ...(ids.length ? [{ mentee_id: { [Op.in]: ids } }, { owner_role: 'mentee', owner_id: { [Op.in]: ids } }] : [])] };
  }
  if (user.role === 'mentee') {
    const mentee = await models.Mentee.findByPk(user.id);
    if (!mentee) return null;
    const mentorIds = await mentorIdsOf(models, mentee.id);
    const or = [{ owner_role: 'mentee', owner_id: mentee.id }];
    if (mentorIds.length) or.push({ owner_role: 'mentor', mentor_id: { [Op.in]: mentorIds }, mentee_id: { [Op.or]: [null, mentee.id] } });
    if (mentee.cohort_id) or.push({ owner_role: 'admin', cohort_id: mentee.cohort_id });
    return { [Op.or]: or };
  }
  if (user.role === 'mentor') {
    const mentor = await mentorProfile(models, user.id);
    if (!mentor) return null;
    const mentees = await openMentees(models, await pairedMenteeIds(models, mentor.id));
    return menteeScope(mentees, [{ owner_role: 'mentor', mentor_id: mentor.id }]);
  }
  if (user.role === 'supervisor') {
    const mentees = await models.Mentee.findAll({ where: { supervisor_id: user.id, anonymised_at: null }, attributes: ['id', 'cohort_id'] });
    return menteeScope(mentees, []);
  }
  return null;
}

/** Documents of these mentees plus their cohorts' resources. */
function menteeScope(mentees, or) {
  const ids = mentees.map((m) => m.id);
  const cohorts = [...new Set(mentees.map((m) => m.cohort_id).filter(Boolean))];
  if (ids.length) or.push({ owner_role: 'mentee', owner_id: { [Op.in]: ids } });
  if (cohorts.length) or.push({ owner_role: 'admin', cohort_id: { [Op.in]: cohorts } });
  return or.length ? { [Op.or]: or } : null;
}

const canDelete = (user, doc, mentorId) => user.role === 'admin'
  || (user.role === 'mentee' && doc.owner_role === 'mentee' && doc.owner_id === user.id)
  || (user.role === 'mentor' && doc.owner_role === 'mentor' && doc.mentor_id === mentorId);

/** Every document this account may see, newest first, with names for display. */
async function listDocuments(models, user, opts = {}) {
  const where = await visibleWhere(models, user, opts);
  if (!where) return [];
  const docs = await models.PortalDocument.findAll({ where, order: [['created_at', 'DESC'], ['id', 'DESC']] });
  const mentorId = user.role === 'mentor' ? (await mentorProfile(models, user.id))?.id : null;
  const menteeIds = [...new Set(docs.flatMap((d) => [d.mentee_id, d.owner_role === 'mentee' ? d.owner_id : null]).filter(Boolean))];
  const userIds = [...new Set(docs.filter((d) => d.owner_role !== 'mentee').map((d) => d.owner_id))];
  const mentees = menteeIds.length ? await models.Mentee.findAll({ where: { id: { [Op.in]: menteeIds } }, attributes: ['id', 'first_name', 'last_name'] }) : [];
  const users = userIds.length ? await models.User.findAll({ where: { id: { [Op.in]: userIds } }, attributes: ['id', 'first_name', 'last_name'] }) : [];
  const nameOf = (list, id) => {
    const p = list.find((x) => x.id === id);
    return p ? `${p.first_name} ${p.last_name}` : null;
  };
  return docs.map((d) => ({
    id: d.id,
    title: d.title,
    file_name: d.original_name,
    size: d.size,
    owner_role: d.owner_role,
    owner_name: d.owner_role === 'mentee' ? nameOf(mentees, d.owner_id) : (d.owner_role === 'admin' ? 'Guiding Stars team' : nameOf(users, d.owner_id)),
    for_mentee: d.owner_role === 'mentor' && d.mentee_id ? nameOf(mentees, d.mentee_id) : null,
    created_at: d.createdAt,
    can_delete: canDelete(user, d, mentorId),
  }));
}

/** The document if this account may see it, else null. */
async function findVisible(models, user, id) {
  const doc = await models.PortalDocument.findByPk(id);
  if (!doc) return null;
  const opts = user.role === 'admin' ? { cohortId: doc.cohort_id } : {};
  if (user.role === 'admin') return doc;
  const where = await visibleWhere(models, user, opts);
  if (!where) return null;
  return models.PortalDocument.findOne({ where: { [Op.and]: [{ id: doc.id }, where] } });
}

/** Saves an upload. Mentees: their own; mentors: for all or one of their mentees; admins: for a cohort. */
async function uploadDocument(models, user, { title, menteeId, cohortId, file }) {
  const name = String(title ?? '').trim() || String(file?.originalName || '').replace(/\.[^.]+$/, '').trim();
  if (!file?.buffer) throw new CohortError(400, 'Choose a file to upload');
  if (!name) throw new CohortError(400, 'Give the document a title');
  if (name.length > 200) throw new CohortError(400, 'The title is too long');

  let row;
  if (user.role === 'mentee') {
    const mentee = await models.Mentee.findByPk(user.id);
    if (!mentee) throw new CohortError(404, 'Mentee not found');
    const cohort = mentee.cohort_id ? await models.Cohort.findByPk(mentee.cohort_id) : null;
    await assertMenteeRoom(models, mentee.id, file.buffer.length);
    row = { owner_role: 'mentee', owner_id: mentee.id, cohort_id: mentee.cohort_id, folder: folderFor(cohort?.number) };
  } else if (user.role === 'mentor') {
    const mentor = await mentorProfile(models, user.id);
    if (!mentor) throw new CohortError(403, 'Mentor profile not found');
    let target = null;
    let cohort;
    if (menteeId) {
      if (!(await pairedMenteeIds(models, mentor.id)).includes(Number(menteeId))) throw new CohortError(403, 'This mentee is not paired with you');
      target = await models.Mentee.findByPk(menteeId);
      cohort = target?.cohort_id ? await models.Cohort.findByPk(target.cohort_id) : null;
    } else {
      // For all their mentees: filed with their cohort, so admins see it and ending the cohort removes it
      cohort = await mentorCohort(models, mentor.id);
      if (!cohort) throw new CohortError(409, 'You have no mentees yet. You can share documents once you are paired with a mentee.');
    }
    row = { owner_role: 'mentor', owner_id: user.id, mentor_id: mentor.id, mentee_id: target?.id ?? null, cohort_id: cohort?.id ?? null, folder: folderFor(cohort?.number) };
  } else if (user.role === 'admin') {
    const cohort = await findCohort(models, cohortId);
    if (cohort.ended_at) throw new CohortError(409, `Cohort ${cohort.number} has ended`);
    row = { owner_role: 'admin', owner_id: user.id, cohort_id: cohort.id, folder: folderFor(cohort.number) };
  } else {
    throw new CohortError(403, 'You cannot upload documents');
  }

  const stored = await storeFile({ buffer: file.buffer, originalName: file.originalName, cohortNumber: row.folder === 'none' ? null : row.folder });
  const { folder, ...fields } = row;
  return models.PortalDocument.create({ ...fields, title: name, file_folder: folder, ...stored });
}

async function deleteDocument(models, user, id) {
  const doc = await findVisible(models, user, id);
  if (!doc) throw new CohortError(404, 'Document not found');
  const mentorId = user.role === 'mentor' ? (await mentorProfile(models, user.id))?.id : null;
  if (!canDelete(user, doc, mentorId)) throw new CohortError(403, 'Only the person who uploaded this can delete it');
  await removeFile(doc.stored_name, doc.file_folder === 'none' ? null : doc.file_folder);
  await doc.destroy();
  return { deleted: true };
}

/** Documents by or for one mentee (used when an admin deletes the mentee). */
async function deleteMenteeDocumentsInPortal(models, mentee) {
  const docs = await models.PortalDocument.findAll({ where: { [Op.or]: [{ owner_role: 'mentee', owner_id: mentee.id }, { mentee_id: mentee.id }] } });
  for (const d of docs) await removeFile(d.stored_name, d.file_folder === 'none' ? null : d.file_folder);
  await models.PortalDocument.destroy({ where: { id: { [Op.in]: docs.map((d) => d.id) } } });
}

module.exports = { mentorCohort, listDocuments, findVisible, uploadDocument, deleteDocument, deleteMenteeDocumentsInPortal };
