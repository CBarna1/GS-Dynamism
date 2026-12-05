// backend/controllers/dashboardController.js
const Mentor = require('../models/Mentor');
const Mentee = require('../models/Mentee');
const Match = require('../models/Match');
const ProgressEntry = require('../models/ProgressEntry');
const { User, MentorApplication } = require('../models');

// Get dashboard statistics
exports.getStats = async (req, res) => {
  try {
    // Count total mentors
    const totalMentors = await Mentor.count();
    const activeMentors = await Mentor.count({ 
      where: { status: 'active' } 
    });

    // Count mentees by status
    const totalMentees = await Mentee.count();
    const pendingApplications = await Mentee.count({ 
      where: { application_status: 'pending' } 
    });
    const activeMentees = await Mentee.count({ 
      where: { application_status: 'active' } 
    });
    const approvedMentees = await Mentee.count({ 
      where: { application_status: 'approved' } 
    });

    // Count matches
    const totalMatches = await Match.count();
    const activeMatches = await Match.count({ 
      where: { status: 'active' } 
    });
    const completedMatches = await Match.count({ 
      where: { status: 'completed' } 
    });

    // Count progress entries
    const totalProgressEntries = await ProgressEntry.count();
    const recentProgressEntries = await ProgressEntry.count({
      where: {
        entry_date: {
          [require('sequelize').Op.gte]: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) // Last 30 days
        }
      }
    });

    // Progress by status
    const onTrack = await ProgressEntry.count({ 
      where: { status: 'on_track' } 
    });
    const needsAttention = await ProgressEntry.count({ 
      where: { status: 'needs_attention' } 
    });
    const milestonesCompleted = await ProgressEntry.count({ 
      where: { status: 'milestone_completed' } 
    });

    // Get recent activities (last 5 mentees)
    const recentMentees = await Mentee.findAll({
      limit: 5,
      order: [['created_at', 'DESC']],
      attributes: ['id', 'first_name', 'last_name', 'application_status', 'created_at']
    });

    // Get recent matches
    const recentMatches = await Match.findAll({
      limit: 5,
      order: [['created_at', 'DESC']],
      attributes: ['id', 'mentor_id', 'mentee_id', 'match_date', 'status']
    });

    // Mentor status: each mentor with their account status and current pairings
    const mentorRows = await Mentor.findAll({
      attributes: ['id', 'status'],
      include: [{ model: User, as: 'User', attributes: ['first_name', 'last_name', 'email'] }],
    });
    const activePairings = await Match.findAll({
      where: { status: 'active' },
      attributes: ['mentor_id', 'mentee_id'],
      include: [{ model: Mentee, as: 'Mentee', attributes: ['first_name', 'last_name'] }],
    });
    const menteesByMentor = new Map();
    activePairings.forEach((m) => {
      const names = menteesByMentor.get(m.mentor_id) || [];
      if (m.Mentee) names.push(`${m.Mentee.first_name} ${m.Mentee.last_name}`);
      menteesByMentor.set(m.mentor_id, names);
    });
    const mentorStatus = mentorRows
      .map((mentor) => {
        const mentees = menteesByMentor.get(mentor.id) || [];
        return {
          id: mentor.id,
          name: mentor.User ? `${mentor.User.first_name} ${mentor.User.last_name}` : `Mentor #${mentor.id}`,
          email: mentor.User?.email || '',
          status: mentor.status,
          activeMentees: mentees,
          // paired: has at least one active pairing; available: active with none; inactive: switched off
          availability: mentor.status !== 'active' ? 'inactive' : (mentees.length > 0 ? 'paired' : 'available'),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    const pendingMentorApplications = await MentorApplication.count({ where: { status: 'pending' } });

    res.json({
      success: true,
      data: {
        mentors: {
          total: totalMentors,
          active: activeMentors,
          inactive: totalMentors - activeMentors,
          paired: mentorStatus.filter((m) => m.availability === 'paired').length,
          available: mentorStatus.filter((m) => m.availability === 'available').length,
          pendingApplications: pendingMentorApplications,
          list: mentorStatus,
        },
        mentees: {
          total: totalMentees,
          pending: pendingApplications,
          approved: approvedMentees,
          active: activeMentees,
        },
        matches: {
          total: totalMatches,
          active: activeMatches,
          completed: completedMatches,
        },
        progress: {
          total: totalProgressEntries,
          recent: recentProgressEntries,
          onTrack: onTrack,
          needsAttention: needsAttention,
          milestonesCompleted: milestonesCompleted,
        },
        recentActivity: {
          mentees: recentMentees,
          matches: recentMatches,
        }
      }
    });
  } catch (error) {
    console.error('Error fetching dashboard stats:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error fetching dashboard statistics',
      error: error.message 
    });
  }
};