/** 公式LINE登録特典（家紋の特典は _kamon.js）。
 *  ・何代さかのぼれる？かんたん診断 …… 全員
 *  ・家紋の待ち受け ………………………… 個人・ご家族（苗字を送ると届く家紋から、そのまま作れる）
 *  ・家訓づくりシート ……………………… 経営者
 *  ページは /tokuten/ 以下。文章を変えたいときは、ここだけ直せばOK。 */
const { SITE } = require('./_lib');

const URL_SHINDAN = `${SITE}/tokuten/sakanoboru/`;
const URL_MACHIUKE = `${SITE}/tokuten/machiuke/`;
const URL_KAKUN = `${SITE}/tokuten/kakun/`;

const shindan = {
  type: 'template',
  altText: '【登録特典】あなたの家は何代さかのぼれる？かんたん診断',
  template: {
    type: 'buttons',
    text: '【何代さかのぼれる？かんたん診断】\n4つの質問に答えるだけで、戸籍でたどれそうなご先祖さまの目安がわかります。',
    actions: [{ type: 'uri', label: '診断する（約30秒）', uri: URL_SHINDAN }],
  },
};

const machiuke = {
  type: 'template',
  altText: '【登録特典】家紋の待ち受けをつくる',
  template: {
    type: 'buttons',
    text: '【家紋の待ち受け】\nわが家の家紋で、スマホの待ち受け画像をつくれます。苗字を送ると届く家紋からも作れます。',
    actions: [{ type: 'uri', label: '待ち受けをつくる', uri: URL_MACHIUKE }],
  },
};

const kakun = {
  type: 'template',
  altText: '【登録特典】経営者のための 家訓づくりシート',
  template: {
    type: 'buttons',
    text: '【経営者のための 家訓づくりシート】\n受け継いだものと経営の判断軸から、わが家・わが社の家訓を3箇条にまとめます。スマホで書き込み・印刷どちらもOK。',
    actions: [{ type: 'uri', label: 'シートを開く', uri: URL_KAKUN }],
  },
};

/** 特典を1通にまとめたメニュー（ボタンは最大4つ）。タイプで3つ目を出し分け、まだなら両方 */
function giftMenu(seg) {
  const acts = [
    { type: 'message', label: '苗字から家紋を調べる', text: '家紋を調べる' },
    { type: 'uri', label: '何代さかのぼれる？診断', uri: URL_SHINDAN },
  ];
  if (seg !== 'keiei') acts.push({ type: 'uri', label: '家紋の待ち受けをつくる', uri: URL_MACHIUKE });
  if (seg !== 'spi') acts.push({ type: 'uri', label: '家訓づくりシート', uri: URL_KAKUN });
  return {
    type: 'template',
    altText: '【登録特典】気になるものをタップしてください',
    template: { type: 'buttons', text: '【登録特典】\nご登録ありがとうございます。気になるものをタップしてください。', actions: acts },
  };
}

/** タイプを選んだ直後に届ける特典 */
const GIFTS = {
  spi: [shindan, machiuke],
  keiei: [shindan, kakun],
};

/** 「登録特典」と送られたとき（タイプ未回答なら全部） */
const giftsFor = (seg) => (GIFTS[seg] || [shindan, machiuke, kakun]);

module.exports = { giftMenu, GIFTS, giftsFor, shindan, machiuke, kakun, URL_MACHIUKE };
