/** Portal documents: list, upload, download, delete (see lib/documents.js for who sees what). */
const express = require('express');
const models = require('../models');
const { authMiddleware, requireRole } = require('../middleware/auth');
const { CohortError } = require('../lib/cohortService');
const docs = require('../lib/documents');
const { sendStoredFile } = require('../lib/portalFiles');
const { handle, singleUpload, uploadedFile } = require('../lib/routeHelpers');

const storage = require('../lib/storage');
const router = express.Router();
router.use(authMiddleware);

// GET /api/documents/usage - a mentee's storage used and their limit, in bytes
router.get('/usage', requireRole('mentee'), handle(async (req) => ({
  used: await storage.menteeUsage(models, req.user.id),
  limit: storage.menteeLimitBytes(),
})));

router.get('/', handle((req) => docs.listDocuments(models, req.user, { cohortId: req.query.cohort_id })));

router.post('/', requireRole('admin', 'mentor', 'mentee'), singleUpload, handle(async (req) => {
  const doc = await docs.uploadDocument(models, req.user, {
    title: req.body?.title,
    menteeId: req.body?.mentee_id ? Number(req.body.mentee_id) : null,
    cohortId: req.body?.cohort_id,
    file: uploadedFile(req),
  });
  return { id: doc.id, title: doc.title };
}, 201));

router.get('/:id/file', handle(async (req, res) => {
  const doc = await docs.findVisible(models, req.user, req.params.id);
  if (!doc) throw new CohortError(404, 'File not found');
  return sendStoredFile(res, { storedName: doc.stored_name, cohortNumber: doc.file_folder === 'none' ? null : doc.file_folder, originalName: doc.original_name, mime: doc.mime });
}));

router.delete('/:id', handle((req) => docs.deleteDocument(models, req.user, req.params.id)));

module.exports = router;
