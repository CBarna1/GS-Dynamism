/**
 * Round 2 migration (safe to re-run; runs on startup via lib/prepareDatabase.js):
 *  - adds stage / round2_token_hash / outcome_notified_at to `mentees`
 *  - adds the application form columns to `mentees` (middle_name ... heard_about)
 *  - creates the editable apply_whatsapp_link content field
 *  - adds round2_deadline and programme_starts_on to `cohorts`
 *  - creates `round2_documents`, and the interview tables (panelists, interviews, interview_panelists, interview_reminders)
 *  - adds supervisor_id / graduated_at to `mentees`, creates challenges, challenge_submissions, supervisor_reports, portal_documents,
 *    and adds 'supervisor' to users.role
 *  - puts undecided applicants of cohorts that have not ended at the Applied stage
 */
const { DataTypes, Op } = require('sequelize');

const MENTEE_COLUMNS = {
  stage: { type: DataTypes.STRING(32), allowNull: true },
  round2_token_hash: { type: DataTypes.STRING(64), allowNull: true },
  outcome_notified_at: { type: DataTypes.DATE, allowNull: true },
  // Application form
  middle_name: { type: DataTypes.STRING(255), allowNull: true },
  gender: { type: DataTypes.STRING(32), allowNull: true },
  applicant_status: { type: DataTypes.STRING(32), allowNull: true },
  applicant_status_other: { type: DataTypes.STRING(255), allowNull: true },
  year_of_study: { type: DataTypes.STRING(255), allowNull: true },
  field_of_study: { type: DataTypes.STRING(255), allowNull: true },
  institution: { type: DataTypes.STRING(255), allowNull: true },
  location: { type: DataTypes.STRING(255), allowNull: true },
  guidance_areas: { type: DataTypes.TEXT, allowNull: true },
  weekly_time: { type: DataTypes.STRING(32), allowNull: true },
  has_internet: { type: DataTypes.BOOLEAN, allowNull: true },
  heard_about: { type: DataTypes.STRING(255), allowNull: true },
  // Programme
  supervisor_id: { type: DataTypes.INTEGER, allowNull: true },
  graduated_at: { type: DataTypes.DATE, allowNull: true },
};

async function addMissing(qi, table, columns, log) {
  const existing = await qi.describeTable(table);
  for (const [name, spec] of Object.entries(columns)) {
    if (!existing[name]) {
      await qi.addColumn(table, name, spec);
      log(`Added ${table}.${name}`);
    }
  }
}

async function migrateRound2({ sequelize, models, log = console.log }) {
  const qi = sequelize.getQueryInterface();
  const tables = (await qi.showAllTables()).map((t) => (typeof t === 'string' ? t : t.tableName).toLowerCase());
  // Columns only on tables that exist: this also runs before the cohorts migration on startup
  if (tables.includes('mentees')) await addMissing(qi, 'mentees', MENTEE_COLUMNS, log);
  if (tables.includes('cohorts')) {
    await addMissing(qi, 'cohorts', {
      round2_deadline: { type: DataTypes.DATE, allowNull: true },
      programme_starts_on: { type: DataTypes.DATEONLY, allowNull: true },
    }, log);
  }
  await models.Round2Document.sync();
  // Interviews (part 2): create-if-missing, never altered by sync
  for (const name of ['Panelist', 'Interview', 'InterviewPanelist', 'InterviewReminder']) await models[name].sync();
  // Challenges and supervisors
  for (const name of ['Challenge', 'ChallengeSubmission', 'SupervisorReport', 'PortalDocument']) await models[name].sync();
  if (tables.includes('users')) {
    const role = (await qi.describeTable('users')).role;
    if (role && /^enum/i.test(role.type) && !/supervisor/i.test(role.type)) {
      await qi.changeColumn('users', 'role', { type: DataTypes.ENUM('admin', 'mentor', 'mentee', 'supervisor'), allowNull: false });
      log('Added the supervisor role to users.role');
    }
  }
  // Editable link shown after applying (the Google form's "Stay Connected" step)
  if (tables.includes('content_management')) {
    const [, created] = await models.Content.findOrCreate({
      where: { key: 'apply_whatsapp_link' },
      defaults: {
        title: 'Applicants WhatsApp Group Link',
        content_type: 'text',
        value: 'https://chat.whatsapp.com/KEJ6AoKAdji91iWY8la7gD',
        section: 'apply',
        page: 'apply',
        description: 'Shown after someone applies. Leave empty to hide the WhatsApp step.',
      },
    });
    if (created) log('Created apply_whatsapp_link content field');
  }
  if (!tables.includes('cohorts') || !(await qi.describeTable('mentees')).cohort_id) return;

  const running = (await models.Cohort.findAll({ where: { ended_at: null }, attributes: ['id'], raw: true })).map((c) => c.id);
  if (running.length) {
    const [count] = await models.Mentee.update({ stage: 'applied' }, {
      where: { stage: null, application_status: 'pending', anonymised_at: null, cohort_id: { [Op.in]: running } },
    });
    if (count) log(`Moved ${count} undecided applicants to the Applied stage`);
  }
}

module.exports = { migrateRound2 };

if (require.main === module) {
  const models = require('../models');
  migrateRound2({ sequelize: models.sequelize, models })
    .then(() => { console.log('✅ Round 2 migration complete'); process.exit(0); })
    .catch((err) => { console.error('❌ Round 2 migration failed:', err.message); process.exit(1); });
}
