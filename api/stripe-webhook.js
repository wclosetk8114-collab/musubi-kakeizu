const crypto = require('crypto');
const { PLANS, ININJO, rawBody, safeEq, push, notifyAdmin } = require('./_lib');

function verify(body, header, secret) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')));
  if (!parts.t || !parts.v1) return false;
  if (Math.abs(Date.now() / 1000 - Number(parts.t)) > 600) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${parts.t}.${body.toString('utf8')}`).digest('hex');
  return header.split(',').some((p) => p.startsWith('v1=') && safeEq(p.slice(3), expected));
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).send('POST only');
  const body = await rawBody(req);
  if (!verify(body, req.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET)) return res.status(400).send('bad signature');
  const ev = JSON.parse(body.toString('utf8'));
  if (ev.type === 'checkout.session.completed') {
    const s = ev.data.object;
    const userId = s.client_reference_id;
    const name = (s.customer_details && s.customer_details.name) || '';
    const amount = (s.amount_total || 0).toLocaleString('ja-JP');
    // 金額からプランを当てる（通知を見ただけで、特別価格か通常か分かるように）
    const hit = Object.values(PLANS).find((p) => p.plink && p.plink === s.payment_link)
      || Object.values(PLANS).find((p) => !p.plink && p.price.includes(`税込${amount}円`));
    await notifyAdmin(`【お支払い完了】\n${name}さま　${amount}円（税込）${hit ? '\nプラン：' + hit.name : ''}\nメール：${(s.customer_details && s.customer_details.email) || ''}\n${/^M-/.test(userId || '') ? '申込番号：' + userId + '（LINEで番号が届くとつながります）' : 'LINE連携：' + (userId ? 'あり' : 'なし')}\n\n▼次は委任状の郵送です：${ININJO}`);
    if (userId && /^U[0-9a-f]{32}$/.test(userId)) {
      await push(userId, [{
        type: 'text',
        text: `${name ? name + 'さま\n' : ''}お支払いを確認しました。ありがとうございます。\n\n次は「委任状」です。\n戸籍の取り寄せを、結び 家系図に任せるための書類です。\n\n記入済みの委任状と返信用封筒を、ご登録のご住所へ郵送します。届きましたら、お名前を手書きでご署名いただき、返信用封筒でお送りください。\n\n戸籍の取り寄せは結び 家系図が代わりに行います。進み具合は、このLINEでお知らせします。`,
      }, {
        type: 'template',
        altText: 'ご自宅で印刷できる方へ',
        template: { type: 'buttons', text: 'ご自宅で印刷できる方は、こちらから印刷して送っていただくと、少し早く進みます。', actions: [{ type: 'uri', label: '委任状を印刷する', uri: ININJO }] },
      }]);
    }
  }
  res.status(200).json({ received: true });
};
