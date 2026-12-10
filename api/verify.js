const { setOrderStatus } = require('./db');
const auth = require('./auth');

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Pw, X-Admin-Token');
  res.setHeader('Cache-Control', 'no-store');
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') { cors(res); return res.status(204).end(); }
  if (req.method !== 'POST') { cors(res); return res.status(405).json({ ok: false, error: 'method not allowed' }); }

  const authResult = await auth.requireAuth(req, res);
  if (!authResult.ok) {
    cors(res);
    return res.status(authResult.status).json({ ok: false, error: authResult.error });
  }

  const orderId = String((req.body && req.body.order_id) || '').trim();
  const status = String((req.body && req.body.status) || 'verified').trim();
  if (!orderId) { cors(res); return res.status(400).json({ ok: false, error: 'order_id required' }); }

  const result = await setOrderStatus(orderId, status);
  if (!result.ok) { cors(res); return res.status(500).json({ ok: false, error: result.error }); }

  cors(res);
  res.status(200).json({ ok: true, order_id: orderId, status: status === 'verified' ? 'verified' : 'pending', store: result.src });
};
