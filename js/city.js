// Duari：場所の街を描く（2026-12-26 ユーザー決定「その場所の街」）。みんなの日記で場所をひらいたときの、上の絵
// 地図のデータ（建物・道・森・水）と山の高さから three.js で1枚だけ描き、写真にして返す。描き終えたら 3D は片づける
// 建物の場所と形は地図のとおり。壁・窓・屋根の色は地図にないので、こちらで決めている
import * as T from '../vendor/three-170.min.js';

const FOV = 48,
  BACK = 355, // 印から、カメラまでの距離（m）
  DROP = 13.8, // 印が、画面のまん中より何度下に見えるか
  SEE = 3200; // 建物を描く距離（m）
const TILES = 'https://tiles.openfreemap.org/planet';
const rad = Math.PI / 180;
const tick = () => new Promise(r => setTimeout(r));
const rand = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const col = c => new T.Color(c);
const board = (w, h = w) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const free = c => (c.width = c.height = 0);

/* ---------- 光 ---------- */
const MOOD = {
  day: {
    sun: '#fff1dc',
    sunI: 4.6,
    alt: [32, 58],
    up: '#cfe2ff',
    down: '#a59a86',
    amb: 2.6,
    exp: 1.05,
    top: '#2f6fc0',
    mid: '#7fb2e6',
    low: '#dcebf5',
    fog: '#c9dcea',
    haze: 5e-5,
    glow: 0.08,
    cloud: 0.9,
    dark: [0.72, 0.77, 0.85],
    lit: [1, 1, 1],
    star: 0,
    lamp: 0,
    road: 0,
    win: 0,
    on: 0,
    water: '#2f6288'
  },
  dusk: {
    sun: '#ffb884',
    sunI: 5,
    alt: [17, 22],
    up: '#b4bbe0',
    down: '#94806c',
    amb: 2.1,
    exp: 1.12,
    top: '#44609c',
    mid: '#c39da8',
    low: '#ffc592',
    fog: '#eab596',
    haze: 7e-5,
    glow: 0.35,
    cloud: 0.7,
    dark: [0.56, 0.47, 0.6],
    lit: [1, 0.86, 0.74],
    star: 0,
    lamp: 1,
    road: 0.12,
    win: 1.1,
    on: 0.24,
    water: '#4d5478'
  },
  night: {
    sun: '#9db4ff',
    sunI: 0.55,
    alt: [44, 44],
    up: '#6f86d8',
    down: '#5a4a58',
    amb: 0.62,
    exp: 1.25,
    top: '#070b22',
    mid: '#18224e',
    low: '#4a4168',
    fog: '#2c2f55',
    haze: 8e-5,
    glow: 0,
    cloud: 0.35,
    dark: [0.1, 0.11, 0.2],
    lit: [0.28, 0.28, 0.42],
    star: 0.9,
    lamp: 1.5,
    road: 0.75,
    win: 2.1,
    on: 0.42,
    water: '#0c1434'
  }
};

/* ---------- 地図のデータ ---------- */
// ベクトルタイル（.pbf）を読む。使う層だけ
function readTile(buf, want, put) {
  const B = new Uint8Array(buf),
    dv = new DataView(buf),
    txt = new TextDecoder();
  let p = 0;
  const vi = () => {
    let r = 0,
      m = 1,
      b;
    do {
      b = B[p++];
      r += (b & 127) * m;
      m *= 128;
    } while (b > 127);
    return r;
  };
  const each = (end, f) => {
    while (p < end) {
      const t = vi(),
        w = t & 7;
      if (w === 2) {
        const n = vi(),
          e = p + n;
        f(t >> 3, e);
        p = e;
      } else if (w === 0) f(t >> 3, vi());
      else if (w === 5) p += 4;
      else p += 8;
    }
  };
  const str = e => txt.decode(B.subarray(p, e));
  each(B.length, (k, end) => {
    if (k !== 3) return;
    let name = '',
      ext = 4096;
    const keys = [],
      vals = [],
      feats = [];
    each(end, (f, e) => {
      if (f === 1) name = str(e);
      else if (f === 2) feats.push([p, e]);
      else if (f === 3) keys.push(str(e));
      else if (f === 5) ext = e;
      else if (f === 4) {
        let v;
        while (p < e) {
          const t = vi(),
            w = t & 7;
          if (t >> 3 === 1) {
            const n = vi();
            v = txt.decode(B.subarray(p, p + n));
            p += n;
          } else if (w === 5) ((v = dv.getFloat32(p, true)), (p += 4));
          else if (w === 1) ((v = dv.getFloat64(p, true)), (p += 8));
          else ((v = vi()), t >> 3 === 6 && (v = v % 2 ? -(v + 1) / 2 : v / 2));
        }
        vals.push(v);
      }
    });
    if (!want.includes(name)) return;
    for (const [s, e] of feats) {
      let type = 0,
        tags = [],
        geo = [];
      p = s;
      each(e, (f, x) => {
        if (f === 3) type = x;
        else if (f === 2) while (p < x) tags.push(vi());
        else if (f === 4) while (p < x) geo.push(vi());
      });
      const o = {};
      for (let i = 0; i < tags.length; i += 2) o[keys[tags[i]]] = vals[tags[i + 1]];
      const G = [];
      let cur,
        x = 0,
        y = 0;
      for (let i = 0; i < geo.length;) {
        const c = geo[i++],
          id = c & 7;
        if (id === 7) continue;
        for (let n = c >> 3; n--;) {
          const a = geo[i++],
            b = geo[i++];
          x += a % 2 ? -(a + 1) / 2 : a / 2;
          y += b % 2 ? -(b + 1) / 2 : b / 2;
          if (id === 1) G.push((cur = []));
          cur.push([x / ext, y / ext]);
        }
      }
      put(name, o, G, type);
    }
  });
}
let tileUrl;
const tilesAt = () =>
  (tileUrl ||= fetch(TILES)
    .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
    .then(j => j.tiles[0])
    .catch(e => {
      tileUrl = null;
      throw e;
    }));
const area = r => {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i],
      b = r[(i + 1) % r.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
};
const inside = (x, z, r) => {
  let k = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0])
      k = !k;
  return k;
};

// 印の場所を (0,0) にした、メートルの座標。x は東、z は南
function plane(lat, lng) {
  const k = Math.cos(lat * rad),
    C = 2 * Math.PI * 6378137 * k,
    u = (lng + 180) / 360,
    v = (1 - Math.asinh(Math.tan(lat * rad)) / Math.PI) / 2;
  const at = z => ({ n: 2 ** z, s: C / 2 ** z, x: u * 2 ** z, y: v * 2 ** z });
  // 1枚の幅が m メートル以上になる、いちばん細かい段の、近い4枚
  const four = (m, max) => {
    const z = Math.min(max, Math.floor(Math.log2(C / m))),
      t = at(z),
      x0 = Math.round(t.x) - 1,
      y0 = Math.max(0, Math.min(t.n - 2, Math.round(t.y) - 1));
    return { z, ...t, x0, y0, left: (x0 - t.x) * t.s, top: (y0 - t.y) * t.s, size: 2 * t.s };
  };
  return { at, four };
}
async function heights(g, dem) {
  const N = 512,
    c = board(N),
    x = c.getContext('2d', { willReadFrequently: true });
  await Promise.all(
    [0, 1, 2, 3].map(async i => {
      const X = (((g.x0 + (i & 1)) % g.n) + g.n) % g.n,
        r = await fetch(`${dem}/${g.z}/${X}/${g.y0 + (i >> 1)}.png`);
      if (!r.ok) throw r.status;
      const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      x.drawImage(b, (i & 1) * 256, (i >> 1) * 256);
      b.close();
    })
  );
  const d = x.getImageData(0, 0, N, N).data,
    H = new Float32Array(N * N),
    S = new Float32Array(N * N);
  free(c);
  for (let i = 0; i < H.length; i++) H[i] = Math.max(0, d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768);
  // でこぼこをならす
  for (let y = 0; y < N; y++)
    for (let q = 0; q < N; q++) {
      let s = 0,
        n = 0;
      for (let a = Math.max(0, y - 1); a <= Math.min(N - 1, y + 1); a++)
        for (let b = Math.max(0, q - 1); b <= Math.min(N - 1, q + 1); b++) ((s += H[a * N + b]), n++);
      S[y * N + q] = s / n;
    }
  return (X, Z) => {
    const u = Math.max(0, Math.min(N - 1.001, ((X - g.left) / g.size) * N - 0.5)),
      v = Math.max(0, Math.min(N - 1.001, ((Z - g.top) / g.size) * N - 0.5)),
      i = u | 0,
      j = v | 0,
      a = u - i,
      b = v - j,
      q = j * N + i;
    return (S[q] * (1 - a) + S[q + 1] * a) * (1 - b) + (S[q + N] * (1 - a) + S[q + N + 1] * a) * b;
  };
}

/* ---------- 絵 ---------- */
const WAY = {
  motorway: 16,
  trunk: 19,
  primary: 17,
  secondary: 13,
  tertiary: 10,
  minor: 6.2,
  service: 4,
  track: 3,
  path: 2.6,
  pier: 4,
  rail: 5,
  transit: 4
};
const BIG = /trunk|primary|secondary|tertiary/;
const trace = (g, G) => {
  g.beginPath();
  for (const r of G) r.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
};
const fill = (g, G, c) => {
  trace(g, G);
  g.fillStyle = c;
  g.fill('evenodd');
};
function speckle(g, base, dots, n, rr) {
  const c = board(256),
    q = c.getContext('2d'),
    r = rand(9);
  q.fillStyle = base;
  q.fillRect(0, 0, 256, 256);
  for (let i = 0; i < n; i++) {
    q.fillStyle = dots[(r() * dots.length) | 0];
    q.beginPath();
    q.arc(r() * 256, r() * 256, rr * (0.5 + r()), 0, 7);
    q.fill();
  }
  return (m, k) => {
    const p = g.createPattern(c, 'repeat');
    p.setTransform(new DOMMatrix().scale(m / k));
    return p;
  };
}
// 地面の絵。水のところは透明にしておき、あとで水の色をつける
function ground(D, px, cx, cz, half, fine) {
  const c = board(px),
    g = c.getContext('2d'),
    k = px / 2 / half;
  g.fillStyle = fine ? '#a39c95' : speckle(g, '#a09992', ['#b9b2aa', '#8b8580', '#7f8079', '#c4bcb2'], 900, 2.6)(1, 1);
  g.fillRect(0, 0, px, px);
  g.setTransform(k, 0, 0, k, px / 2 - cx * k, px / 2 - cz * k);
  const wood = speckle(g, '#34482c', ['#22331f99', '#4c633a88', '#6b7a4570'], 2300, 3)(fine ? 0.5 : 1.1, k);
  for (const [cl, s, G] of D.land) {
    const f =
      cl === 'wood'
        ? wood
        : cl === 'grass'
          ? s === 'golf_course'
            ? '#71874d'
            : '#68794a'
          : cl === 'farmland'
            ? '#8b8a5c'
            : cl === 'sand'
              ? '#cdbd9d'
              : cl === 'ice'
                ? '#e9eef4'
                : cl === 'rock'
                  ? '#8d8a84'
                  : cl === 'pitch' || cl === 'school'
                    ? '#a89778'
                    : cl === 'cemetery'
                      ? '#84897a'
                      : 0;
    if (f) fill(g, G, f);
  }
  g.globalCompositeOperation = 'destination-out';
  for (const G of D.water) fill(g, G, '#000');
  g.globalCompositeOperation = 'source-over';
  g.lineCap = g.lineJoin = 'round';
  const line = f => {
    for (const [cl, , G] of D.road) {
      const q = f(cl, WAY[cl]);
      if (!q) continue;
      g.lineWidth = Math.max(q[0], fine ? 0 : 0.6 / k);
      g.strokeStyle = q[1];
      g.setLineDash(q[2] || []);
      trace(g, G);
      g.stroke();
    }
    g.setLineDash([]);
  };
  if (fine) line((t, w) => w && !/rail|transit|path|track|pier/.test(t) && [w + 3.2, '#c4bdb4']);
  line((t, w) => t === 'path' && fine && [w, '#cfc3ae']);
  line((t, w) => w && !/rail|transit|path|pier/.test(t) && [w, '#55555d']);
  line((t, w) => /rail|transit/.test(t) && [w, '#6e645c']);
  if (fine) {
    line(t => /trunk|primary|secondary/.test(t) && [0.35, '#e9e6dd']);
    line(t => t === 'tertiary' && [0.25, '#dcd9d0', [5, 5]]);
  }
  return c;
}
function wallArt(kind, on) {
  const S = 640,
    n = 10,
    u = S / n,
    c = board(S),
    e = board(S),
    g = c.getContext('2d'),
    q = e.getContext('2d'),
    r = rand(kind * 99 + 5);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, S, S);
  q.fillStyle = '#000';
  q.fillRect(0, 0, S, S);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const X = x * u,
        Y = y * u,
        lit = r() < on,
        warm = ['#ffd9a0', '#ffe9c8', '#ffc97e', '#e8f0ff'][(r() * 4) | 0],
        glass = ['#39424f', '#46505e', '#2f3844', '#566274'][(r() * 4) | 0],
        bright = 0.45 + r() * 0.55;
      const pane = (a, b, w, h) => {
        const R = [X + a * u, Y + b * u, w * u, h * u];
        g.fillStyle = '#0002';
        g.fillRect(R[0] - 1, R[1] - 1, R[2] + 2, R[3] + 3);
        g.fillStyle = glass;
        g.fillRect(...R);
        const l = g.createLinearGradient(0, R[1], 0, R[1] + R[3]);
        l.addColorStop(0, '#b9c4e044');
        l.addColorStop(1, '#0000');
        g.fillStyle = l;
        g.fillRect(...R);
        if (!lit) return;
        q.fillStyle = warm;
        q.globalAlpha = bright;
        q.fillRect(...R);
        q.globalAlpha = 1;
      };
      if (kind === 0) {
        pane(0.04, 0.2, 0.92, 0.56);
        g.fillStyle = '#d9d4cd';
        g.fillRect(X + u * 0.48, Y + 0.2 * u, 2, 0.56 * u);
      } else if (kind === 1) {
        pane(0.1, 0.12, 0.78, 0.5);
        g.fillStyle = '#f4efe8';
        g.fillRect(X, Y + 0.56 * u, u, 0.32 * u);
        g.fillStyle = '#0003';
        g.fillRect(X, Y + 0.88 * u, u, 0.06 * u);
        g.fillStyle = '#b9b2aa';
        g.fillRect(X, Y, 2.5, u);
      } else if ((x * 7 + y * 3) % 3) pane(0.26, 0.26, 0.4, 0.42);
    }
  return [c, e];
}
const WALL = [
  ['#c9c2ba', '#b5b3b3', '#d8d2c8', '#9fa3aa', '#bca893', '#d1cfcd', '#8d8580', '#a98f7e'],
  ['#d9cdbd', '#c8b19b', '#e2dcd2', '#b39a86', '#cfc6bd', '#a98473', '#dbd5ce'],
  ['#d8cfc2', '#c4b8a8', '#e4dfd6', '#b7a693', '#cfc9c1', '#a89c90']
];
const FLAT = ['#8d8c8c', '#a3a09b', '#77797d', '#b1aca4', '#6f7f78', '#93897e'];
const TILE = ['#4c5058', '#5d5752', '#6b4e44', '#3f4650', '#77706a', '#54606a'];

const NOISE = `float h1(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n1(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}`;

// 雪が積もる高さ（m）。緯度と季節で変える
function snowLine(lat, at) {
  const m = new Date(at).getUTCMonth() + new Date(at).getUTCDate() / 31,
    winter = Math.cos(((m - 0.8) / 12) * 2 * Math.PI) * (lat < 0 ? -1 : 1);
  return 5500 - 70 * Math.abs(lat) - 1000 * winter;
}

// sun と mood は js/map.js の sunAt・moodAt から受け取る
export async function drawCity({ lat, lng, w, h, dpr = 2, at = Date.now(), sun: S, mood, dem }) {
  const M = MOOD[mood],
    P = plane(lat, lng),
    used = [], // 描き終えたら片づける絵
    junk = []; // 〃 部品
  const url = await tilesAt();
  const load = async (z, x, y, want, put) => {
    const n = 2 ** z;
    if (y < 0 || y >= n) return;
    const r = await fetch(
      url
        .replace('{z}', z)
        .replace('{x}', ((x % n) + n) % n)
        .replace('{y}', y)
    );
    if (!r.ok) throw r.status;
    const buf = await r.arrayBuffer(),
      t = P.at(z);
    if (buf.byteLength)
      readTile(buf, want, (l, o, G, type) => {
        for (const g of G) for (const q of g) ((q[0] = (x + q[0] - t.x) * t.s), (q[1] = (y + q[1] - t.y) * t.s));
        put(l, o, G, type);
      });
  };
  const sorter = D => (l, o, G, type) => {
    if (l === 'building') o.hide_3d || D.bld.push([o.render_height || 0, o.render_min_height || 0, G]);
    else if (l === 'transportation') type === 2 && o.brunnel !== 'tunnel' && D.road.push([o.class, o.brunnel, G]);
    else if (l === 'water') D.water.push(G);
    else D.land.push([o.class, o.subclass || '', G]);
  };
  const LAY = ['landcover', 'landuse', 'water', 'transportation'];

  /* 遠くの山と水 */
  const FG = P.four(28000, 10),
    NG = P.four(7000, 12);
  const far = { bld: [], road: [], land: [], water: [] };
  const [eF, eN] = await Promise.all([
    heights(FG, dem),
    heights(NG, dem),
    ...[0, 1, 2, 3].map(i => load(FG.z, FG.x0 + (i & 1), FG.y0 + (i >> 1), LAY, sorter(far)))
  ]);
  const el = (x, z) => {
    const m = Math.min(x - NG.left, NG.left + NG.size - x, z - NG.top, NG.top + NG.size - z) / 500;
    return m <= 0 ? eF(x, z) : m >= 1 ? eN(x, z) : eN(x, z) * m + eF(x, z) * (1 - m);
  };
  const e0 = el(0, 0),
    gy = (x, z) => el(x, z) - e0;
  await tick();
  const farArt = ground(far, 1536, FG.left + FG.size / 2, FG.top + FG.size / 2, FG.size / 2, false);
  used.push(farArt);

  /* 見る向き：山か水がきれいに入る方。同じくらいなら、日の当たる側が見えるよう北（南半球は南） */
  const wet = board(256),
    wg = wet.getContext('2d', { willReadFrequently: true });
  wg.drawImage(farArt, 0, 0, 256, 256);
  const wd = wg.getImageData(0, 0, 256, 256).data;
  used.push(wet);
  const isWet = (x, z) => {
    const a = (((x - FG.left) / FG.size) * 256) | 0,
      b = (((z - FG.top) / FG.size) * 256) | 0;
    return a >= 0 && b >= 0 && a < 256 && b < 256 && wd[(b * 256 + a) * 4 + 3] < 128;
  };
  let dir = [0, -1],
    best = -1e9;
  for (let i = 0; i < 24; i++) {
    const a = i * 15 * rad,
      d = [Math.sin(a), -Math.cos(a)];
    let top = 0,
      peak = 0,
      sea = 0;
    for (const o of [-10, 0, 10]) {
      const q = [Math.sin(a + o * rad), -Math.cos(a + o * rad)];
      for (let r = 900; r < 20000; r *= 1.12) {
        const x = q[0] * r,
          z = q[1] * r;
        if (Math.abs(x) > FG.size / 2 || Math.abs(z) > FG.size / 2) break;
        const y = gy(x, z) - 60;
        top = Math.max(top, (Math.atan2(y, r) / rad) * (o ? 0.6 : 1));
        if (r > 2500) peak = Math.max(peak, y * (o ? 0.6 : 1));
        if (r < 6000 && isWet(x, z)) sea += 1 / 51;
      }
    }
    const back = gy(-d[0] * BACK, -d[1] * BACK);
    // 近すぎる山は空をふさぐので、ほどよい高さを選ぶ。遠くの高い山はとくに
    const s =
      (top < 8 ? top : 8 - (top - 8) * 1.5) +
      Math.min(9, peak / 330) +
      sea * 4 -
      (d[1] * (lat < 0 ? -1 : 1) + 1) * 1.1 -
      Math.max(0, back - 60) / 12;
    if (s > best) ((best = s), (dir = d));
  }
  const side = [-dir[1], dir[0]],
    cam0 = [-dir[0] * BACK, -dir[1] * BACK],
    hfov = Math.atan(Math.tan((FOV / 2) * rad) * (w / h)) + 0.07;
  // カメラから見える所か。m は、影が入る分のゆとり
  const seen = (x, z, m = 60) => {
    const a = x - cam0[0],
      b = z - cam0[1],
      f = a * dir[0] + b * dir[1];
    return f > -m && Math.abs(a * side[0] + b * side[1]) < Math.max(0, f) * Math.tan(hfov) + m;
  };

  /* 近くの街 */
  const D = { bld: [], road: [], land: [], water: [] },
    t14 = P.at(14),
    want = new Map();
  for (let r = 0; r < SEE + BACK; r += t14.s / 4)
    for (let s = -1; s <= 1; s += 0.25) {
      const o = r * Math.tan(hfov) * s,
        x = cam0[0] + dir[0] * r + side[0] * o,
        z = cam0[1] + dir[1] * r + side[1] * o,
        k = [Math.floor(t14.x + x / t14.s), Math.floor(t14.y + z / t14.s)];
      want.has(k + '') || want.set(k + '', k);
    }
  await Promise.all(
    [...want.values()].slice(0, 10).map(([x, y]) => load(14, x, y, ['building', ...LAY], sorter(D)))
  ).catch(e => {
    used.forEach(free);
    throw e;
  });
  await tick();
  const NH = 950,
    nc = [dir[0] * 450, dir[1] * 450],
    MH = 2000,
    mc = [dir[0] * 1500, dir[1] * 1500];
  const nearArt = ground(D, 3072, ...nc, NH, true),
    midArt = ground(D, 1536, ...mc, MH, false);
  used.push(nearArt, midArt);
  await tick();

  /* 場面 */
  const cv = board(1),
    R = new T.WebGLRenderer({
      canvas: cv,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance'
    });
  let blob;
  try {
    R.setPixelRatio(dpr);
    R.setSize(w, h, false);
    R.shadowMap.enabled = true;
    R.shadowMap.type = T.PCFSoftShadowMap;
    R.toneMapping = T.ACESFilmicToneMapping;
    R.toneMappingExposure = M.exp;
    const sc = new T.Scene(),
      cam = new T.PerspectiveCamera(FOV, w / h, 8, 60000);
    const sa = Math.max(M.alt[0], Math.min(M.alt[1], S.alt)) * rad,
      sz = (mood === 'night' ? S.az + 180 : S.az) * rad,
      sd = new T.Vector3(Math.sin(sz) * Math.cos(sa), Math.sin(sa), -Math.cos(sz) * Math.cos(sa));
    const sun = new T.DirectionalLight(M.sun, M.sunI),
      mid = new T.Vector3(dir[0] * 380, 0, dir[1] * 380);
    sun.position.copy(sd).multiplyScalar(2500).add(mid);
    sun.target.position.copy(mid);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, { left: -800, right: 800, top: 800, bottom: -800, near: 100, far: 6000 });
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.9;
    sc.add(sun, sun.target, new T.HemisphereLight(M.up, M.down, M.amb));
    sc.fog = new T.FogExp2(M.fog, M.haze);
    const art = (c, wrap) => {
      const t = new T.CanvasTexture(c);
      t.colorSpace = T.SRGBColorSpace;
      t.anisotropy = 8;
      if (wrap) t.wrapS = t.wrapT = T.RepeatWrapping;
      junk.push(t);
      return t;
    };
    const add = (g, m, sh = true) => {
      const o = new T.Mesh(g, m);
      o.castShadow = o.receiveShadow = sh;
      o.frustumCulled = false;
      junk.push(g, m);
      sc.add(o);
      return o;
    };

    /* 地面 */
    const snow = snowLine(lat, at),
      snowy = (x, z) => Math.max(0, Math.min(1, (el(x, z) - snow) / 260 + 0.5));
    const dress = m => {
      m.onBeforeCompile = s => {
        s.uniforms.wDeep = { value: col(M.water) };
        s.uniforms.wSky = { value: col(M.low).lerp(col(M.mid), 0.45) };
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float sn;varying float vSn;varying vec3 vW;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSn=sn;vW=position;');
        s.fragmentShader = s.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>\nvarying float vSn;varying vec3 vW;uniform vec3 wDeep,wSky;float wA;\n${NOISE}`
          )
          .replace(
            '#include <map_fragment>',
            '#include <map_fragment>\nwA=1.-sampledDiffuseColor.a;diffuseColor.a=1.;float sN=smoothstep(.3,.7,vSn+(n1(vW.xz*.02)-.5)*.5);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.89,.95),sN*.93*(1.-wA));'
          )
          .replace(
            '#include <opaque_fragment>',
            `if(wA>.01){vec3 V=normalize(cameraPosition-vW);float d=length(cameraPosition-vW);float rp=(n1(vW.xz*vec2(.09,.05))+n1(vW.xz*.021)-1.)*.22*exp(-d*.0004);float f=pow(clamp(1.-V.y+rp,0.,1.),2.6);outgoingLight=mix(outgoingLight,mix(wDeep,wSky,f*.9),wA);}\n#include <opaque_fragment>`
          );
      };
      return m;
    };
    const land = (cx, cz, half, n, c, y, hole) => {
      const g = new T.PlaneGeometry(2 * half, 2 * half, n, n).rotateX(-Math.PI / 2).translate(cx, 0, cz),
        p = g.attributes.position,
        s = new Float32Array(p.count);
      for (let i = 0; i < p.count; i++) {
        const X = p.getX(i),
          Z = p.getZ(i);
        p.setY(i, gy(X, Z) + y);
        s[i] = snowy(X, Z);
      }
      g.setAttribute('sn', new T.BufferAttribute(s, 1));
      g.computeVertexNormals();
      if (hole) {
        // 細かい地面が重なるところは抜く
        const [hx, hz, hh] = hole,
          I = g.index.array,
          O = [],
          cell = (2 * half) / n;
        const hid = i => Math.max(Math.abs(p.getX(i) - hx), Math.abs(p.getZ(i) - hz)) < hh - Math.min(cell, hh / 4);
        for (let i = 0; i < I.length; i += 3)
          if (!(hid(I[i]) && hid(I[i + 1]) && hid(I[i + 2]))) O.push(I[i], I[i + 1], I[i + 2]);
        g.setIndex(O);
      }
      const m = add(g, dress(new T.MeshStandardMaterial({ map: art(c), roughness: 1 })));
      m.castShadow = false;
      return m;
    };
    const G0 = land(...nc, NH, 120, nearArt, 0);
    land(...mc, MH, 160, midArt, -1.5, [...nc, NH]);
    land(FG.left + FG.size / 2, FG.top + FG.size / 2, FG.size / 2, 320, farArt, -4, [...mc, MH]);
    await tick();
    if (M.road) {
      // 夜の道の明かり
      const c = board(1024),
        g = c.getContext('2d'),
        k = 512 / NH;
      used.push(c);
      g.fillStyle = '#000';
      g.fillRect(0, 0, 1024, 1024);
      g.setTransform(k, 0, 0, k, 512 - nc[0] * k, 512 - nc[1] * k);
      g.lineCap = 'round';
      for (const [W, a] of [
        [26, 0.16],
        [15, 0.3],
        [7, 0.45]
      ])
        for (const [cl, , G] of D.road) {
          const b = BIG.test(cl) ? 1 : cl === 'minor' ? 0.55 : 0;
          if (!b) continue;
          g.lineWidth = W * (b === 1 ? 1.3 : 0.8);
          g.strokeStyle = `rgba(255,176,96,${a * b})`;
          trace(g, G);
          g.stroke();
        }
      Object.assign(G0.material, { emissiveMap: art(c), emissive: col('#fff'), emissiveIntensity: M.road });
    }

    /* 建物 */
    const B = [];
    for (const [ht, mn, G] of D.bld) {
      let cur;
      for (const g of G) {
        if (g.length > 1 && g[0][0] === g.at(-1)[0] && g[0][1] === g.at(-1)[1]) g.pop();
        if (g.length < 3) continue;
        const a = area(g);
        if (a > 0) B.push((cur = { h: ht, m: mn, a, g: [g] }));
        else cur?.g.push(g);
      }
    }
    const r = rand(4242),
      pick = a => a[(r() * a.length) | 0];
    const box = () => ({ p: [], n: [], u: [], c: [] }),
      walls = [box(), box(), box()],
      roofs = box(),
      wc = WALL.map(a => a.map(col)),
      fc = FLAT.map(col),
      tc = TILE.map(col),
      white = col('#e6ebf3');
    const quad = (A, a, b, y0, y1, u0, u1, v0, v1, c, dk) => {
      const dx = b[0] - a[0],
        dz = b[1] - a[1],
        l = Math.hypot(dx, dz) || 1;
      for (const [q, y, u, v, s] of [
        [a, y0, u0, v0, dk],
        [b, y1, u1, v1, 1],
        [b, y0, u1, v0, dk],
        [a, y0, u0, v0, dk],
        [a, y1, u0, v1, 1],
        [b, y1, u1, v1, 1]
      ]) {
        A.p.push(q[0], y, q[1]);
        A.n.push(dz / l, 0, -dx / l);
        A.u.push(u, v);
        A.c.push(c.r * s, c.g * s, c.b * s);
      }
    };
    const cap = (g, y, c) => {
      const v = g.map(q => q.map(p => new T.Vector2(p[0], p[1]))),
        all = v.flat();
      let t;
      try {
        t = T.ShapeUtils.triangulateShape(v[0], v.slice(1));
      } catch (e) {
        return;
      }
      for (let f of t) {
        const [i, j, l] = f.map(i => all[i]);
        if ((j.x - i.x) * (l.y - i.y) - (l.x - i.x) * (j.y - i.y) > 0) f = [f[0], f[2], f[1]]; // 上を表にする
        for (const i of f) {
          roofs.p.push(all[i].x, y, all[i].y);
          roofs.n.push(0, 1, 0);
          roofs.c.push(c.r, c.g, c.b);
        }
      }
    };
    const homes = [];
    for (const b of B) {
      const g = b.g[0];
      let mx = 0,
        mz = 0;
      for (const p of g) ((mx += p[0]), (mz += p[1]));
      mx /= g.length;
      mz /= g.length;
      const ds = Math.hypot(mx - cam0[0], mz - cam0[1]);
      if (ds > SEE + BACK || !seen(mx, mz, 60 + Math.sqrt(b.a))) continue;
      let lo = 1e9;
      for (const p of g) lo = Math.min(lo, gy(p[0], p[1]));
      // 高さのない建物は、広さから決める
      let H = b.h;
      if (b.a < 45 && H <= 12) H = 3.2 + r() * 0.8;
      else if (H <= 5) H = b.a > 900 ? 9 + r() * 8 : b.a > 220 ? 7 + r() * 9 : 5.5 + r() * 3.6;
      else H += (r() - 0.5) * 1.6;
      homes.push({ ...b, H, lo, mx, mz, ds, top: lo + H });
    }
    // カメラの高さ：印が、前の建物や丘に隠れない所まで上げる
    let foot = 8;
    for (const b of homes) if (b.ds < 700 && inside(0, 0, b.g[0])) foot = Math.max(foot, b.top + 2);
    foot = Math.max(foot, gy(0, 0) + 8);
    let cy = Math.max(foot + 117, gy(...cam0) + 70);
    const block = homes.filter(b => b.ds < BACK && b.H > 12);
    for (let i = 0; i < 14; i++) {
      let hit = false;
      for (let t = 0.3; t < 0.96 && !hit; t += 0.03) {
        const x = cam0[0] * (1 - t),
          z = cam0[1] * (1 - t),
          y = cy + (foot - cy) * t;
        hit =
          gy(x, z) > y - 6 || block.some(b => b.top > y && Math.hypot(b.mx - x, b.mz - z) < 90 && inside(x, z, b.g[0]));
      }
      if (!hit) break;
      cy += 12;
    }
    const mask = board(950),
      mg = mask.getContext('2d', { willReadFrequently: true }); // 木を植えない所
    used.push(mask);
    let n = 0;
    for (const b of homes) {
      if (b.ds < 150 && b.top > cy - 25) continue; // カメラのすぐ前をふさぐもの
      if (++n % 1500 === 0) await tick();
      const { H, lo, top } = b,
        g = b.g[0],
        kind = H > 17 ? (r() < 0.55 ? 0 : 1) : b.a > 300 ? (r() < 0.6 ? 0 : 1) : 2,
        c = pick(wc[kind]),
        y0 = lo - 2 + b.m,
        off = ((r() * 10) | 0) / 10,
        floors = Math.max(1, Math.round((H + 2) / 3.5)) / 10,
        near = b.ds < 1300;
      for (const ring of b.g) {
        let s = off;
        for (let i = 0; i < ring.length; i++) {
          const p = ring[i],
            q = ring[(i + 1) % ring.length],
            nx = q[1] - p[1],
            nz = p[0] - q[0];
          const L = Math.hypot(nx, nz),
            e = s + Math.max(1, Math.round(L / 3.5)) / 10;
          // 遠くは、こちらを向いた壁だけ
          if (near || nx * (cam0[0] - p[0]) + nz * (cam0[1] - p[1]) > 0)
            quad(walls[kind], p, q, y0, top, s, e, off, off + floors, c, 0.55);
          s = e;
        }
      }
      const small = H < 11 && b.a < 260,
        sn = snowy(b.mx, b.mz) > 0.5,
        rc = sn ? white : pick(small ? tc : fc);
      if (small && g.length <= 6 && b.g.length === 1) {
        // 小さい家は、まん中が高い屋根
        const t = 2 + r() * 1.4;
        for (let i = 0; i < g.length; i++) {
          const p = g[i],
            q = g[(i + 1) % g.length],
            N = new T.Vector3(b.mx - p[0], t, b.mz - p[1])
              .cross(new T.Vector3(q[0] - p[0], 0, q[1] - p[1]))
              .normalize();
          if (N.y < 0) N.negate();
          for (const v of [
            [p[0], top, p[1]],
            [b.mx, top + t, b.mz],
            [q[0], top, q[1]]
          ]) {
            roofs.p.push(...v);
            roofs.n.push(N.x, N.y, N.z);
            roofs.c.push(rc.r, rc.g, rc.b);
          }
        }
        continue;
      }
      const edge = H > 11 && near ? 0.9 : 0;
      cap(b.g, top - edge, rc);
      if (edge)
        for (const ring of b.g)
          ring.forEach((p, i) => quad(roofs, ring[(i + 1) % ring.length], p, top - 0.9, top, 0, 0, 0, 0, c, 0.8));
      if (b.a > 140 && H > 11 && near) {
        // 屋上の小屋や機械
        const m = Math.min(9, (1 + b.a / 160) | 0),
          an = Math.atan2(g[1][1] - g[0][1], g[1][0] - g[0][0]),
          ca = Math.cos(an),
          s1 = Math.sin(an);
        for (let i = 0, t = 0; i < m && t < 30; t++) {
          const e = pick(g),
            k = 0.25 + r() * 0.6,
            x = b.mx + (e[0] - b.mx) * k,
            z = b.mz + (e[1] - b.mz) * k,
            s = i ? 1 + r() * 1.8 : 2.4 + r() * 2,
            hh = i ? 1.2 + r() * 1.2 : 3 + r() * 2,
            l = s * (1 + r()),
            Q = [
              [-l, -s],
              [l, -s],
              [l, s],
              [-l, s]
            ].map(([a, d]) => [x + a * ca - d * s1, z + a * s1 + d * ca]);
          if (!Q.every(p => inside(p[0], p[1], g))) continue;
          i++;
          const cu = pick(fc);
          Q.forEach((p, j) => quad(roofs, p, Q[(j + 1) % 4], top - 0.9, top - 0.9 + hh, 0, 0, 0, 0, cu, 0.75));
          cap([Q], top - 0.9 + hh, sn ? white : cu);
        }
      }
    }
    const solid = (A, m) => {
      const g = new T.BufferGeometry();
      for (const [k, v] of [
        ['position', A.p],
        ['normal', A.n],
        ['color', A.c]
      ])
        g.setAttribute(k, new T.Float32BufferAttribute(v, 3));
      if (m.map) g.setAttribute('uv', new T.Float32BufferAttribute(A.u, 2));
      add(g, m);
    };
    walls.forEach((A, i) => {
      const [c, e] = wallArt(i, M.on);
      used.push(c, e);
      if (A.p.length)
        solid(
          A,
          new T.MeshStandardMaterial({
            map: art(c, 1),
            emissiveMap: art(e, 1),
            emissive: '#fff',
            emissiveIntensity: M.win,
            vertexColors: true,
            roughness: 0.75,
            side: T.DoubleSide
          })
        );
    });
    if (roofs.p.length)
      solid(roofs, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: T.DoubleSide }));
    await tick();

    /* 木。森と公園の形を小さい絵に塗り、道・水・建物を消してから、残った所に植える */
    const q = rand(31),
      trees = [];
    const plant = (g, px, cx, cz, half, step, from, to, big) => {
      const k = px / 2 / half;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'source-over';
      g.fillStyle = '#000';
      g.fillRect(0, 0, px, px);
      g.setTransform(k, 0, 0, k, px / 2 - cx * k, px / 2 - cz * k);
      for (const [cl, s, G] of D.land) {
        const v =
          cl === 'wood'
            ? 255
            : cl === 'grass' && /park|garden|^grass$|scrub/.test(s)
              ? big
                ? 60
                : 110
              : cl === 'cemetery'
                ? 30
                : 0;
        if (v) fill(g, G, `rgb(${v},0,0)`);
      }
      for (const G of D.water) fill(g, G, '#000');
      for (const b of homes) if (Math.abs(b.mx - cx) < half && Math.abs(b.mz - cz) < half) fill(g, b.g, '#000');
      g.strokeStyle = '#000';
      for (const [cl, , G] of D.road) {
        g.lineWidth = (WAY[cl] || 3) + 3;
        trace(g, G);
        g.stroke();
      }
      const d = g.getImageData(0, 0, px, px).data;
      for (let x = cx - half; x < cx + half; x += step)
        for (let z = cz - half; z < cz + half; z += step) {
          const X = x + q() * step,
            Z = z + q() * step,
            i = ((((Z - cz + half) * k) | 0) * px + (((X - cx + half) * k) | 0)) * 4;
          if (!(q() * 255 < d[i])) continue;
          const l = Math.hypot(X - cam0[0], Z - cam0[1]);
          if (l < from || l >= to || !seen(X, Z) || snowy(X, Z) > 0.75) continue;
          trees.push([X, Z, big ? 4.4 + q() * 2.6 : d[i] > 200 ? 3.4 + q() * 2.4 : 2.6 + q() * 2.2, l]);
        }
    };
    plant(mg, 950, ...nc, NH, 6.4, 60, 900, false);
    plant(mg, 950, ...mc, MH, 8.6, 900, 2900, true);
    for (const [cl, br, G] of D.road)
      if (BIG.test(cl) && br !== 'bridge')
        for (const g of G)
          for (let i = 1; i < g.length; i++) {
            const [a, z] = g[i - 1],
              [x2, z2] = g[i],
              l = Math.hypot(x2 - a, z2 - z);
            if (!l || !seen(a, z, 100) || Math.hypot(a, z) > 1000 || snowy(a, z) > 0.5) continue;
            const W = /trunk|primary/.test(cl) ? 11 : cl === 'secondary' ? 9 : 7;
            for (let t = 6; t < l; t += 11)
              for (const s of [-1, 1])
                if (q() < 0.7) {
                  const X = a + ((x2 - a) * t) / l - ((z2 - z) / l) * W * s,
                    Z = z + ((z2 - z) * t) / l + ((x2 - a) / l) * W * s;
                  trees.push([X, Z, 1.9 + q() * 1.1, Math.hypot(X - cam0[0], Z - cam0[1])]);
                }
          }
    const leaf = new T.IcosahedronGeometry(1, 1),
      lp = leaf.attributes.position;
    for (let i = 0; i < lp.count; i++) {
      const x = lp.getX(i),
        y = lp.getY(i),
        z = lp.getZ(i),
        s = Math.sin(Math.round(x * 50) * 12.9 + Math.round(y * 50) * 78.2 + Math.round(z * 50) * 37.7) * 43758.5,
        k = 0.78 + 0.36 * (s - Math.floor(s));
      lp.setXYZ(i, x * k, y * k, z * k);
      leaf.attributes.normal.setXYZ(i, x, y, z);
    }
    const puffs = l => (l < 420 ? 14 : l < 700 ? 6 : l < 900 ? 3 : 1),
      mat = new T.Matrix4(),
      rot = new T.Quaternion(),
      at3 = new T.Vector3(),
      sz3 = new T.Vector3(),
      eu = new T.Euler(),
      tint = new T.Color();
    const forest = new T.InstancedMesh(
      leaf,
      new T.MeshStandardMaterial({ roughness: 1 }),
      trees.reduce((s, t) => s + puffs(t[3]), 0)
    );
    let k = 0;
    for (const [x, z, s, l] of trees) {
      const y = gy(x, z),
        c = puffs(l),
        hue = 0.25 + q() * 0.06,
        lum = 0.075 + q() * 0.045 + 0.03 * Math.sin(x * 0.013 + 2 * Math.sin(z * 0.011)); // 山のむら
      for (let j = 0; j < c; j++) {
        const a = q() * 6.3;
        let f = 1,
          dx = 0,
          dy = s * 0.9,
          dz = 0;
        if (c > 3) {
          const u = Math.acos(1 - 1.35 * q()),
            d = s * 0.72;
          f = 0.32 + q() * 0.2;
          dx = Math.sin(u) * Math.cos(a) * d;
          dz = Math.sin(u) * Math.sin(a) * d;
          dy = s * 1.15 + Math.cos(u) * d * 1.05;
        } else if (c > 1) {
          f = j ? 0.72 : 1;
          dx = j && Math.cos(a) * s * 0.55;
          dz = j && Math.sin(a) * s * 0.55;
          dy = s * (j ? 1.15 : 1.55);
        }
        mat.compose(
          at3.set(x + dx, y + dy, z + dz),
          rot.setFromEuler(eu.set(q() * 3, q() * 6, 0)),
          sz3.set(s * f, s * f * 0.92, s * f)
        );
        forest.setMatrixAt(k, mat);
        forest.setColorAt(k++, tint.setHSL(hue, 0.3 + q() * 0.12, lum + q() * 0.04));
      }
    }
    forest.castShadow = forest.receiveShadow = true;
    forest.frustumCulled = false;
    junk.push(leaf, forest.material, forest);
    if (k) sc.add(forest);
    await tick();

    /* 車と明かり */
    const cars = [],
      lp3 = [],
      lc3 = [],
      paint = ['#f2f1ee', '#1d1f24', '#8e949c', '#a92b33', '#31476d', '#d9d6cf'].map(col);
    for (const [cl, , G] of D.road)
      if (BIG.test(cl) || cl === 'minor')
        for (const g of G)
          for (let i = 1; i < g.length; i++) {
            const [a, z] = g[i - 1],
              [x2, z2] = g[i],
              l = Math.hypot(x2 - a, z2 - z);
            if (!l || !seen(a, z, 100) || Math.hypot(a, z) > 1500) continue;
            const mj = cl !== 'minor',
              dx = (x2 - a) / l,
              dz = (z2 - z) / l;
            for (let t = q() * 14; t < l; t += mj ? 9 + q() * 26 : 50 + q() * 90)
              for (const o of /trunk|primary/.test(cl) ? [2, 5.4] : [mj ? 1.8 : 1.4])
                for (const s of [-1, 1])
                  if (q() < 0.6)
                    cars.push([
                      a + dx * t - dz * o * s,
                      z + dz * t + dx * o * s,
                      Math.atan2(-dz, dx) + (s > 0 ? Math.PI : 0)
                    ]);
            if (M.lamp)
              for (let t = q() * 20; t < l; t += mj ? 24 : 34) {
                const o = (mj ? 8 : 3.4) * (q() < 0.5 ? -1 : 1),
                  x = a + dx * t - dz * o,
                  Z = z + dz * t + dx * o,
                  c = col(q() < 0.7 ? '#ffcf8e' : '#fff0da');
                lp3.push(x, gy(x, Z) + 6, Z);
                lc3.push(c.r, c.g, c.b);
              }
          }
    if (cars.length) {
      const body = new T.InstancedMesh(
          new T.BoxGeometry(4.4, 1.4, 1.8),
          new T.MeshStandardMaterial({ roughness: 0.35, metalness: 0.2 }),
          cars.length
        ),
        roof = new T.InstancedMesh(
          new T.BoxGeometry(2.3, 0.7, 1.6),
          new T.MeshStandardMaterial({ color: '#20242b', roughness: 0.2 }),
          cars.length
        ),
        up = new T.Vector3(0, 1, 0),
        one = new T.Vector3(1, 1, 1);
      cars.forEach(([x, z, a], i) => {
        const y = gy(x, z),
          hx = Math.cos(a),
          hz = -Math.sin(a);
        rot.setFromAxisAngle(up, a);
        body.setMatrixAt(i, mat.compose(at3.set(x, y + 1, z), rot, one));
        roof.setMatrixAt(i, mat.compose(at3.set(x, y + 1.9, z), rot, one));
        body.setColorAt(i, paint[(q() * 6) | 0]);
        if (M.lamp)
          for (const e of [-0.6, 0.6]) {
            lp3.push(
              x + hx * 2.6 - hz * e,
              y + 1.1,
              z + hz * 2.6 + hx * e,
              x - hx * 2.6 - hz * e,
              y + 1.1,
              z - hz * 2.6 + hx * e
            );
            lc3.push(1, 0.93, 0.78, 1, 0.12, 0.08);
          }
      });
      for (const m of [body, roof]) ((m.frustumCulled = false), junk.push(m, m.geometry, m.material), sc.add(m));
    }
    if (lp3.length) {
      const c = board(64),
        g = c.getContext('2d'),
        gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      [
        [0, '#fff'],
        [0.12, '#fffc'],
        [0.35, '#fff3'],
        [1, '#fff0']
      ].forEach(s => gr.addColorStop(...s));
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
      used.push(c);
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(lp3, 3));
      geo.setAttribute('color', new T.Float32BufferAttribute(lc3, 3));
      const m = new T.PointsMaterial({
          size: 11 * M.lamp,
          map: art(c),
          vertexColors: true,
          transparent: true,
          depthWrite: false,
          blending: T.AdditiveBlending
        }),
        o = new T.Points(geo, m);
      o.frustumCulled = false;
      junk.push(geo, m);
      sc.add(o);
    }

    /* 空 */
    const dome = add(
      new T.SphereGeometry(45000, 48, 32),
      new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        toneMapped: false,
        uniforms: Object.fromEntries(
          Object.entries({
            a: col(M.top),
            b: col(M.mid),
            c: col(M.low),
            s: sd,
            cd: new T.Color(...M.dark),
            cb: new T.Color(...M.lit),
            sg: M.glow,
            st: M.star,
            ca: M.cloud,
            uo: 3 + (Math.abs(lat * 7 + lng * 13) % 20)
          }).map(([k, value]) => [k, { value }])
        ),
        vertexShader:
          'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `varying vec3 d;uniform vec3 a,b,c,s,cd,cb;uniform float sg,st,ca,uo;${NOISE}
float f(vec2 p){float v=0.,w=.5;for(int i=0;i<6;i++){v+=w*n1(p);p=mat2(1.6,1.2,-1.2,1.6)*p;w*=.5;}return v;}
void main(){vec3 q=normalize(d);float y=max(q.y,0.);
vec3 k=mix(mix(c,b,smoothstep(0.,.13,y)),a,smoothstep(.09,.34,y));
k+=vec3(1.,.55,.25)*pow(max(dot(q,s),0.),6.)*sg;
k+=vec3(st)*step(.9985,h1(floor(q.xz/(y+.4)*260.)))*smoothstep(.1,.4,y);
vec2 u=q.xz/(y+.09)*vec2(.55,.8)+uo;float m=f(u),m2=f(u+s.xz*.12),cl=smoothstep(.52,.86,m)*smoothstep(.015,.09,y);
k=mix(k,mix(cd,cb,clamp((m-m2)*5.+.55,0.,1.)),cl*ca);
gl_FragColor=vec4(k,1.);
#include <colorspace_fragment>
}`
      }),
      false
    );
    dome.position.set(cam0[0], 0, cam0[1]);

    const down = Math.atan2(cy - foot, BACK) - DROP * rad;
    cam.position.set(cam0[0], cy, cam0[1]);
    cam.lookAt(cam0[0] + dir[0], cy - Math.tan(down), cam0[1] + dir[1]);
    await tick();
    R.render(sc, cam);
    blob = await new Promise((ok, ng) => cv.toBlob(b => (b ? ok(b) : ng('絵にできませんでした')), 'image/jpeg', 0.88));
  } finally {
    junk.forEach(x => x.dispose?.());
    R.dispose();
    R.forceContextLoss();
    used.forEach(free);
    free(cv);
  }
  return blob;
}
