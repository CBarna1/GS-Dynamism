const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

const jsonArray = (field) => ({
  type: DataTypes.TEXT,
  allowNull: true,
  get() {
    const raw = this.getDataValue(field);
    if (raw == null) return null;
    try { return JSON.parse(raw); } catch { return null; }
  },
  set(value) { this.setDataValue(field, value == null ? null : JSON.stringify(value)); },
});

/**
 * A mentee's work for one challenge (one row per mentee per challenge). The file,
 * if any, is stored under PORTAL_FILES_DIR. Grading ticks criteria_met (one boolean
 * per criterion); passed = all met. A supervisor can mark it checked with a note.
 */
const ChallengeSubmission = sequelize.define('ChallengeSubmission', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  challenge_id: { type: DataTypes.INTEGER, allowNull: false },
  mentee_id: { type: DataTypes.INTEGER, allowNull: false },
  body: { type: DataTypes.TEXT, allowNull: true },
  stored_name: { type: DataTypes.STRING(64), allowNull: true },
  original_name: { type: DataTypes.STRING(255), allowNull: true },
  mime: { type: DataTypes.STRING(128), allowNull: true },
  size: { type: DataTypes.INTEGER, allowNull: true },
  submitted_at: { type: DataTypes.DATE, allowNull: false },
  criteria_met: jsonArray('criteria_met'),
  feedback: { type: DataTypes.TEXT, allowNull: true },
  passed: { type: DataTypes.BOOLEAN, allowNull: true },
  graded_by: { type: DataTypes.INTEGER, allowNull: true },
  graded_at: { type: DataTypes.DATE, allowNull: true },
  checked_by: { type: DataTypes.INTEGER, allowNull: true },
  checked_at: { type: DataTypes.DATE, allowNull: true },
  supervisor_note: { type: DataTypes.TEXT, allowNull: true },
}, {
  tableName: 'challenge_submissions',
  timestamps: true,
  underscored: true,
  indexes: [{ unique: true, fields: ['challenge_id', 'mentee_id'] }],
});

// For lookups only (constraints: false adds no foreign key to the table)
ChallengeSubmission.associate = (models) => {
  ChallengeSubmission.belongsTo(models.Mentee, { foreignKey: 'mentee_id', as: 'Mentee', constraints: false });
};

module.exports = ChallengeSubmission;
