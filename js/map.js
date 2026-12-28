// 「みんなの日記」の画面：地図と、場所ごとの日記

const distTxt = m =>
  m < 1000
    ? `${Math.round(m)}m`
    : m < 100000
      ? `${(m / 1000).toFixed(1)}km`
      : `${Math.round(m / 1000).toLocaleString()}km`;
function whereAmI() {
  return new Promise((ok, ng) => {
    if (!navigator.geolocation) return ng('この端末では位置情報を使えません');
    navigator.geolocation.getCurrentPosition(
      p => ok(p.coords),
      e => ng(e.code === 1 ? '位置情報を許可してください' : '今いる場所が分かりません。もう一度試してください'),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 20000 }
    );
  });
}

/* ---------- 地図 ---------- */
let here = null,
  hereAt = 0, // 今いる場所を調べた時刻（失敗したときも）
  lmap = null;
const setHere = c => {
  here = { lat: c.latitude, lng: c.longitude };
  hereAt = Date.now();
};
// 場所は移動で変わるので、1分たったら調べ直す。断られたあとは、許可に変わったときだけ
async function hereOld() {
  if (!hereAt) return true;
  if (here) return Date.now() - hereAt > 6e4;
  const p = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => null);
  return p?.state === 'granted';
}
// 外の検索（OpenStreetMap）は、全員合わせて1秒に1回まで。worker/index.js が間に入って、順番と答えの控えを受けもつ
// 検索の印（geo_pass）は10分使えるので、9分のあいだは使い回す
let geoPass = null;
async function searchPlace(name) {
  let r;
  try {
    if (!geoPass || geoPass.until < Date.now()) geoPass = { q: await rpc('geo_pass'), until: Date.now() + 54e4 };
    r = await fetch((NATIVE ? CFG.appUrl : '/') + 'geo?q=' + encodeURIComponent(name) + geoPass.q);
  } catch (e) {
    throw '検索できませんでした。少し待ってから試してください';
  }
  if (!r.ok) throw '検索できませんでした。少し待ってから試してください';
  const js = await r.json();
  if (!js.length) throw `「${name}」が見つかりませんでした`;
  const SKIP =
    /^(subway_entrance|entrance|platform|stop_position|stop|gate|ticket|turnstile|exit|elevator|escalator|parking|parking_entrance|taxi|bicycle_parking|toilets|atm|vending_machine)$/;
  const items = js
    .filter(
      x =>
        !SKIP.test(x.type || '') &&
        x.category !== 'boundary' &&
        !(
          x.category === 'place' &&
          /^(country|state|province|region|county|city|town|municipality|district|quarter|suburb|city_block|neighbourhood)$/.test(
            x.type || ''
          )
        ) &&
        !/(改札|出口|入口|口$|ホーム|番線|乗り場|のりば)/.test(x.name || '')
    )
    .map(x => ({
      lat: +x.lat,
      lng: +x.lon,
      key: x.osm_type && x.osm_id ? `${x.osm_type}/${x.osm_id}` : null,
      name: String(x.name || x.display_name || '')
        .split(',')[0]
        .trim(),
      label: String(x.display_name || '')
        .split(',')
        .map(t => t.trim())
        .filter(Boolean)
        .slice(0, 4)
        .join('、'),
      rank: (/station/.test(x.type || '') ? 2 : 0) + (+x.importance || 0)
    }));
  items.forEach(it => {
    if (it.rank >= 2 && /[ぁ-んァ-ヶ一-龠]$/.test(it.name) && !/駅$/.test(it.name)) it.name += '駅';
  });
  items.forEach(it => {
    const rest = it.label.split('、').slice(1, 3).join('、');
    it.label = it.name + (rest ? `（${rest}）` : '');
  });
  const out = [];
  for (const it of items.sort((a, b) => b.rank - a.rank)) {
    const k = normLm(it.name);
    if (
      out.some(o => {
        const m = normLm(o.name);
        return m === k && distM(o, it) < 1500;
      })
    )
      continue;
    out.push(it);
  }
  if (!out.length) throw `「${name}」が見つかりませんでした`;
  return out.slice(0, 10);
}
function localLm(name) {
  const q = normLm(name).toLowerCase();
  if (!q) return [];
  const hit = t => normLm(t).toLowerCase().includes(q);
  const a = (lms || [])
    .filter(l => hit(l.name))
    .map(l => ({ lat: l.lat, lng: l.lng, name: l.name, lmid: l.id, label: `${l.name}（日記 ${l.n}件）` }));
  const b = (poiList || [])
    .filter(x => hit(x.name))
    .map(x => ({ lat: x.lat, lng: x.lng, name: x.name, key: x.key, label: x.name }));
  return [...a, ...b]
    .sort((x, y) => (normLm(x.name) === q ? 0 : 1) - (normLm(y.name) === q ? 0 : 1) || x.name.length - y.name.length)
    .slice(0, 8);
}
// lm：もう日記のある場所も候補に入れる（みんなの日記でさがすとき）
async function choosePlace(name, lm) {
  const pick = list =>
    new Promise(ok => {
      sheet([
        { hint: lm ? 'どの場所の日記を見ますか？' : 'どこに置きますか？' },
        ...list.map(c => ({ label: c.label, go: () => ok(c) }))
      ]);
      const done = () => ($('#sheet').classList.contains('on') ? setTimeout(done, 300) : ok(null));
      setTimeout(done, 300);
    });
  // 自分たちの一覧（日記のある場所・駅と名所）にあれば、先にそれだけを出す。外に聞くのは、ないときか、本人が選んだときだけ
  const loc = lm ? localLm(name) : [];
  if (loc.length) {
    const more = { label: 'ほかの場所も探す' };
    const c = await pick([...loc, more]);
    if (c !== more) return c;
  }
  tell('探しています', { wait: 1 });
  const list = (await searchPlace(name)).filter(
    c => !loc.some(o => normLm(o.name) === normLm(c.name) && distM(o, c) < 1500)
  );
  if (!list.length) throw `「${name}」は、ほかに見つかりませんでした`;
  return pick(list);
}
const LEAF = 'vendor/leaflet-1.9.4/';
const GL = 'vendor/maplibre-gl-5.24.2/';
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/bright'; // 商用でも無料で使える地図。キーも登録もいらない
let leafP = null,
  baseP = null;
// 地図の絵。文字は日本語にし、色は「色付きの普通のやつ」（2026-12-24 ユーザー決定）に寄せる
function loadBase() {
  return (baseP ||= (async () => {
    const put = (tag, at) =>
      new Promise((ok, ng) => {
        const e = Object.assign(document.createElement(tag), at, { onload: ok, onerror: ng });
        document.head.appendChild(e);
      });
    const [r] = await Promise.all([
      within(fetch(MAP_STYLE), 15e3), // 返事が来ないときも「読み込めませんでした」を出す
      put('link', { rel: 'stylesheet', href: GL + 'maplibre-gl.css' }),
      put('script', { src: GL + 'maplibre-gl.js' })
    ]);
    if (!r.ok) throw r.status;
    const st = await r.json();
    await put('script', { src: 'vendor/maplibre-gl-leaflet-0.1.4/leaflet-maplibre-gl.js' });
    const paint = {
      'landcover-wood': { 'fill-color': '#add19e', 'fill-opacity': 0.75 },
      'landcover-grass': { 'fill-color': '#cdebb0', 'fill-opacity': 0.9 },
      'landcover-grass-park': { 'fill-color': '#c8facc', 'fill-opacity': 0.9 },
      park: { 'fill-color': '#c8facc', 'fill-opacity': 0.5 },
      water: { 'fill-color': '#aad3df' },
      background: { 'background-color': ['interpolate', ['linear'], ['zoom'], 4, '#dfe8cf', 8, '#f8f4f0'] } // 引いた地図には森の色がないので、陸をうすい緑にする
    };
    st.layers = st.layers.filter(l => !/shield|ferry/.test(l.id));
    for (const l of st.layers) {
      if (paint[l.id]) Object.assign(l.paint, paint[l.id]);
      if (/^(bridge-)?railway$/.test(l.id))
        Object.assign(l.paint, {
          'line-color': '#858585',
          'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 9, 0.6, 14, 1.8, 20, 4]
        });
      if (/name/.test(JSON.stringify(l.layout?.['text-field'] || '')))
        l.layout['text-field'] = ['coalesce', ['get', 'name:ja'], ['get', 'name']];
    }
    return st;
  })().catch(e => {
    baseP = null;
    throw e;
  }));
}
async function addBase(map) {
  const st = await loadBase();
  if (map !== lmap) return;
  const base = L.maplibreGL({ style: structuredClone(st), padding: 0.3 }),
    bad = on => {
      if (map !== lmap || map.base !== base || mapBad.has('base') === on) return;
      mapBad[on ? 'add' : 'delete']('base');
      mapHint('');
    };
  try {
    base.addTo(map);
  } catch (e) {
    // 絵を描けない端末。作りかけの絵が残ると、次に地図を片づけるときにエラーになる
    base.onRemove = () => base._container?.remove();
    map.removeLayer(base);
    throw e;
  }
  map.base = base;
  const gl = base.getMaplibreMap();
  let drawn = false,
    lost = false;
  gl.on('data', e => {
    if (!e.tile) return;
    drawn = true;
    if (!lost) bad(false);
  });
  // 道路などの絵が1枚も届かないままなら、知らせる
  gl.on('error', () => setTimeout(() => !drawn && bad(true), 3000));
  // 端末が絵の描き場所を取り上げると、水色とピンだけになる。もどらなければ、絵だけ作り直す（1回だけ。2026-12-27 点検）
  gl.on('webglcontextlost', () => {
    lost = true;
    setTimeout(() => {
      if (!lost || map !== lmap || map.base !== base) return;
      if (map.again) return bad(true);
      map.again = true;
      map.removeLayer(base);
      map.base = null;
      addBase(map).catch(e => {
        console.warn(e);
        mapBad.add('base');
        mapHint('');
      });
    }, 1500);
  });
  gl.on('webglcontextrestored', () => {
    lost = false;
    bad(false);
  });
}
// 絵は地図より先に外す（逆だと、部品の中でエラーになって地図が片づかない）
function killMap(map) {
  map.base?.remove();
  map.remove();
}
function loadLeaflet() {
  if (window.L && L.markerClusterGroup) return Promise.resolve();
  if (leafP) return leafP;
  leafP = new Promise((ok, ng) => {
    const c = document.createElement('link');
    c.rel = 'stylesheet';
    c.href = LEAF + 'leaflet.css';
    document.head.appendChild(c);
    const MC = 'vendor/leaflet.markercluster-1.5.3/';
    const c2 = document.createElement('link');
    c2.rel = 'stylesheet';
    c2.href = MC + 'MarkerCluster.css';
    document.head.appendChild(c2);
    const j = document.createElement('script');
    j.src = LEAF + 'leaflet.js';
    j.onload = () => {
      const k = document.createElement('script');
      k.src = MC + 'leaflet.markercluster.js';
      k.onload = () => {
        pinClusters();
        ok();
      };
      k.onerror = () => {
        leafP = null;
        ng('地図を読み込めませんでした');
      };
      document.head.appendChild(k);
    };
    j.onerror = () => {
      leafP = null;
      ng('地図を読み込めませんでした');
    };
    document.head.appendChild(j);
  });
  return leafP;
}
// まとまりの数字は、まん中ではなく、日記がいちばん多い場所に出す（日記のない駅の上に「1」が出ないように。2026-12-27 点検）
function pinClusters() {
  const P = L.MarkerCluster?.prototype;
  if (!P || P.byDiary) return;
  P.byDiary = true;
  const old = P._recalculateBounds;
  P._recalculateBounds = function () {
    old.call(this);
    const top = [...this._markers, ...this._childClusters.map(c => c._top)]
      .filter(m => m?.options.w)
      .sort((a, b) => b.options.w - a.options.w)[0];
    this._top = top;
    if (top) this._latlng = top.getLatLng();
  };
}
const normLm = t =>
  String(t || '')
    .replace(/[\s　]/g, '')
    .replace(/^(JR|ＪＲ)/, '')
    .replace(/駅$/, '');
let poiEls = null,
  poiT = null,
  clus = null,
  poiBusy = false;
// 読めなかったものがあるあいだは、ほかの一言より先に、やり直すボタンを出す
const MAP_PARTS = { base: '地図の絵', lms: '日記のある場所', poi: '駅や名所の印' },
  mapBad = new Set();
const mapHint = t => {
  const h = $('#pmh');
  if (!h) return;
  if (!mapBad.size) {
    if (t === LOAD) h.innerHTML = t;
    else h.textContent = t;
    return;
  }
  h.innerHTML = `${[...mapBad].map(k => MAP_PARTS[k]).join('・')}を読み込めませんでした。 <a href="#" data-re style="color:var(--ink);font-weight:600;text-decoration:none">もう一度読み込む</a>`;
  h.querySelector('a').onclick = async ev => {
    ev.preventDefault();
    const l = mapBad.has('lms');
    mapBad.clear();
    mapHint(LOAD);
    if (l) await loadLandmarks();
    if (view === 'places') drawMap();
  };
};
function schedulePois() {
  clearTimeout(poiT);
  poiT = setTimeout(loadPois, 300);
}
// 日本の主要な駅・名所（約2,300か所）を一度だけまとめて読みこむ
async function loadPois() {
  if (!lmap) return;
  if (poiEls) {
    drawPois();
    return;
  }
  if (poiBusy) return;
  poiBusy = true;
  mapHint(LOAD);
  try {
    const rows = await rpc('poi_all', {});
    if (rows && rows.length) ls.set('poi', { t: _realNow(), rows });
    poiPut(rows);
  } catch (e) {
    poiBusy = false;
    mapBad.add('poi');
    mapHint('');
    drawNear();
    return;
  }
  poiBusy = false;
  mapBad.delete('poi');
  if (!lmap) return;
  drawPois();
  if (here && !PLS.moved && !plKept) goHere(true); // まわりの場所が分かったので、見やすい広さに合わせる
}
const poiPut = rows =>
  (poiEls = (rows || []).map(r => ({ type: 'wd', id: r[0], lat: +r[2], lon: +r[3], tags: { name: r[1] } })));
// この端末に残っている一覧（3日まで）
function poiOld() {
  const old = ls.get('poi', null);
  if (!poiEls && old && old.t > _realNow() - 3 * 864e5 && old.t <= _realNow()) poiPut(old.rows);
}
function pinIcon(kind, n) {
  return L.divIcon({
    className: 'pinic ' + kind,
    html: `<span>${IC.place}${n ? `<i>${n}</i>` : ''}</span>`,
    iconSize: [38, 38],
    iconAnchor: [19, 36]
  });
}
let hiM = null,
  hidUnder = [],
  picked = '', // 地図を寄せた場所。もう一度おすと日記がひらく（2026-12-24 ユーザー決定）。地図を手で動かすと忘れる
  flying = false;
const placeId = c => c.lmid || c.key;
const markPick = () =>
  document.querySelectorAll('[data-pl]').forEach(b => b.classList.toggle('pk', b.dataset.pl === picked));
const unpick = () => {
  if (!picked || flying) return;
  picked = '';
  markPick();
  mapHint('');
};
const enterPlace = c =>
  guard(async () => {
    const at = stayed(),
      id = c.lmid || (await rpc('open_landmark', { p_key: c.key, p_name: c.name, p_lat: c.lat, p_lng: c.lng }));
    if (at()) location.hash = 'lm-' + id;
  });
function flyToLm(c) {
  if (!lmap) {
    if (c.lmid) location.hash = 'lm-' + c.lmid;
    else openPoi(c.key, c.name, c.lat, c.lng);
    return;
  }
  if (picked && picked === placeId(c)) return enterPlace(c);
  picked = placeId(c);
  markPick();
  if (hiM) lmap.removeLayer(hiM);
  hidUnder.forEach(m => m.setOpacity(1));
  hidUnder = [];
  const near = m => {
    const p = m.getLatLng?.();
    return p && Math.abs(p.lat - c.lat) < 2e-4 && Math.abs(p.lng - c.lng) < 2e-4;
  };
  try {
    clus &&
      clus.eachLayer(m => {
        if (near(m)) {
          m.setOpacity(0);
          hidUnder.push(m);
        }
      });
    lmap.eachLayer(m => {
      if (m instanceof L.Marker && m !== hiM && near(m) && !hidUnder.includes(m)) {
        m.setOpacity(0);
        hidUnder.push(m);
      }
    });
  } catch (e) {}
  hiM = L.marker([c.lat, c.lng], {
    zIndexOffset: 1000,
    icon: L.divIcon({
      className: 'hipin',
      html: `<span>${IC.place}</span><b>${esc(c.name)}</b>`,
      iconSize: [44, 44],
      iconAnchor: [22, 42]
    })
  })
    .addTo(lmap)
    .on('click', () => enterPlace(c));
  PLS.moved = true;
  if (PLS.stop === 2) plTo(1);
  plGo(c, 16, 0.8);
  // 1回目は地図を寄せるだけなので、もう一度押せばひらくことを伝える（2026-12-27 点検91）
  mapHint(`もう一度「${c.name}」を押すと、日記がひらきます`);
}
let poiList = [];
let poiDrawn = null;
function drawPois() {
  if (!lmap || !clus || !poiEls) return;
  if (poiDrawn !== clus) {
    poiDrawn = clus;
    const seen = [],
      add = [];
    poiEls.forEach(e => {
      const lat = e.lat,
        lng = e.lon,
        name = e.tags.name;
      if (lat == null || !name) return;
      const nz = normLm(name),
        pt = { lat, lng };
      if (lms.some(l => normLm(l.name) === nz && distM(l, pt) < 1500)) return;
      const it = { n: nz, lat, lng, name, key: `${e.type}/${e.id}` };
      seen.push(it);
      add.push(
        L.marker([lat, lng], { icon: pinIcon('emp'), title: name, poi: true }).on('click', () =>
          openPoi(it.key, name, lat, lng)
        )
      );
    });
    if (clus.addLayers) clus.addLayers(add);
    else add.forEach(m => clus.addLayer(m));
    poiList = seen;
    mapHint('');
  }
  drawNear();
}
function drawNear() {
  const box = $('#pnear');
  if (!box || !lmap || (picked && box.innerHTML)) return; // 寄せたあとに並びが変わると、2回目に別の場所をおしてしまう
  const see = plSee(),
    at = here && lmap.latLngToContainerPoint([here.lat, here.lng]),
    inView = at && at.x > 0 && at.x < innerWidth && at.y > 0 && at.y < see;
  const base = inView ? here : lmap.containerPointToLatLng([lmap.getSize().x / 2, see / 2]);
  const all = lms.map(l => ({ ...l, lm: 1 }));
  // まわりに何もない所では、日記のある場所だけを並べる
  const near = (farFrom(base) > FAR_M ? all : [...all, ...poiList])
    .sort((a, b) => distM(base, a) - distM(base, b))
    .slice(0, 12);
  box.innerHTML = near.length
    ? `<div class="grp">${near.map((x, i) => `<button class="nr" data-poi="${i}" data-pl="${esc(x.lm ? x.id : x.key)}" style="width:100%;border:0;background:none;text-align:left"><span class="av pav" style="--c:${x.lm ? '#00734a' : 'var(--fill)'}">${IC.place}</span><div class="nm"><div><b>${esc(x.name)}</b>${x.lm ? `<span class="md">日記 ${x.n}件</span>` : ''}</div><p>${nearTxt(x)}</p></div>${IC.chev}</button>`).join('')}</div>`
    : '';
  box.querySelectorAll('[data-poi]').forEach(
    b =>
      (b.onclick = () => {
        const x = near[+b.dataset.poi];
        flyToLm(
          x.lm
            ? { lat: x.lat, lng: x.lng, name: x.name, lmid: x.id }
            : { lat: x.lat, lng: x.lng, name: x.name, key: x.key }
        );
      })
  );
}
async function openPoi(key, name, lat, lng) {
  const d = here ? distM(here, { lat, lng }) : null;
  const why =
    d == null || lmFar
      ? ''
      : d <= 200
        ? 'ここでひらけます。'
        : `ここから約${distTxt(d)}。200m以内に近づくとひらけます。`;
  if (!(await ask(`<b>${esc(name)}</b>まだ日記はありません。${why}`, 'ひらく'))) return;
  guard(async () => {
    if (!approved) throw INVITE_ONLY;
    const at = stayed(),
      id = await rpc('open_landmark', { p_key: key, p_name: name, p_lat: lat, p_lng: lng });
    if (at()) location.hash = 'lm-' + id;
  });
}
/* 地図の画面（2026-12-28 ユーザー決定）：地図を画面いっぱいに広げ、さがすらんと一覧は、下から引き上げる板に入れる。
   板は3つの高さで止まる：いちばん下（さがすらんだけ）・まん中・上いっぱい。高さは css の --t（板の上のはし）で、現在地のボタンと地図の出典もいっしょに動く */
const PLS = { stop: 1, t: 0, n: 0, fly: 0, moved: false }; // moved＝自分で地図や場所を動かした。そのあとは、勝手に現在地へもどさない
const plStops = () => {
  const h = $('.plw')?.clientHeight || 0;
  return [h - 164, h - Math.min(382, h * 0.6), 10];
};
function plTo(i, ms = 500) {
  const w = $('.plw');
  if (!w) return;
  PLS.stop = i;
  PLS.t = plStops()[i];
  w.style.setProperty('--ms', (RM ? 0 : ms) + 'ms');
  w.style.setProperty('--t', PLS.t + 'px');
  w.classList.toggle('full', i === 2);
  if (i !== 2) $('.plb').scrollTop = 0;
}
// 板にかくれない、見えている地図の高さ
const plSee = () => {
  const [low, mid] = plStops();
  return PLS.stop === 0 ? low : mid;
};
function plDrag() {
  const w = $('.plw'),
    p = $('.pls'),
    b = $('.plb');
  let g = null;
  p.addEventListener(
    'touchstart',
    e => {
      const t = e.touches[0];
      g = e.touches.length > 1 ? null : { x: t.clientX, y: t.clientY, t0: PLS.t, in: b.contains(e.target), P: [] };
    },
    { passive: true }
  );
  p.addEventListener(
    'touchmove',
    e => {
      if (!g || g.no) return;
      const t = e.touches[0],
        dy = t.clientY - g.y;
      if (!g.on) {
        if (Math.hypot(t.clientX - g.x, dy) < 7) return;
        if (g.in) document.activeElement?.blur(); // 一覧を送りはじめたら、キーボードをしまう
        // 上いっぱいのときは、一覧を送る。いちばん上まで送ってあれば、下へ引くと板が下がる
        if (Math.abs(t.clientX - g.x) > Math.abs(dy) || (PLS.stop === 2 && g.in && (dy < 0 || b.scrollTop > 0))) {
          g.no = true;
          return;
        }
        g.on = true;
        g.y = t.clientY;
        document.activeElement?.blur();
        w.style.setProperty('--ms', '0ms');
        w.classList.remove('full');
      }
      e.preventDefault();
      const [low, , top] = plStops();
      let y = g.t0 + t.clientY - g.y;
      if (y < top) y = top - (top - y) * 0.2;
      if (y > low) y = low + (y - low) * 0.3;
      PLS.t = y;
      w.style.setProperty('--t', y + 'px');
      g.P.push([performance.now(), t.clientY]);
      while (g.P.length > 2 && g.P.at(-1)[0] - g.P[0][0] > 90) g.P.shift();
    },
    { passive: false }
  );
  const end = () => {
    const s = g;
    g = null;
    if (!s?.on) return;
    const [t0, y0] = s.P[0],
      [t1, y1] = s.P.at(-1),
      v = performance.now() - t1 > 80 ? 0 : (y1 - y0) / Math.max(1, t1 - t0),
      to = PLS.t + v * 180, // はじいた勢いの先で、いちばん近い高さに止まる
      S = plStops();
    plTo(S.reduce((n, y, i) => (Math.abs(y - to) < Math.abs(S[n] - to) ? i : n), 0));
  };
  p.addEventListener('touchend', end);
  p.addEventListener('touchcancel', end);
  // 取っ手を押しても、上がり下がりする（指で引けない人と、パソコンのため）
  $('.plg').onclick = () => plTo(PLS.stop === 2 ? 1 : PLS.stop + 1);
}
// さがすらんを押したとき：板を上いっぱいに上げ、キーボードが出ているあいだも、帯の下で止める。
// そのまま入力を始めると、iPhone は「押す前の低い所にあるらん」を見せようと画面ごと押し上げるので、
// 板が上がる分と重なって、らんが画面の外へ出てしまう（2026-12-28 本人の録画）
function plKeys() {
  const q = $('#lmQ'),
    vv = window.visualViewport;
  q.onfocus = () => plTo(2);
  q.onmousedown = e => {
    if (document.activeElement === q) return;
    e.preventDefault();
    q.focus({ preventScroll: true });
  };
  if (!vv) return;
  let up = 0;
  // それでも画面が押し上げられたら、その分だけ下げて合わせる。一覧は、キーボードの上まで送れるようにする
  const fit = () => {
    const on = document.activeElement === q && vv.scale < 1.01;
    if (!on && !up) return;
    up = on ? Math.max(0, Math.round(vv.offsetTop + scrollY)) : 0;
    app.style.transform = up ? `translateY(${up}px)` : '';
    $('.plb').style.paddingBottom = on ? Math.max(0, innerHeight - vv.height) + 24 + 'px' : '';
  };
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
  unsub.push(() => {
    vv.removeEventListener('resize', fit);
    vv.removeEventListener('scroll', fit);
    app.style.transform = '';
  });
  q.onblur = () => {
    $('.plb').style.paddingBottom = '';
    fit();
  };
}
// 見えている所のまん中に場所が来るように、板にかくれる分だけ、地図の中心を下へずらす
const plMid = (p, z) => lmap.unproject(lmap.project([p.lat, p.lng], z).add([0, (lmap.getSize().y - plSee()) / 2]), z);
const farFrom = p => Math.min(...[...lms, ...(poiEls || [])].map(x => distM(p, { lat: x.lat, lng: x.lng ?? x.lon })));
const FAR_M = 6e4; // いちばん近い場所がこれより遠ければ、まわりには何もない（海外など）
// 現在地のまわりの場所が5つ入る広さ。近すぎ・遠すぎにはしない。まわりに何もないときは、町が分かる広さ
function hereZoom() {
  const d = [...lms, ...(poiEls || [])]
    .map(x => distM(here, { lat: x.lat, lng: x.lng ?? x.lon }))
    .sort((a, b) => a - b);
  if (!d.length || d[0] > FAR_M) return 13;
  const px = Math.min(innerWidth / 2 - 34, plSee() / 2 - 44),
    m = d[Math.min(4, d.length - 1)];
  return Math.min(16, Math.max(11, Math.log2((px * 156543 * Math.cos((here.lat * Math.PI) / 180)) / m)));
}
// 場所 p へ地図を動かす。とても遠いときは、飛ばずに、うすれて入れかわる
function plGo(p, z, ms) {
  const m = lmap,
    c = plMid(p, z);
  PLS.fly = ++PLS.n;
  const n = PLS.n,
    done = () => {
      if (PLS.fly === n) flying = false;
    };
  flying = true;
  if (RM || distM(p, m.getCenter()) < 3e5) {
    m.once('moveend', done);
    if (RM) m.setView(c, z, { animate: false });
    else m.flyTo(c, z, { duration: ms });
    return;
  }
  const el = m.getContainer();
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }).finished.then(a => {
    if (lmap !== m) return;
    m.setView(c, z, { animate: false });
    done();
    a.cancel();
    fade(el, 0, 1, { duration: 420 });
  });
}
function goHere(fly) {
  if (!lmap || !here) return;
  hereDot();
  const z = hereZoom();
  if (fly) plGo(here, z, 0.8);
  else lmap.setView(plMid(here, z), z, { animate: false });
}
let dotM = null;
function hereDot() {
  if (!lmap || !here) return;
  if (dotM?._map === lmap) return dotM.setLatLng([here.lat, here.lng]);
  dotM = L.circleMarker([here.lat, here.lng], {
    radius: 8,
    color: '#fff',
    weight: 3,
    fillColor: '#0a84ff',
    fillOpacity: 1
  }).addTo(lmap);
}
// 日記のある場所と、駅・名所のピン
function drawPins() {
  if (!lmap) return;
  if (clus) lmap.removeLayer(clus);
  clus = !L.markerClusterGroup
    ? L.layerGroup()
    : L.markerClusterGroup({
        showCoverageOnHover: false,
        maxClusterRadius: 56,
        spiderfyOnMaxZoom: true,
        chunkedLoading: true,
        iconCreateFunction: c => {
          const n = c.getAllChildMarkers().reduce((t, m) => t + (m.options.w || 0), 0); // 数字は日記の数。日記のない駅や名所は数えない
          const sz = n < 100 ? 32 : 38;
          return L.divIcon({
            className: 'clu' + (n ? ' lm' : ''),
            html: `<span style="width:${sz}px;height:${sz}px">${n || IC.place}</span>`,
            iconSize: [sz, sz]
          });
        }
      });
  lmap.addLayer(clus);
  lms.forEach(l =>
    clus.addLayer(
      L.marker([l.lat, l.lng], { icon: pinIcon('lm', l.n), w: l.n, title: l.name }).on('click', () => {
        location.hash = 'lm-' + l.id;
      })
    )
  );
  drawPois();
}
// ひらいたときの広さ。場所の日記からもどったときは、見ていた所のまま。
// 現在地が分からないときは、日記のある場所が全部入る広さ
let plLast = null;
function firstView() {
  if (plLast) lmap.setView(plLast.c, plLast.z, { animate: false });
  else if (here) goHere();
  else if (lms.length > 1)
    lmap.fitBounds(
      lms.map(l => [l.lat, l.lng]),
      {
        paddingTopLeft: [40, 40],
        paddingBottomRight: [40, lmap.getSize().y - plSee() + 40],
        maxZoom: 15,
        animate: false
      }
    );
  else if (lms.length) lmap.setView(plMid(lms[0], 14), 14, { animate: false });
  else lmap.setView(plMid({ lat: 36.2, lng: 138.2 }, 5), 5, { animate: false });
}
function drawMap() {
  const el = $('#pmap');
  if (!el) return;
  return loadLeaflet()
    .then(() => {
      if (!el.isConnected) return;
      if (lmap) {
        killMap(lmap);
        lmap = null;
      }
      clus = null;
      const m = (lmap = L.map(el, { zoomControl: false, attributionControl: true, maxZoom: 19, zoomSnap: 0 }));
      m.attributionControl.setPrefix(false);
      // 画面が切りかわる途中で地図を作ると、大きさが0のまま絵が描かれず、青いだけになる。落ち着いたら大きさを測り直す（2026-12-27 点検91）
      const fit = () => lmap === m && m.invalidateSize();
      setTimeout(fit, 300);
      setTimeout(fit, 900);
      if (window.ResizeObserver)
        new ResizeObserver(() => {
          fit();
          if (lmap === m) plTo(PLS.stop, 0);
        }).observe(el);
      addBase(m).catch(e => {
        console.warn(e);
        mapBad.add('base');
        mapHint('');
      });
      firstView();
      hereDot();
      picked = '';
      flying = false;
      markPick();
      m.on('dragstart zoomstart', () => {
        if (!flying) PLS.moved = true;
        unpick();
      });
      m.on('moveend', () => {
        plLast = { c: m.getCenter(), z: m.getZoom() };
        schedulePois();
      });
      drawPins();
      schedulePois();
    })
    .catch(e => {
      el.innerHTML = failBox(esc(String(e)));
      retry(el, () => {
        el.innerHTML = '';
        drawMap();
      });
    });
}
const distM = (a, b) => {
  const R = 6371000,
    r = x => (x * Math.PI) / 180;
  const dl = r(b.lat - a.lat),
    dg = r(b.lng - a.lng);
  const h = Math.sin(dl / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dg / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
// 距離の制限をなくした場所か（2026-12-27）。半径（landmarks.radius_m）が地球の半周より大きければ、どこからでもひらける
// なくすのも戻すのも、本番の半径を変えるだけ（supabase/2026-12-27-kyori-nashi.sql・2026-12-27-kyori-modosu.sql）
const lmFree = l => l?.radius_m >= 3e7;
// 制限のない場所にいることにする（30分）。今いる場所は使わず、送らない
const lmPass = l => rpc('enter_landmark', { p_id: l.id, p_lat: l.lat, p_lng: l.lng });
const nearTxt = x =>
  !here ? '' : !lmFree(x) && distM(here, x) <= 200 ? 'ここでひらけます' : '約' + distTxt(distM(here, x));
let lmFar = false, // 距離の制限がないか（まだ日記のない場所の案内に使う）
  lms = [],
  favLms = [],
  favSet = new Set();
async function loadFavs() {
  try {
    const r = await q(sb.from('lm_favs').select('landmark_id,at').eq('user_id', me).order('at', { ascending: false }));
    favSet = new Set(r.map(x => x.landmark_id));
    const ls2 = r.length
      ? await q(
          sb
            .from('landmarks')
            .select('id,name,lat,lng,radius_m')
            .in(
              'id',
              r.map(x => x.landmark_id)
            )
        )
      : [];
    const by = Object.fromEntries(ls2.map(x => [x.id, x]));
    favLms = r.map(x => by[x.landmark_id]).filter(Boolean);
  } catch (e) {
    console.warn(e);
  }
}
async function loadLandmarks() {
  try {
    const [ls2, cs] = await Promise.all([
      q(sb.from('landmarks').select('id,name,lat,lng,radius_m')),
      rpc('landmark_counts')
    ]);
    const cn = {};
    (cs || []).forEach(c => (cn[c.landmark_id] = c));
    lmFar = (ls2 || []).some(lmFree);
    lms = (ls2 || [])
      .map(l => ({ ...l, n: cn[l.id]?.n || 0, last: cn[l.id] ? Date.parse(cn[l.id].last_at) : 0 }))
      .filter(l => l.n > 0);
    mapBad.delete('lms');
  } catch (e) {
    console.warn(e);
    mapBad.add('lms');
  }
}
let plKept = false; // 場所の日記からもどって、見ていた所をそのまま出している
async function openPlaces() {
  plKept = view === 'lm' && !!plLast;
  if (!plKept) plLast = null;
  view = 'places';
  stopSubs();
  const drawFavs = () => {
    $('#pfav').innerHTML = favLms.length
      ? `<div class="grp" aria-label="お気に入り">${[...favLms]
          .sort((a, b) => (here ? distM(here, a) - distM(here, b) : 0))
          .map(
            l =>
              `<a class="nr" href="#lm-${esc(l.id)}" data-fav="${esc(l.id)}" data-pl="${esc(l.id)}"><span class="av pav" style="--c:#f2a900">${IC.starOn}</span><div class="nm"><div><b>${esc(l.name)}</b></div><p>${nearTxt(l)}</p></div>${IC.chev}</a>`
          )
          .join('')}</div>`
      : '';
    app.querySelectorAll('[data-fav]').forEach(
      x =>
        (x.onclick = ev => {
          const l = favLms.find(f => f.id === x.dataset.fav);
          if (!l || !lmap) return;
          ev.preventDefault();
          flyToLm({ lat: l.lat, lng: l.lng, name: l.name, lmid: l.id });
        })
    );
    markPick();
  };
  app.innerHTML = `${topNav()}<div class="plw"><h1 class="live">みんなの日記</h1><div id="pmap" class="pmap" role="region" aria-label="みんなの日記の地図"></div><button class="nbtn" id="pLoc" aria-label="現在地へ">${IC.loc}</button><section class="pls"><button class="plg" aria-label="一覧を広げる・たたむ"></button><div class="joinrow"><button class="btn sub icb" id="lmS" aria-label="探す">${IC.search}</button><input type="text" id="lmQ" maxlength="40" enterkeyhint="search" autocomplete="off" placeholder="駅・名所" aria-label="探す場所の名前">${CLR}</div><p id="pmh" class="foot"></p><div class="plb"><div id="pfav"></div><div id="pnear"></div></div></section></div>`;
  PLS.moved = false;
  plTo(plKept ? Math.min(1, PLS.stop) : 1, 0);
  plDrag();
  drawFavs();
  tabs('places');
  plKeys();
  $('#lmQ').onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      $('#lmS').click();
    }
  };
  $('#lmS').onclick = e =>
    guard(async () => {
      if (!approved) throw INVITE_ONLY;
      const name = $('#lmQ').value.trim();
      if (!name) throw '場所の名前を入力してください';
      const c = await choosePlace(name, true);
      if (!c) return;
      if (!c.key && !c.lmid) throw 'ここには置けません';
      $('#lmQ').blur();
      flyToLm({ ...c, name: c.name || name });
    }, e.currentTarget);
  $('#pLoc').onclick = () =>
    guardLite(async () => {
      unpick();
      if (here) goHere(true);
      hereAt = Date.now();
      const was = here;
      setHere(await whereAmI());
      if (view === 'places' && (!was || distM(was, here) > 50)) goHere(true);
    });
  const box = $('#pmap'),
    on = () => view === 'places' && box.isConnected; // 待っているあいだに、ほかの画面へ移っていないか
  poiOld();
  // 最初から現在地を中心に出せるように、分かるまで少しだけ待つ（許可を聞いているあいだは待たない）
  const was = here,
    loc = hereOld()
      .then(async old => {
        if (!old) return;
        hereAt = Date.now();
        setHere(await whereAmI());
      })
      .then(
        () => true,
        () => false
      );
  if (!here && !plKept) await Promise.race([loc, wait(1200)]);
  if (!on()) return;
  const map = drawMap(),
    shown = here;
  if (!ready || !me) return;
  try {
    await Promise.all([refreshInfo(), loadLandmarks(), loadFavs()]);
  } catch (e) {}
  await map;
  if (!on()) return;
  drawFavs();
  drawPins();
  if (!PLS.moved && !plKept && lmap) {
    if (here) goHere(true);
    else {
      plLast = null;
      firstView();
    }
  }
  const ok = await loc;
  if (!on()) return;
  if (!here) return mapHint(ok ? '' : '今いる場所が分かりません。');
  // ほとんど動いていなければ、見ている地図はそのままにする
  if (shown && distM(shown, here) < 50 && was === shown) return;
  drawFavs();
  hereDot();
  drawNear();
  if (!PLS.moved && !plKept && (!shown || distM(shown, here) > 50)) goHere(true);
}

/* ---------- 場所の街の絵 ---------- */
// 場所をひらいたときの、上の絵（2026-12-26 ユーザー決定「その場所の街」）。描くのは js/city.js。描いた絵は端末に12枚まで残す
// 太陽の高さと向き（北から時計まわり）。度
function sunAt(lat, lng, at) {
  const rad = Math.PI / 180,
    d = at / 864e5 - 10957.5,
    g = (357.529 + 0.98560028 * d) * rad,
    L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad,
    e = 23.439 * rad,
    ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)),
    dec = Math.asin(Math.sin(e) * Math.sin(L)),
    H = (((18.697374558 + 24.06570982441908 * d) * 15 + lng) * rad - ra) % (2 * Math.PI),
    a = lat * rad;
  return {
    alt: Math.asin(Math.sin(a) * Math.sin(dec) + Math.cos(a) * Math.cos(dec) * Math.cos(H)) / rad,
    az: Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(a) - Math.sin(a) * Math.cos(H)) / rad
  };
}
const moodAt = s => (s.alt > 10 ? 'day' : s.alt > -6 ? 'dusk' : 'night');
let cityUrl = '',
  cityFell = null, // 前にアプリごと落ちた回数
  cityBusy = 0; // いま描いている数
// 描いているあいだだけ、落ちた印を付けておく。アプリを離れているあいだは外す（後ろで片づけられても、落ちたことにしない）
const cityMark = e => ls.set('cityfell', cityFell + (cityBusy && !document.hidden && e?.type !== 'pagehide' ? 1 : 0));
addEventListener('pagehide', e => cityBusy && cityMark(e));
document.addEventListener('visibilitychange', () => cityBusy && cityMark());
async function cityPic(l, w, h) {
  const now = Date.now(),
    sun = sunAt(l.lat, l.lng, now),
    mood = moodAt(sun),
    dpr = Math.min(devicePixelRatio || 1, 2.5),
    name = `city/2/${l.id}/${mood}${sun.az < 0 ? '-am' : ''}/${new Date(now).getMonth()}/${w}x${h}@${dpr}`,
    key = new URL(name, location.href).href;
  const box = await caches.open('duari-city').catch(() => null);
  const old = await box?.match(key).catch(() => null);
  if (old) return old.blob();
  // 描いている途中に2回続けてアプリごと落ちた端末では、もう描かない（空の色だけにする）
  cityFell ??= ls.get('cityfell', 0);
  if (cityFell > 1) return null;
  const { drawCity } = await import('./city.js' + VER);
  cityBusy++;
  cityMark();
  const b = await drawCity({
    lat: l.lat,
    lng: l.lng,
    w,
    h,
    dpr,
    sun,
    mood,
    at: now,
    dem: (NATIVE ? CFG.appUrl : '/') + 'dem'
  }).finally(() => {
    // 終わりまで来た（描けなかったときも、落ちてはいない）
    cityBusy--;
    cityFell = 0;
    cityMark();
  });
  if (box)
    try {
      await box.put(key, new Response(b));
      const ks = await box.keys();
      for (const k of ks.slice(0, Math.max(0, ks.length - 12))) await box.delete(k);
    } catch (e) {} // 端末の空きがないときは、残さないだけ
  return b;
}
const cityPin = has =>
  `<svg class="cpin" viewBox="-1 -1 52 68" aria-hidden="true"><path d="M25 65C18 51 2 40 2 24a23 23 0 0 1 46 0c0 16-16 27-23 41z"/><circle cx="25" cy="24" r="15"/>${has ? '<path class="ln" d="M18 19h14M18 24h14M18 29h9"/>' : ''}</svg>`;
// 絵の入れ物。同じ場所の中で画面が動くときは、前の画面の物（from）の絵を引きつぐ
function cityBox(l, from) {
  const w = Math.min(innerWidth, 600),
    vh = app.clientHeight || innerHeight,
    h = from?.h || Math.round(Math.min(vh * 0.36, 360)), // 日記の紙が主役（2026-12-26 ユーザー「もっと日記するスペース欲しい」）
    e = document.createElement('div');
  e.h = h;
  document.documentElement.style.setProperty('--ch', h + 'px'); // 横へどく前の画面でも使う
  e.className = 'lmc ' + moodAt(sunAt(l.lat, l.lng, Date.now()));
  e.innerHTML = '<i></i><small>© OpenStreetMap</small>';
  const put = src => {
    const im = new Image();
    im.src = src;
    im.alt = '';
    im.decoding = 'sync';
    e.querySelector('i').append(im);
    return im;
  };
  // 画面が横から入り終わってから描く
  e.pic =
    from?.pic ||
    wait(RM ? 0 : 450)
      .then(() => view === 'lm' && lmId === l.id && cityPic(l, w, h))
      .then(async b => {
        if (!b || lmId !== l.id) return ''; // 描いているあいだに別の場所をひらいたら、そちらの絵を消さない
        if (cityUrl) URL.revokeObjectURL(cityUrl);
        const im = new Image();
        im.src = cityUrl = URL.createObjectURL(b);
        await im.decode();
        return cityUrl;
      })
      .catch(err => (console.warn(err), '')); // 描けないときは、空の色のまま
  const got = from?.querySelector('img');
  if (got) put(got.src);
  else
    e.pic.then(u => {
      if (!u || !e.isConnected) return;
      const im = put(u);
      if (!RM) fade(im, 0, 1, { duration: 900 });
    });
  return e;
}

/* ---------- 場所の日記 ---------- */
// 名前の枠：相手は黒、自分はワイン
const lmTag = (uid, nm, x = '', ex = '') =>
  `<${ex ? 'button' : 'span'} class="pn${uid === me ? ' me' : ''}${ex ? ' exn' : ''}"${ex}><span class="av" style="--c:${COLORS[hue(uid) % COLORS.length]}" aria-hidden="true">${esc(ch1(nm))}</span><b>${esc(nm)}</b>${x}</${ex ? 'button' : 'span'}>`;
// 書く紙：前の人の日記のすぐ下に、自分のらんがある（2026-12-26 ユーザー決定「つづきを書く形」）。キーボードの上におさまる。書きかけの文は残る（2026-12-24 総点検77）
// book：書く本（'0' は場所の名前の本）。fresh：新しい本を作る。先に題をきめてから、1行目を書く
function write(l, before, from, done, { book = '0', fresh, h, taken = [] } = {}) {
  const lk = 'lmd-' + l.id + (fresh ? '-new' : book === '0' ? '' : '-' + book),
    e = document.createElement('div');
  e.className = 'lmw';
  e.innerHTML = `<div class="nav"><button class="nbtn l" id="lmX" aria-label="閉じる">${IC.close}</button><span class="t">${esc(l.name)}</span><button class="send" id="lmGo">ここに置く</button></div><p class="lmr"></p>${fresh ? `<div class="lmt">${COVER}<input id="lmB" maxlength="20" placeholder="本の題" aria-label="本の題" autocomplete="off" enterkeyhint="next"></div>` : ''}<div class="nb cvd">${from?.querySelector(':scope > .lp') ? LEFT : ''}<div class="page paper one lmg"><div class="old" aria-hidden="true" inert></div><div class="ent me lme"><div class="ph">${lmTag(me, nameOf(me))}<span class="pt" id="lmN"></span></div><textarea class="ta" id="lmT" maxlength="200" rows="1" placeholder="${before.length ? 'つづきを、ひとこと' : '最初の、ひとこと'}" aria-label="日記"></textarea></div></div></div>`;
  before.forEach(x => e.querySelector('.old').append(x.cloneNode(true)));
  document.body.append(e);
  const t = $('#lmT'),
    p = e.querySelector('.nb'),
    g = e.querySelector('.lmg'),
    vv = window.visualViewport;
  // 紙の大きさは、読むときと同じまま変えない（2026-12-26 ユーザー「ノートが伸びるのは気持ち悪い」）。
  // キーボードに隠れる分だけ、紙の中を送って、書いている行を見せる
  p.style.height = (h || from.offsetHeight) + 'px';
  const fit = ev => {
    const h = vv ? vv.height : innerHeight;
    e.style.transform = vv && vv.offsetTop ? `translateY(${vv.offsetTop}px)` : '';
    g.style.paddingBottom = Math.max(0, p.offsetTop + p.offsetHeight - h) + 'px';
    t.style.height = 'auto';
    t.style.height = t.scrollHeight + 'px';
    // 途中を直しているときは動かさない
    if (t.selectionEnd === t.value.length)
      g.scrollTo({ top: g.scrollHeight, behavior: ev?.type === 'resize' && !RM ? 'smooth' : 'instant' });
    $('#lmN').textContent = `${t.value.length}/200`;
  };
  t.value = ls.get(lk, '');
  p.before(care(t));
  t.addEventListener('input', () => {
    ls.set(lk, t.value);
    fit();
  });
  const rule = x => (e.querySelector('.lmr').textContent = x + '本名や連絡先は書かないでください');
  rule('1日1回。');
  // 題をきめる
  const ti = $('#lmB'),
    title = () => ti.value.trim().replace(/\s+/g, ' ');
  const step1 = () => {
    e.classList.add('ttl');
    e.querySelector('.t').textContent = l.name;
    $('#lmGo').textContent = '次へ';
    rule('20字まで。');
  };
  if (fresh) {
    step1();
    ti.value = ls.get(lk + 't', '');
    // 20字までの題が、いつも1行におさまる大きさにする
    const size = () => (ti.style.fontSize = Math.min(24, (innerWidth - 40) / Math.max(1, ti.value.length)) + 'px');
    size();
    ti.oninput = () => {
      ls.set(lk + 't', ti.value);
      size();
    };
    ti.onkeydown = ev => {
      if (ev.key !== 'Enter' || ev.isComposing) return;
      ev.preventDefault();
      $('#lmGo').click();
    };
  }
  const next = () => {
    if (!title()) return tell('題を書いてください');
    if (taken.some(x => normLm(x) === normLm(title()))) return tell('同じ題の本があります');
    unsay(true);
    // 上の題とボタンは、薄くなってから次の言葉で出てくる
    const bar = ['.t', '#lmGo', '.lmr'].map(x => e.querySelector(x)),
      words = () => {
        bar[0].textContent = title();
        bar[1].textContent = 'ここに置く';
        rule('');
      },
      go = () => {
        e.classList.remove('ttl');
        t.focus({ preventScroll: true });
        fit();
      };
    if (RM) {
      words();
      return go();
    }
    // 表紙がそのまま大きくなってひらき、最初のページになる
    t.focus({ preventScroll: true });
    const L = [],
      box = e.querySelector('.lmt'),
      f = bookFly(box.querySelector('.cvr'), p, true, (x, k, o) => L.push(x.animate(k, { fill: 'both', ...o })));
    f.z.style.zIndex = 61;
    L.push(ti.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'both' }));
    L.push(box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, delay: 60, fill: 'both' }));
    e.style.pointerEvents = 'none';
    Promise.all(
      bar.map(x => x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).finished)
    ).then(
      () => {
        words();
        bar.forEach(x => {
          x.getAnimations().forEach(y => y.cancel());
          fade(x, 0, 1);
        });
      },
      () => 0
    );
    Promise.all(L.map(x => x.finished)).then(
      () => {
        e.style.pointerEvents = '';
        go();
        L.slice(-2).forEach(x => x.cancel());
        f.end();
      },
      () => 0
    );
  };
  (fresh ? ti : t).focus({ preventScroll: true });
  fit();
  vv?.addEventListener('resize', fit);
  vv?.addEventListener('scroll', fit);
  // 読んでいた紙が、そのまま上がってくる。閉じると元の所へおりる
  if (from) setTimeout(() => e.isConnected && !e._bye && (from.style.visibility = 'hidden'), 40); // 上がる紙が描けてから隠す
  const slide = back => {
    const y = from.getBoundingClientRect().top - p.getBoundingClientRect().top,
      o = { duration: 420, easing: EASE, fill: 'both', direction: back ? 'reverse' : 'normal' },
      move = (x, d) => x.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], o);
    [...g.children].forEach(x => g.scrollTop && move(x, g.scrollTop));
    // 紙と罫線は、読んでいたときのまま。引いて閉じるときは、引いて薄くなったところから消す
    [...e.children, ...g.querySelectorAll(':scope > .lme > *')].forEach(
      x => x !== p && fade(x, 0, getComputedStyle(x).opacity, o)
    );
    g.querySelectorAll('.old .lme > *').forEach(x => fade(x, 1, 0.6, o));
    e.animate([{ backgroundColor: 'transparent' }, {}], o);
    return move(p, y);
  };
  let still = RM || !from;
  if (!RM)
    from
      ? slide().finished.then(
          () => {
            if (e._bye) return;
            e.getAnimations({ subtree: true }).forEach(x => x.cancel()); // 残すと、引いても薄くならない
            still = true;
          },
          () => 0
        )
      : fade(e, 0, 1);
  const off = () => {
    vv?.removeEventListener('resize', fit);
    vv?.removeEventListener('scroll', fit);
  };
  const shut = () => {
    if (e._bye) return;
    off();
    if (!from) return bye(e);
    e._bye = 1;
    const end = () => {
      from.style.visibility = '';
      lift(e);
    };
    if (RM || swiped) return end();
    t.blur();
    e.style.pointerEvents = 'none';
    slide(true).onfinish = end;
  };
  layer(e, shut);
  $('#lmX').onclick = shut;
  // 紙を上か下に引いても閉じる。書きかけの文と題は残る（2026-12-27 ユーザー「ほかのところも同じように」）
  tug(e, {
    can: ev => (!still || e._bye || e.style.pointerEvents || ev.touches[0].clientX <= 24 ? null : tugRoom(ev, e)),
    hold: (y, tr) => {
      if (e._bye) return;
      const box = e.querySelector('.lmt');
      e.style.transition = tr ? 'background-color .3s' : 'none';
      e.style.backgroundColor = y ? `rgb(10 9 9 / ${1 - 0.55 * Math.min(1, Math.abs(y) / 320)})` : '';
      [...e.children].forEach(x => {
        const m = x === p || x === box;
        x.style.transition = tr ? `translate .3s ${SMOOTH}, opacity .3s` : 'none';
        if (m) x.style.translate = y ? `0 ${y}px` : '';
        else x.style.opacity = y ? Math.max(0, 1 - Math.abs(y) / 140) : '';
      });
    },
    close: shut
  });
  $('#lmGo').onclick = ev =>
    guard(async () => {
      if (e.classList.contains('ttl')) return next();
      const b = t.value.trim();
      if (!b) throw '何か書いてから置いてください';
      if (lmFree(l)) await lmPass(l); // 30分より長くひらいたままでも置けるように
      const k = await sure(
        'lm:' + lk,
        () =>
          say('write_landmark_note', {
            p_id: l.id,
            p_body: b,
            ...(fresh ? { p_title: title() } : book === '0' ? {} : { p_book: book })
          }),
        async () => {
          const x = (
            await q(sb.from('landmark_notes').select('author,body,at,book').eq('landmark_id', l.id).eq('author', me))
          ).find(x => x.body === b && Date.parse(x.at) > _realNow() - 6e5);
          return x && (x.book || true);
        }
      ).catch(x => {
        // 題が使えなかったら、題を直す所へもどす
        if (fresh && String(x?.message || x).includes('題')) step1();
        throw x;
      });
      ls.set(lk, '');
      if (fresh) ls.set(lk + 't', '');
      t.blur();
      const [top, my, old] = [p, g.querySelector(':scope > .lme'), g.firstElementChild].map(
          x => x.getBoundingClientRect().top
        ),
        was = { top, my, old, el: g.firstElementChild };
      off();
      if (view === 'lm' && lmId === l.id) {
        await done(was, k);
        p.style.visibility = 'hidden';
      }
      // 紙がおりるのに合わせて、下の画面が見えてくる
      e._bye = 1;
      e.style.pointerEvents = 'none';
      if (RM) e.remove();
      else fade(e, 1, 0, { duration: 420, easing: EASE, fill: 'both' }).onfinish = () => e.remove();
      hush(fresh ? '本を作りました' : '日記を置きました');
    }, ev.currentTarget);
}
// 本の表紙。題は表紙にのせず、下にそろえて置く（2026-12-26 ユーザー決定「A 本の下」）
const COVER = '<span class="cvr"><img src="img/cover.webp" alt=""></span>',
  COVER_R = 639 / 896;
// 本をひらいたときの紙の高さ（css の .lms と同じ。上138px・下107pxは2人のノートの画面と同じ）
const paperH = () =>
  Math.min(
    (app.clientWidth - 32) * 1.5,
    app.clientHeight - 245 - (parseFloat(getComputedStyle(app).paddingBottom) - 10)
  );
// ノートの1ページ。紙は2人のノートと同じ物（.nb と .paper）
const LM_BLANK = '<div class="ent"></div>'; // まだ何も書いていない紙
const LEFT = '<i class="lp"></i>'; // めくったページ。表紙の上、左側に残る
const lmPage = (h, dots = '', left) =>
  `<div class="lms"><div class="nb cvd">${left ? LEFT : ''}<div id="vw"><article class="page paper one">${h}</article></div></div></div><div class="lmd">${dots}</div>`;
let lmId = '',
  lmTurn = null, // ひらいている本のページ（めくるときに使う）
  lmBk = null, // ひらいている本。null は本が並ぶ画面、'0' は場所の名前の本
  lmCity = null, // 街の絵
  lmShelf = null, // 本が並ぶ画面の中身。本からもどるときに、すぐ出す
  lmLand = null; // いま作った本に置いた日記
async function openLandmark(id, bk = null) {
  const same = view === 'lm' && lmId === id && lmCity && app.contains(lmCity),
    was = lmBk,
    land = lmLand;
  view = 'lm';
  lmId = id;
  lmBk = bk;
  lmLand = null;
  if (!same) lmCity = null;
  let wrote = land && land.was, // いま書いた紙と日記のあった高さ
    seen = false, // 1回目は、いちばん新しいページをひらく
    came = 0; // 制限のない場所に入った時刻
  stopSubs();
  const gone = () => view !== 'lm' || lmId !== id || lmBk !== bk; // gone：読んでいるあいだに別の所をひらいた（2026-12-24 総点検84）
  if (same) {
    // 前の画面といっしょに動くので、街の絵は写しを使う（2人のノートと同じ、横から重なる動き）
    lmCity = cityBox({ id, ...lmShelf?.l }, lmCity);
    const c = lmShelf?.id === id ? lmShelf : null;
    if (c && !bk) drawLmShelf(c, was);
    else if (!wrote) {
      const t = c && (bk === '0' ? `${c.l.name}の日記` : c.sh.books.find(x => x.id === bk)?.title);
      app.innerHTML = `${c ? c.head(t || '', '<span class="nbtn"></span>', bk === '0' ? '' : c.l.name, bk) : ''}<div class="lmk">${lmPage(LM_BLANK)}</div><div class="lmf"></div>`;
    }
    app.classList.add('lm');
    app.prepend(lmCity);
  } else {
    app.innerHTML = `<div class="nav"><a class="nbtn l" href="#places" aria-label="戻る">${IC.back}</a><span class="t"></span><span class="nbtn"></span></div>${LOAD}`;
    tabs('');
  }
  const load = async () => {
    let l,
      pr,
      sh, // 並ぶ本
      ns,
      day; // この24時間に、全部の場所で書いた時刻（サーバーの上限は1日5つ）
    try {
      const nq = sb.from('landmark_notes').select('*').eq('landmark_id', id);
      [l, pr, sh, day, ns] = await Promise.all([
        q(sb.from('landmarks').select('id,name,lat,lng,radius_m').eq('id', id).maybeSingle()),
        q(sb.from('landmark_presence').select('until').eq('landmark_id', id).eq('user_id', me).maybeSingle()),
        rpc('landmark_shelf', { p_id: id }),
        q(
          sb
            .from('landmark_notes')
            .select('at')
            .eq('author', me)
            .gt('at', new Date(Date.now() - 864e5).toISOString())
            .order('at')
        ),
        bk ? q((bk === '0' ? nq.is('book', null) : nq.eq('book', bk)).order('at', { ascending: false }).limit(300)) : []
      ]);
      ns.reverse(); // 1冊の日記なので、古い順に読む
      if (ns.length) {
        const rs = await q(
          sb
            .from('lm_reactions')
            .select('note_id,user_id,kind,at')
            .in(
              'note_id',
              ns.map(n => n.id)
            )
        );
        ns.forEach(n => (n.reacts = rs.filter(r => r.note_id === n.id)));
        await markShut(ns, 'author');
      }
    } catch (e) {
      if (gone()) return;
      app.classList.remove('lm');
      app.innerHTML = `<div class="nav"><a class="nbtn l" href="${bk ? '#lm-' + esc(id) : '#places'}" aria-label="戻る">${IC.back}</a></div>${RETRY}`;
      retry(app, () => openLandmark(id, bk));
      return;
    }
    if (gone()) return;
    if (!l) {
      app.classList.remove('lm');
      app.innerHTML = `<div class="nav"><a class="nbtn l" href="#places" aria-label="戻る">${IC.back}</a></div>${nil('<path d="M12 21.500s-7-6.300-7-11.500a7 7 0 0 1 14 0c0 5.200-7 11.500-7 11.500z"/><circle cx="12" cy="10" r="2.500"/>', 'この場所は見つかりませんでした')}`;
      return;
    }
    // 制限のない場所は、ボタンを押さなくても、ひらいたときに入る
    if (lmFree(l) && !(pr && Date.parse(pr.until) > Date.now() + 6e5) && Date.now() - came > 6e5) {
      came = Date.now();
      const r = await lmPass(l).catch(() => null);
      if (gone()) return;
      if (r?.ok) return load();
    }
    if (!favLms.length && !favSet.size) {
      await loadFavs();
      if (gone()) return;
    }
    const book = bk && (bk === '0' ? { id: '0', title: `${l.name}の日記` } : sh.books.find(x => x.id === bk));
    // もうない本・題を見られない本（遠くにいる）は、並ぶ画面へ
    if (bk && !book) {
      lmShelf = null;
      return location.replace('#lm-' + id);
    }
    const until = pr ? Date.parse(pr.until) : 0,
      now = until > Date.now(),
      open = now || isOwner,
      mine = ns.filter(n => n.author === me),
      fav = favSet.has(id),
      full = day.length >= 5 && !isOwner, // 今日はもう書けない
      canWrite = now && !full && !mine.some(n => n.day === ymd()),
      L = open ? ns : mine,
      d = here && distM(here, { lat: l.lat, lng: l.lng });
    // まだ読めない日記があるか（地図を通らずに来たときは、数だけ聞く）
    let has = L.length > 0 || sh.total > 0;
    if (!has && !(open && bk)) {
      const c = lms.length ? lms : (await rpc('landmark_counts').catch(() => null)) || [];
      if (gone()) return;
      has = c.some(x => (x.landmark_id || x.id) === id && x.n > 0);
    }
    const limit = full
        ? `1日に5つまで。あと${roughly(Date.parse(day[day.length - 5].at) + 864e5 - Date.now())}で書けます・`
        : '',
      enter = `<button class="btn" id="lmIn">${lmFree(l) ? 'ひらく' : '今いる場所でひらく'}</button>`,
      head = (h, right, sub = '', b = bk) =>
        `<div class="nav"><a class="nbtn l" href="${b ? '#lm-' + esc(id) : '#places'}" aria-label="戻る">${IC.back}</a><span class="t">${esc(sub)}</span>${right}</div><h1 class="lmn" style="--n:${Math.max(4, [...h].length)}">${esc(h)}</h1>${cityPin(has)}`,
      scene = () => {
        app.classList.add('lm');
        if (!lmCity) lmCity = cityBox(l);
        app.prepend(lmCity);
      };
    if (!bk) {
      drawLmShelf({ id, l, sh, now, until, open, fav, full, limit, d, enter, head, scene, load });
      return;
    }
    // 1つの日記。名前を押すと友だち・交換日記、文か「…」を押すとリアクションと通報
    const entry = n => {
      const c = Object.entries(RX)
        .map(([k, v]) => [v, n.reacts.filter(r => r.kind === k).length])
        .filter(x => x[1])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2);
      return `<div class="ent lme${n.author === me ? ' me' : ''}"><div class="ph">${lmTag(n.author, n.author_name, admB(n.author), n.author !== me && approved && !n.hidden && open ? ` data-ex="${esc(n.id)}" data-exn="${esc(n.author_name)}"` : '')}<span class="pt">${c.map(([v, x]) => `<span>${v} ${x}</span>`).join('')}${isOwner ? dtWhen(Date.parse(n.at)) : n.author === me ? dday(Date.parse(n.at)) : dago(Date.parse(n.at))}${n.hidden ? '・非表示' : ''}</span><button class="nbtn lmo" data-lo="${esc(n.id)}" aria-label="${esc(n.author_name)}さんの日記にリアクション・その他の操作">${IC.more}</button></div><p class="ptx" data-lo="${esc(n.id)}">${esc(n.body)}</p></div>`;
    };
    const far = `<div class="ent far">${d ? `<b>${distTxt(d).replace(/k?m$/, '<small>$&</small>')}</b>` : ''}<p>${lmFree(l) ? 'まだひらいていません' : `${l.radius_m}m以内に近づくとひらけます`}</p></div>`,
      foot = canWrite
        ? `<button class="btn" id="lmW">${ns.length ? 'つづきを書く' : '最初の1行を書く'}</button>`
        : now
          ? ''
          : enter,
      note = now
        ? tillTxt(l, mine.some(n => n.day === ymd()) ? '' : limit, until)
        : open
          ? '管理人として読んでいます'
          : '';
    app.innerHTML = `${head(book.title, bk === '0' ? '<span class="nbtn"></span>' : `<button class="nbtn r" id="lmM" aria-label="この本のその他の操作">${IC.more}</button>`, bk === '0' ? '' : l.name)}<div class="lmk"></div><div class="lmf">${foot}${note ? `<p>${note}</p>` : ''}</div>`;
    scene();
    // 1冊の日記：上から順に並べ、紙がいっぱいになったら次のページへ
    const root = app.querySelector('.lmk'),
      pages = open ? [] : [far];
    if (open || L.length) {
      root.innerHTML = lmPage('');
      const vw = $('#vw'),
        g = vw.firstElementChild,
        over = () => g.offsetHeight - vw.clientHeight > 1,
        put = () => pages.push([...g.children].map(x => x.outerHTML).join(''));
      for (const n of L) {
        g.insertAdjacentHTML('beforeend', entry(n));
        const e = g.lastElementChild,
          x = e.lastElementChild;
        phrase(e);
        setText(x, 4);
        if (!over()) continue;
        if (e.previousElementSibling) {
          e.remove();
          put();
          g.replaceChildren(e);
        }
        // 1つで1ページに入らない長い文は字を小さくし、それでも入らないときは紙の中で送る
        while (over() && x._k < TXT.length - 1) setText(x, x._k + 1);
        e.style.setProperty('--lh', x.style.lineHeight); // 罫線も、小さくした字の間かくに合わせる
      }
      put();
    }
    let tot = pages.length;
    const dots = i =>
      tot < 2
        ? ''
        : tot > 12
          ? `${i + 1} / ${tot}`
          : pages.map((_, k) => `<i${k === i ? ' class="on"' : ''}></i>`).join('');
    // めくりは、2人のノートと同じ部品（js/note.js の turnPage）
    const book2 = {
      root,
      stay: true, // めくった紙は左に残る
      len: tot,
      pi: Math.min(tot - 1, wrote || (open && !seen) ? tot - 1 : (lmTurn?.root.isConnected && lmTurn.pi) || 0),
      draw() {
        root.innerHTML = lmPage(pages[this.pi] || LM_BLANK, dots(this.pi), this.pi);
        root.querySelector('.lp')?.classList.toggle('new', this.pi === 1);
        bindPage();
        turnTouch($('#vw'), this.pi, tot, this);
        zoomPage?.(); // 本がひらいている途中で読めたら、その紙にも書く
      }
    };
    lmTurn = book2;
    book2.draw();
    if (open && !seen && same && !wrote && !RM) root.querySelectorAll('.lme').forEach(x => fade(x, 0, 1));
    if (open) seen = true;
    // 書いた紙が、大きさを変えずにそのまま元の所へおりる。日記も紙の中の自分の行へなめらかに動く
    if (wrote) {
      const p = root.querySelector('.nb'),
        b = p.getBoundingClientRect(),
        my = [...p.querySelectorAll('.lme')].pop(),
        w = wrote;
      wrote = null;
      if (my && !RM) {
        const c = p.cloneNode(true), // 列の外にはみ出すと切れるので、写しを動かす
          cg = c.querySelector('.paper'),
          o = { duration: 520, easing: EASE },
          dy = w.my - w.top - (my.getBoundingClientRect().top - b.top);
        c.classList.add('fly');
        c.style.cssText = `left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px`;
        document.body.append(c);
        c.querySelector('#vw').removeAttribute('id');
        p.style.visibility = 'hidden';
        cg.querySelectorAll('.lme').forEach(x => {
          if (dy) x.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], o);
        });
        // 字数だった所に、日付が出てくる
        [...cg.querySelectorAll('.lme')]
          .pop()
          .querySelectorAll('.ph > :not(:first-child)')
          .forEach(y => fade(y, 0, 1, o));
        const q = [...cg.querySelectorAll('.lme')].slice(0, -1);
        q.forEach(x => [...x.children].forEach(y => fade(y, 0.6, 1, o)));
        // 次のページに移ったときは、前のページの文が上へ送られていく
        if (!q.length && w.el.children.length) {
          const u = w.el.cloneNode(true);
          u.classList.add('up');
          u.style.top = w.old - w.top - cg.offsetTop + 'px';
          cg.append(u);
          u.animate([{ transform: 'none' }, { transform: `translateY(${-dy}px)` }], { ...o, fill: 'forwards' });
        }
        c.animate([{ transform: `translateY(${w.top - b.top}px)` }, { transform: 'none' }], o).onfinish = () => {
          p.style.visibility = '';
          lift(c);
        };
      }
    }
    if ($('#lmW'))
      $('#lmW').onclick = async () => {
        if (stopped() || $('.pgt')) return;
        const turn = async () => {
          turnPage(tot - 1, false, book2);
          if (!RM) await wait(640);
          return !gone() && root.isConnected;
        };
        // 書くときは、いちばん新しいページ
        if (book2.pi !== tot - 1 && !(await turn())) return;
        // もう書く所がないページなら、先に次の白いページへめくる
        const last = [...root.querySelectorAll('.lme .ptx')].pop(),
          vw = $('#vw').getBoundingClientRect();
        if (last && vw.bottom - last.getBoundingClientRect().bottom < 102) {
          pages.push('');
          book2.len = ++tot;
          if (!(await turn())) return;
        }
        const p = root.querySelector('.nb');
        write(
          l,
          [...p.querySelectorAll('.lme')],
          p,
          async was => {
            wrote = was;
            await load();
          },
          { book: bk }
        );
      };
    if ($('#lmIn')) $('#lmIn').onclick = e => comeIn(l, load, e.currentTarget);
    if ($('#lmM'))
      $('#lmM').onclick = () => {
        const alone = !ns.some(n => n.author !== me);
        sheet([
          book.mine
            ? {
                label: alone ? 'この本を消す' : '題を消す',
                red: true,
                go: async () => {
                  if (
                    !(await ask(
                      alone
                        ? '<b>この本を消しますか？</b>元には戻せません。'
                        : '<b>題を消しますか？</b>ほかの人の日記は残り、「題のない本」になります。',
                      '消す',
                      { red: true }
                    ))
                  )
                    return;
                  guardLite(async () => {
                    await rpc('delete_my_lm_book', { p_book: bk });
                    hush(alone ? '本を消しました' : '題を消しました');
                    await load();
                  });
                }
              }
            : {
                label: '題を通報',
                go: () => askWhy('この本の題', w => rpc('report_landmark_book', { p_book: bk, p_reason: w }))
              },
          ...(isOwner
            ? [
                {
                  label: book.hidden ? '本を表示に戻す' : '本ごと非表示にする',
                  go: () =>
                    guard(async () => {
                      await rpc('admin_toggle_lm_book', { p_book: bk });
                      await load();
                    })
                }
              ]
            : [])
        ]);
      };
    const reportNote = nid => askWhy('この日記', w => rpc('report_landmark_note', { p_note: nid, p_reason: w }));
    const block = async uid => {
      if (
        !(await ask(
          '<b>この人をブロックしますか？</b>この人の日記が見えなくなります。相手には伝わりません。',
          'ブロック',
          { red: true }
        ))
      )
        return;
      guard(async () => {
        await rpc('block_person', { p_user: uid });
        tell('ブロックしました');
        await load();
      });
    };
    function bindPage() {
      root.querySelectorAll('[data-ex]').forEach(
        b =>
          (b.onclick = async () => {
            const nm = b.dataset.exn;
            const n = ns.find(x => x.id === b.dataset.ex);
            if (!n) return;
            const ex = STRANGERS && [
              {
                label: `${nm}さんに交換日記を申し込む`,
                go: async () => {
                  if (!(await ageGate()) || !(await yamiNote())) return;
                  if (
                    !(await ask(
                      `<b>${esc(nm)}さんに交換日記を申し込みますか？</b>相手が受けると、2人のノートが始まります。今いる場所は伝わりません。`,
                      '申し込む'
                    ))
                  )
                    return;
                  guardLite(async () => {
                    await rpc('ask_exchange', { p_note: b.dataset.ex });
                    tell('申し込みました');
                  });
                }
              }
            ];
            // 友だちならプロフィール。友だちでない人は、見せられるものがないので今までどおり
            const f = await friendApi.state(n.author).catch(() => null);
            if (view === 'lm')
              f && f.friend ? openPerson(n.author, { name: nm, extra: ex || [] }) : followSheet(n.author, nm, ex || []);
          })
      );
      root.querySelectorAll('[data-lo]').forEach(
        b =>
          (b.onclick = () => {
            const n = ns.find(x => x.id === b.dataset.lo);
            if (!n) return;
            if (n.author === me) {
              sheet([
                {
                  label: '消す',
                  red: true,
                  go: async () => {
                    if (!(await ask('<b>この日記を消しますか？</b>元には戻せません。', '消す', { red: true }))) return;
                    guardLite(async () => {
                      await rpc('delete_my_lm_note', { p_note: n.id });
                      hush('日記を消しました');
                      await load();
                    });
                  }
                }
              ]);
              return;
            }
            const rx = rxHtml('l', n.id, n.reacts, !n.hidden && now);
            sheet([
              ...(rx ? [{ html: rx }] : []),
              { label: '通報', go: () => reportNote(n.id) },
              isOwner
                ? {
                    label: n.hidden ? '表示に戻す' : '非表示にする',
                    go: () =>
                      guard(async () => {
                        await rpc('admin_toggle_lm_note', { p_note: n.id });
                        await load();
                      })
                  }
                : { label: 'この人をブロック', red: true, go: () => block(n.author) }
            ]);
            bindRx($('#sheetBox'), async () => {
              $('#sheet').classList.remove('on');
              await load();
            });
          })
      );
    }
  };
  await load();
  land?.ok();
}

/* ---------- 場所に並ぶ本 ---------- */
// 選んだ本が手前に大きくなりながら表紙がひらき、中の紙がそのままノートになる。もどるときは、閉じながら元の所へ帰る
let zoomPage = null;
// 着いた写しは、下の本物が描けてから外す。影は2重になると濃くなるので、先に写しのほうだけやめる
const lift = x => {
  x.classList.add('laid');
  setTimeout(() => x.remove(), 90);
};
// 本を1冊、並んだ所（cv＝表紙）とひらいた所（nb＝紙）のあいだで動かす。
// 影は急に出たり消えたりさせない：並んでいるときの影は元の所に残し、浮いているあいだの影と、ひらいて置いた影を、少しずつ入れかえる
function bookFly(cv, nb, fwd, go) {
  const A = cv.getBoundingClientRect(),
    B = nb.getBoundingClientRect(),
    turn = L => (fwd ? L : L.reverse()),
    z = document.createElement('div');
  $('.lmz')?.remove();
  z.className = 'lmz';
  z.setAttribute('aria-hidden', 'true');
  z.style.cssText = `left:${B.left}px;top:${B.top}px;width:${B.width}px;height:${B.height}px;--w:${B.width}px`;
  z.innerHTML = `<i class="up"></i><i class="dn"></i><i class="dl"></i><i class="sd"></i><div class="ov"><div class="f">${COVER}<i></i></div><div class="b"><i></i></div></div>`;
  z.querySelector('img').decoding = 'sync';
  const [up, dn, dl, sd, ov] = z.children,
    [front, back] = ov.children;
  let pg = null;
  // 中の紙。左のページ（.lp）は、ひらく表紙の裏にのせて、いっしょに動かす
  const page = n => {
    const c = n.cloneNode(true),
      l = c.querySelector(':scope > .lp');
    c.removeAttribute('style');
    const t = c.querySelector('textarea');
    if (t) t.value = n.querySelector('textarea').value;
    c.querySelector('#vw')?.removeAttribute('id');
    back.querySelector('.lp')?.remove();
    if (l) back.prepend(l);
    pg ? pg.replaceWith(c) : sd.before(c);
    pg = c;
    return c;
  };
  page(nb);
  document.body.append(z);
  // 表紙は紙より、とじ目の側へ4px、ほかの3つのふちへ9px大きい（css の .cvd と同じ）
  const kx = A.width / (B.width + 13),
    ky = A.height / (B.height + 18),
    o = { duration: fwd ? 760 : 640, easing: fwd ? SMOOTH : 'cubic-bezier(.5,0,.1,1)' },
    half = {
      duration: fwd ? 620 : 460,
      delay: fwd ? 160 : 0,
      easing: fwd ? 'cubic-bezier(.5,0,.2,1)' : 'cubic-bezier(.3,0,.3,1)'
    },
    op = (e, L, t) =>
      go(
        e,
        turn(L.map(x => (Array.isArray(x) ? { opacity: x[0], offset: x[1] } : { opacity: x }))).map(k =>
          k.offset == null || fwd ? k : { ...k, offset: 1 - k.offset }
        ),
        t
      );
  go(
    z,
    turn([
      {
        transform: `translate(${A.left - B.left + 4 * kx}px,${A.top - B.top + 9 * ky}px) scale(${kx},${ky})`
      },
      { transform: 'none' }
    ]),
    o
  );
  go(ov, turn([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-180deg)' }]), half);
  op(sd, [0.5, 0], half);
  op(up, [0, [1, 0.35], 0], o);
  op(dn, [0, 1], o);
  op(dl, [0, [0, 0.5], 1], half);
  // 立っていくほど面が暗くなり、ねるほど明るくなる
  op(front.lastChild, [0, [0.55, 0.5], 0.55], half);
  op(back.lastChild, [0.55, [0.55, 0.5], 0], half);
  // 元の絵は、動く本が描けてから隠す（先に隠すと一瞬ぬける）
  const img = cv.querySelector('img');
  setTimeout(() => {
    if (!z.isConnected) return;
    img.style.visibility = 'hidden';
    if (!fwd) nb.style.visibility = 'hidden';
  }, 50);
  return {
    z,
    page,
    end() {
      img.style.visibility = '';
      lift(z);
    }
  };
}
function bookZoom(g, m, bk, go) {
  const fwd = !!app.querySelector('.lmk'),
    [shelf, note] = fwd ? [m, app] : [app, m],
    cv = shelf.querySelector(`[data-b="${CSS.escape(bk)}"] .cvr`),
    nb = note.querySelector('.lms > .nb');
  if (!cv || !nb) return null;
  g.classList.add('top', 'clr');
  // 並ぶ本も、選んだ本を中心に少し寄る
  const row = shelf.querySelector('.lmb'),
    R = row.getBoundingClientRect(),
    A = cv.getBoundingClientRect(),
    f = bookFly(cv, nb, fwd, go);
  // 街の絵・ピン・戻るボタンは前の画面と同じなので、そのまま残す
  m.querySelectorAll(':scope > .lmc, :scope > .cpin, :scope > .nav > .l').forEach(e => (e.style.visibility = 'hidden'));
  app.classList.toggle('zin', fwd);
  row.style.transformOrigin = `${A.left + A.width / 2 - R.left}px ${A.top + A.height / 2 - R.top}px`;
  const near = [{ transform: 'none' }, { transform: 'scale(1.3)' }];
  go(row, fwd ? near : near.reverse(), {
    duration: fwd ? 760 : 640,
    easing: fwd ? SMOOTH : 'cubic-bezier(.5,0,.1,1)'
  });
  const parts = r => [
    ...r.querySelectorAll(':scope > .nav > :not(.l), :scope > :not(.nav, .lmc, .cpin, .lmk)'),
    ...r.querySelectorAll(':scope > .lmk > .lmd')
  ];
  parts(m).forEach(e => go(e, [{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-out' }));
  const lead = f.z.getAnimations()[0],
    show = () =>
      parts(app).forEach(e => {
        const a = e.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 300,
          delay: 140,
          easing: 'ease-out',
          fill: 'backwards'
        });
        a.currentTime = lead?.currentTime || 0; // 途中で描き直したときも、つづきから出す
      });
  show();
  if (fwd)
    zoomPage = () => {
      const c = f.page(note.querySelector('.lms > .nb'));
      show();
      c.querySelectorAll('.lme').forEach(x => fade(x, 0, 1));
    };
  return () => {
    zoomPage = null;
    app.classList.remove('zin');
    row.style.transformOrigin = '';
    f.end();
  };
}
// ボタンの下の案内。制限のない場所には、ひらいていられる時刻を出さない
const tillTxt = (l, s, until) => (lmFree(l) ? s.replace(/・$/, '') : `${s}${hm(new Date(until))}まで`);
// 場所に来たことを確かめる（30分ひらける）
const comeIn = (l, load, b) =>
  guard(async () => {
    if (lmFree(l)) {
      await lmPass(l);
      return load();
    }
    tell('今いる場所を確かめています', { wait: 1 });
    const c = await whereAmI();
    setHere(c);
    const r = await rpc('enter_landmark', { p_id: l.id, p_lat: c.latitude, p_lng: c.longitude });
    await load(); // まだ遠いときも、距離を今のものにする
    if (r.ok) hush('ひらきました（30分）');
    else
      explain(
        `<b>まだひらけません</b>「${esc(l.name)}」まで、あと約${distTxt(r.dist)}。${l.radius_m}m以内に近づくとひらけます。`
      );
  }, b);
const favOn = l => e =>
  guardLite(async () => {
    if (!approved) throw INVITE_ONLY;
    const on = await rpc('toggle_lm_fav', { p_lm: l.id });
    const b = $('#bFav');
    if (!b) return;
    if (on) {
      favSet.add(l.id);
      favLms.unshift({ id: l.id, name: l.name, lat: l.lat, lng: l.lng, radius_m: l.radius_m });
    } else {
      favSet.delete(l.id);
      favLms = favLms.filter(x => x.id !== l.id);
    }
    b.classList.toggle('on', on);
    b.innerHTML = on ? IC.starOn : IC.star;
    b.setAttribute('aria-pressed', on);
    b.setAttribute('aria-label', on ? 'お気に入りから外す' : 'お気に入りに入れる');
    hush(on ? 'お気に入りに入れました' : 'お気に入りから外しました');
  }, e.currentTarget);
// 1画面に6冊（大きい画面はもっと）。多いときは横にめくる。back は、いま読んでいた本
function drawLmShelf(c, back) {
  const { id, l, sh, now, until, open, full, limit, d, enter, head, scene, load } = c,
    fav = favSet.has(id),
    B = [{ id: '0', title: `${l.name}の日記` }, ...sh.books],
    key = JSON.stringify([sh, now, open, full, Math.round(d || 0)]);
  // もどったあとの読み直しで何も変わっていなければ、描き直さない
  if (!back && lmShelf?.id === id && lmShelf.key === key && app.querySelector('.lmb')) return;
  lmShelf = { ...c, key };
  const keep = app.querySelector('.lmb')?.scrollLeft || 0;
  // 題を見られない本は、表紙だけを並べる
  for (let i = Math.min(60, sh.total - sh.books.length); i > 0; i--) B.push({});
  const note = now
      ? tillTxt(l, limit || (sh.made ? '本を作れるのは1日1冊・' : ''), until)
      : open
        ? '管理人として読んでいます'
        : lmFree(l)
          ? ''
          : `${d ? `約${distTxt(d)}。` : ''}${l.radius_m}m以内に近づくとひらけます`,
    foot = !now ? enter : full || sh.made ? '' : '<button class="btn" id="lmA">新しい本を作る</button>';
  app.innerHTML = `${head(l.name, `<button class="nbtn r fav${fav ? ' on' : ''}" id="bFav" aria-pressed="${fav}" aria-label="${fav ? 'お気に入りから外す' : 'お気に入りに入れる'}">${fav ? IC.starOn : IC.star}</button>`)}<div class="lmb"></div><div class="lmd"></div><div class="lmf">${foot}<p>${note}</p></div>`;
  scene();
  const row = app.querySelector('.lmb'),
    dots = app.querySelector('.lmd'),
    W = row.clientWidth - 32,
    H = row.clientHeight - 24;
  let rows = 2,
    w = (H / 2 - 56) * COVER_R; // 56：題の2行と、すきま
  if (w < 60) {
    rows = 1;
    w = (H - 56) * COVER_R;
  }
  w = Math.floor(Math.min(w, (W - 76) / 3));
  const cols = Math.max(3, Math.min(5, Math.floor(W / (w + 26)))),
    per = cols * rows,
    tot = Math.ceil(B.length / per);
  // 街の絵にかからないように、下へそろえる
  row.style.cssText = `--bw:${w}px;--cols:${cols};--bt:${Math.max(0, Math.floor(H - rows * (w / COVER_R + 43) - (rows - 1) * 12 - 4))}px`;
  row.innerHTML = Array.from(
    { length: tot },
    (_, i) =>
      `<div class="lmbp">${B.slice(i * per, i * per + per)
        .map(
          x =>
            `<button class="bki${x.hidden ? ' off' : ''}" data-b="${esc(x.id || '')}"${x.title ? '' : ' aria-label="題は、この場所に来ると見えます"'}>${COVER}<span class="bkn">${esc(x.title || '')}</span></button>`
        )
        .join('')}</div>`
  ).join('');
  phrase(row);
  const step = () => {
    const n = Math.min(tot - 1, Math.round(row.scrollLeft / row.clientWidth));
    if (tot > 8) dots.textContent = `${n + 1} / ${tot}`;
    else dots.innerHTML = Array.from({ length: tot }, (_, i) => `<i${i === n ? ' class="on"' : ''}></i>`).join('');
  };
  const at = back ? row.querySelector(`[data-b="${CSS.escape(back)}"]`) : null;
  row.scrollLeft = at ? [...row.children].indexOf(at.parentNode) * row.clientWidth : keep;
  if (tot > 1) {
    row.onscroll = step;
    step();
  }
  row.onclick = e => {
    const b = e.target.closest('.bki');
    if (!b) return;
    const k = b.dataset.b;
    if (!k)
      return lmFree(l)
        ? $('#lmIn')?.click()
        : explain(
            `<b>まだひらけない本</b>「${esc(l.name)}」の${l.radius_m}m以内に近づくと、題が見えて、ひらけるようになります。`
          );
    location.hash = `lm-${id}-${k}`;
  };
  $('#bFav').onclick = favOn(l);
  if ($('#lmIn')) $('#lmIn').onclick = e => comeIn(l, load, e.currentTarget);
  if ($('#lmA'))
    $('#lmA').onclick = () => {
      if (stopped()) return;
      write(
        l,
        [],
        null,
        (was, k) =>
          new Promise(ok => {
            lmLand = { was, ok };
            location.hash = `lm-${id}` + (typeof k === 'string' ? '-' + k : '');
          }),
        { fresh: true, h: paperH(), taken: B.map(x => x.title || '') }
      );
    };
}
