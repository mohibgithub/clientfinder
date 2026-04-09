/**
 * ClientFinder SaaS — Backend Server
 *
 * HOW TO RUN (from project root):
 *   npm start          →  node backend/server.js
 *
 * HOW TO ACCESS (IMPORTANT — do NOT use Live Server):
 *   http://localhost:3000        ← open THIS in browser, not port 5501
 *   http://localhost:3000/api/health
 *   http://localhost:3000/api/leads?niche=plumber&location=jaipur
 */

// ── dotenv: use __dirname so .env is found regardless of CWD ──
// This fixes the bug where `npm start` (run from project root) could not
// find backend/.env because dotenv was looking in the wrong directory.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

'use strict';

const express = require('express');
const crypto  = require('crypto');

const app  = express();
const PORT = process.env.PORT || 3000;

// ── Startup: warn immediately if API key is missing ──────────
if (!process.env.GOOGLE_API_KEY) {
  console.warn('\n⚠️  WARNING: GOOGLE_API_KEY is not set in backend/.env');
  console.warn('   /api/leads will return a 500 error until you set it.\n');
}

// ════════════════════════════════════════════════════════════════
//  LOAD ROUTE MODULES — each wrapped so a single bad file
//  does not silently kill the whole server
// ════════════════════════════════════════════════════════════════
function loadRoute(name) {
  try {
    const r = require(`./routes/${name}`);
    console.log(`✅ routes/${name} loaded`);
    return r;
  } catch (e) {
    console.error(`❌ routes/${name} FAILED TO LOAD: ${e.message}`);
    // Return a fallback router that explains the problem as JSON
    const fallback = express.Router();
    fallback.all('*', (_req, res) =>
      res.status(503).json({
        success: false,
        error:   `Route /api/${name} failed to load: ${e.message}`,
      })
    );
    return fallback;
  }
}

const authRoutes    = loadRoute('auth');
const usageRoutes   = loadRoute('usage');
const contactRoutes = loadRoute('contact');
const leadsRoutes   = loadRoute('leads');
const historyRoutes = loadRoute('history');

// ════════════════════════════════════════════════════════════════
//  MIDDLEWARE — registered before every route
// ════════════════════════════════════════════════════════════════

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// Cookie parser (no external dependency)
app.use((req, _res, next) => {
  req.cookies = {};
  (req.headers.cookie || '').split(';').forEach(pair => {
    const idx = pair.indexOf('=');
    if (idx < 0) return;
    try {
      req.cookies[pair.slice(0, idx).trim()] =
        decodeURIComponent(pair.slice(idx + 1).trim());
    } catch { /* ignore malformed cookie */ }
  });
  next();
});

// CORS — allow requests from both localhost:3000 and localhost:5501
app.use((req, res, next) => {
  const origin = req.headers.origin;
  // Allow any localhost origin (dev) or same-origin (prod)
  if (!origin || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    res.header('Access-Control-Allow-Origin', origin || '*');
  }
  res.header('Access-Control-Allow-Credentials', 'true');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

// Rate limiter — 60 req/min per IP per path
const _hits = new Map();
setInterval(() => {
  const now = Date.now();
  _hits.forEach((v, k) => { if (v.reset < now) _hits.delete(k); });
}, 5 * 60 * 1000);

app.use('/api', (req, res, next) => {
  const key = `${req.ip}:${req.path}`;
  const now = Date.now();
  const rec = _hits.get(key) || { count: 0, reset: now + 60_000 };
  if (now > rec.reset) { rec.count = 0; rec.reset = now + 60_000; }
  rec.count++;
  _hits.set(key, rec);
  if (rec.count > 60) {
    return res.status(429).json({ success: false, error: 'Too many requests. Wait a minute.' });
  }
  next();
});

// Debug log — prints every /api request to terminal
app.use('/api', (req, _res, next) => {
  const body = req.method === 'POST'
    ? JSON.stringify(req.body || {}).slice(0, 150)
    : '';
  console.log(`[API] ${req.method} ${req.originalUrl}${body ? '  body: ' + body : ''}`);
  next();
});

// ════════════════════════════════════════════════════════════════
//  API ROUTES
//  MUST be registered BEFORE express.static()
//  If express.static() comes first, it serves index.html for every
//  unmatched path — including /api/leads — giving you 404+HTML.
// ════════════════════════════════════════════════════════════════

app.use('/api/auth',    authRoutes);
app.use('/api/usage',   usageRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/leads',   leadsRoutes);
app.use('/api/history', historyRoutes);

// Health check — always returns JSON, confirms server + API key status
app.get('/api/health', (_req, res) =>
  res.json({
    success: true,
    status:  'ok',
    ts:      new Date().toISOString(),
    apiKey:  process.env.GOOGLE_API_KEY ? 'SET' : 'NOT SET — add to backend/.env',
  })
);

// Catch-all for unknown /api/* — returns JSON, never HTML
// This MUST come after all real /api routes but BEFORE express.static
app.use('/api', (_req, res) =>
  res.status(404).json({ success: false, error: 'API route not found' })
);

// ════════════════════════════════════════════════════════════════
//  STATIC FILE SERVER — registered AFTER all /api routes
// ════════════════════════════════════════════════════════════════

const FRONTEND = path.join(__dirname, '..', 'frontend');
app.use(express.static(FRONTEND, {
  etag:         true,
  lastModified: true,
  index:        'index.html',
}));

// SPA fallback — only for non-/api paths
app.get('*', (_req, res) =>
  res.sendFile(path.join(FRONTEND, 'index.html'))
);

// ════════════════════════════════════════════════════════════════
//  GLOBAL ERROR HANDLER
// ════════════════════════════════════════════════════════════════

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error('[Server Error]', err.stack || err.message);
  res.status(err.status || 500).json({
    success: false,
    error:   process.env.NODE_ENV === 'production'
               ? 'An unexpected error occurred.'
               : err.message,
  });
});

// ════════════════════════════════════════════════════════════════
//  START
// ════════════════════════════════════════════════════════════════

app.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════════════════╗
║  ⚡  ClientFinder running                            ║
╠══════════════════════════════════════════════════════╣
║  Open in browser:  http://localhost:${PORT}              ║
║  Health check:     http://localhost:${PORT}/api/health   ║
║  Test leads:       http://localhost:${PORT}/api/leads    ║
║                    ?niche=plumber&location=jaipur    ║
╠══════════════════════════════════════════════════════╣
║  ⚠️   DO NOT open via Live Server (port 5501)        ║
║      Always use http://localhost:${PORT}                 ║
╠══════════════════════════════════════════════════════╣
║  GOOGLE_API_KEY: ${process.env.GOOGLE_API_KEY ? '✅ SET               ' : '❌ NOT SET — edit backend/.env'}           ║
╚══════════════════════════════════════════════════════╝
  `);
});

module.exports = app;
