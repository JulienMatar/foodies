const menuModule = require('../modules/menu.module');

// GET /api/menu
async function getAll(req, res) {
  const menu = await menuModule.findAll();
  res.json(menu);
}

module.exports = { getAll };
