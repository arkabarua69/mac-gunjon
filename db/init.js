/* Creates all tables if they don't exist. Safe to run many times.
   Usage: npm run db:init   (needs DATABASE_URL) */
require('dotenv').config();
const pool = require('../api/pool');

const SQL = `
CREATE TABLE IF NOT EXISTS settings (
  skey       TEXT PRIMARY KEY,
  value      JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS kv (          -- legacy key/value store (read-only fallback)
  skey       TEXT PRIMARY KEY,
  value      JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS projects (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL DEFAULT '',
  description TEXT,
  category    TEXT,
  tech        TEXT,
  url         TEXT,
  image       TEXT,
  status      TEXT DEFAULT 'completed',
  year        TEXT,
  created_at  TEXT
);

CREATE TABLE IF NOT EXISTS products (
  id            TEXT PRIMARY KEY,
  title         TEXT NOT NULL DEFAULT '',
  short_desc    TEXT,
  long_desc     TEXT,
  features      TEXT,
  install_guide TEXT,
  category      TEXT,
  price         NUMERIC DEFAULT 0,
  sale_price    NUMERIC DEFAULT 0,
  image         TEXT,
  download_url  TEXT,
  status        TEXT DEFAULT 'published',
  created_at    BIGINT,
  variants      TEXT
);
ALTER TABLE products ADD COLUMN IF NOT EXISTS variants TEXT;

CREATE TABLE IF NOT EXISTS categories (
  id         TEXT PRIMARY KEY,
  kind       TEXT NOT NULL DEFAULT 'project',
  slug       TEXT,
  label      TEXT,
  sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS payment_methods (
  id         TEXT PRIMARY KEY,
  type       TEXT,
  number     TEXT,
  label      TEXT,
  sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
  order_id       TEXT PRIMARY KEY,
  status         TEXT NOT NULL DEFAULT 'pending',
  buyer_name     TEXT,
  buyer_email    TEXT,
  payment_method TEXT,
  payer_account  TEXT,
  transaction_id TEXT,
  total          NUMERIC,
  product_names  TEXT,
  download_urls  TEXT,
  ordered_at     TEXT,
  verified_at    BIGINT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_tokens (
  token_hash TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);
`;

(async () => {
  await pool.query(SQL);
  const { rows } = await pool.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1"
  );
  console.log('DB ready. Tables:', rows.map((r) => r.table_name).join(', '));
  await pool.end();
})().catch((e) => { console.error('db:init failed:', e.message); process.exit(1); });
