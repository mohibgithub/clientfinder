'use strict';

/**
 * ClientFinder — leadsController.js  (v2 — High-Volume Edition)
 *
 * WHAT CHANGED vs v1 and WHY:
 *
 * PROBLEM:  A single textSearch() call returns max 20 results.
 *           The old code sliced that to `limit` (20), giving 2–6 visible leads.
 *
 * FIX 1 — Multi-query expansion (3 variants run in parallel)
 *   "plumber in Jaipur"  +  "plumbing services in Jaipur"  +  "best plumbers near Jaipur"
 *   Each can return up to 60 results (3 pages × 20).
 *   Combined pool after dedup: up to 180 unique places.
 *   Why parallel: saves ~4–6 seconds vs sequential.
 *
 * FIX 2 — Pagination (next_page_token, up to 3 pages per query)
 *   Google Places Text Search returns next_page_token when there are more
 *   results. We follow it twice more per query (page 2, page 3).
 *   CRITICAL: Google requires a 2-second delay between page requests or
 *   it returns INVALID_REQUEST. We enforce this with PAGE_DELAY_MS.
 *
 * FIX 3 — Deduplication by place_id
 *   The same business can appear across query variants. We merge all
 *   results into a Set keyed by place_id before fetching details.
 *
 * FIX 4 — Batched Place Details (10 concurrent, not all-at-once)
 *   Fetching 100 details in parallel risks quota spikes. We process in
 *   batches of 10 using Promise.allSettled for safe error handling.
 *
 * FIX 5 — Increased MAX_LEADS to 100
 *   The frontend sends limit:20, which is respected. But we fetch and
 *   cache up to 100 details so repeated requests are served from cache
 *   instantly, and future higher limits work without extra API calls.
 *
 * UNCHANGED (frontend compatibility):
 *   - Response shape: { success, query, total, leads[], remaining }
 *   - Lead object fields: id, name, address, phone, website, websiteUrl,
 *     rating, reviewCount, openNow, score, insight, hasPhone, hasWebsite,
 *     highIntent, tags
 *   - Scoring logic
 *   - Filter logic (onlyPhone, noWebsite, minRating)
 *   - Cache, credit deduction, history saving
 *   - Error codes: NO_API_KEY, QUOTA_EXCEEDED, NO_CREDITS, MISSING_NICHE, MISSING_LOCATION
 *
 * NEW FIELD in response (additive, frontend ignores unknown fields):
 *   - totalPool: total leads in cache after filtering (useful for "X of Y" display)
 */

const https  = require('https');
const crypto = require('crypto');

/* DB is optional — history/credits skipped if unavailable */
let DB = null;
try { DB = require('../data/db'); }
catch (e) { console.warn('[leadsController] db.js unavailable:', e.message); }

/* ═══════════════════════════════════════════════════════════
   CONFIG
═══════════════════════════════════════════════════════════ */
const URL_TEXT_SEARCH   = 'https://maps.googleapis.com/maps/api/place/textsearch/json';
const URL_PLACE_DETAILS = 'https://maps.googleapis.com/maps/api/place/details/json';

const DEFAULT_LIMIT       = 20;    // default if frontend sends no limit
const MAX_LEADS           = 100;   // maximum leads to fetch and cache per search
const TIMEOUT_MS          = 10_000;
const CACHE_TTL_MS        = 8 * 60 * 1_000;  // 8 minutes

// Google mandates ~2 s between paginated requests (INVALID_REQUEST otherwise)
const PAGE_DELAY_MS       = 2_100;

// Max concurrent Place Details calls to avoid quota spikes
const DETAILS_CONCURRENCY = 10;

const PLAN_LIMITS = { free: 10, pro: 100, premium: Infinity };

/* ═══════════════════════════════════════════════════════════
   CACHE  (in-memory, per niche+location+filters)
═══════════════════════════════════════════════════════════ */
const _cache = new Map();

function _cacheKey(niche, location, filters) {
  return crypto
    .createHash('sha256')
    .update(niche + '|' + location + '|' + JSON.stringify(filters))
    .digest('hex')
    .slice(0, 16);
}
function _cacheGet(key) {
  const e = _cache.get(key);
  if (!e) return null;
  if (Date.now() > e.expiresAt) { _cache.delete(key); return null; }
  return e.leads;
}
function _cacheSet(key, leads) {
  _cache.set(key, { leads, expiresAt: Date.now() + CACHE_TTL_MS });
  // Prevent unbounded growth
  if (_cache.size > 300) _cache.delete(_cache.keys().next().value);
}

/* ═══════════════════════════════════════════════════════════
   HTTP HELPER  (Node built-in https, no axios)
═══════════════════════════════════════════════════════════ */
function httpGet(url) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('Google API timed out')),
      TIMEOUT_MS
    );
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

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/* ═══════════════════════════════════════════════════════════
   INPUT HELPERS
═══════════════════════════════════════════════════════════ */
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

/* ═══════════════════════════════════════════════════════════
   QUERY VARIANT BUILDER
   Creates 3 semantically different search strings for the same
   niche+location to maximise unique results from Google.
═══════════════════════════════════════════════════════════ */
function buildQueryVariants(niche, location) {
  // Strip leading emoji/symbols and lowercase for clean queries
  const clean = niche.replace(/^[^\w]+/, '').trim().toLowerCase();

  return [
    `${clean} in ${location}`,          // e.g. "plumber in Jaipur"
    `${clean} services in ${location}`, // e.g. "plumbing services in Jaipur"
    `best ${clean} near ${location}`,   // e.g. "best plumbers near Jaipur"
  ];
}

/* ═══════════════════════════════════════════════════════════
   SINGLE PAGE FETCH
   Returns { results[], nextPageToken } or throws on fatal errors.
═══════════════════════════════════════════════════════════ */
async function fetchOnePage(query, apiKey, pageToken) {
  const params = { query, key: apiKey };
  if (pageToken) params.pagetoken = pageToken;

  const data = await httpGet(`${URL_TEXT_SEARCH}?${new URLSearchParams(params)}`);

  if (data.status === 'REQUEST_DENIED') {
    const e = new Error(data.error_message || 'API key rejected');
    e.code = 'API_KEY_INVALID'; e.status = 500; throw e;
  }
  if (data.status === 'OVER_QUERY_LIMIT') {
    const e = new Error('Google Places quota exceeded');
    e.code = 'QUOTA_EXCEEDED'; e.status = 429; throw e;
  }
  if (data.status === 'INVALID_REQUEST') {
    // Stale or premature page token — stop paginating, return what we have
    return { results: [], nextPageToken: null };
  }

  return {
    results:       data.results        || [],
    nextPageToken: data.next_page_token || null,
  };
}

/* ═══════════════════════════════════════════════════════════
   PAGINATED SEARCH — up to maxPages for one query string.
   Google returns up to 20 results per page, and each page
   provides a next_page_token if there are more results.
   3 pages = up to 60 results from a single query variant.
═══════════════════════════════════════════════════════════ */
async function paginatedSearch(query, apiKey, maxPages) {
  const all      = [];
  let pageToken  = null;
  let pageNum    = 0;

  while (pageNum < maxPages) {
    // Google requires a delay before consuming a page token
    if (pageToken) await sleep(PAGE_DELAY_MS);

    let page;
    try {
      page = await fetchOnePage(query, apiKey, pageToken);
    } catch (err) {
      if (err.code === 'API_KEY_INVALID' || err.code === 'QUOTA_EXCEEDED') throw err;
      console.warn(`[paginatedSearch] page ${pageNum + 1} error for "${query}": ${err.message}`);
      break;
    }

    all.push(...page.results);
    pageNum++;

    console.log(`[paginatedSearch] "${query}" p${pageNum}: +${page.results.length} (pool: ${all.length})`);

    if (!page.nextPageToken) break;
    pageToken = page.nextPageToken;
  }

  return all;
}

/* ═══════════════════════════════════════════════════════════
   GATHER ALL RAW PLACES
   Runs all 3 query variants concurrently (saves time).
   Per-variant pagination is sequential (Google requirement).
   Deduplicates by place_id across all variants.
═══════════════════════════════════════════════════════════ */
async function gatherRawPlaces(niche, location, apiKey) {
  const variants = buildQueryVariants(niche, location);

  const settled = await Promise.allSettled(
    variants.map(q => paginatedSearch(q, apiKey, 3))
  );

  const seen   = new Set();
  const places = [];

  for (const result of settled) {
    if (result.status === 'rejected') {
      if (result.reason?.code === 'API_KEY_INVALID' ||
          result.reason?.code === 'QUOTA_EXCEEDED') {
        throw result.reason;  // fatal — propagate
      }
      console.warn('[gatherRawPlaces] variant failed:', result.reason?.message);
      continue;
    }
    for (const p of result.value) {
      if (!p.place_id || seen.has(p.place_id)) continue;
      seen.add(p.place_id);
      places.push(p);
    }
  }

  console.log(`[gatherRawPlaces] ${places.length} unique places from ${variants.length} variants`);
  return places;
}

/* ═══════════════════════════════════════════════════════════
   PLACE DETAILS — single place
═══════════════════════════════════════════════════════════ */
async function placeDetails(placeId, apiKey) {
  const qs = new URLSearchParams({
    place_id: placeId,
    fields:   'formatted_phone_number,website,rating,user_ratings_total,opening_hours',
    key:      apiKey,
  });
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

/* ═══════════════════════════════════════════════════════════
   BATCHED PLACE DETAILS FETCH
   Process DETAILS_CONCURRENCY places at a time to avoid
   firing 100 simultaneous requests and hitting quota limits.
═══════════════════════════════════════════════════════════ */
async function fetchDetailsInBatches(places, apiKey) {
  const results = new Array(places.length).fill({});

  for (let i = 0; i < places.length; i += DETAILS_CONCURRENCY) {
    const batch   = places.slice(i, i + DETAILS_CONCURRENCY);
    const settled = await Promise.allSettled(
      batch.map(p => placeDetails(p.place_id, apiKey))
    );
    settled.forEach((r, j) => {
      results[i + j] = r.status === 'fulfilled' ? r.value : {};
    });
    console.log(
      `[fetchDetails] ${Math.min(i + DETAILS_CONCURRENCY, places.length)}/${places.length} done`
    );
  }

  return results;
}

/* ═══════════════════════════════════════════════════════════
   SCORING + INSIGHT  (unchanged from v1 — frontend-compatible)
═══════════════════════════════════════════════════════════ */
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
  if (!d.website)              return 'No website found — high opportunity to pitch a web presence';
  if ((d.reviewCount||0) < 10) return 'Fewer than 10 reviews — strong case for reputation management';
  if ((d.rating||0) >= 4.5)    return '4.5+ star rating — established business, pitch premium services';
  return 'Active business — approach with a value-first offer';
}

/* ═══════════════════════════════════════════════════════════
   BUILD LEAD  (same fields as v1 — zero frontend changes needed)
═══════════════════════════════════════════════════════════ */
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

/* ═══════════════════════════════════════════════════════════
   FILTERS  (unchanged from v1)
═══════════════════════════════════════════════════════════ */
function applyFilters(leads, filters) {
  return leads.filter(l => {
    if (filters.onlyPhone && !l.hasPhone)                         return false;
    if (filters.noWebsite && l.hasWebsite)                        return false;
    if (filters.minRating && (l.rating || 0) < filters.minRating) return false;
    return true;
  });
}

/* ═══════════════════════════════════════════════════════════
   HISTORY + CREDITS  (unchanged from v1)
═══════════════════════════════════════════════════════════ */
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

function getRemainingCredits(email) {
  if (!email || !DB) return null;
  try {
    const user  = DB.findOne('users', u => u.email === email);
    if (!user)  return null;
    const limit = PLAN_LIMITS[user.plan] || PLAN_LIMITS.free;
    return limit === Infinity ? 'unlimited' : Math.max(0, limit - (user.usage || 0));
  } catch { return null; }
}

function deductCredit(email) {
  if (!email || !DB) return true;
  try {
    const user  = DB.findOne('users', u => u.email === email.toLowerCase());
    if (!user)  return true;
    const limit = PLAN_LIMITS[user.plan] || PLAN_LIMITS.free;
    if ((user.usage || 0) >= limit) return false;
    DB.update('users', u => u.email === email.toLowerCase(),
      { usage: (user.usage || 0) + 1, totalSearches: (user.totalSearches || 0) + 1 });
    return true;
  } catch (e) { console.error('[deductCredit]', e.message); return true; }
}

/* ═══════════════════════════════════════════════════════════
   MAIN CONTROLLER
═══════════════════════════════════════════════════════════ */
const LeadsCtrl = {

  async search(req, res, next) {
    console.log(`\n[LeadsCtrl v2] ${req.method} — body:`, req.body, '— query:', req.query);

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
      const limit    = Math.min(isNaN(rawLimit) ? DEFAULT_LIMIT : rawLimit, MAX_LEADS);
      const email    = sanitise(src.email    || '', 200).toLowerCase() || null;
      const filters  = parseFilters(typeof src.filters === 'object' ? src.filters : {});

      if (!niche)    return res.status(400).json({ success: false, code: 'MISSING_NICHE',    error: 'niche is required' });
      if (!location) return res.status(400).json({ success: false, code: 'MISSING_LOCATION', error: 'location is required' });

      /* 3. Credit check */
      if (email && DB) {
        const user = DB.findOne('users', u => u.email === email);
        if (user) {
          const planLimit = PLAN_LIMITS[user.plan] || PLAN_LIMITS.free;
          if ((user.usage || 0) >= planLimit) {
            return res.status(403).json({
              success: false, code: 'NO_CREDITS',
              error: 'No credits remaining. Please upgrade your plan.',
              remaining: 0,
            });
          }
        }
      }

      /* 4. Cache hit */
      const primaryQuery = `${niche} in ${location}`;
      const cacheKey     = _cacheKey(niche, location, filters);
      const cached       = _cacheGet(cacheKey);

      if (cached) {
        const slice = cached.slice(0, limit);
        console.log(`[LeadsCtrl v2] Cache hit: "${primaryQuery}" → ${slice.length} leads (pool: ${cached.length})`);
        deductCredit(email);
        saveHistory(email, { niche, location, query: primaryQuery, leadsCount: slice.length, leads: slice });
        return res.json({
          success:   true,
          query:     primaryQuery,
          total:     slice.length,
          totalPool: cached.length,
          leads:     slice,
          fromCache: true,
          remaining: getRemainingCredits(email),
        });
      }

      /* 5. Multi-query + paginated Google Places search */
      console.log(`[LeadsCtrl v2] Starting high-volume search for "${primaryQuery}"`);
      const rawPlaces = await gatherRawPlaces(niche, location, apiKey);

      if (!rawPlaces.length) {
        return res.json({
          success: true, query: primaryQuery, total: 0, leads: [],
          message: 'No businesses found. Try a different niche or city.',
        });
      }

      /* 6. Fetch Place Details in batches for up to MAX_LEADS places */
      const detailTargets = rawPlaces.slice(0, MAX_LEADS);
      const allDetails    = await fetchDetailsInBatches(detailTargets, apiKey);

      /* 7. Build leads */
      let leads = detailTargets.map((place, i) => buildLead(place, allDetails[i] || {}));

      /* 8. Filter + sort by score descending */
      leads = applyFilters(leads, filters);
      leads.sort((a, b) => b.score - a.score);

      console.log(`[LeadsCtrl v2] ${leads.length} leads after filter+sort (from ${rawPlaces.length} raw)`);

      /* 9. Cache the full filtered set */
      _cacheSet(cacheKey, leads);

      /* 10. Deduct credit + save history */
      deductCredit(email);
      saveHistory(email, { niche, location, query: primaryQuery, leadsCount: leads.length, leads });

      /* 11. Return the requested slice */
      const output = leads.slice(0, limit);

      return res.json({
        success:   true,
        query:     primaryQuery,
        total:     output.length,   // how many leads returned this request
        totalPool: leads.length,    // total available in cache (new — frontend can ignore)
        leads:     output,
        remaining: getRemainingCredits(email),
      });

    } catch (err) {
      console.error('[LeadsCtrl v2] Error:', err.message);
      if (err.code === 'API_KEY_INVALID') {
        return res.status(500).json({ success: false, code: err.code, error: err.message });
      }
      if (err.code === 'QUOTA_EXCEEDED') {
        return res.status(429).json({ success: false, code: err.code, error: err.message });
      }
      next(err);
    }
  },
};

module.exports = LeadsCtrl;
