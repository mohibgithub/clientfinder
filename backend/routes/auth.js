/**
 * ClientFinder — Auth Routes
 * POST /api/auth/signup
 * POST /api/auth/login
 * POST /api/auth/plan
 * GET  /api/auth/me
 */
'use strict';

const express = require('express');
const router  = express.Router();
const AuthCtrl = require('../controllers/authController');

router.post('/signup', AuthCtrl.signup);
router.post('/login',  AuthCtrl.login);
router.post('/plan',   AuthCtrl.updatePlan);
router.get ('/me',     AuthCtrl.getMe);

module.exports = router;
