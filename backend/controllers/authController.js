/**
 * ClientFinder — authController.js
 * Handles signup, login, plan updates, and session validation.
 * Uses crypto.scrypt for hashing — no bcrypt dependency needed.
 */
'use strict';

const crypto = require('crypto');
const DB     = require('../data/db');

const PLAN_LIMITS = { free: 10, pro: 100, premium: 999999 };

/* ── Password helpers ───────────────────────────────────── */
function hashPw(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPw(password, stored) {
  try {
    const [salt, hash] = stored.split(':');
    const attempt = crypto.scryptSync(password, salt, 64).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(attempt, 'hex'));
  } catch { return false; }
}

/* ── HMAC token (no jwt package needed) ────────────────── */
const SECRET = process.env.JWT_SECRET || 'cf_dev_secret_' + crypto.randomBytes(8).toString('hex');

function makeToken(email) {
  const payload = Buffer.from(JSON.stringify({ email, iat: Date.now() })).toString('base64');
  const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  try {
    const [payload, sig] = token.split('.');
    const expected = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    return JSON.parse(Buffer.from(payload, 'base64').toString());
  } catch { return null; }
}

/* ── Remove password hash before sending user to client ── */
function safe(user) {
  if (!user) return null;
  const { passwordHash, ...rest } = user;
  /* Attach a computed 'remaining' field for convenience */
  const limit = PLAN_LIMITS[rest.plan] || PLAN_LIMITS.free;
  rest.remaining = limit === 999999 ? 'unlimited' : Math.max(0, limit - (rest.usage || 0));
  return rest;
}

/* ── Validation ─────────────────────────────────────────── */
function isEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); }
function isStrongEnough(v) { return v && v.length >= 8; }

/* ══════════════════════════════════════════════════════════
   CONTROLLER
══════════════════════════════════════════════════════════ */
const AuthCtrl = {

  /* POST /api/auth/signup */
  signup(req, res) {
    const { name, email, password, plan = 'free' } = req.body;

    if (!name || !name.trim())     return res.status(400).json({ success: false, error: 'Name is required' });
    if (!isEmail(email))           return res.status(400).json({ success: false, error: 'Invalid email address' });
    if (!isStrongEnough(password)) return res.status(400).json({ success: false, error: 'Password must be at least 8 characters' });
    if (!['free','pro','premium'].includes(plan)) return res.status(400).json({ success: false, error: 'Invalid plan' });

    const normalEmail = email.trim().toLowerCase();

    if (DB.findOne('users', u => u.email === normalEmail)) {
      return res.status(409).json({ success: false, error: 'exists', message: 'Email already registered' });
    }

    const user = {
      id:            crypto.randomUUID(),
      name:          name.trim(),
      email:         normalEmail,
      passwordHash:  hashPw(password),
      plan,
      usage:         0,
      totalSearches: 0,
      createdAt:     new Date().toISOString(),
    };

    DB.insert('users', user);

    const token = makeToken(normalEmail);
    res.cookie('cf_token', token, { httpOnly: true, maxAge: 7 * 24 * 3600 * 1000, sameSite: 'lax' });
    return res.json({ success: true, token, user: safe(user) });
  },

  /* POST /api/auth/login */
  login(req, res) {
    const { email, password } = req.body;
    if (!isEmail(email) || !password) {
      return res.status(400).json({ success: false, error: 'Email and password are required' });
    }

    const normalEmail = email.trim().toLowerCase();
    const user = DB.findOne('users', u => u.email === normalEmail);

    if (!user || !verifyPw(password, user.passwordHash)) {
      return res.status(401).json({ success: false, error: 'credentials', message: 'Incorrect email or password' });
    }

    const token = makeToken(normalEmail);
    res.cookie('cf_token', token, { httpOnly: true, maxAge: 7 * 24 * 3600 * 1000, sameSite: 'lax' });
    return res.json({ success: true, token, user: safe(user) });
  },

  /* POST /api/auth/plan — change user plan */
  updatePlan(req, res) {
    const { email, plan } = req.body;
    if (!isEmail(email)) return res.status(400).json({ success: false, error: 'Invalid email' });
    if (!['free','pro','premium'].includes(plan)) return res.status(400).json({ success: false, error: 'Invalid plan' });

    const normalEmail = email.trim().toLowerCase();
    const changed = DB.update('users', u => u.email === normalEmail, { plan, usage: 0 });
    if (!changed) return res.status(404).json({ success: false, error: 'User not found' });

    const user = DB.findOne('users', u => u.email === normalEmail);
    return res.json({ success: true, user: safe(user) });
  },

  /* GET /api/auth/me — returns fresh user data from DB */
  getMe(req, res) {
    /* Accept token from cookie OR Authorization header */
    const raw = (req.cookies && req.cookies.cf_token) ||
                (req.headers.authorization || '').replace('Bearer ', '').trim();

    if (!raw) return res.status(401).json({ success: false, error: 'Not authenticated' });

    const payload = verifyToken(raw);
    if (!payload) return res.status(401).json({ success: false, error: 'Invalid or expired token' });

    const user = DB.findOne('users', u => u.email === payload.email);
    if (!user) return res.status(404).json({ success: false, error: 'User not found' });

    return res.json({ success: true, user: safe(user) });
  },
};

module.exports = AuthCtrl;
