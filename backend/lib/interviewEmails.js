/**
 * Interview emails (pure: builds subject, HTML and calendar invite; sending is the caller's).
 * Panelists get the applicant's name, the time and the link: nothing else.
 */
const { buildIcs } = require('./ics');
const { formatZambiaTime, escapeHtml } = require('../services/emailService');

const uidFor = (interview) => `interview-${interview.id}@guidingstarszm.com`;

const layout = (heading, body) => `
  <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9;">
    <div style="background-color: #666565; color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
      <img src="https://guidingstarszm.com/img/HORIZONTAL.png" alt="Guiding Stars" width="200" style="width:200px;max-width:100%;height:auto;margin:0 auto 10px;display:block;">
      <h1 style="margin: 0;">${heading}</h1>
    </div>
    <div style="background-color: white; padding: 30px; border-radius: 0 0 8px 8px;">
      ${body}
      <p>Best regards,<br><strong>The Guiding Stars Team</strong></p>
    </div>
  </div>`;

const button = (link) => `
      <div style="text-align: center;">
        <a href="${escapeHtml(link)}" style="display: inline-block; padding: 15px 30px; background: linear-gradient(135deg, #FF9148, #E8722E); color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; font-weight: bold;">Join the interview</a>
      </div>
      <p style="font-size: 13px; color: #666;">Meeting link: ${escapeHtml(link)}</p>`;

function interviewMessage({ kind, role, recipientName, recipientEmail = '', applicantFirstName, applicantLastName, interview }) {
  const applicant = role === 'applicant';
  const fullName = escapeHtml(`${applicantFirstName} ${applicantLastName}`);
  const when = `<p><strong>${escapeHtml(formatZambiaTime(interview.starts_at))}</strong> · ${Number(interview.duration_minutes)} minutes</p>`;
  const hello = `<p>Dear ${escapeHtml(recipientName)},</p>`;
  const withWhom = applicant ? 'your Guiding Stars interview' : `the Guiding Stars interview with ${fullName}`;
  const cancel = kind === 'cancellation';

  const copy = {
    invitation: {
      subject: applicant ? 'Guiding Stars – you are invited to an interview' : `Guiding Stars interview with ${applicantFirstName} ${applicantLastName}`,
      heading: applicant ? "You're invited to an interview" : 'Interview panel invitation',
      intro: applicant
        ? '<p>Thank you for your documents. We would like to invite you to an interview for the Guiding Stars Mentorship Programme.</p>'
        : `<p>Thank you for joining the panel for an interview with <strong>${fullName}</strong>.</p>`,
    },
    update: {
      subject: applicant ? 'Guiding Stars – your interview has changed' : `Changed: interview with ${applicantFirstName} ${applicantLastName}`,
      heading: 'Interview changed',
      intro: `<p>The details of ${withWhom} have changed. Here are the new details:</p>`,
    },
    cancellation: {
      subject: applicant ? 'Guiding Stars – your interview has been cancelled' : `Cancelled: interview with ${applicantFirstName} ${applicantLastName}`,
      heading: 'Interview cancelled',
      intro: `<p>${applicant ? 'Your interview' : `The interview with <strong>${fullName}</strong>`} has been cancelled. We'll be in touch if anything changes.</p>`,
    },
    reminder24: {
      subject: applicant ? 'Reminder: your Guiding Stars interview is tomorrow' : `Reminder: interview with ${applicantFirstName} ${applicantLastName} tomorrow`,
      heading: 'Interview tomorrow',
      intro: `<p>A reminder about ${withWhom}:</p>`,
    },
    reminder1: {
      subject: applicant ? 'Reminder: your Guiding Stars interview starts in 1 hour' : `Reminder: interview with ${applicantFirstName} ${applicantLastName} in 1 hour`,
      heading: 'Interview in 1 hour',
      intro: `<p>A reminder that ${withWhom} starts in 1 hour:</p>`,
    },
  }[kind];
  if (!copy) throw new Error(`Unknown interview email: ${kind}`);

  const body = cancel
    ? `${hello}${copy.intro}`
    : `${hello}${copy.intro}${when}${button(interview.meeting_link)}<p>The calendar invite in this email adds it to your calendar.</p>`;

  return {
    subject: copy.subject,
    html: layout(copy.heading, body),
    icalEvent: {
      method: cancel ? 'CANCEL' : 'REQUEST',
      content: buildIcs({
        method: cancel ? 'CANCEL' : 'REQUEST',
        uid: uidFor(interview),
        sequence: interview.sequence,
        start: interview.starts_at,
        minutes: interview.duration_minutes,
        summary: `Guiding Stars interview — ${applicantFirstName}`,
        location: interview.meeting_link || '',
        description: interview.meeting_link ? `Join: ${interview.meeting_link}` : '',
        organizerEmail: process.env.EMAIL_USER || 'admissions@guidingstarszm.com',
        attendee: { name: recipientName, email: recipientEmail },
      }),
    },
  };
}

module.exports = { interviewMessage, uidFor };
