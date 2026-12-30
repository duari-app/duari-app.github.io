// ストアの絵を撮るためのアプリだけに入れる（出す版には入らない）。見本のデータで画面を1つずつひらき、撮りどきを記録に出す
(() => {
  const N = Object.keys(STORE.scenes), i = +(sessionStorage.getItem('sc') || 0), k = N[i];
  if (!k) return;
  const [S, hash, time, x] = STORE.scenes[k];
  localStorage.clear();
  for (const [a, b] of Object.entries({ ...STORE.ls, ...x.ls })) localStorage.setItem('duari:' + a, JSON.stringify(b));
  // 時計：20秒前から動かし、撮る時刻で止める
  const R = Date, end = R.parse(time), t0 = R.now();
  const now = () => Math.min(end, end - 20000 + R.now() - t0);
  window.Date = class extends R { constructor(...a) { a.length ? super(...a) : super(now()); } static now() { return now(); } };
  window.__S = { ...S, noreq: 1 };
  if (location.hash !== '#' + hash) history.replaceState(null, '', '#' + hash);
  document.write(`<script src="${x.stub || 'stub.js'}"><\/script>`);
  const say = o => console.log('SCENE-' + k + ' ' + JSON.stringify(o));
  addEventListener('error', e => console.log('SCENE-ERR ' + e.message));
  addEventListener('unhandledrejection', e => console.log('SCENE-ERR ' + (e.reason?.message || JSON.stringify(e.reason))));
  setTimeout(async () => {
    if (k === 'letter') { document.querySelector('[data-lt="p-u-mio"]').click(); await new Promise(r => setTimeout(r, 9000)); }
    if (k === 'lm') {
      for (let n = 0; n < 40 && !document.querySelector('.lmc i img'); n++) await new Promise(r => setTimeout(r, 1000));
      // 遅いMacで街が描けないときは、前にアプリが描いた同じ街の絵（city.webp）を同じ所に置く
      if (!document.querySelector('.lmc i img')) { const im = new Image(); im.src = 'city.webp'; await im.decode(); document.querySelector('.lmc i').append(im); console.log('SCENE-NOTE city.webp'); }
      await new Promise(r => setTimeout(r, 3000));
    }
    say({ w: innerWidth, h: innerHeight, nat: !!document.querySelector('#tabbar.nat'), t: document.body.innerText.replace(/\s+/g, ' ').slice(0, 60) });
    // 遅いMacでは撮るまでに1分以上かかることがあるので、長めに待つ
    setTimeout(() => { console.log('SCENE-NEXT ' + k); sessionStorage.setItem('sc', i + 1); location.reload(); }, 100000);
  }, 32000);
})();
