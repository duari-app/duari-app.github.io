// Duari：スマホの通知を受け取って表示する
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch (_) { m = { body: e.data && e.data.text() }; }
  // 「あと1時間」がおくれて届いたら（電源を切っていたときなど）、時刻のいらない文にする。手紙がひらくのは21時
  if (m.tag === 'remind' && new Date().getHours() !== 20) { m.title = '今日の手紙'; m.body = 'まだ白紙です'; }
  e.waitUntil((async () => {
    const reg = self.registration, at = Date.now();
    await reg.showNotification(m.title || 'Duari', {
      body: m.body || '',
      tag: m.tag || undefined,
      icon: 'icon-192.png',
      badge: 'img/badge.png', // Androidの上の帯に出る小さい印。白い形だけが使われる
      data: { url: m.url || './', at }
    });
    // iPhoneは同じ札（tag）でも重ねて残すので、前の分は自分で消す。ひらいたら「あと1時間」も消す
    try {
      for (const n of await reg.getNotifications())
        if (n.tag && n.data && n.data.at && n.data.at !== at && (n.tag === m.tag || (m.tag === 'open' && n.tag === 'remind'))) n.close();
    } catch (_) { /* 消せないときは、残るだけ */ }
  })());
});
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
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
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
