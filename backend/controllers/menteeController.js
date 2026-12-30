const models = require('../models/index');
const { Mentee, Mentor, User } = models;
const { registerApplication } = require('../lib/applications');
const { CohortError } = require('../lib/cohortService');
const { assignCohort, listMenteesForAdmin, editableFields } = require('../lib/menteeCohorts');
const { isMenteeType } = require('../lib/menteeTypes');
const { deleteMenteeSubmissions } = require('../lib/challenges');
const { deleteMenteeDocumentsInPortal } = require('../lib/documents');

/** PUT /api/mentees/cohort  { mentee_ids, cohort_id }: bulk-assign mentees to a cohort. */
exports.assignCohort = async (req, res) => {
  try {
    const result = await assignCohort(models, { menteeIds: req.body.mentee_ids, cohortId: req.body.cohort_id });
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof CohortError) return res.status(error.status).json({ success: false, message: error.message });
    console.error('Assign cohort error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const emailService = require('../services/emailService');
const { approveMentee } = require('../lib/approval');
const { deleteMenteeDocuments } = require('../lib/round2');
const { verifyCaptcha } = require('../utils/captcha');
const { validateApplication } = require('../lib/applicationForm');

// Helper for token generation

/**
 * GET ALL MENTEES (Admin)
 */
exports.getAllMentees = async (req, res) => {
  try {
    // Pending re-applicants first, then newest; includes cohort numbers
    const mentees = await listMenteesForAdmin(models);
    res.json({ success: true, data: mentees });
  } catch (error) {
    console.error('Error fetching mentees:', error);
    res.status(500).json({ success: false, message: 'Server error: ' + error.message });
  }
};

/**
 * GET SINGLE MENTEE
 */
exports.getMenteeById = async (req, res) => {
  try {
    const mentee = await Mentee.findByPk(req.params.id);
    if (!mentee) return res.status(404).json({ success: false, message: 'Mentee not found' });
    res.json({ success: true, data: mentee });
  } catch (error) {
    console.error('Error fetching mentee:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

/**
 * CREATE MENTEE (Application Submission)
 */
exports.createMentee = async (req, res) => {
  try {
    const { captcha_token, captcha_answer } = req.body;
    if (!verifyCaptcha(captcha_token, captcha_answer)) {
      return res.status(400).json({ success: false, message: 'Incorrect or expired captcha answer. Please try again.' });
    }

    // Every question of the application form, checked and cleaned (throws a 400 CohortError)
    const fields = validateApplication(req.body);
    // Cohort intake: must be open; tags the cohort and flags rejected re-applicants
    const mentee = await registerApplication(models, fields);

    res.status(201).json({
      success: true,
      message: 'Application submitted! You will receive an email once approved.',
      data: { id: mentee.id, first_name: mentee.first_name, cohort_id: mentee.cohort_id },
    });
  } catch (error) {
    if (error instanceof CohortError) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    console.error('Create Mentee Error:', error);
    res.status(400).json({ success: false, message: error.message });
  }
};

/**
 * UPDATE MENTEE (Approval & Rejection Logic)
 */
exports.updateMentee = async (req, res) => {
  try {
    const { id } = req.params;
    const { application_status } = req.body;

    const mentee = await Mentee.findByPk(id);
    if (!mentee) return res.status(404).json({ success: false, message: 'Mentee not found' });
    if (mentee.anonymised_at) {
      return res.status(409).json({ success: false, message: "This mentee's account has been closed" });
    }
    if (req.body.applicant_status !== undefined && !isMenteeType(req.body.applicant_status)) {
      return res.status(400).json({ success: false, message: 'Choose a valid mentee type' });
    }

    // Round 2 applicants are decided on the Applications page (one path for decisions)
    if (mentee.stage && !mentee.outcome_notified_at
      && application_status !== undefined && application_status !== mentee.application_status) {
      return res.status(409).json({ success: false, message: 'Use the Applications page for this applicant' });
    }

    // Cohort changes follow the cohort rules (no ended cohorts)
    if (req.body.cohort_id !== undefined && req.body.cohort_id !== mentee.cohort_id) {
      await assignCohort(models, { menteeIds: [mentee.id], cohortId: req.body.cohort_id });
    }
    const changes = editableFields(req.body);

    const oldStatus = mentee.application_status;
    const newStatus = application_status;

    // Email functions report failure in their result (they don't throw): pass it on to the admin
    let emailResult = { success: true };
    if (newStatus === 'approved' && oldStatus !== 'approved') {
      // Set-password link (7 days) + welcome email
      emailResult = await approveMentee(models, mentee);
    } else if (newStatus === 'rejected' && oldStatus !== 'rejected') {
      await mentee.update({ ...changes, verification_token: null, verification_token_expires: null });
      emailResult = await emailService.sendRejectionEmail(mentee.email, mentee.first_name);
      if (!emailResult?.success) console.error(`❌ Rejection email failed for mentee ${mentee.id}:`, emailResult?.error);
    } else {
      await mentee.update(changes);
    }

    const updatedMentee = await Mentee.findByPk(id);
    const body = { success: true, data: updatedMentee };
    if (!emailResult?.success) {
      body.email_warning = `The email to ${mentee.first_name} ${mentee.last_name} could not be sent: ${emailResult?.error || 'unknown error'}`;
    }
    res.json(body);

  } catch (error) {
    if (error instanceof CohortError) return res.status(error.status).json({ success: false, message: error.message });
    console.error('Update Mentee Error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * ACTIVATE ACCOUNT (Set Password)
 */
exports.activateAccount = async (req, res) => {
  try {
    const { token } = req.params;
    const { password } = req.body;

    const mentee = await Mentee.findOne({
      where: {
        verification_token: token.trim(),
        verification_token_expires: { [Op.gt]: new Date() }
      }
    });

    if (!mentee) {
      return res.status(400).json({ success: false, message: 'This link has expired or has already been used. Use "Forgot password" on the mentee login page to get a new one.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    
    await mentee.update({
      password_hash: hashedPassword,
      email_verified: true,
      application_status: 'active',
      verification_token: null,
      verification_token_expires: null
    });

    res.json({ success: true, message: 'Account activated successfully!' });
  } catch (error) {
    console.error('Activation Error:', error);
    res.status(500).json({ success: false, message: 'Server error during activation.' });
  }
};

/** Removes a mentee's pairings, messages, progress notes and interviews (with their panel and reminder log). */
async function deleteMenteeRecords(menteeId) {
  const { Match, Message, ProgressEntry, Interview, InterviewReminder, InterviewPanelist } = models;
  await models.sequelize.transaction(async (transaction) => {
    const matchIds = (await Match.findAll({ where: { mentee_id: menteeId }, attributes: ['id'], raw: true, transaction })).map((x) => x.id);
    if (matchIds.length) await Message.destroy({ where: { match_id: { [Op.in]: matchIds } }, transaction });
    await Message.destroy({ where: { sender_role: 'mentee', sender_id: menteeId }, transaction });
    await Match.destroy({ where: { mentee_id: menteeId }, transaction });
    await ProgressEntry.destroy({ where: { mentee_id: menteeId }, transaction });
    const interviewIds = (await Interview.findAll({ where: { mentee_id: menteeId }, attributes: ['id'], raw: true, transaction })).map((x) => x.id);
    if (interviewIds.length) {
      await InterviewReminder.destroy({ where: { interview_id: { [Op.in]: interviewIds } }, transaction });
      await InterviewPanelist.destroy({ where: { interview_id: { [Op.in]: interviewIds } }, transaction });
    }
    await Interview.destroy({ where: { mentee_id: menteeId }, transaction });
  });
}

/**
 * DELETE MENTEE
 */
exports.deleteMentee = async (req, res) => {
  try {
    const mentee = await Mentee.findByPk(req.params.id);
    if (!mentee) return res.status(404).json({ success: false, message: 'Mentee not found' });
    await deleteMenteeDocuments(models, mentee);
    await deleteMenteeSubmissions(models, mentee);
    await deleteMenteeDocumentsInPortal(models, mentee);
    await deleteMenteeRecords(mentee.id);
    await mentee.destroy();
    res.json({ success: true, message: 'Mentee deleted successfully' });
  } catch (error) {
    console.error('Delete error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// Aliasing verifyMentee to activateAccount for backward compatibility if needed
exports.verifyMentee = exports.activateAccount;