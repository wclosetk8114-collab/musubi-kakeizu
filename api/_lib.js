const crypto = require('crypto');

const SITE = 'https://musubi-kakeizu.vercel.app';
const LINE_ID = '@051jipos';
const LINE_ADD = 'https://lin.ee/xJ1k4d9';
const TIMEREX = 'https://timerex.net/s/w.closet.k8114_1f8a/95f54795';
const PLANS = {
  hajimari: { name: 'はじまりプラン',               price: '69,800円（税別・税込76,780円）',   link: 'https://buy.stripe.com/6oUbJ1gJV05P0p07bu6g80q' },
  hikitoki: { name: 'ひもときプラン',               price: '98,000円（税別・税込107,800円）',  link: 'https://buy.stripe.com/28E4gz65h19Tb3E9jC6g80r' },
  tsumugi:  { name: 'つむぎプラン',                 price: '198,000円（税別・税込217,800円）', link: 'https://buy.stripe.com/7sY7sLalx6ud6No9jC6g80s' },
  entry:    { name: 'エントリープラン',             price: '150,000円（税別・税込165,000円）', link: 'https://buy.stripe.com/bJe6oH79l19T4Fg0N66g80e' },
  standard: { name: 'スタンダードプラン',           price: '398,000円（税別・税込437,800円）', link: 'https://buy.stripe.com/7sYcN59htbOxdbManG6g80f' },
  heritage: { name: '継承プラン',                    price: '500,000円（税別・税込550,000円）', link: 'https://buy.stripe.com/3cIaEX8dp5q9c7IbrK6g80h' },
  monitor:  { name: 'スタンダードプラン（モニター）', price: '300,000円（税別・税込330,000円）', link: 'https://buy.stripe.com/28E00jgJVaKtdbMeDW6g80g' },
  // 特別価格（半額）。特別ページ /tokubetsu/ と /apply/tokubetsu/ からだけ選べる。表には出さない
  standard_half: { name: 'スタンダードプラン（特別価格）', price: '199,000円（税別・税込218,900円）', link: 'https://buy.stripe.com/aFacN5fFRcSBgnY53m6g80S' },
  heritage_half: { name: '継承プラン（特別価格）',         price: '250,000円（税別・税込275,000円）', link: 'https://buy.stripe.com/28EeVdbpB8Cl9ZAeDW6g80T' },
  // オプション：家系図アート（畳一枚分の和紙に筆で直筆・額装・解説つき）。継承プランと税込額が同じなので、通知は決済リンクIDで見分ける
  art: { name: '家系図アート（オプション）', price: '500,000円（税別・税込550,000円）', link: 'https://buy.stripe.com/28EeVd0KX5q94Fg2Ve6g80W', plink: 'plink_1UjVflGV1dNJ9MiqYmJQE7Fq' },
};

async function rawBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(typeof c === 'string' ? Buffer.from(c) : c);
  return Buffer.concat(chunks);
}

function safeEq(a, b) {
  const x = Buffer.from(a || ''), y = Buffer.from(b || '');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function sign(userId) {
  return crypto.createHmac('sha256', process.env.APP_SECRET || '').update(userId).digest('hex').slice(0, 24);
}
function makeToken(userId) { return `${userId}.${sign(userId)}`; }
function readToken(t) {
  const [u, s] = String(t || '').split('.');
  if (!u || !/^U[0-9a-f]{32}$/.test(u)) return null;
  return safeEq(s, sign(u)) ? u : null;
}

async function lineCall(path, body) {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) { console.warn('LINE token not set'); return { ok: false }; }
  const r = await fetch(`https://api.line.me/v2/bot/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  if (!r.ok) console.error('LINE API', path, r.status, await r.text());
  return r;
}
const reply = (replyToken, messages) => lineCall('message/reply', { replyToken, messages });
const push = (to, messages) => to ? lineCall('message/push', { to, messages }) : Promise.resolve();
const notifyAdmin = (text) => push(process.env.ADMIN_LINE_USER_ID, [{ type: 'text', text: text.slice(0, 4900) }]);

/** 申込番号。M- のあとの1文字目にプランと支払い方法、最後の1文字に確かめ用の文字を入れる。
 *  お客さまが番号だけをLINEに打ってきても、どのプラン・どの払い方かがわかる。 */
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// 並びを変えると、発行済みの申込番号が読めなくなる。足すときは必ず末尾に
const PLAN_KEYS = ['hajimari', 'hikitoki', 'tsumugi', 'entry', 'standard', 'heritage', 'monitor', 'standard_half', 'heritage_half', 'art'];
function codeCheck(body) { return ABC[crypto.createHmac('sha256', process.env.APP_SECRET || '').update('code:' + body).digest()[0] % ABC.length]; }
function makeCode(planKey, invoice) {
  const i = PLAN_KEYS.indexOf(planKey);
  const head = i < 0 ? ABC[31] : ABC[i * 2 + (invoice ? 1 : 0)];
  const body = head + Array.from(crypto.randomBytes(4), (b) => ABC[b % ABC.length]).join('');
  return 'M-' + body + codeCheck(body);
}
function readCode(code) {
  const c = String(code || '').toUpperCase().replace(/^M-/, '');
  if (!/^[A-Z0-9]{6}$/.test(c) || codeCheck(c.slice(0, 5)) !== c[5]) return null;
  const i = ABC.indexOf(c[0]);
  if (i < 0 || i >= PLAN_KEYS.length * 2) return null;
  return { plan: PLAN_KEYS[i >> 1], invoice: !!(i & 1) };
}

const ININJO = `${SITE}/ininjo/`;

/** 特別価格（半額）の受付期限。2026年12月31日 23:59（日本時間）まで。過ぎると申込み・LINEの案内から自動で消える */
const HALF_UNTIL = Date.parse('2027-01-01T00:00:00+09:00');
const halfActive = () => Date.now() < HALF_UNTIL;

module.exports = { HALF_UNTIL, halfActive, makeCode, readCode, LINE_ID, LINE_ADD, SITE, ININJO, TIMEREX, PLANS, rawBody, safeEq, makeToken, readToken, reply, push, notifyAdmin };
