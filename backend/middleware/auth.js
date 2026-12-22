// backend/middleware/auth.js
const jwt = require('jsonwebtoken');

const { isMenteeOpen, CLOSED_MESSAGE } = require('../lib/accountGuard');

const authMiddleware = async (req, res, next) => {
  const token = req.header('Authorization')?.replace('Bearer ', '');

  if (!token) {
    return res.status(401).json({ success: false, message: 'No token provided' });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Invalid token' });
  }

  // Mentees from an ended cohort are blocked immediately, not when their token expires
  if (decoded.role === 'mentee' && !(await isMenteeOpen(require('../models'), decoded.id))) {
    return res.status(401).json({ success: false, message: CLOSED_MESSAGE });
  }

  req.user = decoded; // { id, email, role }
  next();
};

// Role check middleware (admin only)
const adminOnly = (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Admin access required' });
  }
  next();
};

/** Allows only the listed roles (use after authMiddleware). */
const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user?.role)) {
    return res.status(403).json({ success: false, message: 'Access denied' });
  }
  next();
};

module.exports = { authMiddleware, adminOnly, requireRole };