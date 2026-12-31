/** Supervisors: admins manage accounts and assignments; supervisors see their mentees and report. */
const express = require('express');
const models = require('../models');
const emailService = require('../services/emailService');
const { authMiddleware, requireRole } = require('../middleware/auth');
const sv = require('../lib/supervisors');
const { handle } = require('../lib/routeHelpers');

const router = express.Router();
router.use(authMiddleware);
const admin = requireRole('admin');
const supervisor = requireRole('supervisor');

// ---- Supervisor ----
router.get('/me', supervisor, handle((req) => sv.supervisorDashboard(models, req.user.id)));
router.post('/me/reports', supervisor, handle((req) => sv.addReport(models, { supervisorId: req.user.id, body: req.body?.body }), 201));

// ---- Admin ----
router.get('/', admin, handle(async () => ({
  supervisors: await sv.listSupervisors(models),
  mentees: await sv.assignableMentees(models),
  min_mentees: sv.MIN_MENTEES,
  max_mentees: sv.MAX_MENTEES,
})));

router.post('/', admin, handle(async (req) => {
  const result = await sv.createSupervisor(models, req.body || {}, emailService);
  return {
    ...result.supervisor,
    email_sent: result.emailSent,
    ...(result.emailSent ? {} : { email_warning: `The welcome email could not be sent: ${result.emailError || 'unknown error'}` }),
  };
}, 201));

router.put('/assign', admin, handle((req) => sv.assignSupervisor(models, { menteeId: req.body?.mentee_id, supervisorId: req.body?.supervisor_id ?? null, notify: req.body?.notify === true }, emailService)));

router.delete('/:id', admin, handle((req) => sv.deleteSupervisor(models, req.params.id)));

module.exports = router;
