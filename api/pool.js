/* Single shared Postgres pool (works with Neon, Supabase, local Postgres, any host).
   Neon/hosted DBs: keep `?sslmode=require` in DATABASE_URL.
   If your provider needs SSL but the URL has no sslmode, set DB_SSL=true. */
const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  console.warn('[db] DATABASE_URL is not set — API routes that use the database will fail.');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.DB_POOL_MAX) || 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  ...(process.env.DB_SSL === 'true' ? { ssl: { rejectUnauthorized: false } } : {}),
});

pool.on('error', (err) => console.error('[db] idle client error:', err.message));

module.exports = pool;
