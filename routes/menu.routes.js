const express = require('express');

const menuController = require('../controller/menu.controller');

const router = express.Router();

// every line of every menu in one answer (one restaurant's menu: GET /api/restaurants/:id)
router.get('/', menuController.getAll);

module.exports = router;
