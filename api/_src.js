/** 流入元（どこから来たか）を、人が読める名前にする */
function srcLabel(host, utm) {
  const h = String(host || '').toLowerCase().replace(/^www\./, '');
  const u = String(utm || '').trim();
  let name;
  if (!h) name = '直接・不明（ブックマーク／LINE内ブラウザなど）';
  else if (/yahoo/.test(h)) name = 'Yahoo検索';
  else if (/google\./.test(h)) name = 'Google検索';
  else if (/bing\./.test(h)) name = 'Bing検索';
  else if (/instagram/.test(h)) name = 'Instagram';
  else if (/facebook|fb\.me/.test(h)) name = 'Facebook';
  else if (/^t\.co$|twitter|x\.com/.test(h)) name = 'X（旧Twitter）';
  else if (/line\.me|lin\.ee/.test(h)) name = 'LINE';
  else if (/note\.com/.test(h)) name = 'note';
  else if (/youtube|youtu\.be/.test(h)) name = 'YouTube';
  else if (/threads/.test(h)) name = 'Threads';
  else if (/musubi-kakeizu/.test(h)) name = '自分のサイト内';
  else name = h;
  return u ? `${name}（utm: ${u}）` : name;
}
module.exports = { srcLabel };
