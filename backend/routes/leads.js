'use strict';

/**
 * routes/leads.js
 *
 * POST /api/leads   body: { niche, location, limit?, filters?, email? }
 * GET  /api/leads   query: ?niche=plumber&location=jaipur
 *
 * Both methods work — GET is useful for quick browser/curl testing.
 */

const express = require('express');
const router  = express.Router();

// ── Load controller — crash immediately with a useful message if missing ──
const LeadsCtrl = require('../controllers/leadsController');

// Validate the export has the right shape before Express registers the route
if (!LeadsCtrl || typeof LeadsCtrl.search !== 'function') {
  throw new Error(
    '[leads.js] leadsController does not export { search: function }. ' +
    `Got keys: [${Object.keys(LeadsCtrl || {}).join(', ')}]`
  );
}

console.log('✅ leadsController.search attached to router');

// ── Debug middleware — fires for EVERY request to /api/leads ─────────────
router.use((req, _res, next) => {
  console.log(`\n[leads route] HIT — ${req.method} ${req.originalUrl}`);
  if (req.method === 'POST') {
    console.log('[leads route] body:', JSON.stringify(req.body || {}).slice(0, 200));
  } else {
    console.log('[leads route] query:', req.query);
  }
  next();
});

// ── Route handlers ───────────────────────────────────────────────────────
router.post('/', LeadsCtrl.search);   // preferred — body carries filters
router.get ('/', LeadsCtrl.search);   // GET works too — reads from req.query

module.exports = router;
