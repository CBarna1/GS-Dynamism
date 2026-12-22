const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

/** A note from a supervisor to management, read by admins on the Supervisors page. */
const SupervisorReport = sequelize.define('SupervisorReport', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  supervisor_id: { type: DataTypes.INTEGER, allowNull: false }, // users.id
  body: { type: DataTypes.TEXT, allowNull: false },
}, {
  tableName: 'supervisor_reports',
  timestamps: true,
  underscored: true,
});

module.exports = SupervisorReport;
