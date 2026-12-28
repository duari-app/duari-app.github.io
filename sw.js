// Duari：スマホの通知を受け取って表示する
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch (_) { m = { body: e.data && e.data.text() }; }
  e.waitUntil(badge(m.tag));
  e.waitUntil(self.registration.showNotification(m.title || 'Duari', {
    body: m.body || '',
    tag: m.tag || undefined,
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    data: { url: m.url || './' }
  }));
});
// アイコンの赤い数字を1つ足す。同じ件の通知（tag が同じ）は、2回目から足さない。アプリをひらくと、js/ui.js の iconN が正しい数に直す
async function badge(tag) {
  if (!self.navigator.setAppBadge) return;
  try {
    const c = await caches.open('duari-badge'), r = await c.match('/n'), b = r ? await r.json() : { n: 0, tags: [] };
    if (tag && b.tags.includes(tag)) return;
    if (tag) b.tags.push(tag);
    await self.navigator.setAppBadge(++b.n);
    await c.put('/n', new Response(JSON.stringify(b)));
  } catch (_) { /* 数字が出せなくても、通知は出す */ }
}
self.addEventListener('notificationclick', e => {
  e.notification.close();
  // 通知の行き先は、サーバーに書いてあるアドレスではなく、このDuariがある場所にする（2026-12-24 引っ越し）
  const to = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope);
  const url = self.registration.scope + to.hash;
  e.waitUntil((async () => {
    const all = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if ('focus' in c) { await c.focus(); if ('navigate' in c) { try { await c.navigate(url); } catch (_) {} } return; } }
    await clients.openWindow(url);
  })());
});
// 一度見た写真は端末に残し、次からはサーバーに取りに行かない（2026-12-22）
// 写真のアドレスは開くたびに合い鍵（token）が変わるので、合い鍵を外した名前で覚える。
// 見てよい写真かどうかは、これまでどおりサーバーが合い鍵を出すときに決める。写真は同じ名前で中身が変わることはない。
const PH = 'duari-photos', PH_MAX = 400, PH_PATH = '/storage/v1/object/sign/photos/';
// 紙・封筒・ロゴなどの決まった絵と、外から借りた部品（地図・絵文字など）も端末に残す（2026-12-28）
// ひらくたびにサーバーへ確かめに行くので、返事が止まると、そこだけ抜けていた。
// 絵と部品：残した物をすぐ出し、うしろで新しい物に取りかえる（絵を差し替えたら、次にひらいたときに変わる）
// js と css：いつもサーバーを先に見る。4秒返事がないか失敗したときだけ、同じ版（?v=）の残した物を使う。
//   公開の直後は、新しい ?v= に前の中身が返ることがある。残した物を先に出すと、それが居すわる
const PT = 'duari-parts', PT_ART = /^\/(?:(?:img|vendor|guide)\/.+|(?:mark|ring|icon-180)\.png)$/, PT_CODE = /^\/(?:(?:js|css)\/.+|config\.js)$/;
function part(e, u) {
  const art = PT_ART.test(u.pathname);
  const box = caches.open(PT).catch(() => null);
  const old = box.then(c => c && c.match(u.href, { ignoreVary: true })).catch(() => null);
  const net = fetch(e.request).then(r => {
    if (r.status === 200 && !r.redirected) {
      const copy = r.clone();
      e.waitUntil(box.then(async c => {
        if (!c) return;
        await c.put(u.href, copy);
        if (u.search) for (const k of await c.keys()) { const x = new URL(k.url); if (x.pathname === u.pathname && x.search !== u.search) await c.delete(k); } // 前の版は捨てる
      }).catch(() => {}));
    }
    return r;
  });
  net.catch(() => {});
  e.waitUntil(net.catch(() => {}));
  if (art) return old.then(h => h || net);
  const late = new Promise(ok => setTimeout(ok, 4000)).then(() => old).then(h => h || net);
  return Promise.race([net.then(r => (r.ok ? r : old.then(h => h || r)), () => old.then(h => h || Promise.reject(new TypeError('offline')))), late]);
}
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin === self.location.origin && (PT_ART.test(u.pathname) || PT_CODE.test(u.pathname))) return e.respondWith(part(e, u));
  const cf = u.origin === self.location.origin && u.pathname.startsWith('/p/') && u.searchParams.get('s'); // Cloudflare に置いた写真（worker/index.js）
  if (!cf && (!u.hostname.endsWith('.supabase.co') || !u.pathname.startsWith(PH_PATH) || !u.searchParams.get('token'))) return;
  e.respondWith((async () => {
    const key = u.origin + u.pathname;
    let c = null;
    try { c = await caches.open(PH); const hit = await c.match(key); if (hit) return hit; } catch (_) {}
    let r;
    try { r = await fetch(u.href, { mode: 'cors', credentials: 'omit' }); } catch (_) { return fetch(e.request); }
    if (c && r.status === 200) {
      const copy = r.clone();
      e.waitUntil((async () => {
        try {
          await c.put(key, copy);
          if (Math.random() > .1) return; // 片づけは10枚に1回ほどで足りる
          const ks = await c.keys();
          for (const k of ks.slice(0, Math.max(0, ks.length - PH_MAX))) await c.delete(k);
        } catch (_) { /* 端末の空きがないときは、覚えないだけ */ }
      })());
    }
    return r;
  })());
});
