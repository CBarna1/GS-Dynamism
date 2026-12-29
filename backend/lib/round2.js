/**
 * Round 2 uploads through a private link (no account). Files are stored outside
 * public/ under ROUND2_DIR/<cohort number>/<random name>; only admins can download them.
 */
const crypto = require('crypto');
const { assertDiskRoom } = require('./storage');
const fs = require('fs');
const path = require('path');
const { CohortError } = require('./cohortService');
const { hashToken } = require('./applicationStages');

const KINDS = ['cv', 'ps'];
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = {
  '.pdf': { mime: 'application/pdf', magic: Buffer.from('%PDF') },
  '.docx': { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: Buffer.from([0x50, 0x4b, 0x03, 0x04]) },
  '.doc': { mime: 'application/msword', magic: Buffer.from([0xd0, 0xcf, 0x11, 0xe0]) },
};
const OPEN_STAGES = ['shortlisted', 'documents_submitted'];

const round2Dir = () => process.env.ROUND2_DIR || path.join(__dirname, '..', 'private', 'round2');

/** The MIME type when both the extension and the file's first bytes agree, else null. */
function detectType(buffer, originalName) {
  const ext = path.extname(String(originalName || '')).toLowerCase();
  const type = TYPES[ext];
  if (!type || !buffer || buffer.length < type.magic.length) return null;
  return buffer.subarray(0, type.magic.length).equals(type.magic) ? type.mime : null;
}

const extensionFor = (mime) => Object.keys(TYPES).find((ext) => TYPES[ext].mime === mime);

async function findByToken(models, token) {
  const mentee = token && /^[0-9a-f]{64}$/.test(token)
    ? await models.Mentee.findOne({ where: { round2_token_hash: hashToken(token), anonymised_at: null } })
    : null;
  if (!mentee) throw new CohortError(404, 'This link is not valid');
  const cohort = await models.Cohort.findByPk(mentee.cohort_id);
  if (!cohort) throw new CohortError(404, 'This link is not valid');
  return { mentee, cohort };
}

const isOpen = (mentee, cohort, now) => OPEN_STAGES.includes(mentee.stage)
  && !cohort.ended_at && cohort.round2_deadline && now < new Date(cohort.round2_deadline);

async function round2Status(models, token, now = new Date()) {
  const { mentee, cohort } = await findByToken(models, token);
  const docs = await models.Round2Document.findAll({ where: { mentee_id: mentee.id } });
  const documents = { cv: null, ps: null };
  for (const d of docs) documents[d.kind] = { original_name: d.original_name, updated_at: d.updated_at };
  return {
    first_name: mentee.first_name,
    cohort_number: cohort.number,
    deadline: cohort.round2_deadline,
    open: Boolean(isOpen(mentee, cohort, now)),
    documents,
  };
}

const documentPath = (doc, cohortNumber) => path.join(round2Dir(), String(cohortNumber), doc.stored_name);

/** Throws (404 / 409) unless this link may upload now: checked before the request body is read. */
async function assertCanUpload(models, token, now = new Date()) {
  const { mentee, cohort } = await findByToken(models, token);
  if (!isOpen(mentee, cohort, now)) throw new CohortError(409, 'Round 2 is closed');
}

/** Deletes a mentee's Round 2 files and rows (used when an admin deletes the mentee). */
async function deleteMenteeDocuments(models, mentee) {
  const docs = await models.Round2Document.findAll({ where: { mentee_id: mentee.id } });
  if (!docs.length) return;
  const cohort = await models.Cohort.findByPk(mentee.cohort_id);
  await models.Round2Document.destroy({ where: { mentee_id: mentee.id } });
  if (!cohort) return;
  for (const doc of docs) {
    await fs.promises.rm(documentPath(doc, cohort.number), { force: true }).catch((err) => console.error('Could not delete Round 2 file:', err.message));
  }
}

async function saveDocument(models, { token, kind, buffer, originalName }, now = new Date()) {
  if (!KINDS.includes(kind)) throw new CohortError(404, 'Not found');
  const { mentee, cohort } = await findByToken(models, token);
  if (!isOpen(mentee, cohort, now)) throw new CohortError(409, 'Round 2 is closed');
  if (!buffer || !buffer.length) throw new CohortError(400, 'Choose a file to upload');
  if (buffer.length > MAX_BYTES) throw new CohortError(400, 'Files must be 5 MB or smaller');
  const mime = detectType(buffer, originalName);
  if (!mime) throw new CohortError(400, 'Upload a PDF or Word document');

  await assertDiskRoom(round2Dir(), buffer.length);
  const dir = path.join(round2Dir(), String(cohort.number));
  await fs.promises.mkdir(dir, { recursive: true });
  const storedName = `${crypto.randomUUID()}${extensionFor(mime)}`;
  await fs.promises.writeFile(path.join(dir, storedName), buffer);

  const safeOriginal = path.basename(String(originalName).replace(/\\/g, '/')).slice(0, 255);
  const existing = await models.Round2Document.findOne({ where: { mentee_id: mentee.id, kind } });
  if (existing) {
    const oldName = existing.stored_name;
    await existing.update({ stored_name: storedName, original_name: safeOriginal, mime, size: buffer.length });
    await fs.promises.rm(path.join(dir, oldName), { force: true });
  } else {
    await models.Round2Document.create({ mentee_id: mentee.id, kind, stored_name: storedName, original_name: safeOriginal, mime, size: buffer.length });
  }

  const kinds = new Set((await models.Round2Document.findAll({ where: { mentee_id: mentee.id }, attributes: ['kind'], raw: true })).map((d) => d.kind));
  if (mentee.stage === 'shortlisted' && KINDS.every((k) => kinds.has(k))) await mentee.update({ stage: 'documents_submitted' });
  return { kind, original_name: safeOriginal };
}

module.exports = { KINDS, MAX_BYTES, round2Dir, detectType, round2Status, assertCanUpload, saveDocument, documentPath, deleteMenteeDocuments };
