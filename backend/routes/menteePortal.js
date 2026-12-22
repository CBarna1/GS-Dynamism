const express = require('express');
const models = require('../models');
const { isMenteeOpen, CLOSED_MESSAGE } = require('../lib/accountGuard');
const jwt = require('jsonwebtoken');
const Mentee = require('../models/Mentee');
const Match = require('../models/Match');
const Mentor = require('../models/Mentor');
const User = require('../models/User');
const ProgressEntry = require('../models/ProgressEntry');
const { canHaveMentor, programmeWeek, programmeSchedule } = require('../lib/menteeTypes');
const { challengeProgress } = require('../lib/challenges');

const router = express.Router();

/**
 * Middleware to verify mentee token
 */
const menteAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, message: 'No token provided' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    if (decoded.role !== 'mentee') {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    if (!(await isMenteeOpen(models, decoded.id))) {
      return res.status(401).json({ success: false, message: CLOSED_MESSAGE });
    }

    req.menteeId = decoded.id;
  } catch (error) {
    return res.status(401).json({ success: false, message: 'Invalid token' });
  }
  next();
};

/**
 * GET /dashboard
 * Fetch profile, mentor match, and progress stats
 */
router.get('/dashboard', menteAuth, async (req, res) => {
  try {
    const menteeId = req.menteeId;

    // 1. Get mentee info - Use the updated field names from your Mentee model
    const mentee = await Mentee.findByPk(menteeId, {
      attributes: { exclude: ['password_hash', 'verification_token', 'verification_token_expires'] },
    });

    if (!mentee) {
      return res.status(404).json({ success: false, message: 'Mentee profile not found' });
    }

    // 2. Get mentor match safely
    // We use a separate try/catch here so if the association fails, the dashboard still loads
    let match = null;
    try {
      match = await Match.findOne({
        where: { mentee_id: menteeId, status: 'active' },
        include: [
          {
            model: Mentor,
            as: 'Mentor',
            include: [{
              model: User,
              as: 'User',
              attributes: ['first_name', 'last_name', 'email']
            }],
          },
        ],
      });
    } catch (err) {
      console.error('Match Association Warning:', err.message);
    }

    // 3. Get progress entries (Limit to 5 for dashboard)
    const progressEntries = await ProgressEntry.findAll({
      where: { mentee_id: menteeId },
      order: [['created_at', 'DESC']],
      limit: 5,
    }) || [];

    // 4. Calculate stats safely (default to 0)
    const totalProgress = await ProgressEntry.count({ where: { mentee_id: menteeId } }) || 0;
    const milestonesCompleted = await ProgressEntry.count({ 
      where: { mentee_id: menteeId, status: 'milestone_completed' } 
    }) || 0;

    // 5. Their programme: type, start date, current week and the sessions they take part in
    const cohort = mentee.cohort_id ? await models.Cohort.findByPk(mentee.cohort_id) : null;
    const programme = {
      type: mentee.applicant_status,
      cohort_number: cohort?.number ?? null,
      starts_on: cohort?.programme_starts_on ?? null,
      week: programmeWeek(cohort?.programme_starts_on),
      has_mentor: canHaveMentor(mentee),
      schedule: programmeSchedule(mentee.applicant_status),
    };

    // 6. Build Response
    res.json({
      success: true,
      data: {
        programme,
        challenges: await challengeProgress(models, mentee),
        mentee,
        mentor: match?.Mentor || null,
        matchInfo: match || null,
        recentProgress: progressEntries,
        stats: {
          totalProgress,
          milestonesCompleted,
        },
      },
    });
  } catch (error) {
    console.error('--- DASHBOARD CRASH LOG ---');
    console.error('Error:', error.message);
    console.error('Stack:', error.stack);
    res.status(500).json({
      success: false,
      message: 'Failed to load dashboard: ' + error.message,
    });
  }
});

/**
 * GET /progress
 */
router.get('/progress', menteAuth, async (req, res) => {
  try {
    const progressEntries = await ProgressEntry.findAll({
      where: { mentee_id: req.menteeId },
      order: [['created_at', 'DESC']],
    });
    res.json({ success: true, data: progressEntries });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to load progress' });
  }
});

// Fields a mentee may edit themselves. Email, status, verification and password
// fields are deliberately excluded.
const EDITABLE_PROFILE_FIELDS = ['first_name', 'last_name', 'phone', 'background', 'goals', 'preferences'];

/**
 * PUT /profile
 */
router.put('/profile', menteAuth, async (req, res) => {
  try {
    const mentee = await Mentee.findByPk(req.menteeId);
    if (!mentee) return res.status(404).json({ success: false, message: 'Mentee not found' });

    await mentee.update(req.body, { fields: EDITABLE_PROFILE_FIELDS });

    const { password_hash, verification_token, verification_token_expires, ...profile } = mentee.toJSON();
    res.json({ success: true, message: 'Profile updated', data: profile });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Update failed' });
  }
});

module.exports = router;