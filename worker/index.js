// 写真の保存と受け取り（2026-12-24）と、場所の検索。/p/ で始まるアドレスと /geo・/dem/ だけがここを通り、ほかの画面のファイルはそのまま配られる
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
    const p = new URL(req.url).pathname,
      go = p === '/geo' ? geo : p.startsWith('/dem/') ? dem : photo;
    if (req.headers.get('origin') !== APP) return go(req, env);
    const cors = { 'access-control-allow-origin': APP, 'access-control-allow-methods': 'GET, PUT', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'origin' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const r = await go(req, env), h = new Headers(r.headers);
    for (const k in cors) h.set(k, cors[k]);
    return new Response(r.body, { status: r.status, headers: h });
  }
};

// 場所の検索（2026-12-25）。OpenStreetMap の検索は、使う人みんなの合計で1秒に1回までの決まりなので、ここで順番をとる。
// 同じ言葉の答えは90日とっておく。だれがさがしたかは残さない。q が空の行は、最後に聞いた時刻
const GEO_KEEP = 90 * 864e5, GEO_MAX = 3000;
async function geo(req, env) {
  if (req.method !== 'GET') return none(405);
  if (req.headers.get('sec-fetch-site') === 'cross-site' && req.headers.get('origin') !== APP) return none(403);
  // アカウントのある人だけ：Supabase（geo_pass）が出した10分の印を確かめる（2026-12-26 点検62）
  const sp = new URL(req.url).searchParams;
  if (!alive(sp.get('e')) || !await signed(env, `geo|${sp.get('e')}`, sp.get('s'))) return none(403);
  const q = (sp.get('q') || '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!q || q.length > 40) return none(400);
  const db = env.PH1, say = body => new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': 'private, max-age=86400' } });
  try {
    await db.prepare('create table if not exists geo(q text primary key, at integer not null, body text not null) without rowid').run();
    const old = await db.prepare('select body from geo where q=? and at>?').bind(q, Date.now() - GEO_KEEP).first();
    if (old) return say(old.body);
    for (let n = 0; ; n++) {
      const t = Date.now();
      const r = await db.prepare("insert into geo(q,at,body) values('',?1,'') on conflict(q) do update set at=?1 where at<=?1-1100").bind(t).run();
      if (r.meta.changes) break;
      if (n === 4) return none(429);
      await new Promise(ok => setTimeout(ok, 1100));
    }
    const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=40&accept-language=ja&q=' + encodeURIComponent(q), {
      headers: { 'user-agent': 'Duari/1.0 (+https://app.duari.workers.dev/)', referer: 'https://app.duari.workers.dev/' }
    });
    if (!r.ok) { console.error('geo ' + r.status); return none(502); }
    const body = JSON.stringify((await r.json()).map(({ lat, lon, name, display_name, type, category, osm_type, osm_id, importance }) =>
      ({ lat, lon, name, display_name, type, category, osm_type, osm_id, importance })));
    await db.batch([
      db.prepare('insert into geo(q,at,body) values(?,?,?) on conflict(q) do update set at=excluded.at, body=excluded.body').bind(q, Date.now(), body),
      db.prepare("delete from geo where q<>'' and (at<? or q in (select q from geo where q<>'' order by at desc limit -1 offset ?))").bind(Date.now() - GEO_KEEP, GEO_MAX)
    ]);
    return say(body);
  } catch (err) {
    console.error(String(err));
    return none(503);
  }
}

// 山の高さ（2026-12-26）。場所の街の絵（js/city.js）が使う。AWS の Terrain Tiles を、使う人の代わりに取ってくる（使う人のことは相手に伝わらない）
async function dem(req) {
  if (req.method !== 'GET') return none(405);
  if (req.headers.get('sec-fetch-site') === 'cross-site' && req.headers.get('origin') !== APP) return none(403);
  const m = /^\/dem\/(\d{1,2})\/(\d{1,4})\/(\d{1,4})\.png$/.exec(new URL(req.url).pathname);
  if (!m || +m[1] > 12 || +m[2] >= 2 ** m[1] || +m[3] >= 2 ** m[1]) return none(400);
  try {
    const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${+m[1]}/${+m[2]}/${+m[3]}.png`, { cf: { cacheTtl: 2592000, cacheEverything: true } });
    if (!r.ok) { console.error('dem ' + r.status); return none(502); }
    return new Response(r.body, { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=2592000, immutable' } });
  } catch (err) {
    console.error(String(err));
    return none(503);
  }
}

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
