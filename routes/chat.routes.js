const express = require('express');

const chatController = require('../controller/chat.controller');
const validateChat = require('../middlewares/validateChat');
const { chatLimit } = require('../middlewares/rateLimit');

const router = express.Router();

// needs a login (signInGate in app.js); 6 questions per minute per visitor
router.post('/', chatLimit, validateChat, chatController.ask);
router.get('/status', chatController.status);

module.exports = router;
