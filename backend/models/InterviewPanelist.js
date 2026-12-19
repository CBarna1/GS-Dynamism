const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

/** Who sits on an interview's panel. */
const InterviewPanelist = sequelize.define('InterviewPanelist', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  interview_id: { type: DataTypes.INTEGER, allowNull: false },
  panelist_id: { type: DataTypes.INTEGER, allowNull: false },
}, {
  tableName: 'interview_panelists',
  timestamps: true,
  underscored: true,
  indexes: [{ unique: true, fields: ['interview_id', 'panelist_id'] }],
});

module.exports = InterviewPanelist;
