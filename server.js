/* Mac GunJon — Node.js (Express) server.
   Serves the static site from /public and mounts the /api/* handlers. */
require('dotenv').config();

const path = require('path');
const express = require('express');
const compression = require('compression');

const PORT = Number(process.env.PORT) || 3000;
const HTTPS_ONLY = String(process.env.HTTPS_ONLY || '').toLowerCase() === 'true';
const PUBLIC_DIR = path.join(__dirname, 'public');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // behind nginx / Cloudflare / a platform proxy

/* ── Security headers (same policy as the old vercel.json) ── */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://*.n8n.cloud",
  "media-src 'self' https:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
  "form-action 'self' https://*.n8n.cloud",
  ...(HTTPS_ONLY ? ['upgrade-insecure-requests'] : []),
].join('; ');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Content-Security-Policy', CSP);
  if (HTTPS_ONLY) res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  next();
});

app.use(compression());
app.use(express.json({ limit: process.env.BODY_LIMIT || '10mb' })); // admin saves base64 images

/* ── Health check ── */
app.get('/healthz', (req, res) => res.json({ ok: true, uptime: process.uptime() }));

/* ── API (Vercel-style handlers: (req, res) => …) ── */
const wrap = (fn) => (req, res) => {
  Promise.resolve(fn(req, res)).catch((err) => {
    console.error('[api] unhandled error on', req.method, req.originalUrl, '-', err && err.message);
    if (!res.headersSent) res.status(500).json({ ok: false, error: 'internal error' });
  });
};

const API = ['data', 'orders', 'password', 'status', 'store', 'verify', 'og-image'];
for (const name of API) {
  app.all('/api/' + name, wrap(require('./api/' + name)));
}
app.use('/api', (req, res) => res.status(404).json({ ok: false, error: 'not found' }));

/* ── Clean URL routes (same map as the old vercel.json rewrites) ── */
const PAGES = {
  '/': 'index.html',
  '/about': 'about.html',
  '/index': 'index.html',
  '/deploy': 'about.html',
  '/market': 'market.html',
  '/product': 'product-detail.html',
  '/cart': 'cart.html',
  '/checkout': 'checkout.html',
  '/admin': 'admin.html',
  '/invoice': 'invoice.html',
  '/projects': 'projects.html',
  '/project': 'project.html',
};
for (const [route, file] of Object.entries(PAGES)) {
  app.get(route, (req, res) => res.sendFile(path.join(PUBLIC_DIR, file)));
}

/* ── Static assets (css, js, logo, *.html) ── */
app.use(express.static(PUBLIC_DIR, { index: false, dotfiles: 'ignore' }));

/* ── 404 + error handling ── */
app.use((req, res) => res.status(404).type('text/plain').send('404 Not Found'));
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ ok: false, error: 'invalid JSON' });
  if (err && err.type === 'entity.too.large') return res.status(413).json({ ok: false, error: 'payload too large' });
  console.error('[server]', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ ok: false, error: 'internal error' });
});

const server = app.listen(PORT, () => console.log(`Mac GunJon running on http://localhost:${PORT}`));

/* ── Graceful shutdown (PM2 / Docker / systemd) ── */
function shutdown(sig) {
  console.log(sig + ' received, shutting down…');
  server.close(async () => {
    try { await require('./api/pool').end(); } catch (e) {}
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (r) => console.error('[unhandledRejection]', r));
