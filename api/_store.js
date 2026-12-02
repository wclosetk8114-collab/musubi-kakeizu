/** LINEの友だちの「タイプ（スピ／経営者）」と「ステップ配信の進み具合」を覚えておく場所。
 *  Vercel Blob（非公開）に、1人1ファイルのJSONで置く。
 *
 *  Blob がプロジェクトにつながっていないあいだは、何もしない（今のLINEの動きは止めない）。 */

const PREFIX = 'line/users/';
const enabled = () => !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

let blob;
function lib() { return blob || (blob = require('@vercel/blob')); }

async function readJson(pathname) {
  const r = await lib().get(pathname, { access: 'private', useCache: false });
  if (!r || !r.stream) return null;
  const text = await new Response(r.stream).text();
  try { return JSON.parse(text); } catch { return null; }
}

async function getUser(userId) {
  if (!enabled() || !userId) return null;
  try { return await readJson(`${PREFIX}${userId}.json`); } catch (e) { console.error('store get', String(e).slice(0, 200)); return null; }
}

async function saveUser(userId, patch) {
  if (!enabled() || !userId) return null;
  try {
    const cur = (await getUser(userId)) || { userId, followedAt: new Date().toISOString(), step: 0 };
    const next = { ...cur, ...patch, userId, updatedAt: new Date().toISOString() };
    await lib().put(`${PREFIX}${userId}.json`, JSON.stringify(next), {
      access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json',
    });
    return next;
  } catch (e) {
    console.error('store save', String(e).slice(0, 200));
    return null;
  }
}

async function listUsers() {
  if (!enabled()) return [];
  const out = [];
  let cursor;
  do {
    const r = await lib().list({ prefix: PREFIX, cursor, limit: 1000 });
    for (const b of r.blobs) {
      try { const u = await readJson(b.pathname); if (u) out.push(u); } catch (e) { console.error('store list', String(e).slice(0, 200)); }
    }
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return out;
}

module.exports = { enabled, getUser, saveUser, listUsers };
