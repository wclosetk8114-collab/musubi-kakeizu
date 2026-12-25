const crypto = require('crypto');
const { halfActive, readCode, PLANS, SITE, ININJO, TIMEREX, rawBody, safeEq, makeToken, reply, push, notifyAdmin } = require('./_lib');
const store = require('./_store');
const { askSegment, FIRST } = require('./_steps');
const { kamonMessages, KAMON_GUIDE, KAMON_GIFT } = require('./_kamon');
const { giftMenu, shindan, machiuke, kakun } = require('./_tokuten');
const { handleSeminar, seminarReport } = require('./_seminar');
const { lpCounts, formatCounts } = require('./_pv');

const quick = {
  items: [
    { type: 'action', action: { type: 'uri', label: '無料相談を予約', uri: TIMEREX } },
    { type: 'action', action: { type: 'message', label: 'お申込み', text: '申込み' } },
    { type: 'action', action: { type: 'message', label: '料金を見る', text: '料金' } },
    { type: 'action', action: { type: 'message', label: '家紋を調べる', text: '家紋を調べる' } },
    { type: 'action', action: { type: 'message', label: '登録特典', text: '登録特典' } },
    { type: 'action', action: { type: 'message', label: '委任状について', text: '委任状' } },
  ],
};

function applyMessage(userId) {
  const tk = makeToken(userId);
  return {
    type: 'template',
    altText: 'お申込みフォームはこちら',
    template: {
      type: 'buttons',
      title: 'お申込みフォーム',
      text: 'こちらからお申込みください（入力は約3分）。',
      actions: [
        { type: 'uri', label: 'お申込みフォームを開く', uri: `${SITE}/apply/${halfActive() ? 'tokubetsu/' : ''}?t=${tk}` }, // 12/31まではLINEからの申込みを特別価格フォームへ
      ],
    },
  };
}

/** LPから申し込んだ人が、LINEで申込番号を送ってきたとき。ここでLINEとつながる */
async function linkApplication(ev, userId, code, t) {
  const nm = (t.match(/お名前[:：]\s*(.+)/) || [])[1] || '';
  const info = readCode(code); // 番号だけ送られてきても、ここでプランと払い方がわかる
  const card = info ? !info.invoice : !/お支払い[:：]\s*銀行振込/.test(t);
  const key = (info && info.plan) || Object.keys(PLANS).sort((a, b) => PLANS[b].name.length - PLANS[a].name.length).find((k) => t.includes(PLANS[k].name));
  const plan = key && PLANS[key];
  const msgs = [{ type: 'text', text: `${nm ? nm.trim() + 'さま\n' : ''}LINEのご登録ありがとうございます。\nお申込み（申込番号 ${code}）とこのLINEがつながりました。\n\nこの先のご案内（お支払いの確認・委任状・進み具合）は、このLINEでお送りします。` }];
  const ct = (t.match(/https:\/\/\S+\/api\/contract\?\S+/) || [])[0];
  if (ct) {
    msgs.push({ type: 'template', altText: '契約書をご確認ください', template: { type: 'buttons', text: '最後に、契約書をご確認ください。同意いただくと、その場でお支払いのご案内（カードの決済ページ／請求書）が表示されます。', actions: [{ type: 'uri', label: '契約書を確認する', uri: ct }] } });
  } else if (plan && card) {
    const u = new URL(plan.link);
    u.searchParams.set('client_reference_id', userId);
    msgs.push({ type: 'template', altText: 'お支払いはこちら', template: { type: 'buttons', text: `${plan.name}\n${plan.price}\nまだお支払いがお済みでない方は、お申込みから1週間以内にこちらからお支払いください。`.slice(0, 160), actions: [{ type: 'uri', label: 'お支払いへ進む', uri: u.toString() }] } });
  } else if (!card) {
    const inv = (t.match(/https:\/\/\S+\/api\/invoice\?\S+/) || [])[0];
    if (inv) msgs.push({ type: 'template', altText: '請求書をお送りします', template: { type: 'buttons', text: '請求書をお送りします。お支払い期限は発行日から1週間です。お振込みが確認できしだい、委任状をお送りします。', actions: [{ type: 'uri', label: '請求書を開く', uri: inv }] } });
    else msgs.push({ type: 'text', text: '請求書を、このLINEで2営業日以内にお送りします。お振込みが確認できしだい、委任状をお送りします。' });
  }
  await reply(ev.replyToken, msgs);
  const todo = ct ? '' : !plan ? '\n\n⚠ プランがわからず、お支払いボタンは送れていません。お支払いが済んでいなければ、決済リンクをLINEで送ってください。'
    : (!card && !/api\/invoice/.test(t)) ? '\n\n⚠ 請求書のリンクはまだ送れていません。申込み通知の「▼お送りした請求書」のリンクを、このお客さまのLINEに送ってください。' : '';
  await notifyAdmin(`【LINEとつながりました】申込番号 ${code}\n${nm}${plan ? '／' + plan.name : ''}／${card ? 'カード' : '銀行振込'}\nLINEのID：${userId}${todo}`);
}

/** 個人（スピ）／経営者 を記録して、1通目を返す */
async function setSegment(ev, userId, seg) {
  const cur = await store.getUser(userId);
  const first = !(cur && cur.seg);
  // 初めて選んだときだけ、ステップ配信をこの日から数えはじめる
  await store.saveUser(userId, first ? { seg, segAt: new Date().toISOString(), step: 0 } : { seg });
  // 1通目のあとに、タイプ別の登録特典（診断＋待ち受け／家訓シート）を届ける
  await reply(ev.replyToken, [{ type: 'text', text: FIRST[seg] }, { ...giftMenu(seg), quickReply: quick }]);
}

/** つっちーさんが「集計」と送ったら、タイプ別の人数を返す */
async function replyStats(ev) {
  if (!store.enabled()) return reply(ev.replyToken, [{ type: 'text', text: '集計の保存先がまだつながっていません。' }]);
  const users = await store.listUsers();
  const since = (d) => users.filter((u) => Date.now() - new Date(u.segAt || u.followedAt).getTime() < d * 864e5);
  const count = (list, seg) => list.filter((u) => (seg ? u.seg === seg : !u.seg)).length;
  const line = (name, list) => `■ ${name}\n個人・ご家族：${count(list, 'spi')}人\n経営者：${count(list, 'keiei')}人\n未回答：${count(list)}人`;
  const blocked = users.filter((u) => u.blocked).length;
  return reply(ev.replyToken, [{ type: 'text', text: `【友だちの集計】\n\n${line('この7日', since(7))}\n\n${line('この30日', since(30))}\n\n${line('ぜんぶ', users)}\n\nブロック：${blocked}人\n※ 記録はこの仕組みを入れた日から` }]);
}

const PARTNER_INFO = 'パートナーへのご興味、ありがとうございます！\n結び 家系図のつっちーです。\n\n■ しくみ\n・あなた専用の紹介リンクを、知り合いに送るだけ\n・ご説明・ご相談・お申込みの手続きは、すべてつっちーが担当します\n・ご成約になったら、成約金額（税別）の30％をお渡しします（お客さまのお支払い完了後）\n\n■ パートナーの特典\n・あなた自身の家系図を、モニター価格でおつくりできます\n・登録・年会費は無料です\n\n▼ 専用リンクの受け取り方\nこのLINEに、次のように「パートナー：お名前（フルネーム）」と送ってください。\n\n例）パートナー：結び 花子\n\nすぐに、あなた専用の紹介リンクが届きます。';

/** 「パートナー：お名前」が届いたら、その人専用の紹介リンクを返す */
async function sendPartnerLinks(ev, userId, name) {
  const by = encodeURIComponent(name);
  if (store.enabled()) await store.saveUser(userId, { partner: name, partnerAt: new Date().toISOString() });
  await reply(ev.replyToken, [
    { type: 'text', text: `${name}さん、ご登録ありがとうございます！\nあなた専用の紹介リンクです。\n\n▼ 経営者の方に送るとき\n${SITE}/keiei/?by=${by}\n\n▼ ご家族・ご先祖さまに関心のある方に送るとき\n${SITE}/enishi/?by=${by}\n\nこのリンクから申し込まれると、自動で「${name}さんのご紹介」として記録されます。` },
    { type: 'text', text: '■ 送るときのひとこと例\n「戸籍をたどって、本格的な家系図をつくってくれるサービスがあるよ。ご先祖さまのことを知れて、すごくいいよ」\n\nご紹介いただいたあとの説明やご相談は、すべてつっちーが担当します。わからないことがあれば、いつでもこのLINEに送ってください。' },
  ]);
  return notifyAdmin(`【パートナー登録】${name}さん\nLINEのID：${userId}\n経営者向け：${SITE}/keiei/?by=${by}\nスピ向け：${SITE}/enishi/?by=${by}`);
}

const WHY_PRICE = '料金の前に、「なぜこの価格なのか」をお伝えさせてください。\n\n家系図は、名前を並べるだけの図ではありません。ご自身でやろうとすると何十時間もかかる作業を、まるごとお任せいただけます。\n\n① 数十通の戸籍を集める\nご先祖さまが暮らした土地ごとに、いくつもの役所へ請求します。一家系で数十通になることも珍しくありません。\n\n② 崩し字・旧字を読み解く\n明治・大正の戸籍は、筆で書かれた崩し字や旧字体。一枚ずつ読み解き、正確に書き起こします。\n\n③ 人と人をつなぎ合わせる\n婚姻・養子・分家・転籍。戸籍をたどって、誰と誰がつながるのかを確かめていきます。\n\n④ 一生残るかたちに仕上げる\n調べた内容を、家系図・解説書・解説セッションにまとめてお届けします。\n\nそして、古い戸籍は「消えていくもの」です。\n除籍簿の保存期間は2010年まで80年でした。150年に延びた今も、それ以前に処分されたものは戻りません。残っているうちに集めることが、家の記録を守るいちばん確かな方法です。\n\n一生に一度。ご先祖さまの名前に出会い、子や孫へ手渡すための家系図です。';

async function handle(ev) {
  const userId = ev.source && ev.source.userId;
  if (ev.type === 'follow') {
    const before = await store.getUser(userId);
    await store.saveUser(userId, before ? { blocked: false } : { followedAt: new Date().toISOString(), step: 0 });
    const welcome = {
      type: 'text',
      text: '友だち追加ありがとうございます。\n結び 家系図のつっちーです。\n\n一生に一度の家系図づくりを、ご相談からお届けまでこのLINEでお手伝いします。',
    };
    // タイプをまだ聞いていない人（ストアが使えないときも）には、選んでもらう
    // 登録特典（苗字を送ると家紋が届く）の案内をいっしょに出す
    // タイプを選んでもらうと、その人向けの特典メニューが1通で届く
    if (!store.enabled() || !(before && before.seg)) return reply(ev.replyToken, [welcome, askSegment('選んでいただくと、登録特典をお届けします。\n\n')]);
    return reply(ev.replyToken, [welcome, { ...giftMenu(before.seg), quickReply: quick }]);
  }
  if (ev.type === 'unfollow') return store.saveUser(userId, { blocked: true });
  if (ev.type === 'postback') {
    const seg = ((ev.postback && ev.postback.data) || '').match(/^seg=(spi|keiei)$/);
    if (seg) return setSegment(ev, userId, seg[1]);
    return;
  }
  if (ev.type !== 'message' || ev.message.type !== 'text') return;
  const t = ev.message.text.trim();
  if (/^管理者ID$/.test(t)) {
    return reply(ev.replyToken, [{ type: 'text', text: `あなたのIDです：\n${userId}` }]);
  }
  if (/^集計$/.test(t) && userId === process.env.ADMIN_LINE_USER_ID) return replyStats(ev);
  if (/^セミナー(申込み?|申し込み|集計)?$/.test(t) && userId === process.env.ADMIN_LINE_USER_ID) return reply(ev.replyToken, [{ type: 'text', text: await seminarReport() }]);
  if (/^アクセス$/.test(t) && userId === process.env.ADMIN_LINE_USER_ID) { // LPごとのアクセス（7日・30日）
    await reply(ev.replyToken, [{ type: 'text', text: 'LPごとのアクセスを集計しています。少しお待ちください。' }]);
    try {
      const [w, m] = await Promise.all([lpCounts(7), lpCounts(30)]);
      await push(userId, [{ type: 'text', text: `【LPごとのアクセス】\n訪問者数／表示回数\n\n${formatCounts('この7日', w)}\n\n${formatCounts('この30日', m)}\n\n※ 訪問者は、同じ人が何回見ても1人と数えます` }]);
    } catch (e) { console.error('access', String(e).slice(0, 200)); await push(userId, [{ type: 'text', text: '集計に失敗しました。時間をおいてもう一度「アクセス」と送ってください。' }]); }
    return;
  }
  if (await handleSeminar(ev, userId, t)) return; // 12/16 セミナーの申込み
  // 個人／経営者の選びなおし（文字で送られてきたとき）
  if (/^(個人・ご家族|経営者)として知りたい$/.test(t)) return setSegment(ev, userId, t.startsWith('経営者') ? 'keiei' : 'spi');
  if (/^タイプを選びなおす$/.test(t)) return reply(ev.replyToken, [askSegment()]);
  const m = t.match(/申込番号[】:：\s]*(M-[A-Z0-9]{6})/);
  if (m) return linkApplication(ev, userId, m[1], t);
  if (/^家紋(を)?(調べる|調べたい|しらべる|知りたい)?$/.test(t)) return reply(ev.replyToken, [{ ...KAMON_GUIDE, quickReply: quick }]);
  // 登録特典の一覧（タイプがわかればその人向け、まだなら全部）
  if (/^(登録)?特典$/.test(t)) {
    const cur = store.enabled() ? await store.getUser(userId) : null;
    return reply(ev.replyToken, [{ ...giftMenu(cur && cur.seg), quickReply: quick }]);
  }
  // 診断ページの「結果をLINEで伝える」から届いたメッセージ
  if (/^さかのぼり診断の結果/.test(t)) {
    await reply(ev.replyToken, [{ type: 'text', text: '診断結果を送っていただき、ありがとうございます。\n\n実際にどこまでたどれるかは、戸籍を取り寄せてみるとわかります。わかる範囲のご家族のことを伺いながら、どこまでたどれそうか・どんな形で残せるかをお伝えします。' }, { type: 'template', altText: 'オンラインでのご相談', template: { type: 'buttons', text: 'オンライン（Zoom）でお話を伺います。ご都合のよい日をお選びください。', actions: [{ type: 'uri', label: '相談日を選ぶ', uri: TIMEREX }] }, quickReply: quick }]);
    return notifyAdmin(`【診断結果が届きました】\n${t}\nLINEのID：${userId}`);
  }
  if (/^(さかのぼり|かんたん)?診断(する|したい)?$|^何代/.test(t)) return reply(ev.replyToken, [{ ...shindan, quickReply: quick }]);
  if (/^(家紋の)?(待ち?受け|壁紙)(画像)?(をつくる|を作る|つくりたい|作りたい|ほしい)?$/.test(t)) return reply(ev.replyToken, [{ ...machiuke, quickReply: quick }]);
  if (/^家訓(づくり)?(シート)?$/.test(t)) return reply(ev.replyToken, [{ ...kakun, quickReply: quick }]);
  if (/申込|申し込/.test(t)) return reply(ev.replyToken, [applyMessage(userId)]);
  if (/相談|予約/.test(t)) {
    return reply(ev.replyToken, [{ type: 'text', text: `無料相談はこちらからご予約いただけます（Zoom・最大60分）。\n${TIMEREX}`, quickReply: quick }]);
  }
  if (/委任状/.test(t)) {
    return reply(ev.replyToken, [{
      type: 'text',
      text: '委任状は、戸籍の取り寄せを結び 家系図に任せるための書類です。\n\nお支払いのあと、記入済みの委任状と返信用封筒をご自宅へお送りします。お名前を手書きでご署名いただき、返送するだけです。印鑑は認印で大丈夫です。\n\nご自宅で印刷できる方は、こちらから印刷して送っていただくと、少し早く進みます。',
    }, {
      type: 'template',
      altText: '委任状を印刷する',
      template: { type: 'buttons', text: '委任状（A4・印刷用）', actions: [{ type: 'uri', label: '委任状を開く', uri: ININJO }] },
      quickReply: quick,
    }]);
  }
  // 料金：まず「なぜこの価格か」を伝えてから、統一の4プランを出す（経営者／個人の区別なし）
  if (/料金|値段|価格|プラン|モニター/.test(t)) {
    return reply(ev.replyToken, [
      { type: 'text', text: WHY_PRICE },
      { type: 'text', text: halfActive() ? '【料金プラン】\n■ エントリープラン　150,000円（税別・税込165,000円）\n直系4代前まで／データ納品＋解説書＋読み解きセッション（Zoom45分）＋動画（約30秒）／納期1〜2ヶ月\n\n■ スタンダードプラン　398,000円（税別・税込437,800円）\n※12/31までのお申込みは期間限定で半額\n　→ 199,000円（税別・税込218,900円）\n5〜7代前まで／高級和紙のA3証書ファイル／解説書／ポイント解説（Zoom約90分）／動画（約1分半）／納期2〜3ヶ月\n\n■ 継承プラン　500,000円（税別・税込550,000円）\n※12/31までのお申込みは期間限定で半額\n　→ 250,000円（税別・税込275,000円）\nスタンダードの内容＋家紋の額装＋ヒストリー動画（約3分）／納期3〜4ヶ月\n\n■ 家系図アートプラン　500,000円（税別・税込550,000円）\n5〜7代前まで／書道家×アーティストとして活動する作家が、畳一枚分の和紙に家系図を筆で直筆し、額に入れてお届け／解説書／ポイント解説（Zoom約90分）／納期3〜4ヶ月\n\n詳しくは：https://musubi-kakeizu.com/tokubetsu/\n半額でのお申込みは「申し込みたい」と送ってください。専用フォームをお送りします。\n\nどのプランも、戸籍の取り寄せは結び 家系図が代わりに行います（委任状にご署名いただくだけです）。\nお支払いは、クレジットカード（一括・分割）・銀行振込からお選びいただけます。\n\nどのプランが合うかわからない方は、下の「無料相談を予約」からお気軽にご相談ください。' : '【料金プラン】\n■ エントリープラン　150,000円（税別・税込165,000円）\n直系4代前まで／データ納品＋解説書＋読み解きセッション（Zoom45分）＋動画（約30秒）／納期1〜2ヶ月\n\n■ スタンダードプラン　398,000円（税別・税込437,800円）\n5〜7代前まで／高級和紙のA3証書ファイル／解説書／ポイント解説（Zoom約90分）／動画（約1分半）／納期2〜3ヶ月\n\n■ 継承プラン　500,000円（税別・税込550,000円）\nスタンダードの内容＋家紋の額装＋ヒストリー動画（約3分）／納期3〜4ヶ月\n\n■ 家系図アートプラン　500,000円（税別・税込550,000円）\n5〜7代前まで／書道家×アーティストとして活動する作家が、畳一枚分の和紙に家系図を筆で直筆し、額に入れてお届け／解説書／ポイント解説（Zoom約90分）／納期3〜4ヶ月\n\n詳しくは：https://musubi-kakeizu.com/\n\nどのプランも、戸籍の取り寄せは結び 家系図が代わりに行います（委任状にご署名いただくだけです）。\nお支払いは、クレジットカード（一括・分割）・銀行振込からお選びいただけます。\n\nどのプランが合うかわからない方は、下の「無料相談を予約」からお気軽にご相談ください。', quickReply: quick },
    ]);
  }
  // 紹介パートナー：チラシのQRから「パートナー希望」→ 仕組みの案内／「パートナー：お名前」→ 専用リンクを発行
  if (/^(紹介)?パートナー(希望|登録|募集|になりたい)?$/.test(t)) {
    await reply(ev.replyToken, [{ type: 'text', text: PARTNER_INFO }]);
    return notifyAdmin(`【パートナー希望が届きました】\nLINEのID：${userId}\n（お名前が届くと、専用リンクを自動で送ります）`);
  }
  const pm = t.match(/^(?:紹介)?パートナー(?:登録)?\s*[：:]\s*(.{1,30})$/);
  if (pm) return sendPartnerLinks(ev, userId, pm[1].trim());
  // 登録特典：苗字が送られてきたら、その苗字に多い家紋と解説を返す
  const km = kamonMessages(t);
  if (km) return reply(ev.replyToken, km);
  await notifyAdmin(`【LINEメッセージ】\n${t}`);
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(200).send('ok');
  const body = await rawBody(req);
  const sig = crypto.createHmac('sha256', process.env.LINE_CHANNEL_SECRET || '').update(body).digest('base64');
  if (!process.env.LINE_CHANNEL_SECRET || !safeEq(sig, req.headers['x-line-signature'])) return res.status(401).send('bad signature');
  const { events = [] } = JSON.parse(body.toString('utf8') || '{}');
  await Promise.all(events.map((e) => handle(e).catch((err) => console.error(err))));
  res.status(200).send('ok');
};
