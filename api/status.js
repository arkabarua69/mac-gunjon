const { getOrderStatus } = require('./db');

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') { cors(res); return res.status(204).end(); }

  const orderId = String((req.query && req.query.order_id) || '').trim();
  if (!orderId) { cors(res); return res.status(400).json({ ok: false, error: 'order_id required' }); }

  const { status, src } = await getOrderStatus(orderId);

  cors(res);
  res.status(200).json({ ok: true, order_id: orderId, status, store: src });
};
