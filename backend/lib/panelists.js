/** Interview panelists: a reusable list. Removing one hides them from new interviews only. */
const { CohortError } = require('./cohortService');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BAD_INPUT = "Enter the panelist's name and a valid email";

function clean({ name, email } = {}) {
  const n = String(name ?? '').trim();
  const e = String(email ?? '').trim().toLowerCase();
  if (!n || n.length > 120 || !EMAIL.test(e) || e.length > 255) throw new CohortError(400, BAD_INPUT);
  return { name: n, email: e };
}

const listPanelists = async (models) => models.Panelist.findAll({
  where: { removed_at: null }, attributes: ['id', 'name', 'email'], order: [['name', 'ASC']], raw: true,
});

async function assertUnique(models, email, exceptId) {
  const active = await models.Panelist.findAll({ where: { removed_at: null } });
  if (active.some((p) => p.id !== exceptId && p.email.toLowerCase() === email)) {
    throw new CohortError(409, 'A panelist with this email already exists');
  }
}

async function findActive(models, id) {
  const p = await models.Panelist.findByPk(id);
  if (!p || p.removed_at) throw new CohortError(404, 'Panelist not found');
  return p;
}

async function addPanelist(models, input) {
  const data = clean(input);
  await assertUnique(models, data.email);
  return models.Panelist.create(data);
}

async function updatePanelist(models, id, input) {
  const p = await findActive(models, id);
  const data = clean(input);
  await assertUnique(models, data.email, p.id);
  return p.update(data);
}

async function removePanelist(models, id) {
  const p = await findActive(models, id);
  await p.update({ removed_at: new Date() });
  return { removed: p.id };
}

module.exports = { listPanelists, addPanelist, updatePanelist, removePanelist };
