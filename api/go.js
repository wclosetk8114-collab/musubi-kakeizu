/** ステップ配信の「相談日を選ぶ」ボタンの行き先。
 *  押した人を記録してから、予約ページ（TimeRex）へ移動する。
 *  押した人には、そのあとの教育メッセージを送らない（しつこくしない）。 */
const { readToken, TIMEREX } = require('./_lib');
const store = require('./_store');

module.exports = async (req, res) => {
  const t = new URL(req.url, 'https://x').searchParams.get('t');
  const userId = readToken(t);
  if (userId) {
    const u = await store.getUser(userId);
    if (u && !u.consultClickedAt) await store.saveUser(userId, { consultClickedAt: new Date().toISOString() });
  }
  res.statusCode = 302;
  res.setHeader('Location', TIMEREX);
  res.setHeader('Cache-Control', 'no-store');
  res.end();
};
