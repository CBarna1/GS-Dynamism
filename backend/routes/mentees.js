const express = require('express');
const router = express.Router();
const { authMiddleware, adminOnly } = require('../middleware/auth');
const menteeController = require('../controllers/menteeController');
const models = require('../models');
const { resendWelcome } = require('../lib/approval');
const { handle } = require('../lib/routeHelpers');

// ==================== PUBLIC ROUTES ====================

// Submit application
router.post('/', menteeController.createMentee);

// ACTIVATE ACCOUNT (The only route you need for activation)
router.post('/verify/:token', menteeController.activateAccount);

// ==================== PROTECTED ADMIN ROUTES ====================

router.get('/', authMiddleware, adminOnly, menteeController.getAllMentees);
router.put('/cohort', authMiddleware, adminOnly, menteeController.assignCohort);
router.get('/:id', authMiddleware, adminOnly, menteeController.getMenteeById);
router.put('/:id', authMiddleware, adminOnly, menteeController.updateMentee);
router.delete('/:id', authMiddleware, adminOnly, menteeController.deleteMentee);
router.post('/:id/resend-welcome', authMiddleware, adminOnly, handle(async (req) => {
  const result = await resendWelcome(models, req.params.id);
  return result.success
    ? { email_sent: true }
    : { email_sent: false, email_warning: `The welcome email could not be sent: ${result.error || 'unknown error'}` };
}));

module.exports = router;