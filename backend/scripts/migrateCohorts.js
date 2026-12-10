/**
 * Cohorts migration (safe to re-run; runs from deploy.sh):
 *  - adds the cohort/privacy columns to `mentees`
 *  - creates the `cohorts` table and Cohort 6 (the cohort running at launch)
 *  - fills `email_hash` for existing mentees
 *  - warns if the old apply_open_date setting still holds a future date
 */
const { DataTypes } = require('sequelize');
const { emailHash } = require('../lib/identity');

const MENTEE_COLUMNS = {
  cohort_id: { type: DataTypes.INTEGER, allowNull: true },
  anonymised_at: { type: DataTypes.DATE, allowNull: true },
  email_hash: { type: DataTypes.STRING(64), allowNull: true },
  priority: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  previous_application_id: { type: DataTypes.INTEGER, allowNull: true },
};

async function migrateCohorts({ sequelize, models, currentCohortNumber = 6, log = console.log }) {
  const qi = sequelize.getQueryInterface();

  const existing = await qi.describeTable('mentees');
  for (const [name, spec] of Object.entries(MENTEE_COLUMNS)) {
    if (!existing[name]) {
      await qi.addColumn('mentees', name, spec);
      log(`Added mentees.${name}`);
    }
  }
  const indexes = await qi.showIndex('mentees');
  if (!indexes.some((ix) => (ix.fields || []).some((f) => f.attribute === 'email_hash'))) {
    await qi.addIndex('mentees', ['email_hash']);
    log('Added index on mentees.email_hash');
  }

  await models.Cohort.sync();
  const [, created] = await models.Cohort.findOrCreate({ where: { number: currentCohortNumber } });
  if (created) log(`Created Cohort ${currentCohortNumber}`);

  const [rows] = await sequelize.query('SELECT id, email FROM mentees WHERE email_hash IS NULL AND anonymised_at IS NULL');
  for (const row of rows) {
    await models.Mentee.update({ email_hash: emailHash(row.email) }, { where: { id: row.id } });
  }
  if (rows.length) log(`Filled email_hash for ${rows.length} mentees`);

  const openDate = await models.Content.findOne({ where: { key: 'apply_open_date' } });
  if (openDate && openDate.value && new Date(openDate.value) <= new Date()) {
    log(`WARNING: applications were open (apply_open_date ${openDate.value} has passed). They are now closed until an admin opens Cohort ${currentCohortNumber + 1} on the Cohorts page.`);
  }
  if (openDate && openDate.value && new Date(openDate.value) > new Date()) {
    log(`WARNING: apply_open_date is set to ${openDate.value}. It is no longer used: open applications for the next cohort on the Cohorts page instead.`);
  }

  // Editable text shown on the Apply page when no cohort is taking applications
  const [, closedCreated] = await models.Content.findOrCreate({
    where: { key: 'apply_closed_message' },
    defaults: {
      title: 'Applications Closed Message',
      content_type: 'textarea',
      value: 'Applications are currently closed. Follow us for the next intake.',
      section: 'apply',
      page: 'apply',
      description: 'Shown on the Apply page when no cohort is taking applications.',
    },
  });
  if (closedCreated) log('Created apply_closed_message content field');
}

module.exports = { migrateCohorts };

if (require.main === module) {
  const models = require('../models');
  migrateCohorts({ sequelize: models.sequelize, models })
    .then(() => {
      console.log('✅ Cohorts migration complete');
      process.exit(0);
    })
    .catch((err) => {
      console.error('❌ Cohorts migration failed:', err.message);
      process.exit(1);
    });
}
