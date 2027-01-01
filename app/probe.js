// GitHubのMacで、アプリの中で何が使えるかを記録に出す（ストアに出す版には入らない）
// js/base.js のすぐあとに読みこむ。はじめての人は物語（story.html）へ移って、この記録ごと消えるので、先に見たことにする
ls.set('stSeen', 1);
// 6・7枚目：タブとボタンを出したまま読みこみ直した登録の画面と、移った先の規約に、前のタブとボタンが残らないか
const again = ls.get('again', 0);
ls.set('again', 0);
if (again)
  setTimeout(async () => {
    console.log('PROBE6 ' + JSON.stringify({ gate: !!document.querySelector('#gate') }));
    await wait(30000);
    document.querySelectorAll('#gate').forEach(e => e.remove());
    app.innerHTML = topNav();
    tabs('shelf');
    await wait(3000);
    console.log('PROBE7 {}');
    location.href = 'terms.html';
  }, 9000);
setTimeout(async () => {
  if (again) return;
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
  // 3〜5枚目：純正のガラスのタブと上のボタンの、うしろに明るい紙・色・小窓があるとき
  await wait(30000);
  const paper = '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:12px 0">' + ['#f3ead8', '#c4283f', '#4a8f5c', '#e8b04a', '#5b7fb8', '#f3ead8'].map(c => `<div style="height:120px;border-radius:8px;background:${c};color:#000;padding:10px">今日の手紙</div>`).join('') + '</div>';
  app.innerHTML = topNav() + '<h1 class="big">ノート</h1>' + paper.repeat(4);
  tabs('shelf');
  scrollTo(0, 60);
  await wait(3000);
  const nat = () => ({ nat: document.querySelector('#tabbar').classList.contains('nat'), at: [...document.querySelectorAll('#tabbar a')].map(a => { const r = a.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e?.id || e?.className || e?.tagName; }) });
  console.log('PROBE3 ' + JSON.stringify(nat()));
  await wait(30000);
  ask('この日記を届けますか？', '届ける');
  await wait(2000);
  console.log('PROBE4 ' + JSON.stringify(nat()));
  await wait(30000);
  document.querySelector('#dlgNo').click();
  // 戻ると「…」が、明るい紙の上に来るとき
  app.innerHTML = `<div class="nav"><a class="nbtn l">${IC.back}</a><span class="t">みお</span><button class="nbtn r">${IC.more}</button></div>` + paper.repeat(4);
  scrollTo(0, 40);
  tabs('');
  await wait(2000);
  console.log('PROBE5 ' + JSON.stringify(nat()));
  await wait(30000);
  ls.set('again', 1);
  app.innerHTML = topNav();
  tabs('shelf');
  await wait(3000);
  location.replace(location.pathname);
}, 9000);
addEventListener('error', e => console.log('PROBE-ERR ' + e.message));
addEventListener('unhandledrejection', e => console.log('PROBE-ERR ' + e.reason));
