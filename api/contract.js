const crypto = require('crypto');
const { SITE, PLANS, rawBody, push, notifyAdmin } = require('./_lib');
const CO = require('./_company');
const { invoiceUrl, NET, DESC } = require('./invoice');

/** 家系図作成の契約書（電子契約）。
 *  申込みのあとに、署名つきのリンクでお客さまに渡す。開くと、お名前・住所・プラン・金額が入った契約書が出る。
 *  お客さまがお名前を入力して「同意して契約する」を押すと契約成立。そのあとに、カードの決済ページか請求書が出る。
 *  中身はリンクに入っていて、署名が合わないと表示しない（金額や宛名を書きかえられないように）。 */

const hmac = (k, s) => crypto.createHmac('sha256', process.env.APP_SECRET || '').update(k + ':' + s).digest('hex').slice(0, 24);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const unb64 = (s) => { try { return JSON.parse(Buffer.from(s, 'base64url').toString('utf8')); } catch { return null; } };
const okSig = (k, d, s) => !!(d && s && s.length === 24 && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(hmac(k, d))));
const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const yen = (n) => n.toLocaleString('ja-JP');
const norm = (s) => String(s || '').replace(/[\s\u3000]/g, '');
function jst(t, withTime) {
  const x = new Date(t + 9 * 3600e3);
  const d = `${x.getUTCFullYear()}年${x.getUTCMonth() + 1}月${x.getUTCDate()}日`;
  return withTime ? `${d} ${String(x.getUTCHours()).padStart(2, '0')}:${String(x.getUTCMinutes()).padStart(2, '0')}` : d;
}

/** 申込みのときに呼ぶ。契約書のリンクを作る */
function contractUrl(o) {
  const d = b64({
    no: o.no, plan: o.plan, pay: o.pay, r: o.ref || '', em: o.email || '',
    n: o.name || '', k: o.kana || '', co: o.company || '', ti: o.title || '',
    z: o.zip || '', ad: o.address || '', ph: o.phone || '', at: Date.now(),
  });
  return `${SITE}/api/contract?d=${d}&s=${hmac('ct', d)}`;
}
const signedUrl = (a) => { const d = b64(a); return `${SITE}/api/contract?a=${d}&s=${hmac('ca', d)}`; };

function payLink(c) {
  const u = new URL(PLANS[c.plan].link);
  u.searchParams.set('client_reference_id', c.r || c.no);
  if (c.em) u.searchParams.set('prefilled_email', c.em);
  return u.toString();
}

/** 条文。お客さまごとに中身（プラン・金額）が変わるところだけ差しこむ */
function articles(c) {
  const p = PLANS[c.plan], net = NET[c.plan], tax = Math.round(net * 0.1);
  const payText = c.pay === 'card'
    ? 'クレジットカード決済（乙が案内する決済ページから支払う）'
    : '銀行振込（乙が発行する請求書に記載の口座へ振り込む。振込手数料は甲の負担とする）';
  return [
    ['目的', `甲は乙に対し、甲の家系に関する戸籍の調査および家系図の作成（以下「本業務」という）を委託し、乙はこれを受託する。`],
    ['業務の内容', `本業務の内容は、次のとおりとする。<br>プラン：${esc(p.name)}<br>内容：${esc(DESC[c.plan])}`],
    ['戸籍の取得', `1. 乙は、甲から受け取る委任状に基づき、甲の代理人として、本業務に必要な戸籍・除籍・改製原戸籍等を市区町村に請求する。<br>2. 甲は、乙が案内する方法で、委任状その他本業務に必要な書類を乙に提出する。`],
    ['料金と支払い', `1. 本業務の料金は、${yen(net)}円（税別）、消費税${yen(tax)}円、合計${yen(net + tax)}円（税込）とする。<br>2. 支払方法は、${payText}とする。<br>3. 甲は、本契約の成立日から7日以内に、料金の全額を支払う。<br>4. 戸籍の取得にかかる市区町村の手数料・郵送費などの実費は、料金に含まず、甲の負担とする。乙が立て替えた場合は、乙の精算書に基づき甲が支払う。`],
    ['着手', `乙は、料金の入金を確認したのち、甲に委任状を送付し、本業務に着手する。`],
    ['調査結果', `1. 戸籍は、保存期間の経過・廃棄・災害による焼失などにより、取得できない場合がある。乙は、遡ることのできる代数や、判明する人物・情報の量を保証しない。<br>2. 前項により、目安とする代数に届かなかった場合でも、料金の減額・返金は行わない。`],
    ['納期', `納品の目安は、入金確認から、エントリープランは1〜2ヶ月、スタンダードプランは2〜3ヶ月、継承プラン・家系図アートプランは3〜4ヶ月とする。ただし、市区町村の対応や書類の提出時期により前後する場合がある。`],
    ['キャンセル・返金', `1. 本業務はお客さまごとのオーダーメイドの調査・制作であるため、本契約の成立後は、甲の都合による解約・キャンセルはできず、乙は受け取った料金を返金しない。<br>2. 前項の定めは、料金が未払いの場合にも適用し、甲は第4条の料金を支払う。<br>3. 乙の責めに帰すべき事由により本業務を提供できなくなった場合は、乙は受け取った料金の全額を返金する。`],
    ['納品物の権利', `1. 納品物（家系図・解説書など）の所有権は、料金の支払いが完了した時点で甲に移る。<br>2. 家系図のデザイン・書式・解説の作り方などに関する著作権その他の権利は乙に残る。甲は、納品物を私的に利用し、家族・親族と共有することができる。<br>3. 乙は、甲の承諾なく、甲や甲の家族が特定できる形で、納品物を実績として公開しない。`],
    ['個人情報', `乙は、本業務で知った甲および甲の親族の個人情報を、本業務のためだけに利用し、法令に基づく場合を除き第三者に提供しない。ただし、本業務に必要な範囲で、守秘義務を負う提携先（行政書士・制作協力者など）に取り扱いを委託することがある。`],
    ['損害賠償', `乙が本業務に関して甲に損害を与えた場合、乙の賠償額は、故意または重大な過失がある場合を除き、甲から受け取った料金の額を上限とする。`],
    ['反社会的勢力の排除', `甲および乙は、自らが暴力団その他の反社会的勢力ではなく、これらと関係を持たないことを表明する。相手方がこれに違反した場合、他方は催告なく本契約を解除できる。`],
    ['契約の成立', `本契約は、甲が乙のウェブページ上で本契約書の内容を確認し、氏名を入力して「同意して契約する」を押した時点で成立する。乙は、その日時・入力された氏名・本契約書の記録番号を保存する。`],
    ['協議・管轄', `1. 本契約に定めのない事項は、甲乙が誠実に協議して決める。<br>2. 本契約に関する紛争は、東京地方裁判所を第一審の専属的合意管轄裁判所とする。`],
  ];
}

const digest = (c) => crypto.createHash('sha256').update(JSON.stringify([c.no, c.plan, c.pay, c.n, c.ad, articles(c)])).digest('hex').slice(0, 16).toUpperCase();

function sheet(c, a) {
  const arts = articles(c).map(([t, b], i) => `<h3>第${i + 1}条（${t}）</h3><p>${b}</p>`).join('');
  const kou = `${c.co ? esc(c.co) + '<br>' + (c.ti ? esc(c.ti) + '　' : '') : ''}${esc(c.n)}${c.k ? `（${esc(c.k)}）` : ''}<br><small>〒${esc(c.z)} ${esc(c.ad)}</small>`;
  const sign = a
    ? `<div class="sign done"><b>電子署名済み</b><br>甲の入力した氏名：${esc(a.sn)}<br>同意日時：${jst(a.aa, true)}（日本時間）<br>記録番号：${esc(a.h)}</div>`
    : `<div class="sign">甲が下の欄で氏名を入力し、同意したときに契約が成立します。</div>`;
  return `<div class="sheet">
<h1>家系図作成業務委託契約書</h1>
<p class="meta">申込番号：${esc(c.no)}<br>${a ? '契約日：' + jst(a.aa) : '作成日：' + jst(c.at)}</p>
<p>${esc(c.co || c.n)}（以下「甲」という）と、${CO.NAME}（以下「乙」という）は、家系図の作成について、次のとおり契約を結ぶ。</p>
${arts}
<div class="parties">
 <div><span>甲（委託者）</span><p>${kou}</p></div>
 <div><span>乙（受託者）</span><p>${CO.NAME}（${CO.BRAND}）<br>${CO.REP_TITLE}　${CO.REP}<br><small>〒${CO.ZIP} ${CO.ADDRESS}</small></p></div>
</div>
${sign}
</div>`;
}

const CSS = `@page{size:A4;margin:14mm}
body{margin:0;background:#E9E6DF;font-family:"Noto Sans JP",sans-serif;color:#1C2340;font-size:14px;line-height:1.85}
.sheet{background:#fff;max-width:760px;margin:16px auto;box-sizing:border-box;padding:40px 44px;box-shadow:0 2px 12px rgba(0,0,0,.12)}
h1{font-family:"Noto Serif JP",serif;text-align:center;font-size:22px;letter-spacing:.15em;margin:0 0 18px;border-bottom:2px solid #AD8A3F;padding-bottom:12px}
.meta{text-align:right;font-size:12.5px;margin:0 0 14px}
h3{font-size:14px;margin:18px 0 4px;color:#8A6D2E}h3+p{margin:0}
.parties{display:flex;gap:16px;margin-top:26px;flex-wrap:wrap}.parties>div{flex:1;min-width:240px;border:1px solid #CBBF9F;padding:12px 14px}
.parties span{font-size:12px;color:#8A6D2E;font-weight:700}.parties p{margin:4px 0 0}
.sign{margin-top:16px;border:1px dashed #CBBF9F;padding:12px 14px;font-size:13px;color:#4A4F63}.sign.done{border:2px solid #1C2340;color:#1C2340}
.panel{max-width:760px;margin:0 auto 40px;background:#1C2340;color:#fff;padding:24px 26px;box-sizing:border-box}
.panel h2{margin:0 0 10px;font-size:18px;color:#D9BE7A}.panel label{display:block;margin:10px 0}
.panel input[type=text]{width:100%;box-sizing:border-box;padding:12px;font-size:16px;border:0;margin-top:6px}
.panel button,.panel a.btn{display:block;width:100%;box-sizing:border-box;text-align:center;margin-top:14px;padding:15px;border:0;background:#AD8A3F;color:#fff;font-size:16px;font-weight:700;letter-spacing:.08em;text-decoration:none;cursor:pointer}
.panel a.btn.sub{background:transparent;border:1px solid #D9BE7A;color:#D9BE7A}
.panel .err{color:#FFB4A8;font-size:13px;min-height:1em}.warn{background:rgba(217,190,122,.15);padding:10px 12px;font-size:13px}
.bar{text-align:center;margin:16px}.bar button{background:#1C2340;color:#fff;border:0;padding:12px 24px;font-size:14px;font-weight:700;cursor:pointer}
@media (max-width:600px){.sheet{padding:24px 18px;margin:0}body{font-size:13.5px}}
@media print{body{background:#fff}.sheet{box-shadow:none;margin:0;padding:0;max-width:none}.bar,.panel{display:none}}`;

function page(title, body) {
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${title}｜${CO.BRAND}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700&family=Noto+Serif+JP:wght@600;700&display=swap">
<style>${CSS}</style></head><body>${body}</body></html>`;
}

function agreePanel(d, s, c) {
  const payWord = c.pay === 'card' ? 'カードの決済ページ' : '請求書';
  return `<div class="panel" id="panel">
<h2>契約書の内容をご確認ください</h2>
<p class="warn">本契約の成立後は、お客さまのご都合によるキャンセル・返金はできません（第8条）。戸籍の残り具合により、遡れる代数は保証できません（第6条）。</p>
<label><input type="checkbox" id="ok"> 契約書の内容を確認し、同意します</label>
<label>お名前（フルネーム）を入力してください（電子署名）<input type="text" id="nm" placeholder="${esc(c.n)}" autocomplete="name"></label>
<div class="err" id="err"></div>
<button id="go">同意して契約する</button>
<p style="font-size:12px;margin:10px 0 0;color:#C9CCD8">同意すると、その場で${payWord}が表示されます。お支払いは契約日から7日以内にお願いします。</p>
</div>
<script>
document.getElementById('go').onclick=async function(){var e=document.getElementById('err');e.textContent='';
if(!document.getElementById('ok').checked){e.textContent='「同意します」にチェックを入れてください。';return}
var n=document.getElementById('nm').value.trim();if(!n){e.textContent='お名前を入力してください。';return}
this.disabled=true;this.textContent='送信しています…';
try{var r=await fetch('/api/contract',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({d:${JSON.stringify(d)},s:${JSON.stringify(s)},name:n,agree:true})});var j=await r.json();if(!r.ok)throw new Error(j.error||'送信できませんでした。');
var h='<h2>ご契約ありがとうございました</h2><p>契約が成立しました。契約書の控えは、下のボタンからいつでも開けます（PDFで保存できます）。</p>';
if(j.payUrl)h+='<a class="btn" href="'+j.payUrl+'">カードでお支払いへ進む</a>';
if(j.invUrl)h+='<a class="btn" href="'+j.invUrl+'" target="_blank" rel="noopener">請求書を開く</a>';
h+='<a class="btn sub" href="'+j.signedUrl+'" target="_blank" rel="noopener">契約書の控えを開く</a><p style="font-size:12px;margin:12px 0 0;color:#C9CCD8">お支払いは契約日から7日以内にお願いします。お支払いが確認できしだい、委任状をお送りします。</p>';
document.getElementById('panel').innerHTML=h;scrollTo({top:document.body.scrollHeight,behavior:'smooth'});
}catch(x){e.textContent=x.message;this.disabled=false;this.textContent='同意して契約する'}};
</script>`;
}

async function saveRecord(a) {
  if (!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID)) return;
  try {
    await require('@vercel/blob').put(`contracts/${a.no}-${a.aa}.json`, JSON.stringify(a), {
      access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json',
    });
  } catch (e) { console.error('contract save', String(e).slice(0, 200)); }
}

module.exports = async (req, res) => {
  const html = (code, body) => { res.statusCode = code; res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Cache-Control', 'private, no-store'); res.end(body); };
  const bad = () => html(404, page('契約書', '<div class="sheet"><p>この契約書は表示できません。お手数ですが、公式LINEでお問い合わせください。</p></div>'));

  if (req.method === 'POST') {
    let b;
    try { b = JSON.parse((await rawBody(req)).toString('utf8')); } catch { return res.status(400).json({ error: '送信内容を読み取れませんでした。' }); }
    if (!okSig('ct', b.d, b.s)) return res.status(400).json({ error: 'この契約書は無効です。公式LINEでお問い合わせください。' });
    const c = unb64(b.d);
    if (!c || !NET[c.plan]) return res.status(400).json({ error: 'この契約書は無効です。' });
    if (!b.agree) return res.status(400).json({ error: '「同意します」にチェックを入れてください。' });
    const sn = String(b.name || '').trim().slice(0, 60);
    if (!sn) return res.status(400).json({ error: 'お名前を入力してください。' });
    if (norm(sn) !== norm(c.n)) return res.status(400).json({ error: `お申込みのときのお名前（${c.n}）と同じように入力してください。` });

    const aa = Date.now();
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const a = { ...c, sn, aa, h: digest(c) };
    const sUrl = signedUrl(a);
    const payUrl = c.pay === 'card' ? payLink(c) : null;
    const invUrl = c.pay === 'card' ? null : invoiceUrl({ no: c.no, plan: c.plan, company: c.co, title: c.ti, name: c.n });

    await saveRecord({ ...a, ip, ua: String(req.headers['user-agent'] || '').slice(0, 200) });
    await notifyAdmin(`【契約が成立しました】申込番号 ${c.no}\n${c.co ? c.co + '／' : ''}${c.n} さま\n${PLANS[c.plan].name}／${c.pay === 'card' ? 'カード' : '銀行振込'}\n同意日時：${jst(aa, true)}\n記録番号：${a.h}\n\n▼契約書（控え）：${sUrl}${invUrl ? '\n\n▼お送りした請求書：' + invUrl : ''}`);
    if (/^U[0-9a-f]{32}$/.test(c.r)) {
      const actions = [payUrl ? { type: 'uri', label: 'カードでお支払いへ進む', uri: payUrl } : { type: 'uri', label: '請求書を開く', uri: invUrl }, { type: 'uri', label: '契約書の控えを開く', uri: sUrl }];
      await push(c.r, [{ type: 'template', altText: 'ご契約ありがとうございました', template: { type: 'buttons', text: 'ご契約ありがとうございました。お支払いは契約日から7日以内にお願いします。お支払いが確認できしだい、委任状をお送りします。', actions } }]);
    }
    return res.status(200).json({ ok: true, signedUrl: sUrl, payUrl, invUrl });
  }

  const u = new URL(req.url, SITE);
  const s = u.searchParams.get('s') || '';
  const ad = u.searchParams.get('a');
  if (ad) {
    if (!okSig('ca', ad, s)) return bad();
    const a = unb64(ad);
    if (!a || !NET[a.plan]) return bad();
    return html(200, page('家系図作成業務委託契約書（控え）', `<div class="bar"><button onclick="print()">PDFで保存・印刷する</button></div>${sheet(a, a)}`));
  }
  const d = u.searchParams.get('d') || '';
  if (!okSig('ct', d, s)) return bad();
  const c = unb64(d);
  if (!c || !NET[c.plan]) return bad();
  return html(200, page('家系図作成業務委託契約書', sheet(c, null) + agreePanel(d, s, c)));
};
module.exports.contractUrl = contractUrl;
