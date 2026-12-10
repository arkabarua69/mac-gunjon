const { insertOrder, listOrders, deleteOrder } = require('./db');
const auth = require('./auth');

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Pw, X-Admin-Token');
  res.setHeader('Cache-Control', 'no-store');
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') { cors(res); return res.status(204).end(); }

  if (req.method === 'POST') {
    /* Public order submission — no auth (matches the checkout flow). */
    const order = req.body || {};
    if (!String(order.order_id || '').trim()) { cors(res); return res.status(400).json({ ok: false, error: 'order_id required' }); }
    const result = await insertOrder(order);
    if (!result.ok) { cors(res); return res.status(500).json({ ok: false, error: result.error }); }
    cors(res);
    return res.status(201).json({ ok: true, order_id: order.order_id, store: result.src });
  }

  const authResult = await auth.requireAuth(req, res);
  if (!authResult.ok) {
    cors(res);
    return res.status(authResult.status).json({ ok: false, error: authResult.error });
  }

  if (req.method === 'GET') {
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    const result = await listOrders(limit);
    if (!result.ok) { cors(res); return res.status(500).json({ ok: false, error: result.error }); }
    cors(res);
    return res.status(200).json({ ok: true, orders: result.orders });
  }

  if (req.method === 'DELETE') {
    const orderId = String((req.query && req.query.id) || '').trim();
    if (!orderId) { cors(res); return res.status(400).json({ ok: false, error: 'id required' }); }
    const result = await deleteOrder(orderId);
    if (!result.ok) { cors(res); return res.status(500).json({ ok: false, error: result.error }); }
    cors(res);
    return res.status(200).json({ ok: true, order_id: orderId, store: result.src });
  }

  cors(res);
  res.status(405).json({ ok: false, error: 'method not allowed' });
};
