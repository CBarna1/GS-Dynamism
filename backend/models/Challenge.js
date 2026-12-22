const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

/**
 * A challenge mentees submit work for. mentor_id null = a programme challenge set by
 * admins for a cohort; otherwise set by that mentor for the mentees paired with them.
 * criteria is a JSON array of strings; a submission passes when every one is met.
 */
const Challenge = sequelize.define('Challenge', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  cohort_id: { type: DataTypes.INTEGER, allowNull: true },
  mentor_id: { type: DataTypes.INTEGER, allowNull: true },
  title: { type: DataTypes.STRING(200), allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: true },
  criteria: {
    type: DataTypes.TEXT,
    allowNull: false,
    get() {
      try { return JSON.parse(this.getDataValue('criteria')) || []; } catch { return []; }
    },
    set(value) { this.setDataValue('criteria', JSON.stringify(value || [])); },
  },
  due_at: { type: DataTypes.DATE, allowNull: true },
  created_by: { type: DataTypes.INTEGER, allowNull: true },
}, {
  tableName: 'challenges',
  timestamps: true,
  underscored: true,
});

module.exports = Challenge;
