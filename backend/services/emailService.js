// backend/services/emailService.js
const nodemailer = require('nodemailer');
const crypto = require('crypto');
const { getPortalUrl } = require('../config/hosts');

// Create email transporter
const transporter = nodemailer.createTransport({
  // One kept-open connection: bulk sends (shortlist, outcomes) don't reconnect per email
  pool: true,
  maxConnections: 2,
  host: process.env.EMAIL_HOST || 'mail.guidingstarszm.com',
  port: 587,
  secure: false,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASSWORD,
  },
  tls: {
    rejectUnauthorized: false
  }
});

// Verify transporter at startup (not in tests: no network calls there)
if (process.env.NODE_ENV !== 'test') {
  transporter.verify((err) => {
    if (err) {
      console.warn('⚠️  Email transporter not ready:', err.message);
      console.warn('   Emails will not send until EMAIL_HOST, EMAIL_USER and EMAIL_PASSWORD are configured in .env');
    } else {
      console.log('✅ Email transporter is ready');
    }
  });
}

// Generate activation token
const generateVerificationToken = () => {
  return crypto.randomBytes(32).toString('hex');
};

// Send welcome email with activation link
const sendWelcomeEmail = async (menteeEmail, menteeName, activationToken) => {
  if (!menteeEmail || menteeEmail.trim() === '') {
    return { success: false, error: 'No email address provided' };
  }

  const activationLink = `${getPortalUrl()}/mentee/set-password/${activationToken}`;

  const mailOptions = {
    from: process.env.EMAIL_USER,
    to: menteeEmail,
    subject: 'Welcome to Guiding Stars - Set Your Password',
    html: `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9; }
          .header { background-color: #666565; color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0; }
          .content { background-color: white; padding: 30px; border-radius: 0 0 8px 8px; }
          .button { display: inline-block; padding: 15px 30px; background: linear-gradient(135deg, #FF9148, #E8722E); color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; font-weight: bold; }
          .footer { text-align: center; margin-top: 20px; color: #7f8c8d; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header" style="background-color: #666565; color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
            <img src="https://guidingstarszm.com/img/HORIZONTAL.png" alt="Guiding Stars" width="200" style="width:200px;max-width:100%;height:auto;margin:0 auto 10px;display:block;">
            <h1 style="margin: 0;">Welcome to Guiding Stars!</h1>
          </div>
          <div class="content">
            <h2>Congratulations, ${menteeName}!</h2>
            <p>We are excited to inform you that your application to the Guiding Stars Mentorship Program has been <strong>approved</strong>!</p>
            <p>To complete your account setup, please set a password by clicking the button below:</p>
            <div style="text-align: center;">
              <a href="${activationLink}" class="button">Set My Password</a>
            </div>
            <p><strong>This activation link will expire in 7 days.</strong> If it runs out, use "Forgot password" on the mentee login page and we will send you a new one.</p>
            <p>Once you set your password, you will be able to:</p>
            <ul>
              <li>✓ Access your mentee dashboard</li>
              <li>✓ View your mentor profile</li>
              <li>✓ Track your progress</li>
              <li>✓ Access program resources</li>
              <li>✓ Communicate with your mentor</li>
            </ul>
            <p>If you have any questions, feel free to reach out to us at <strong>info@guidingstarszm.com</strong></p>
            <p>Best regards,<br><strong>The Guiding Stars Team</strong></p>
          </div>
          <div class="footer">
            <p>This is an automated message. Please do not reply to this email.</p>
            <p>&copy; 2026 Guiding Stars. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log('Welcome email sent to:', menteeEmail);
    return { success: true };
  } catch (error) {
    console.error('Error sending welcome email:', error.message);
    return { success: false, error: error.message };
  }
};

// Send rejection email
const sendRejectionEmail = async (menteeEmail, menteeName) => {
  if (!menteeEmail || menteeEmail.trim() === '') {
    return { success: false, error: 'No email address provided' };
  }

  const mailOptions = {
    from: process.env.EMAIL_USER,
    to: menteeEmail,
    subject: 'Guiding Stars Application Update',
    html: `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9; }
          .header { background-color: #2c3e50; color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0; }
          .content { background-color: white; padding: 30px; border-radius: 0 0 8px 8px; }
          .footer { text-align: center; margin-top: 20px; color: #7f8c8d; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header"><h1>Guiding Stars Application Update</h1></div>
          <div class="content">
            <h2>Dear ${menteeName},</h2>
            <p>Thank you for your interest in the Guiding Stars Mentorship Program.</p>
            <p>After careful consideration, we regret to inform you that we are unable to accept your application at this time.</p>
            <p>We encourage you to apply again in the future. We wish you all the best in your endeavors.</p>
            <p>Best regards,<br><strong>The Guiding Stars Team</strong></p>
          </div>
          <div class="footer">
            <p>This is an automated message. Please do not reply to this email.</p>
            <p>&copy; 2026 Guiding Stars. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log('Rejection email sent to:', menteeEmail);
    return { success: true };
  } catch (error) {
    console.error('Error sending rejection email:', error.message);
    return { success: false, error: error.message };
  }
};

/** "Monday 1 February 2027, 23:59 (Zambia time)" */
const formatZambiaTime = (date) => `${new Date(date).toLocaleString('en-GB', {
  timeZone: 'Africa/Lusaka', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
})} (Zambia time)`;

/** Round 2 invitation: private link to upload a CV and personal statement before the deadline. */
const sendShortlistEmail = async (email, firstName, link, deadline) => sendEmail(
  email,
  'Guiding Stars – you have been shortlisted: upload your CV and personal statement',
  `
  <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9;">
    <div style="background-color: #666565; color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
      <img src="https://guidingstarszm.com/img/HORIZONTAL.png" alt="Guiding Stars" width="200" style="width:200px;max-width:100%;height:auto;margin:0 auto 10px;display:block;">
      <h1 style="margin: 0;">You've been shortlisted</h1>
    </div>
    <div style="background-color: white; padding: 30px; border-radius: 0 0 8px 8px;">
      <p>Dear ${escapeHtml(firstName)},</p>
      <p>Thank you for your interest in the Guiding Stars Mentorship Programme. We are pleased to tell you that you have been <strong>shortlisted for Round 2</strong>.</p>
      <p>Please upload your <strong>CV</strong> and a <strong>personal statement</strong> (PDF or Word, up to 5 MB each) using your private link:</p>
      <div style="text-align: center;">
        <a href="${link}" style="display: inline-block; padding: 15px 30px; background: linear-gradient(135deg, #FF9148, #E8722E); color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; font-weight: bold;">Upload my documents</a>
      </div>
      <p><strong>Deadline: ${formatZambiaTime(deadline)}.</strong> Only applicants who submit both documents on time will be considered for an interview.</p>
      <p>This link is personal to you; please don't share it. You can replace a file as many times as you like before the deadline.</p>
      <p>Best regards,<br><strong>The Guiding Stars Team</strong></p>
    </div>
  </div>
  `,
);

// Generic send email
/** `extra` adds nodemailer options, e.g. { icalEvent: { method, content } } for calendar invites. */
const sendEmail = async (to, subject, htmlBody, extra = {}) => {
  try {
    if (!to || !subject || !htmlBody) {
      return { success: false, error: 'Missing required parameters: to, subject, htmlBody' };
    }
    const mailOptions = {
      from: process.env.EMAIL_USER,
      to,
      subject,
      html: htmlBody,
      replyTo: 'info@guidingstarszm.com',
      ...extra,
    };
    await transporter.sendMail(mailOptions);
    console.log('Email sent to:', to);
    return { success: true };
  } catch (error) {
    console.error('Error sending email:', error.message);
    return { success: false, error: error.message };
  }
};

const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const matchEmailHtml = ({ recipientName, partnerName, partnerRole, partnerEmail, details, portalLink, heading = "You've Been Matched!", intro, nextSteps = 'Log in to your portal to see your pairing and start a conversation through the built-in messages.' }) => `
  <!DOCTYPE html>
  <html>
  <head>
    <style>
      body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
      .container { max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9; }
      .header { background-color: #666565; color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0; }
      .content { background-color: white; padding: 30px; border-radius: 0 0 8px 8px; }
      .details-box { background-color: #f0f0f0; border-left: 4px solid #FF9148; padding: 15px; margin: 20px 0; border-radius: 4px; }
      .button { display: inline-block; padding: 15px 30px; background: linear-gradient(135deg, #FF9148, #E8722E); color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; font-weight: bold; }
      .footer { text-align: center; margin-top: 20px; color: #7f8c8d; font-size: 12px; }
    </style>
  </head>
  <body>
    <div class="container">
      <div class="header" style="background-color: #666565; color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
        <img src="https://guidingstarszm.com/img/HORIZONTAL.png" alt="Guiding Stars" width="200" style="width:200px;max-width:100%;height:auto;margin:0 auto 10px;display:block;">
        <h1 style="margin: 0;">${heading}</h1>
      </div>
      <div class="content">
        <h2>Hello ${escapeHtml(recipientName)},</h2>
        <p>${intro || `Great news! You have been paired with your ${partnerRole} in the Guiding Stars Mentorship Program.`}</p>
        <div class="details-box">
          <p><strong>Your ${partnerRole}:</strong> ${escapeHtml(partnerName)}</p>
          <p><strong>Email:</strong> ${escapeHtml(partnerEmail)}</p>
          ${details}
        </div>
        <p>${nextSteps}</p>
        <div style="text-align: center;">
          <a href="${portalLink}" class="button">Go to My Portal</a>
        </div>
        <p>If you have any questions, feel free to reach out to us at <strong>info@guidingstarszm.com</strong></p>
        <p>Best regards,<br><strong>The Guiding Stars Team</strong></p>
      </div>
      <div class="footer">
        <p>This is an automated message. Please do not reply to this email.</p>
        <p>&copy; ${new Date().getFullYear()} Guiding Stars. All rights reserved.</p>
      </div>
    </div>
  </body>
  </html>
`;

// Notify both mentor and mentee that they have been paired.
// Never throws; returns the result for each side.
const sendMatchNotificationEmails = async ({ mentor, mentee }) => {
  const portalUrl = getPortalUrl();
  const mentorName = `${mentor.first_name} ${mentor.last_name}`;
  const menteeName = `${mentee.first_name} ${mentee.last_name}`;

  const toMentor = sendEmail(
    mentor.email,
    `You've been matched with your mentee, ${menteeName}`,
    matchEmailHtml({
      recipientName: mentor.first_name,
      partnerName: menteeName,
      partnerRole: 'mentee',
      partnerEmail: mentee.email,
      details: mentee.goals ? `<p><strong>Goals:</strong> ${escapeHtml(mentee.goals)}</p>` : '',
      portalLink: `${portalUrl}/mentor/login`,
    })
  );

  const toMentee = sendEmail(
    mentee.email,
    `You've been matched with your mentor, ${mentorName}`,
    matchEmailHtml({
      recipientName: mentee.first_name,
      partnerName: mentorName,
      partnerRole: 'mentor',
      partnerEmail: mentor.email,
      details: mentor.expertise_areas ? `<p><strong>Expertise:</strong> ${escapeHtml(mentor.expertise_areas)}</p>` : '',
      portalLink: `${portalUrl}/mentee/login`,
    })
  );

  const [mentorResult, menteeResult] = await Promise.all([toMentor, toMentee]);
  return { mentor: mentorResult, mentee: menteeResult };
};

// Tell a supervisor and a mentee that the supervisor now looks after the mentee.
// Never throws; returns the result for each side.
const sendSupervisorPairingEmails = async ({ supervisor, mentee }) => {
  const portalUrl = getPortalUrl();
  const supervisorName = `${supervisor.first_name} ${supervisor.last_name}`;
  const menteeName = `${mentee.first_name} ${mentee.last_name}`;
  // Same labels the admin pages use
  const typeLabel = { student: 'Student', graduand: 'Graduand/Graduate', emerging_professional: 'Emerging Professional' }[mentee.applicant_status];

  const toSupervisor = sendEmail(
    supervisor.email,
    `You are now supervising ${menteeName}`,
    matchEmailHtml({
      heading: 'A New Mentee to Supervise',
      intro: 'You have been assigned a new mentee to look after in the Guiding Stars Mentorship Program.',
      recipientName: supervisor.first_name,
      partnerName: menteeName,
      partnerRole: 'mentee',
      partnerEmail: mentee.email,
      details: typeLabel ? `<p><strong>Type:</strong> ${typeLabel}</p>` : '',
      nextSteps: 'Log in to your portal to see their progress and challenge work, and to send reports to the team.',
      portalLink: `${portalUrl}/supervisor/login`,
    })
  );

  const toMentee = sendEmail(
    mentee.email,
    `Meet your supervisor, ${supervisorName}`,
    matchEmailHtml({
      heading: 'Meet Your Supervisor',
      intro: 'You have been assigned a supervisor in the Guiding Stars Mentorship Program. Your supervisor follows your progress and challenge work and supports you through the programme.',
      recipientName: mentee.first_name,
      partnerName: supervisorName,
      partnerRole: 'supervisor',
      partnerEmail: supervisor.email,
      details: '',
      nextSteps: 'If you have questions about your progress, you can contact your supervisor by email.',
      portalLink: `${portalUrl}/mentee/login`,
    })
  );

  const [supervisorResult, menteeResult] = await Promise.all([toSupervisor, toMentee]);
  return { supervisor: supervisorResult, mentee: menteeResult };
};

// Send a password reset link (admins, mentors and mentees)
const sendPasswordResetEmail = async (email, name, resetLink) => sendEmail(
  email,
  'Reset your Guiding Stars password',
  `
  <!DOCTYPE html>
  <html>
  <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
    <div style="max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9;">
      <div style="background-color: #666565; color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
        <img src="https://guidingstarszm.com/img/HORIZONTAL.png" alt="Guiding Stars" width="200" style="width:200px;max-width:100%;height:auto;margin:0 auto 10px;display:block;">
        <h1 style="margin: 0;">Reset Your Password</h1>
      </div>
      <div style="background-color: white; padding: 30px; border-radius: 0 0 8px 8px;">
        <h2>Hello ${escapeHtml(name || 'there')},</h2>
        <p>We received a request to reset the password for your Guiding Stars account.</p>
        <div style="text-align: center;">
          <a href="${resetLink}" style="display: inline-block; padding: 15px 30px; background: linear-gradient(135deg, #FF9148, #E8722E); color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; font-weight: bold;">Reset My Password</a>
        </div>
        <p><strong>This link will expire in 1 hour</strong> and can only be used once.</p>
        <p>If you did not request a password reset, you can safely ignore this email; your password will not change.</p>
        <p>If you have any questions, feel free to reach out to us at <strong>info@guidingstarszm.com</strong></p>
        <p>Best regards,<br><strong>The Guiding Stars Team</strong></p>
      </div>
      <div style="text-align: center; margin-top: 20px; color: #7f8c8d; font-size: 12px;">
        <p>This is an automated message. Please do not reply to this email.</p>
        <p>&copy; ${new Date().getFullYear()} Guiding Stars. All rights reserved.</p>
      </div>
    </div>
  </body>
  </html>
  `
);

// Welcome a new supervisor with a link to choose their password (7 days)
const sendSupervisorWelcomeEmail = async (email, name, link) => sendEmail(
  email,
  'Your Guiding Stars supervisor account',
  `
  <!DOCTYPE html>
  <html>
  <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
    <div style="max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9;">
      <div style="background-color: #666565; color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
        <img src="https://guidingstarszm.com/img/HORIZONTAL.png" alt="Guiding Stars" width="200" style="width:200px;max-width:100%;height:auto;margin:0 auto 10px;display:block;">
        <h1 style="margin: 0;">Welcome, Supervisor</h1>
      </div>
      <div style="background-color: white; padding: 30px; border-radius: 0 0 8px 8px;">
        <h2>Hello ${escapeHtml(name || 'there')},</h2>
        <p>You have been added as a supervisor at Guiding Stars. In the portal you will see the mentees you look after, check their challenge work and send reports to the team.</p>
        <p>Choose your password to get started:</p>
        <div style="text-align: center;">
          <a href="${link}" style="display: inline-block; padding: 15px 30px; background: linear-gradient(135deg, #FF9148, #E8722E); color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; font-weight: bold;">Choose My Password</a>
        </div>
        <p><strong>This link expires in 7 days</strong> and can only be used once. After that, use "Forgot password" on the supervisor login page.</p>
        <p>Best regards,<br><strong>The Guiding Stars Team</strong></p>
      </div>
      <div style="text-align: center; margin-top: 20px; color: #7f8c8d; font-size: 12px;">
        <p>This is an automated message. Please do not reply to this email.</p>
        <p>&copy; ${new Date().getFullYear()} Guiding Stars. All rights reserved.</p>
      </div>
    </div>
  </body>
  </html>
  `
);

// Welcome a mentor added by an admin with a link to choose their password (7 days)
const sendMentorWelcomeEmail = async (email, name, link) => sendEmail(
  email,
  'Your Guiding Stars mentor account',
  `
  <!DOCTYPE html>
  <html>
  <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
    <div style="max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9;">
      <div style="background-color: #666565; color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
        <img src="https://guidingstarszm.com/img/HORIZONTAL.png" alt="Guiding Stars" width="200" style="width:200px;max-width:100%;height:auto;margin:0 auto 10px;display:block;">
        <h1 style="margin: 0;">Welcome, Mentor</h1>
      </div>
      <div style="background-color: white; padding: 30px; border-radius: 0 0 8px 8px;">
        <h2>Hello ${escapeHtml(name || 'there')},</h2>
        <p>You have been added as a mentor at Guiding Stars. In the portal you will see your mentees, grade their challenge work, keep progress notes and share documents.</p>
        <p>Choose your password to get started:</p>
        <div style="text-align: center;">
          <a href="${link}" style="display: inline-block; padding: 15px 30px; background: linear-gradient(135deg, #FF9148, #E8722E); color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; font-weight: bold;">Choose My Password</a>
        </div>
        <p><strong>This link expires in 7 days</strong> and can only be used once. After that, use "Forgot password" on the mentor login page.</p>
        <p>Best regards,<br><strong>The Guiding Stars Team</strong></p>
      </div>
      <div style="text-align: center; margin-top: 20px; color: #7f8c8d; font-size: 12px;">
        <p>This is an automated message. Please do not reply to this email.</p>
        <p>&copy; ${new Date().getFullYear()} Guiding Stars. All rights reserved.</p>
      </div>
    </div>
  </body>
  </html>
  `
);

module.exports = {
  sendSupervisorPairingEmails,
  sendMentorWelcomeEmail,
  sendSupervisorWelcomeEmail,
  sendShortlistEmail,
  formatZambiaTime,
  escapeHtml,
  sendPasswordResetEmail,
  sendWelcomeEmail,
  sendRejectionEmail,
  sendEmail,
  sendMatchNotificationEmails,
  generateVerificationToken
};
