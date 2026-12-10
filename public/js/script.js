/* ═══════════════════════════════════════════════════════════════
   script.js — Mac GunJon
   Production build — single file for all pages
   Sections: Navbar · Lead Form · Project Store · Projects Page · Admin
════════════════════════════════════════════════════════════════ */

/* ─── Shared Navbar ─────────────────────────────────────────── */
(function renderNavbar() {
  const root = document.getElementById('navbar-root');
  if (!root) return;

  const page = ((location.pathname.split('/').pop() || 'index').replace(/\.html$/i, '') || 'index');

  const desktopLinks = [
    { href: 'projects',   text: 'Projects' },
    { href: 'market',     text: 'Marketplace' },
    { href: 'deploy',     text: 'Deploy' },
    { href: 'invoice',    text: 'Invoice' },
  ];

  const drawerLinks = [
    { href: '/',        text: 'Home' },
    { href: 'projects', text: 'Projects' },
    { href: 'market',   text: 'Marketplace' },
    { href: 'deploy',   text: 'Deploy' },
    { href: 'invoice',  text: 'Invoice' },
    { href: 'cart',     text: 'Cart' },
  ];

  root.innerHTML = `
    <nav class="navbar">
      <a href="/" class="nav-brand">
        <img src="https://i.ibb.co.com/Q3DKpxYh/mac-gunjon-logo-jpg.png" alt="Mac GunJon logo">
        <span class="nav-brand-text">Mac GunJon</span>
      </a>
      <div class="nav-links">
        ${desktopLinks.map(l => `
          <a href="${l.href}" class="nav-link-item${page === l.href ? ' active-link' : ''}">${l.text}</a>
        `).join('')}
        <a href="cart" class="mk-cart-icon" title="Cart" style="margin-right:4px;">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
          <span class="mk-cart-badge">0</span>
        </a>
        <a href="#" class="nav-cta nav-cta-server" data-nav-server target="_blank" rel="noopener noreferrer">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/></svg>
          Server
        </a>
      </div>
      <button class="nav-toggle" aria-label="Toggle menu" aria-expanded="false">
        <span class="nav-toggle-bar"></span>
        <span class="nav-toggle-bar"></span>
        <span class="nav-toggle-bar"></span>
      </button>
    </nav>
    <div class="nav-drawer" aria-hidden="true">
      ${drawerLinks.map(l => `
        <a href="${l.href}" class="nav-drawer-link${page === l.href ? ' active' : ''}">${l.text}</a>
      `).join('')}
      <a href="#" class="nav-cta nav-drawer-cta nav-cta-server" data-nav-server target="_blank" rel="noopener noreferrer">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/></svg>
        Server
      </a>
    </div>`;

  const toggle = root.querySelector('.nav-toggle');
  const drawer = root.querySelector('.nav-drawer');
  if (toggle && drawer) {
    const close = () => {
      drawer.classList.remove('open');
      toggle.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
      drawer.setAttribute('aria-hidden', 'true');
    };
    toggle.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = drawer.classList.toggle('open');
      toggle.classList.toggle('open', isOpen);
      toggle.setAttribute('aria-expanded', String(isOpen));
      drawer.setAttribute('aria-hidden', String(!isOpen));
    });
    drawer.querySelectorAll('a').forEach(a => a.addEventListener('click', close));
    document.addEventListener('click', (e) => {
      if (!root.contains(e.target)) close();
    });
  }
})();

/* ─── Config ─────────────────────────────────────────────────── */
// Base default — overridden at runtime by applySiteSettings() from localStorage
let WEBHOOK_URL = localStorage.getItem('mgj_home')
  ? (JSON.parse(localStorage.getItem('mgj_home') || '{}').webhookUrl || 'https://macarlka.app.n8n.cloud/webhook/lead-capture')
  : 'https://macarlka.app.n8n.cloud/webhook/lead-capture';

/* ══════════════════════════════════════════════════════════════
   1. INDEX PAGE — Lead form + n8n webhook (production)
══════════════════════════════════════════════════════════════ */
(function initLeadForm() {
  const form       = document.getElementById('contactForm');
  if (!form) return;

  const submitBtn  = document.getElementById('submitBtn');
  const successMsg = document.getElementById('successMessage');
  const steps      = document.querySelectorAll('.step');

  /* ── Client-side validation ── */
  function validate() {
    const name    = document.getElementById('name')?.value.trim();
    const email   = document.getElementById('email')?.value.trim();
    const service = document.getElementById('service')?.value;
    const message = document.getElementById('message')?.value.trim();

    if (!name)    return 'Please enter your full name.';
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
                  return 'Please enter a valid email address.';
    if (!service) return 'Please select a service.';
    if (!message) return 'Please describe your project.';
    return null;
  }

  /* ── Submit handler ── */
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (submitBtn.disabled) return;

    // Validate first
    const err = validate();
    if (err) { _showFormError(form, submitBtn, err); return; }

    // UI: loading state
    submitBtn.disabled = true;
    submitBtn.classList.add('sending');
    submitBtn.innerHTML =
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" style="animation:spin .8s linear infinite">'
      + '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>'
      + '</svg> Sending…';

    steps.forEach((s, i) => s.classList.toggle('active', i <= 1));
    _clearFormError(form);

    // Build payload matching n8n field names exactly
    const now = new Date();
    const phoneCode   = document.getElementById('phoneCode')?.value || '';
    const phoneNumber = document.getElementById('phone')?.value.replace(/\D/g, '').trim() || '';
    const fullPhone   = phoneCode && phoneNumber ? '+' + phoneCode + phoneNumber : phoneNumber;
    const payload = {
      name:         document.getElementById('name').value.trim(),
      email:        document.getElementById('email').value.trim(),
      phone:        fullPhone,
      company:      document.getElementById('company')?.value.trim() || '',
      service:      document.getElementById('service').value,
      message:      document.getElementById('message').value.trim(),
      submitted_at: now.toLocaleString('en-GB', {
                      day: '2-digit', month: 'short', year: 'numeric',
                      hour: '2-digit', minute: '2-digit', hour12: true
                    })
    };

    try {
      const res = await fetch(WEBHOOK_URL, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(payload)
      });

      if (res.ok || res.status === 0) {
        _onSuccess(steps, form, successMsg);
      } else {
        throw new Error('Server responded with ' + res.status);
      }

    } catch (error) {
      console.error('[Webhook] fetch failed:', error);
      steps.forEach((s, i) => s.classList.toggle('active', i === 0));
      _showFormError(form, submitBtn,
        'Could not reach the server. Please check your connection and try again.'
      );

    } finally {
      submitBtn.disabled = false;
      submitBtn.classList.remove('sending');
      submitBtn.innerHTML = 'Send message →';
    }
  });

  function _onSuccess(steps, form, successMsg) {
    steps.forEach(s => s.classList.add('active'));
    form.style.display = 'none';
    successMsg.style.display = 'block';
    successMsg.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /* ── Global reset (called by back button onclick) ── */
  window.resetForm = function () {
    form.reset();
    form.style.display    = 'block';
    successMsg.style.display = 'none';
    steps.forEach((s, i) => s.classList.toggle('active', i === 0));
    _clearFormError(form);
  };

  /* ── Helpers ── */
  function _showFormError(form, btn, msg) {
    _clearFormError(form);
    const el = document.createElement('div');
    el.className = 'form-error';
    el.textContent = msg;
    el.style.cssText = [
      'background:#fef2f2', 'border:1px solid #fecaca',
      'color:#b91c1c', 'border-radius:8px',
      'padding:11px 14px', 'font-size:13px',
      'margin-top:10px', 'text-align:center'
    ].join(';');
    btn.insertAdjacentElement('afterend', el);
    setTimeout(() => el.remove(), 7000);
  }

  function _clearFormError(form) {
    form.querySelector('.form-error')?.remove();
  }

  /* ── CSS for spin keyframe (inject once) ── */
  if (!document.getElementById('_spin_style')) {
    const s = document.createElement('style');
    s.id = '_spin_style';
    s.textContent = '@keyframes spin{to{transform:rotate(360deg)}}';
    document.head.appendChild(s);
  }
})();


/* ══════════════════════════════════════════════════════════════
   2. PROJECT STORE — localStorage, shared by projects + admin
══════════════════════════════════════════════════════════════ */
const STORE_KEY = 'mgj_projects';
const CAT_STORE_KEY = 'mgj_categories';

/* ── Default categories (always present) ── */
const DEFAULT_CATS = [];

function getCategories() {
  try {
    const stored = JSON.parse(localStorage.getItem(CAT_STORE_KEY)) || [];
    // Merge: defaults first, then custom (no duplicates)
    const slugs = new Set(DEFAULT_CATS.map(c => c.slug));
    const custom = stored.filter(c => !slugs.has(c.slug));
    return [...DEFAULT_CATS, ...custom];
  } catch { return [...DEFAULT_CATS]; }
}

function getCustomCategories() {
  try { return JSON.parse(localStorage.getItem(CAT_STORE_KEY)) || []; }
  catch { return []; }
}

function saveCustomCategories(list) {
  try { localStorage.setItem(CAT_STORE_KEY, JSON.stringify(list)); }
  catch (e) { console.error('[CatStore] save failed:', e); }
  if (window.DBS) DBS.put('mgj_categories', list).then(r => {
    if (!r.ok) {
      console.warn('[CatStore] db sync failed:', r.error);
      if (r.error) alert('Category saved locally but not synced to the site: ' + r.error);
    }
  });
}

/* Build CAT_LABEL map dynamically */
function getCatLabel() {
  const map = {};
  getCategories().forEach(c => { map[c.slug] = c.label; });
  return map;
}

/* Category display label — falls back to a nicely formatted slug when the
   category isn't in the stored categories list (e.g. old project data). */
function _catLabel(slug) {
  if (!slug) return '';
  const known = getCatLabel()[slug];
  if (known && known !== slug) return known;
  return String(slug).replace(/[-_]+/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase());
}

function getProjects() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || []; }
  catch { return []; }
}

function saveProjects(list) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); }
  catch (e) { console.error('[Store] save failed:', e); }
  if (window.DBS) DBS.put('mgj_projects', list).then(r => {
    if (!r.ok) {
      console.warn('[Store] db sync failed:', r.error);
      if (r.error) alert('Project saved locally but not synced to the site: ' + r.error);
    }
  });
}

// Keep CAT_LABEL as a live getter alias
const CAT_LABEL = new Proxy({}, {
  get(_, slug) { return getCatLabel()[slug] || slug; }
});

const STATUS_MAP = {
  completed:     { label: 'Completed',   cls: 'status-done' },
  live:          { label: 'Live',        cls: 'status-live' },
  'in-progress': { label: 'In Progress', cls: 'status-wip'  },
  demo:          { label: 'Demo',        cls: 'status-demo' }
};

function _renderCard(p) {
  const status = STATUS_MAP[p.status] || STATUS_MAP.completed;
  const tags   = (p.tech || '')
    .split(',').map(t => t.trim()).filter(Boolean).slice(0, 3)
    .map(t => `<span class="tech-tag">${escHtml(t)}</span>`).join('');

  // Truncate description to ~120 chars (strip HTML tags for card)
  const plainDesc = p.description.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const shortDesc = plainDesc.length > 120
    ? plainDesc.slice(0, 120).trimEnd() + '…'
    : plainDesc;

  return `
  <article class="proj-card" data-cat="${escHtml(p.category)}" data-id="${escHtml(p.id)}">
    <a href="project?id=${escHtml(p.id)}" class="proj-card-img-link">
      ${p.image
        ? `<div class="proj-card-img"><img src="${escHtml(p.image)}" alt="${escHtml(p.title)}" loading="lazy" onerror="this.parentElement.innerHTML='<svg width=28 height=28 viewBox=\\'0 0 24 24\\' fill=none stroke=currentColor stroke-width=1.4 stroke-linecap=round stroke-linejoin=round><rect x=2 y=3 width=6 height=6 rx=1/><rect x=16 y=3 width=6 height=6 rx=1/><rect x=2 y=15 width=6 height=6 rx=1/><rect x=16 y=15 width=6 height=6 rx=1/></svg>';this.parentElement.className='proj-card-img proj-card-img--placeholder'"></div>`
        : `<div class="proj-card-img proj-card-img--placeholder">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="6" height="6" rx="1"/><rect x="16" y="3" width="6" height="6" rx="1"/><rect x="2" y="15" width="6" height="6" rx="1"/><rect x="16" y="15" width="6" height="6" rx="1"/></svg>
          </div>`
      }
    </a>
    <div class="proj-card-body">
      <div class="proj-card-meta">
        <span class="cat-badge">${escHtml(_catLabel(p.category))}</span>
        <span class="proj-status ${status.cls}">${status.label}</span>
        ${p.year ? `<span class="proj-year">${escHtml(String(p.year))}</span>` : ''}
      </div>
      <h3 class="proj-card-title">
        <a href="project?id=${escHtml(p.id)}">${escHtml(p.title)}</a>
      </h3>
      <p class="proj-card-desc">${escHtml(shortDesc)}</p>
      ${tags ? `<div class="tech-tags">${tags}</div>` : ''}
      <div class="proj-card-actions">
        <a href="project?id=${escHtml(p.id)}" class="proj-card-details-btn">
          View details
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
        </a>
        ${p.url
          ? `<a href="${escHtml(p.url)}" target="_blank" rel="noopener noreferrer" class="proj-card-link" title="View live">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              Live
            </a>`
          : ''
        }
      </div>
    </div>
  </article>`;
}

/* XSS-safe escape */
function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* Wire a file input so choosing a local image fills a text input with a dataURL */
window.bindImageUpload = function (fileId, targetId, maxDim, quality) {
  const fileEl = document.getElementById(fileId);
  const target = document.getElementById(targetId);
  if (!fileEl || !target) return;
  fileEl.addEventListener('change', async function () {
    const f = this.files && this.files[0];
    if (!f) return;
    try {
      const dataUrl = await DBS.uploadImage(f, maxDim || 900, quality || 0.75);
      target.value = dataUrl;
      const ev = new Event('input', { bubbles: true });
      target.dispatchEvent(ev);
      if (window._flashMsg) _flashMsg('upload-flash', 'Image attached');
    } catch (e) {
      alert(e.message);
    }
  });
};


/* ══════════════════════════════════════════════════════════════
   3. PROJECTS PAGE — dynamic filter + grid render
══════════════════════════════════════════════════════════════ */
(async function initProjectsPage() {
  const grid      = document.getElementById('projectGrid');
  const empty     = document.getElementById('projEmpty');
  const filterBtns = document.getElementById('filterBtns');
  const heroCount = document.getElementById('projHeroCount');
  if (heroCount) heroCount.textContent = getProjects().length + '+ Projects';
  if (!grid) return;

  const CAT_ICONS = {
    automation: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 15h3M1 9h3M1 15h3"/></svg>',
    web:        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
    bot:        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M8 12h.01M12 12h.01M16 12h.01"/></svg>',
    ai:         '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a5 5 0 0 1 5 5v1h1a3 3 0 0 1 0 6h-1v1a5 5 0 0 1-10 0v-1H6a3 3 0 0 1 0-6h1V7a5 5 0 0 1 5-5z"/></svg>',
  };

  let activeFilter = 'all';

  /* Build filter buttons from actual project categories */
  function buildFilters() {
    if (!filterBtns) return;
    const projects = getProjects();
    const usedCats = [...new Set(projects.map(p => p.category).filter(Boolean))];

    // Remove old dynamic buttons (keep only "All")
    filterBtns.querySelectorAll('.filter-btn:not([data-filter="all"])')
      .forEach(b => b.remove());

    usedCats.forEach(cat => {
      const label = _catLabel(cat);
      const icon  = CAT_ICONS[cat] || '';
      const btn   = document.createElement('button');
      btn.className = 'filter-btn';
      btn.dataset.filter = cat;
      btn.innerHTML = `${icon} ${label}`;
      filterBtns.appendChild(btn);
    });

    // Re-apply the active state (buttons are recreated on every rebuild,
    // otherwise the selected highlight silently disappears).
    filterBtns.querySelectorAll('.filter-btn').forEach(b =>
      b.classList.toggle('active', b.dataset.filter === activeFilter));

    // Single delegated listener — attached once so clicks survive rebuilds
    // and the "All" button never accumulates duplicate handlers.
    if (!filterBtns.dataset.listening) {
      filterBtns.dataset.listening = '1';
      filterBtns.addEventListener('click', e => {
        const btn = e.target.closest('.filter-btn');
        if (!btn) return;
        filterBtns.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        activeFilter = btn.dataset.filter;
        renderGrid(activeFilter);
      });
    }
  }

  function renderGrid(filter) {
    const all  = getProjects();
    const list = filter === 'all' ? all : all.filter(p => p.category === filter);
    if (list.length === 0) {
      grid.innerHTML      = '';
      empty.style.display = 'flex';
    } else {
      empty.style.display = 'none';
      grid.innerHTML      = list.map(_renderCard).join('');
    }
  }

  // Render instantly from the localStorage cache, then refresh in the
  // background (bundle TTL usually makes this a zero-network no-op).
  function doRender() {
    if (heroCount) heroCount.textContent = getProjects().length + '+ Projects';
    buildFilters();
    renderGrid(activeFilter);
  }
  doRender();
  if (window.DBS) DBS.hydrate(['mgj_projects', 'mgj_categories']).then(doRender);
})();


/* ══════════════════════════════════════════════════════════════
   4. ADMIN PAGE — login + CRUD
══════════════════════════════════════════════════════════════ */
(function initAdmin() {
  const loginWrap  = document.getElementById('adminLogin');
  if (!loginWrap) return;

  const AUTH_KEY       = 'mgj_admin_auth';
  const adminPanel     = document.getElementById('adminPanel');

  // Auto-restore session
  if (sessionStorage.getItem(AUTH_KEY) === '1') {
    loginWrap.style.display  = 'none';
    adminPanel.style.display = 'block';
    _showAdminPanel();
  }

  // Enter key on password input
  document.getElementById('adminPass')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') window.adminLogin();
  });

  // Image URL preview
  document.getElementById('pImage')?.addEventListener('input', function () {
    const wrap = document.getElementById('imgPreviewWrap');
    const img  = document.getElementById('imgPreview');
    if (this.value) {
      img.src = this.value;
      wrap.style.display = 'block';
      img.onerror = () => { wrap.style.display = 'none'; };
    } else {
      wrap.style.display = 'none';
    }
  });

  // Local image upload -> fills pImage with a resized dataURL
  if (window.bindImageUpload) bindImageUpload('pImageFile', 'pImage', 1200, 0.78);

  let editingId = null;

  /* ── Auth ── */
  async function _showAdminPanel() {
    // Pull latest data from DB into cache, then render everything
    await DBS.hydrate([
      'mgj_site', 'mgj_home', 'mgj_about', 'mgj_invoice_cfg', 'mgj_mk_cfg', 'mgj_seo',
      'mgj_categories', 'mgj_payment_methods', 'mgj_projects', 'mgj_mk_products',
    ]);
    // One-time migration: push any local-only data into the DB
    await DBS.seed([
      'mgj_site', 'mgj_home', 'mgj_about', 'mgj_invoice_cfg', 'mgj_mk_cfg', 'mgj_seo',
      'mgj_categories', 'mgj_payment_methods', 'mgj_projects', 'mgj_mk_products',
    ]);
    renderCategoryList();
    populateCategorySelect();
    if (typeof populateMkCategorySelect === 'function') populateMkCategorySelect();
    renderAdminList();
    if (typeof mkRenderAdminList === 'function') mkRenderAdminList();
    if (typeof mkRenderOrders === 'function') mkRenderOrders();
    if (typeof renderPaymentList === 'function') renderPaymentList();
    if (typeof loadSiteSettingsForm  === 'function') loadSiteSettingsForm();
    if (typeof loadHomeSettingsForm  === 'function') loadHomeSettingsForm();
    if (typeof loadAboutSettingsForm === 'function') loadAboutSettingsForm();
    if (typeof loadInvoiceCfgForm    === 'function') loadInvoiceCfgForm();
    if (typeof loadMarketCfgForm     === 'function') loadMarketCfgForm();
    if (typeof loadSeoSettingsForm   === 'function') loadSeoSettingsForm();
    if (typeof window.syncBadges === 'function') window.syncBadges();
  }

  function _showSecurityBanner() {
    const panel = document.getElementById('adminPanel');
    if (!panel || document.getElementById('admSecurityBanner')) return;
    const bar = document.createElement('div');
    bar.id = 'admSecurityBanner';
    bar.style.cssText = 'margin:0 0 16px;padding:12px 16px;border:1px solid #f59e0b;background:#fffbeb;border-radius:12px;font-size:13px;color:#78350f;line-height:1.5;';
    bar.innerHTML = '<strong>Security notice:</strong> You are still using the default admin password. Set a new one in <a href="#" onclick="switchSection(\'security\', this); return false;" style="color:#92400e;font-weight:700;text-decoration:underline;">Settings &rarr; Security</a> — saving is blocked until you do.';
    panel.prepend(bar);
  }

  window.adminLogin = async function () {
    const pass = (document.getElementById('adminPass')?.value || '').trim();
    const result = await DBS.verifyPassword(pass);
    if (result.ok) {
      sessionStorage.setItem(AUTH_KEY, '1');
      loginWrap.style.display  = 'none';
      adminPanel.style.display = 'block';
      if (result.bootstrap) _showSecurityBanner();
      _showAdminPanel();
    } else {
      const errEl = document.getElementById('loginError');
      if (errEl) { errEl.textContent = result.error || 'Invalid password.'; errEl.style.display = 'block'; }
    }
  };

  window.adminLogout = function () {
    sessionStorage.removeItem(AUTH_KEY);
    if (window.DBS && DBS.logout) DBS.logout();
    location.reload();
  };

  /* ── Save / Update ── */
  window.saveProject = function () {
    const title = (document.getElementById('pTitle')?.value || '').trim();
    const desc  = (document.getElementById('pDesc')?.value  || '').trim();
    const cat   = document.getElementById('pCategory')?.value || '';
    if (!title || !desc) { alert('Title and description are required.'); return; }
    if (!cat) { alert('Please create and select a category first.'); return; }

    const project = {
      id:          editingId || Date.now().toString(),
      title,
      description: desc,
      category:    document.getElementById('pCategory')?.value || '',
      tech:        (document.getElementById('pTech')?.value   || '').trim(),
      url:         (document.getElementById('pUrl')?.value    || '').trim(),
      image:       (document.getElementById('pImage')?.value  || '').trim(),
      status:      document.getElementById('pStatus')?.value  || 'completed',
      year:        document.getElementById('pYear')?.value    || new Date().getFullYear(),
    };

    const list = getProjects();
    if (editingId) {
      const idx = list.findIndex(p => p.id === editingId);
      if (idx !== -1) {
        project.createdAt = list[idx].createdAt;
        list[idx] = project;
      }
    } else {
      project.createdAt = new Date().toISOString();
      list.unshift(project);
    }

    saveProjects(list);
    _flashSaveMsg();
    window.cancelEdit();
    renderAdminList();
  };

  /* ── Edit ── */
  window.editProject = function (id) {
    const p = getProjects().find(p => p.id === id);
    if (!p) return;
    editingId = id;
    _setVal('pTitle',    p.title);
    _setVal('pDesc',     p.description);
    // Populate rich editor
    if (typeof populateEditor === 'function') populateEditor(p.description);
    _setVal('pCategory', p.category);
    _setVal('pTech',     p.tech     || '');
    _setVal('pUrl',      p.url      || '');
    _setVal('pImage',    p.image    || '');
    _setVal('pStatus',   p.status);
    _setVal('pYear',     p.year     || '');
    if (p.image) {
      document.getElementById('imgPreview').src       = p.image;
      document.getElementById('imgPreviewWrap').style.display = 'block';
    }
    _setTxt('formTitle',     'Edit Project');
    _setTxt('saveBtn',       'Update Project');
    _show  ('cancelEditBtn');
    document.querySelector('.admin-form-section')
      ?.scrollIntoView({ behavior: 'smooth' });
  };

  /* ── Delete ── */
  window.deleteProject = function (id) {
    if (!confirm('Delete this project? This cannot be undone.')) return;
    saveProjects(getProjects().filter(p => p.id !== id));
    renderAdminList();
  };

  /* ── Cancel edit ── */
  window.cancelEdit = function () {
    editingId = null;
    ['pTitle','pTech','pUrl','pImage','pYear']
      .forEach(id => _setVal(id, ''));
    // Clear rich editor
    if (typeof clearEditor === 'function') clearEditor();
    _setVal('pDesc', '');
    const sel = document.getElementById('pCategory');
    if (sel && sel.options.length > 0) sel.selectedIndex = 0;
    _setVal('pStatus',   'completed');
    document.getElementById('imgPreviewWrap').style.display = 'none';
    _setTxt('formTitle',    'Add New Project');
    _setTxt('saveBtn',      'Save Project');
    _hide  ('cancelEditBtn');
  };

  /* ── Delete all ── */
  window.clearAll = function () {
    if (!confirm('Delete ALL projects? This cannot be undone.')) return;
    saveProjects([]);
    renderAdminList();
  };

  /* ── Render admin list ── */
  function renderAdminList() {
    const list     = getProjects();
    const el       = document.getElementById('adminProjectList');
    const countEl  = document.getElementById('projCount');
    const clearBtn = document.getElementById('clearAllBtn');
    if (!el) return;

    if (countEl) countEl.textContent = list.length;
    if (clearBtn) clearBtn.style.display = list.length > 0 ? 'inline-flex' : 'none';

    // update hero stat
    const heroCount = document.getElementById('heroCount');
    if (heroCount) heroCount.textContent = list.length;

    if (list.length === 0) {
      el.innerHTML = '<div class="admin-empty">No projects yet. Add one above.</div>';
      return;
    }

    el.innerHTML = list.map(p => `
      <div class="admin-proj-item" data-id="${escHtml(p.id)}">
        ${p.image
          ? `<img src="${escHtml(p.image)}" alt="${escHtml(p.title)}" class="admin-proj-thumb" onerror="this.style.display='none'">`
          : `<div class="admin-proj-thumb admin-proj-thumb--ph">${escHtml((p.title[0]||'P').toUpperCase())}</div>`
        }
        <div class="admin-proj-info">
          <div class="admin-proj-title">${escHtml(p.title)}</div>
          <div class="admin-proj-sub">
            <span class="cat-badge">${escHtml(_catLabel(p.category))}</span>
            <span class="proj-year">${escHtml(String(p.year||''))}</span>
            ${p.url ? `<a href="${escHtml(p.url)}" target="_blank" rel="noopener" class="admin-proj-link">↗ Visit</a>` : ''}
          </div>
        </div>
        <div class="admin-proj-actions">
          <button class="btn-edit-sm"   onclick="editProject('${escHtml(p.id)}')">Edit</button>
          <button class="btn-delete-sm" onclick="deleteProject('${escHtml(p.id)}')">Delete</button>
        </div>
      </div>
    `).join('');
  }

  /* ── DOM helpers ── */
  function _setVal(id, val) {
    const el = document.getElementById(id);
    if (el) el.value = val;
  }
  function _setTxt(id, txt) {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  }
  function _show(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'inline-flex';
  }
  function _hide(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  }
  function _flashSaveMsg() {
    const msg = document.getElementById('saveMsg');
    if (!msg) return;
    msg.classList.add('visible');
    setTimeout(() => { msg.classList.remove('visible'); }, 2500);
  }

  /* ── Category Management ── */

  function populateCategorySelect() {
    const sel = document.getElementById('pCategory');
    if (!sel) return;
    const current = sel.value;
    sel.innerHTML = getCategories()
      .map(c => `<option value="${escHtml(c.slug)}">${escHtml(c.label)}</option>`)
      .join('');
    if (current) sel.value = current;
  }

  function renderCategoryList() {
    const el      = document.getElementById('catList');
    const countEl = document.getElementById('catCount');
    if (!el) return;
    const custom = getCustomCategories();
    const all    = getCategories();
    if (countEl) countEl.textContent = all.length;
    if (custom.length === 0) {
      el.innerHTML = '<div class="admin-empty" style="padding:20px;">No custom categories yet.</div>';
      return;
    }
    el.innerHTML = custom.map(c => `
      <div class="cat-item">
        <div class="cat-item-info">
          <span class="cat-item-label">${escHtml(c.label)}</span>
          <span class="cat-item-slug">${escHtml(c.slug)}</span>
        </div>
        <button class="btn-delete-sm" onclick="deleteCategory('${escHtml(c.slug)}')">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
          Remove
        </button>
      </div>
    `).join('');
  }

  window.addCategory = function () {
    const nameEl = document.getElementById('catNameInput');
    const slugEl = document.getElementById('catSlugInput');
    const errEl  = document.getElementById('catError');
    const name   = (nameEl?.value || '').trim();
    let   slug   = (slugEl?.value || '').trim()
                      .toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-');
    if (!slug && name)
      slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

    const showErr = msg => {
      if (!errEl) return;
      errEl.textContent   = msg;
      errEl.style.display = 'block';
      setTimeout(() => { errEl.style.display = 'none'; }, 4000);
    };

    if (!name) return showErr('Category name is required.');
    if (!slug || slug.length < 2) return showErr('Could not generate a valid slug (min 2 chars).');

    const all = getCategories();
    if (all.find(c => c.slug === slug))
      return showErr(`Slug "${slug}" already exists.`);
    if (all.find(c => c.label.toLowerCase() === name.toLowerCase()))
      return showErr(`Category "${name}" already exists.`);

    const custom = getCustomCategories();
    custom.push({ slug, label: name });
    saveCustomCategories(custom);

    if (nameEl) nameEl.value = '';
    if (slugEl) { slugEl.value = ''; slugEl.dataset.manual = '0'; }
    if (errEl)  errEl.style.display = 'none';

    renderCategoryList();
    populateCategorySelect();
    if (typeof populateMkCategorySelect === 'function') populateMkCategorySelect();
  };

  window.deleteCategory = function (slug) {
    const used = getProjects().some(p => p.category === slug);
    if (used) {
      alert(`Cannot delete: some projects use "${slug}". Change their category first.`);
      return;
    }
    if (!confirm(`Remove category "${slug}"?`)) return;
    saveCustomCategories(getCustomCategories().filter(c => c.slug !== slug));
    renderCategoryList();
    populateCategorySelect();
    if (typeof populateMkCategorySelect === 'function') populateMkCategorySelect();
  };

  // Auto-fill slug from name
  document.getElementById('catNameInput')?.addEventListener('input', function () {
    const slugEl = document.getElementById('catSlugInput');
    if (!slugEl || slugEl.dataset.manual === '1') return;
    slugEl.value = this.value.toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  });
  document.getElementById('catSlugInput')?.addEventListener('input', function () {
    this.dataset.manual = this.value ? '1' : '0';
  });
  document.getElementById('catNameInput')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') window.addCategory();
  });

  window._renderAdminList = renderAdminList;
})();

/* ══════════════════════════════════════════════════════════════
   5. PAYMENT METHODS — admin management
══════════════════════════════════════════════════════════════ */
(async function initPaymentMethods() {
  if (!document.getElementById('pmList')) return;
  if (window.DBS) await DBS.hydrate(['mgj_payment_methods']);
  renderPaymentList();

  window.addPaymentMethod = function () {
    const type   = document.getElementById('pmType')?.value || 'bKash';
    const number = (document.getElementById('pmNumber')?.value || '').trim();
    const label  = (document.getElementById('pmLabel')?.value  || '').trim();
    const errEl  = document.getElementById('pmError');

    const showErr = msg => {
      if (!errEl) return;
      errEl.textContent   = msg;
      errEl.style.display = 'block';
      setTimeout(() => { errEl.style.display = 'none'; }, 4000);
    };

    if (!number) return showErr('Account number is required.');

    const list = _getPMList();
    if (list.find(m => m.number === number && m.type === type))
      return showErr(`${type} ${number} already exists.`);

    list.push({ type, number, label });
    _savePMList(list);

    document.getElementById('pmNumber').value = '';
    document.getElementById('pmLabel').value  = '';
    if (errEl) errEl.style.display = 'none';
    renderPaymentList();
  };

  window.deletePaymentMethod = function (idx) {
    if (!confirm('Remove this payment method?')) return;
    const list = _getPMList();
    list.splice(idx, 1);
    _savePMList(list);
    renderPaymentList();
  };

  function renderPaymentList() {
    const el = document.getElementById('pmList');
    if (!el) return;
    const list = _getPMList();
    if (!list.length) {
      el.innerHTML = '<div class="admin-empty">No payment methods yet.</div>';
      return;
    }
    const brandColor = { bKash: '#e2136e', Nagad: '#f7941d', Rocket: '#8b2fc9', Bank: '#047857', Other: '#667085' };
    el.innerHTML = list.map((m, i) => `
      <div class="cat-item">
        <div class="cat-item-info">
          <span class="cat-item-label" style="color:${brandColor[m.type]||'#667085'}">${escHtml(m.type)}</span>
          <span class="cat-item-slug">${escHtml(m.number)}${m.label ? ' · ' + escHtml(m.label) : ''}</span>
        </div>
        <button class="btn-delete-sm" onclick="deletePaymentMethod(${i})">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
          Remove
        </button>
      </div>`).join('');
  }

  function _getPMList() {
    try { return JSON.parse(localStorage.getItem('mgj_payment_methods')) || []; }
    catch { return []; }
  }
  function _savePMList(list) {
    try { localStorage.setItem('mgj_payment_methods', JSON.stringify(list)); }
    catch (e) { console.error('[PM] save failed:', e); }
    if (window.DBS) DBS.put('mgj_payment_methods', list).then(r => { if (!r.ok) console.warn('[PM] db sync failed:', r.error); });
  }
})();
/* end of script */

/* ══════════════════════════════════════════════════════════════
   6. PROJECT DETAIL PAGE — project?id=xxx
══════════════════════════════════════════════════════════════ */
(async function initProjectDetail() {
  const el = document.getElementById('pdContent');
  if (!el) return;
  const id = new URLSearchParams(location.search).get('id');

  const showNotFound = () => {
    el.innerHTML = `
      <div class="pd-not-found">
        <div class="pd-not-found-icon">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        </div>
        <h2>Project not found</h2>
        <p>This project may have been removed or the link is incorrect.</p>
        <a href="projects" class="pd-back-btn">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
          Back to projects
        </a>
      </div>`;
  };

  function renderDetail(p) {
  // Update page title
  document.title = `${p.title} — Mac GunJon`;

  const status   = STATUS_MAP[p.status] || STATUS_MAP.completed;
  const catLabel = _catLabel(p.category);
  const tags     = (p.tech || '').split(',').map(t => t.trim()).filter(Boolean);
  const plainDesc = p.description.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

  // Related projects (same category, not current)
  const related = getProjects()
    .filter(pr => pr.category === p.category && pr.id !== p.id)
    .slice(0, 3);

  const relatedHtml = related.length ? `
    <section class="pd-related">
      <div class="pd-related-inner">
        <h2 class="pd-related-title">More in ${escHtml(catLabel)}</h2>
        <div class="pd-related-grid">
          ${related.map(r => {
            const rs = STATUS_MAP[r.status] || STATUS_MAP.completed;
            return `
            <a href="project?id=${escHtml(r.id)}" class="pd-related-card">
              ${r.image
                ? `<div class="pd-related-img"><img src="${escHtml(r.image)}" alt="${escHtml(r.title)}" loading="lazy" onerror="this.parentElement.style.display='none'"></div>`
                : `<div class="pd-related-img pd-related-img--ph"><span>${escHtml(catLabel[0]||'P')}</span></div>`
              }
              <div class="pd-related-body">
                <span class="proj-status ${rs.cls}" style="font-size:10px;">${rs.label}</span>
                <div class="pd-related-name">${escHtml(r.title)}</div>
              </div>
            </a>`;
          }).join('')}
        </div>
      </div>
    </section>` : '';

  el.innerHTML = `

    <!-- ── Hero ── -->
    <section class="pd-hero">
      <div class="pd-hero-inner">

        <!-- Breadcrumb -->
        <nav class="pd-breadcrumb">
          <a href="projects">Projects</a>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
          <span>${escHtml(catLabel)}</span>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
          <span>${escHtml(p.title)}</span>
        </nav>

        <!-- Meta row -->
        <div class="pd-meta-row">
          <span class="cat-badge">${escHtml(catLabel)}</span>
          <span class="proj-status ${status.cls}">${status.label}</span>
          ${p.year ? `<span class="proj-year">${escHtml(String(p.year))}</span>` : ''}
        </div>

        <h1 class="pd-title">${escHtml(p.title)}</h1>
        <p class="pd-lead">${escHtml(plainDesc.slice(0, 180))}${plainDesc.length > 180 ? '…' : ''}</p>
        <!-- Actions -->
        <div class="pd-actions">
          ${p.url ? `
          <a href="${escHtml(p.url)}" target="_blank" rel="noopener noreferrer" class="pd-btn-primary">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
            View Live Project
          </a>` : ''}
          <a href="projects" class="pd-btn-ghost">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
            All Projects
          </a>
          <a href="deploy#leadForm" class="pd-btn-ghost">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            Hire for similar
          </a>
        </div>
      </div>
    </section>

    <!-- ── Cover image ── -->
    ${p.image ? `
    <section class="pd-cover">
      <div class="pd-cover-inner">
        <img src="${escHtml(p.image)}" alt="${escHtml(p.title)}" class="pd-cover-img" onerror="this.parentElement.style.display='none'">
      </div>
    </section>` : ''}

    <!-- ── Main body ── -->
    <section class="pd-body">
      <div class="pd-body-inner">

        <!-- Left: Description -->
        <div class="pd-body-left">
          <div class="pd-section-label">About this project</div>
          <div class="pd-description pd-rich-content">${p.description}</div>
        </div>

        <!-- Right: Sidebar info -->
        <aside class="pd-sidebar">

          ${tags.length ? `
          <div class="pd-info-card">
            <div class="pd-info-card-label">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
              Tech Stack
            </div>
            <div class="pd-tech-tags">
              ${tags.map(t => `<span class="tech-tag">${escHtml(t)}</span>`).join('')}
            </div>
          </div>` : ''}

          <div class="pd-info-card">
            <div class="pd-info-card-label">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
              Project Info
            </div>
            <div class="pd-info-rows">
              <div class="pd-info-row">
                <span>Category</span>
                <span class="cat-badge" style="font-size:11px;">${escHtml(catLabel)}</span>
              </div>
              <div class="pd-info-row">
                <span>Status</span>
                <span class="proj-status ${status.cls}" style="font-size:11px;">${status.label}</span>
              </div>
              ${p.year ? `
              <div class="pd-info-row">
                <span>Year</span>
                <span>${escHtml(String(p.year))}</span>
              </div>` : ''}
            </div>
          </div>

          <div class="pd-info-card pd-cta-card">
            <div class="pd-cta-title">Want something like this?</div>
            <p class="pd-cta-sub">Let's build your next project together.</p>
            <a href="deploy#leadForm" class="pd-btn-primary" style="width:100%;justify-content:center;">
              Start a project →
            </a>
          </div>

        </aside>
      </div>
    </section>

    ${relatedHtml}
  `;
  }

  // Render instantly from the localStorage cache, then refresh in the
  // background (bundle TTL usually makes this a zero-network no-op).
  const _p0 = id ? getProjects().find(pr => pr.id === id) : null;
  if (_p0) return renderDetail(_p0);

  // Cache miss — pull fresh data, then render or show not-found.
  if (window.DBS) await DBS.hydrate(['mgj_projects']);
  const _p = id ? getProjects().find(pr => pr.id === id) : null;
  if (_p) renderDetail(_p);
  else showNotFound();
})();


/* ══════════════════════════════════════════════════════════════
   7. SITE SETTINGS — localStorage store & loader
   Keys: mgj_site, mgj_home, mgj_about, mgj_invoice_cfg, mgj_security
══════════════════════════════════════════════════════════════ */

/* ── Default values ── */
const SITE_DEFAULTS = {
  name:     'Mac GunJon',
  email:    'gunjonarka@gmail.com',
  phone:    '+8801883800356',
  location: 'Rangamati, Bangladesh',
  logoUrl:  'https://i.ibb.co.com/Q3DKpxYh/mac-gunjon-logo-jpg.png',
  tagline:  'Software developer · CS student at BSPI',
  serverUrl: '',
};

const HOME_DEFAULTS = {
  heroTitle:    'Tell us what you need automated.',
  heroSub:      'One form, straight to a real person. No bots reading this – just a plan for how we\'ll help.',
  webhookUrl:   'https://macarlka.app.n8n.cloud/webhook/lead-capture',
  services: [
    'n8n Automation / Workflow',
    'Website Development',
    'Django / Backend Development',
    'Bot Development',
    'Hosting & Deployment',
    'Bug Fixing & Maintenance',
    'AI / Chatbot Integration',
    'Other',
  ],
};

const ABOUT_DEFAULTS = {
  bio: 'A passionate Computer Science student at Bangladesh Sweden Polytechnic Institute with a strong focus on software development, artificial intelligence, automation, and modern web technologies.',
  skills: [
    { name: 'Automation & Workflows', desc: 'n8n, Zapier-style pipelines, API integrations, scheduled tasks and smart triggers.' },
    { name: 'Web Development',        desc: 'React, Next.js, Django, Flask. Clean UI, fast backends, deployed and production-ready.' },
    { name: 'Bot Development',        desc: 'Discord, Telegram and AI-powered bots that handle commands, automate tasks and respond intelligently.' },
    { name: 'AI Integration',         desc: 'LLM-powered chatbots, OpenAI API integrations, RAG pipelines and smart data processing.' },
    { name: 'Backend & Databases',    desc: 'Python, Django REST, Flask APIs, SQL databases, cloud storage and deployment pipelines.' },
    { name: 'Hosting & Deployment',   desc: 'VPS setup, Docker, cloud platforms, CI/CD, domain config and server management.' },
  ],
  processSteps: [
    { num: '01', title: 'You share the brief',     desc: 'Fill in the form or message directly. No lengthy docs needed – a few lines is enough to get started.' },
    { num: '02', title: 'I scope and plan',         desc: 'I review the project, ask the right questions, and come back with a concrete plan and realistic timeline.' },
    { num: '03', title: 'We build together',        desc: 'Fast iteration, clear communication, clean code. You stay updated at every milestone.' },
    { num: '04', title: 'Delivered and supported',  desc: 'Shipped with documentation and post-launch support. You\'re never left in the dark after handoff.' },
  ],
};

const MARKET_CFG_DEFAULTS = {
  orderWebhookUrl: 'https://macarlka.app.n8n.cloud/webhook-test/payment-webhook',
  usdToBdt: 120,
  currencyLabel: 'BDT',
  heroBreadcrumb: 'Digital Products · Automation Templates',
  heroTitle: 'Digital Marketplace',
  heroSub: 'Production-ready n8n workflows, automation templates, bots and web tools — built and maintained by Mac GunJon.',
  categories: [
    { slug: 'n8n',        label: 'n8n Workflows' },
    { slug: 'automation', label: 'Automation' },
    { slug: 'ai',         label: 'AI / LLM' },
    { slug: 'web',        label: 'Web Templates' },
    { slug: 'bot',        label: 'Bot Scripts' },
    { slug: 'bundle',     label: 'Bundles' },
  ],
};

const SEO_DEFAULTS = {
  metaTitle: 'Mac GunJon — Software Developer & Automation Specialist',
  metaDescription: 'Software developer and automation specialist based in Rangamati, Bangladesh. n8n workflows, websites, bots, AI integration, hosting and deployment.',
  ogImage: 'https://i.ibb.co.com/Q3DKpxYh/mac-gunjon-logo-jpg.png',
};

const INVOICE_CFG_DEFAULTS = {
  webhookUrl: 'https://macarlka.app.n8n.cloud/webhook/invoice-payment',
  footerText: 'Thank you for your business!',
  services: [
    'n8n Automation / Workflow',
    'Website Development',
    'Django / Backend',
    'Bot Development',
    'Hosting & Deployment',
    'Bug Fixing & Maintenance',
    'AI / Chatbot Integration',
    'Custom / Other',
  ],
};

/* ── Generic getter/setter ── */
function _getSettings(key, defaults) {
  try {
    const stored = JSON.parse(localStorage.getItem(key));
    return stored ? Object.assign({}, defaults, stored) : { ...defaults };
  } catch { return { ...defaults }; }
}
function _saveSettings(key, data) {
  try { localStorage.setItem(key, JSON.stringify(data)); } catch (e) { console.error(e); }
  if (window.DBS) DBS.put(key, data).then(r => {
    if (!r.ok) {
      console.warn('[Settings] db sync failed:', r.error);
      if (r.error) alert('Could not save: ' + r.error);
    }
  });
}

window.getSiteSettings    = () => _getSettings('mgj_site',        SITE_DEFAULTS);
window.getHomeSettings    = () => _getSettings('mgj_home',        HOME_DEFAULTS);
window.getAboutSettings   = () => _getSettings('mgj_about',       ABOUT_DEFAULTS);
window.getInvoiceCfg      = () => _getSettings('mgj_invoice_cfg', INVOICE_CFG_DEFAULTS);
window.getMarketCfg       = () => _getSettings('mgj_mk_cfg',     MARKET_CFG_DEFAULTS);
window.getSeoSettings     = () => _getSettings('mgj_seo',         SEO_DEFAULTS);

window.saveSiteSettings   = d => _saveSettings('mgj_site',        d);
window.saveHomeSettings   = d => _saveSettings('mgj_home',        d);
window.saveAboutSettings  = d => _saveSettings('mgj_about',       d);
window.saveInvoiceCfg     = d => _saveSettings('mgj_invoice_cfg', d);
window.saveMarketCfg      = d => _saveSettings('mgj_mk_cfg',      d);
window.saveSeoSettings    = d => _saveSettings('mgj_seo',         d);


/* ══════════════════════════════════════════════════════════════
   8. ADMIN — settings sections UI
══════════════════════════════════════════════════════════════ */
(function initAdminSettings() {
  if (!document.getElementById('adminLogin')) return; // only on admin page

  // Local logo upload -> fills ss-logo with a resized dataURL
  if (window.bindImageUpload) bindImageUpload('ssLogoFile', 'ss-logo', 300, 0.85);

  /* ── SITE SETTINGS ── */
  window.loadSiteSettingsForm = function () {
    const s = getSiteSettings();
    _sv('ss-name',        s.name);
    _sv('ss-email',       s.email);
    _sv('ss-phone',       s.phone);
    _sv('ss-location',    s.location);
    _sv('ss-logo',        s.logoUrl);
    _sv('ss-tagline',     s.tagline);
    _sv('ss-server-url',  s.serverUrl);
  };

  window.saveSiteSettingsForm = function () {
    saveSiteSettings({
      name:      _gv('ss-name'),
      email:     _gv('ss-email'),
      phone:     _gv('ss-phone'),
      location:  _gv('ss-location'),
      logoUrl:   _gv('ss-logo'),
      tagline:   _gv('ss-tagline'),
      serverUrl: _gv('ss-server-url'),
    });
    _flashMsg('ss-save-msg');
  };

  /* ── HOME SETTINGS ── */
  window.loadHomeSettingsForm = function () {
    const h = getHomeSettings();
    _sv('hs-title',   h.heroTitle);
    _sv('hs-sub',     h.heroSub);
    _sv('hs-webhook', h.webhookUrl);
    // services
    const el = document.getElementById('hs-services');
    if (el) el.value = (h.services || []).join('\n');
  };

  window.saveHomeSettingsForm = function () {
    const h = getHomeSettings();
    const services = (_gv('hs-services') || '')
      .split('\n').map(s => s.trim()).filter(Boolean);
    saveHomeSettings({
      ...h,
      heroTitle:  _gv('hs-title'),
      heroSub:    _gv('hs-sub'),
      webhookUrl: _gv('hs-webhook'),
      services,
    });
    _flashMsg('hs-save-msg');
  };

  /* ── ABOUT SETTINGS ── */
  window.loadAboutSettingsForm = function () {
    const a = getAboutSettings();
    _sv('as-bio', a.bio);
    // skills as JSON for power-users
    const sk = document.getElementById('as-skills');
    if (sk) sk.value = JSON.stringify(a.skills || [], null, 2);
    const ps = document.getElementById('as-process');
    if (ps) ps.value = JSON.stringify(a.processSteps || [], null, 2);
  };

  window.saveAboutSettingsForm = function () {
    const a = getAboutSettings();
    let skills = a.skills;
    let process = a.processSteps;
    try { skills  = JSON.parse(_gv('as-skills') || '[]'); } catch { alert('Skills JSON is invalid.'); return; }
    try { process = JSON.parse(_gv('as-process') || '[]'); } catch { alert('Process steps JSON is invalid.'); return; }
    saveAboutSettings({ ...a, bio: _gv('as-bio'), skills, processSteps: process });
    _flashMsg('as-save-msg');
  };

  /* ── INVOICE CONFIG ── */
  window.loadInvoiceCfgForm = function () {
    const c = getInvoiceCfg();
    _sv('ic-webhook', c.webhookUrl);
    _sv('ic-footer',  c.footerText);
    const el = document.getElementById('ic-services');
    if (el) el.value = (c.services || []).join('\n');
  };

  window.saveInvoiceCfgForm = function () {
    const c = getInvoiceCfg();
    const services = (_gv('ic-services') || '')
      .split('\n').map(s => s.trim()).filter(Boolean);
    saveInvoiceCfg({ ...c, webhookUrl: _gv('ic-webhook'), footerText: _gv('ic-footer'), services });
    _flashMsg('ic-save-msg');
  };

  /* ── SEO SETTINGS ── */
  if (window.bindImageUpload) bindImageUpload('seoOgFile', 'seo-og', 1200, 0.78);

  window.loadSeoSettingsForm = function () {
    const seo = getSeoSettings();
    _sv('seo-title',       seo.metaTitle);
    _sv('seo-desc',        seo.metaDescription);
    _sv('seo-og',          seo.ogImage);
  };

  window.saveSeoSettingsForm = function () {
    saveSeoSettings({
      metaTitle:       _gv('seo-title'),
      metaDescription: _gv('seo-desc'),
      ogImage:         _gv('seo-og'),
    });
    _flashMsg('seo-save-msg');
  };

  /* ── MARKET CONFIG ── */
  window.loadMarketCfgForm = function () {
    const c = getMarketCfg();
    _sv('mc-order-webhook',    c.orderWebhookUrl);
    _sv('mc-hero-breadcrumb',  c.heroBreadcrumb || '');
    _sv('mc-hero-title',       c.heroTitle || '');
    _sv('mc-hero-sub',         c.heroSub || '');
    _sv('mc-currency-label',   c.currencyLabel || 'BDT');
    _sv('mc-usd-bdt',          c.usdToBdt || '');
    renderMarketCatList();
    if (typeof populateMkCategorySelect === 'function') populateMkCategorySelect();
  };

  window.saveMarketCfgForm = function () {
    const c = getMarketCfg();
    saveMarketCfg({
      ...c,
      orderWebhookUrl: _gv('mc-order-webhook'),
      heroBreadcrumb:  _gv('mc-hero-breadcrumb'),
      heroTitle:       _gv('mc-hero-title'),
      heroSub:         _gv('mc-hero-sub'),
      currencyLabel:   _gv('mc-currency-label') || 'BDT',
      usdToBdt:        parseFloat(_gv('mc-usd-bdt')) || 120,
    });
    _flashMsg('mc-save-msg');
  };

  window.addMarketCat = function () {
    const nameEl = document.getElementById('mc-cat-name');
    const slugEl = document.getElementById('mc-cat-slug');
    const errEl  = document.getElementById('mc-cat-error');
    if (!nameEl) return;
    const name = nameEl.value.trim();
    let slug = slugEl.value.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
    if (!name)  { if (errEl) { errEl.textContent = 'Enter a category name.'; errEl.style.display = 'block'; } return; }
    if (!slug) slug = name.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
    if (!slug) { if (errEl) { errEl.textContent = 'Could not generate slug.'; errEl.style.display = 'block'; } return; }
    const c = getMarketCfg();
    if (c.categories.find(cat => cat.slug === slug)) {
      if (errEl) { errEl.textContent = 'Slug already exists.'; errEl.style.display = 'block'; } return;
    }
    c.categories.push({ slug, label: name });
    saveMarketCfg(c);
    nameEl.value = ''; slugEl.value = '';
    if (errEl) errEl.style.display = 'none';
    renderMarketCatList();
    populateMkCategorySelect();
  };

  window.removeMarketCat = function (slug) {
    const c = getMarketCfg();
    c.categories = c.categories.filter(cat => cat.slug !== slug);
    saveMarketCfg(c);
    renderMarketCatList();
    populateMkCategorySelect();
  };

  function renderMarketCatList() {
    const el = document.getElementById('mc-cat-list');
    if (!el) return;
    const c = getMarketCfg();
    if (!c.categories || !c.categories.length) {
      el.innerHTML = '<div class="admin-empty">No categories yet. Add one above.</div>';
      return;
    }
    el.innerHTML = c.categories.map(cat =>
      `<div class="cat-item">
        <div class="cat-item-info">
          <span class="cat-item-label">${escHtml(cat.label)}</span>
          <span class="cat-item-slug">${escHtml(cat.slug)}</span>
        </div>
        <button class="btn-delete-sm" onclick="removeMarketCat('${escHtml(cat.slug)}')">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
          Remove
        </button>
      </div>`
    ).join('');
  }

  window.populateMkCategorySelect = function () {
    const sel = document.getElementById('mkCategory');
    if (!sel) return;
    const c = getMarketCfg();
    const cats = c.categories || [];
    sel.innerHTML = cats.map(cat => `<option value="${escHtml(cat.slug)}">${escHtml(cat.label)}</option>`).join('');
  };

  /* ── SECURITY ── */
  window.saveNewPassword = function () {
    const cur  = _gv('sec-cur');
    const np   = _gv('sec-new');
    const np2  = _gv('sec-new2');
    const errEl = document.getElementById('sec-error');
    const hide  = () => { if (errEl) errEl.style.display = 'none'; };
    const show  = msg => { if (errEl) { errEl.textContent = msg; errEl.style.display = 'block'; } };

    hide();
    if (!np || np.length < 6) { show('New password must be at least 6 characters.'); return; }
    if (np !== np2) { show('Passwords do not match.'); return; }

    DBS.changePassword(cur, np).then(result => {
      if (!result.ok) {
        show(result.error === 'current password incorrect' ? 'Current password is incorrect.' : (result.error || 'Could not update password.'));
        return;
      }
      _flashMsg('sec-save-msg');
      ['sec-cur','sec-new','sec-new2'].forEach(id => _sv(id, ''));
    });
  };

  /* ── helpers ── */
  function _sv(id, val) { const e = document.getElementById(id); if (e) e.value = val ?? ''; }
  function _gv(id)      { return (document.getElementById(id)?.value || '').trim(); }
  function _flashMsg(id) {
    const m = document.getElementById(id);
    if (!m) return;
    m.classList.add('visible');
    setTimeout(() => m.classList.remove('visible'), 2500);
  }
})();

/* ══════════════════════════════════════════════════════════════
   9. FOOTER — shared dynamic footer (same on every page)
      Rendered from admin site settings (mgj_site). Replaces the
      hardcoded <footer> markup in all HTML files.
══════════════════════════════════════════════════════════════ */
window.renderFooter = function renderFooter() {
  const root = document.getElementById('footer-root');
  if (!root) return;
  const s = getSiteSettings();
  const year = new Date().getFullYear();

  const navLinks = [
    { href: '/',        label: 'Home' },
    { href: 'projects', label: 'Projects' },
    { href: 'market',   label: 'Marketplace' },
    { href: 'deploy',   label: 'Deploy' },
    { href: 'deploy#leadForm', label: 'Contact' },
  ];

  const ICON_MAIL = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>';
  const ICON_PHONE = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 10a19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 3.62 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.91 9.91a16 16 0 0 0 6 6l.91-.91a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 17.17z"/></svg>';
  const ICON_PIN = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>';
  const ICON_CODE = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>';

  root.innerHTML =
    '<div class="footer-top">' +
      '<div class="footer-top-inner">' +
        '<div class="footer-brand-col">' +
          '<a href="/" class="nav-brand footer-brand">' +
            '<img src="' + escHtml(s.logoUrl) + '" alt="' + escHtml(s.name) + ' logo">' +
            '<span class="nav-brand-text">' + escHtml(s.name) + '</span>' +
          '</a>' +
          '<p class="footer-brand-desc">' + escHtml(s.tagline) + '. Building automation tools, bots, and web applications from ' + escHtml(s.location) + '.</p>' +
        '</div>' +
        '<div class="footer-links-col">' +
          '<div class="footer-col-label">Navigation</div>' +
          navLinks.map(l => '<a href="' + escHtml(l.href) + '" class="footer-link">' + escHtml(l.label) + '</a>').join('') +
        '</div>' +
        '<div class="footer-links-col">' +
          '<div class="footer-col-label">Contact</div>' +
          '<a href="mailto:' + escHtml(s.email) + '" class="footer-link footer-link--icon">' + ICON_MAIL + escHtml(s.email) + '</a>' +
          '<a href="tel:' + escHtml(String(s.phone || '').replace(/\s/g, '')) + '" class="footer-link footer-link--icon">' + ICON_PHONE + escHtml(s.phone) + '</a>' +
          '<span class="footer-link footer-link--icon footer-location">' + ICON_PIN + escHtml(s.location) + '</span>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="footer-bottom">' +
      '<div class="footer-bottom-inner">' +
        '<span class="footer-copy">© ' + year + ' ' + escHtml(s.name) + '. All rights reserved.</span>' +
        '<span class="footer-built">' + ICON_CODE + 'Built with clean code</span>' +
      '</div>' +
    '</div>';
};

/* ══════════════════════════════════════════════════════════════
   10. APPLY SITE SETTINGS — run on every page load
       Patches navbar, footer, index hero, about content, invoice
══════════════════════════════════════════════════════════════ */
window.applySiteSettings = async function applySiteSettings() {
  renderFooter();
  if (window.DBS) await DBS.hydrate(['mgj_site', 'mgj_home', 'mgj_about', 'mgj_invoice_cfg', 'mgj_seo']);
  const s = getSiteSettings();
  const h = getHomeSettings();
  const a = getAboutSettings();
  const c = getInvoiceCfg();

  renderFooter();

  /* ── SEO meta ── */
  try {
    const seo = getSeoSettings();
    function _setMeta(attr, name, content) {
      if (!content) return;
      let el = document.querySelector('meta[' + attr + '="' + name + '"]');
      if (!el) { el = document.createElement('meta'); el.setAttribute(attr, name); document.head.appendChild(el); }
      el.setAttribute('content', content);
    }
    if (seo.metaTitle) {
      document.title = seo.metaTitle;
      _setMeta('property', 'og:title', seo.metaTitle);
    }
    if (seo.metaDescription) {
      _setMeta('name', 'description', seo.metaDescription);
      _setMeta('property', 'og:description', seo.metaDescription);
    }
    if (seo.ogImage) {
      _setMeta('property', 'og:image', 'https://macgunjon.vercel.app/api/og-image');
      _setMeta('name', 'twitter:card', 'summary_large_image');
      _setMeta('name', 'twitter:image', 'https://macgunjon.vercel.app/api/og-image');
    }
  } catch (e) {}

  /* ── Navbar brand ── */
  document.querySelectorAll('.nav-brand-text').forEach(el => el.textContent = s.name);
  document.querySelectorAll('.nav-brand img, .adm-sb-logo, .adm-login-logo, .inv-doc-logo').forEach(el => {
    if (s.logoUrl) el.src = s.logoUrl;
  });

  /* ── Navbar "Server" CTA (URL from Settings → Site Identity) ── */
  const serverUrl = (s.serverUrl || '').trim();
  document.querySelectorAll('[data-nav-server]').forEach(el => {
    el.href = serverUrl || '#';
    el.style.display = serverUrl ? '' : 'none';
  });

  /* ── Footer ── */
  document.querySelectorAll('.footer-brand-desc').forEach(el =>
    el.textContent = s.tagline + '. Building automation tools, bots, and web applications from ' + s.location + '.');
  document.querySelectorAll('.footer-copy').forEach(el =>
    el.textContent = '© ' + new Date().getFullYear() + ' ' + s.name + '. All rights reserved.');
  document.querySelectorAll('a[href^="mailto:"]').forEach(el => {
    el.href = 'mailto:' + s.email;
    if (el.classList.contains('footer-link')) el.textContent = s.email;
  });
  document.querySelectorAll('a[href^="tel:"]').forEach(el => {
    el.href = 'tel:' + s.phone.replace(/\s/g, '');
    if (el.classList.contains('footer-link')) el.textContent = s.phone;
  });
  document.querySelectorAll('.footer-location').forEach(el => el.textContent = s.location);

  /* ── Index page ── */
  const idxH1 = document.querySelector('.idx-h1');
  if (idxH1) idxH1.textContent = h.heroTitle;
  const idxSub = document.querySelector('.idx-sub');
  if (idxSub) idxSub.textContent = h.heroSub;
  const contactInfo = document.getElementById('contact-info');
  if (contactInfo)
    contactInfo.innerHTML = 'Prefer to talk directly? <strong>' + escHtml(s.phone) + '</strong><br><strong>' + escHtml(s.email) + '</strong> · ' + escHtml(s.location);

  // Services dropdown on index form
  const svcSel = document.getElementById('service');
  if (svcSel && h.services && h.services.length) {
    svcSel.innerHTML = '<option value="" disabled selected>Select a service</option>' +
      h.services.map(sv => `<option value="${escHtml(sv)}">${escHtml(sv)}</option>`).join('');
  }

  // Patch lead form webhook at runtime (override WEBHOOK_URL)
  if (h.webhookUrl) {
    window._WEBHOOK_OVERRIDE = h.webhookUrl;
    WEBHOOK_URL = h.webhookUrl;
  }

  /* ── About page ── */
  const abBio = document.querySelector('.ab-hero-bio');
  if (abBio) abBio.textContent = a.bio;

  // Skill cards
  const skillCards = document.querySelectorAll('.ab-skill-card');
  if (skillCards.length && a.skills) {
    a.skills.forEach((sk, i) => {
      if (!skillCards[i]) return;
      const nameEl = skillCards[i].querySelector('.ab-skill-name');
      const descEl = skillCards[i].querySelector('.ab-skill-desc');
      if (nameEl) nameEl.textContent = sk.name;
      if (descEl) descEl.textContent = sk.desc;
    });
  }

  // Process steps
  const procCards = document.querySelectorAll('.ab-process-card');
  if (procCards.length && a.processSteps) {
    a.processSteps.forEach((ps, i) => {
      if (!procCards[i]) return;
      const titleEl = procCards[i].querySelector('.ab-process-title');
      const descEl  = procCards[i].querySelector('.ab-process-desc');
      if (titleEl) titleEl.textContent = ps.title;
      if (descEl)  descEl.textContent  = ps.desc;
    });
  }

  // About hero name / phone
  const abName = document.querySelector('.ab-hero-h1');
  if (abName) abName.textContent = 'Hi, I\'m ' + s.name + '.';
  document.querySelectorAll('.ab-meta-item').forEach(el => {
    if (el.querySelector('svg path[d*="22 16.92"]') || el.textContent.includes('+88'))
      el.innerHTML = el.innerHTML.replace(/\+\d[\d\s\-]+/, escHtml(s.phone));
    if (el.querySelector('svg circle[cx="12"][cy="10"]') || el.textContent.includes('Rangamati'))
      el.lastChild.textContent = s.location;
  });

  /* ── Invoice doc branding ── */
  const invBrandName = document.querySelector('.inv-doc-brand-name');
  if (invBrandName) invBrandName.textContent = s.name;
  const invBrandSubs = document.querySelectorAll('.inv-doc-brand-sub');
  if (invBrandSubs[0]) invBrandSubs[0].textContent = s.email + ' · ' + s.phone;
  if (invBrandSubs[1]) invBrandSubs[1].textContent = s.location;
  const invFooter = document.querySelector('.inv-doc-footer');
  if (invFooter) invFooter.textContent = c.footerText;

  /* ── Admin sidebar brand ── */
  const admName = document.querySelector('.adm-sb-name');
  if (admName) admName.textContent = s.name;
  const admLogin = document.querySelector('.adm-login-h1');
  if (admLogin) admLogin.textContent = s.name;
};

/* ── Apply site settings on every page load ── */
window.applySiteSettings();

/* end of script.js */
