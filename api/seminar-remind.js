/** セミナーのリマインド。毎日12時（日本時間）に呼ばれ、前日・当日はリマインド、翌日は参加特典を申込者にLINEで送る。 */
const { push, notifyAdmin, SITE } = require('./_lib');
const store = require('./_store');
const { SEMINARS, zoomUrl } = require('./_seminar');

const jstDate = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);

module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).send('unauthorized');
  if (!store.enabled()) return res.status(200).json({ ok: false, reason: 'store not connected' });

  const today = jstDate(Date.now());
  const tomorrow = jstDate(Date.now() + 864e5);
  const yesterday = jstDate(Date.now() - 864e5);
  const users = await store.listUsers();
  let sent = 0;
  const missingUrl = new Set();
  for (const u of users) {
    const s = u.seminar && SEMINARS[u.seminar];
    if (!s || u.blocked) continue;
    // 翌日：参加特典をお届け
    if (s.date === yesterday && !u.giftSent) {
      const r = await push(u.userId, [{ type: 'template', altText: `参加特典「${s.gift}」`, template: { type: 'buttons', text: `昨日はセミナーへのお申込み、ありがとうございました。\n参加特典「${s.gift}」をお届けします。`.slice(0, 160), actions: [{ type: 'uri', label: 'シートを開く', uri: SITE + s.giftPath }] } }]);
      if (r && r.ok) { await store.saveUser(u.userId, { giftSent: new Date().toISOString() }); sent++; }
      continue;
    }
    const isToday = s.date === today, isEve = s.date === tomorrow;
    const flag = isToday ? 'remindDay' : isEve ? 'remindEve' : null;
    if (!flag || u[flag]) continue;
    const url = zoomUrl(u.seminar);
    if (!url) missingUrl.add(s.title);
    const head = isToday ? '【本日開催】' : '【明日開催】';
    const text = `${head}${s.title}\n\n${s.when}\nZoom・カメラオフでもOKです。\n\n▼ 参加URL\n${url || '（開始前にこのLINEでお送りします）'}\n\nあなたの家の家紋を当日ご紹介します。まだの方は、このLINEに「苗字」を送ってくださいね。`;
    const r = await push(u.userId, [{ type: 'text', text }]);
    if (r && r.ok) { await store.saveUser(u.userId, { [flag]: new Date().toISOString() }); sent++; }
  }
  if (missingUrl.size) await notifyAdmin(`【セミナー】ZoomのURLが未設定です：${[...missingUrl].join('、')}\nURLを教えてもらえれば、リマインドに入れます。`);
  res.status(200).json({ ok: true, today, sent });
};
