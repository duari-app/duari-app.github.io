// 写真の保存と受け取り（2026-12-24）。/p/ で始まるアドレスだけがここを通り、ほかの画面のファイルはそのまま配られる
// だれが見てよいか・置いてよいかは Supabase（photo_links・photo_put）が決めて、期限つきの印を出す。ここは印が本物かだけを確かめる
// 写真は D1 の PH1, PH2 … に入れる。ファイル名の .c1.jpg の数字が、どの箱かを表す
const NAME = /^(avatars|pages|daily)\/[0-9a-f-]{36}\/(?:[0-9a-f-]{36}\/)?[a-z0-9-]{1,60}\.c(\d{1,2})\.(jpg|png)$/;
const MAX = 1200000;
const enc = new TextEncoder();
let key;

const none = status => new Response(null, { status, headers: { 'cache-control': 'no-store' } });

async function signed(env, text, sig) {
  const k = /[0-9a-f]{64}/.exec(env.PHOTO_KEY || ''); // 表からコピーすると見出しや引用符が付くので、合い鍵の64文字だけを使う
  if (!k || !/^[0-9a-f]{64}$/.test(sig || '')) return false;
  key ??= crypto.subtle.importKey('raw', enc.encode(k[0]), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('HMAC', await key, Uint8Array.fromHex(sig), enc.encode(text));
}
const alive = e => /^\d{10}$/.test(e || '') && +e > Date.now() / 1000;
const boxOf = (env, path) => env['PH' + (NAME.exec(path) || [])[2]];

async function save(db, path, type, body) {
  const put = () => db.prepare('insert into photos(path,type,body) values(?,?,?) on conflict do nothing').bind(path, type, body).run();
  try { return await put(); } catch (err) {
    if (!/no such table/.test(String(err))) throw err;
    await db.prepare('create table if not exists photos(path text primary key, type text not null, body blob not null) without rowid').run(); // 新しい箱は、最初の1枚のときに表を作る
    return put();
  }
}

// 使われなくなった写真の片づけ。Supabase が1日1回、名前の一覧に印をつけて送ってくる
async function sweep(req, env) {
  const { paths, e, s } = await req.json().catch(() => ({}));
  if (!Array.isArray(paths) || paths.length > 200 || !paths.every(p => NAME.test(p))) return none(400);
  if (!alive(e) || !await signed(env, `gc|${paths.join('\n')}|${e}`, s)) return none(403);
  const by = Map.groupBy(paths, p => boxOf(env, p));
  for (const [db, list] of by) if (db) await db.batch(list.map(p => db.prepare('delete from photos where path=?').bind(p)));
  return none(204);
}

// iPhoneのアプリ版は、画面のアドレスが capacitor://localhost になる。印は今までどおり確かめるので、ゆるくなるのは「どこからひらくか」だけ
const APP = 'capacitor://localhost';

export default {
  async fetch(req, env) {
    if (req.headers.get('origin') !== APP) return photo(req, env);
    const cors = { 'access-control-allow-origin': APP, 'access-control-allow-methods': 'GET, PUT', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'origin' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const r = await photo(req, env), h = new Headers(r.headers);
    for (const k in cors) h.set(k, cors[k]);
    return new Response(r.body, { status: r.status, headers: h });
  }
};

async function photo(req, env) {
  const u = new URL(req.url), path = u.pathname.slice(3), q = u.searchParams;
  if (!u.pathname.startsWith('/p/')) return none(404);
  try {
    if (path === 'sweep') return req.method === 'POST' ? await sweep(req, env) : none(405);
    const db = boxOf(env, path);
    if (!db) return none(404);
    const e = q.get('e'), s = q.get('s');
    if (!alive(e)) return none(403);
    if (req.method === 'GET') {
      if (!await signed(env, `get|${path}|${e}`, s)) return none(403);
      const r = await db.prepare('select type,body from photos where path=?').bind(path).first();
      if (!r) return none(404);
      return new Response(new Uint8Array(r.body), { headers: { 'content-type': r.type, 'cache-control': 'private, max-age=21600', 'x-content-type-options': 'nosniff' } });
    }
    if (req.method === 'PUT') {
      const n = q.get('n');
      if (!await signed(env, `put|${path}|${n}|${e}`, s)) return none(403);
      if (+n > MAX || +req.headers.get('content-length') > MAX) return none(413);
      const b = new Uint8Array(await req.arrayBuffer());
      if (b.length !== +n) return none(400);
      const type = b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : null;
      if (!type) return none(415);
      const r = await save(db, path, type, b.buffer);
      return none(r.meta.changes ? 201 : 409);
    }
    return none(405);
  } catch (err) {
    console.error(String(err));
    return none(503);
  }
}
