const express = require('express');
const { authMiddleware, adminOnly } = require('../middleware/auth');
const models = require('../models/index');
const emailService = require('../services/emailService');
const { createMentor, updateMentor } = require('../lib/mentors');
const { handle } = require('../lib/routeHelpers');

const { Mentor, User, Match, Mentee } = models;

const router = express.Router();

/**
 * @route   GET /api/mentors
 * @desc    Get all mentors with their user profile details
 * @access  Admin only (includes contact details)
 */
router.get('/', authMiddleware, adminOnly, async (req, res) => {
  try {
    const mentors = await Mentor.findAll({
      include: [
        {
          model: User,
          as: 'User', // ✅ Matches the alias in Mentor.js
          attributes: ['first_name', 'last_name', 'email']
        }
      ],
      order: [['created_at', 'DESC']]
    });
    // Each mentor's current (active) mentees, by name
    const active = await Match.findAll({
      where: { status: 'active' },
      attributes: ['mentor_id'],
      include: [{ model: Mentee, as: 'Mentee', attributes: ['first_name', 'last_name'] }],
    });
    const namesByMentor = new Map();
    active.forEach((x) => {
      if (!x.Mentee) return;
      namesByMentor.set(x.mentor_id, [...(namesByMentor.get(x.mentor_id) || []), `${x.Mentee.first_name} ${x.Mentee.last_name}`]);
    });
    const data = mentors.map((mentor) => ({ ...mentor.toJSON(), current_mentees: namesByMentor.get(mentor.id) || [] }));
    res.json({ success: true, data });
  } catch (error) {
    console.error('FETCH ALL MENTORS ERROR:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * @route   GET /api/mentors/:id
 * @desc    Get a single mentor's profile and their matches
 * @access  Public/Protected
 */
router.get('/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    const mentor = await Mentor.findByPk(req.params.id, {
      include: [
        {
          model: User,
          as: 'User', // ✅ Alias required
          attributes: ['first_name', 'last_name', 'email']
        }
      ]
    });

    if (!mentor) {
      return res.status(404).json({ success: false, message: 'Mentor not found' });
    }

    res.json({ success: true, data: mentor });
  } catch (error) {
    console.error('FETCH MENTOR BY ID ERROR:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * @route   POST /api/mentors
 * @desc    Add a mentor: creates their account and emails a link to choose a password (Admin Only)
 */
router.post('/', authMiddleware, adminOnly, handle(async (req) => {
  const result = await createMentor(models, req.body || {}, emailService);
  return {
    ...result.mentor,
    email_sent: result.emailSent,
    ...(result.emailSent ? {} : { email_warning: `The welcome email could not be sent: ${result.emailError || 'unknown error'}` }),
  };
}, 201));

/**
 * @route   PUT /api/mentors/:id
 * @desc    Update mentor profile, name and email (Admin Only)
 */
router.put('/:id', authMiddleware, adminOnly, handle(async (req) => updateMentor(models, req.params.id, req.body || {})));

/**
 * @route   DELETE /api/mentors/:id
 * @desc    Delete a mentor (Admin Only)
 */
router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    const mentor = await Mentor.findByPk(req.params.id);
    if (!mentor) {
      return res.status(404).json({ success: false, message: 'Mentor not found' });
    }

    await mentor.destroy();
    res.json({ success: true, message: 'Mentor deleted successfully' });
  } catch (error) {
    console.error('DELETE MENTOR ERROR:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;