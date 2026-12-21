const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

/** A reminder that was sent: recipient 'applicant' or 'panelist:<id>', kind '24h' | '1h'. Recorded only after sending. */
const InterviewReminder = sequelize.define('InterviewReminder', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  interview_id: { type: DataTypes.INTEGER, allowNull: false },
  recipient: { type: DataTypes.STRING(32), allowNull: false },
  kind: { type: DataTypes.STRING(8), allowNull: false },
  sent_at: { type: DataTypes.DATE, allowNull: false },
}, {
  tableName: 'interview_reminders',
  timestamps: false,
  underscored: true,
  indexes: [{ unique: true, fields: ['interview_id', 'recipient', 'kind'] }],
});

module.exports = InterviewReminder;
