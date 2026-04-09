/* ============================================================
   ClientFinder — frontend/js/index.js
   ============================================================ */
(function () {
  'use strict';

  /* ──────────────────────────────────────────────────────────
     TEST MODE — set false for production
  ────────────────────────────────────────────────────────── */
  const TEST_MODE = false;

  /* ── Graceful fallbacks ────────────────────────────────── */
  const _Session = window.Session || {
    get: () => null, getRemaining: () => Infinity,
    consumeCredit: () => true, set: () => {},
  };
  const _Toast  = window.Toast  || { show: (m) => console.warn('[Toast]', m) };
  const _Engine = window.Engine || null;

  /* ════════════════════════════════════════════════════════
     STEPPER
  ════════════════════════════════════════════════════════ */
  const Stepper = {
    cur: 1,
    sel: {
      niche: null, country: 'India', state: '', city: '', goal: null,
      filters: { phone: false, email: false, nosite: true, rating: false },
    },
    _loadingInterval: null,

    init() {
      const bind = (id, prop, evt = 'input') => {
        const el = document.getElementById(id);
        if (el) el.addEventListener(evt, e => { this.sel[prop] = e.target.value; });
      };
      bind('countrySel', 'country', 'change');
      bind('stateIn', 'state');
      bind('cityIn',  'city');

      document.querySelectorAll('[data-filter]').forEach(el => {
        el.addEventListener('click', () => {
          el.classList.toggle('on');
          const on = el.classList.contains('on');
          this.sel.filters[el.dataset.filter] = on;
          el.setAttribute('aria-checked', String(on));
        });
      });
      this._syncButtons();
    },

    _ok(step) {
      if (step === 1) return !!this.sel.niche;
      if (step === 2) return !!this.sel.country;
      if (step === 3) return !!this.sel.goal;
      return true;
    },

    _showError(step) {
      const msgs = { 1: 'Please select or type a niche.', 3: 'Please select or type your goal.' };
      const el = document.getElementById('vMsg');
      if (!el || !msgs[step]) return;
      el.textContent = msgs[step];
      el.classList.add('show');
      setTimeout(() => el.classList.remove('show'), 3500);
    },

    _go(n) {
      this.cur = n;
      document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
      document.querySelectorAll('.step-tab').forEach((t, i) => {
        t.classList.remove('active', 'done');
        if (i + 1 <  n) t.classList.add('done');
        if (i + 1 === n) { t.classList.add('active'); t.setAttribute('aria-selected', 'true'); }
        else             { t.setAttribute('aria-selected', 'false'); }
      });
      const panel = document.getElementById('panel' + n);
      if (panel) panel.classList.add('active');
      this._syncButtons();
    },

    _syncButtons() {
      document.querySelectorAll('.btn-next').forEach(b => { b.disabled = !this._ok(this.cur); });
    },

    next() {
      if (!this._ok(this.cur)) { this._showError(this.cur); return; }
      if (this.cur < 4) this._go(this.cur + 1);
    },
    prev()  { if (this.cur > 1) this._go(this.cur - 1); },
    goto(n) { if (n < this.cur) this._go(n); },

    chipSelect(el, group) {
      el.closest('.chip-grid')?.querySelectorAll('.chip').forEach(c => c.classList.remove('sel'));
      el.classList.add('sel');
      const clean = el.textContent.trim().replace(/^[\p{Emoji}\s]+/u, '').trim();
      if (group === 'niche') this.sel.niche = clean || el.textContent.trim();
      if (group === 'goal')  this.sel.goal  = el.textContent.trim();
      const cf = el.closest('.panel')?.querySelector('.custom-field');
      if (cf) cf.value = '';
      this._syncButtons();
    },

    addCustom(group) {
      const panelId = group === 'niche' ? 'panel1' : 'panel3';
      const panel   = document.getElementById(panelId);
      const input   = panel?.querySelector('.custom-field');
      const val     = input?.value.trim();
      if (!val) return;
      const grid = panel?.querySelector('.chip-grid');
      if (!grid) return;
      const existing = [...grid.querySelectorAll('.chip')]
        .find(c => c.textContent.trim().toLowerCase().includes(val.toLowerCase()));
      if (existing) { this.chipSelect(existing, group); input.value = ''; return; }
      const chip = document.createElement('div');
      chip.className = 'chip';
      chip.textContent = '✏️ ' + val;
      chip.addEventListener('click', () => Stepper.chipSelect(chip, group));
      grid.appendChild(chip);
      this.chipSelect(chip, group);
      input.value = '';
    },

    /* ──────────────────────────────────────────────────────
       MAIN FETCH — always calls POST /api/leads (real API)
       Engine.generateLeads() is never used
    ────────────────────────────────────────────────────── */
    async fetch() {
      /* Production credit gate */
      if (!TEST_MODE) {
        const remaining = _Session.getRemaining();
        if (remaining <= 0) {
          _Toast.show('No credits remaining. Please upgrade your plan.', '⚠️');
          setTimeout(() =>
            document.getElementById('pricingSection')?.scrollIntoView({ behavior: 'smooth' }), 800);
          return;
        }
      }

      if (!this._ok(3)) { this._showError(3); return; }

      this._showLoadingPanel();

      const location = (this.sel.city || this.sel.state || this.sel.country || '').trim();
      const user     = _Session.get();

      const body = {
        niche:    this.sel.niche,
        location,
        limit:    20,
        filters:  this.sel.filters,
        /* Always send email when logged in so the backend deducts credits
           and saves history properly.  In TEST_MODE we skip to avoid
           depleting real credits during development. */
        email:    (!TEST_MODE && user?.email) ? user.email : null,
      };

      console.log('[ClientFinder] Fetching real leads...', body);

      try {
        const response = await fetch('/api/leads', {
          method:      'POST',
          headers:     { 'Content-Type': 'application/json' },
          body:        JSON.stringify(body),
          credentials: 'include',
        });

        console.log('[ClientFinder] Response status:', response.status);

        const ct = response.headers.get('content-type') || '';
        if (!ct.includes('application/json')) {
          const html = await response.text();
          console.error('[ClientFinder] Got HTML instead of JSON:', html.slice(0, 300));
          throw new Error(
            'Server returned HTML instead of JSON. ' +
            'Open the app at http://localhost:3000 (not Live Server / port 5501).'
          );
        }

        const data = await response.json();
        console.log('[ClientFinder] Leads received:', data);

        if (!response.ok || !data.success) {
          this._stopLoading();
          this._go(4);
          this._handleApiError(data, response.status);
          return;
        }

        /* Normalise API shape to frontend shape */
        const leads = (data.leads || []).map(l => ({
          name:       l.name,
          address:    l.address     || null,
          city:       location,
          country:    this.sel.country,
          phone:      l.phone       || null,
          email:      null,
          website:    l.website     || null,
          websiteUrl: l.websiteUrl  || null,
          rating:     l.rating      || 0,
          reviews:    l.reviewCount || 0,
          score:      l.score       || 50,
          insight:    l.insight     || 'Potential lead',
          highIntent: l.highIntent  || false,
          hasPhone:   l.hasPhone    || false,
          hasWebsite: l.hasWebsite  || false,
          tags:       Array.isArray(l.tags) ? l.tags : [],
          goal:       this.sel.goal || '',
        }));

        /* Sync remaining credits back to localStorage from server response */
        if (data.remaining != null && user) {
          const PLAN_LIMITS = { free: 10, pro: 100, premium: 999999 };
          const limit = PLAN_LIMITS[user.plan] || 10;
          if (data.remaining !== 'unlimited') {
            user.usage = Math.max(0, limit - data.remaining);
          }
          _Session.set(user);
        }

        /* Update credits display in nav */
        this._updateCreditsDisplay(data.remaining);

        Results.load(leads, {
          goal:     this.sel.goal,
          location,
          country:  this.sel.country,
        });

      } catch (err) {
        console.error('[ClientFinder] Fetch error:', err.message);
        this._stopLoading();
        this._go(4);

        if (err.message.includes('5501') || err.message.includes('Live Server')) {
          _Toast.show('Open app at http://localhost:3000, not via Live Server.', '⚠️');
        } else if (!navigator.onLine) {
          _Toast.show('No internet connection.', '📶');
        } else {
          _Toast.show(err.message || 'Unable to fetch leads. Please try again.', '❌');
        }

        Results.showError(err.message);
      }
    },

    _showLoadingPanel() {
      document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
      document.querySelectorAll('.step-tab').forEach(t => t.classList.remove('active'));
      const panel = document.getElementById('panelloading');
      if (panel) panel.classList.add('active');

      const steps = [
        'Connecting to Google Places API...',
        'Searching ' + (this.sel.city || this.sel.country) + ' for ' + this.sel.niche + '...',
        'Verifying contact details...',
        'Running lead scoring engine...',
        'Building personalised outreach scripts...',
        'Almost done...',
      ];
      const bar = document.getElementById('progBar');
      const lbl = document.getElementById('progLabel');
      let pct = 0, si = 0;
      this._loadingInterval = setInterval(() => {
        pct = Math.min(92, pct + Math.floor(11 + Math.random() * 7));
        if (bar) { bar.style.width = pct + '%'; bar.setAttribute('aria-valuenow', pct); }
        if (lbl) lbl.textContent = steps[si] || steps[steps.length - 1];
        si++;
        if (si >= steps.length) clearInterval(this._loadingInterval);
      }, 600);
    },

    _stopLoading() {
      clearInterval(this._loadingInterval);
      const bar = document.getElementById('progBar');
      if (bar) bar.style.width = '100%';
    },

    _updateCreditsDisplay(remaining) {
      if (remaining == null) return;
      const text = remaining === 'unlimited' ? 'Unlimited' : remaining + ' credits left';
      document.querySelectorAll('.credits-display, #navCredits').forEach(el => {
        el.textContent = text;
      });
    },

    _handleApiError(data, status) {
      const code = (data && data.code) ? data.code : '';
      const msg  = (data && data.error) ? data.error : 'Request failed (' + status + ')';
      switch (code) {
        case 'NO_CREDITS':
          _Toast.show('No credits remaining. Please upgrade.', '⚠️');
          setTimeout(() =>
            document.getElementById('pricingSection')?.scrollIntoView({ behavior: 'smooth' }), 800);
          break;
        case 'NO_API_KEY':
          _Toast.show('Server config: GOOGLE_API_KEY missing in backend/.env', '🔑');
          break;
        case 'API_KEY_INVALID':
          _Toast.show('Google API key invalid. Check backend/.env', '🔑');
          break;
        case 'QUOTA_EXCEEDED':
          _Toast.show('Google API quota exceeded. Try again later.', '⚠️');
          break;
        default:
          _Toast.show(msg, '❌');
      }
    },
  };

  /* ════════════════════════════════════════════════════════
     RESULTS
  ════════════════════════════════════════════════════════ */
  const Results = {
    all: [], filter: 'all', sort: 'score', meta: {},

    load(leads, meta) {
      meta = meta || {};
      Stepper._stopLoading();
      this.all    = leads;
      this.filter = 'all';
      this.sort   = 'score';
      this.meta   = meta;

      const sec = document.getElementById('resultsSection');
      const out = document.getElementById('outreachSection');
      if (sec) sec.style.display = 'block';
      if (out) out.style.display = 'block';

      const title = document.getElementById('resultsTitle');
      if (title) {
        title.textContent = leads.length + ' Lead' + (leads.length !== 1 ? 's' : '') +
          ' Found in ' + (meta.location || 'your area');
      }

      /* Hide unlock banner in TEST_MODE; show it in production */
      const unlockBanner = document.getElementById('unlockCtaBanner');
      if (unlockBanner) unlockBanner.style.display = TEST_MODE ? 'none' : '';

      document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
      const firstChip = document.querySelector('.filter-chip');
      if (firstChip) firstChip.classList.add('active');

      this.render();
      if (leads.length) Outreach.setLead(leads[0], meta.goal || '');
      setTimeout(() => sec?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
    },

    showError(message) {
      Stepper._stopLoading();
      const sec = document.getElementById('resultsSection');
      if (!sec) return;
      sec.style.display = 'block';
      const grid = document.getElementById('leadsGrid');
      if (grid) {
        grid.innerHTML =
          '<div style="grid-column:1/-1;text-align:center;padding:48px 24px;' +
          'background:var(--c-card);border:1px solid rgba(239,68,68,.3);' +
          'border-radius:var(--radius-lg);">' +
          '<div style="font-size:40px;margin-bottom:16px">⚠️</div>' +
          '<div style="font-size:17px;font-weight:700;margin-bottom:10px">Could not fetch leads</div>' +
          '<div style="font-size:14px;color:var(--c-text2);max-width:500px;margin:0 auto 20px">' +
          escHtml(message || 'An error occurred. Please try again.') + '</div>' +
          '<button class="btn btn-ghost btn-sm" onclick="document.getElementById(\'tool\').scrollIntoView({behavior:\'smooth\'})">Try Again</button></div>';
      }
    },

    setFilter(type, el) {
      this.filter = type;
      document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
      if (el) el.classList.add('active');
      this.render();
    },

    setSort(key, el) {
      this.sort = key;
      document.querySelectorAll('.sort-btn').forEach(b => b.classList.remove('active'));
      if (el) el.classList.add('active');
      this.render();
    },

    _apply() {
      let d = this.all.slice();
      if      (this.filter === 'high')   d = d.filter(l => l.score >= 80);
      else if (this.filter === 'phone')  d = d.filter(l => l.hasPhone);
      else if (this.filter === 'nosite') d = d.filter(l => l.tags.indexOf('nosite') >= 0);
      if      (this.sort === 'score')  d.sort((a, b) => b.score  - a.score);
      else if (this.sort === 'name')   d.sort((a, b) => a.name.localeCompare(b.name));
      else if (this.sort === 'rating') d.sort((a, b) => (b.rating || 0) - (a.rating || 0));
      return d;
    },

    render() {
      const grid = document.getElementById('leadsGrid');
      const meta = document.getElementById('resultsMeta');
      if (!grid) return;

      if (!this.all.length) {
        grid.innerHTML =
          '<div style="grid-column:1/-1;text-align:center;padding:48px 24px;' +
          'background:var(--c-card);border:1px solid var(--c-line);border-radius:var(--radius-lg);">' +
          '<div style="font-size:40px;margin-bottom:16px">🔍</div>' +
          '<div style="font-size:17px;font-weight:700;margin-bottom:8px">No leads found</div>' +
          '<div style="font-size:14px;color:var(--c-text2)">Try removing filters or a different niche.</div></div>';
        if (meta) meta.innerHTML = '';
        return;
      }

      const data       = this._apply();
      const isLoggedIn = !!_Session.get();

      let cards;
      if (TEST_MODE) {
        /* All leads unlocked in test mode */
        cards = data.map(l => this._card(l, false));
      } else {
        /* Production: 6 visible, up to 3 locked */
        const visible = data.slice(0, 6);
        const locked  = data.slice(6, 9);
        cards = visible.map(l => this._card(l, false))
          .concat(locked.map(l => this._card(l, !isLoggedIn)));
      }

      grid.innerHTML = cards.join('');

      if (meta) {
        meta.innerHTML = TEST_MODE
          ? 'Showing all <strong>' + data.length + '</strong> leads'
          : 'Showing <strong>' + Math.min(6, data.length) + '</strong> of <strong>' + data.length + '</strong> leads';
      }
    },

    _card(l, locked) {
      const scClass = l.score >= 80 ? 'sc-hi' : l.score >= 60 ? 'sc-md' : 'sc-lo';
      const hi      = l.highIntent || (l.score >= 80 && l.tags.indexOf('nosite') >= 0);
      const rating  = (l.rating || 0).toFixed(1);
      const reviews = l.reviews || 0;
      const phoneVal = l.phone ? escHtml(l.phone) : '<span class="na">Not Available</span>';
      const webVal = l.website
        ? '<a href="' + escHtml(l.websiteUrl || 'https://' + l.website) +
          '" target="_blank" rel="noopener noreferrer">' + escHtml(l.website) + '</a>'
        : '<span class="na">Not Available</span>';
      const lockHtml = locked
        ? '<div class="lock-overlay" onclick="document.getElementById(\'pricingSection\').scrollIntoView({behavior:\'smooth\'})">' +
          '<span style="font-size:28px">🔒</span>' +
          '<p style="font-size:14px;font-weight:700;color:var(--c-text)">Upgrade to Unlock</p>' +
          '<button class="btn btn-primary btn-sm">View Plans</button></div>'
        : '';

      return (
        '<article class="lead-card' + (locked ? ' locked' : '') + (hi ? ' hi-intent' : '') + '" role="listitem">' +
        lockHtml +
        (hi ? '<div class="hi-ribbon">High Intent</div>' : '') +
        '<div class="lead-body">' +
          '<div class="lead-head">' +
            '<div>' +
              '<div class="lead-name">' + escHtml(l.name) + '</div>' +
              '<div class="lead-city">📍 ' + escHtml(l.city) + (l.country ? ', ' + escHtml(l.country) : '') + '</div>' +
            '</div>' +
            '<div class="score-badge ' + scClass + '" title="Lead score">● ' + l.score + '</div>' +
          '</div>' +
          '<div class="lead-divider"></div>' +
          '<div class="lead-rows">' +
            '<div class="lead-row"><div class="lead-row-icon">📞</div><div class="lead-row-val' + (l.phone ? '' : ' na') + '">' + phoneVal + '</div></div>' +
            '<div class="lead-row"><div class="lead-row-icon">📧</div><div class="lead-row-val na">Not Available</div></div>' +
            '<div class="lead-row"><div class="lead-row-icon">🌐</div><div class="lead-row-val' + (l.website ? '' : ' na') + '">' + webVal + '</div></div>' +
            '<div class="lead-row"><div class="lead-row-icon">⭐</div><div class="lead-row-val">' + rating + ' stars (' + reviews + ' reviews)</div></div>' +
          '</div>' +
          '<div class="lead-insight"><span style="font-size:14px;flex-shrink:0">💡</span>' + escHtml(l.insight || '') + '</div>' +
        '</div></article>'
      );
    },
  };

  /* ════════════════════════════════════════════════════════
     OUTREACH  — WhatsApp, Email, Cold Call
  ════════════════════════════════════════════════════════ */
  const Outreach = {
    lead: null, type: 'whatsapp', goal: '',

    setLead(l, g) { this.lead = l; this.goal = g || ''; this.render(); },

    setType(type, el) {
      this.type = type;
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      if (el) el.classList.add('active');
      const labels = { whatsapp: 'WhatsApp Message', email: 'Email Template', call: 'Cold Call Script' };
      const lbl = document.getElementById('msgLabel');
      if (lbl) lbl.textContent = labels[type] || type;
      this.render();
    },

    render() {
      const out = document.getElementById('msgOutput');
      if (!out) return;
      if (!this.lead) {
        out.textContent = 'Complete the finder above to generate your personalised outreach script.';
        return;
      }
      /* Use engine.js if available, otherwise built-in fallback */
      if (_Engine && typeof _Engine.buildScript === 'function') {
        out.textContent = _Engine.buildScript(this.type, this.lead, this.goal);
      } else {
        out.textContent = this._buildScript(this.type);
      }
    },

    /* Inline script builder — no external dependency */
    _buildScript(type) {
      const l      = this.lead;
      const noSite = !l.website;
      const niche  = l.niche || 'business';
      const city   = l.city  || 'your area';

      if (type === 'whatsapp') {
        return `Hi ${l.name} 👋

I found your ${niche} while searching in ${city}.
${noSite
  ? "I noticed you don't have a website yet — most competitors do, which means they capture customers who search Google before calling.\n\nI help local businesses get online in 3–5 days at an affordable flat price."
  : "I noticed a great opportunity to improve your online presence and attract more customers."
}

Would you be open to a quick 5-minute chat? No pressure at all.

[Your Name]`;
      }

      if (type === 'email') {
        return `Subject: Quick idea for ${l.name} — more customers from Google

Hi [Owner Name],

I came across your ${niche} while searching in ${city}${noSite ? ", and noticed you don't have a website yet" : ""}.

${noSite
  ? `Most competitors already have websites, capturing customers who search before calling. A professional website could help you show up in those searches and get more inbound calls — without spending on ads.`
  : `There's a clear opportunity to strengthen your online visibility and attract more local customers.`
}

I specialise in helping local ${niche} businesses. Setup takes 3–5 days and you own it completely.

Want me to send a free preview of what it could look like?

Best,
[Your Name]
[Phone] | [Website]`;
      }

      /* cold call */
      return `📞 COLD CALL SCRIPT — ${l.name.toUpperCase()}

Opening:
"Hi, am I speaking with the owner of ${l.name}? Great — my name is [Your Name], I'm a web designer in ${city}. Do you have 2 minutes?"

${noSite
  ? `If YES:
"I was searching for ${niche} in ${city} and noticed your business doesn't have a website. Customers often check websites before calling — it builds trust. I help local businesses get set up online quickly and affordably."

Objection — Too expensive:
"I work with a flat one-time fee, no monthly charges. Most clients recover the cost with just one new customer."

Objection — Don't need a website:
"I understand. Many clients felt the same way — until they saw how many new calls they started getting. Can I WhatsApp you an example I built for another ${niche} in ${city}?"`
  : `If YES:
"I was looking at businesses in ${city} and I believe there's a real opportunity for ${l.name} to get more visibility online and attract more customers."`
}

Closing:
"I'll send you a quick message on WhatsApp with an example. If it looks relevant we can talk — if not, no problem. What's the best WhatsApp number?"`;
    },

    copy() {
      const out = document.getElementById('msgOutput');
      if (!out) return;
      const text = out.textContent;
      navigator.clipboard.writeText(text).catch(() => {
        const ta = document.createElement('textarea');
        ta.value = text; document.body.appendChild(ta);
        ta.select(); document.execCommand('copy');
        document.body.removeChild(ta);
      });
      const btn = document.getElementById('copyBtn');
      if (btn) {
        btn.textContent = '✓ Copied!'; btn.classList.add('copied');
        setTimeout(() => { btn.textContent = '📋 Copy'; btn.classList.remove('copied'); }, 2600);
      }
      _Toast.show('Copied to clipboard!', '✓');
    },
  };

  /* ════════════════════════════════════════════════════════
     XSS PROTECTION
  ════════════════════════════════════════════════════════ */
  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ════════════════════════════════════════════════════════
     REVIEWS SLIDER
  ════════════════════════════════════════════════════════ */
  const ReviewsData = [
    { n:'Rohit Sharma',   role:'Freelance Web Designer, Jaipur',   rating:5, text:'Found 18 salons without websites in 3 minutes. Closed my first client in a week. Paid for itself 10x.', avatar:'👨‍💻', bg:'rgba(99,102,241,.15)' },
    { n:'Priya Mehta',    role:'Digital Marketing Agency, Mumbai',  rating:5, text:'The lead scoring is genuinely smart. Filtering by no website stopped me wasting time. My reply rate doubled.', avatar:'👩‍💼', bg:'rgba(16,185,129,.12)' },
    { n:'Arjun Patel',    role:'SEO Consultant, Ahmedabad',         rating:4, text:'I was spending 2 hours daily on Google Maps manually. ClientFinder does the same in 30 seconds.', avatar:'🧑‍🚀', bg:'rgba(245,158,11,.12)' },
    { n:'Neha Joshi',     role:'Social Media Manager, Bangalore',   rating:5, text:'I target local restaurants and the niche filter is spot on. Got 3 signed clients in my first week.', avatar:'👩‍🎨', bg:'rgba(236,72,153,.12)' },
    { n:'Vikram Singh',   role:'Web Dev Freelancer, Delhi',         rating:5, text:'The WhatsApp scripts sound natural. Clients actually respond. Best tool investment I made this year.', avatar:'👨‍💼', bg:'rgba(59,130,246,.12)'  },
    { n:'Sanjay Agarwal', role:'Exporter, Surat',                   rating:4, text:'The export-focused goal mode gave me leads I actually converted. Great value for money.', avatar:'🏭', bg:'rgba(139,92,246,.12)' },
    { n:'Meera Nair',     role:'Agency Owner, Kochi',               rating:5, text:'My team uses this every day. Lead quality is miles ahead of Lusha at five times the price.', avatar:'👩‍💻', bg:'rgba(16,185,129,.12)' },
    { n:'Deepak Yadav',   role:'Freelancer, Lucknow',               rating:3, text:'Good tool overall. The outreach scripts are solid and the interface is very clean.', avatar:'👨‍🔧', bg:'rgba(99,102,241,.10)' },
    { n:'Kavita Reddy',   role:'Marketing Consultant, Hyderabad',   rating:5, text:'I tried Apollo and Snov before this. Both too complex for solo freelancers. ClientFinder is exactly what we needed.', avatar:'👩‍🏫', bg:'rgba(245,158,11,.12)' },
    { n:'Rahul Iyer',     role:'Startup Founder, Chennai',          rating:4, text:'Used this to find gym owners to pitch our fitness app. Lead quality was solid.', avatar:'🧑‍💼', bg:'rgba(59,130,246,.12)'  },
  ];
  let _pickedStars = 5;

  function initReviews() {
    const track = document.getElementById('sliderTrack');
    if (!track) return;
    const starsHtml = n => '★'.repeat(n) + '☆'.repeat(5 - n);
    const card = r =>
      '<div class="review-card">' +
      '<div class="rev-rating">' + starsHtml(r.rating) + '</div>' +
      '<p class="rev-text">"' + escHtml(r.text) + '"</p>' +
      '<div class="rev-author"><div class="rev-avatar" style="background:' + r.bg + '">' + r.avatar + '</div>' +
      '<div><div class="rev-name">' + escHtml(r.n) + '</div><div class="rev-role">' + escHtml(r.role) + '</div></div></div></div>';
    const rebuild = () => { track.innerHTML = ReviewsData.concat(ReviewsData).map(card).join(''); };
    rebuild();

    const openBtn  = document.getElementById('openReviewModal');
    const backdrop = document.getElementById('reviewModal');
    const closeBtn = document.getElementById('closeModal');
    const form     = document.getElementById('reviewForm');
    const sp       = document.getElementById('starPicker');

    openBtn ?.addEventListener('click', () => backdrop?.classList.add('open'));
    closeBtn?.addEventListener('click', () => backdrop?.classList.remove('open'));
    backdrop?.addEventListener('click', e => { if (e.target === backdrop) backdrop.classList.remove('open'); });
    sp?.querySelectorAll('span').forEach((s, i) => {
      s.addEventListener('click', () => {
        _pickedStars = i + 1;
        sp.querySelectorAll('span').forEach((x, j) => { x.className = j <= i ? 'on' : 'off'; });
      });
    });
    form?.addEventListener('submit', e => {
      e.preventDefault();
      const name = document.getElementById('rName')?.value.trim();
      const role = document.getElementById('rRole')?.value.trim();
      const text = document.getElementById('rText')?.value.trim();
      if (!name || !text) return;
      ReviewsData.unshift({ n: name, role: role || 'Verified User', rating: _pickedStars, text, avatar: '😊', bg: 'rgba(99,102,241,.12)' });
      rebuild();
      backdrop?.classList.remove('open');
      form.reset();
      sp?.querySelectorAll('span').forEach((s, i) => { s.className = i < 4 ? 'on' : 'off'; });
      _pickedStars = 5;
      _Toast.show('Review submitted!', '⭐');
    });
  }

  /* ════════════════════════════════════════════════════════
     FAQ
  ════════════════════════════════════════════════════════ */
  function initFAQ() {
    document.querySelectorAll('.faq-q').forEach(q => {
      q.addEventListener('click', () => {
        const item    = q.closest('.faq-item');
        const wasOpen = item.classList.contains('open');
        document.querySelectorAll('.faq-item').forEach(i => i.classList.remove('open'));
        if (!wasOpen) item.classList.add('open');
      });
    });
  }

  /* ════════════════════════════════════════════════════════
     PLAN BUTTONS (pricing section on index page)
  ════════════════════════════════════════════════════════ */
  function initPlans() {
    document.querySelectorAll('[data-plan]').forEach(btn => {
      btn.addEventListener('click', () => {
        const plan = btn.dataset.plan;
        const user = _Session.get();
        if (!user) { window.location.href = 'signup.html?plan=' + plan; return; }
        user.plan  = plan;
        user.usage = 0;
        _Session.set(user);
        window.API?.post('/api/auth/plan', { email: user.email, plan }).catch(() => {});
        _Toast.show('Switched to ' + plan + ' plan!', '⭐');
        btn.textContent = 'Current Plan';
        btn.disabled    = true;
      });
    });
  }

  /* ════════════════════════════════════════════════════════
     GLOBAL CF NAMESPACE
  ════════════════════════════════════════════════════════ */
  window.CF = {
    stepNext:    ()       => Stepper.next(),
    stepPrev:    ()       => Stepper.prev(),
    stepGoto:    n        => Stepper.goto(n),
    chipSelect:  (el, g)  => Stepper.chipSelect(el, g),
    addCustom:   g        => Stepper.addCustom(g),
    fetchLeads:  ()       => Stepper.fetch(),
    filterLeads: (t, el)  => Results.setFilter(t, el),
    sortLeads:   (k, el)  => Results.setSort(k, el),
    switchTab:   (t, el)  => Outreach.setType(t, el),
    copyScript:  ()       => Outreach.copy(),
    TEST_MODE,
  };

  /* ════════════════════════════════════════════════════════
     BOOT
  ════════════════════════════════════════════════════════ */
  document.addEventListener('DOMContentLoaded', () => {
    Stepper.init();
    initReviews();
    initFAQ();
    initPlans();
  });
})();
