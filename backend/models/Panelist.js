const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

/** An interview panelist (name + email). Removing one sets removed_at; past interviews keep them. */
const Panelist = sequelize.define('Panelist', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING(120), allowNull: false },
  email: { type: DataTypes.STRING(255), allowNull: false },
  removed_at: { type: DataTypes.DATE, allowNull: true },
}, { tableName: 'panelists', timestamps: true, underscored: true });

module.exports = Panelist;
