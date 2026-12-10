

const pool = require('./pool');

const FALLBACK = 'https://i.ibb.co.com/Q3DKpxYh/mac-gunjon-logo-jpg.png';

async function getSeo() {
  try {
    const { rows } = await pool.query('SELECT value FROM settings WHERE skey = $1', ['mgj_seo']);
    if (rows.length && rows[0].value) return rows[0].value;
  } catch (e) {}
  try {
    const { rows } = await pool.query('SELECT value FROM kv WHERE skey = $1', ['mgj_seo']);
    if (rows.length && rows[0].value) return rows[0].value;
  } catch (e) {}
  return null;
}

/* Decode a data: URI into { mime, buf } */
function decodeDataUrl(dataUrl) {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/.exec(String(dataUrl));
  if (!m) return null;
  const mime = m[1] || 'image/jpeg';
  if (m[2]) return { mime, buf: Buffer.from(m[3], 'base64') };
  return { mime, buf: Buffer.from(decodeURIComponent(m[3]), 'latin1') };
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
  try {
    const seo = await getSeo();
    const img = seo && seo.ogImage ? String(seo.ogImage) : '';
    if (/^data:/i.test(img)) {
      const dec = decodeDataUrl(img);
      if (dec) {
        res.setHeader('Content-Type', dec.mime);
        return res.status(200).send(dec.buf);
      }
    }
    if (/^https?:\/\//i.test(img)) {
      return res.status(302).setHeader('Location', img).end();
    }
  } catch (e) {}
  return res.status(302).setHeader('Location', FALLBACK).end();
};
