/* ============================================================
   ClientFinder  components.js
   Shared header + footer HTML injected into every page
   ============================================================ */
(function () {
  'use strict';

  const HEADER_HTML = `
<header id="header" role="banner">
  <div class="nav-inner">
    <a href="index.html" class="nav-logo" aria-label="ClientFinder home">
      <span class="nav-logo-em">⚡</span>ClientFinder
    </a>
    <nav class="nav-links" aria-label="Main navigation">
      <a href="index.html#how"     class="nav-link">How It Works</a>
      <a href="index.html#tool"    class="nav-link">Find Clients</a>
      <a href="index.html#pricing" class="nav-link">Pricing</a>
      <a href="index.html#reviews" class="nav-link">Reviews</a>
      <a href="contact.html"       class="nav-link">Contact</a>
    </nav>
    <div class="nav-right" id="navRight">
      <button class="theme-btn" id="themeBtn" onclick="Theme.toggle()" title="Toggle theme">☀️</button>
      <a href="login.html"    class="btn btn-ghost btn-sm">Sign In</a>
      <a href="signup.html"   class="btn btn-primary btn-sm">Get Started Free</a>
      <button class="hamburger" id="hamburgerBtn" aria-label="Menu" aria-expanded="false">
        <span></span><span></span><span></span>
      </button>
    </div>
  </div>
  <nav class="mobile-drawer" id="mobileDrawer" aria-label="Mobile navigation">
    <a href="index.html#how">How It Works</a>
    <a href="index.html#tool">Find Clients</a>
    <a href="index.html#pricing">Pricing</a>
    <a href="index.html#reviews">Reviews</a>
    <a href="contact.html">Contact</a>
    <a href="login.html" class="btn btn-ghost btn-sm" style="margin-top:8px;justify-content:center">Sign In</a>
    <a href="signup.html" class="btn btn-primary btn-sm" style="justify-content:center;margin-top:6px">Get Started Free</a>
  </nav>
</header>`;

  const FOOTER_HTML = `
<footer role="contentinfo">
  <div class="footer-inner">
    <div class="footer-top">
      <div>
        <a href="index.html" class="footer-logo">⚡ ClientFinder</a>
        <p class="footer-desc">AI-powered lead generation and personalised outreach for freelancers and small agencies in India and beyond.</p>
        <div class="footer-socials">
          <a href="#" class="social-pill" aria-label="Twitter">𝕏</a>
          <a href="#" class="social-pill" aria-label="LinkedIn">in</a>
          <a href="#" class="social-pill" aria-label="Reddit">r/</a>
          <a href="#" class="social-pill" aria-label="YouTube">▶</a>
        </div>
      </div>
      <div>
        <div class="footer-col-title">Product</div>
        <a href="index.html#how"     class="footer-link">How It Works</a>
        <a href="index.html#pricing" class="footer-link">Pricing</a>
        <a href="index.html#reviews" class="footer-link">Reviews</a>
        <a href="index.html#faq"     class="footer-link">FAQ</a>
      </div>
      <div>
        <div class="footer-col-title">Company</div>
        <a href="contact.html"  class="footer-link">Contact Us</a>
        <a href="privacy.html"  class="footer-link">Privacy Policy</a>
        <a href="terms.html"    class="footer-link">Terms of Service</a>
        <a href="login.html"    class="footer-link">Sign In</a>
      </div>
    </div>
    <div class="footer-bottom">
      <p class="footer-copy">2025 ClientFinder. Built for Indian freelancers, used globally.</p>
      <div class="footer-legal">
        <a href="privacy.html">Privacy</a>
        <a href="terms.html">Terms</a>
        <a href="contact.html">Contact</a>
      </div>
    </div>
  </div>
</footer>`;

  function inject() {
    // Inject header
    const headerSlot = document.getElementById('headerSlot');
    if (headerSlot) headerSlot.outerHTML = HEADER_HTML;

    // Inject footer
    const footerSlot = document.getElementById('footerSlot');
    if (footerSlot) footerSlot.outerHTML = FOOTER_HTML;

    // Mark active nav link
    const path = window.location.pathname.split('/').pop() || 'index.html';
    document.querySelectorAll('.nav-link').forEach(a => {
      const href = a.getAttribute('href') || '';
      if (href.startsWith(path) || (path === '' && href.startsWith('index'))) {
        a.style.color = 'var(--c-text)';
        a.style.background = 'var(--c-surf)';
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inject);
  } else {
    inject();
  }
})();
