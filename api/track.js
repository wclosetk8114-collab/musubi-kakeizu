/** ページを見られたら1件記録する（Vercel Blob・非公開）。毎朝の集計（daily-report）で使う。 */
const { rawBody } = require('./_lib');
let blob; const lib = () => blob || (blob = require('@vercel/blob'));
const cut = (s, n) => String(s || '').slice(0, n);
function jstDay(t) { const x = new Date(t + 9 * 3600e3); return x.toISOString().slice(0, 10); }

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(204).end();
  if (!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID)) return res.status(204).end();
  if (/bot|crawl|spider|preview|headless|lighthouse/i.test(req.headers['user-agent'] || '')) return res.status(204).end();
  let d = {};
  try { d = JSON.parse((await rawBody(req)).toString('utf8') || '{}'); } catch { return res.status(204).end(); }
  const now = Date.now();
  const rec = { t: now, p: cut(d.p, 120), r: cut(d.r, 80), u: cut(d.u, 60), d: d.d === 'm' ? 'm' : 'pc', v: cut(d.v, 24) };
  try {
    await lib().put(`pv/${jstDay(now)}/${now}-${Math.random().toString(36).slice(2, 8)}.json`, JSON.stringify(rec), {
      access: 'private', addRandomSuffix: false, contentType: 'application/json',
    });
  } catch (e) { console.error('track', String(e).slice(0, 200)); }
  res.status(204).end();
};
