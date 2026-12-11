/** 毎朝（vercel.json の crons）、前日の「訪問数・どこから来たか・よく見られたページ」をつっちーさんのLINEに送る。 */
const { notifyAdmin } = require('./_lib');
const { srcLabel } = require('./_src');
const { pageName, readDay, summarize } = require('./_pv');
let blob; const lib = () => blob || (blob = require('@vercel/blob'));

const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);

module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).send('unauthorized');
  const y = new Date(Date.now() + 9 * 3600e3 - 864e5).toISOString().slice(0, 10); // 昨日（日本時間）
  const rows = await readDay(y);
  try { await lib().put(`pvsum/${y}.json`, JSON.stringify(summarize(rows)), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' }); } catch {}
  const vis = new Set(rows.map((r) => r.v || r.t));
  const firstRef = new Map(), pages = new Map();
  for (const r of rows) {
    const k = r.v || r.t;
    if (!firstRef.has(k) || (!firstRef.get(k).r && r.r)) firstRef.set(k, { r: r.r, u: r.u }); // 1人につき1回、外部からの流入を優先
    const pn = pageName(r.p); pages.set(pn, (pages.get(pn) || 0) + 1);
  }
  const refBy = new Map();
  for (const { r, u } of firstRef.values()) { const key = srcLabel(r, u); refBy.set(key, (refBy.get(key) || 0) + 1); }
  const mob = new Set(rows.filter((r) => r.d === 'm').map((r) => r.v || r.t)).size;
  const md = y.slice(5).replace('-', '/');
  const lines = [`【家系図LP 昨日（${md}）のアクセス】`, `訪問者 ${vis.size}人／表示 ${rows.length}回` + (vis.size ? `（スマホ ${Math.round(mob / vis.size * 100)}%）` : ''), ''];
  if (rows.length) {
    lines.push('▼どこから来たか');
    for (const [k, n] of top(refBy, 8)) lines.push(`・${k}　${n}人`);
    lines.push('', '▼よく見られたページ');
    for (const [k, n] of top(pages, 6)) lines.push(`・${k}　${n}回`);
  } else lines.push('昨日はアクセスがありませんでした。');
  lines.push('', 'LPごとの7日・30日の数は、このLINEに「アクセス」と送ると見られます。');
  await notifyAdmin(lines.join('\n'));
  res.status(200).json({ ok: true, day: y, views: rows.length, visitors: vis.size });
};
