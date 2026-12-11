/** 12/16 家紋×家系図セミナー（経営者向け・個人向けの2回）。
 *  LPのボタンから「セミナー参加（経営者）」「セミナー参加（個人）」とLINEで送ってもらい、ここで受け付ける。
 *  ZoomのURLは Vercel の環境変数 SEMINAR_URL_KEIEI / SEMINAR_URL_SPI に入れると、リマインドに自動で入る。 */
const { reply, notifyAdmin } = require('./_lib');

/** どのLPから申し込んだか（LPのボタンが送る文の最後の記号で見分ける） */
const FROM = { '①': 'スピ①ルーツ（/enishi/）', '②': 'スピ②ご先祖（/senzo/）', '③': 'スピ③セミナー（/yoru/）', '④': '経営者向けLP（トップ・/keiei/）', '⑤': '経営者向けLP（/tokubetsu/）' };

async function displayName(userId) {
  try {
    const r = await fetch(`https://api.line.me/v2/bot/profile/${userId}`, { headers: { Authorization: `Bearer ${process.env.LINE_CHANNEL_ACCESS_TOKEN}` } });
    if (r.ok) return (await r.json()).displayName || '';
  } catch {}
  return '';
}
const store = require('./_store');

const SEMINARS = {
  keiei: { title: '経営者のための家紋×家系図講座', when: '12月16日（水）20:00〜21:00', date: '2026-12-16', env: 'SEMINAR_URL_KEIEI', gift: '想いを残す承継シート', giftPath: '/tokuten/shoukei/' },
  spi: { title: '150年前のご先祖さまに会いにいく夜', when: '12月16日（水）21:30〜22:30', date: '2026-12-16', env: 'SEMINAR_URL_SPI', gift: '家族の聞き取りシート', giftPath: '/tokuten/kikitori/' },
};

const zoomUrl = (k) => process.env[SEMINARS[k].env] || '';

/** 「セミナー参加」系のメッセージなら受け付けて true を返す */
async function handleSeminar(ev, userId, t) {
  if (!/^セミナー(に)?参加/.test(t)) return false;
  const k = /経営者/.test(t) ? 'keiei' : /個人|ご家族|スピ|ご先祖/.test(t) ? 'spi' : null;
  if (!k) {
    await reply(ev.replyToken, [{ type: 'text', text: 'セミナーへのご参加ありがとうございます。\nどちらの回に参加されますか？', quickReply: { items: [
      { type: 'action', action: { type: 'message', label: '経営者の方の回 20:00〜', text: 'セミナー参加（経営者）' } },
      { type: 'action', action: { type: 'message', label: '個人の方の回 21:30〜', text: 'セミナー参加（個人）' } },
    ] } }]);
    return true;
  }
  const s = SEMINARS[k];
  const mark = (t.match(/[①②③④⑤]/) || [])[0];
  const from = mark ? FROM[mark] : 'LINEで直接';
  const name = await displayName(userId);
  const cur = await store.getUser(userId);
  await store.saveUser(userId, { seminar: k, seminarAt: new Date().toISOString(), seminarFrom: from, ...(name ? { name } : {}), ...(cur && cur.seg ? {} : { seg: k, segAt: new Date().toISOString(), step: 0 }) });
  await reply(ev.replyToken, [{
    type: 'text',
    text: `お申込みありがとうございます！\n受付が完了しました。\n\n■ ${s.title}\n■ ${s.when}\n■ Zoom・参加無料・カメラオフでもOK\n\n当日、あなたの家の家紋をご紹介します。\nよろしければ、このLINEに「苗字」を送ってください。\n\n参加URLは、前日と当日にこのLINEでお送りします。\n参加特典の「${s.gift}」は、終了後にこのLINEでお届けします。`,
  }]);
  await notifyAdmin(`【セミナー申込み】${s.title}\n${name ? name + ' さん' : 'お名前不明'}／${from}`);
  return true;
}

/** つっちーさん用：回ごと・LPごとの申込み人数と、お名前の一覧 */
async function seminarReport() {
  const users = (await store.listUsers()).filter((u) => u.seminar && SEMINARS[u.seminar]);
  for (const u of users) if (!u.name) { u.name = await displayName(u.userId); if (u.name) await store.saveUser(u.userId, { name: u.name }); }
  const out = ['【12/16 セミナー申込み】'];
  for (const k of ['keiei', 'spi']) {
    const list = users.filter((u) => u.seminar === k).sort((a, b) => String(a.seminarAt).localeCompare(String(b.seminarAt)));
    out.push('', `■ ${SEMINARS[k].title}（${SEMINARS[k].when.replace('12月16日（水）', '')}）　${list.length}人`);
    const by = {};
    for (const u of list) { const f = u.seminarFrom || 'LINEで直接・記録前'; by[f] = (by[f] || 0) + 1; }
    for (const [f, n] of Object.entries(by)) out.push(`・${f}から ${n}人`);
    if (list.length) out.push('お名前：' + list.map((u) => (u.name || '名前不明') + (u.blocked ? '（ブロック）' : '')).join('、'));
  }
  return out.join('\n');
}

module.exports = { SEMINARS, zoomUrl, handleSeminar, seminarReport };
