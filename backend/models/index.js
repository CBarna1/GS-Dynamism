// backend/models/index.js
const { sequelize } = require('../config/db');
const User = require('./User');
const Mentor = require('./Mentor');
const Mentee = require('./Mentee');
const Match = require('./Match');
const ProgressEntry = require('./ProgressEntry');
const Content = require('./Content');
const Contact = require('./Contact');
const MentorApplication = require('./MentorApplication');
const Message = require('./Message');
const BlogPost = require('./BlogPost');
const TeamMember = require('./TeamMember');
const Testimonial = require('./Testimonial');
const GraduationCohort = require('./GraduationCohort');
const GraduationPhoto = require('./GraduationPhoto');
const Cohort = require('./Cohort');
const Round2Document = require('./Round2Document');
const Panelist = require('./Panelist');
const Interview = require('./Interview');
const InterviewPanelist = require('./InterviewPanelist');
const InterviewReminder = require('./InterviewReminder');
const Challenge = require('./Challenge');
const ChallengeSubmission = require('./ChallengeSubmission');
const SupervisorReport = require('./SupervisorReport');
const PortalDocument = require('./PortalDocument');

const models = {
  User,
  Mentor,
  Mentee,
  Match,
  ProgressEntry,
  Content,
  Contact,
  MentorApplication,
  Message,
  BlogPost,
  TeamMember,
  Testimonial,
  GraduationCohort,
  GraduationPhoto,
  Cohort,
  Round2Document,
  Panelist,
  Interview,
  InterviewPanelist,
  InterviewReminder,
  Challenge,
  ChallengeSubmission,
  SupervisorReport,
  PortalDocument
};

// This loop is the magic part—it "plugs in" the associations
// backend/models/index.js snippet
Object.keys(models).forEach((modelName) => {
  if (models[modelName].associate) {
    models[modelName].associate(models); // This triggers the code above!
  }
});

module.exports = {
  sequelize,
  ...models
};