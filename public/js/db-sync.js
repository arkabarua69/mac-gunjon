/* ═══════════════════════════════════════════════════════════════
   db-sync.js — Mac GunJon shared database sync layer
   All site data lives in Neon Postgres (kv store); localStorage is
   only an offline cache. Load BEFORE script.js / market.js / invoice.js.
   Usage:
     DBS.get(key, fallback)                  -> fetch from DB (public), caches
     DBS.put(key, value)                     -> write to DB (needs admin pw)
     DBS.hydrate(keys)                       -> pull keys -> localStorage cache
     DBS.seed(keys)                          -> push local data to DB if DB empty
     DBS.verifyPassword(pw)                  -> validate admin password
     DBS.changePassword(current, next)       -> update admin password
     DBS.uploadImage(file, maxDim, quality)  -> resize -> dataURL (Promise)
═══════════════════════════════════════════════════════════════ */

const DBS = {
  api: (location && /^https?:$/.test(location.protocol)) ? location.origin : 'https://macgunjon.vercel.app',

  /* keys stored as rows in dedicated tables */
  TABLE_KEYS: {
    mgj_projects:        'projects',
    mgj_mk_products:     'products',
    mgj_categories:      'categories',
    mgj_payment_methods: 'payment_methods',
  },

  /* keys stored as JSON in the settings table */
  SETTINGS_KEYS: ['mgj_site', 'mgj_home', 'mgj_about', 'mgj_invoice_cfg', 'mgj_mk_cfg', 'mgj_seo'],

  isTableKey(key) { return Object.prototype.hasOwnProperty.call(DBS.TABLE_KEYS, key); },

  pw() {
    return localStorage.getItem('mgj_admin_pw') || '';
  },

  /* Short-lived session token (preferred over the raw password). */
  token() {
    return localStorage.getItem('mgj_admin_token') || '';
  },

  logout() {
    try { localStorage.removeItem('mgj_admin_token'); } catch (e) {}
    try { localStorage.removeItem('mgj_admin_auth'); } catch (e) {}
  },

  /* Read from DB (public). On success, refresh localStorage cache. */
  async get(key, fallback) {
    try {
      let url, j;
      if (DBS.isTableKey(key)) {
        url = DBS.api + '/api/data?table=' + DBS.TABLE_KEYS[key];
        const res = await fetch(url, { cache: 'no-store' });
        const rj = await res.json();
        if (!rj.ok || !Array.isArray(rj.rows)) return fallback;
        let rows = rj.rows;
        if (DBS.TABLE_KEYS[key] === 'categories') rows = rows.map(r => ({ slug: r.slug, label: r.label }));
        if (DBS.TABLE_KEYS[key] === 'payment_methods') rows = rows.map(r => ({ type: r.type, number: r.number, label: r.label }));
        if (!rows.length) return fallback;
        try { localStorage.setItem(key, JSON.stringify(rows)); } catch (e) {}
        return rows;
      } else {
        url = DBS.api + '/api/data?table=settings&key=' + encodeURIComponent(key);
        const res = await fetch(url, { cache: 'no-store' });
        j = await res.json();
        if (!j.ok) return fallback;
        if (j.value === null || j.value === undefined) return fallback;
        try { localStorage.setItem(key, JSON.stringify(j.value)); } catch (e) {}
        return j.value;
      }
    } catch (e) {
      return fallback;
    }
  },

  /* Write to DB (admin auth). Refreshes cache on success. */
  async put(key, value) {
    try {
      let payload;
      if (DBS.isTableKey(key)) {
        payload = { table: DBS.TABLE_KEYS[key], action: 'replace', rows: value };
        if (DBS.TABLE_KEYS[key] === 'categories') payload.kind = 'project';
      } else {
        payload = { table: 'settings', action: 'set', key, value };
      }
      const headers = { 'Content-Type': 'application/json' };
      const tok = DBS.token();
      headers[tok ? 'X-Admin-Token' : 'X-Admin-Pw'] = tok ? tok : DBS.pw();
      const res = await fetch(DBS.api + '/api/data', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const j = await res.json();
      if (j.ok) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
        // Invalidate bundle TTL so the next public page load picks up the change.
        try { localStorage.removeItem('mgj_bundle_ts'); } catch (e) {}
      } else if (res.status === 401) {
        // Session invalid — force a fresh login.
        try { localStorage.removeItem('mgj_admin_token'); } catch (e) {}
      }
      return j;
    } catch (e) {
      return { ok: false, error: e.message || String(e) };
    }
  },

  /* Single request that fetches every table + setting and fills the
     localStorage cache. Shared via a promise so all hydrate() calls on a
     page share ONE network round-trip. The result is cached in localStorage
     (mgj_bundle_ts) for `bundleTTL` ms so repeat visits render instantly
     with zero network while the data is still fresh. */
  _bundlePromise: null,
  bundleTTL: 30000,

  /* List of every key the bundle covers (bundle = all tables + all settings). */
  allKeys() {
    return Object.keys(DBS.TABLE_KEYS).concat(DBS.SETTINGS_KEYS);
  },

  getBundle() {
    if (!DBS._bundlePromise) {
      DBS._bundlePromise = (async () => {
        // Fresh bundle fetched recently? localStorage already has the data —
        // skip the network entirely (data is served instantly from cache).
        const last = parseInt(localStorage.getItem('mgj_bundle_ts') || '0', 10);
        if (last && (Date.now() - last) < DBS.bundleTTL) {
          return DBS.allKeys();
        }
        return await DBS._fetchBundle();
      })();
    }
    return DBS._bundlePromise;
  },

  async _fetchBundle() {
    try {
      const res = await fetch(DBS.api + '/api/data?bundle=1', { cache: 'no-store' });
      const j = await res.json();
      if (!j.ok || !j.bundle) return null;
      const covered = [];
      for (const t of j.bundle.tables || []) {
        const key = Object.keys(DBS.TABLE_KEYS).find(k => DBS.TABLE_KEYS[k] === t.table);
        if (!key) continue;
        let rows = t.rows || [];
        if (t.table === 'categories') rows = rows.map(r => ({ slug: r.slug, label: r.label }));
        if (t.table === 'payment_methods') rows = rows.map(r => ({ type: r.type, number: r.number, label: r.label }));
        try { localStorage.setItem(key, JSON.stringify(rows)); } catch (e) {}
        covered.push(key);
      }
      for (const s of j.bundle.settings || []) {
        if (s.value !== null && s.value !== undefined) {
          try { localStorage.setItem(s.key, JSON.stringify(s.value)); } catch (e) {}
        }
        covered.push(s.key);
      }
      try { localStorage.setItem('mgj_bundle_ts', String(Date.now())); } catch (e) {}
      return covered;
    } catch (e) { return null; }
  },

  /* Pull a list of keys from DB into the localStorage cache.
     Uses the single bundle request when possible; falls back to
     individual fetches for any key the bundle did not cover. */
  async hydrate(keys) {
    const keysArr = keys || [];
    const covered = await DBS.getBundle();
    if (covered && covered.length) {
      const rest = keysArr.filter(k => !covered.includes(k));
      await Promise.all(rest.map(k => DBS.get(k, null)));
    } else {
      await Promise.all(keysArr.map(k => DBS.get(k, null)));
    }
  },

  /* One-time migration: if a key has no DB value but localStorage has data, push it. */
  async seed(keys) {
    await Promise.all((keys || []).map(async (key) => {
      const localRaw = localStorage.getItem(key);
      if (!localRaw) return;
      let local;
      try { local = JSON.parse(localRaw); } catch (e) { return; }
      const isEmpty = local === null || (Array.isArray(local) && local.length === 0)
        || (typeof local === 'object' && Object.keys(local).length === 0);
      if (isEmpty) return;
      const dbVal = await DBS.get(key, null);
      const dbEmpty = dbVal === null
        || (Array.isArray(dbVal) && dbVal.length === 0)
        || (typeof dbVal === 'object' && dbVal !== null && Object.keys(dbVal).length === 0);
      if (dbEmpty) {
        await DBS.put(key, local);
      }
    }));
  },

  async verifyPassword(pw) {
    try {
      const res = await fetch(DBS.api + '/api/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ current: pw }),
      });
      const j = await res.json();
      if (j.ok) {
        localStorage.setItem('mgj_admin_pw', pw);
        localStorage.setItem('mgj_admin_auth', '1');
        if (j.token) localStorage.setItem('mgj_admin_token', j.token);
      }
      return j;
    } catch (e) {
      return { ok: false, error: e.message || String(e) };
    }
  },

  async changePassword(current, next) {
    try {
      const headers = { 'Content-Type': 'application/json' };
      const tok = DBS.token();
      if (tok) headers['X-Admin-Token'] = tok;
      const res = await fetch(DBS.api + '/api/password', {
        method: 'POST',
        headers,
        body: JSON.stringify({ current, next }),
      });
      const j = await res.json();
      if (j.ok) {
        localStorage.setItem('mgj_admin_pw', next);
        if (j.token) localStorage.setItem('mgj_admin_token', j.token);
      }
      return j;
    } catch (e) {
      return { ok: false, error: e.message || String(e) };
    }
  },

  /* Resize + compress a local image file to a dataURL (stored in DB). */
  uploadImage(file, maxDim, quality) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//.test(file.type)) { reject(new Error('Please choose an image file.')); return; }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Could not decode image.'));
        img.onload = () => {
          const max = maxDim || 900;
          const q = quality || 0.75;
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          try {
            resolve(canvas.toDataURL('image/jpeg', q));
          } catch (e) {
            reject(new Error('Could not encode image.'));
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  },
};

window.DBS = DBS;
