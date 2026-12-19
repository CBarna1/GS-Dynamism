/**
 * Interview reminders, 24 hours and 1 hour before. Every run reads what is due from the
 * database and records each reminder only after it was sent, so restarts and deploys
 * neither repeat nor lose reminders. A reminder whose window has passed (server down)
 * is skipped rather than sent late. Applicants accepted before their interview still get reminders.
 */
const { Op } = require('sequelize');
const emailService = require('../services/emailService');
const { interviewMessage } = require('./interviewEmails');

const H = 60 * 60 * 1000;
const KINDS = [
  { kind: '24h', message: 'reminder24', offset: 24 * H, window: 2 * H },
  { kind: '1h', message: 'reminder1', offset: H, window: 20 * 60 * 1000 },
];

async function runReminders(models, now = new Date(), { send } = {}) {
  const sendFn = send || emailService.sendEmail;
  const result = { sent: 0, failed: 0, skipped: 0 };
  const interviews = await models.Interview.findAll({
    where: { cancelled_at: null, starts_at: { [Op.gt]: now, [Op.lte]: new Date(now.getTime() + 24 * H) } },
    include: [
      { model: models.Mentee, as: 'Mentee', where: { stage: { [Op.in]: ['interview_scheduled', 'accepted'] }, anonymised_at: null } },
      { model: models.Panelist, as: 'Panel', through: { attributes: [] } },
    ],
  });

  for (const interview of interviews) {
    const mentee = interview.Mentee;
    const done = new Set((await models.InterviewReminder.findAll({ where: { interview_id: interview.id }, raw: true }))
      .map((r) => `${r.recipient}|${r.kind}`));
    const recipients = [
      { key: 'applicant', role: 'applicant', name: mentee.first_name, email: mentee.email },
      ...interview.Panel.map((p) => ({ key: `panelist:${p.id}`, role: 'panelist', name: p.name, email: p.email })),
    ];

    for (const { kind, message, offset, window } of KINDS) {
      const due = new Date(interview.starts_at).getTime() - offset;
      if (now.getTime() < due || new Date(interview.invited_at).getTime() > due) continue; // not yet, or booked after it was due
      const late = now.getTime() >= due + window;
      for (const r of recipients) {
        if (done.has(`${r.key}|${kind}`)) continue;
        if (late) { result.skipped += 1; continue; }
        const msg = interviewMessage({
          kind: message, role: r.role, recipientName: r.name, recipientEmail: r.email,
          applicantFirstName: mentee.first_name, applicantLastName: mentee.last_name, interview: interview.get({ plain: true }),
        });
        const out = await sendFn(r.email, msg.subject, msg.html, { icalEvent: msg.icalEvent });
        if (out?.success) {
          await models.InterviewReminder.create({ interview_id: interview.id, recipient: r.key, kind, sent_at: now });
          result.sent += 1;
        } else {
          console.error(`❌ Interview reminder (${kind}) failed for ${r.email}:`, out?.error);
          result.failed += 1;
        }
      }
    }
  }
  return result;
}

/** Runs now and then every `intervalMs` (default 5 minutes); never overlaps itself. Returns stop(). */
function startReminderJob(models, { intervalMs = 5 * 60 * 1000, run = runReminders } = {}) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const out = await run(models, new Date());
      if (out && (out.sent || out.failed || out.skipped)) console.log('⏰ Interview reminders:', out);
    } catch (err) {
      console.error('❌ Interview reminder run failed:', err.message);
    } finally {
      running = false;
    }
  };
  tick();
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { runReminders, startReminderJob };
