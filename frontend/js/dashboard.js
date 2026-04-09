/* ============================================================
   ClientFinder — dashboard.js
   Fetches live data from /api/auth/me and /api/history
   ============================================================ */
(function () {
  'use strict';

  const PLAN_LIMITS = { free: 10, pro: 100, premium: 999999 };
  const PLAN_LABELS = { free: 'Free', pro: 'Pro', premium: 'Premium' };

  const Dashboard = {
    user: null,

    async init() {
      if (!Session.requireAuth()) return;

      /* Always fetch fresh user data from backend on dashboard load.
         This ensures usage count, plan, and credits are accurate —
         not stale from a localStorage snapshot taken during login. */
      await this._refreshUser();

      this._renderHeader(this.user);
      this._renderStats(this.user);
      this._initSidebar();
      this._initPlanButtons(this.user);

      /* Load history from API */
      await this._loadHistory(this.user.email);
    },

    /* ── Fetch fresh user from backend ─────────────────────── */
    async _refreshUser() {
      const local = Session.get();
      if (!local) return;

      try {
        const data = await API.get('/api/auth/me');
        if (data.success && data.user) {
          /* Merge fresh server data back into localStorage */
          Session.set(data.user);
          this.user = data.user;
        } else {
          this.user = local;
        }
      } catch {
        /* Network error — fall back to cached session */
        console.warn('[Dashboard] Could not refresh user from server, using cached session');
        this.user = local;
      }
    },

    /* ── Render sidebar header ──────────────────────────────── */
    _renderHeader(user) {
      const nameEl = document.getElementById('dashName');
      const planEl = document.getElementById('dashPlan');
      const avEl   = document.getElementById('dashAvatar');
      if (nameEl) nameEl.textContent = user.name || 'User';
      if (planEl) {
        planEl.textContent = PLAN_LABELS[user.plan] || 'Free';
        planEl.className = 'badge badge-' + (
          user.plan === 'premium' ? 'amber' :
          user.plan === 'pro'     ? 'indigo' : 'green'
        );
      }
      if (avEl) avEl.textContent = (user.name || 'U')[0].toUpperCase();
    },

    /* ── Render stat cards + usage bar ─────────────────────── */
    _renderStats(user) {
      const plan   = user.plan || 'free';
      const limit  = PLAN_LIMITS[plan];
      const used   = user.usage || 0;
      const remain = limit === 999999 ? 'Unlimited' : Math.max(0, limit - used);
      const pct    = limit === 999999 ? 2 : Math.min(100, Math.round((used / limit) * 100));

      this._setText('statPlan',     PLAN_LABELS[plan]);
      this._setText('statUsed',     used);
      this._setText('statRemain',   remain);
      this._setText('statSearches', user.totalSearches || used);

      /* Usage bar */
      const bar = document.getElementById('usageBar');
      if (bar) {
        bar.style.width      = pct + '%';
        bar.style.background = pct > 80 ? '#EF4444' : pct > 60 ? '#F59E0B' : 'var(--g-brand)';
      }
      this._setText('usedLabel',  used + ' used');
      this._setText('limitLabel', limit === 999999 ? 'Unlimited' : limit + ' total');

      /* Plan display card */
      this._setText('planDisplayName',   PLAN_LABELS[plan] + ' Plan');
      this._setText('planDisplayLimits',
        limit === 999999 ? 'Unlimited leads per month' : limit + ' leads per month');
    },

    /* ── Load history from /api/history ────────────────────── */
    async _loadHistory(email) {
      const tbody = document.getElementById('historyBody');
      if (!tbody) return;

      tbody.innerHTML =
        '<tr><td colspan="4" style="text-align:center;padding:24px;color:var(--c-text3)">Loading history...</td></tr>';

      try {
        const data = await API.get('/api/history?email=' + encodeURIComponent(email));

        if (!data.success || !data.history || !data.history.length) {
          tbody.innerHTML =
            '<tr><td colspan="4" style="text-align:center;padding:32px;color:var(--c-text3)">' +
            'No searches yet. Use the finder to generate your first leads.</td></tr>';
          return;
        }

        tbody.innerHTML = data.history.map(h => {
          const date = h.createdAt
            ? new Date(h.createdAt).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' })
            : 'Unknown date';
          const nicheClean = h.niche ? h.niche.replace(/^[^\w]+/, '').trim() : 'Unknown';
          return (
            '<tr>' +
            '<td class="td-name">' + escHtml(nicheClean) + '</td>' +
            '<td>' + escHtml(h.location || '') + '</td>' +
            '<td>' + (h.leadsCount || 0) + '</td>' +
            '<td><span class="badge badge-green">' + date + '</span></td>' +
            '</tr>'
          );
        }).join('');

      } catch (e) {
        console.error('[Dashboard] History load failed:', e.message);
        tbody.innerHTML =
          '<tr><td colspan="4" style="text-align:center;padding:24px;color:var(--c-text3)">' +
          'Could not load history. Check your connection.</td></tr>';
      }
    },

    /* ── Sidebar toggle (mobile) ────────────────────────────── */
    _initSidebar() {
      const toggle  = document.getElementById('sidebarToggle');
      const sidebar = document.getElementById('dashSidebar');
      const overlay = document.getElementById('dashOverlay');
      if (!toggle || !sidebar) return;

      const close = () => {
        sidebar.classList.remove('open');
        overlay?.classList.remove('active');
      };

      toggle.addEventListener('click', () => {
        const open = sidebar.classList.toggle('open');
        overlay?.classList.toggle('active', open);
      });
      overlay?.addEventListener('click', close);
    },

    /* ── Plan upgrade buttons ───────────────────────────────── */
    _initPlanButtons(user) {
      document.querySelectorAll('[data-upgrade-plan]').forEach(btn => {
        const plan = btn.dataset.upgradePlan;

        if (plan === (user.plan || 'free')) {
          btn.textContent = 'Current Plan';
          btn.disabled    = true;
          return;
        }

        btn.addEventListener('click', async () => {
          btn.disabled    = true;
          btn.textContent = 'Switching...';
          try {
            const res = await API.post('/auth/plan', { email: user.email, plan });
            if (res.success) {
              Session.set(res.user);
              Toast.show('Switched to ' + PLAN_LABELS[plan] + ' plan!', '🎉');
              setTimeout(() => location.reload(), 900);
              return;
            }
          } catch {}
          /* Offline fallback */
          user.plan  = plan;
          user.usage = 0;
          Session.set(user);
          Toast.show('Switched to ' + PLAN_LABELS[plan] + ' plan!', '🎉');
          setTimeout(() => location.reload(), 900);
        });
      });
    },

    /* ── Helper ─────────────────────────────────────────────── */
    _setText(id, value) {
      const el = document.getElementById(id);
      if (el) el.textContent = value;
    },
  };

  /* ── XSS helper ─────────────────────────────────────────── */
  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ── Boot ───────────────────────────────────────────────── */
  document.addEventListener('DOMContentLoaded', () => {
    Dashboard.init();

    /* Sidebar active link on scroll */
    const sections  = ['overview', 'history', 'billing'];
    const sideLinks = document.querySelectorAll('.sidebar-link[href^="#"]');

    const onScroll = () => {
      let current = '';
      sections.forEach(id => {
        const el = document.getElementById(id);
        if (el && window.scrollY >= el.offsetTop - 120) current = id;
      });
      sideLinks.forEach(a => {
        a.classList.toggle('active', a.getAttribute('href') === '#' + current);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    sideLinks.forEach(a => {
      a.addEventListener('click', e => {
        const href = a.getAttribute('href');
        if (href && href.startsWith('#')) {
          e.preventDefault();
          const target = document.getElementById(href.slice(1));
          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });
  });
})();
