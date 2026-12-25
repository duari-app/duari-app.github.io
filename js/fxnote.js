// Duari：ノートを書き終えたときの演出（その場で閉じて、次の人へ）を three.js で描く。表紙は黒い革に輪の印（2026-12-25 ユーザー決定。日付は入れない）。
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

// 画面のノートと同じ紙を canvas に描く（色は手紙の便せんと同じ --lp）
export function drawPaper(x, l, t, w, h, color) {
  x.fillStyle = color;
  x.fillRect(l, t, w, h);
  for (let i = 0; i < (w * h) / 75; i++) {
    x.fillStyle = `rgba(0,0,0,${rnd() * 0.035})`;
    x.fillRect(l + rnd() * w, t + rnd() * h, 0.5 + rnd(), 0.5 + rnd());
  }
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

  // 紙
  const rT = tex(right),
    lT = tex(left);
  const [ec, ex] = cv(16, 512);
  ex.fillStyle = '#ebe1ce';
  ex.fillRect(0, 0, 16, 512);
  for (let y = 0; y < 512; y += 3) {
    ex.fillStyle = `rgba(104,86,62,${0.12 + rnd() * 0.18})`;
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
    // 画面の紙と入れかわる瞬間は、画面とまったく同じ色。本が離れるにつれて、部屋の明かりで照らす（flat 1→0）
    const pm = new T.MeshPhysicalMaterial({
      map,
      roughness: 0.9,
      emissive: 0xffffff,
      emissiveMap: map,
      toneMapped: false
    });
    g.add(mk(top, pm));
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
      flat(f) {
        pm.color.setScalar(1 - f);
        pm.emissiveIntensity = f;
        pm.specularIntensity = 1 - f;
      },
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
  // ひらいているあいだ、左右の表紙をつなぐ所（閉じはじめたら、丸い背にかわる）
  const seam = mk(new T.PlaneGeometry(0.05, BH + 0.082), leather, false);
  seam.position.z = CT - 0.012;
  book.add(seam);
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
    seam.visible = !spine.visible;
  };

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
  const END = 1250;
  const stateAt = t => {
    // 0-380 引く／330-760 パタンと閉じる／780-1200 本が起きあがり、表紙に光が走る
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
    LH.flat(1 - a);
    RH.flat(1 - a);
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
