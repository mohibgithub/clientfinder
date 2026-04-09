/* ============================================================
   ClientFinder — shared.js
   Theme, Nav, Session, API helper, Toast, Reveal, FormVal
   ============================================================ */
(function () {
  'use strict';

  /* ── THEME ──────────────────────────────────────────────── */
  window.Theme = {
    init() {
      const saved = localStorage.getItem('cf_theme') || 'dark';
      this._apply(saved);
    },
    toggle() {
      const cur = document.documentElement.dataset.theme;
      this._apply(cur === 'light' ? 'dark' : 'light');
    },
    _apply(t) {
      document.documentElement.dataset.theme = t;
      localStorage.setItem('cf_theme', t);
      const btn = document.getElementById('themeBtn');
      if (btn) btn.textContent = t === 'light' ? '🌙' : '☀️';
    },
  };

  /* ── NAV ────────────────────────────────────────────────── */
  window.Nav = {
    init() {
      setTimeout(() => this._setup(), 0);
    },
    _setup() {
      const header    = document.getElementById('header');
      const burger    = document.getElementById('hamburgerBtn');
      const drawer    = document.getElementById('mobileDrawer');
      const mobileCta = document.getElementById('mobileCta');

      window.addEventListener('scroll', () => {
        if (header)    header.classList.toggle('scrolled', window.scrollY > 20);
        if (mobileCta) mobileCta.classList.toggle('show', window.scrollY > 380);
      }, { passive: true });

      if (header && !document.querySelector('.hero')) {
        header.classList.add('scrolled');
      }

      if (burger && drawer) {
        burger.addEventListener('click', () => {
          const open = drawer.classList.toggle('open');
          burger.classList.toggle('open', open);
          burger.setAttribute('aria-expanded', String(open));
        });
        drawer.querySelectorAll('a').forEach(a =>
          a.addEventListener('click', () => {
            drawer.classList.remove('open');
            burger.classList.remove('open');
          })
        );
      }

      this._renderUserNav();
    },

    _renderUserNav() {
      const user     = Session.get();
      const navRight = document.getElementById('navRight');
      if (!navRight) return;

      if (user) {
        const initial  = user.name ? user.name[0].toUpperCase() : 'U';
        const planMap  = { free: 'Free', pro: 'Pro', premium: 'Premium' };
        const planLimits = { free: 10, pro: 100, premium: 999999 };
        const limit    = planLimits[user.plan] || 10;
        const used     = user.usage || 0;
        const remaining = limit === 999999 ? '∞' : Math.max(0, limit - used);

        navRight.innerHTML = `
          <button class="theme-btn" id="themeBtn" onclick="Theme.toggle()" title="Toggle theme">☀️</button>
          <a href="dashboard.html" class="nav-user">
            <div class="nav-avatar">${initial}</div>
            <span>${user.name || 'Account'}</span>
          </a>
          <span class="credits-display" style="font-size:12px;color:var(--c-text3);padding:0 4px"
            title="Credits remaining this period">${remaining} credits</span>
          <button class="btn btn-ghost btn-sm" onclick="Session.logout()">Logout</button>
          <button class="hamburger" id="hamburgerBtn" aria-label="Menu" aria-expanded="false">
            <span></span><span></span><span></span>
          </button>`;
      }

      const t  = localStorage.getItem('cf_theme') || 'dark';
      const tb = document.getElementById('themeBtn');
      if (tb) tb.textContent = t === 'light' ? '🌙' : '☀️';
    },
  };

  /* ── SESSION ────────────────────────────────────────────── */
  window.Session = {
    get() {
      try { return JSON.parse(localStorage.getItem('cf_user') || 'null'); } catch { return null; }
    },
    set(user) {
      localStorage.setItem('cf_user', JSON.stringify(user));
    },
    logout() {
      localStorage.removeItem('cf_user');
      window.location.href = 'index.html';
    },
    requireAuth() {
      if (!this.get()) { window.location.href = 'login.html'; return false; }
      return true;
    },
    /* Called only when server didn't return remaining (anonymous search) */
    consumeCredit() {
      const user = this.get();
      if (!user) return false;
      const limits = { free: 10, pro: 100, premium: Infinity };
      const limit  = limits[user.plan] || 10;
      if ((user.usage || 0) >= limit) return false;
      user.usage = (user.usage || 0) + 1;
      this.set(user);
      return true;
    },
    /* Reads remaining credits from localStorage snapshot */
    getRemaining() {
      const user = this.get();
      if (!user) return 0;
      /* Premium has no limit — return a large number so credit check passes */
      if (user.plan === 'premium') return 999999;
      const limits = { free: 10, pro: 100 };
      const limit  = limits[user.plan] || 10;
      return Math.max(0, limit - (user.usage || 0));
    },
  };

  /* ── API HELPER ─────────────────────────────────────────── */
  window.API = {
    base: '/api',
    async post(path, body) {
      const cleanPath = path.startsWith('/api') ? path.slice(4) : path;
      const res = await fetch(this.base + cleanPath, {
        method:      'POST',
        headers:     { 'Content-Type': 'application/json' },
        body:        JSON.stringify(body),
        credentials: 'include',
      });
      return res.json();
    },
    async get(path) {
      /* Support both /api/xyz and /xyz paths */
      const cleanPath = path.startsWith('/api') ? path.slice(4) : path;
      const res = await fetch(this.base + cleanPath, { credentials: 'include' });
      return res.json();
    },
  };

  /* ── TOAST ──────────────────────────────────────────────── */
  window.Toast = {
    _t: null,
    show(msg, icon = '✓', duration = 3200) {
      let box = document.getElementById('toastBox');
      if (!box) {
        box = document.createElement('div');
        box.id = 'toastBox';
        box.className = 'toast-box';
        box.innerHTML = '<span class="t-icon"></span><span class="t-msg"></span>';
        document.body.appendChild(box);
      }
      box.querySelector('.t-icon').textContent = icon;
      box.querySelector('.t-msg').textContent  = msg;
      box.classList.add('show');
      clearTimeout(this._t);
      this._t = setTimeout(() => box.classList.remove('show'), duration);
    },
  };

  /* ── SCROLL REVEAL ──────────────────────────────────────── */
  window.Reveal = {
    init() {
      if (!('IntersectionObserver' in window)) {
        document.querySelectorAll('.reveal').forEach(el => el.classList.add('in-view'));
        return;
      }
      const io = new IntersectionObserver((entries) => {
        entries.forEach(en => {
          if (en.isIntersecting) { en.target.classList.add('in-view'); io.unobserve(en.target); }
        });
      }, { threshold: 0.12 });
      document.querySelectorAll('.reveal').forEach(el => io.observe(el));
    },
  };

  /* ── FORM VALIDATION HELPERS ────────────────────────────── */
  window.FormVal = {
    required(val) { return val && val.trim().length > 0; },
    email(val)    { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val); },
    minLen(val,n) { return val && val.trim().length >= n; },
    showError(fieldId, msg) {
      const field = document.getElementById(fieldId);
      const errEl = document.getElementById(fieldId + 'Err');
      if (field) field.classList.add('error');
      if (errEl) { errEl.textContent = msg; errEl.classList.add('show'); }
    },
    clearError(fieldId) {
      const field = document.getElementById(fieldId);
      const errEl = document.getElementById(fieldId + 'Err');
      if (field) field.classList.remove('error');
      if (errEl) errEl.classList.remove('show');
    },
    clearAll(ids) { ids.forEach(id => this.clearError(id)); },
  };

  /* ── BOOT ───────────────────────────────────────────────── */
  document.addEventListener('DOMContentLoaded', () => {
    Theme.init();
    Nav.init();
    Reveal.init();

    const header = document.getElementById('header');
    if (header && !document.querySelector('.hero')) {
      header.classList.add('scrolled');
    }
  });
})();
