const express = require('express');

const authController = require('../controller/auth.controller');
const { requireUser } = require('../middlewares/auth');
const {
  validateRegister, validateVerify, validateLogin, validateForgot, validateReset, validateDelete,
} = require('../middlewares/validateAuth');
const { authLimit } = require('../middlewares/rateLimit');

const router = express.Router();

// authLimit: 10 tries per 15 minutes per visitor, so passwords can't be guessed by trying thousands of them
router.post('/register', authLimit, validateRegister, authController.register);
router.post('/verify', authLimit, validateVerify, authController.verify);
router.post('/login', authLimit, validateLogin, authController.login);
router.get('/email/status', authController.emailStatus);
router.post('/forgot', authLimit, validateForgot, authController.forgot);
router.post('/reset', authLimit, validateReset, authController.reset);
router.post('/logout', requireUser, authController.logout);
router.get('/me', requireUser, authController.me);
router.post('/delete', requireUser, authLimit, validateDelete, authController.deleteAccount);
router.get('/google/status', authController.googleStatus);
router.get('/google', authController.googleStart);
router.get('/google/callback', authController.googleCallback);

module.exports = router;
