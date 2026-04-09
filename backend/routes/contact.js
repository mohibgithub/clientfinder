'use strict';
const express = require('express');
const router  = express.Router();
const ContactCtrl = require('../controllers/contactController');
router.post('/', ContactCtrl.submit);
module.exports = router;
