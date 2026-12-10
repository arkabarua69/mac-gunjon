/* ═══════════════════════════════════════════════════════════════
   market.js — Mac GunJon Digital Marketplace
   Sections:
   1. Store (localStorage CRUD)
   2. Cart
   3. Marketplace Page
   4. Product Detail Page
   5. Checkout Page
   6. Admin Product Management
═══════════════════════════════════════════════════════════════ */

/* ── Config ── */
const MK_PRODUCTS_KEY  = 'mgj_mk_products';
const MK_CART_KEY      = 'mgj_mk_cart';
const MK_ORDERS_KEY    = 'mgj_mk_orders';
let MK_ORDER_WEBHOOK   = 'https://macarlka.app.n8n.cloud/webhook-test/payment-webhook';
let MK_VERIFY_API      = (location && /^https?:$/.test(location.protocol)) ? location.origin : 'https://macgunjon.vercel.app'; // deployed HTTPS API base URL

/* Effective price (sale if set). Prices may arrive as strings from the DB — always coerce to Number. */
function mkPrice(p) {
  return Number(p.salePrice) > 0 ? Number(p.salePrice) : Number(p.price);
}
function mkHasSale(p) {
  return Number(p.salePrice) > 0 && Number(p.salePrice) < Number(p.price);
}

/* ── Variants ──
   A product can have variants (value + price each). When variants exist,
   the buyer picks one on the product page and that price is used. */
function mkVariants(p) {
  const v = Array.isArray(p && p.variants) ? p.variants : [];
  return v.filter(x => x && String(x.value || '').trim() !== '' && Number(x.price) >= 0);
}
function mkHasVariants(p) { return mkVariants(p).length > 0; }
function mkMinPrice(p) {
  const vs = mkVariants(p);
  if (!vs.length) return mkPrice(p);
  return Math.min.apply(null, vs.map(x => Number(x.price)));
}
function mkVariantPrice(p, value) {
  const v = mkVariants(p).find(x => String(x.value) === String(value));
  return v ? Number(v.price) : mkPrice(p);
}
function _itemPrice(p, variant) {
  return variant ? mkVariantPrice(p, variant) : mkPrice(p);
}

(async function initMkConfig() {
  if (window.DBS) await DBS.hydrate(['mgj_mk_cfg']);
  try {
    const cfg = JSON.parse(localStorage.getItem('mgj_mk_cfg') || '{}');
    if (cfg.orderWebhookUrl) MK_ORDER_WEBHOOK = cfg.orderWebhookUrl;
  } catch (e) {}
})();

/* ── Categories — loaded from market config ── */
function mkGetCats() {
  try { return JSON.parse(localStorage.getItem('mgj_mk_cfg') || '{}').categories || []; }
  catch { return []; }
}

/* ══════════════════════════════════════════════════════════════
    1. PRODUCT STORE
══════════════════════════════════════════════════════════════ */
function mkGetProducts() {
  try { return JSON.parse(localStorage.getItem(MK_PRODUCTS_KEY)) || []; }
  catch { return []; }
}
function mkSaveProducts(list) {
  try { localStorage.setItem(MK_PRODUCTS_KEY, JSON.stringify(list)); }
  catch (e) { console.error('[MK] save failed:', e); }
  if (window.DBS) DBS.put('mgj_mk_products', list).then(r => {
    if (!r.ok) {
      console.warn('[MK] db sync failed:', r.error);
      if (r.error) alert('Product saved locally but not synced to the site: ' + r.error);
    }
  });
}
function mkGetProduct(id) {
  return mkGetProducts().find(p => p.id === id) || null;
}

/* ══════════════════════════════════════════════════════════════
   2. CART
══════════════════════════════════════════════════════════════ */
function cartGet() {
  try { return JSON.parse(localStorage.getItem(MK_CART_KEY)) || []; }
  catch { return []; }
}
function cartSave(items) {
  try { localStorage.setItem(MK_CART_KEY, JSON.stringify(items)); }
  catch (e) { console.error('[Cart] save failed:', e); }
}
function cartAdd(productId, variant) {
  const products = mkGetProducts();
  const p = products.find(i => i.id === productId);
  if (!p) return;
  const v = variant ? String(variant) : '';
  const price = _itemPrice(p, v);
  if (price === 0) return; // free products download directly, cart is for paid only
  const cart = cartGet();
  if (!cart.find(i => i.id === productId && (i.variant || '') === v)) {
    cart.push({ id: productId, variant: v });
    cartSave(cart);
  }
  updateCartBadge();
  _cartFlash();
}
function cartRemove(productId, variant) {
  const v = variant ? String(variant) : '';
  cartSave(cartGet().filter(i => !(i.id === productId && (i.variant || '') === v)));
  updateCartBadge();
}
function cartCount() { return cartGet().length; }
function cartTotal() {
  const products = mkGetProducts();
  return cartGet().reduce((sum, item) => {
    const p = products.find(p => p.id === item.id);
    if (!p) return sum;
    return sum + _itemPrice(p, item.variant);
  }, 0);
}
function cartClear() { cartSave([]); updateCartBadge(); }

function updateCartBadge() {
  const count = cartCount();
  document.querySelectorAll('.mk-cart-badge').forEach(el => {
    el.textContent = count;
    el.classList.toggle('visible', count > 0);
  });
}

function _cartFlash() {
  const icon = document.querySelector('.mk-cart-icon');
  if (!icon) return;
  icon.style.transform = 'scale(1.2)';
  setTimeout(() => { icon.style.transform = ''; }, 250);
}

/* ══════════════════════════════════════════════════════════════
   3. MARKETPLACE PAGE
══════════════════════════════════════════════════════════════ */
(async function initMarketPage() {
  const grid = document.getElementById('mkGrid');
  if (!grid) return;

  let activeCategory = 'all';
  let activePriceFilter = 'all';
  let activeType = 'all'; // all | free | paid
  let activeSort = 'newest';
  let searchQuery = '';
  let isGridView = true;

  const searchInput = document.getElementById('mkSearch');
  const sortSelect  = document.getElementById('mkSort');
  const countLabel  = document.getElementById('mkCount');

  // Render from the cached data first (instant paint), then refresh from DB
  function _applyHeroAndRender() {
    const cfg = (() => { try { return JSON.parse(localStorage.getItem('mgj_mk_cfg') || '{}'); } catch { return {}; } })();
    const e = document.getElementById('mkHeroEyebrow'); if (e && cfg.heroBreadcrumb) e.innerHTML = '<span class="dot"></span> ' + cfg.heroBreadcrumb;
    const t = document.getElementById('mkHeroTitle');   if (t && cfg.heroTitle) t.textContent = cfg.heroTitle;
    const s = document.getElementById('mkHeroSub');     if (s && cfg.heroSub) s.textContent = cfg.heroSub;
    _buildCatSidebar();
    _buildPriceChips();
    _renderGrid();
    updateCartBadge();
  }
  _applyHeroAndRender();

  // Search
  searchInput?.addEventListener('input', function () {
    searchQuery = this.value.trim().toLowerCase();
    _renderGrid();
  });

  // Sort
  sortSelect?.addEventListener('change', function () {
    activeSort = this.value;
    _renderGrid();
  });

  // Type filter (All / Free / Paid)
  document.querySelectorAll('[data-mktype]').forEach(btn => {
    btn.addEventListener('click', function () {
      document.querySelectorAll('[data-mktype]').forEach(b => b.classList.remove('active'));
      this.classList.add('active');
      activeType = this.dataset.mktype;
      _renderGrid();
    });
  });

  // View toggle
  document.querySelectorAll('[data-mkview]').forEach(btn => {
    btn.addEventListener('click', function () {
      document.querySelectorAll('[data-mkview]').forEach(b => b.classList.remove('active'));
      this.classList.add('active');
      isGridView = this.dataset.mkview === 'grid';
      grid.classList.toggle('list-view', !isGridView);
    });
  });

  // Background refresh from DB (single bundle request) — re-render when fresh data arrives
  if (window.DBS) DBS.hydrate(['mgj_mk_products', 'mgj_mk_cfg']).then(_applyHeroAndRender);

  function _buildCatSidebar() {
    const sb = document.getElementById('mkCatList');
    if (!sb) return;
    const products = mkGetProducts();
    const MK_CATS = mkGetCats();
    sb.innerHTML = MK_CATS.map(cat => {
      const count = cat.slug === 'all'
        ? products.length
        : products.filter(p => p.category === cat.slug).length;
      return `<button class="mk-cat-btn${cat.slug === 'all' ? ' active' : ''}"
        data-cat="${cat.slug}" onclick="mkSetCat('${cat.slug}',this)">
        ${cat.label}
        <span class="mk-cat-count">${count}</span>
      </button>`;
    }).join('');
  }

  window.mkSetCat = function (slug, el) {
    activeCategory = slug;
    document.querySelectorAll('.mk-cat-btn').forEach(b => b.classList.remove('active'));
    el.classList.add('active');
    _renderGrid();
    mkCloseSidebar();
  };

  function _buildPriceChips() {
    const wrap = document.getElementById('mkPriceChips');
    if (!wrap) return;
    const chips = [
      { slug: 'all',    label: 'All' },
      { slug: 'free',   label: 'Free' },
      { slug: 'u10',    label: 'Under $10' },
      { slug: '10-50',  label: '$10–$50' },
      { slug: '50-100', label: '$50–$100' },
      { slug: '100+',   label: '$100+' },
    ];
    wrap.innerHTML = chips.map(c =>
      `<button class="mk-price-chip${c.slug === 'all' ? ' active' : ''}"
        onclick="mkSetPrice('${c.slug}',this)">${c.label}</button>`
    ).join('');
  }

  window.mkSetPrice = function (slug, el) {
    activePriceFilter = slug;
    document.querySelectorAll('.mk-price-chip').forEach(b => b.classList.remove('active'));
    el.classList.add('active');
    _renderGrid();
    mkCloseSidebar();
  };

  function _filterProducts() {
    let list = mkGetProducts();

    // Category
    if (activeCategory !== 'all') list = list.filter(p => p.category === activeCategory);

    // Type
    if (activeType === 'free') list = list.filter(p => mkPrice(p) === 0);
    else if (activeType === 'paid') list = list.filter(p => mkPrice(p) > 0);

    // Price
    if (activePriceFilter === 'free')   list = list.filter(p => mkPrice(p) === 0);
    else if (activePriceFilter === 'u10')    list = list.filter(p => _effPrice(p) < 10 && mkPrice(p) > 0);
    else if (activePriceFilter === '10-50')  list = list.filter(p => _effPrice(p) >= 10 && _effPrice(p) < 50);
    else if (activePriceFilter === '50-100') list = list.filter(p => _effPrice(p) >= 50 && _effPrice(p) < 100);
    else if (activePriceFilter === '100+')   list = list.filter(p => _effPrice(p) >= 100);

    // Search
    if (searchQuery) {
      list = list.filter(p =>
        p.title.toLowerCase().includes(searchQuery) ||
        (p.shortDesc || '').toLowerCase().includes(searchQuery)
      );
    }

    // Sort
    if (activeSort === 'newest')    list.sort((a, b) => b.createdAt - a.createdAt);
    else if (activeSort === 'price-asc')  list.sort((a, b) => _effPrice(a) - _effPrice(b));
    else if (activeSort === 'price-desc') list.sort((a, b) => _effPrice(b) - _effPrice(a));

    return list;
  }

  function _effPrice(p) { return mkHasVariants(p) ? mkMinPrice(p) : mkPrice(p); }

  function _renderGrid() {
    const list = _filterProducts();
    if (countLabel) countLabel.textContent = list.length;
    const countBar = document.getElementById('mkCountBar');
    if (countBar) countBar.textContent = list.length;
    if (list.length === 0) {
      grid.innerHTML = `
        <div class="mk-empty" style="grid-column:1/-1">
          <div class="mk-empty-icon">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
          </div>
          <h3>No products found</h3>
          <p>Try a different filter or search term.</p>
        </div>`;
      return;
    }
    grid.innerHTML = list.map(_renderCard).join('');
  }

  function _renderCard(p) {
    const hasVar = mkHasVariants(p);
    const price = mkPrice(p);
    const displayPrice = hasVar ? mkMinPrice(p) : price;
    const isFree = price === 0;
    const hasSale = mkHasSale(p) && !hasVar;
    const cat = mkGetCats().find(c => c.slug === p.category);
    const inCart = cartGet().find(i => i.id === p.id && !i.variant);

    return `
    <div class="mk-card" data-id="${_esc(p.id)}">
      <a href="product?id=${_esc(p.id)}" class="mk-card-img-wrap" style="display:block;text-decoration:none;">
        ${p.image
          ? `<img src="${_esc(p.image)}" alt="${_esc(p.title)}" loading="lazy">`
          : `<div class="mk-card-img-placeholder"><svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg></div>`}
        <span class="mk-card-badge mk-card-badge--cat">${_esc(cat ? cat.label : p.category)}</span>
        ${hasSale ? '<span class="mk-card-badge mk-card-badge--sale" style="left:auto;right:10px;">SALE</span>' : ''}
        ${isFree  ? '<span class="mk-card-badge mk-card-badge--free" style="left:auto;right:10px;">FREE</span>' : ''}
      </a>
      <div class="mk-card-body">
        <div class="mk-card-meta">
          <span class="mk-card-cat">${_esc(cat ? cat.label : p.category)}</span>
          <span class="mk-card-stars">★★★★★<span>(0)</span></span>
        </div>
        <h3 class="mk-card-title"><a href="product?id=${_esc(p.id)}">${_esc(p.title)}</a></h3>
        <p class="mk-card-desc">${_esc(p.shortDesc || '')}</p>
        <div class="mk-card-foot">
          <div class="mk-card-price">
            <span class="mk-price-main${isFree ? ' free' : ''}">${isFree ? 'Free' : (hasVar ? 'From $' + displayPrice.toFixed(2) + '  ·  ' + _localPrice(displayPrice) : '$' + price.toFixed(2) + '  ·  ' + _localPrice(price))}</span>
            ${hasSale ? `<span class="mk-price-orig">$${Number(p.price).toFixed(2)}</span>` : ''}
          </div>
          <div class="mk-card-actions">
            ${isFree
              ? `<a href="product?id=${_esc(p.id)}" class="mk-btn-add">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                  Free
                </a>`
              : hasVar
                ? `<a href="product?id=${_esc(p.id)}" class="mk-btn-add">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
                    Choose
                  </a>`
                : `<button class="mk-btn-add" onclick="mkQuickAdd('${_esc(p.id)}',this)">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
                    ${inCart ? 'Added' : 'Add'}
                  </button>`}
            <a href="product?id=${_esc(p.id)}" class="mk-btn-details">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
              Details
            </a>
          </div>
        </div>
      </div>
    </div>`;
  }

  window.mkQuickAdd = function (id, btn) {
    cartAdd(id);
    btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> Added`;
    btn.style.background = 'var(--mk-free)';
    setTimeout(() => {
      btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg> Added`;
      btn.style.background = '';
    }, 2000);
  };

  // Sidebar type buttons call this
  window.mkSetTypeSb = function (type, el) {
    activeType = type;
    // sync sidebar buttons
    document.querySelectorAll('.mk-sidebar .mk-cat-btn[onclick*="mkSetTypeSb"]')
      .forEach(b => b.classList.remove('active'));
    el.classList.add('active');
    // sync bar chips
    document.querySelectorAll('[data-mktype]').forEach(b => {
      b.classList.toggle('active', b.dataset.mktype === type);
    });
    _renderGrid();
    mkCloseSidebar();
  };

  window.mkCloseSidebar = function () {
    const sidebar = document.querySelector('.mk-sidebar');
    const toggle = document.getElementById('mkFilterToggle');
    const backdrop = document.getElementById('mkSidebarBackdrop');
    if (!sidebar) return;
    sidebar.classList.remove('open');
    if (toggle) toggle.classList.remove('open');
    if (backdrop) backdrop.classList.remove('show');
  };
})();

/* ══════════════════════════════════════════════════════════════
   4. PRODUCT DETAIL PAGE
══════════════════════════════════════════════════════════════ */
(async function initProductDetail() {
  const wrap = document.getElementById('pdWrap');
  if (!wrap) return;

  let _pdVariant = ''; // selected variant value on the product page

  function _showNotFound() {
    wrap.innerHTML = `<div style="text-align:center;padding:80px 20px;">
      <h2 style="font-family:var(--display);color:var(--ink);">Product not found</h2>
      <a href="market" style="color:var(--mk-accent);font-weight:600;">← Back to Marketplace</a>
    </div>`;
  }

  function _render() {
    const params = new URLSearchParams(location.search);
    const id = params.get('id');
    const p = id ? mkGetProduct(id) : null;
    if (!p) return false;

    document.title = p.title + ' — Mac GunJon Market';

  const price = mkPrice(p);
  const hasVar = mkHasVariants(p);
  const variants = mkVariants(p);
  const isFree = hasVar ? !variants.some(v => Number(v.price) > 0) : price === 0;
  const hasSale = mkHasSale(p) && !hasVar;
  const cat = mkGetCats().find(c => c.slug === p.category);
  const discount = hasSale ? Math.round((1 - p.salePrice / p.price) * 100) : 0;
  let effPrice = hasVar && variants.length ? Number(variants[0].price) : price;
  _pdVariant = hasVar && variants.length ? String(variants[0].value) : '';

  wrap.innerHTML = `
  <div class="pd-wrap">
    <div class="pd-inner">
      <!-- Left -->
      <div>
        <div class="pd-breadcrumb">
          <a href="market">Market</a>
          <span>›</span>
          <a href="market?cat=${_esc(p.category)}">${_esc(cat ? cat.label : p.category)}</a>
          <span>›</span>
          <span style="color:var(--ink)">${_esc(p.title)}</span>
        </div>

        <div class="pd-img-wrap">
          ${p.image
            ? `<img src="${_esc(p.image)}" alt="${_esc(p.title)}">`
            : `<div class="pd-img-placeholder" style="height:300px;display:flex;align-items:center;justify-content:center;color:var(--mk-accent);">
                <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
              </div>`}
        </div>

        <span class="pd-cat" style="margin-top:16px;display:inline-block;">${_esc(cat ? cat.label : p.category)}</span>
        <h1 class="pd-title">${_esc(p.title)}</h1>
        <div class="pd-meta">
          <div class="pd-stars">★★★★★</div>
          <span class="pd-purchases" style="font-size:12px;color:var(--muted);">0 purchases</span>
        </div>

        <!-- Tabs -->
        <div class="pd-tabs">
          <button class="pd-tab active" onclick="pdTab('desc',this)">Description</button>
          <button class="pd-tab" onclick="pdTab('features',this)">What's Included</button>
          ${p.installGuide ? '<button class="pd-tab" onclick="pdTab(\'install\',this)">Installation</button>' : ''}
        </div>

        <div class="pd-tab-panel active" id="tab-desc">
          <div class="pd-desc">${p.longDesc || p.shortDesc || 'No description provided.'}</div>
        </div>
        <div class="pd-tab-panel" id="tab-features">
          <ul class="pd-features">
            ${(p.features || 'Instant download after purchase\nFull source files included\nSetup instructions included\nFree updates')
              .split('\n').filter(Boolean).map(f =>
                `<li>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#047857" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><polyline points="20 6 9 17 4 12"/></svg>
                  ${_esc(f.trim())}
                </li>`
              ).join('')}
          </ul>
        </div>
        ${p.installGuide ? `
        <div class="pd-tab-panel" id="tab-install">
          <div class="pd-install">${_esc(p.installGuide)}</div>
        </div>` : ''}
      </div>

      <!-- Right aside -->
      <div class="pd-aside">
        <div class="pd-price-card">
          ${hasVar ? `
          <div class="pd-variants">
            <div class="pd-variant-label">Choose variant</div>
            ${variants.map((v, i) => `
              <label class="pd-variant-opt${i === 0 ? ' selected' : ''}">
                <input type="radio" name="pd-variant" value="${_esc(v.value)}"${i === 0 ? ' checked' : ''} onchange="pdVariant(this)">
                <span class="pd-variant-name">${_esc(v.value)}</span>
                <span class="pd-variant-price">$${Number(v.price).toFixed(2)}</span>
              </label>`).join('')}
          </div>` : ''}
          <div class="pd-price-row">
            <span class="pd-price-main${isFree ? ' free' : ''}" id="pdPriceMain">${isFree ? 'Free' : '$' + effPrice.toFixed(2)}</span>
            ${hasSale ? `<span class="pd-price-orig">$${Number(p.price).toFixed(2)}</span>` : ''}
            ${hasSale ? `<span class="pd-price-badge">-${discount}%</span>` : ''}
          </div>
          ${isFree ? '' : `<div class="pd-price-bdt" id="pdPriceBdt">${_localPrice(effPrice)}</div>`}

          ${isFree
            ? `<a class="pd-buy-btn" href="${_esc(p.downloadUrl || 'about:blank')}" target="_blank" rel="noopener">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                Free Download
              </a>`
            : `<button class="pd-buy-btn" onclick="pdBuyNow('${_esc(p.id)}')">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
                Buy Now
              </button>
              <button class="pd-cart-btn" onclick="pdAddCart('${_esc(p.id)}',this)">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
                Add to Cart
              </button>`}

          <ul class="pd-includes">
            <li><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> Instant delivery after purchase</li>
            <li><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> Compatible with n8n v1.0+</li>
            <li><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> Detailed documentation</li>
            <li><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> Updates included</li>
          </ul>
        </div>

        <div class="pd-trust">
          <strong>🔒 Secure Checkout</strong>
          bKash · Nagad · Rocket<br>
          Money-back guarantee within 7 days
        </div>
      </div>
    </div>
  </div>`;

  updateCartBadge();
    return true;
  }

  // instant render from cache; refresh from DB if the product is not cached yet
  if (!_render() && window.DBS) {
    DBS.hydrate(['mgj_mk_products', 'mgj_mk_cfg']).then(() => { if (!_render()) _showNotFound(); });
  } else if (!_render()) {
    _showNotFound();
  }

  window.pdTab = function (name, el) {
    document.querySelectorAll('.pd-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.pd-tab-panel').forEach(t => t.classList.remove('active'));
    el.classList.add('active');
    document.getElementById('tab-' + name)?.classList.add('active');
  };

  window.pdAddCart = function (id, btn) {
    cartAdd(id, _pdVariant);
    btn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> Added to Cart`;
    btn.style.background = 'var(--mk-accent-soft2)';
  };

  window.pdBuyNow = function (id) {
    cartAdd(id, _pdVariant);
    location.href = 'checkout';
  };

  /* Variant selection — updates the shown price and marks the chosen option */
  window.pdVariant = function (radio) {
    _pdVariant = radio ? String(radio.value || '') : '';
    document.querySelectorAll('.pd-variant-opt').forEach(opt => {
      opt.classList.toggle('selected', opt.querySelector('input') === radio);
    });
    const p = mkGetProduct(new URLSearchParams(location.search).get('id'));
    if (!p) return;
    const price = _itemPrice(p, _pdVariant);
    const main = document.getElementById('pdPriceMain');
    const bdt  = document.getElementById('pdPriceBdt');
    if (main) main.textContent = price === 0 ? 'Free' : '$' + price.toFixed(2);
    if (bdt)  bdt.textContent  = _localPrice(price);
  };


})();

/* ══════════════════════════════════════════════════════════════
   5. CART PAGE
══════════════════════════════════════════════════════════════ */
(async function initCartPage() {
  const wrap = document.getElementById('cartWrap');
  if (!wrap) return;

  if (window.DBS) await DBS.hydrate(['mgj_mk_products']);

  renderCart();
  updateCartBadge();

  function renderCart() {
    const items = cartGet();
    const products = mkGetProducts();
    const cartProducts = items.map(i => products.find(p => p.id === i.id))
      .filter(p => p && ((mkPrice(p)) > 0));
    if (cartProducts.length !== items.length) {
      cartSave(items.filter(i => cartProducts.some(p => p.id === i.id)));
      updateCartBadge();
    }

    const listEl    = document.getElementById('cartList');
    const summaryEl = document.getElementById('cartSummary');
    const totalEl   = document.getElementById('cartTotal');
    const countEl   = document.getElementById('cartItemCount');

    if (countEl) countEl.textContent = cartProducts.length;

    if (cartProducts.length === 0) {
      listEl.innerHTML = `
        <div class="cart-empty">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
          <h3>Your cart is empty</h3>
          <p>Browse the marketplace and add products to your cart.</p>
          <a href="market" style="display:inline-flex;align-items:center;gap:6px;margin-top:16px;padding:10px 22px;background:var(--mk-accent);color:#fff;border-radius:10px;text-decoration:none;font-weight:700;font-size:14px;">Browse Products</a>
        </div>`;
      if (summaryEl) summaryEl.style.display = 'none';
      return;
    }

    if (summaryEl) summaryEl.style.display = '';

    listEl.innerHTML = cartProducts.map(p => {
      const item = items.find(i => i.id === p.id);
      const price = _itemPrice(p, item && item.variant);
      const vLabel = item && item.variant ? _esc(item.variant) : '';
      return `
      <div class="cart-item">
        <div class="cart-item-img">
          ${p.image
            ? `<img src="${_esc(p.image)}" alt="${_esc(p.title)}">`
            : `<div class="cart-item-img-ph"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg></div>`}
        </div>
        <div class="cart-item-info">
          <div class="cart-item-title">${_esc(p.title)}</div>
          ${vLabel ? `<div class="cart-item-variant">${vLabel}</div>` : ''}
          <div class="cart-item-cat">${_esc(mkGetCats().find(c => c.slug === p.category)?.label || p.category)}</div>
        </div>
        <div class="cart-item-price-wrap">
          <span class="cart-item-price">${price === 0 ? 'Free' : '$' + price.toFixed(2)}</span>
          ${price === 0 ? '' : `<div class="cart-item-price-bdt">${_localPrice(price)}</div>`}
        </div>
        <button class="cart-item-del" onclick="cartRemoveItem('${_esc(p.id)}', '${String(item ? item.variant : '').replace(/'/g, "\\'")}')" title="Remove">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>`;
    }).join('');

    const total = cartTotal();
    if (totalEl) totalEl.textContent = total === 0 ? 'Free' : '$' + total.toFixed(2) + '  ·  ' + _localPrice(total);
    const subtotalEl = document.getElementById('cartSubtotal');
    if (subtotalEl) subtotalEl.textContent = total === 0 ? 'Free' : '$' + total.toFixed(2) + '  ·  ' + _localPrice(total);
  }

  window.cartRemoveItem = function (id, variant) {
    cartRemove(id, variant);
    renderCart();
  };
})();

/* ══════════════════════════════════════════════════════════════
   6. CHECKOUT PAGE
══════════════════════════════════════════════════════════════ */
(async function initCheckout() {
  const wrap = document.getElementById('coWrap');
  if (!wrap) return;

  if (window.DBS) await DBS.hydrate(['mgj_mk_products', 'mgj_mk_cfg', 'mgj_payment_methods']);

  const products = mkGetProducts();
  const cartRaw = cartGet();
  const cartItems = cartRaw.map(i => {
    const p = products.find(pr => pr.id === i.id);
    return p ? { product: p, variant: (i.variant || ''), price: _itemPrice(p, i.variant) } : null;
  }).filter(Boolean);
  let _purchasedItems = cartItems.map(x => ({ title: x.product.title, downloadUrl: x.product.downloadUrl })); // for success screen

  const emptyHtml = `<div style="text-align:center;padding:80px 20px;">
    <h2 style="font-family:var(--display);color:var(--ink);">Your cart is empty</h2>
    <a href="market" style="color:var(--mk-accent);font-weight:600;text-decoration:none;">← Browse Products</a>
  </div>`;

  // If the page was reloaded after placing an order, resume that order
  if (cartItems.length === 0) {
    let recent = null;
    try { recent = JSON.parse(localStorage.getItem(MK_ORDERS_KEY) || '[]')[0]; } catch (e) {}
    if (recent && recent.order_id) {
      const names = String(recent.product_names || '').split(',').map(s => s.trim()).filter(Boolean);
      const urls  = String(recent.download_urls || '').split(',').map(s => s.trim()).filter(Boolean);
      _purchasedItems = names.map((t, i) => ({ title: t, downloadUrl: urls[i] || '' }));
      _coShowSuccess(recent.order_id, recent.buyer_email || '');
      _coPollStatus(recent.order_id);
      return;
    }
    wrap.innerHTML = emptyHtml;
    return;
  }

  const total = cartTotal();

  // Render order summary
  const summaryItems = document.getElementById('coOrderItems');
  const summaryTotal = document.getElementById('coOrderTotal');
  const summarySubtotal = document.getElementById('coOrderSubtotal');

  if (summaryItems) {
    summaryItems.innerHTML = cartItems.map(x => {
      const p = x.product;
      return `
      <div class="co-order-item">
        <div class="co-order-item-img">
          ${p.image ? `<img src="${_esc(p.image)}" alt="">` : ''}
        </div>
        <span class="co-order-item-name">${_esc(p.title)}${x.variant ? ' <small>(' + _esc(x.variant) + ')</small>' : ''}</span>
          <span class="co-order-item-price">${x.price === 0 ? 'Free' : '$' + x.price.toFixed(2) + '  ·  ' + _localPrice(x.price)}</span>
      </div>`;
    }).join('');
  }
  if (summarySubtotal) summarySubtotal.textContent = total === 0 ? 'Free' : '$' + total.toFixed(2) + '  ·  ' + _localPrice(total);
  if (summaryTotal)    summaryTotal.textContent    = total === 0 ? 'Free' : '$' + total.toFixed(2) + '  ·  ' + _localPrice(total);

  // Load payment numbers from admin settings
  _loadPaymentNumbers();

  // Fill payment amount in instructions
  const amtStr = total === 0 ? 'Free' : '$' + total.toFixed(2) + '  ·  ' + _localPrice(total);
  document.querySelectorAll('.co-pay-amount').forEach(el => el.textContent = amtStr);

  // Payment method selection
  document.querySelectorAll('.co-pay-tab').forEach(tab => {
    tab.querySelector('input')?.addEventListener('change', function () {
      const method = this.value;
      document.querySelectorAll('.co-pay-instruction').forEach(el => el.classList.remove('visible'));
      document.getElementById('co-instr-' + method)?.classList.add('visible');
    });
  });

  function _loadPaymentNumbers() {
    try {
      const methods = JSON.parse(localStorage.getItem('mgj_payment_methods')) || [];
      ['bKash', 'Nagad', 'Rocket'].forEach(type => {
        const m = methods.find(pm => pm.type === type);
        const el = document.getElementById('co-num-' + type.toLowerCase());
        if (el && m) el.textContent = m.number + (m.label ? ' (' + m.label + ')' : '');
      });
    } catch (e) {}
  }

  // Submit
  document.getElementById('coSubmitBtn')?.addEventListener('click', async function () {
    const btn = this;
    const name     = document.getElementById('coBuyerName')?.value.trim();
    const email    = document.getElementById('coBuyerEmail')?.value.trim();
    const method   = document.querySelector('.co-pay-tab input:checked')?.value;
    const account  = document.getElementById('coPayerAccount')?.value.trim();
    const trxId    = document.getElementById('coTrxId')?.value.trim();

    if (!name)    return _coError('Please enter your name.');
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return _coError('Enter a valid email.');
    if (!method)  return _coError('Select a payment method.');
    if (!account) return _coError('Enter your account number.');
    if (!trxId || !/^(?=.*[A-Z])[A-Za-z0-9]{10}$/.test(trxId)) return _coError('Enter a valid transaction ID (10 alphanumeric characters, at least one capital letter).');

    btn.disabled = true;
    btn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" style="animation:spin .8s linear infinite"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg> Processing…`;

    const orderId = 'ORD-' + Date.now().toString().slice(-6);
    const bdtTotal = total * _localRate();
    const payload = {
      order_id:       orderId,
      buyer_name:     name,
      buyer_email:    email,
      payment_method: method,
      payer_account:  account,
      transaction_id: trxId,
      total:          Math.round(bdtTotal),
      product_names:  cartItems.map(x => x.product.title + (x.variant ? ' (' + x.variant + ')' : '')).join(', '),
      download_urls:  cartItems.map(x => x.product.downloadUrl || '').filter(Boolean).join(', '),
      ordered_at: new Date().toLocaleString('en-GB', {
        day:'2-digit', month:'short', year:'numeric',
        hour:'2-digit', minute:'2-digit', hour12: true,
      }),
    };

    // Save order locally + persist to database
    try {
      const orders = JSON.parse(localStorage.getItem(MK_ORDERS_KEY) || '[]');
      orders.unshift({ ...payload, status: 'pending' });
      localStorage.setItem(MK_ORDERS_KEY, JSON.stringify(orders));
    } catch (e) {}
    fetch(MK_VERIFY_API + '/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(e => console.warn('[Order] db persist failed:', e));

    // Fire webhook to n8n (background — n8n verifies & calls verify API)
    fetch(MK_ORDER_WEBHOOK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(e => console.warn('[Order] webhook failed:', e));

    cartClear();
    _coShowSuccess(orderId, email);
    _coPollStatus(orderId);
  });

  // Poll verify API until n8n marks order verified
  function _coPollStatus(orderId) {
    const dlWrap = document.getElementById('coDownloadWrap');
    let attempts = 0;
    const timer = setInterval(async () => {
      attempts++;
      if (attempts > 120) { clearInterval(timer); return; } // stop after ~3 min
      try {
        const res = await fetch(MK_VERIFY_API + '/api/status?order_id=' + encodeURIComponent(orderId) + '&_=' + Date.now());
        const data = await res.json();
        if (data.status === 'verified') {
          clearInterval(timer);
          _coShowDownload(orderId);
        }
      } catch (e) { /* keep polling */ }
    }, 1500);
  }

  // Render download buttons (only called after verification)
  function _coShowDownload(orderId) {
    const dlWrap = document.getElementById('coDownloadWrap');
    if (!dlWrap || !_purchasedItems.length) return;
    dlWrap.innerHTML = _purchasedItems.map(p => {
      const url = p.downloadUrl;
      return `
      <a href="${_esc(url || '#')}" target="_blank" class="co-dl-btn"${!url ? ' style="opacity:.5;pointer-events:none;"' : ''}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        Download ${_esc(p.title)}
      </a>`;
    }).join('');
    const s = document.getElementById('coSuccess');
    const p = s?.querySelector('p');
    if (p) p.textContent = 'Payment verified. Your downloads are ready.';
  }

  function _coError(msg) {
    const el = document.getElementById('coError');
    if (!el) return;
    el.textContent = msg;
    el.style.display = 'block';
    setTimeout(() => { el.style.display = 'none'; }, 5000);
  }

  function _coShowSuccess(orderId, email) {
    document.getElementById('coFormWrap')?.style.setProperty('display', 'none');
    const s = document.getElementById('coSuccess');
    if (!s) return;
    s.classList.add('visible');
    const refEl = s.querySelector('.order-ref');
    if (refEl) refEl.textContent = orderId;
    const emailEl = s.querySelector('.order-email');
    if (emailEl) emailEl.textContent = email;
    const dlWrap = document.getElementById('coDownloadWrap');
    if (dlWrap && _purchasedItems.length) {
      dlWrap.innerHTML = `<p style="font-size:13px;color:var(--muted);margin:8px 0;">⏳ Waiting for payment confirmation... Download will appear once verified.</p>`;
    }
    updateCartBadge();
  }

  updateCartBadge();
})();

/* ── Shared helper ── */
function _esc(str) {
  return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

/* ── Local currency helper ── */
function _localCfg() {
  try { return JSON.parse(localStorage.getItem('mgj_mk_cfg') || '{}'); } catch { return {}; }
}
function _localRate() {
  return parseFloat(_localCfg().usdToBdt) || 120;
}
function _localPrice(usd) {
  return _localCfg().currencyLabel + ' ' + (usd * _localRate()).toLocaleString('en-BD', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

/* ══════════════════════════════════════════════════════════════
   7. ADMIN — Marketplace Product Management
══════════════════════════════════════════════════════════════ */
(async function initMkAdmin() {
  if (!document.getElementById('mkProductList')) return;

  if (window.DBS) await DBS.hydrate(['mgj_mk_products', 'mgj_mk_cfg']);

  // Local image upload -> fills mkImage with a resized dataURL
  if (window.bindImageUpload) bindImageUpload('mkImageFile', 'mkImage', 1200, 0.78);

  let mkEditingId = null;

  /* ── Variants editor ── */
  function _mkVariantRows() {
    const wrap = document.getElementById('mkVariantsList');
    if (!wrap) return [];
    return Array.from(wrap.querySelectorAll('.mk-variant-row')).map(row => {
      const value = (row.querySelector('.mk-variant-value')?.value || '').trim();
      const price = parseFloat(row.querySelector('.mk-variant-price')?.value) || 0;
      return (value !== '' && price >= 0) ? { value, price } : null;
    }).filter(Boolean);
  }
  window.mkAddVariantRow = function (value, price) {
    const wrap = document.getElementById('mkVariantsList');
    if (!wrap) return;
    const row = document.createElement('div');
    row.className = 'mk-variant-row';
    row.innerHTML = `
      <input type="text" class="mk-variant-value" placeholder="Variant (e.g. Single License)" value="${_esc(value || '')}">
      <input type="number" class="mk-variant-price" placeholder="0.00" min="0" step="0.01" value="${price != null ? price : ''}">
      <button type="button" class="btn-delete-sm" onclick="this.parentElement.remove()" title="Remove variant">✕</button>`;
    wrap.appendChild(row);
  };

  /* ── Save / Update ── */
  window.mkSaveProduct = function () {
    const title     = (document.getElementById('mkTitle')?.value || '').trim();
    const shortDesc = (document.getElementById('mkShortDesc')?.value || '').trim();
    const price     = parseFloat(document.getElementById('mkPrice')?.value) || 0;

    if (!title)     { alert('Product title is required.'); return; }
    if (!shortDesc) { alert('Short description is required.'); return; }

    const product = {
      id:          mkEditingId || 'mk-' + Date.now(),
      title,
      shortDesc,
      longDesc:    document.getElementById('mkLongDesc')?.value.trim() || '',
      features:    document.getElementById('mkFeatures')?.value.trim() || '',
      installGuide: document.getElementById('mkInstallGuide')?.value.trim() || '',
      category:    document.getElementById('mkCategory')?.value || 'n8n',
      price,
      salePrice:   parseFloat(document.getElementById('mkSalePrice')?.value) || 0,
      variants:    _mkVariantRows(),
      image:       (document.getElementById('mkImage')?.value || '').trim(),
      downloadUrl: (document.getElementById('mkDownloadUrl')?.value || '').trim(),
      status:      'published',
      createdAt:   mkEditingId ? undefined : Date.now(),
    };

    const list = mkGetProducts();
    if (mkEditingId) {
      const idx = list.findIndex(p => p.id === mkEditingId);
      if (idx !== -1) {
        product.createdAt = list[idx].createdAt;
        list[idx] = product;
      }
    } else {
      list.unshift(product);
    }
    mkSaveProducts(list);

    // Flash save msg
    const msg = document.getElementById('mkSaveMsg');
    if (msg) { msg.classList.add('visible'); setTimeout(() => msg.classList.remove('visible'), 2500); }

    mkCancelEdit();
    mkRenderAdminList();

    // Update sidebar badge
    const sbMk = document.getElementById('sbMkCount');
    if (sbMk) sbMk.textContent = mkGetProducts().length;
    const heroC = document.getElementById('mkHeroCount');
    if (heroC) heroC.textContent = mkGetProducts().length;
  };

  /* ── Edit ── */
  window.mkEditProduct = function (id) {
    const p = mkGetProduct(id);
    if (!p) return;
    mkEditingId = id;
    _mkSet('mkTitle',       p.title);
    _mkSet('mkShortDesc',   p.shortDesc || '');
    _mkSet('mkLongDesc',    p.longDesc  || '');
    _mkSet('mkFeatures',    p.features  || '');
    _mkSet('mkInstallGuide', p.installGuide || '');
    _mkSet('mkCategory',    p.category);
    _mkSet('mkPrice',       p.price);
    _mkSet('mkSalePrice',   p.salePrice || '');
    _mkSet('mkImage',       p.image     || '');
    _mkSet('mkDownloadUrl', p.downloadUrl || '');
    // Variants
    const vWrap = document.getElementById('mkVariantsList');
    if (vWrap) {
      vWrap.innerHTML = '';
      (p.variants || []).forEach(v => mkAddVariantRow(v.value, v.price));
    }
    const ft = document.getElementById('mkFormTitle');
    if (ft) ft.textContent = 'Edit Product';
    const sb = document.getElementById('mkSaveBtn');
    if (sb) sb.textContent = ' Update Product';
    const cb = document.getElementById('mkCancelBtn');
    if (cb) cb.style.display = 'inline-flex';
    document.querySelector('.admin-form-section')?.scrollIntoView({ behavior: 'smooth' });
  };

  /* ── Delete ── */
  window.mkDeleteProduct = function (id) {
    if (!confirm('Delete this product? This cannot be undone.')) return;
    mkSaveProducts(mkGetProducts().filter(p => p.id !== id));
    mkRenderAdminList();
  };

  /* ── Cancel edit ── */
  window.mkCancelEdit = function () {
    mkEditingId = null;
    ['mkTitle','mkShortDesc','mkLongDesc','mkFeatures','mkInstallGuide','mkImage','mkDownloadUrl']
      .forEach(id => _mkSet(id, ''));
    _mkSet('mkPrice', '');
    _mkSet('mkSalePrice', '');
    _mkSet('mkCategory', 'n8n');
    const vWrap = document.getElementById('mkVariantsList');
    if (vWrap) vWrap.innerHTML = '';
    const ft = document.getElementById('mkFormTitle');
    if (ft) ft.textContent = 'Add New Product';
    const sb = document.getElementById('mkSaveBtn');
    if (sb) sb.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg> Save Product`;
    const cb = document.getElementById('mkCancelBtn');
    if (cb) cb.style.display = 'none';
  };

  /* ── Clear all ── */
  window.mkClearAll = function () {
    if (!confirm('Delete ALL marketplace products?')) return;
    mkSaveProducts([]);
    mkRenderAdminList();
  };

  /* ── Toggle draft ── */
  window.mkToggleDraft = function (id) {
    const list = mkGetProducts();
    const p = list.find(x => x.id === id);
    if (!p) return;
    p.status = p.status === 'draft' ? 'published' : 'draft';
    mkSaveProducts(list);
    mkRenderAdminList();
  };

  function _mkSet(id, val) {
    const el = document.getElementById(id);
    if (el) el.value = val;
  }
})();

/* ── Render admin product list (global so switchSection can call it) ── */
window.mkRenderAdminList = function () {
  const el       = document.getElementById('mkProductList');
  const countEl  = document.getElementById('mkProdCount');
  const heroEl   = document.getElementById('mkHeroCount');
  const clearBtn = document.getElementById('mkClearBtn');
  if (!el) return;

  const list = mkGetProducts();
  if (countEl) countEl.textContent = list.length;
  if (heroEl)  heroEl.textContent  = list.length;
  if (clearBtn) clearBtn.style.display = list.length > 0 ? 'inline-flex' : 'none';

  if (list.length === 0) {
    el.innerHTML = '<div class="admin-empty">No products yet. Add one above.</div>';
    return;
  }

  el.innerHTML = list.map(p => {
    const price = mkPrice(p);
    const catLabel = mkGetCats().find(c => c.slug === p.category)?.label || p.category;
    return `
    <div class="admin-proj-item">
      ${p.image
        ? `<img src="${_esc(p.image)}" alt="" class="admin-proj-thumb" onerror="this.style.display='none'">`
        : `<div class="admin-proj-thumb admin-proj-thumb--ph" style="background:var(--mk-accent-soft,#f0ecff);color:#6c47ff;">${_esc((p.title[0]||'P').toUpperCase())}</div>`}
      <div class="admin-proj-info">
        <div class="admin-proj-title">${_esc(p.title)}</div>
        <div class="admin-proj-sub">
          <span class="cat-badge">${_esc(catLabel)}</span>
          <span class="proj-year">${mkHasVariants(p) ? 'From $' + mkMinPrice(p).toFixed(2) : (price === 0 ? 'Free' : '$'+price.toFixed(2))}</span>
          ${mkHasVariants(p) ? `<span class="proj-year" style="color:#6c47ff;">${mkVariants(p).length} variants</span>` : ''}
          <span class="proj-year" style="color:${p.status==='published'?'var(--mk-free)':'var(--muted)'}">${p.status}</span>
        </div>
      </div>
      <div class="admin-proj-actions">
        <button class="btn-edit-sm" onclick="mkEditProduct('${_esc(p.id)}')">Edit</button>
        <button class="btn-draft-sm" onclick="mkToggleDraft('${_esc(p.id)}')" style="${p.status==='draft'?'background:#047857;color:#fff;':'background:#fef08a;color:#854d0e;'}">${p.status==='draft'?'Published':'Draft'}</button>
        <button class="btn-delete-sm" onclick="mkDeleteProduct('${_esc(p.id)}')">Delete</button>
      </div>
    </div>`;
  }).join('');
};

/* ── Render orders ── */
function mkAdminAuthHeaders() {
  const h = { 'Content-Type': 'application/json' };
  const tok = window.DBS ? DBS.token() : '';
  const pw = window.DBS ? DBS.pw() : '';
  if (tok) h['X-Admin-Token'] = tok;
  else if (pw) h['X-Admin-Pw'] = pw;
  return h;
}

window.mkVerifyOrder = async function (orderId) {
  try {
    const res = await fetch(MK_VERIFY_API + '/api/verify', {
      method: 'POST',
      headers: mkAdminAuthHeaders(),
      body: JSON.stringify({ order_id: orderId }),
    });
    const data = await res.json();
    if (data.ok && data.status === 'verified') {
      try {
        const orders = JSON.parse(localStorage.getItem(MK_ORDERS_KEY) || '[]');
        const o = orders.find(x => x.order_id === orderId);
        if (o) o.status = 'verified';
        localStorage.setItem(MK_ORDERS_KEY, JSON.stringify(orders));
      } catch (e) {}
      mkRefreshOrders();
    } else {
      alert('Verify failed: ' + (data.error || 'unknown error'));
    }
  } catch (e) {
    alert('Verify error: ' + e.message);
  }
};

window.mkLoadDbOrders = async function () {
  try {
    const res = await fetch(MK_VERIFY_API + '/api/orders?limit=500', {
      headers: mkAdminAuthHeaders(),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.orders) ? data.orders : [];
  } catch (e) {
    return [];
  }
};

/* ── Orders state + search / filter / pagination ── */
const mkOrderState = { all: [], query: '', status: 'all', page: 1, pageSize: 15 };

function _mkOrderMoney(n) {
  const v = Number(n) || 0;
  return '$' + v.toFixed(2);
}

function _mkOrderFiltered() {
  const q = String(mkOrderState.query || '').toLowerCase().trim();
  return mkOrderState.all.filter(o => {
    if (mkOrderState.status !== 'all' && (o.status || 'pending') !== mkOrderState.status) return false;
    if (!q) return true;
    return String(o.order_id || '').toLowerCase().includes(q)
      || String(o.buyer_name || '').toLowerCase().includes(q)
      || String(o.buyer_email || '').toLowerCase().includes(q)
      || String(o.transaction_id || '').toLowerCase().includes(q);
  });
}

function _mkRenderOrderStats(all) {
  const total = all.length;
  const pending = all.filter(o => (o.status || 'pending') !== 'verified').length;
  const verified = all.filter(o => o.status === 'verified').length;
  const revenue = all.filter(o => o.status === 'verified')
    .reduce((s, o) => s + (Number(o.total) || 0), 0);
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('mkStatTotal', total);
  set('mkStatPending', pending);
  set('mkStatVerified', verified);
  set('mkStatRevenue', _mkOrderMoney(revenue));
}

window.mkOrderSearch = function () {
  mkOrderState.query = document.getElementById('mkOrderSearch')?.value || '';
  mkOrderState.page = 1;
  _mkRenderOrderList();
};

window.mkOrderFilter = function () {
  mkOrderState.status = document.getElementById('mkOrderStatus')?.value || 'all';
  mkOrderState.page = 1;
  _mkRenderOrderList();
};

window.mkOrderLoadMore = function () {
  mkOrderState.page += 1;
  _mkRenderOrderList();
};

window.mkRefreshOrders = async function () {
  const remote = await mkLoadDbOrders();
  let local = [];
  try { local = JSON.parse(localStorage.getItem(MK_ORDERS_KEY) || '[]'); } catch (e) {}
  const merged = [];
  const seen = {};
  remote.forEach(r => {
    const order = {
      order_id: r.order_id, buyer_name: r.buyer_name, buyer_email: r.buyer_email,
      payment_method: r.payment_method, payer_account: r.payer_account,
      transaction_id: r.transaction_id, total: r.total,
      product_names: r.product_names, download_urls: r.download_urls,
      ordered_at: r.ordered_at || (r.created_at ? new Date(r.created_at).toLocaleString('en-GB') : ''),
      verified_at: r.verified_at || '',
      status: r.status || 'pending',
    };
    merged.push(order); seen[r.order_id] = true;
  });
  local.forEach(o => {
    if (!seen[o.order_id]) merged.push(o);
  });
  mkOrderState.all = merged;
  mkOrderState.page = 1;
  _mkRenderOrderList();
};

window.mkDeleteOrder = async function (orderId) {
  if (!confirm('Delete order ' + orderId + '? This cannot be undone.')) return;
  try {
    const headers = mkAdminAuthHeaders();
    delete headers['Content-Type'];
    const res = await fetch(MK_VERIFY_API + '/api/orders?id=' + encodeURIComponent(orderId), {
      method: 'DELETE',
      headers,
    });
    const data = await res.json();
    if (!data.ok) { alert('Delete failed: ' + (data.error || 'unknown error')); return; }
  } catch (e) { alert('Delete error: ' + e.message); return; }
  try {
    const orders = JSON.parse(localStorage.getItem(MK_ORDERS_KEY) || '[]');
    localStorage.setItem(MK_ORDERS_KEY, JSON.stringify(orders.filter(x => x.order_id !== orderId)));
  } catch (e) {}
  mkOrderState.all = mkOrderState.all.filter(x => x.order_id !== orderId);
  _mkRenderOrderList();
};

function _mkRenderOrderList() {
  const el = document.getElementById('mkOrderList');
  if (!el) return;

  const filtered = _mkOrderFiltered();
  const countEl = document.getElementById('mkOrderCount');
  if (countEl) countEl.textContent = mkOrderState.all.length;
  const sbOrd = document.getElementById('sbOrderCount');
  if (sbOrd) sbOrd.textContent = mkOrderState.all.length;

  const totalEl = document.getElementById('mkListTotal');
  if (totalEl) {
    if (mkOrderState.query || mkOrderState.status !== 'all') {
      totalEl.style.display = 'block';
      totalEl.textContent = 'Showing ' + filtered.length + ' of ' + mkOrderState.all.length + ' orders';
    } else {
      totalEl.style.display = 'none';
    }
  }

  _mkRenderOrderStats(mkOrderState.all);

  const end = mkOrderState.page * mkOrderState.pageSize;
  const pageItems = filtered.slice(0, end);

  const moreBtn = document.getElementById('mkLoadMoreBtn');
  if (moreBtn) moreBtn.style.display = end < filtered.length ? 'inline-flex' : 'none';

  if (filtered.length === 0) {
    el.innerHTML = '<div class="admin-empty">' +
      (mkOrderState.all.length === 0 ? 'No orders yet.' : 'No orders match your search.') + '</div>';
    return;
  }

  el.innerHTML = pageItems.map(o => {
    const status = o.status || 'pending';
    const pm = _esc(o.payment_method || '');
    const trx = o.transaction_id ? ' · TrxID: ' + _esc(o.transaction_id) : '';
    const acc = o.payer_account
      ? '<div class="proj-year" style="color:var(--muted);">Account: ' + _esc(o.payer_account) + '</div>' : '';
    const prods = (Array.isArray(o.product_names) && o.product_names.length)
      ? '<div class="proj-year" style="color:var(--muted);">' + _esc(o.product_names.join(', ')) + '</div>' : '';
    return `
    <div class="admin-proj-item">
      <div class="admin-proj-info" style="flex:1;">
        <div class="admin-proj-title">
          ${_esc(o.order_id)} — ${_esc(o.buyer_name)}
          <span style="font-size:11px;font-weight:400;color:var(--muted);margin-left:8px;">${_esc(o.buyer_email)}</span>
        </div>
        <div class="admin-proj-sub">
          <span class="cat-badge" style="background:${status==='pending'?'#fef9c3':'#dcfce7'};color:${status==='pending'?'#854d0e':'#166534'};">${_esc(status)}</span>
          <span class="proj-year">${pm}${trx}</span>
          <span class="proj-year" style="color:var(--mk-free);font-weight:700;">${_mkOrderMoney(o.total)}</span>
          <span class="proj-year">${_esc(o.ordered_at||'')}</span>
        </div>
        ${acc}
        ${prods}
      </div>
      <div class="admin-proj-actions">
        ${status === 'verified'
          ? '<button class="btn-draft-sm" style="background:#dcfce7;color:#166534;cursor:default;">Verified</button>'
          : `<button class="btn-draft-sm" onclick="mkVerifyOrder('${_esc(o.order_id)}')">Verify Payment</button>`}
        <button class="btn-danger-sm" onclick="mkDeleteOrder('${_esc(o.order_id)}')">Delete</button>
      </div>
    </div>`;
  }).join('');
}

window.mkRenderOrders = function () {
  if (mkOrderState.all.length === 0) {
    mkRefreshOrders();
    return;
  }
  _mkRenderOrderList();
};

/* ── Init on page load ── */
mkRenderAdminList();
mkRenderOrders();
