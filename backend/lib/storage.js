/**
 * Storage guardrails for uploads:
 *  - each mentee has one limit for all their files (challenge work + documents),
 *    MENTEE_STORAGE_MB (default 50);
 *  - no upload is written when the disk would drop below UPLOAD_MIN_FREE_MB free
 *    (default 2048), so a full disk can never take the site down.
 * Both are read on each call, so they can be changed in .env without code changes.
 */
const fs = require('fs');
const path = require('path');
const { Op } = require('sequelize');
const { CohortError } = require('./cohortService');

const MB = 1024 * 1024;
const menteeLimitBytes = () => Math.round(Number(process.env.MENTEE_STORAGE_MB || 50) * MB);
const minFreeBytes = () => Math.round(Number(process.env.UPLOAD_MIN_FREE_MB || 2048) * MB);

const formatMb = (bytes) => `${(bytes / MB).toFixed(bytes < 10 * MB ? 1 : 0)} MB`;

/** Free and total bytes on the disk holding `dir` (or its nearest existing parent). */
async function diskSpace(dir) {
  let target = path.resolve(dir);
  while (!fs.existsSync(target) && path.dirname(target) !== target) target = path.dirname(target);
  const s = await fs.promises.statfs(target);
  return { free: Number(s.bavail) * Number(s.bsize), total: Number(s.blocks) * Number(s.bsize) };
}

/** Throws 507 when writing `bytes` into `dir` would leave less than the minimum free. */
async function assertDiskRoom(dir, bytes) {
  const { free } = await diskSpace(dir);
  if (free - bytes < minFreeBytes()) {
    console.error(`Upload refused: only ${formatMb(free)} free on the disk`);
    throw new CohortError(507, 'Uploads are paused because the server is almost full. Please let the Guiding Stars team know.');
  }
}

const sumSize = async (model, where) => Number((await model.sum('size', { where })) || 0);

/** Bytes a mentee's files take: challenge work plus their own documents. */
async function menteeUsage(models, menteeId) {
  return (await sumSize(models.ChallengeSubmission, { mentee_id: menteeId, stored_name: { [Op.ne]: null } }))
    + (await sumSize(models.PortalDocument, { owner_role: 'mentee', owner_id: menteeId }));
}

/**
 * Throws 413 when adding `bytes` (after freeing `freed`, e.g. a file being replaced)
 * would take the mentee over their limit.
 */
async function assertMenteeRoom(models, menteeId, bytes, freed = 0) {
  const used = await menteeUsage(models, menteeId);
  const limit = menteeLimitBytes();
  if (used - freed + bytes > limit) {
    throw new CohortError(413, `This file would take you over your ${formatMb(limit)} storage limit (you have used ${formatMb(used)}). Delete documents you no longer need, or upload a smaller file.`);
  }
}

/** For admins: what uploads use, and the disk's free and total space. */
async function storageReport(models, dir) {
  const uploaded = (await sumSize(models.ChallengeSubmission, { stored_name: { [Op.ne]: null } }))
    + (await sumSize(models.PortalDocument, {}))
    + (await sumSize(models.Round2Document, {}));
  const { free, total } = await diskSpace(dir);
  const min = minFreeBytes();
  return {
    uploaded_bytes: uploaded,
    disk_free: free,
    disk_total: total,
    min_free_bytes: min,
    mentee_limit_bytes: menteeLimitBytes(),
    // Warn well before uploads stop
    low: free < min * 2,
  };
}

module.exports = { menteeLimitBytes, minFreeBytes, diskSpace, assertDiskRoom, menteeUsage, assertMenteeRoom, storageReport };
