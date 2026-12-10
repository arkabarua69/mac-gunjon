

const pool = require('./pool');

async function getOrderStatus(orderId) {
  try {
    const { rows } = await pool.query('SELECT status, verified_at FROM orders WHERE order_id = $1', [orderId]);
    if (rows.length) return { status: rows[0].status, verified_at: rows[0].verified_at, src: 'db' };
  } catch (e) {}
  return { status: 'pending', verified_at: null, src: 'none' };
}

async function setOrderStatus(orderId, status) {
  const normalized = status === 'verified' ? 'verified' : 'pending';
  const verifiedAt = normalized === 'verified' ? Date.now() : null;
  try {
    await pool.query(
      `INSERT INTO orders (order_id, status, verified_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (order_id) DO UPDATE SET status = EXCLUDED.status, verified_at = EXCLUDED.verified_at`,
      [orderId, normalized, verifiedAt]
    );
    return { ok: true, src: 'db' };
  } catch (e) {
    return { ok: false, error: e.message || String(e) };
  }
}

async function insertOrder(order) {
  const {
    order_id, buyer_name, buyer_email, payment_method,
    payer_account, transaction_id, total, product_names,
    download_urls, ordered_at,
  } = order;
  try {
    await pool.query(
      `INSERT INTO orders
        (order_id, status, buyer_name, buyer_email, payment_method, payer_account,
         transaction_id, total, product_names, download_urls, ordered_at)
       VALUES ($1, 'pending', $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (order_id) DO NOTHING`,
      [order_id, buyer_name || null, buyer_email || null, payment_method || null,
       payer_account || null, transaction_id || null, total != null ? Number(total) : null,
       product_names || null, download_urls || null, ordered_at || null]
    );
    return { ok: true, src: 'db' };
  } catch (e) {
    return { ok: false, error: e.message || String(e) };
  }
}

async function listOrders(limit = 100) {
  try {
    const { rows } = await pool.query(
      `SELECT order_id, status, buyer_name, buyer_email, payment_method, payer_account,
              transaction_id, total, product_names, download_urls, ordered_at, verified_at, created_at
       FROM orders ORDER BY created_at DESC LIMIT $1`,
      [limit]
    );
    return { ok: true, orders: rows };
  } catch (e) {
    return { ok: false, error: e.message || String(e) };
  }
}

async function deleteOrder(orderId) {
  try {
    await pool.query('DELETE FROM orders WHERE order_id = $1', [orderId]);
    return { ok: true, src: 'db' };
  } catch (e) {
    return { ok: false, error: e.message || String(e) };
  }
}

module.exports = { getOrderStatus, setOrderStatus, insertOrder, listOrders, deleteOrder };
