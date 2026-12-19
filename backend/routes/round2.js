/** Public Round 2 upload link: /api/round2/:token (no account; the token is the key). */
const express = require('express');
const multer = require('multer');
const models = require('../models');
const { CohortError } = require('../lib/cohortService');
const { KINDS, MAX_BYTES, round2Status, assertCanUpload, saveDocument } = require('../lib/round2');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1, fields: 0, parts: 1 } });

const fail = (res, err) => {
  if (err instanceof CohortError) return res.status(err.status).json({ success: false, message: err.message });
  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'Files must be 5 MB or smaller' : 'Upload one file at a time';
    return res.status(400).json({ success: false, message });
  }
  console.error('Round 2 error:', err);
  return res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
};

router.get('/:token', async (req, res) => {
  try {
    res.json({ success: true, data: await round2Status(models, req.params.token) });
  } catch (err) {
    fail(res, err);
  }
});

router.post('/:token/:kind', (req, res, next) => {
  if (!KINDS.includes(req.params.kind)) return res.status(404).json({ success: false, message: 'Not found' });
  // A made-up or closed link is refused before any of the file is held in memory
  // (Node discards the unread body as it arrives; nothing is kept in memory)
  return assertCanUpload(models, req.params.token).then(() => next(), (err) => fail(res, err));
}, (req, res) => {
  upload.single('file')(req, res, async (uploadErr) => {
    if (uploadErr) return fail(res, uploadErr);
    try {
      const data = await saveDocument(models, {
        token: req.params.token,
        kind: req.params.kind,
        buffer: req.file?.buffer,
        originalName: req.file?.originalname,
      });
      return res.json({ success: true, data });
    } catch (err) {
      return fail(res, err);
    }
  });
});

module.exports = router;
