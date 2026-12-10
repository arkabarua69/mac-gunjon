/* Shared auth for all Mac GunJon admin APIs.
   - Passwords stored as scrypt hashes (never plaintext).
   - Short-lived random session tokens replace sending the password on every call.
   - In-memory rate limiting throttles brute-force attempts.
   - Writes are denied while still on the default bootstrap password.
*/
const crypto = require('crypto');
const { promisify } = require('util');


const pool = require('./pool');

const scrypt = promisify(crypto.scrypt);
const DEFAULT_PW = 'macgunjon2026';
const SENSITIVE_KEYS = ['mgj_admin_pw'];
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const TOKEN_HASH_ALGO = 'sha256';

/* ── Rate limiting (per cold-start instance; best-effort throttle) ── */
const rateBuckets = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    if (rateBuckets.size > 5000) rateBuckets.clear();
    return { allowed: true, remaining: max - 1 };
  }
  bucket.count += 1;
  const allowed = bucket.count <= max;
  return { allowed, remaining: Math.max(0, max - bucket.count), retryAfter: Math.ceil((bucket.resetAt - now) / 1000) };
}

function clientIp(req) {
  const fwd = String((req.headers['x-forwarded-for'] || '') || '');
  return (fwd.split(',')[0] || '').trim() || (req.socket && req.socket.remoteAddress) || 'unknown';
}

function sha256(str) {
  return crypto.createHash(TOKEN_HASH_ALGO).update(String(str)).digest('hex');
}

function timingSafeEqualHex(a, b) {
  const bufA = Buffer.from(String(a), 'hex');
  const bufB = Buffer.from(String(b), 'hex');
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, Buffer.alloc(bufA.length));
    crypto.timingSafeEqual(bufB, Buffer.alloc(bufB.length));
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

async function getSetting(key) {
  try {
    const { rows } = await pool.query('SELECT value FROM settings WHERE skey = $1', [key]);
    if (rows.length && rows[0].value !== null && rows[0].value !== undefined) return rows[0].value;
  } catch (e) {}
  try {
    const { rows } = await pool.query('SELECT value FROM kv WHERE skey = $1', [key]);
    if (rows.length && rows[0].value !== null && rows[0].value !== undefined) return rows[0].value;
  } catch (e) {}
  return null;
}

async function setSetting(key, value) {
  await pool.query(
    `INSERT INTO settings (skey, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (skey) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, value === null || value === undefined ? null : JSON.stringify(value)]
  );
}

/* Normalize whatever is stored under mgj_admin_pw.
   Returns:
     null               -> no password set yet (bootstrap)
     { v: 2, salt, hash } -> scrypt hash
     { v: 1, plain }    -> legacy plaintext (migrates on next change) */
async function getPwRecord() {
  const raw = await getSetting('mgj_admin_pw');
  if (raw === null || raw === undefined) return null;
  let val = raw;
  if (typeof raw === 'string') {
    try { val = JSON.parse(raw); } catch (e) { val = raw; }
  }
  if (val && typeof val === 'object' && val.v === 2 && val.salt && val.hash) {
    return { v: 2, salt: String(val.salt), hash: String(val.hash) };
  }
  if (typeof val === 'string') return { v: 1, plain: val };
  return null;
}

async function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = await scrypt(String(pw), salt, 64);
  return { salt, hash: hash.toString('hex') };
}

async function verifyHash(pw, salt, expectedHex) {
  try {
    const hash = await scrypt(String(pw), salt, 64);
    return timingSafeEqualHex(hash.toString('hex'), expectedHex);
  } catch (e) {
    return false;
  }
}

async function verifyPassword(pw) {
  const rec = await getPwRecord();
  if (!rec) {
    const ok = timingSafeEqualHex(sha256(String(pw)), sha256(DEFAULT_PW));
    return { ok, bootstrap: true };
  }
  if (rec.v === 2) {
    const ok = await verifyHash(pw, rec.salt, rec.hash);
    return { ok, bootstrap: false };
  }
  const ok = timingSafeEqualHex(sha256(String(pw)), sha256(rec.plain));
  return { ok, bootstrap: false };
}

async function setPassword(pw) {
  const { salt, hash } = await hashPassword(pw);
  await setSetting('mgj_admin_pw', { v: 2, salt, hash });
  await revokeTokens();
}

async function ensureTokensTable() {
  await pool.query(
    `CREATE TABLE IF NOT EXISTS admin_tokens (
       token_hash TEXT PRIMARY KEY,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       expires_at TIMESTAMPTZ NOT NULL
     )`
  );
}

async function issueToken() {
  await ensureTokensTable();
  const token = crypto.randomBytes(32).toString('base64url');
  await pool.query(
    'INSERT INTO admin_tokens (token_hash, expires_at) VALUES ($1, now() + interval \'30 days\')',
    [sha256(token)]
  );
  return token;
}

async function tokenValid(token) {
  if (!token) return false;
  try {
    await ensureTokensTable();
    const { rows } = await pool.query(
      'DELETE FROM admin_tokens WHERE token_hash = $1 AND expires_at <= now() RETURNING 1',
      [sha256(token)]
    );
    const { rows: found } = await pool.query(
      'SELECT 1 FROM admin_tokens WHERE token_hash = $1 AND expires_at > now()',
      [sha256(token)]
    );
    return found.length > 0;
  } catch (e) {
    return false;
  }
}

async function revokeTokens() {
  try { await pool.query('DELETE FROM admin_tokens'); } catch (e) {}
}

const PW_RATE = { max: 12, windowMs: 10 * 60 * 1000 };
const WRITE_RATE = { max: 120, windowMs: 10 * 60 * 1000 };

/* Authenticate a request. Accepts a session token (preferred) or the
   admin password (rate-limited). When only the default bootstrap password
   is in use, admin writes are denied until a real password is set. */
async function requireAuth(req, res) {
  const token = String((req.headers['x-admin-token']) || '').trim();
  if (token) {
    if (await tokenValid(token)) return { ok: true };
    return { status: 401, error: 'session expired — please log in again' };
  }
  const ip = clientIp(req);
  const rl = rateLimit('pw:' + ip, PW_RATE.max, PW_RATE.windowMs);
  if (!rl.allowed) {
    return { status: 429, error: 'Too many attempts. Try again in a few minutes.' };
  }
  const pw = String((req.headers['x-admin-pw']) || '');
  const check = await verifyPassword(pw);
  if (!check.ok) return { status: 401, error: 'unauthorized' };
  if (check.bootstrap) {
    return { status: 403, error: 'Security: set a new admin password in Settings → Security before saving.' };
  }
  return { ok: true };
}

/* Keep legacy endpoints rate-limited without hard-blocking bootstrap login. */
async function rateLimitAuth(req, res) {
  const ip = clientIp(req);
  const rl = rateLimit('auth:' + ip, PW_RATE.max, PW_RATE.windowMs);
  if (!rl.allowed) return { status: 429, error: 'Too many attempts. Try again in a few minutes.' };
  return { ok: true };
}

module.exports = {
  pool,
  SENSITIVE_KEYS,
  getSetting,
  setSetting,
  getPwRecord,
  verifyPassword,
  setPassword,
  issueToken,
  tokenValid,
  revokeTokens,
  requireAuth,
  rateLimitAuth,
  rateLimit,
  clientIp,
};
