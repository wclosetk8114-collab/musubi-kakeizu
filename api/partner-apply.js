// 紹介パートナーLP（/partner/）の応募を受けて、その人専用の紹介リンクを返す。
// リンクは ?by=お名前 の形。LPと申込みフォームが紹介者名を覚え、申込み通知に「ご紹介」として出る。
const { SITE, notifyAdmin } = require('./_lib');

const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POSTのみです' });
  let d = req.body || {};
  if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { d = {}; } }
  if (d.website) return res.status(200).json({ ok: true }); // ボット対策（見えない欄）

  const name = clean(d.name, 30);
  const email = clean(d.email, 120);
  const tel = clean(d.tel, 30);
  const target = clean(d.target, 30);
  const note = clean(d.note, 500);
  if (!name) return res.status(400).json({ error: 'お名前を入れてください' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'メールアドレスを確認してください' });
  if (!d.agree) return res.status(400).json({ error: '紹介料の条件への同意が必要です' });

  const by = encodeURIComponent(name);
  const links = {
    keiei: `${SITE}/keiei/?by=${by}`,
    enishi: `${SITE}/enishi/?by=${by}`,
  };

  try {
    await notifyAdmin(
      `【紹介パートナーの応募（LPから）】\n${name}さん\nメール：${email}${tel ? `\n電話：${tel}` : ''}\n紹介できそうな方：${target || '未回答'}${note ? `\nひとこと：${note}` : ''}\n\n▼お渡しした専用リンク\n経営者向け：${links.keiei}\nスピ向け：${links.enishi}`
    );
  } catch (e) {
    console.error(e);
  }
  return res.status(200).json({ ok: true, name, links });
};
