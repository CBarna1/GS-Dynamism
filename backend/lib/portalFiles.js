/**
 * Files uploaded in the portal (challenge submissions, documents). Stored outside
 * public/ under PORTAL_FILES_DIR/<cohort number or "none">/<random name>, served only
 * through routes that check who may read them. A cohort's folder is deleted when it ends.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { CohortError } = require('./cohortService');
const { assertDiskRoom } = require('./storage');

const MAX_BYTES = 10 * 1024 * 1024;
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0]);
const TYPES = {
  '.pdf': { mime: 'application/pdf', magic: Buffer.from('%PDF') },
  '.docx': { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: ZIP },
  '.doc': { mime: 'application/msword', magic: OLE },
  '.pptx': { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', magic: ZIP },
  '.ppt': { mime: 'application/vnd.ms-powerpoint', magic: OLE },
  '.xlsx': { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', magic: ZIP },
  '.xls': { mime: 'application/vnd.ms-excel', magic: OLE },
  '.png': { mime: 'image/png', magic: Buffer.from([0x89, 0x50, 0x4e, 0x47]) },
  '.jpg': { mime: 'image/jpeg', magic: Buffer.from([0xff, 0xd8, 0xff]) },
  '.jpeg': { mime: 'image/jpeg', magic: Buffer.from([0xff, 0xd8, 0xff]) },
};
const ALLOWED_TEXT = 'PDF, Word, PowerPoint, Excel, PNG or JPG';
const SIZE_TEXT = 'Files must be 10 MB or smaller';

const portalFilesDir = () => process.env.PORTAL_FILES_DIR || path.join(__dirname, '..', 'private', 'portal');
const folderFor = (cohortNumber) => (cohortNumber == null ? 'none' : String(cohortNumber));

/** { ext, mime } when the extension and the first bytes agree, else null. */
function detectFileType(buffer, originalName) {
  const ext = path.extname(String(originalName || '')).toLowerCase();
  const type = TYPES[ext];
  if (!type || !buffer || buffer.length < type.magic.length) return null;
  return buffer.subarray(0, type.magic.length).equals(type.magic) ? { ext, mime: type.mime } : null;
}

/** Checks and writes an upload; returns the columns to store with it. */
async function storeFile({ buffer, originalName, cohortNumber }) {
  if (!buffer || !buffer.length) throw new CohortError(400, 'Choose a file to upload');
  if (buffer.length > MAX_BYTES) throw new CohortError(400, SIZE_TEXT);
  const type = detectFileType(buffer, originalName);
  if (!type) throw new CohortError(400, `Upload a ${ALLOWED_TEXT} file`);
  await assertDiskRoom(portalFilesDir(), buffer.length);
  const dir = path.join(portalFilesDir(), folderFor(cohortNumber));
  await fs.promises.mkdir(dir, { recursive: true });
  const storedName = `${crypto.randomUUID()}${type.ext}`;
  await fs.promises.writeFile(path.join(dir, storedName), buffer);
  return {
    stored_name: storedName,
    original_name: path.basename(String(originalName).replace(/\\/g, '/')).slice(0, 255),
    mime: type.mime,
    size: buffer.length,
  };
}

const filePath = (storedName, cohortNumber) => path.join(portalFilesDir(), folderFor(cohortNumber), path.basename(storedName));

/** Deletes a stored file; a failure is logged, never thrown. */
async function removeFile(storedName, cohortNumber) {
  if (!storedName) return;
  await fs.promises.rm(filePath(storedName, cohortNumber), { force: true })
    .catch((err) => console.error('Could not delete portal file:', err.message));
}

/** Sends a stored file as a download, or 404 if it is gone. */
function sendStoredFile(res, { storedName, cohortNumber, originalName, mime }) {
  const file = filePath(storedName, cohortNumber);
  if (!storedName || !fs.existsSync(file)) return res.status(404).json({ success: false, message: 'File not found' });
  res.setHeader('Content-Type', mime || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${String(originalName || 'file').replace(/["\\\r\n]/g, '_')}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Resolves once the file is sent, so a route wrapper does not answer first
  return new Promise((resolve, reject) => res.sendFile(file, (err) => (err ? reject(err) : resolve())));
}

module.exports = { MAX_BYTES, SIZE_TEXT, portalFilesDir, detectFileType, storeFile, filePath, removeFile, sendStoredFile, folderFor };
