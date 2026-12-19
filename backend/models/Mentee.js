const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

const Mentee = sequelize.define('Mentee', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  first_name: { type: DataTypes.STRING, allowNull: false },
  last_name: { type: DataTypes.STRING, allowNull: false },
  email: { type: DataTypes.STRING, allowNull: false, unique: true },
  phone: { type: DataTypes.STRING, allowNull: true }, // Changed to true
  background: { type: DataTypes.TEXT, allowNull: true }, // Changed to true
  goals: { type: DataTypes.TEXT, allowNull: true }, // Changed to true
  preferences: { type: DataTypes.TEXT, allowNull: true },
  application_status: {
    type: DataTypes.ENUM('pending', 'approved', 'active', 'rejected'),
    defaultValue: 'pending',
  },
  email_verified: { type: DataTypes.BOOLEAN, defaultValue: false },
  password_hash: { type: DataTypes.STRING, allowNull: true }, // Must be true initially
  verification_token: { type: DataTypes.STRING, allowNull: true },
  verification_token_expires: { type: DataTypes.DATE, allowNull: true },
  // Cohorts and privacy (added by scripts/migrateCohorts.js on existing databases)
  cohort_id: { type: DataTypes.INTEGER, allowNull: true },
  anonymised_at: { type: DataTypes.DATE, allowNull: true },
  email_hash: { type: DataTypes.STRING(64), allowNull: true },
  priority: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  previous_application_id: { type: DataTypes.INTEGER, allowNull: true },
  // Round 2: applied | shortlisted | documents_submitted | accepted | not_accepted (null = before Round 2 existed)
  stage: { type: DataTypes.STRING(32), allowNull: true },
  round2_token_hash: { type: DataTypes.STRING(64), allowNull: true },
  outcome_notified_at: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: 'mentees',
  indexes: [{ fields: ['email_hash'] }],
  timestamps: true,
  underscored: true,
});

Mentee.associate = (models) => {
  Mentee.hasMany(models.Match, { foreignKey: 'mentee_id', as: 'Matches' });
  Mentee.hasMany(models.ProgressEntry, { foreignKey: 'mentee_id', as: 'ProgressEntries' });
  Mentee.belongsTo(models.Cohort, { foreignKey: 'cohort_id', as: 'Cohort', constraints: false });
  Mentee.hasMany(models.Round2Document, { foreignKey: 'mentee_id', as: 'Documents', constraints: false });
  Mentee.hasOne(models.Interview, { foreignKey: 'mentee_id', as: 'Interview', constraints: false });
};

module.exports = Mentee;