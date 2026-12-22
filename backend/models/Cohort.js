const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

/**
 * A numbered programme intake (Cohort 6, 7, ...). Status is derived from the
 * dates (lib/cohortStatus.js), never stored.
 */
const Cohort = sequelize.define('Cohort', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  number: { type: DataTypes.INTEGER, allowNull: false, unique: true },
  applications_open_at: { type: DataTypes.DATE, allowNull: true },
  applications_close_at: { type: DataTypes.DATE, allowNull: true },
  ended_at: { type: DataTypes.DATE, allowNull: true },
  ended_by: { type: DataTypes.INTEGER, allowNull: true },
  round2_deadline: { type: DataTypes.DATE, allowNull: true }, // uploads allowed while now < deadline
  programme_starts_on: { type: DataTypes.DATEONLY, allowNull: true }, // week 1 of the 12-week programme
}, {
  tableName: 'cohorts',
  timestamps: true,
  underscored: true,
});

Cohort.associate = (models) => {
  Cohort.hasMany(models.Mentee, { foreignKey: 'cohort_id', as: 'Mentees', constraints: false });
};

module.exports = Cohort;
