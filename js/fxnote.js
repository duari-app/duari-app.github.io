// Duari：ノートを書き終えたときの演出（しおりを挟んで閉じ、輪の印を押して次の人へ）を three.js で描く。
// 書く画面の紙（.paper.wpaper）と同じ見た目の紙から始まり、その場でノートが閉じていく。
import * as T from '../vendor/three-170.min.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';
import { RoundedBoxGeometry } from '../vendor/RoundedBoxGeometry.js';

const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const seg = (t, a, b) => cl((t - a) / (b - a));
const ss = (a, b, x) => {
  const u = seg(x, a, b);
  return u * u * (3 - 2 * u);
};
const eio = u => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const eout = u => 1 - Math.pow(1 - u, 3);
const lerp = (a, b, u) => a + (b - a) * u;
let sd = 11;
const rnd = () => {
  sd = (sd * 16807) % 2147483647;
  return sd / 2147483647;
};
const cv = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
};
const tex = (c, srgb = true) => {
  const t = new T.CanvasTexture(c);
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

// 書く画面と同じ紙を canvas に描く（読む画面・書く画面と同じ色と罫線）
export function drawPaper(c, x, { g = 28, rb = 24, rt = 84, scale = 2, gutter = 'left' } = {}) {
  const W = c.width / scale,
    H = c.height / scale;
  x.save();
  x.scale(scale, scale);
  x.fillStyle = '#f2eadb';
  x.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) {
    const v = (80 + rnd() * 60) | 0;
    x.fillStyle = `rgba(${v},${v - 10},${v - 25},${rnd() * 0.06})`;
    x.fillRect(rnd() * W, rnd() * H, 0.5 + rnd(), 0.5 + rnd());
  }
  const gr = gutter === 'left' ? x.createLinearGradient(0, 0, 22, 0) : x.createLinearGradient(W, 0, W - 22, 0);
  gr.addColorStop(0, 'rgba(70,45,20,.2)');
  gr.addColorStop(1, 'rgba(70,45,20,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(140,118,90,.34)';
  for (let y = rt + rb; y < H; y += g) x.fillRect(0, y, W, 1);
  x.fillStyle = 'rgba(125,30,43,.32)';
  x.fillRect(gutter === 'left' ? 32 : W - 34, 0, 1.5, H);
  x.restore();
}

export function makeNoteScene(
  stage,
  { w, h, rect, right, left, ringUrl = 'ring.png', target, shine: useShine = true }
) {
  let ringReady;
  const ready = new Promise(r => {
    ringReady = r;
  });
  const r = new T.WebGLRenderer({ antialias: true, alpha: true });
  // 画面の細かさ（2026-12-24）：3倍の画面では3倍で描き、はじめの十数コマが重ければ2倍に下げる
  r.setPixelRatio(Math.min(3, devicePixelRatio || 1));
  let fq = [],
    fl = 0,
    fn = 0;
  const slow = () => {
    const n = performance.now();
    if (fl && ++fn > 4 && fq.length < 12) {
      fq.push(n - fl);
      if (fq.length === 12 && [...fq].sort((a, b) => a - b)[6] > 22 && r.getPixelRatio() > 2) {
        r.setPixelRatio(2);
        r.setSize(w, h);
      }
    }
    fl = n;
  };
  r.setSize(w, h);
  r.toneMapping = T.NeutralToneMapping;
  r.toneMappingExposure = 0.95;
  r.outputColorSpace = T.SRGBColorSpace;
  r.shadowMap.enabled = true;
  r.shadowMap.type = T.PCFSoftShadowMap;
  r.setClearColor(0x000000, 0);
  r.domElement.className = 'gl';
  stage.appendChild(r.domElement);
  const sc = new T.Scene();
  const pm = new T.PMREMGenerator(r);
  sc.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  sc.environmentIntensity = 0.22;

  // 単位：ページの幅を 1.55 とする。画面の px は U をかけて変換する
  const BW = 1.55,
    U = (BW - 0.03) / rect.width,
    BH = rect.height * U + 0.05,
    CT = 0.05,
    PD = 0.12,
    HP = CT + PD;
  const fov = 30;
  let dist = ((h / 2) * U) / Math.tan((fov * Math.PI) / 360);
  const cam = new T.PerspectiveCamera(fov, w / h, 0.05, 100);
  const key = new T.SpotLight(0xfff6ee, 40, 0, 0.72, 1, 1.5);
  key.position.set(-2.4, 2.6, 7.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.01;
  key.shadow.radius = 5;
  sc.add(key, key.target);
  sc.add(new T.HemisphereLight(0x8090b0, 0x1a120c, 0.18));
  const rim = new T.DirectionalLight(0xbfd0ff, 0.35);
  rim.position.set(4, 5, 2.5);
  sc.add(rim);

  // 机：暗いくるみ材
  const [tc, tx] = cv(1024, 1024);
  {
    const id = tx.createImageData(1024, 1024),
      D = id.data,
      ph = [];
    for (let k = 0; k < 6; k++) ph.push([rnd() * 6.28, 1 + rnd() * 3]);
    for (let y = 0; y < 1024; y++)
      for (let X = 0; X < 1024; X++) {
        const u = X / 1024,
          v = y / 1024;
        let wv = 0;
        for (const [p, f] of ph) wv += Math.sin(v * f * 6.28 + p + u * 1.3) * 0.12;
        const gg = Math.sin((u * 38 + wv * 9 + Math.sin(v * 5.3 + u * 2) * 1.2) * 3.14) * 0.5 + 0.5,
          fine = Math.sin(u * 900 + wv * 40) * 0.5 + 0.5;
        const t = 0.55 + gg * 0.3 + fine * 0.08 + (rnd() - 0.5) * 0.06,
          i = (y * 1024 + X) * 4;
        D[i] = 17 * t + 3;
        D[i + 1] = 11 * t + 2;
        D[i + 2] = 8 * t + 2;
        D[i + 3] = 255;
      }
    tx.putImageData(id, 0, 0);
  }
  const tableM = new T.MeshPhysicalMaterial({
    map: tex(tc),
    roughness: 0.6,
    clearcoat: 0.2,
    clearcoatRoughness: 0.6,
    transparent: true,
    opacity: 0
  });
  const table = new T.Mesh(new T.PlaneGeometry(16, 16), tableM);
  table.rotation.z = 0.08;
  table.position.z = -0.002;
  table.receiveShadow = true;
  table.visible = false;

  // 紙
  const rT = tex(right),
    lT = tex(left);
  const [ec, ex] = cv(16, 512);
  ex.fillStyle = '#e6dcc8';
  ex.fillRect(0, 0, 16, 512);
  for (let y = 0; y < 512; y += 3) {
    ex.fillStyle = `rgba(120,100,70,${0.12 + rnd() * 0.18})`;
    ex.fillRect(0, y, 16, 1);
  }
  const eT = tex(ec),
    edgeM = new T.MeshStandardMaterial({ map: eT, roughness: 0.95 });
  // 革
  const [gc, gx] = cv(512, 512);
  {
    const id = gx.createImageData(512, 512);
    for (let i = 0; i < id.data.length; i += 4) {
      const v = 128 + (rnd() - 0.5) * 70;
      id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
      id.data[i + 3] = 255;
    }
    gx.putImageData(id, 0, 0);
    gx.filter = 'blur(1.2px)';
    gx.drawImage(gc, 0, 0);
    gx.filter = 'none';
  }
  const grainT = tex(gc, false);
  grainT.wrapS = grainT.wrapT = T.RepeatWrapping;
  grainT.repeat.set(2, 2);
  const leather = new T.MeshPhysicalMaterial({
    color: 0x141415,
    roughness: 0.64,
    bumpMap: grainT,
    bumpScale: 3,
    sheen: 0.18,
    sheenColor: new T.Color(0x2c2c2e),
    sheenRoughness: 0.55,
    specularIntensity: 0.8
  });
  // 表紙：プロフィールの思い出の本と同じ（黒い革に輪の空押し＝凹みだけで色はつけない、左下に D U A R I）
  const FW = 1024,
    FH = Math.round((1024 * (BH + 0.09)) / (BW + 0.07));
  const [fc, fx] = cv(FW, FH),
    [bc, bx] = cv(FW, FH);
  {
    fx.fillStyle = '#fff';
    fx.fillRect(0, 0, FW, FH);
    bx.fillStyle = '#808080';
    bx.fillRect(0, 0, FW, FH);
    bx.globalAlpha = 0.55;
    for (let yy = 0; yy < FH; yy += 256) for (let xx = 0; xx < FW; xx += 256) bx.drawImage(gc, xx, yy, 256, 256);
    bx.globalAlpha = 1;
    const [ec, ex] = cv(FW, FH);
    ex.fillStyle = '#000';
    ex.fillRect(0, 0, FW, FH);
    ex.fillStyle = '#7d7a78';
    ex.font = '600 26px "Helvetica Neue",Arial,sans-serif';
    try {
      ex.letterSpacing = '6px';
    } catch (_) {}
    ex.fillText('DUARI', 96, FH - 118);
    var emT = tex(ec);
    const im = new Image();
    im.onerror = () => ringReady();
    im.onload = () => {
      const rw = FW * 0.5,
        rh = (rw * im.height) / im.width,
        x0 = (FW - rw) / 2 + 10,
        y0 = FH * 0.47 - rh / 2;
      bx.save();
      bx.globalCompositeOperation = 'multiply';
      bx.filter = 'grayscale(1) brightness(.5) blur(2.5px)';
      bx.drawImage(im, x0, y0, rw, rh);
      bx.restore();
      fx.save();
      fx.globalAlpha = 0.35;
      fx.filter = 'grayscale(1) brightness(.35) blur(1px)';
      fx.drawImage(im, x0, y0, rw, rh);
      fx.restore();
      fT.needsUpdate = true;
      bT.needsUpdate = true;
      ringReady();
    };
    im.src = ringUrl;
  }
  const bT = tex(bc, false);
  const fT = tex(fc);

  const pivot = new T.Group();
  sc.add(pivot);
  const pL = new T.DirectionalLight(0xffffff, 0);
  pL.position.set(-3, 4, 6);
  sc.add(pL);
  const pL2 = new T.DirectionalLight(0xffe2c8, 0);
  pL2.position.set(5, -1, 2);
  sc.add(pL2);
  const book = new T.Group();
  pivot.add(book);
  const mk = (g, m, cs = true) => {
    const o = new T.Mesh(g, m);
    o.castShadow = cs;
    o.receiveShadow = true;
    return o;
  };
  const covG = new RoundedBoxGeometry(BW + 0.07, BH + 0.09, CT, 4, 0.022);
  const ptop = (u, k) =>
    HP + k * (-0.07 * Math.exp(-u * 7.5) + 0.018 * Math.sin(Math.min(1, u * 1.25) * Math.PI) * (1 - u * 0.4));
  function makeHalf(side, map) {
    const g = new T.Group(),
      zo = -HP;
    const cov = mk(covG, leather);
    cov.position.set(side * (BW / 2 + 0.03), 0, CT / 2 + zo);
    g.add(cov);
    const NX = 44,
      pw = BW - 0.03,
      ph = BH - 0.05;
    const top = new T.PlaneGeometry(pw, ph, NX, 1),
      tp = top.attributes.position,
      tu = [];
    for (let i = 0; i < tp.count; i++) tu.push([(tp.getX(i) + pw / 2) / pw, tp.getY(i)]);
    g.add(mk(top, new T.MeshStandardMaterial({ map, roughness: 0.9 })));
    const wall = yy => {
      const geo = new T.BufferGeometry(),
        pos = new Float32Array((NX + 1) * 6),
        uvs = new Float32Array((NX + 1) * 4),
        idx = [];
      for (let i = 0; i <= NX; i++) {
        uvs.set([i / NX, 0], i * 4);
        uvs.set([i / NX, 1], i * 4 + 2);
        if (i < NX) {
          const a = i * 2;
          idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
      geo.setAttribute('position', new T.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new T.BufferAttribute(uvs, 2));
      geo.setIndex(idx);
      g.add(mk(geo, new T.MeshStandardMaterial({ map: eT, roughness: 0.95, side: T.DoubleSide })));
      return { geo, pos, yy };
    };
    const w1 = wall(-ph / 2),
      w2 = wall(ph / 2);
    const om = mk(new T.PlaneGeometry(PD, ph), edgeM);
    om.rotation.y = (side * Math.PI) / 2;
    g.add(om);
    return {
      g,
      shape(k) {
        for (let i = 0; i < tp.count; i++) {
          const [u, y] = tu[i];
          const uu = side < 0 ? 1 - u : u;
          tp.setXYZ(i, side * uu * pw, y, ptop(uu, k) + zo);
        }
        tp.needsUpdate = true;
        top.computeVertexNormals();
        for (const wl of [w1, w2]) {
          for (let i = 0; i <= NX; i++) {
            const uu = i / NX,
              xx = side * uu * pw;
            wl.pos.set([xx, wl.yy, CT + zo], i * 6);
            wl.pos.set([xx, wl.yy, ptop(uu, k) + zo], i * 6 + 3);
          }
          wl.geo.attributes.position.needsUpdate = true;
          wl.geo.computeVertexNormals();
        }
        const zt = ptop(1, k);
        om.position.set(side * pw, 0, (CT + zt) / 2 + zo);
        om.scale.set((zt - CT) / PD, 1, 1);
      }
    };
  }
  const LH = makeHalf(-1, lT),
    RH = makeHalf(1, rT);
  LH.g.position.z = HP;
  RH.g.position.z = HP;
  book.add(LH.g, RH.g);
  const decal = new T.Mesh(
    new T.PlaneGeometry(BW + 0.05, BH + 0.07),
    new T.MeshPhysicalMaterial({
      map: fT,
      color: 0x161617,
      roughness: 0.62,
      bumpMap: bT,
      bumpScale: 2.6,
      sheen: 0.18,
      sheenColor: new T.Color(0x2c2c2e),
      sheenRoughness: 0.55,
      specularIntensity: 0.8,
      emissive: 0xffffff,
      emissiveMap: emT,
      emissiveIntensity: 0.55,
      polygonOffset: true,
      polygonOffsetFactor: -2
    })
  );
  decal.position.set(-(BW / 2 + 0.03), 0, -HP - 0.0015);
  decal.rotation.y = Math.PI;
  LH.g.add(decal);
  // 表紙をななめに走る光（光の帯を表紙の上ですべらせる）
  const [shc, shx] = cv(1024, 512);
  {
    shx.fillStyle = '#000';
    shx.fillRect(0, 0, 1024, 512);
    shx.setTransform(1, 0, -0.55, 1, 140, 0);
    const gr = shx.createLinearGradient(400, 0, 624, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(0.35, 'rgb(60,44,24)');
    gr.addColorStop(0.48, 'rgb(230,190,130)');
    gr.addColorStop(0.5, 'rgb(255,236,200)');
    gr.addColorStop(0.52, 'rgb(230,190,130)');
    gr.addColorStop(0.65, 'rgb(60,44,24)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    shx.fillStyle = gr;
    shx.fillRect(400, 0, 224, 512);
  }
  const shT = tex(shc);
  shT.wrapS = shT.wrapT = T.ClampToEdgeWrapping;
  shT.repeat.set(0.5, 1);
  const shine = new T.Mesh(
    new T.PlaneGeometry(BW + 0.05, BH + 0.07),
    new T.MeshBasicMaterial({
      map: shT,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      opacity: 0
    })
  );
  shine.position.set(-(BW / 2 + 0.03), 0, -HP - 0.004);
  shine.rotation.y = Math.PI;
  shine.renderOrder = 3;
  LH.g.add(shine);
  const ringT = new T.TextureLoader().load(ringUrl, t => {
    t.colorSpace = T.SRGBColorSpace;
    t.needsUpdate = true;
  });
  const RA = 403 / 296,
    ringW = 0.7;
  const ring = new T.Mesh(
    new T.PlaneGeometry(ringW, ringW / RA),
    new T.MeshBasicMaterial({
      map: ringT,
      transparent: true,
      toneMapped: false,
      color: 0xb3b3b3,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4
    })
  );
  ring.renderOrder = 2;
  ring.position.set(BW / 2 + 0.03, BH * 0.06, -HP - 0.003);
  ring.rotation.y = Math.PI;
  ring.visible = false;
  RH.g.add(ring);
  // 背
  const SN = 24,
    spG = new T.PlaneGeometry(1, BH + 0.09, SN, 1),
    spP = spG.attributes.position,
    spY = [];
  for (let i = 0; i < spP.count; i++) spY.push([spP.getX(i) + 0.5, spP.getY(i)]);
  const spine = mk(
    spG,
    new T.MeshPhysicalMaterial({
      color: 0x141415,
      roughness: 0.6,
      bumpMap: grainT,
      bumpScale: 2,
      sheen: 0.25,
      side: T.DoubleSide
    })
  );
  book.add(spine);
  const spineShape = cz => {
    const A = cz * Math.PI;
    for (let i = 0; i < spP.count; i++) {
      const [u, y] = spY[i],
        a = u * A;
      spP.setXYZ(i, HP * Math.sin(a), y, HP - HP * Math.cos(a));
    }
    spP.needsUpdate = true;
    spG.computeVertexNormals();
    spine.visible = cz > 0.02;
  };
  // しおり
  const RN = 60,
    RL = BH + 0.62,
    RWD = 0.07;
  const [ac, ax] = cv(32, 256);
  ax.fillStyle = '#fff';
  ax.fillRect(0, 0, 32, 256);
  ax.fillStyle = '#000';
  ax.beginPath();
  ax.moveTo(0, 256);
  ax.lineTo(16, 232);
  ax.lineTo(32, 256);
  ax.fill();
  const ribG = new T.PlaneGeometry(RWD, 1, 1, RN),
    ribP = ribG.attributes.position;
  const rib = mk(
    ribG,
    new T.MeshPhysicalMaterial({
      color: 0xc99a2e,
      metalness: 0.35,
      roughness: 0.34,
      sheen: 0.6,
      sheenColor: new T.Color(0xffe08a),
      emissive: 0x2a1a02,
      transparent: true,
      side: T.DoubleSide,
      alphaMap: tex(ac, false),
      alphaTest: 0.02,
      depthWrite: false
    })
  );
  book.add(rib);
  const anchor = [0.02, BH / 2 - 0.02];
  const ribPose = (b, cz, k) => {
    const pts = [],
      d0 = [-0.42, -1],
      n0 = Math.hypot(...d0);
    for (let i = 0; i <= RN; i++) {
      const s = (i / RN) * RL;
      let x = lerp(anchor[0] + (d0[0] / n0) * s, anchor[0] + 0.03 + Math.sin(s * 3) * 0.006, eio(b)),
        y = lerp(anchor[1] + (d0[1] / n0) * s, anchor[1] - s, eio(b)),
        z;
      if (y > -BH / 2 + 0.02 && Math.abs(x) < BW) z = ptop(Math.min(1, Math.abs(x) / (BW - 0.03)), k) + 0.004;
      else {
        const o = Math.max(0, -BH / 2 + 0.02 - y);
        z =
          cz < 0.01
            ? Math.max(0.004, ptop(Math.min(1, Math.abs(x) / (BW - 0.03)), k) - o * 1.7)
            : Math.max(0.004, HP - o * 1.7);
        y = -BH / 2 + 0.02 - o * 0.62;
      }
      z += Math.sin(Math.PI * cl(b)) * 0.62 * Math.pow(s / RL, 0.8);
      pts.push([x, y, z]);
    }
    return pts;
  };
  const ribApply = pts => {
    // 幅の向きは一つ前の向きを引きついで決める（垂れた所でねじれないように）
    let nx = 1,
      ny = 0,
      nz = 0;
    for (let i = RN; i >= 0; i--) {
      const p = pts[RN - i],
        q = pts[Math.min(RN, RN - i + 1)],
        q0 = pts[Math.max(0, RN - i - 1)];
      let tx = q[0] - q0[0],
        ty = q[1] - q0[1],
        tz = q[2] - q0[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      if (i === RN) {
        nx = ty;
        ny = -tx;
        nz = 0;
      } // 最初は紙に平らに
      const dp = nx * tx + ny * ty + nz * tz;
      nx -= dp * tx;
      ny -= dp * ty;
      nz -= dp * tz;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;
      const hx = (nx * RWD) / 2,
        hy = (ny * RWD) / 2,
        hz = (nz * RWD) / 2;
      ribP.setXYZ(i * 2, p[0] + hx, p[1] + hy, p[2] + hz);
      ribP.setXYZ(i * 2 + 1, p[0] - hx, p[1] - hy, p[2] - hz);
    }
    ribP.needsUpdate = true;
    ribG.computeVertexNormals();
  };

  // しおりの動き：上の端は本の背に留まり、下の端を指でつまんで持ち上げ、ページの真ん中に下ろす。あいだはひもの重さで垂れる（やわらかいひもの計算）
  const SURF = (x, y, k) =>
    y > -BH / 2 + 0.02 && y < BH / 2 && Math.abs(x) < BW - 0.03
      ? ptop(Math.min(1, Math.abs(x) / (BW - 0.03)), k) + 0.004
      : -9;
  const SL = RL / RN;
  let sim = null;
  const simReset = () => {
    const p0 = ribPose(0, 0, 1);
    sim = { t: 1300, p: p0.map(q => q.slice()), o: p0.map(q => q.slice()) };
  };
  const tailAt = (t, p0) => {
    // つまんだ先は、背の留め口を中心に弧を描いて持ち上げ、まっすぐ下ろす
    const u = eio(ss(1300, 2150, t)),
      dx = p0[0] - anchor[0],
      dy = p0[1] - anchor[1],
      R = Math.hypot(dx, dy),
      th0 = Math.atan2(dx, -dy);
    const th = lerp(th0, 0, u),
      rr = R * (1 - 0.05 * Math.sin(Math.PI * u));
    return [
      anchor[0] + 0.01 * u + rr * Math.sin(th),
      anchor[1] - rr * Math.cos(th),
      lerp(p0[2], HP - 0.3, u) + 0.42 * Math.sin(Math.PI * u)
    ];
  };
  const simTo = (t, k) => {
    if (!sim || t < sim.t) simReset();
    const P = sim.p,
      O = sim.o,
      tail0 = ribPose(0, 0, 1)[RN],
      dt = 1 / 240,
      g = 9.8 * 0.55;
    while (sim.t < t) {
      sim.t += dt * 1000;
      const held = sim.t < 2150;
      for (let i = 1; i <= RN; i++) {
        if (i === RN && held) continue;
        const p = P[i],
          o = O[i];
        const vx = (p[0] - o[0]) * 0.965,
          vy = (p[1] - o[1]) * 0.965,
          vz = (p[2] - o[2]) * 0.975;
        o[0] = p[0];
        o[1] = p[1];
        o[2] = p[2];
        p[0] += vx;
        p[1] += vy;
        p[2] += vz - g * dt * dt;
      }
      if (held) {
        const q = tailAt(sim.t, tail0);
        O[RN] = P[RN].slice();
        P[RN][0] = q[0];
        P[RN][1] = q[1];
        P[RN][2] = q[2];
      }
      P[0][0] = anchor[0];
      P[0][1] = anchor[1];
      P[0][2] = SURF(anchor[0], anchor[1], k) > -9 ? SURF(anchor[0], anchor[1], k) : HP + 0.004;
      for (let it = 0; it < 14; it++) {
        for (let i = 0; i < RN; i++) {
          const a = P[i],
            b = P[i + 1];
          const dx = b[0] - a[0],
            dy = b[1] - a[1],
            dz = b[2] - a[2],
            d = Math.hypot(dx, dy, dz) || 1e-6,
            df = (d - SL) / d;
          const wa = i === 0 ? 0 : 0.5,
            wb = i + 1 === RN && held ? 0 : 0.5,
            sm = wa + wb || 1;
          a[0] += (dx * df * wa) / sm;
          a[1] += (dy * df * wa) / sm;
          a[2] += (dz * df * wa) / sm;
          b[0] -= (dx * df * wb) / sm;
          b[1] -= (dy * df * wb) / sm;
          b[2] -= (dz * df * wb) / sm;
        }
        for (let i = 0; i + 2 <= RN; i++) {
          const a = P[i],
            b = P[i + 2];
          const dx = b[0] - a[0],
            dy = b[1] - a[1],
            dz = b[2] - a[2],
            d = Math.hypot(dx, dy, dz) || 1e-6;
          if (d < 1.94 * SL) {
            const df = ((d - 1.94 * SL) / d) * 0.45,
              wa = i === 0 ? 0 : 1,
              wb = i + 2 === RN && held ? 0 : 1;
            a[0] += dx * df * wa;
            a[1] += dy * df * wa;
            a[2] += dz * df * wa;
            b[0] -= dx * df * wb;
            b[1] -= dy * df * wb;
            b[2] -= dz * df * wb;
          }
        }
        for (let i = 1; i <= RN; i++) {
          const p = P[i],
            sz = SURF(p[0], p[1], k);
          if (sz > -9 && p[2] < sz) {
            p[2] = sz;
            O[i][0] = lerp(O[i][0], p[0], 0.3);
            O[i][1] = lerp(O[i][1], p[1], 0.3);
          }
        }
      }
    }
    return P.map(q => q.slice());
  };
  // 真鍮のスタンプ
  const stamp = new T.Group();
  sc.add(stamp);
  stamp.visible = false;
  const brass = new T.MeshPhysicalMaterial({
    color: 0xa07a3a,
    metalness: 1,
    roughness: 0.28,
    envMapIntensity: 2.4,
    clearcoat: 0.4,
    clearcoatRoughness: 0.2
  });
  const lacq = new T.MeshPhysicalMaterial({ color: 0x0b0b0c, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 });
  {
    const V = a => a.map(([p, q]) => new T.Vector2(p, q));
    const base = mk(
      new T.LatheGeometry(
        V([
          [0, 0],
          [0.43, 0],
          [0.442, 0.008],
          [0.445, 0.05],
          [0.437, 0.066],
          [0.41, 0.074],
          [0.31, 0.08],
          [0.29, 0.094],
          [0.27, 0.1],
          [0.2, 0.106],
          [0.17, 0.13],
          [0.15, 0.17],
          [0.12, 0.19],
          [0.11, 0.2],
          [0, 0.2]
        ]),
        96
      ),
      brass
    );
    const neck = mk(new T.CylinderGeometry(0.09, 0.12, 0.22, 32), brass);
    neck.position.y = 0.27;
    const handle = mk(
      new T.LatheGeometry(
        V([
          [0, 0],
          [0.12, 0],
          [0.13, 0.06],
          [0.1, 0.2],
          [0.085, 0.34],
          [0.11, 0.48],
          [0.2, 0.66],
          [0.24, 0.78],
          [0.22, 0.9],
          [0.15, 0.98],
          [0, 1]
        ]),
        64
      ),
      lacq
    );
    handle.position.y = 0.36;
    const band = mk(new T.TorusGeometry(0.1, 0.018, 16, 48), brass);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.38;
    const gg = new T.Group();
    gg.add(base, neck, handle, band);
    gg.rotation.x = Math.PI / 2;
    stamp.add(gg);
  }

  // カメラ：最初は書く画面の紙とぴったり重なる真上から、ノート全体が見える斜めへ
  const sx = (rect.left + rect.width / 2 - w / 2) * U,
    sy = -(rect.top + rect.height / 2 - h / 2) * U;
  const P0 = new T.Vector3((BW - 0.03) / 2 - sx, -sy, -HP),
    P1 = new T.Vector3(0, BH * 0.04, 0);
  let D1 = dist * Math.max(1.05, (2 * BW + 0.4) / (w * U * 0.94)),
    TILT = 0.42;
  const setCam = (look, D, tilt) => {
    cam.position.set(look.x, look.y - D * Math.sin(tilt), look.z + D * Math.cos(tilt));
    cam.up.set(0, 1, 0);
    cam.lookAt(look);
    cam.updateMatrixWorld();
  };
  const toWorld = (px, py, along) => {
    const v = new T.Vector3((px / w) * 2 - 1, -(py / h) * 2 + 1, 0.5).unproject(cam);
    const d = v.sub(cam.position).normalize();
    return cam.position.clone().add(d.multiplyScalar(along));
  };
  const END = 1250;
  const stateAt = t => {
    // 0-380 引く／330-760 パタンと閉じる（しおりは最初からページの真ん中）／780-1200 本が起きあがり、表紙に光が走る
    const a = eout(seg(t, 0, 380)),
      turn = 0;
    const look = P0.clone().lerp(P1, a);
    look.y = lerp(look.y, 0, turn);
    const D = lerp(dist, D1, a) * (1 + 0.1 * turn);
    setCam(look, D, TILT * a * (1 - turn));
    const u = seg(t, 330, 760),
      cz = u * u * (1.6 - 0.6 * u),
      k = cz > 0 ? 1 - Math.pow(cz, 0.6) : ss(0, 300, t);
    LH.shape(k);
    RH.shape(k);
    LH.g.rotation.y = cz * Math.PI;
    spineShape(cz);
    spine.scale.x = -1;
    book.position.set((-BW / 2) * cz, 0, -HP * (1 - a));
    book.rotation.set(0, 0, 0);
    book.scale.setScalar(1);
    book.position.z += Math.sin(Math.PI * ss(740, 900, t)) * 0.035 + turn * 0.25;
    pivot.rotation.set(0.1 * turn, -0.56 * turn, 0);
    pL.intensity = 5 * turn;
    pL2.intensity = 1.5 * turn;
    key.intensity = 40 * (1 - 0.75 * turn);
    const gl = eio(seg(t, 800, 1220));
    shT.offset.set(lerp(0.5, 0, gl), 0);
    shine.material.opacity = useShine && cz > 0.98 ? Math.min(1, Math.sin(Math.PI * gl) * 1.6) * 0.42 : 0;
    rib.material.opacity = ss(60, 320, t);
    rib.visible = t > 60;
    ribApply(ribPose(1, cz, k));
    stamp.visible = false;
    ring.visible = false;
    r.render(sc, cam);
  };
  const run = on =>
    new Promise(res => {
      const t0 = performance.now();
      const tick = () => {
        const t = performance.now() - t0;
        slow();
        stateAt(Math.min(t, END));
        on && on(t);
        t < END ? requestAnimationFrame(tick) : res();
      };
      requestAnimationFrame(tick);
    });
  const dispose = () => {
    r.dispose();
    pm.dispose();
    r.domElement.remove();
  };
  stateAt(0);
  const bookBox = () => {
    pivot.updateMatrixWorld(true);
    const bb = new T.Box3().setFromObject(book),
      xs = [],
      ys = [];
    for (const X of [bb.min.x, bb.max.x])
      for (const Y of [bb.min.y, bb.max.y])
        for (const Z of [bb.min.z, bb.max.z]) {
          const v = new T.Vector3(X, Y, Z).project(cam);
          xs.push(((v.x + 1) / 2) * w);
          ys.push(((1 - v.y) / 2) * h);
        }
    return {
      x: Math.min(...xs),
      y: Math.min(...ys),
      w: Math.max(...xs) - Math.min(...xs),
      h: Math.max(...ys) - Math.min(...ys)
    };
  };
  const pageBox = () => {
    pivot.updateMatrixWorld(true);
    const pw = BW - 0.03,
      ph = BH - 0.05,
      xs = [],
      ys = [];
    for (const X of [0, pw])
      for (const Y of [-ph / 2, ph / 2]) {
        const v = RH.g.localToWorld(new T.Vector3(X, Y, 0)).project(cam);
        xs.push(((v.x + 1) / 2) * w);
        ys.push(((1 - v.y) / 2) * h);
      }
    return {
      x: Math.min(...xs),
      y: Math.min(...ys),
      w: Math.max(...xs) - Math.min(...xs),
      h: Math.max(...ys) - Math.min(...ys)
    };
  };
  // 最初の1コマのページを、画面の紙とぴったり同じ位置・大きさに合わせる（ページの厚みや丸みのぶんのずれを測って直す）
  for (let i = 0; i < 3; i++) {
    stateAt(0);
    let pb = pageBox();
    const sc = pb.w / rect.width;
    dist += dist * (1 - 1 / sc);
    stateAt(0);
    pb = pageBox();
    P0.x -= (rect.left + rect.width / 2 - (pb.x + pb.w / 2)) * U;
    P0.y += (rect.top + rect.height / 2 - (pb.y + pb.h / 2)) * U;
  }
  D1 = dist * Math.max(1.05, (2 * BW + 0.4) / (w * U * 0.94));
  stateAt(0);
  return { ready, run, stateAt, END, dispose, bookBox, pageBox, canvas: r.domElement };
}
