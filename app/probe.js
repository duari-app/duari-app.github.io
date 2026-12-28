// GitHubのMacで、アプリの中で何が使えるかを記録に出す（ストアに出す版には入らない）
// はじめての人は物語（story.html）へ移って、この記録ごと消える。見たことにして開き直す
if (!ls.get('stSeen', 0)) {
  ls.set('stSeen', 1);
  location.reload();
} else setTimeout(async () => {
  const has = {
    origin: location.origin, native: !!window.Capacitor?.isNativePlatform?.(), plugins: Object.keys(window.Capacitor?.Plugins || {}),
    sw: 'serviceWorker' in navigator, push: 'PushManager' in window, share: !!navigator.share, clip: !!navigator.clipboard?.writeText,
    apn: PUSH_OK, geo: !!navigator.geolocation, caches: 'caches' in window, webgl: !!document.createElement('canvas').getContext('webgl2'), secure: isSecureContext,
    gate: (document.querySelector('#gate')?.innerText || '').replace(/\s+/g, ' ').slice(0, 80), screen: [screen.width, screen.height], inner: [innerWidth, innerHeight], safe: ['top', 'bottom'].map(k => { const d = document.body.appendChild(document.createElement('div')); d.style.cssText = `position:fixed;height:env(safe-area-inset-${k})`; const h = d.offsetHeight; d.remove(); return h }),
  };
  // 通信を待たずに、先に出す。通信は止まることがあるので、時間を切る
  console.log('PROBE ' + JSON.stringify(has));
  const st = (u, o) => fetch(u, { ...o, signal: AbortSignal.timeout(20000) }).then(r => r.status, String);
  const [api, put] = await Promise.all([
    st(DUARI_CONFIG.url + '/auth/v1/settings', { headers: { apikey: DUARI_CONFIG.key } }),
    st(DUARI_CONFIG.appUrl + 'p/none', { method: 'PUT', body: 'x' }),
    wait(20000), // 1枚目の写真をとる間
  ]);
  // 2枚目の写真で、上の帯が時計に重ならないかを見る
  document.querySelectorAll('#gate, .tour, iframe').forEach(e => e.remove());
  app.innerHTML = topNav() + '<h1 class="big">デイリーレター</h1>';
  tabs('home');
  console.log('PROBE2 ' + JSON.stringify({ api, put, nav: document.querySelector('.nav')?.getBoundingClientRect().top }));
}, 9000);
addEventListener('error', e => console.log('PROBE-ERR ' + e.message));
addEventListener('unhandledrejection', e => console.log('PROBE-ERR ' + e.reason));
