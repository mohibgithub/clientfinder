/* ============================================================
   ClientFinder  auth.js
   Login, Signup logic with validation
   ============================================================ */
(function () {
  'use strict';

  /* ── SIGNUP ─────────────────────────────────────────────── */
  const Signup = {
    init() {
      const form = document.getElementById('signupForm');
      if (!form) return;

      // Pre-fill plan from query
      const plan = new URLSearchParams(window.location.search).get('plan');
      if (plan) {
        const planEl = document.getElementById('planSelect');
        if (planEl) planEl.value = plan;
      }

      // Password strength
      const pwField = document.getElementById('password');
      if (pwField) {
        pwField.addEventListener('input', () => this._strengthCheck(pwField.value));
        document.getElementById('pwToggle')?.addEventListener('click', () => this._togglePw('password', 'pwToggle'));
      }

      form.addEventListener('submit', async e => {
        e.preventDefault();
        if (!this._validate()) return;
        const btn = form.querySelector('[type="submit"]');
        btn.disabled = true; btn.textContent = 'Creating account...';
        try {
          await this._submit();
        } catch {
          Toast.show('Something went wrong. Try again.', '❌');
          btn.disabled = false; btn.textContent = 'Create Account';
        }
      });
    },

    _validate() {
      const name  = document.getElementById('name')?.value.trim();
      const email = document.getElementById('email')?.value.trim();
      const pw    = document.getElementById('password')?.value;
      const plan  = document.getElementById('planSelect')?.value;
      let ok = true;
      FormVal.clearAll(['name','email','password']);
      if (!FormVal.required(name))  { FormVal.showError('name','Name is required'); ok=false; }
      if (!FormVal.email(email))    { FormVal.showError('email','Enter a valid email address'); ok=false; }
      if (!FormVal.minLen(pw,8))    { FormVal.showError('password','Password must be at least 8 characters'); ok=false; }
      return ok;
    },

    async _submit() {
      const payload = {
        name:  document.getElementById('name').value.trim(),
        email: document.getElementById('email').value.trim(),
        password: document.getElementById('password').value,
        plan: document.getElementById('planSelect')?.value || 'free',
      };
      // Try real backend first, fallback to local simulation
      try {
        const res = await API.post('/auth/signup', payload);
        if (res.success) {
          Session.set(res.user);
          Toast.show('Account created!', '🎉');
          setTimeout(() => { window.location.href = 'dashboard.html'; }, 800);
          return;
        }
        if (res.error === 'exists') { FormVal.showError('email', 'Email already registered'); return; }
        throw new Error(res.error);
      } catch (err) {
        // Offline fallback  local-only account
        if (err.message !== 'exists') {
          const user = { ...payload, password: undefined, usage: 0 };
          Session.set(user);
          Toast.show('Account created (local mode)!', '🎉');
          setTimeout(() => { window.location.href = 'dashboard.html'; }, 800);
        }
      }
    },

    _strengthCheck(pw) {
      const bars  = document.querySelectorAll('.pw-strength-bar');
      const label = document.querySelector('.pw-strength-label');
      const score = [/[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/, /.{8,}/].filter(r => r.test(pw)).length;
      const levels = ['','#EF4444','#F59E0B','#3B82F6','#10B981'];
      const labels = ['','Weak','Fair','Good','Strong'];
      bars.forEach((b, i) => { b.style.background = i < score ? levels[score] : ''; });
      if (label) { label.textContent = pw ? labels[score] : ''; label.style.color = levels[score]; }
    },

    _togglePw(fieldId, btnId) {
      const f = document.getElementById(fieldId);
      const b = document.getElementById(btnId);
      if (!f) return;
      const show = f.type === 'password';
      f.type = show ? 'text' : 'password';
      if (b) b.textContent = show ? '🙈' : '👁️';
    },
  };

  /* ── LOGIN ───────────────────────────────────────────────── */
  const Login = {
    init() {
      const form = document.getElementById('loginForm');
      if (!form) return;
      document.getElementById('pwToggleL')?.addEventListener('click', () => {
        const f = document.getElementById('loginPw');
        const b = document.getElementById('pwToggleL');
        if (!f) return;
        const show = f.type === 'password';
        f.type = show ? 'text' : 'password';
        if (b) b.textContent = show ? '🙈' : '👁️';
      });
      form.addEventListener('submit', async e => {
        e.preventDefault();
        if (!this._validate()) return;
        const btn = form.querySelector('[type="submit"]');
        btn.disabled = true; btn.textContent = 'Signing in...';
        try {
          await this._submit();
        } catch {
          Toast.show('Something went wrong. Try again.', '❌');
        }
        btn.disabled = false; btn.textContent = 'Sign In';
      });
    },

    _validate() {
      const email = document.getElementById('loginEmail')?.value.trim();
      const pw    = document.getElementById('loginPw')?.value;
      let ok = true;
      FormVal.clearAll(['loginEmail','loginPw']);
      if (!FormVal.email(email)) { FormVal.showError('loginEmail','Enter a valid email'); ok=false; }
      if (!FormVal.required(pw)) { FormVal.showError('loginPw','Password is required'); ok=false; }
      return ok;
    },

    async _submit() {
      const email = document.getElementById('loginEmail').value.trim();
      const pw    = document.getElementById('loginPw').value;
      try {
        const res = await API.post('/auth/login', { email, password: pw });
        if (res.success) {
          Session.set(res.user);
          Toast.show('Welcome back!', '👋');
          setTimeout(() => { window.location.href = 'dashboard.html'; }, 700);
          return;
        }
        const msg = res.error === 'credentials' ? 'Incorrect email or password' : (res.error || 'Login failed');
        FormVal.showError('loginPw', msg);
      } catch {
        // Offline fallback
        const existing = Session.get();
        if (existing && existing.email === email) {
          Toast.show('Welcome back!', '👋');
          setTimeout(() => { window.location.href = 'dashboard.html'; }, 700);
        } else {
          FormVal.showError('loginPw', 'Incorrect email or password');
        }
      }
    },
  };

  document.addEventListener('DOMContentLoaded', () => {
    Signup.init();
    Login.init();
    // Redirect if already logged in
    if (Session.get() && (window.location.pathname.includes('login') || window.location.pathname.includes('signup'))) {
      window.location.href = 'dashboard.html';
    }
  });
})();
