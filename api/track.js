/** ページを見られたら1件記録する（Vercel Blob・非公開）。毎朝の集計（daily-report）で使う。
 *  e がついている記録は「どこまで読んだか・何を押したか」（s25〜s100＝スクロール、t10〜t60＝滞在秒、c:line など＝クリック）。
 *  GET ?funnel=1&k=<FUNNEL_KEY>&days=30 で、LPごとの流れと離脱をまとめて返す（個人が特定できる情報は返さない）。 */
const { rawBody } = require('./_lib');
let blob; const lib = () => blob || (blob = require('@vercel/blob'));
const cut = (s, n) => String(s || '').slice(0, n);
function jstDay(t) { const x = new Date(t + 9 * 3600e3); return x.toISOString().slice(0, 10); }
const norm = (p) => { p = String(p || '/').split('?')[0].replace(/index\.html$/, ''); return p.endsWith('/') ? p : p + '/'; };

async function readDay(day) {
  const out = []; let cursor;
  do {
    const r = await lib().list({ prefix: `pv/${day}/`, cursor, limit: 1000 });
    const got = await Promise.all(r.blobs.map(async (b) => {
      try { const g = await lib().get(b.pathname, { access: 'private', useCache: false }); return g && g.stream ? JSON.parse(await new Response(g.stream).text()) : null; } catch { return null; }
    }));
    for (const x of got) if (x) out.push(x);
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return out;
}

async function funnel(days) {
  const list = [];
  for (let i = 0; i < days; i++) list.push(jstDay(Date.now() - i * 864e5));
  const rows = (await Promise.all(list.map((d) => readDay(d).catch(() => [])))).flat().sort((a, b) => a.t - b.t);
  const byV = {};
  for (const r of rows) (byV[r.v || r.t] = byV[r.v || r.t] || []).push(r);
  const isApply = (p) => p.startsWith('/apply/');
  const lp = {}; const perDay = {}; const ref = {};
  for (const evs of Object.values(byV)) {
    const views = evs.filter((r) => !r.e);
    if (!views.length) continue;
    const firstDay = jstDay(views[0].t); perDay[firstDay] = (perDay[firstDay] || 0) + 1;
    const r0 = views.find((r) => r.r || r.u); const src = r0 ? (r0.u ? 'utm:' + r0.u : r0.r) : '(直接・不明)';
    ref[src] = (ref[src] || 0) + 1;
    const seen = new Set();
    for (const v of views) {
      const p = norm(v.p); if (seen.has(p) || p.startsWith('/media/') || p.startsWith('/tokuten/')) continue; seen.add(p);
      const x = lp[p] || (lp[p] = { visitors: 0, mobile: 0, landed: 0, toApply: 0, scroll: { s25: 0, s50: 0, s75: 0, s100: 0 }, time: { t10: 0, t30: 0, t60: 0 }, clicks: {}, src: {} });
      x.visitors++; if (v.d === 'm') x.mobile++;
      if (v === views[0]) { x.landed++; x.src[src] = (x.src[src] || 0) + 1; }
      if (!isApply(p) && views.some((w) => w.t > v.t && isApply(norm(w.p)))) x.toApply++;
      const mine = evs.filter((e) => e.e && norm(e.p) === p);
      for (const k of ['s25', 's50', 's75', 's100']) if (mine.some((e) => e.e === k)) x.scroll[k]++;
      for (const k of ['t10', 't30', 't60']) if (mine.some((e) => e.e === k)) x.time[k]++;
      for (const e of new Set(mine.filter((e) => e.e.startsWith('c:')).map((e) => e.e))) x.clicks[e] = (x.clicks[e] || 0) + 1;
    }
  }
  const sortObj = (o) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]));
  for (const x of Object.values(lp)) x.src = sortObj(x.src);
  // 公式LINEの友だち追加（line-webhook が残している記録）
  const line = {}; let lineTotal = 0, blocked = 0;
  try {
    const users = await require('./_store').listUsers();
    for (const u of users) {
      if (!u.followedAt) continue;
      const day = jstDay(new Date(u.followedAt).getTime());
      if (day >= list.at(-1)) { line[day] = (line[day] || 0) + 1; lineTotal++; if (u.blocked) blocked++; }
    }
  } catch (e) { console.error('funnel line', String(e).slice(0, 200)); }
  return { days, lineFollows: { total: lineTotal, blockedSince: blocked, perDay: Object.fromEntries(Object.entries(line).sort()) }, visitors: Object.keys(byV).length, firstEventAt: rows.find((r) => r.e) ? new Date(rows.find((r) => r.e).t).toISOString() : null,
    perDay: Object.fromEntries(Object.entries(perDay).sort()), referrers: sortObj(ref),
    pages: Object.fromEntries(Object.entries(lp).sort((a, b) => b[1].visitors - a[1].visitors)) };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    const u = new URL(req.url, 'https://x');
    const k = u.searchParams.get('k') || '';
    if (u.searchParams.get('funnel') && process.env.FUNNEL_KEY && k === process.env.FUNNEL_KEY) {
      const days = Math.min(60, Math.max(1, Number(u.searchParams.get('days')) || 30));
      try { return res.status(200).json(await funnel(days)); } catch (e) { return res.status(500).json({ error: String(e).slice(0, 200) }); }
    }
    return res.status(204).end();
  }
  if (req.method !== 'POST') return res.status(204).end();
  if (!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID)) return res.status(204).end();
  if (/bot|crawl|spider|preview|headless|lighthouse/i.test(req.headers['user-agent'] || '')) return res.status(204).end();
  let d = {};
  try { d = JSON.parse((await rawBody(req)).toString('utf8') || '{}'); } catch { return res.status(204).end(); }
  const now = Date.now();
  const rec = { t: now, p: cut(d.p, 120), r: cut(d.r, 80), u: cut(d.u, 60), d: d.d === 'm' ? 'm' : 'pc', v: cut(d.v, 24) };
  if (d.e && /^(s(25|50|75|100)|t(10|30|60)|c:[a-z]{2,10})$/.test(String(d.e))) rec.e = String(d.e);
  try {
    await lib().put(`pv/${jstDay(now)}/${now}-${Math.random().toString(36).slice(2, 8)}.json`, JSON.stringify(rec), {
      access: 'private', addRandomSuffix: false, contentType: 'application/json',
    });
  } catch (e) { console.error('track', String(e).slice(0, 200)); }
  res.status(204).end();
};
