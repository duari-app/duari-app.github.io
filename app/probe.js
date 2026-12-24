// GitHubのMacで、アプリの中で何が使えるかを記録に出す（ストアに出す版には入らない）
setTimeout(async () => {
  const has = {
    origin: location.origin, native: !!window.Capacitor?.isNativePlatform?.(), plugins: Object.keys(window.Capacitor?.Plugins || {}),
    sw: 'serviceWorker' in navigator, push: 'PushManager' in window, share: !!navigator.share, clip: !!navigator.clipboard?.writeText,
    geo: !!navigator.geolocation, caches: 'caches' in window, webgl: !!document.createElement('canvas').getContext('webgl2'), secure: isSecureContext,
    gate: (document.querySelector('#gate')?.innerText || '').replace(/\s+/g, ' ').slice(0, 80), top: getComputedStyle(document.documentElement).getPropertyValue('--sat'),
  };
  try { has.api = (await fetch(DUARI_CONFIG.url + '/auth/v1/settings', { headers: { apikey: DUARI_CONFIG.key } })).status } catch (e) { has.api = String(e) }
  try { has.put = (await fetch(DUARI_CONFIG.appUrl + 'p/none', { method: 'PUT', body: 'x' })).status } catch (e) { has.put = String(e) }
  console.log('PROBE ' + JSON.stringify(has));
}, 9000);
