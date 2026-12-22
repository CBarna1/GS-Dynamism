const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

/**
 * A document uploaded in the portal.
 *  - owner_role mentee: the mentee's own (owner_id = mentees.id); seen by them, their mentor, supervisor, admins.
 *  - owner_role mentor: owner_id = users.id, mentor_id = mentors.id; for one mentee (mentee_id) or all their mentees.
 *  - owner_role admin: a resource for a whole cohort (cohort_id); seen by its mentees, their mentors and supervisors.
 * The file lives under PORTAL_FILES_DIR/<file_folder>/<stored_name>; file_folder is a cohort number or "none".
 */
const PortalDocument = sequelize.define('PortalDocument', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  owner_role: { type: DataTypes.STRING(16), allowNull: false },
  owner_id: { type: DataTypes.INTEGER, allowNull: false },
  mentor_id: { type: DataTypes.INTEGER, allowNull: true },
  mentee_id: { type: DataTypes.INTEGER, allowNull: true },
  cohort_id: { type: DataTypes.INTEGER, allowNull: true },
  title: { type: DataTypes.STRING(200), allowNull: false },
  stored_name: { type: DataTypes.STRING(64), allowNull: false },
  original_name: { type: DataTypes.STRING(255), allowNull: false },
  mime: { type: DataTypes.STRING(128), allowNull: false },
  size: { type: DataTypes.INTEGER, allowNull: false },
  file_folder: { type: DataTypes.STRING(16), allowNull: false },
}, {
  tableName: 'portal_documents',
  timestamps: true,
  underscored: true,
});

module.exports = PortalDocument;
