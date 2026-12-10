
const auth = require('./auth');

const pool = require('./pool');

const TABLES = ['projects', 'products', 'categories', 'payment_methods'];
const SETTINGS = ['mgj_site', 'mgj_home', 'mgj_about', 'mgj_invoice_cfg', 'mgj_mk_cfg', 'mgj_seo'];

/* camelCase → snake_case column mapping for app rows */
const COLS = {
  projects: {
    title: 'title', description: 'description', category: 'category', tech: 'tech',
    url: 'url', image: 'image', status: 'status', year: 'year', createdAt: 'created_at',
  },
  products: {
    title: 'title', shortDesc: 'short_desc', longDesc: 'long_desc', features: 'features',
    installGuide: 'install_guide', category: 'category', price: 'price', salePrice: 'sale_price',
    image: 'image', downloadUrl: 'download_url', status: 'status', createdAt: 'created_at',
    variants: 'variants',
  },
  categories: { kind: 'kind', slug: 'slug', label: 'label', sortOrder: 'sort_order' },
  payment_methods: { type: 'type', number: 'number', label: 'label', sortOrder: 'sort_order' },
};

/* reverse: snake_case → camelCase */
const NUM_COERCION = {
  products: ['price', 'salePrice', 'createdAt'],
};

function toCamel(table, row) {
  if (!row) return row;
  const out = { ...row };
  for (const [camel, snake] of Object.entries(COLS[table] || {})) {
    if (snake in row) {
      if (camel !== snake) { out[camel] = row[snake]; delete out[snake]; }
    }
  }
  for (const camel of NUM_COERCION[table] || []) {
    if (camel in out && out[camel] !== null && out[camel] !== undefined) out[camel] = Number(out[camel]);
  }
  if (table === 'products' && typeof out.variants === 'string' && out.variants) {
    try { out.variants = JSON.parse(out.variants); } catch (e) { out.variants = []; }
  }
  return out;
}

function toSnake(table, row) {
  const map = COLS[table] || {};
  const out = {};
  for (const [camel, val] of Object.entries(row)) {
    if (camel === 'id') { out.id = val; continue; }
    out[map[camel] || camel] = val;
  }
  for (const k of Object.keys(out)) {
    if (Array.isArray(out[k])) out[k] = JSON.stringify(out[k]);
  }
  return out;
}

const ORDER_BY = {
  projects: 'created_at DESC',
  products: 'created_at DESC',
  categories: 'sort_order ASC, label ASC',
  payment_methods: 'sort_order ASC, label ASC',
};

const KV_LEGACY = {
  projects: 'mgj_projects',
  products: 'mgj_mk_products',
  categories: 'mgj_categories',
  payment_methods: 'mgj_payment_methods',
};

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Pw, X-Admin-Token');
  res.setHeader('Cache-Control', 'no-store');
}

async function getSetting(key) {
  const { rows } = await pool.query('SELECT value FROM settings WHERE skey = $1', [key]);
  if (rows.length) return rows[0].value;
  const { rows: legacy } = await pool.query('SELECT value FROM kv WHERE skey = $1', [key]);
  return legacy.length ? legacy[0].value : null;
}

async function setSetting(key, value) {
  await pool.query(
    `INSERT INTO settings (skey, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (skey) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, value === null || value === undefined ? null : JSON.stringify(value)]
  );
}

async function listTable(table, kind) {
  let q = `SELECT * FROM ${table}`;
  const params = [];
  if (kind) { q += ' WHERE kind = $1'; params.push(kind); }
  q += ' ORDER BY ' + ORDER_BY[table] || 'id';
  const { rows } = await pool.query(q, params);
  return rows.map(r => toCamel(table, r));
}

async function replaceTable(table, rows, kind) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (kind) {
      await client.query(`DELETE FROM ${table} WHERE kind = $1`, [kind]);
    } else {
      await client.query(`DELETE FROM ${table}`);
    }
    for (const row of rows || []) {
      await insertRow(client, table, row, kind);
    }
    await client.query('COMMIT');
    return { ok: true };
  } catch (e) {
    await client.query('ROLLBACK');
    return { ok: false, error: e.message || String(e) };
  } finally {
    client.release();
  }
}

async function insertRow(client, table, row, kind) {
  const r = toSnake(table, row);
  if (table === 'categories' && kind) r.kind = kind;
  if (!r.id) {
    r.id = (table === 'categories' ? 'cat-' : table === 'payment_methods' ? 'pm-' : table + '-') + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  }
  const cols = Object.keys(r);
  const placeholders = cols.map((_, i) => '$' + (i + 1)).join(', ');
  await client.query(
    `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders}) ON CONFLICT (id) DO NOTHING`,
    cols.map(c => r[c])
  );
}

async function updateRow(table, row) {
  const r = toSnake(table, row);
  if (!r.id) return { ok: false, error: 'id required' };
  const cols = Object.keys(r).filter(c => c !== 'id');
  if (!cols.length) return { ok: false, error: 'no fields to update' };
  const sets = cols.map((c, i) => `${c} = $${i + 1}`).join(', ');
  await pool.query(
    `UPDATE ${table} SET ${sets} WHERE id = $${cols.length + 1}`,
    [...cols.map(c => r[c]), r.id]
  );
  return { ok: true };
}

async function deleteRow(table, id) {
  await pool.query(`DELETE FROM ${table} WHERE id = $1`, [id]);
  return { ok: true };
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') { cors(res); return res.status(204).end(); }

  const table = String((req.query && req.query.table) || (req.body && req.body.table) || '').trim();
  const key = String((req.query && req.query.key) || (req.body && req.body.key) || '').trim();
  const kind = String((req.query && req.query.kind) || (req.body && req.body.kind) || '').trim() || null;

  /* ── GET (public) ── */
  if (req.method === 'GET') {
    try {
      /* bundle: everything in one request (fast page loads) */
      if (req.query && req.query.bundle !== undefined) {
        const loadTable = async (t) => {
          let rows = await listTable(t, null);
          if (!rows.length) {
            const legacyVal = await getSetting(KV_LEGACY[t]);
            if (Array.isArray(legacyVal) && legacyVal.length) {
              rows = t === 'categories'
                ? legacyVal.map(c => ({ id: c.id || c.slug, kind: 'project', slug: c.slug, label: c.label }))
                : legacyVal;
            }
          }
          return { table: t, rows };
        };
        const loadSetting = async (key) => ({ key, value: await getSetting(key) });
        const [tables, settings] = await Promise.all([
          Promise.all(TABLES.map(loadTable)),
          Promise.all(SETTINGS.map(loadSetting)),
        ]);
        cors(res);
        return res.status(200).json({ ok: true, bundle: { tables, settings } });
      }
      if (table === 'settings') {
        if (!key) { cors(res); return res.status(400).json({ ok: false, error: 'key required' }); }
        if (auth.SENSITIVE_KEYS.includes(key)) { cors(res); return res.status(403).json({ ok: false, error: 'forbidden' }); }
        const value = await getSetting(key);
        cors(res);
        return res.status(200).json({ ok: true, key, value });
      }
      if (!TABLES.includes(table)) { cors(res); return res.status(400).json({ ok: false, error: 'invalid table' }); }
      let rows = await listTable(table, kind);
      if (!rows.length) {
        // legacy fallback: read from old kv store
        const legacyKey = KV_LEGACY[table];
        const legacyVal = await getSetting(legacyKey);
        if (Array.isArray(legacyVal) && legacyVal.length) {
          rows = table === 'categories'
            ? legacyVal.filter(c => !kind || c.kind === kind).map(c => ({ id: c.id || c.slug, kind: 'project', slug: c.slug, label: c.label }))
            : legacyVal;
        }
      }
      cors(res);
      return res.status(200).json({ ok: true, table, rows });
    } catch (e) {
      cors(res);
      return res.status(500).json({ ok: false, error: e.message || String(e) });
    }
  }

  /* ── WRITES (admin) ── */
  const authResult = await auth.requireAuth(req, res);
  if (!authResult.ok) {
    cors(res);
    return res.status(authResult.status).json({ ok: false, error: authResult.error });
  }

  const body = req.body || {};
  const action = String(body.action || 'replace').trim();

  try {
    if (table === 'settings') {
      if (key === 'mgj_admin_pw') { cors(res); return res.status(403).json({ ok: false, error: 'forbidden key' }); }
      if (action === 'delete') {
        await pool.query('DELETE FROM settings WHERE skey = $1', [key]);
        cors(res); return res.status(200).json({ ok: true });
      }
      if (!key) { cors(res); return res.status(400).json({ ok: false, error: 'key required' }); }
      await setSetting(key, body.value);
      cors(res); return res.status(200).json({ ok: true, key });
    }

    if (!TABLES.includes(table)) { cors(res); return res.status(400).json({ ok: false, error: 'invalid table' }); }
    const rowKind = body.kind || kind || (table === 'categories' ? 'project' : null);

    if (action === 'replace') {
      const result = await replaceTable(table, body.rows, rowKind);
      if (!result.ok) { cors(res); return res.status(500).json({ ok: false, error: result.error }); }
      cors(res); return res.status(200).json({ ok: true, table, rows: body.rows ? body.rows.length : 0 });
    }
    if (action === 'insert') {
      const client = await pool.connect();
      try { await insertRow(client, table, body.row || {}); } finally { client.release(); }
      cors(res); return res.status(200).json({ ok: true });
    }
    if (action === 'update') {
      const result = await updateRow(table, body.row || {});
      if (!result.ok) { cors(res); return res.status(400).json({ ok: false, error: result.error }); }
      cors(res); return res.status(200).json({ ok: true });
    }
    if (action === 'delete') {
      if (!body.id) { cors(res); return res.status(400).json({ ok: false, error: 'id required' }); }
      await deleteRow(table, body.id);
      cors(res); return res.status(200).json({ ok: true });
    }
    cors(res); return res.status(400).json({ ok: false, error: 'unknown action' });
  } catch (e) {
    cors(res);
    return res.status(500).json({ ok: false, error: e.message || String(e) });
  }
};
