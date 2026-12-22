const express = require('express');
const models = require('../models');
const { authMiddleware, adminOnly } = require('../middleware/auth');
const svc = require('../lib/cohortService');
const { buildCohortExport } = require('../lib/cohortExport');
const { endCohort, cohortSummary, reopenCohort } = require('../lib/endCohort');

const router = express.Router();
const admin = [authMiddleware, adminOnly];

/** Wraps a handler: sends `{ success, data }`, maps CohortError to its status. */
const handle = (fn, status = 200) => async (req, res) => {
  try {
    const data = await fn(req, res);
    if (!res.headersSent) res.status(status).json({ success: true, data });
  } catch (err) {
    if (err instanceof svc.CohortError) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    console.error('Cohorts error:', err);
    res.status(500).json({ success: false, message: 'Something went wrong' });
  }
};

// Public: what the application page should show
router.get('/intake', handle(async () => {
  const { state, cohort } = await svc.currentIntake(models);
  if (!cohort) return { state };
  return { state, number: cohort.number, opens_at: cohort.applications_open_at, closes_at: cohort.applications_close_at };
}));

router.get('/', admin, handle(() => svc.listCohorts(models)));

/** Sends the board CSV as a file download. */
const sendExport = (cohortId) => async (req, res) => {
  const id = cohortId(req);
  if (id !== null) await svc.findCohort(models, id);
  const { filename, csv } = await buildCohortExport(models, id);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
};

router.get('/export.csv', admin, handle(sendExport(() => null)));
router.get('/:id/export.csv', admin, handle(sendExport((req) => Number(req.params.id))));

router.post('/open', admin, handle((req) =>
  svc.openApplications(models, { number: req.body.number, opensAt: req.body.opens_at, closesAt: req.body.closes_at }), 201));

router.post('/past', admin, handle((req) => svc.addPastCohort(models, { number: req.body.number }), 201));

router.put('/:id/dates', admin, handle((req) =>
  svc.updateDates(models, req.params.id, { opensAt: req.body.opens_at, closesAt: req.body.closes_at })));

router.post('/:id/close-now', admin, handle((req) => svc.closeNow(models, req.params.id)));

router.put('/:id/round2-deadline', admin, handle((req) => {
  const raw = req.body?.deadline;
  return svc.setRound2Deadline(models, req.params.id, raw === null || raw === '' ? null : new Date(raw));
}));

router.put('/:id/programme-start', admin, handle((req) => {
  const raw = req.body?.starts_on;
  return svc.setProgrammeStart(models, req.params.id, raw === null || raw === '' || raw === undefined ? null : raw);
}));

router.post('/:id/reopen', admin, handle((req) => reopenCohort(models, req.params.id)));

router.get('/:id/summary', admin, handle((req) => cohortSummary(models, req.params.id)));

router.post('/:id/end', admin, handle((req) =>
  endCohort(models, { cohortId: req.params.id, confirmNumber: req.body.confirm_number, adminId: req.user.id })));

module.exports = router;
