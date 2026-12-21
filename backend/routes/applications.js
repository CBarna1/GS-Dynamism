/** Admin: Round 2 applications per cohort (/api/applications). */
const express = require('express');
const fs = require('fs');
const models = require('../models');
const { authMiddleware, adminOnly } = require('../middleware/auth');
const { getSiteUrl } = require('../config/hosts');
const emailService = require('../services/emailService');
const { CohortError, findCohort } = require('../lib/cohortService');
const stages = require('../lib/applicationStages');
const { sendOutcomes } = require('../lib/outcomes');
const { documentPath } = require('../lib/round2');
const panelists = require('../lib/panelists');
const { scheduleInterview } = require('../lib/interviews');

const router = express.Router();
/** Emails per request: keeps each request well inside nginx's 60 s limit; the page sends batches in turn. */
const BATCH = 10;
const batchOf = (ids) => {
  if (Array.isArray(ids) && ids.length > BATCH) throw new CohortError(400, `Select at most ${BATCH} applicants at a time`);
  return ids;
};
const admin = [authMiddleware, adminOnly];

const handle = (fn) => async (req, res) => {
  try {
    const data = await fn(req, res);
    if (!res.headersSent) res.json({ success: true, data });
  } catch (err) {
    if (err instanceof CohortError) return res.status(err.status).json({ success: false, message: err.message });
    console.error('Applications error:', err);
    return res.status(500).json({ success: false, message: 'Something went wrong' });
  }
};

/** Emails each newly issued upload link; returns who could not be emailed. */
async function emailLinks(issued) {
  const failed = [];
  for (const { mentee, token } of issued) {
    const cohort = await findCohort(models, mentee.cohort_id);
    const result = await emailService.sendShortlistEmail(mentee.email, mentee.first_name, `${getSiteUrl()}/round-2/${token}`, cohort.round2_deadline);
    if (!result?.success) failed.push({ id: mentee.id, name: `${mentee.first_name} ${mentee.last_name}` });
  }
  return { shortlisted: issued.length, failed };
}

router.get('/', admin, handle((req) => stages.listApplications(models, req.query.cohort_id)));

// Interview panelists (declared before the /:id routes)
router.get('/panelists', admin, handle(() => panelists.listPanelists(models)));
router.post('/panelists', admin, handle(async (req) => {
  const p = await panelists.addPanelist(models, req.body);
  return { id: p.id, name: p.name, email: p.email };
}));
router.put('/panelists/:id', admin, handle(async (req) => {
  const p = await panelists.updatePanelist(models, Number(req.params.id), req.body);
  return { id: p.id, name: p.name, email: p.email };
}));
router.delete('/panelists/:id', admin, handle((req) => panelists.removePanelist(models, Number(req.params.id))));

/** Schedules or edits one applicant's interview (one per request: emails stay inside the proxy timeout). */
router.post('/:id/interview', admin, handle(async (req) => {
  const { interview, failed } = await scheduleInterview(models, {
    menteeId: req.params.id,
    startsAt: req.body?.starts_at,
    minutes: req.body?.duration_minutes ?? 45,
    meetingLink: req.body?.meeting_link,
    panelistIds: req.body?.panelist_ids,
  });
  return { interview: { id: interview.id, starts_at: interview.starts_at }, failed };
}));

router.post('/shortlist', admin, handle(async (req) =>
  emailLinks(await stages.shortlist(models, { menteeIds: batchOf(req.body?.mentee_ids) }))));

router.post('/resend-link', admin, handle(async (req) =>
  emailLinks(await stages.shortlist(models, { menteeIds: batchOf(req.body?.mentee_ids), regenerate: true }))));

router.post('/decide', admin, handle((req) =>
  stages.decide(models, { menteeIds: batchOf(req.body?.mentee_ids), outcome: req.body?.outcome })));

router.post('/send-outcomes', admin, handle(async (req) => {
  const cohort = await findCohort(models, req.body?.cohort_id);
  const skip = Array.isArray(req.body?.skip_ids) ? req.body.skip_ids.map(Number) : [];
  return sendOutcomes(models, cohort.id, { limit: BATCH, skipIds: skip });
}));

router.post('/:id/move-back', admin, handle((req) => stages.moveBack(models, { menteeId: req.params.id })));

/** Downloads a CV or personal statement (admins only), always as an attachment. */
router.get('/documents/:id', admin, handle(async (req, res) => {
  const doc = await models.Round2Document.findByPk(req.params.id);
  const mentee = doc && await models.Mentee.findByPk(doc.mentee_id);
  const cohort = mentee && await models.Cohort.findByPk(mentee.cohort_id);
  const file = cohort && documentPath(doc, cohort.number);
  if (!file || !fs.existsSync(file)) throw new CohortError(404, 'Document not found');
  const safeName = String(doc.original_name).replace(/[^A-Za-z0-9._ -]/g, '_');
  res.setHeader('Content-Type', doc.mime);
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  await new Promise((resolve, reject) => {
    fs.createReadStream(file).on('error', reject).on('end', resolve).pipe(res);
  });
}));

module.exports = router;
