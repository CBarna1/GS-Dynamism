const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

/**
 * A Round 2 file (CV or personal statement). The file lives in the private
 * Round 2 directory under `stored_name`; never under public/.
 */
const Round2Document = sequelize.define('Round2Document', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  mentee_id: { type: DataTypes.INTEGER, allowNull: false },
  kind: { type: DataTypes.STRING(8), allowNull: false }, // 'cv' | 'ps'
  stored_name: { type: DataTypes.STRING(200), allowNull: false },
  original_name: { type: DataTypes.STRING(255), allowNull: false },
  mime: { type: DataTypes.STRING(100), allowNull: false },
  size: { type: DataTypes.INTEGER, allowNull: false },
}, {
  tableName: 'round2_documents',
  timestamps: true,
  underscored: true,
  indexes: [{ unique: true, fields: ['mentee_id', 'kind'] }],
});

Round2Document.associate = (models) => {
  Round2Document.belongsTo(models.Mentee, { foreignKey: 'mentee_id', as: 'Mentee', constraints: false });
};

module.exports = Round2Document;
