/** 公式LINE登録特典：苗字を送ると「その苗字に多い家紋」と解説が届く。
 *
 *  データは KAKEIZ（継紋）の苗字表・家紋の解説をそのまま写したもの（api/_kamon.json）。
 *  紋の画像は /kamon-line/<key>.png。
 *
 *  **返すのは「この苗字に多い家紋」であって「あなたの家の家紋」ではない。**
 *  家紋は苗字ではなく家につくので、断言しない。家紋が載っていない苗字（由来だけの表）では
 *  当てずっぽうで紋を出さない。 */
const { SITE } = require('./_lib');
const D = require('./_kamon.json');

const ALT = { 齊藤: '斎藤', 邊: '辺', 邉: '辺' };

/** 送られた文から苗字だけを取り出す。「佐藤」「家紋 佐藤」「佐藤の家紋」「佐藤です」など */
function pickName(text) {
  let s = String(text || '').replace(/[\s　・･,、.。！!？?「」『』]/g, '');
  s = s.replace(/^(家紋|苗字|名字)(を)?(調べて|しらべて|おしえて|教えて)?[:：]?/, '');
  s = s.replace(/(の)?(家紋|苗字|名字)(を)?(調べて|しらべて|おしえて|教えて|は|が知りたい|知りたい)?$/, '');
  s = s.replace(/(さん|様|さま|家|です|でした)$/, '');
  if (!s || s.length > 5 || !/^[一-鿿々〆ヶ]+$/.test(s)) return null;
  return Object.keys(ALT).reduce((x, a) => x.split(a).join(ALT[a]), s);
}

function bubble(name, key) {
  const k = D.info[key];
  return {
    type: 'bubble',
    size: 'kilo',
    hero: { type: 'image', url: `${SITE}/kamon-line/${key}.png`, size: 'full', aspectRatio: '1:1', aspectMode: 'cover', backgroundColor: '#F7F5F0' },
    body: {
      type: 'box', layout: 'vertical', spacing: 'sm', backgroundColor: '#FFFFFF',
      contents: [
        { type: 'text', text: `${name}に多い家紋`, size: 'xs', color: '#AD8A3F' },
        { type: 'text', text: k.name, weight: 'bold', size: 'xl', color: '#1C2340' },
        { type: 'text', text: k.line, size: 'sm', color: '#1C2340', wrap: true },
        { type: 'separator', margin: 'md' },
        { type: 'text', text: k.story, size: 'xs', color: '#4A4F63', wrap: true, margin: 'md' },
      ],
    },
    // 登録特典：この紋でそのままスマホの待ち受けをつくれる
    footer: {
      type: 'box', layout: 'vertical', backgroundColor: '#FFFFFF', paddingTop: 'none',
      contents: [{ type: 'button', style: 'secondary', height: 'sm', color: '#EFE6D2', action: { type: 'uri', label: 'この紋で待ち受けをつくる', uri: `${SITE}/tokuten/machiuke/?n=${encodeURIComponent(name)}&k=${key}` } }],
    },
  };
}

function lastBubble() {
  return {
    type: 'bubble',
    size: 'kilo',
    body: {
      type: 'box', layout: 'vertical', spacing: 'md', backgroundColor: '#1C2340', justifyContent: 'center',
      contents: [
        { type: 'text', text: 'わが家の家紋を、\n確かめてみませんか', weight: 'bold', size: 'lg', color: '#E2C98C', wrap: true },
        { type: 'text', text: '家紋は苗字ではなく「家」ごとに受け継がれます。戸籍をたどる家系図で、ご先祖さまと家のルーツがわかります。', size: 'xs', color: '#EDE8DC', wrap: true },
      ],
    },
    footer: {
      type: 'box', layout: 'vertical', backgroundColor: '#1C2340',
      contents: [{ type: 'button', style: 'primary', color: '#B8964A', action: { type: 'uri', label: '結び 家系図を見る', uri: `${SITE}/` } }],
    },
  };
}

/** 苗字なら返信メッセージ（配列）を返す。苗字でなければ null */
function kamonMessages(text) {
  const name = pickName(text);
  if (!name) return null;
  const full = D.sur[name];
  if (full) {
    const head = `【${name}（${full.y}）】\n${full.o}${full.c ? `\n流れ：${full.c}` : ''}\n\n${name}の家に多い家紋を、意味とあわせてお届けします。横にめくってご覧ください。`;
    const note = '※ご紹介しているのは「この苗字に多い家紋」です。同じ苗字でも家ごとに紋は違います。あなたの家の家紋は、お墓・仏壇・紋付きの着物などで確かめるのがいちばん確実です。\n\nほかの苗字も、送っていただければお調べします。';
    return [
      { type: 'text', text: head },
      { type: 'flex', altText: `${name}に多い家紋`, contents: { type: 'carousel', contents: [...full.k.slice(0, 3).map((k) => bubble(name, k)), lastBubble()] } },
      { type: 'text', text: note },
    ];
  }
  const more = D.more[name];
  if (more) {
    return [{ type: 'text', text: `【${name}（${more.y}）】\n${more.o}\n\n${name}の家に多い家紋は、まだ調べがついていません。当てずっぽうではお伝えしないことにしています。\n\nあなたの家の家紋は、お墓・仏壇・紋付きの着物などで確かめられます。戸籍からたどる「結び 家系図」なら、家のルーツまでわかります。\n${SITE}/` }];
  }
  return null;
}

/** 「家紋」とだけ送られたとき */
const KAMON_GUIDE = { type: 'text', text: '苗字を送ってください。その苗字に多い家紋と、紋の意味・由来をお届けします。\n\n例：佐藤' };

/** 友だち追加のときに添える特典の案内 */
const KAMON_GIFT = { type: 'text', text: '【登録特典】\nあなたの苗字を、このトークに送ってみてください。\nその苗字に多い家紋と、紋に込められた意味・由来をお届けします。気に入った紋は、スマホの待ち受けにもできます。\n\n例：佐藤' };

module.exports = { kamonMessages, pickName, KAMON_GUIDE, KAMON_GIFT };
