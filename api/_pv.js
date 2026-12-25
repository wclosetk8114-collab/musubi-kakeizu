/** アクセスの集計（/api/track が Vercel Blob に1件ずつ残した記録を、日ごと・LPごとにまとめる）。
 *  1日分のまとめは pvsum/<日付>.json に残し、2回目からはそれを読む（速くするため）。 */
let blob; const lib = () => blob || (blob = require('@vercel/blob'));

/** ページの呼び名。LPを増やしたらここに足す */
const PAGE = {
  '/': '経営者向けLP（トップ）', '/keiei/': '経営者向けLP（/keiei/）', '/tokubetsu/': '経営者向けLP（/tokubetsu/）',
  '/enishi/': 'スピ①ルーツ（/enishi/）', '/senzo/': 'スピ②ご先祖（/senzo/）', '/yoru/': 'スピ③セミナー（/yoru/）',
  '/hajimari/': '一般向けLP', '/kojin/': '一般向けLP（/kojin/）', '/partner/': 'パートナー募集',
  '/apply/': '申込フォーム（経営者）', '/apply/kojin/': '申込フォーム（一般）', '/media/': '記事一覧',
};
const LP_ORDER = ['経営者向けLP（トップ）', '経営者向けLP（/keiei/）', '経営者向けLP（/tokubetsu/）', 'スピ①ルーツ（/enishi/）', 'スピ②ご先祖（/senzo/）', 'スピ③セミナー（/yoru/）', '一般向けLP'];
const pageName = (p) => {
  p = (p || '/').split('?')[0].replace(/index\.html$/, '');
  if (!p.endsWith('/')) p += '/';
  return PAGE[p] || (p.startsWith('/media/') ? '記事 ' + p.replace('/media/', '').replace(/\/$/, '') : p.startsWith('/tokuten/') ? '特典 ' + p.replace('/tokuten/', '').replace(/\/$/, '') : p);
};
const jstDay = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);

async function readJson(pathname) {
  const g = await lib().get(pathname, { access: 'private', useCache: false });
  return g && g.stream ? JSON.parse(await new Response(g.stream).text()) : null;
}

/** 1日分の生の記録 */
async function readDay(day) {
  const out = []; let cursor;
  do {
    const r = await lib().list({ prefix: `pv/${day}/`, cursor, limit: 1000 });
    const got = await Promise.all(r.blobs.map((b) => readJson(b.pathname).catch(() => null)));
    for (const x of got) if (x) out.push(x);
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return out;
}

/** 1日分のまとめ：ページごとの { visitors: [訪問者ID], views: 表示回数 } */
function summarize(rows) {
  rows = rows.filter((r) => !r.e); // スクロール・クリックの記録は数えない
  const pages = {};
  for (const r of rows) {
    const n = pageName(r.p);
    const x = pages[n] || (pages[n] = { visitors: [], views: 0 });
    x.views++;
    const v = String(r.v || r.t);
    if (!x.visitors.includes(v)) x.visitors.push(v);
  }
  return { pages, all: [...new Set(rows.map((r) => String(r.v || r.t)))] };
}

async function getDaySummary(day) {
  const today = jstDay(Date.now());
  if (day < today) {
    try { const c = await readJson(`pvsum/${day}.json`); if (c) return c; } catch {}
  }
  const s = summarize(await readDay(day));
  if (day < today) {
    try { await lib().put(`pvsum/${day}.json`, JSON.stringify(s), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' }); } catch {}
  }
  return s;
}

/** 直近 n 日（今日を含む）の、LPごとの訪問者数・表示回数 */
async function lpCounts(nDays) {
  const days = [];
  for (let i = 0; i < nDays; i++) days.push(jstDay(Date.now() - i * 864e5));
  const sums = await Promise.all(days.map((d) => getDaySummary(d).catch(() => ({ pages: {}, all: [] }))));
  const res = {}; const allV = new Set();
  for (const s of sums) {
    for (const v of s.all || []) allV.add(v);
    for (const [name, x] of Object.entries(s.pages || {})) {
      const r = res[name] || (res[name] = { v: new Set(), views: 0 });
      x.visitors.forEach((v) => r.v.add(v)); r.views += x.views;
    }
  }
  return { pages: res, visitors: allV.size };
}

function formatCounts(title, c) {
  const lines = [`■ ${title}（全体 ${c.visitors}人）`];
  for (const name of LP_ORDER) { const r = c.pages[name]; lines.push(`${name}：${r ? r.v.size : 0}人／${r ? r.views : 0}回`); }
  return lines.join('\n');
}

module.exports = { pageName, jstDay, readDay, summarize, getDaySummary, lpCounts, formatCounts };
