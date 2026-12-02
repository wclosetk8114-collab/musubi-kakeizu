/** 毎日1回（vercel.json の crons）呼ばれて、タイプ別のステップ配信を送る。
 *  Vercel が CRON_SECRET を Authorization ヘッダーに入れて呼ぶので、それ以外は断る。 */
const { push, notifyAdmin } = require('./_lib');
const store = require('./_store');
const { STEPS, askSegment } = require('./_steps');

const DAY = 864e5;

module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).send('unauthorized');
  if (!store.enabled()) return res.status(200).json({ ok: false, reason: 'store not connected' });

  const users = await store.listUsers();
  let sent = 0, asked = 0;
  for (const u of users) {
    if (u.blocked) continue;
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
    const r = await push(u.userId, steps[i].messages);
    if (r && r.ok) { await store.saveUser(u.userId, { step: i + 1, lastStepAt: new Date().toISOString() }); sent++; }
    else if (r && r.status === 429) { await notifyAdmin('【ステップ配信】LINEの月の送信数の上限に達したため、今日の配信を止めました。'); break; }
  }
  res.status(200).json({ ok: true, users: users.length, sent, asked });
};
