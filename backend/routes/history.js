'use strict';

/**
 * routes/history.js
 *
 * GET    /api/history?email=user@example.com
 * POST   /api/history   { email, niche, location, leadsCount, leadsSample }
 * DELETE /api/history?email=user@example.com&id=<uuid>
 *
 * FIX: DB is now loaded with try/catch so a corrupt db.js or
 * missing data directory never crashes the server on startup.
 */

const express = require('express');
const crypto  = require('crypto');
const router  = express.Router();

// ── DB wrapped in try/catch — server stays alive even if db.js fails ────
let DB = null;
try {
  DB = require('../data/db');
  console.log('✅ history.js: DB loaded');
} catch (e) {
  console.error('❌ history.js: could not load db.js —', e.message);
  // DB stays null — every handler returns 503 below
}

// ── Helpers ──────────────────────────────────────────────────────────────
function isEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '')); }
function sanitise(v, max = 200) {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}
function dbUnavailable(res) {
  return res.status(503).json({ success: false, error: 'Database unavailable' });
}

// ── GET /api/history?email= ──────────────────────────────────────────────
router.get('/', (req, res) => {
  if (!DB) return dbUnavailable(res);

  const email = sanitise(req.query.email).toLowerCase();
  if (!isEmail(email)) {
    return res.status(400).json({ success: false, error: 'Valid email is required' });
  }

  const page  = Math.max(1, parseInt(req.query.page  || '1',  10));
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit || '20', 10)));
  const skip  = (page - 1) * limit;

  try {
    const all     = DB.findAll('history', h => h.email === email)
                      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const total   = all.length;
    const records = all.slice(skip, skip + limit);

    return res.json({
      success: true,
      email,
      total,
      page,
      limit,
      pages:   Math.ceil(total / limit) || 1,
      history: records,
    });
  } catch (e) {
    console.error('[history GET]', e.message);
    return res.status(500).json({ success: false, error: 'Failed to read history' });
  }
});

// ── POST /api/history ────────────────────────────────────────────────────
router.post('/', (req, res) => {
  if (!DB) return dbUnavailable(res);

  const { email, niche, location, leadsCount = 0, leadsSample = [] } = req.body || {};

  if (!isEmail(email))      return res.status(400).json({ success: false, error: 'Valid email is required' });
  if (!sanitise(niche))     return res.status(400).json({ success: false, error: 'niche is required' });
  if (!sanitise(location))  return res.status(400).json({ success: false, error: 'location is required' });

  try {
    const entry = {
      id:          crypto.randomUUID(),
      email:       email.trim().toLowerCase(),
      niche:       sanitise(niche, 100),
      location:    sanitise(location, 100),
      query:       `${sanitise(niche, 100)} in ${sanitise(location, 100)}`,
      leadsCount:  Number(leadsCount) || 0,
      leadsSample: Array.isArray(leadsSample) ? leadsSample.slice(0, 5) : [],
      createdAt:   new Date().toISOString(),
    };
    DB.insert('history', entry);
    return res.json({ success: true, id: entry.id });
  } catch (e) {
    console.error('[history POST]', e.message);
    return res.status(500).json({ success: false, error: 'Failed to save history entry' });
  }
});

// ── DELETE /api/history?email=&id= ──────────────────────────────────────
router.delete('/', (req, res) => {
  if (!DB) return dbUnavailable(res);

  const email = sanitise(req.query.email).toLowerCase();
  const id    = sanitise(req.query.id);
  if (!isEmail(email)) return res.status(400).json({ success: false, error: 'Valid email is required' });
  if (!id)             return res.status(400).json({ success: false, error: 'id is required' });

  try {
    const removed = DB.remove('history', h => h.id === id && h.email === email);
    return res.json({ success: true, removed });
  } catch (e) {
    console.error('[history DELETE]', e.message);
    return res.status(500).json({ success: false, error: 'Failed to delete history entry' });
  }
});

module.exports = router;
