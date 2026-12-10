const auth = require('./auth');

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Pw, X-Admin-Token');
  res.setHeader('Cache-Control', 'no-store');
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') { cors(res); return res.status(204).end(); }
  if (req.method !== 'POST') { cors(res); return res.status(405).json({ ok: false, error: 'method not allowed' }); }

  const throttle = await auth.rateLimitAuth(req, res);
  if (!throttle.ok) { cors(res); return res.status(throttle.status).json({ ok: false, error: throttle.error }); }

  const body = req.body || {};
  const current = String(body.current || '');

  /* Support a valid session token in place of the current password. */
  const token = String((req.headers['x-admin-token']) || '').trim();
  let tokenAuthed = false;
  if (token) tokenAuthed = await auth.tokenValid(token);

  const check = await auth.verifyPassword(current);
  if (!tokenAuthed && !check.ok) {
    cors(res);
    return res.status(401).json({ ok: false, error: 'current password incorrect' });
  }

  const next = body.next != null ? String(body.next) : null;
  if (next !== null) {
    if (next.length < 6) { cors(res); return res.status(400).json({ ok: false, error: 'new password too short' }); }
    try {
      await auth.setPassword(next);
    } catch (e) {
      cors(res);
      return res.status(500).json({ ok: false, error: e.message || String(e) });
    }
  }

  /* Issue a fresh session token so the raw password never lingers client-side.
     Never issue while still on the default bootstrap password — that keeps
     admin writes blocked until a real password is set. */
  let tokenOut = null;
  const pastBootstrap = tokenAuthed || !check.bootstrap || next !== null;
  if (pastBootstrap) {
    try { tokenOut = await auth.issueToken(); } catch (e) { tokenOut = null; }
  }

  cors(res);
  res.status(200).json({ ok: true, token: tokenOut, bootstrap: !tokenAuthed ? check.bootstrap : false });
};
