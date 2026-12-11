/** 12/16 家紋×家系図セミナー（経営者向け・個人向けの2回）。
 *  LPのボタンから「セミナー参加（経営者）」「セミナー参加（個人）」とLINEで送ってもらい、ここで受け付ける。
 *  ZoomのURLは Vercel の環境変数 SEMINAR_URL_KEIEI / SEMINAR_URL_SPI に入れると、リマインドに自動で入る。 */
const { reply, notifyAdmin } = require('./_lib');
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
  const cur = await store.getUser(userId);
  await store.saveUser(userId, { seminar: k, seminarAt: new Date().toISOString(), ...(cur && cur.seg ? {} : { seg: k, segAt: new Date().toISOString(), step: 0 }) });
  await reply(ev.replyToken, [{
    type: 'text',
    text: `お申込みありがとうございます！\n受付が完了しました。\n\n■ ${s.title}\n■ ${s.when}\n■ Zoom・参加無料・カメラオフでもOK\n\n当日、あなたの家の家紋をご紹介します。\nよろしければ、このLINEに「苗字」を送ってください。\n\n参加URLは、前日と当日にこのLINEでお送りします。\n参加特典の「${s.gift}」は、終了後にこのLINEでお届けします。`,
  }]);
  await notifyAdmin(`【セミナー申込み】${s.title}\nLINEのID：${userId}`);
  return true;
}

module.exports = { SEMINARS, zoomUrl, handleSeminar };
