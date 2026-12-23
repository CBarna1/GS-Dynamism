// backend/routes/progress.js
// Progress notes. Who may do what is decided in lib/progress.js.
const express = require('express');
const { authMiddleware, adminOnly, requireRole } = require('../middleware/auth');
const models = require('../models/index');
const progress = require('../lib/progress');
const { handle } = require('../lib/routeHelpers');

const router = express.Router();
const writers = requireRole('admin', 'mentor');

// GET /api/progress - all notes (admin)
router.get('/', authMiddleware, adminOnly, handle(() => progress.listAll(models)));

// GET /api/progress/mentee/:menteeId - one mentee's notes (admin, their mentor, their supervisor, the mentee)
router.get('/mentee/:menteeId', authMiddleware, handle(async (req) => {
  await progress.assertCanRead(models, req.user, req.params.menteeId);
  return progress.listForMentee(models, Number(req.params.menteeId));
}));

// POST /api/progress - add a note (admin picks the mentor; a mentor writes as themselves)
router.post('/', authMiddleware, writers, handle((req) => progress.addEntry(models, req.user, req.body || {}), 201));

// PUT /api/progress/:id - edit a note (admin, or the mentor who wrote it)
router.put('/:id', authMiddleware, writers, handle((req) => progress.updateEntry(models, req.user, req.params.id, req.body || {})));

// DELETE /api/progress/:id - delete a note (admin, or the mentor who wrote it)
router.delete('/:id', authMiddleware, writers, handle((req) => progress.deleteEntry(models, req.user, req.params.id)));

module.exports = router;
