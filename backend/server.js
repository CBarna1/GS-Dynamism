const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

// 1. Import initializeDatabase from config
const { initializeDatabase } = require('./config/db'); 

// 2. Import the models index (this handles connection AND associations)
const models = require('./models/index');
const { sequelize } = models;
const { prepareDatabase } = require('./lib/prepareDatabase');
const { startReminderJob } = require('./lib/reminders');

// 3. Import SEO routes
const setupSEORoutes = require('./routes/seo');

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Send portal pages to learn.* and site pages to www (no-op unless PORTAL_URL is set)
app.use(require('./middleware/hostRedirect'));

// Block SEO routes from being handled by static middleware
app.use((req, res, next) => {
  if (req.path === '/sitemap.xml' || req.path === '/robots.txt' || req.path === '/.well-known/security.txt') {
    return next(); // Skip to next middleware (SEO routes)
  }
  next();
});

// SEO Routes (robots.txt, sitemap.xml, etc.) - MUST be FIRST
setupSEORoutes(app);

// Serve static files from frontend dist directory (built React frontend)
app.use(express.static(path.join(__dirname, '../frontend/dist')));
app.use('/uploads', express.static(path.join(__dirname, 'public/uploads')));

// API Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/mentors', require('./routes/mentors'));
app.use('/api/mentees', require('./routes/mentees'));
app.use('/api/matches', require('./routes/matches'));
app.use('/api/progress', require('./routes/progress'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/mentee-auth', require('./routes/menteeAuth'));
app.use('/api/mentee-portal', require('./routes/menteePortal'));
app.use('/api/content', require('./routes/content'));
app.use('/api/contact', require('./routes/contact'));
app.use('/api/mentor-applications', require('./routes/mentorApplications'));
app.use('/api/mentor-portal', require('./routes/mentorPortal'));
app.use('/api/challenges', require('./routes/challenges'));
app.use('/api/supervisors', require('./routes/supervisors'));
app.use('/api/documents', require('./routes/documents'));
app.use('/api/messages', require('./routes/messages'));
app.use('/api/captcha', require('./routes/captcha'));
app.use('/api/blog', require('./routes/blog'));
app.use('/api/team', require('./routes/team'));
app.use('/api/testimonials', require('./routes/testimonials'));
app.use('/api/graduation', require('./routes/graduation'));
app.use('/api/cohorts', require('./routes/cohorts'));
app.use('/api/round2', require('./routes/round2')); // public Round 2 upload link (token)
app.use('/api/applications', require('./routes/applications')); // admin: Round 2 pipeline

// SPA Fallback using middleware (works with Express 5)
// Exclude special routes that should return specific content
app.use((req, res) => {
  // Don't serve SPA for special routes
  if (req.path === '/robots.txt' || req.path === '/sitemap.xml' || req.path === '/.well-known/security.txt') {
    return res.status(404).send('Not Found');
  }
  res.sendFile(path.join(__dirname, '../frontend/dist', 'index.html'));
});

// Startup function
async function startServer() {
  try {
    // A. Create database if it doesn't exist
    await initializeDatabase();
    console.log('✓ Database initialization complete');

    // B. Test connection and initialize associations
    // (Simply requiring the index file above handles the association logic)
    await sequelize.authenticate();
    console.log('✓ MySQL connected successfully and associations initialized');

    // C. Migrate (cohorts columns) and sync tables, in the order that can't crash on deploy
    await prepareDatabase(models);
    console.log('✓ Database tables synced');

    // D. Start server
    const PORT = process.env.PORT || 5000;
    app.listen(PORT, () => {
      console.log(`\n🚀 Server running on http://localhost:${PORT}`);
      console.log(`📊 Environment: ${process.env.NODE_ENV || 'development'}\n`);
      if (process.env.NODE_ENV !== 'test') {
        startReminderJob(models);
        console.log('⏰ Interview reminders running every 5 minutes');
      }
    });
  } catch (err) {
    console.error('❌ Startup failed:', err.message);
    process.exit(1);
  }
}

// Handle unhandled promise rejections
process.on('unhandledRejection', (err) => {
  console.error('Unhandled Promise Rejection:', err);
  process.exit(1);
});

startServer();