/** Shared bits for JSON routes that use CohortError for expected failures. */
const multer = require('multer');
const { CohortError } = require('./cohortService');
const { MAX_BYTES, SIZE_TEXT } = require('./portalFiles');

/** Wraps a handler: sends `{ success, data }`, maps CohortError / upload errors to their status. */
const handle = (fn, status = 200) => async (req, res) => {
  try {
    const data = await fn(req, res);
    if (!res.headersSent) res.status(status).json({ success: true, data });
  } catch (err) {
    if (res.headersSent) return;
    if (err instanceof CohortError) return res.status(err.status).json({ success: false, message: err.message });
    console.error('Route error:', err);
    res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
  }
};

/** One optional file field `file` plus text fields, held in memory (at most 10 MB). */
const singleUpload = (req, res, next) => {
  multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1, fields: 10, fieldSize: 64 * 1024 } })
    .single('file')(req, res, (err) => {
      if (!err) return next();
      const message = err.code === 'LIMIT_FILE_SIZE' ? SIZE_TEXT : 'Upload one file at a time';
      return res.status(400).json({ success: false, message });
    });
};

const uploadedFile = (req) => (req.file ? { buffer: req.file.buffer, originalName: req.file.originalname } : null);

module.exports = { handle, singleUpload, uploadedFile };
