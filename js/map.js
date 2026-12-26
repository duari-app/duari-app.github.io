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
      fetch(MAP_STYLE),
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
  if (map === lmap) map.base = L.maplibreGL({ style: structuredClone(st), padding: 0.3 }).addTo(map);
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
      k.onload = ok;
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
    h.textContent = t;
    return;
  }
  h.innerHTML = `${[...mapBad].map(k => MAP_PARTS[k]).join('・')}を読み込めませんでした。 <a href="#" data-re style="color:var(--act)">もう一度読み込む</a>`;
  h.querySelector('a').onclick = async ev => {
    ev.preventDefault();
    const l = mapBad.has('lms');
    mapBad.clear();
    mapHint('読み込んでいます…');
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
  mapHint('読み込んでいます…');
  try {
    const old = ls.get('poi', null);
    let rows = old && old.t > _realNow() - 3 * 864e5 && old.t <= _realNow() ? old.rows : null;
    if (!rows) {
      rows = await rpc('poi_all', {});
      if (rows && rows.length) ls.set('poi', { t: _realNow(), rows });
    }
    poiEls = (rows || []).map(r => ({ type: 'wd', id: r[0], lat: +r[2], lon: +r[3], tags: { name: r[1] } }));
  } catch (e) {
    poiBusy = false;
    mapBad.add('poi');
    mapHint('');
    drawNear();
    return;
  }
  poiBusy = false;
  mapBad.delete('poi');
  if (lmap) drawPois();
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
};
const enterPlace = c =>
  guard(async () => {
    location.hash =
      'lm-' + (c.lmid || (await rpc('open_landmark', { p_key: c.key, p_name: c.name, p_lat: c.lat, p_lng: c.lng })));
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
  flying = true;
  lmap.once('moveend', () => (flying = false));
  lmap.flyTo([c.lat, c.lng], 16, { duration: 0.8 });
  mapHint('');
  $('#pmap').scrollIntoView({ block: 'nearest' });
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
  const inView = here && lmap.getBounds().contains([here.lat, here.lng]);
  const base = inView ? here : { lat: lmap.getCenter().lat, lng: lmap.getCenter().lng };
  const near = [...lms.map(l => ({ ...l, lm: 1 })), ...poiList]
    .sort((a, b) => distM(base, a) - distM(base, b))
    .slice(0, 3);
  box.innerHTML = near.length
    ? `<div class="grp">${near.map((x, i) => `<button class="nr" data-poi="${i}" data-pl="${esc(x.lm ? x.id : x.key)}" style="width:100%;border:0;background:none;text-align:left"><span class="av pav" style="--c:${x.lm ? '#00734a' : 'var(--fill)'}">${IC.place}</span><div class="nm"><div><b>${esc(x.name)}</b>${x.lm ? `<span class="md">日記 ${x.n}件</span>` : ''}</div><p>${here ? (distM(here, x) <= 200 ? 'ここでひらけます' : '約' + distTxt(distM(here, x))) : ''}</p></div>${IC.chev}</button>`).join('')}</div>`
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
    d == null ? '' : d <= 200 ? 'ここでひらけます。' : `ここから約${distTxt(d)}。200m以内に近づくとひらけます。`;
  if (!(await ask(`<b>${esc(name)}</b>まだ日記はありません。${why}`, 'ひらく'))) return;
  guard(async () => {
    if (!approved) throw INVITE_ONLY;
    const id = await rpc('open_landmark', { p_key: key, p_name: name, p_lat: lat, p_lng: lng });
    location.hash = 'lm-' + id;
  });
}
function drawMap() {
  const el = $('#pmap');
  if (!el) return;
  loadLeaflet()
    .then(() => {
      if (!$('#pmap')) return;
      if (lmap) {
        killMap(lmap);
        lmap = null;
      }
      lmap = L.map('pmap', { zoomControl: true, attributionControl: true, maxZoom: 19 });
      lmap.attributionControl.setPrefix(false);
      addBase(lmap).catch(e => {
        console.warn(e);
        mapBad.add('base');
        mapHint('');
      });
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
      const pts = [];
      lms.forEach(l => {
        clus.addLayer(
          L.marker([l.lat, l.lng], { icon: pinIcon('lm', l.n), w: l.n, title: l.name }).on('click', () => {
            location.hash = 'lm-' + l.id;
          })
        );
        pts.push([l.lat, l.lng]);
      });
      if (here) {
        L.circleMarker([here.lat, here.lng], {
          radius: 8,
          color: '#fff',
          weight: 3,
          fillColor: '#0a84ff',
          fillOpacity: 1
        }).addTo(lmap);
      }
      const inJp = p => p.lat > 20 && p.lat < 46 && p.lng > 122 && p.lng < 154;
      if (here && inJp(here)) lmap.setView([here.lat, here.lng], 14);
      else if (here) lmap.setView([36.2, 138.2], 5);
      else if (pts.length > 1) lmap.fitBounds(pts, { padding: [40, 40], maxZoom: 15 });
      else if (pts.length) lmap.setView(pts[0], 14);
      else lmap.setView([36.2, 138.2], 4);
      picked = '';
      flying = false;
      markPick();
      lmap.on('dragstart zoomstart', unpick);
      lmap.on('moveend', schedulePois);
      drawPois();
      schedulePois();
    })
    .catch(e => {
      el.innerHTML = `<p class="empty">${esc(String(e))}</p>${RETRY}`;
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
let lms = [],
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
            .select('id,name,lat,lng')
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
    lms = (ls2 || [])
      .map(l => ({ ...l, n: cn[l.id]?.n || 0, last: cn[l.id] ? Date.parse(cn[l.id].last_at) : 0 }))
      .filter(l => l.n > 0);
    mapBad.delete('lms');
  } catch (e) {
    console.warn(e);
    mapBad.add('lms');
  }
}
async function openPlaces() {
  view = 'places';
  stopSubs();
  const favH = () =>
    favLms.length
      ? `<div class="grp" aria-label="お気に入り">${[...favLms]
          .sort((a, b) => (here ? distM(here, a) - distM(here, b) : 0))
          .map(
            l =>
              `<a class="nr" href="#lm-${esc(l.id)}" data-fav="${esc(l.id)}" data-pl="${esc(l.id)}"><span class="av pav" style="--c:#f2a900">${IC.starOn}</span><div class="nm"><div><b>${esc(l.name)}</b></div><p>${here ? (distM(here, l) <= 200 ? 'ここでひらけます' : '約' + distTxt(distM(here, l))) : ''}</p></div>${IC.chev}</a>`
          )
          .join('')}</div>`
      : '';
  const favB = () =>
    app.querySelectorAll('[data-fav]').forEach(
      x =>
        (x.onclick = ev => {
          const l = favLms.find(f => f.id === x.dataset.fav);
          if (!l || !lmap) return;
          ev.preventDefault();
          flyToLm({ lat: l.lat, lng: l.lng, name: l.name, lmid: l.id });
        })
    );
  const draw = () => {
    // さがす言葉を打っている途中なら、入力らんは作り直さず、お気に入りと地図だけ新しくする（2026-12-24 総点検83）
    if ($('#lmQ') && $('#pmap') && (document.activeElement === $('#lmQ') || $('#lmQ').value)) {
      $('#pfav').innerHTML = favH();
      favB();
      drawMap();
      return;
    }
    const keepQ = $('#lmQ')?.value || '';
    app.innerHTML = `${topNav()}
     <h1 class="big">みんなの日記</h1>
     <div class="joinrow" style="margin-bottom:12px"><input type="text" id="lmQ" maxlength="40" enterkeyhint="search" placeholder="駅・名所" aria-label="探す場所の名前"><button class="btn sub icb" id="lmS" aria-label="探す">${IC.search}</button></div>
     <div id="pfav">${favH()}</div>
     <div id="pmap" class="pmap" role="img" aria-label="みんなの日記の地図"></div><p id="pmh" style="margin:-4px 20px 10px;font-size:13px;color:var(--sub)"></p><div id="pnear"></div>
`;

    $('#lmQ').value = keepQ;
    favB();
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
        if (!name) throw '場所の名前を入れてください';
        const c = await choosePlace(name, true);
        if (!c) return;
        if (!c.key && !c.lmid) throw 'ここには置けません';
        $('#lmQ').blur();
        flyToLm({ ...c, name: c.name || name });
      }, e.currentTarget);
    tabs('places');
    drawMap();
  };
  draw();
  if (!ready || !me) return;
  try {
    await Promise.all([refreshInfo(), loadLandmarks(), loadFavs()]);
  } catch (e) {}
  if (view === 'places') draw();
  if (await hereOld()) {
    const was = here;
    hereAt = Date.now();
    try {
      setHere(await whereAmI());
      // ほとんど動いていなければ、見ている地図はそのままにする
      if (view === 'places' && (!was || distM(was, here) > 50)) draw();
    } catch (e) {
      if (view === 'places' && !here) mapHint('今いる場所が分かりません。');
    }
  }
}

/* ---------- 場所の日記 ---------- */
let lmId = '';
async function openLandmark(id) {
  view = 'lm';
  lmId = id;
  stopSubs();
  const gone = () => view !== 'lm' || lmId !== id,
    lk = 'lmd-' + id; // gone：読んでいるあいだに別の場所をひらいた（2026-12-24 総点検84）
  app.innerHTML = `<div class="nav"><a class="nbtn l" href="#places" aria-label="戻る">${IC.back}</a><span class="t"></span><span class="nbtn"></span></div><p class="empty ld">ひらいています…</p>`;
  tabs('');
  const load = async () => {
    let l,
      pr,
      ns = [],
      day = []; // この24時間に、全部の場所で書いた時刻（サーバーの上限は1日5つ）
    try {
      [l, pr] = await Promise.all([
        q(sb.from('landmarks').select('id,name,lat,lng,radius_m').eq('id', id).maybeSingle()),
        q(sb.from('landmark_presence').select('until').eq('landmark_id', id).eq('user_id', me).maybeSingle())
      ]);
      if (l) {
        [ns, day] = await Promise.all([
          q(sb.from('landmark_notes').select('*').eq('landmark_id', id).order('at', { ascending: false }).limit(100)),
          q(
            sb
              .from('landmark_notes')
              .select('at')
              .eq('author', me)
              .gt('at', new Date(Date.now() - 864e5).toISOString())
              .order('at')
          )
        ]);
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
      }
    } catch (e) {
      if (gone()) return;
      app.innerHTML = `<div class="nav"><a class="nbtn l" href="#places" aria-label="戻る">${IC.back}</a></div>${RETRY}`;
      retry(app, () => openLandmark(id));
      return;
    }
    if (gone()) return;
    if (!l) {
      app.innerHTML = `<div class="nav"><a class="nbtn l" href="#places" aria-label="戻る">${IC.back}</a></div><p class="empty">この場所は見つかりませんでした</p>`;
      return;
    }
    if (!favLms.length && !favSet.size) {
      await loadFavs();
      if (gone()) return;
    }
    const until = pr ? Date.parse(pr.until) : 0,
      open = until > Date.now() || isOwner;
    const hm = t => {
      const x = new Date(t);
      return `${x.getHours()}:${String(x.getMinutes()).padStart(2, '0')}`;
    };
    const mine = ns.filter(n => n.author === me);
    const fav = favSet.has(id);
    app.innerHTML = `<div class="nav"><a class="nbtn l" href="#places" aria-label="戻る">${IC.back}</a><span class="t">${esc(l.name)}</span><button class="nbtn r fav${fav ? ' on' : ''}" id="bFav" aria-pressed="${fav}" aria-label="${fav ? 'お気に入りから外す' : 'お気に入りに入れる'}">${fav ? IC.starOn : IC.star}</button></div>
     ${
       !open
         ? `<div class="card" style="align-items:center;text-align:center"><h3>${l.radius_m}m以内に近づくとひらけます</h3><p id="lmD"${here ? '' : ' hidden'}>${here ? `今いる場所から約${distTxt(distM(here, l))}` : ''}</p><button class="btn" id="lmIn">今いる場所でひらく</button></div>${mine.length ? `<div class="sec">あなたが書いた日記</div><div class="grp lmp">${mine.map(n => `<div class="ai"><div class="h"><b>${esc(n.author_name)}</b><span style="color:var(--sub)">${dt(Date.parse(n.at))}</span><button class="nbtn lmo" data-lo="${esc(n.id)}" aria-label="この日記のその他の操作">${IC.more}</button></div><span>${esc(n.body)}</span></div>`).join('')}</div>` : ''}`
         : `
     ${until <= Date.now() ? `<div class="card"><p>管理人なので読めます。書けるのは、この場所に来たときだけです。</p><button class="btn sub" id="lmIn">今いる場所でひらく</button></div>` : mine.some(n => n.day === ymd()) ? '' : day.length >= 5 && !isOwner ? `<div class="card"><p>1日に書けるのは5つまでです。あと${roughly(Date.parse(day[day.length - 5].at) + 864e5 - Date.now())}で、また書けます。</p></div>` : `<div class="card"><textarea class="ta" id="lmT" maxlength="200" placeholder="ここに来た人みんなへ、ひとこと" aria-label="日記" style="min-height:96px"></textarea><button class="btn" id="lmW">ここに置く</button><p>${day.length && !isOwner ? `今日はあと${5 - day.length}つ` : '1日1回'}。本名や連絡先は書かないでください<span id="lmN">0/200</span></p></div>`}
     ${ns.length || until > Date.now() ? `<div class="sec">${ns.length ? ns.length + '件' : '日記'}${until > Date.now() ? `<span style="float:right;font-weight:600">${hm(until)}まで</span>` : ''}</div>` : ''}
     ${ns.length ? `<div class="grp lmp">${ns.map(n => `<div class="ai"><div class="h">${n.author !== me && approved && !n.hidden ? `<button class="exn" data-ex="${esc(n.id)}" data-exn="${esc(n.author_name)}">${esc(n.author_name)}${keyB(n.shut)}${admB(n.author)}</button>` : `<b>${esc(n.author_name)}${admB(n.author)}${n.author === me ? '（あなた）' : ''}</b>`}<span style="color:var(--sub)">${isOwner ? dt(Date.parse(n.at)) : n.author === me ? dday(Date.parse(n.at)) : dago(Date.parse(n.at))}${n.hidden ? '・非表示' : ''}</span><button class="nbtn lmo" data-lo="${esc(n.id)}" aria-label="${esc(n.author_name)}さんの日記のその他の操作">${IC.more}</button></div><span style="white-space:pre-wrap">${esc(n.body)}</span>${rxHtml('l', n.id, n.reacts, n.author !== me && !n.hidden && until > Date.now())}</div>`).join('')}</div>` : '<p class="empty">まだ日記はありません。</p>'}`
     }`;
    bindRx(app, load);
    // 書きかけの文は、リアクションや画面の移動で消えないように残す（2026-12-24 総点検77）
    {
      const t = $('#lmT');
      if (t) {
        const n = () => ($('#lmN').textContent = `${t.value.length}/200`);
        t.value = ls.get(lk, '');
        n();
        t.oninput = () => {
          ls.set(lk, t.value);
          n();
        };
        t.after(care(t));
      }
    }
    $('#bFav').onclick = e =>
      guardLite(async () => {
        if (!approved) throw INVITE_ONLY;
        const on = await rpc('toggle_lm_fav', { p_lm: id });
        const b = $('#bFav');
        if (!b) return;
        if (on) {
          favSet.add(id);
          favLms.unshift({ id, name: l.name, lat: l.lat, lng: l.lng });
        } else {
          favSet.delete(id);
          favLms = favLms.filter(x => x.id !== id);
        }
        b.classList.toggle('on', on);
        b.innerHTML = on ? IC.starOn : IC.star;
        b.setAttribute('aria-pressed', on);
        b.setAttribute('aria-label', on ? 'お気に入りから外す' : 'お気に入りに入れる');
        hush(on ? 'お気に入りに入れました' : 'お気に入りから外しました');
      }, e.currentTarget);
    $('#lmIn') &&
      ($('#lmIn').onclick = e =>
        guard(async () => {
          tell('今いる場所を確かめています', { wait: 1 });
          const c = await whereAmI();
          setHere(c);
          const far = $('#lmD');
          if (far) {
            far.textContent = `今いる場所から約${distTxt(distM(here, l))}`;
            far.hidden = false;
          }
          const r = await rpc('enter_landmark', { p_id: id, p_lat: c.latitude, p_lng: c.longitude });
          if (r.ok) {
            hush('ひらきました（30分）');
            await load();
          } else
            explain(
              `<b>まだひらけません</b>「${esc(l.name)}」まで、あと約${distTxt(r.dist)}。${l.radius_m}m以内に近づくとひらけます。`
            );
        }, e.currentTarget));
    $('#lmW') &&
      ($('#lmW').onclick = e =>
        guard(async () => {
          const t = $('#lmT').value.trim();
          if (!t) throw '何か書いてから置いてください';
          await sure(
            'lm:' + id,
            () => say('write_landmark_note', { p_id: id, p_body: t }),
            async () =>
              (await q(sb.from('landmark_notes').select('author,body,at').eq('landmark_id', id).eq('author', me))).some(
                x => x.body === t && Date.parse(x.at) > _realNow() - 6e5
              )
          );
          ls.set(lk, '');
          if (gone()) return;
          hush('日記を置きました');
          await load();
        }, e.currentTarget));
    const reportNote = nid => askWhy('この日記', w => rpc('report_landmark_note', { p_note: nid, p_reason: w }));
    app.querySelectorAll('[data-ex]').forEach(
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
    app.querySelectorAll('[data-lo]').forEach(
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
          sheet([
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
        })
    );
  };
  load();
}
