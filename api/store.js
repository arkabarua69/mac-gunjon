
const auth = require('./auth');

const pool = require('./pool');
const SENSITIVE_KEYS = ['mgj_admin_pw'];

/* Legacy key -> dedicated table. Keeps old /api/store clients in sync with tables. */
const TABLE_KEYS = {
  mgj_projects:        'projects',
  mgj_mk_products:     'products',
  mgj_categories:      'categories',
  mgj_payment_methods: 'payment_methods',
};

const COLS = {
  projects: {
    title: 'title', description: 'description', category: 'category', tech: 'tech',
    url: 'url', image: 'image', status: 'status', year: 'year', createdAt: 'created_at',
  },
  products: {
    title: 'title', shortDesc: 'short_desc', longDesc: 'long_desc', features: 'features',
    installGuide: 'install_guide', category: 'category', price: 'price', salePrice: 'sale_price',
    image: 'image', downloadUrl: 'download_url', status: 'status', createdAt: 'created_at',
  },
  categories: { kind: 'kind', slug: 'slug', label: 'label', sortOrder: 'sort_order' },
  payment_methods: { type: 'type', number: 'number', label: 'label', sortOrder: 'sort_order' },
};

const ORDER_BY = {
  projects: 'created_at DESC',
  products: 'created_at DESC',
  categories: 'sort_order ASC, label ASC',
  payment_methods: 'sort_order ASC, label ASC',
};

const NUM_COERCION = {
  products: ['price', 'salePrice', 'createdAt'],
};

function toCamel(table, row) {
  if (!row) return row;
  const out = { ...row };
  for (const [camel, snake] of Object.entries(COLS[table] || {})) {
    if (snake in row && camel !== snake) { out[camel] = row[snake]; delete out[snake]; }
  }
  for (const camel of NUM_COERCION[table] || []) {
    if (camel in out && out[camel] !== null && out[camel] !== undefined) out[camel] = Number(out[camel]);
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
  return out;
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Pw, X-Admin-Token');
  res.setHeader('Cache-Control', 'no-store');
}

async function readSetting(key) {
  try {
    const { rows } = await pool.query('SELECT value FROM settings WHERE skey = $1', [key]);
    if (rows.length) return rows[0].value;
  } catch (e) {}
  const { rows } = await pool.query('SELECT value FROM kv WHERE skey = $1', [key]);
  return rows.length ? rows[0].value : null;
}

async function writeSetting(key, value) {
  await pool.query(
    `INSERT INTO settings (skey, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (skey) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, JSON.stringify(value)]
  );
}

async function listTable(table) {
  const { rows } = await pool.query(`SELECT * FROM ${table} ORDER BY ${ORDER_BY[table] || 'id'}`);
  return rows.map(r => toCamel(table, r));
}

async function replaceTable(table, rows) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`DELETE FROM ${table}`);
    for (const row of rows || []) {
      const r = toSnake(table, row);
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
    await client.query('COMMIT');
    return { ok: true };
  } catch (e) {
    await client.query('ROLLBACK');
    return { ok: false, error: e.message || String(e) };
  } finally {
    client.release();
  }
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') { cors(res); return res.status(204).end(); }

  const isTableKey = (k) => Object.prototype.hasOwnProperty.call(TABLE_KEYS, k);

  if (req.method === 'GET') {
    const key = String((req.query && req.query.key) || '').trim();
    if (!key) { cors(res); return res.status(400).json({ ok: false, error: 'key required' }); }
    if (SENSITIVE_KEYS.includes(key)) { cors(res); return res.status(403).json({ ok: false, error: 'forbidden' }); }
    try {
      if (isTableKey(key)) {
        const rows = await listTable(TABLE_KEYS[key]);
        cors(res);
        return res.status(200).json({ ok: true, key, value: rows });
      }
      const value = await readSetting(key);
      cors(res);
      return res.status(200).json({ ok: true, key, value });
    } catch (e) {
      cors(res);
      return res.status(500).json({ ok: false, error: e.message || String(e) });
    }
  }

  if (req.method === 'POST') {
    const key = String((req.body && req.body.key) || '').trim();
    if (!key) { cors(res); return res.status(400).json({ ok: false, error: 'key required' }); }
    if (SENSITIVE_KEYS.includes(key)) { cors(res); return res.status(403).json({ ok: false, error: 'forbidden key' }); }
    const authResult = await auth.requireAuth(req, res);
    if (!authResult.ok) { cors(res); return res.status(authResult.status).json({ ok: false, error: authResult.error }); }
    try {
      if (isTableKey(key)) {
        const result = await replaceTable(TABLE_KEYS[key], req.body.value);
        if (!result.ok) { cors(res); return res.status(500).json({ ok: false, error: result.error }); }
        cors(res);
        return res.status(200).json({ ok: true, key });
      }
      await writeSetting(key, req.body.value === undefined ? null : req.body.value);
      cors(res);
      return res.status(200).json({ ok: true, key });
    } catch (e) {
      cors(res);
      return res.status(500).json({ ok: false, error: e.message || String(e) });
    }
  }

  if (req.method === 'DELETE') {
    const key = String((req.query && req.query.key) || '').trim();
    if (!key) { cors(res); return res.status(400).json({ ok: false, error: 'key required' }); }
    if (SENSITIVE_KEYS.includes(key)) { cors(res); return res.status(403).json({ ok: false, error: 'forbidden key' }); }
    const authResult = await auth.requireAuth(req, res);
    if (!authResult.ok) { cors(res); return res.status(authResult.status).json({ ok: false, error: authResult.error }); }
    try {
      if (isTableKey(key)) {
        await pool.query(`DELETE FROM ${TABLE_KEYS[key]}`);
      } else {
        await pool.query('DELETE FROM settings WHERE skey = $1', [key]);
        await pool.query('DELETE FROM kv WHERE skey = $1', [key]);
      }
      cors(res);
      return res.status(200).json({ ok: true, key });
    } catch (e) {
      cors(res);
      return res.status(500).json({ ok: false, error: e.message || String(e) });
    }
  }

  cors(res);
  res.status(405).json({ ok: false, error: 'method not allowed' });
};
