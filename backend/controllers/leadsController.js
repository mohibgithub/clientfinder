'use strict';

/**
 * ClientFinder — leadsController.js
 * Fetches real business leads via Google Places API.
 * Deducts credits and saves history on every successful search.
 */

const https  = require('https');
const crypto = require('crypto');

/* DB is optional — history/credits skipped if unavailable */
let DB = null;
try { DB = require('../data/db'); }
catch (e) { console.warn('[leadsController] db.js unavailable:', e.message); }

/* ── Config ──────────────────────────────────────────────── */
const URL_TEXT_SEARCH   = 'https://maps.googleapis.com/maps/api/place/textsearch/json';
const URL_PLACE_DETAILS = 'https://maps.googleapis.com/maps/api/place/details/json';
const DEFAULT_LIMIT     = 10;
const MAX_LIMIT         = 20;
const TIMEOUT_MS        = 9_000;
const CACHE_TTL_MS      = 5 * 60 * 1_000;
const PLAN_LIMITS       = { free: 10, pro: 100, premium: Infinity };

/* ── In-memory cache ─────────────────────────────────────── */
const _cache = new Map();

function _cacheKey(query, filters) {
  return crypto.createHash('sha256')
    .update(query + JSON.stringify(filters))
    .digest('hex').slice(0, 16);
}
function _cacheGet(key) {
  const e = _cache.get(key);
  if (!e) return null;
  if (Date.now() > e.expiresAt) { _cache.delete(key); return null; }
  return e.leads;
}
function _cacheSet(key, leads) {
  _cache.set(key, { leads, expiresAt: Date.now() + CACHE_TTL_MS });
  if (_cache.size > 200) _cache.delete(_cache.keys().next().value);
}

/* ── HTTP helper (no axios dep) ─────────────────────────── */
function httpGet(url) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Google API timed out')), TIMEOUT_MS);
    https.get(url, res => {
      let raw = '';
      res.on('data', c => { raw += c; });
      res.on('end', () => {
        clearTimeout(timer);
        try { resolve(JSON.parse(raw)); }
        catch { reject(new Error('Google API returned invalid JSON')); }
      });
    }).on('error', err => { clearTimeout(timer); reject(err); });
  });
}

/* ── Input helpers ───────────────────────────────────────── */
function sanitise(v, max = 120) {
  return typeof v === 'string' ? v.trim().slice(0, max).replace(/[<>"'`]/g, '') : '';
}
function parseFilters(raw = {}) {
  return {
    onlyPhone: raw.phone  === true || raw.phone  === 'true',
    noWebsite: raw.nosite === true || raw.nosite === 'true',
    minRating: (raw.rating === true || raw.rating === 'true') ? 4.0 : 0,
  };
}

/* ── Google Places — Text Search ────────────────────────── */
async function textSearch(query, apiKey) {
  const qs   = new URLSearchParams({ query, key: apiKey });
  const data = await httpGet(`${URL_TEXT_SEARCH}?${qs}`);
  console.log(`[textSearch] "${query}" → status:${data.status} results:${(data.results||[]).length}`);
  if (data.status === 'REQUEST_DENIED') {
    const e = new Error(data.error_message || 'API key rejected'); e.code = 'API_KEY_INVALID'; e.status = 500; throw e;
  }
  if (data.status === 'OVER_QUERY_LIMIT') {
    const e = new Error('Google quota exceeded'); e.code = 'QUOTA_EXCEEDED'; e.status = 429; throw e;
  }
  return data.results || [];
}

/* ── Google Places — Place Details ──────────────────────── */
async function placeDetails(placeId, apiKey) {
  const qs   = new URLSearchParams({ place_id: placeId, fields: 'formatted_phone_number,website,rating,user_ratings_total,opening_hours', key: apiKey });
  const data = await httpGet(`${URL_PLACE_DETAILS}?${qs}`);
  if (data.status !== 'OK') return {};
  const r = data.result || {};
  return {
    phone:       r.formatted_phone_number  || null,
    website:     r.website                 || null,
    rating:      r.rating                  || null,
    reviewCount: r.user_ratings_total      || 0,
    openNow:     r.opening_hours?.open_now ?? null,
  };
}

/* ── Scoring ─────────────────────────────────────────────── */
function computeScore(d) {
  let s = 20;
  if (!d.website)              s += 38;
  if (!d.phone)                s +=  7;
  if ((d.reviewCount||0) < 10) s += 11;
  if ((d.rating||0) >= 4.5)    s += 14;
  if (d.openNow === false)      s +=  5;
  s += Math.floor(Math.random() * 9) - 4;
  return Math.min(99, Math.max(10, s));
}
function computeInsight(d) {
  if (!d.website)                  return 'No website found — high opportunity to pitch a web presence';
  if ((d.reviewCount||0) < 10)     return 'Fewer than 10 reviews — strong case for reputation management';
  if ((d.rating||0) >= 4.5)        return '4.5+ star rating — established business, pitch premium services';
  return 'Active business — approach with a value-first offer';
}

/* ── Build lead object ───────────────────────────────────── */
function buildLead(place, details) {
  const score   = computeScore(details);
  const insight = computeInsight(details);
  const website = details.website
    ? details.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
    : null;
  return {
    id:          place.place_id,
    name:        place.name              || 'Unknown Business',
    address:     place.formatted_address || 'Address not available',
    phone:       details.phone           || null,
    website,
    websiteUrl:  details.website         || null,
    rating:      details.rating          ?? place.rating ?? null,
    reviewCount: details.reviewCount     ?? place.user_ratings_total ?? 0,
    openNow:     details.openNow,
    score, insight,
    hasPhone:   !!details.phone,
    hasWebsite: !!(details.website),
    highIntent: !details.website && score >= 75,
    tags: [
      !details.website ? 'nosite' : '',
      !!details.phone  ? 'phone'  : '',
      score >= 80      ? 'high'   : '',
    ].filter(Boolean),
  };
}

/* ── Apply backend filters ───────────────────────────────── */
function applyFilters(leads, filters) {
  return leads.filter(l => {
    if (filters.onlyPhone && !l.hasPhone)                        return false;
    if (filters.noWebsite && l.hasWebsite)                       return false;
    if (filters.minRating && (l.rating||0) < filters.minRating) return false;
    return true;
  });
}

/* ── Save history ────────────────────────────────────────── */
function saveHistory(email, payload) {
  if (!email || !DB) return;
  try {
    DB.insert('history', {
      id:          crypto.randomUUID(),
      email:       email.toLowerCase(),
      niche:       payload.niche,
      location:    payload.location,
      query:       payload.query,
      leadsCount:  payload.leadsCount,
      leadsSample: (payload.leads || []).slice(0, 5).map(l => ({
        name: l.name, address: l.address, score: l.score,
      })),
      createdAt: new Date().toISOString(),
    });
  } catch (e) { console.error('[saveHistory]', e.message); }
}

/* ── Get remaining credits ───────────────────────────────── */
function getRemainingCredits(email) {
  if (!email || !DB) return null;
  try {
    const user  = DB.findOne('users', u => u.email === email);
    if (!user)  return null;
    const limit = PLAN_LIMITS[user.plan] || PLAN_LIMITS.free;
    return limit === Infinity ? 'unlimited' : Math.max(0, limit - (user.usage || 0));
  } catch { return null; }
}

/* ── Deduct one credit ───────────────────────────────────── */
function deductCredit(email) {
  if (!email || !DB) return true;
  try {
    const user  = DB.findOne('users', u => u.email === email.toLowerCase());
    if (!user)  return true;
    const limit = PLAN_LIMITS[user.plan] || PLAN_LIMITS.free;
    if ((user.usage || 0) >= limit) return false;
    DB.update('users', u => u.email === email.toLowerCase(),
      { usage: (user.usage||0) + 1, totalSearches: (user.totalSearches||0) + 1 });
    return true;
  } catch (e) { console.error('[deductCredit]', e.message); return true; }
}

/* ══════════════════════════════════════════════════════════
   MAIN CONTROLLER
══════════════════════════════════════════════════════════ */
const LeadsCtrl = {

  async search(req, res, next) {
    console.log(`\n[LeadsCtrl] ${req.method} — body:`, req.body, '— query:', req.query);

    try {
      /* 1. API key */
      const apiKey = process.env.GOOGLE_API_KEY;
      if (!apiKey || !apiKey.trim()) {
        return res.status(500).json({
          success: false, code: 'NO_API_KEY',
          error: 'GOOGLE_API_KEY is not set in backend/.env',
        });
      }

      /* 2. Parse inputs */
      const src      = req.method === 'POST' ? (req.body || {}) : req.query;
      const niche    = sanitise(src.niche    || '');
      const location = sanitise(src.location || '');
      const rawLimit = parseInt(src.limit    || DEFAULT_LIMIT, 10);
      const limit    = Math.min(isNaN(rawLimit) ? DEFAULT_LIMIT : rawLimit, MAX_LIMIT);
      const email    = sanitise(src.email    || '', 200).toLowerCase() || null;
      const filters  = parseFilters(typeof src.filters === 'object' ? src.filters : {});

      if (!niche)    return res.status(400).json({ success:false, code:'MISSING_NICHE',    error:'niche is required' });
      if (!location) return res.status(400).json({ success:false, code:'MISSING_LOCATION', error:'location is required' });

      /* 3. Credit check */
      if (email && DB) {
        const user = DB.findOne('users', u => u.email === email);
        if (user) {
          const planLimit = PLAN_LIMITS[user.plan] || PLAN_LIMITS.free;
          if ((user.usage||0) >= planLimit) {
            return res.status(403).json({
              success: false, code: 'NO_CREDITS',
              error: 'No credits remaining. Please upgrade your plan.',
              remaining: 0,
            });
          }
        }
      }

      /* 4. Cache */
      const query    = `${niche} in ${location}`;
      const cacheKey = _cacheKey(query, filters);
      const cached   = _cacheGet(cacheKey);
      if (cached) {
        console.log(`[LeadsCtrl] Cache hit: "${query}"`);
        deductCredit(email);
        saveHistory(email, { niche, location, query, leadsCount: cached.length, leads: cached });
        return res.json({
          success: true, query, total: cached.length, leads: cached,
          fromCache: true, remaining: getRemainingCredits(email),
        });
      }

      /* 5. Google Text Search */
      console.log(`[LeadsCtrl] Calling Google Places: "${query}"`);
      const rawResults = await textSearch(query, apiKey);

      if (!rawResults.length) {
        return res.json({
          success: true, query, total: 0, leads: [],
          message: 'No businesses found. Try a different niche or city.',
        });
      }

      /* 6. Place Details (parallel) */
      const slice   = rawResults.slice(0, limit);
      const settled = await Promise.allSettled(
        slice.map(p => placeDetails(p.place_id, apiKey))
      );

      /* 7. Build, filter, sort */
      let leads = slice.map((place, i) => {
        const details = settled[i].status === 'fulfilled' ? settled[i].value : {};
        return buildLead(place, details);
      });
      leads = applyFilters(leads, filters);
      leads.sort((a, b) => b.score - a.score);

      /* 8. Cache, deduct, save history */
      _cacheSet(cacheKey, leads);
      deductCredit(email);
      saveHistory(email, { niche, location, query, leadsCount: leads.length, leads });

      console.log(`[LeadsCtrl] Returning ${leads.length} leads`);

      return res.json({
        success: true, query, total: leads.length, leads,
        remaining: getRemainingCredits(email),
      });

    } catch (err) {
      console.error('[LeadsCtrl] Error:', err.message);
      if (err.code === 'API_KEY_INVALID') return res.status(500).json({ success:false, code:err.code, error:err.message });
      if (err.code === 'QUOTA_EXCEEDED')  return res.status(429).json({ success:false, code:err.code, error:err.message });
      next(err);
    }
  },
};

module.exports = LeadsCtrl;
