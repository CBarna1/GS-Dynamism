const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

/**
 * A Round 2 interview (one per applicant). `sequence` goes up on every change so
 * calendar invites update in place; `invited_at` is when the latest invitation or
 * update went out (reminders due before it are not sent).
 */
const Interview = sequelize.define('Interview', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  mentee_id: { type: DataTypes.INTEGER, allowNull: false, unique: true },
  starts_at: { type: DataTypes.DATE, allowNull: false },
  duration_minutes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 45 },
  meeting_link: { type: DataTypes.STRING(500), allowNull: true },
  sequence: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  invited_at: { type: DataTypes.DATE, allowNull: false },
  cancelled_at: { type: DataTypes.DATE, allowNull: true },
}, { tableName: 'interviews', timestamps: true, underscored: true });

Interview.associate = (models) => {
  Interview.belongsTo(models.Mentee, { foreignKey: 'mentee_id', as: 'Mentee', constraints: false });
  Interview.belongsToMany(models.Panelist, {
    through: models.InterviewPanelist, as: 'Panel', foreignKey: 'interview_id', otherKey: 'panelist_id', constraints: false,
  });
};

module.exports = Interview;
