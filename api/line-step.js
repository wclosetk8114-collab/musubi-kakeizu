/** 毎日1回（vercel.json の crons）呼ばれて、タイプ別のステップ配信を送る。
 *  Vercel が CRON_SECRET を Authorization ヘッダーに入れて呼ぶので、それ以外は断る。 */
const { push, notifyAdmin, makeToken, SITE } = require('./_lib');
const store = require('./_store');
const { STEPS, askSegment, TIMEREX } = require('./_steps');

const DAY = 864e5;

/** 予約ページへのリンクを「押した人がわかるリンク」に差し替え、
 *  最後の吹き出しに小さな「相談日を選ぶ」ボタンをつける */
function personalize(messages, userId) {
  const link = `${SITE}/api/go?t=${encodeURIComponent(makeToken(userId))}`;
  const out = JSON.parse(JSON.stringify(messages).split(JSON.stringify(TIMEREX).slice(1, -1)).join(link));
  out[out.length - 1].quickReply = { items: [{ type: 'action', action: { type: 'uri', label: '相談日を選ぶ', uri: link } }] };
  return out;
}

module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).send('unauthorized');
  if (!store.enabled()) return res.status(200).json({ ok: false, reason: 'store not connected' });

  const users = await store.listUsers();
  let sent = 0, asked = 0;
  for (const u of users) {
    if (u.blocked) continue;
    if (u.consultClickedAt) continue; // 予約ボタンを押した人には、もう教育メッセージを送らない
    // タイプ未回答のまま1日たった人に、1回だけもう一度聞く
    if (!u.seg) {
      if (!u.reasked && Date.now() - new Date(u.followedAt).getTime() >= DAY) {
        const r = await push(u.userId, [askSegment('昨日はご登録ありがとうございました。\n')]);
        if (r && r.ok) { await store.saveUser(u.userId, { reasked: true }); asked++; }
      }
      continue;
    }
    const steps = STEPS[u.seg] || [];
    const i = u.step || 0;
    if (i >= steps.length) continue;
    const days = (Date.now() - new Date(u.segAt || u.followedAt).getTime()) / DAY;
    if (days < steps[i].day) continue;
    const r = await push(u.userId, personalize(steps[i].messages, u.userId));
    if (r && r.ok) { await store.saveUser(u.userId, { step: i + 1, lastStepAt: new Date().toISOString() }); sent++; }
    else if (r && r.status === 429) { await notifyAdmin('【ステップ配信】LINEの月の送信数の上限に達したため、今日の配信を止めました。'); break; }
  }
  res.status(200).json({ ok: true, users: users.length, sent, asked });
};
