// backend/routes/auth.js
const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { User, Mentee } = require('../models');
const { sendPasswordResetEmail } = require('../services/emailService');
const { authMiddleware } = require('../middleware/auth');
const { accountBaseUrl } = require('../config/hosts');

const router = express.Router();

/**
 * POST /api/auth/login
 * Authenticates user with email and password
 * Creates JWT session token (FR-1.1, FR-1.2, FR-1.3, FR-1.6, FR-1.7)
 */
router.post('/login', async (req, res) => {
  // expectedRole: which portal the login came from ('admin' or 'mentor').
  // A mentor must never get a session from the admin login page (or vice versa).
  const { email, password, expectedRole } = req.body;

  // Basic input validation
  if (!email || !password) {
    return res.status(400).json({
      success: false,
      message: 'Email and password are required',
    });
  }

  try {
    // Find user by email
    const user = await User.findOne({ where: { email } });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
      });
    }

    // Verify password (hashed with bcrypt)
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
      });
    }

    if (expectedRole && user.role !== expectedRole) {
      const portal = user.role === 'mentor' ? 'the Mentor Login page' : 'the Admin Login page';
      return res.status(403).json({
        success: false,
        message: `This account cannot sign in here. Please use ${portal}.`,
      });
    }

    // Generate JWT token (expires in 24 hours as per NFR-2.2)
    const token = jwt.sign(
      {
        id: user.id,
        email: user.email,
        role: user.role, // For role-based access control
      },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    // Return token and basic user info (do NOT return password_hash)
    res.status(200).json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        first_name: user.first_name,
        last_name: user.last_name,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error during login',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined,
    });
  }
});

// Placeholder for future endpoints (as per SRS FR-1.4, FR-1.5)
router.post('/logout', (req, res) => {
  // JWT is stateless → client just deletes token
  // Server can optionally blacklist if using refresh tokens later
  res.status(200).json({ success: true, message: 'Logged out successfully' });
});

/**
 * PUT /api/auth/change-password
 * Change password for authenticated user
 */
router.put('/change-password', authMiddleware, async (req, res) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body;
    const userId = req.user.id;

    // Validate input
    if (!currentPassword || !newPassword || !confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'All fields are required',
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'New passwords do not match',
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long',
      });
    }

    // Find user
    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    // Verify current password
    const isPasswordValid = await bcrypt.compare(currentPassword, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Current password is incorrect',
      });
    }

    // Hash new password
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // Update password
    await user.update({ password_hash: hashedPassword });

    res.status(200).json({
      success: true,
      message: 'Password changed successfully',
    });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to change password',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined,
    });
  }
});

/*
 * Password reset (admins, mentors and mentees)
 *
 * The reset token is a JWT signed with JWT_SECRET plus the account's current
 * password hash, so it expires after an hour and stops working as soon as the
 * password changes (single use) without needing any extra database columns.
 */
const RESET_TOKEN_TTL = '1h';
const LOGIN_PATHS = { admin: '/login', mentor: '/mentor/login', mentee: '/mentee/login' };

const resetSecret = (account) => `${process.env.JWT_SECRET}:${account.password_hash}`;

function createResetToken(account, kind) {
  return jwt.sign({ sub: account.id, kind, purpose: 'password_reset' }, resetSecret(account), { expiresIn: RESET_TOKEN_TTL });
}

async function findAccountForToken(token) {
  const decoded = jwt.decode(token);
  if (!decoded || decoded.purpose !== 'password_reset') return null;

  const account = decoded.kind === 'mentee'
    ? await Mentee.findByPk(decoded.sub)
    : decoded.kind === 'user' ? await User.findByPk(decoded.sub) : null;
  if (!account || !account.password_hash) return null;

  try {
    jwt.verify(token, resetSecret(account));
  } catch {
    return null;
  }
  return { account, kind: decoded.kind };
}

/**
 * POST /api/auth/forgot-password
 * Body: { email, accountType?: 'admin' | 'mentor' | 'mentee' }
 * Always answers the same way so it cannot be used to discover accounts.
 */
router.post('/forgot-password', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const { accountType } = req.body || {};
  const genericReply = { success: true, message: 'If an account exists for that email, a reset link has been sent.' };

  if (!email) {
    return res.status(400).json({ success: false, message: 'Email is required' });
  }

  try {
    const targets = [];

    if (accountType !== 'mentee') {
      const user = await User.findOne({ where: { email } });
      if (user) targets.push({ account: user, kind: 'user', name: user.first_name });
    }
    if (accountType !== 'admin' && accountType !== 'mentor') {
      const mentee = await Mentee.findOne({ where: { email } });
      // Only mentees who have already activated their account have a password to reset
      if (mentee && mentee.password_hash && mentee.application_status === 'active') {
        targets.push({ account: mentee, kind: 'mentee', name: mentee.first_name });
      }
    }

    for (const target of targets) {
      const link = `${accountBaseUrl(target.kind, target.account.role)}/reset-password/${createResetToken(target.account, target.kind)}`;
      const result = await sendPasswordResetEmail(target.account.email, target.name, link);
      if (!result.success) console.error('Password reset email failed:', result.error);
    }

    res.json(genericReply);
  } catch (error) {
    console.error('Forgot password error:', error);
    res.json(genericReply);
  }
});

/**
 * POST /api/auth/reset-password
 * Body: { token, password, confirmPassword }
 */
router.post('/reset-password', async (req, res) => {
  const { token, password, confirmPassword } = req.body || {};

  if (!token || !password) {
    return res.status(400).json({ success: false, message: 'Token and new password are required' });
  }
  if (confirmPassword !== undefined && password !== confirmPassword) {
    return res.status(400).json({ success: false, message: 'Passwords do not match' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ success: false, message: 'Password must be at least 6 characters long' });
  }

  try {
    const found = await findAccountForToken(token);
    if (!found) {
      return res.status(400).json({
        success: false,
        message: 'This reset link is invalid or has expired. Please request a new one.',
      });
    }

    const { account, kind } = found;
    await account.update({ password_hash: await bcrypt.hash(String(password), 10) });

    const loginPath = kind === 'mentee' ? LOGIN_PATHS.mentee : (LOGIN_PATHS[account.role] || LOGIN_PATHS.admin);
    const loginUrl = accountBaseUrl(kind, account.role) + loginPath;
    res.json({ success: true, message: 'Your password has been reset. You can now sign in.', loginPath, loginUrl });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ success: false, message: 'Failed to reset password' });
  }
});

module.exports = router;