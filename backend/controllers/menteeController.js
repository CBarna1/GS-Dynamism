const models = require('../models/index');
const { Mentee, Mentor, User } = models;
const { registerApplication } = require('../lib/applications');
const { CohortError } = require('../lib/cohortService');
const { assignCohort, listMenteesForAdmin, editableFields } = require('../lib/menteeCohorts');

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
const crypto = require('crypto');
const { sendWelcomeEmail, sendRejectionEmail } = require('../services/emailService');
const { verifyCaptcha } = require('../utils/captcha');

// Helper for token generation
const generateVerificationToken = () => crypto.randomBytes(32).toString('hex');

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
    const { first_name, last_name, email, phone, background, goals, preferences, captcha_token, captcha_answer } = req.body;

    // Validate required fields
    if (!first_name || !last_name || !email) {
      return res.status(400).json({ success: false, message: 'First name, last name, and email are required.' });
    }

    if (!verifyCaptcha(captcha_token, captcha_answer)) {
      return res.status(400).json({ success: false, message: 'Incorrect or expired captcha answer. Please try again.' });
    }

    // Cohort intake: must be open; tags the cohort and flags rejected re-applicants
    const mentee = await registerApplication(models, { first_name, last_name, email, phone, background, goals, preferences });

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

    // Cohort changes follow the cohort rules (no ended cohorts)
    if (req.body.cohort_id !== undefined && req.body.cohort_id !== mentee.cohort_id) {
      await assignCohort(models, { menteeIds: [mentee.id], cohortId: req.body.cohort_id });
    }
    const changes = editableFields(req.body);

    const oldStatus = mentee.application_status;
    const newStatus = application_status;

    // Admin approved the application
    if (newStatus === 'approved' && oldStatus !== 'approved') {
      // Generate password-setting token
      const verificationToken = generateVerificationToken();
      const tokenExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

      await mentee.update({
        application_status: 'approved',  // Mark as approved
        verification_token: verificationToken,
        verification_token_expires: tokenExpiry,
        email_verified: false
      });

      // Send approval email with password-setting link
      console.log('📧 Sending approval email to:', mentee.email);
      try {
        await sendWelcomeEmail(mentee.email, mentee.first_name, verificationToken);
        console.log('✅ Approval email sent successfully to:', mentee.email);
      } catch (emailErr) {
        console.error('❌ Approval email failed:', emailErr.message);
      }
    } 
    else if (newStatus === 'rejected' && oldStatus !== 'rejected') {
      await mentee.update(changes);
      try {
        await sendRejectionEmail(mentee.email, mentee.first_name);
      } catch (emailErr) {
        console.error('❌ Rejection email failed:', emailErr.message);
      }
    } 
    else {
      await mentee.update(changes);
    }

    const updatedMentee = await Mentee.findByPk(id);
    res.json({ success: true, data: updatedMentee });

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
      return res.status(400).json({ success: false, message: 'Invalid or expired activation link.' });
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

/**
 * DELETE MENTEE
 */
exports.deleteMentee = async (req, res) => {
  try {
    const mentee = await Mentee.findByPk(req.params.id);
    if (!mentee) return res.status(404).json({ success: false, message: 'Mentee not found' });
    await mentee.destroy();
    res.json({ success: true, message: 'Mentee deleted successfully' });
  } catch (error) {
    console.error('Delete error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// Aliasing verifyMentee to activateAccount for backward compatibility if needed
exports.verifyMentee = exports.activateAccount;