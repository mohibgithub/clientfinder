'use strict';
const express = require('express');

/* ── USAGE ROUTER ───────────────────────────────────────── */
const usageRouter = express.Router();
const UsageCtrl   = require('../controllers/usageController');
usageRouter.post('/',      UsageCtrl.increment);
usageRouter.get ('/:email',UsageCtrl.getUsage);
module.exports = usageRouter;
