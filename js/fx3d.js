// Duari：今日の出来事に封をする演出（三つ折り→封筒→ふたを閉じる）を three.js で描く
import * as T from '../vendor/three-170.min.js';

const ease = u => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const easeOut = u => 1 - Math.pow(1 - u, 3);
const seg = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));

function wrapLines(ctx, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const ch of [...para]) {
      if (ctx.measureText(line + ch).width > maxW && line) {
        out.push(line);
        line = ch;
      } else line += ch;
    }
    out.push(line);
  }
  return out;
}

// 画面の便せん（.tdcard）を、画面と同じ細かさ（1画素ずつ）で写す。切りかえた瞬間に字や色が変わらないように（2026-12-25 ユーザー「文字が一瞬変わる」）
function paperTexture(W, H, text, dateLabel, F, pr) {
  const c = document.createElement('canvas');
  c.width = Math.round(W * pr);
  c.height = Math.round(H * pr);
  const g = c.getContext('2d');
  g.scale(pr, pr);
  // 角は画面の便せんと同じ6pxの丸み。外は透明にして3Dでも角を丸く見せる
  g.beginPath();
  g.roundRect ? g.roundRect(0, 0, W, H, 6) : g.rect(0, 0, W, H);
  g.clip();
  g.fillStyle = '#f7f0e2';
  g.fillRect(0, 0, W, H); // 便せんと同じクリーム色（css の --lp）
  // 紙のざらつき：画面の便せんの --lpn（灰色を3.5%まで）と同じくらいの細かさと濃さ
  {
    const n = document.createElement('canvas');
    n.width = n.height = 160;
    const ng = n.getContext('2d'),
      id = ng.createImageData(160, 160);
    for (let i = 0; i < id.data.length; i += 4) {
      id.data[i] = id.data[i + 1] = id.data[i + 2] = 89;
      id.data[i + 3] = Math.round(255 * 0.035 * (0.1 + Math.random() * 0.3));
    }
    ng.putImageData(id, 0, 0);
    g.fillStyle = g.createPattern(n, 'repeat');
    g.fillRect(0, 0, W, H);
  }
  const pad = 20,
    top = (F && F.rt) || 50,
    bot = (F && F.rb) || H - 30,
    lh = (F && F.lh) || 30,
    fam = '"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP",sans-serif';
  // 罫線：画面の便せんと同じく、各行のいちばん下の1px
  // 画面の字と線は画素の境目にそろって描かれるので、こちらも画素にそろえる
  const px = v => Math.round(v * pr) / pr;
  g.fillStyle = 'rgba(142,36,48,.22)';
  for (let y = top + lh - 1; y < bot; y += lh) g.fillRect(pad, px(y), W - pad * 2, 1);
  const ls = v => {
    try {
      g.letterSpacing = v || '0px';
    } catch (_) {}
  };
  g.textBaseline = 'alphabetic';
  if (F)
    for (const r of F.rows) {
      g.font = r.font;
      ls(r.ls);
      g.fillStyle = r.color;
      g.fillText(r.t, r.x, px(r.y));
    }
  else {
    g.fillStyle = '#2a2124';
    g.font = `800 14px ${fam}`;
    g.fillText(dateLabel, pad, px(35));
    g.font = `400 16px ${fam}`;
    wrapLines(g, text, W - pad * 2)
      .slice(0, Math.floor((H - top - 30) / lh))
      .forEach((l, k) => g.fillText(l, pad, px(top + lh * k + 20)));
  }
  return paperSides(c, pr);
}
// 紙の表の絵から、裏の絵も作る。薄い紙なので、表の字と罫線がうっすら透けて見える（裏から見るので左右が逆になる）
function paperSides(c, pr) {
  const b = document.createElement('canvas');
  b.width = c.width;
  b.height = c.height;
  const bg = b.getContext('2d');
  bg.filter = `blur(${0.5 * pr}px)`;
  bg.drawImage(c, 0, 0);
  bg.filter = 'none';
  bg.globalCompositeOperation = 'source-atop';
  bg.globalAlpha = 0.95;
  bg.fillStyle = '#f7f0e2';
  bg.fillRect(0, 0, b.width, b.height);
  const tex = cv => {
    const t = new T.CanvasTexture(cv);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  return { front: tex(c), back: tex(b) };
}

// 薄い紙：光の当たらない側にも、紙を透けた光が少し届く
function paperMaterial(map, side, k) {
  const m = new T.MeshLambertMaterial({ map, side, alphaTest: 0.5, alphaToCoverage: true });
  m.color.setRGB(k[0], k[1], k[2]);
  m.toneMapped = false;
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <lights_lambert_pars_fragment>',
      T.ShaderChunk.lights_lambert_pars_fragment.replace(
        'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
        'float dNL = dot( geometryNormal, directLight.direction );\n\tfloat dotNL = max( dNL, 0.0 ) + 0.32 * max( -dNL, 0.0 );'
      )
    );
  };
  return m;
}

function envTexture(w, h, kind) {
  // 細かく描くため2倍の大きさの紙に、512幅のときと同じ形で描く（2026-12-24）
  const cw = 512,
    ch = Math.round((512 * h) / w),
    c = document.createElement('canvas');
  c.width = cw * 2;
  c.height = ch * 2;
  const g = c.getContext('2d');
  g.scale(2, 2);
  const gr = g.createLinearGradient(0, 0, 0, ch);
  if (kind === 'front') {
    gr.addColorStop(0, '#efe7d8');
    gr.addColorStop(1, '#e3d9c6');
  } else if (kind === 'flap') {
    gr.addColorStop(0, '#f3ecdf');
    gr.addColorStop(1, '#e8dfcd');
  } else {
    gr.addColorStop(0, '#d8cdb8');
    gr.addColorStop(1, '#cbbfa8');
  }
  g.fillStyle = gr;
  g.fillRect(0, 0, cw, ch);
  for (let i = 0; i < 1800; i++) {
    g.fillStyle = `rgba(120,95,60,${Math.random() * 0.04})`;
    g.fillRect(Math.random() * cw, Math.random() * ch, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  if (kind === 'front') {
    // 左右と下の折り返しの縫い目
    g.strokeStyle = 'rgba(0,0,0,.22)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(cw * 0.5, ch * 0.62);
    g.lineTo(cw, 0);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.07)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, 3);
    g.lineTo(cw * 0.5, ch * 0.62 + 3);
    g.lineTo(cw, 3);
    g.stroke();
    g.strokeStyle = 'rgba(0,0,0,.18)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, ch);
    g.lineTo(cw * 0.5, ch * 0.62);
    g.lineTo(cw, ch);
    g.stroke();
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

function makeRenderer(w, h) {
  const r = new T.WebGLRenderer({ antialias: true, alpha: true });
  // 画面の細かさ（2026-12-24）：3倍の画面では3倍で描き、はじめの十数コマが重ければ2倍に下げる
  const pr = Math.min(3, devicePixelRatio || 1);
  r.setPixelRatio(pr);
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
  r.shadowMap.enabled = true;
  r.shadowMap.type = T.PCFSoftShadowMap;
  r.outputColorSpace = T.SRGBColorSpace;
  r.toneMapping = T.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
  r.domElement.className = 'gl';
  return { r, pr, slow };
}

// 封をするときと、ひらくときで同じ光。K は、平らで正面を向いた紙が画面の便せんとちょうど同じ色になるように、光の強さで割った数
function addLights(sc, dist) {
  const hemi = new T.HemisphereLight(0xfff6ea, 0x8a7a72, 1.5),
    key = new T.DirectionalLight(0xffffff, 1.9);
  key.position.set(-dist * 0.25, dist * 0.35, dist);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 2048); // 画面のまわりだけを細かく写す（折ったときの影のふちがギザギザにならないように）
  key.shadow.radius = 6;
  key.shadow.bias = -0.0015;
  key.shadow.normalBias = 1.5;
  sc.add(hemi, key);
  const nl = key.position.clone().normalize().z,
    sky = hemi.color,
    gr = hemi.groundColor;
  const K = ['r', 'g', 'b'].map(
    c => Math.PI / (key.intensity * nl * key.color[c] + hemi.intensity * (sky[c] + gr[c]) * 0.5)
  );
  return { key, K };
}

// 封筒。puff: 前の面のふくらみ、rF: ふたの折り目の丸み、root: ふたの付け根の深さ、taper: 付け根のどこから細くなるか、curl: ふたの反り方
function makeEnvelope(
  EW,
  EH,
  FL,
  { puff = 17, rF = 10, root = 1, backZ = 0, curl = (s, r) => (Math.max(0, s - r) / FL) ** 2 } = {}
) {
  const env = new T.Group();
  const mk = (geom, mat, z) => {
    const m = new T.Mesh(geom, mat);
    m.position.z = z;
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };
  const rr = (w2, h2, rad) => {
    const s = new T.Shape(),
      x = -w2 / 2,
      y = -h2 / 2;
    s.moveTo(x + rad, y);
    s.lineTo(x + w2 - rad, y);
    s.quadraticCurveTo(x + w2, y, x + w2, y + rad);
    s.lineTo(x + w2, y + h2 - rad);
    s.quadraticCurveTo(x + w2, y + h2, x + w2 - rad, y + h2);
    s.lineTo(x + rad, y + h2);
    s.quadraticCurveTo(x, y + h2, x, y + h2 - rad);
    s.lineTo(x, y + rad);
    s.quadraticCurveTo(x, y, x + rad, y);
    return s;
  };
  const uvFit = (g2, w2, h2) => {
    const uv = g2.attributes.uv,
      ps = g2.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) / w2 + 0.5, ps.getY(i) / h2 + 0.5);
  };
  const gBack = new T.ShapeGeometry(rr(EW, EH, 5));
  uvFit(gBack, EW, EH);
  env.add(mk(gBack, new T.MeshStandardMaterial({ map: envTexture(EW, EH, 'back'), roughness: 0.8 }), backZ));
  // 前の面：左右と下のふちが後ろの面にくっつき、手紙の入る真ん中だけがふくらむ（すき間から中の手紙が見えないように）
  const EF = EH - 3,
    gFront = new T.PlaneGeometry(EW, EF, 60, 40);
  uvFit(gFront, EW, EF);
  {
    const ps = gFront.attributes.position,
      up = d => {
        const u = Math.min(1, Math.max(0, d) / 16);
        return Math.sqrt(1 - (1 - u) * (1 - u));
      };
    // ふちの近くほど網の目を細かくする
    const near = v => Math.sign(v) * (1 - Math.pow(Math.max(0, 1 - Math.abs(v)), 1.7));
    for (let i = 0; i < ps.count; i++) {
      let x = near(ps.getX(i) / (EW / 2)) * (EW / 2),
        y = near(ps.getY(i) / (EF / 2)) * (EF / 2);
      const z = puff * up(EW / 2 - Math.abs(x)) * up(y + EF / 2);
      // 下の角は後ろの面と同じ丸み
      const qx = Math.abs(x) - (EW / 2 - 5),
        qy = -y - (EF / 2 - 5),
        q = Math.hypot(qx, qy);
      if (qx > 0 && qy > 0 && q > 5) {
        x = Math.sign(x) * (EW / 2 - 5 + (qx * 5) / q);
        y = -(EF / 2 - 5 + (qy * 5) / q);
      }
      ps.setXYZ(i, x, y, z);
      gFront.attributes.uv.setXY(i, x / EW + 0.5, y / EF + 0.5);
    }
    gFront.computeVertexNormals();
  }
  const fr = mk(gFront, new T.MeshStandardMaterial({ map: envTexture(EW, EH, 'front'), roughness: 0.75 }), 0.2);
  fr.position.y = -1.5;
  env.add(fr);
  // ふた：後ろの面の上のふちからつながった1枚の紙。折り目で丸く曲がって前にかぶさる（根もとは離れない）
  const ROLL = Math.PI * rF,
    FT = FL + ROLL, // ひらいた時の高さ。閉じると FL の高さまで前に下りる
    FX = 24,
    FY = 90,
    gFlap = new T.PlaneGeometry(EW, FT, FX, FY),
    flapS = [];
  {
    const ps = gFlap.attributes.position,
      uv = gFlap.attributes.uv;
    for (let i = 0; i < ps.count; i++) {
      const s0 = ps.getY(i) + FT / 2,
        v = Math.max(0, FT - s0),
        m = (EW / 2 - 1) / FL,
        // 先は14pxの所から、辺になめらかにつながる丸み
        hw = v < 14 ? m * Math.sqrt(28 * Math.max(0, v - 7)) : m * Math.min(FL, v),
        x = (ps.getX(i) / (EW / 2)) * hw;
      flapS.push(s0);
      ps.setX(i, x);
      uv.setXY(i, x / EW + 0.5, s0 / FT);
    }
  }
  const flapM = new T.MeshStandardMaterial({ map: envTexture(EW, FL, 'flap'), roughness: 0.75, side: T.DoubleSide });
  const flap = mk(gFlap, flapM, 0);
  flap.position.y = EH / 2 - root;
  env.add(flap);
  // a: 折る角度、lag: 動いている間の先の遅れ。at(根もとからの長さ, 高さ, 奥行き, 向き)：封ろうなど、ふたに付けるものの置き場所を知らせる
  const flapTo = (a, lag, at) => {
    const ps = gFlap.attributes.position,
      row = FX + 1;
    let d = 0,
      z = 0,
      was = 0;
    // 網の目は上（先）から並んでいるので、根もとから順にたどる
    for (let iy = FY; iy >= 0; iy--) {
      const s0 = flapS[iy * row],
        sm = (s0 + was) / 2,
        th = Math.min(sm / rF, a) - lag * curl(sm, ROLL);
      d += Math.cos(th) * (s0 - was);
      z += Math.sin(th) * (s0 - was);
      at && at(was, s0, d, z, th);
      was = s0;
      for (let ix = 0; ix < row; ix++) {
        ps.setY(iy * row + ix, d);
        ps.setZ(iy * row + ix, z);
      }
    }
    ps.needsUpdate = true;
    gFlap.computeVertexNormals();
  };
  return { env, flapTo, gFront, ROLL };
}

// stage: 描く要素、w,h: そのCSSサイズ、LW: 便せんの幅(px)
export function makeLetterScene(
  stage,
  { w, h, LW, LH: LH0, text, dateLabel, cx = 0, cy = 0, inplace = false, ink = null }
) {
  const LH = LH0 || Math.round(LW * 1.32),
    third = LH / 3;
  const { r, pr, slow } = makeRenderer(w, h);
  stage.appendChild(r.domElement);
  const sc = new T.Scene();
  const fov = 30,
    dist = h / 2 / Math.tan((fov * Math.PI) / 360);
  const cam = new T.PerspectiveCamera(fov, w / h, 20, dist * 3);
  const camAt = ph => {
    cam.position.set(0, -dist * Math.sin(ph), dist * Math.cos(ph));
    cam.up.set(0, 1, 0);
    cam.lookAt(0, 0, 0);
  };
  const TILT = 0.5;
  camAt(inplace ? 0 : TILT);
  const { key, K } = addLights(sc, dist);
  const sCam = key.shadow.camera;
  sCam.left = -w * 0.65;
  sCam.right = w * 0.65;
  sCam.top = h * 0.6;
  sCam.bottom = -h * 0.6;
  sCam.near = 10;
  sCam.far = dist * 3;
  const ground = new T.Mesh(new T.PlaneGeometry(w * 2, h * 2), new T.ShadowMaterial({ opacity: 0.28 }));
  ground.position.z = -2;
  ground.receiveShadow = true;
  sc.add(ground);

  // ---- 便せん ----
  const NX = 12,
    NY = 360;
  const geo = new T.PlaneGeometry(LW, LH, NX, NY);
  const base = geo.attributes.position.array.slice();
  const tx = paperTexture(LW, LH, text, dateLabel, ink, pr);
  const front = new T.Mesh(geo, paperMaterial(tx.front, T.FrontSide, K));
  const back = new T.Mesh(geo, paperMaterial(tx.back, T.BackSide, K));
  front.castShadow = back.castShadow = true;
  front.receiveShadow = back.receiveShadow = true;
  const letter = new T.Group();
  letter.add(front, back);
  const Z0 = 1,
    S0 = (dist - Z0) / dist; // 少し手前に置く分、見た目の大きさを画面の便せんに合わせる
  letter.position.set(cx, -cy, Z0);
  sc.add(letter);
  const y1 = -third / 2,
    y2 = third / 2,
    rA = 3,
    rB = 6.5,
    COL = NX + 1,
    dy = LH / NY;
  // 折る：折り目のところは丸く曲がり、その先は薄い紙らしく、動いている間は先が遅れてしなる
  // a: 折る角度、rr: 折り目の丸み、lag: 先の遅れ（ラジアン）。紙の両はしほど遅れる
  const bend = (p, ix, iy0, dir, a, rr, lag) => {
    const x = base[(iy0 * COL + ix) * 3],
      wx = 1 + 0.7 * Math.pow((2 * x) / LW, 2),
      Lc = rr * a,
      yc = dir < 0 ? y1 : y2;
    let d = 0,
      z = 0,
      ps = 0;
    for (let iy = iy0; iy >= 0 && iy <= NY; iy -= dir) {
      const i = (iy * COL + ix) * 3,
        y = base[i + 1],
        s = dir < 0 ? yc - y : y - yc;
      if (s < 0) break;
      const ds = s - ps,
        sm = (s + ps) / 2,
        u = Math.max(0, sm - Lc) / third;
      const th = Math.min(sm / rr, a) - lag * wx * u * u;
      d += Math.cos(th) * ds;
      z += Math.sin(th) * ds;
      ps = s;
      p[i + 1] = dir < 0 ? yc - d : yc + d;
      p[i + 2] += z;
    }
  };
  // 折り目にいちばん近い行（折る側）
  const iyB = Math.ceil((LH / 2 - y1) / dy - 1e-6),
    iyT = Math.floor((LH / 2 - y2) / dy + 1e-6);
  let was = '';
  const fold = (...a) => {
    // 形が変わらないコマでは作り直さない
    if (was === (was = a.join())) return;
    const [a1, a2, lift, l1 = 0, l2 = 0, sag = 0] = a;
    const p = geo.attributes.position.array;
    for (let i = 0; i < p.length; i += 3) {
      const x = base[i];
      p[i] = x;
      p[i + 1] = base[i + 1];
      // 折る途中は紙が少したわむ。持ち上げている間は、両はしがわずかに垂れる
      p[i + 2] = lift * Math.sin(Math.PI * (x / LW + 0.5)) * 0.6 - sag * Math.pow((2 * x) / LW, 2);
    }
    for (let ix = 0; ix < COL; ix++) {
      bend(p, ix, iyB, -1, a1, rA, l1);
      bend(p, ix, iyT, 1, a2, rB, l2);
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
  };
  fold(0, 0, 0);

  // ---- 封筒 ----
  const EW = LW * 1.1,
    EH = third * 1.2,
    FL = EH * 0.66;
  const { env, flapTo } = makeEnvelope(EW, EH, FL);
  env.position.x = cx;
  sc.add(env);
  flapTo(0, 0);
  env.visible = false;

  // 封筒は、折った手紙のあった所に置かれる。手紙はいったん持ち上げられ、上から封筒に差しこまれる（2026-12-25 ユーザー「封筒側に手紙を入れにいくでしょ」）
  const EY = -cy, // 封筒の置かれる高さ
    UP = EH / 2 + third / 2 + 8, // 持ち上げた手紙の、封筒の真ん中からの高さ（手紙の下が封筒の口より少し上）
    IN = -(EH - third) / 2 + 13; // 差しこみ終えた手紙の、封筒の真ん中からの高さ（底のふくらみの始まる所で止まる）
  let flapC = 0;
  const stateAt = t0 => {
    // t: ミリ秒（その場から始めるときは最初の待ちを省く）
    const t = inplace ? t0 + 200 : t0;
    const ap = inplace ? 1 : easeOut(seg(t, 0, 380));
    letter.scale.setScalar(S0 * (0.94 + 0.06 * ap));
    r.domElement.style.opacity = ap;
    const u1 = seg(t, 380, 1120),
      u2 = seg(t, 1040, 1800),
      f1 = ease(u1),
      f2 = ease(u2);
    const lift = Math.sin(Math.PI * u1) + Math.sin(Math.PI * u2);
    // 持ち上げる（1800〜2350）→ 封筒が置かれる（1780〜2600）→ 差しこむ（2600〜3250）→ ふたを閉じる（3250〜3800）
    const up = ease(seg(t, 1800, 2350)),
      dn = ease(seg(t, 2600, 3250)),
      carry = Math.sin(Math.PI * seg(t, 1800, 3250));
    fold(Math.PI * f1, Math.PI * f2, lift, 0.55 * Math.sin(Math.PI * u1), 0.55 * Math.sin(Math.PI * u2), 2.2 * carry);
    const base0 = -cy;
    letter.position.y = t < 2600 ? base0 + (EY + UP - base0) * up : EY + UP + (IN - UP) * dn;
    // 持ち上げている間だけ少し手前へ。封筒の口に入る前に、封筒の中の高さにもどす
    letter.position.z = Z0 + 6 * Math.sin(Math.PI * seg(t, 380, 1800)) + 7 * (up - ease(seg(t, 2600, 2760)) * up);
    letter.rotation.x = -0.06 * Math.sin(Math.PI * seg(t, 1800, 3250));
    letter.rotation.z = 0.025 * Math.sin(Math.PI * seg(t, 1800, 2900));
    const e1 = easeOut(seg(t, 1780, 2600));
    env.visible = t > 1780;
    env.position.y = EY - (h * 0.9 + EH) * (1 - e1);
    const c = ease(seg(t, 3250, 3800));
    if (c !== flapC) flapTo(Math.PI * c, 0.5 * Math.sin(Math.PI * seg(t, 3250, 3800)));
    flapC = c;
    camAt(
      TILT * (inplace ? Math.min(ease(seg(t, 300, 1200)), 1 - ease(seg(t, 3150, 3850))) : 1 - ease(seg(t, 3150, 3850)))
    );
    r.render(sc, cam);
  };
  const END = inplace ? 3700 : 3900;
  const run = () =>
    new Promise(res => {
      const t0 = performance.now();
      const tick = () => {
        const t = performance.now() - t0;
        slow();
        stateAt(Math.min(t, END));
        t < END ? requestAnimationFrame(tick) : res();
      };
      requestAnimationFrame(tick);
    });
  // 封ろうを置く位置（ステージ中心からのpx、下が正）
  const tip = { x: cx, y: cy - (EH / 2 - FL + 12) };
  const dispose = () => {
    r.dispose();
    r.domElement.remove();
  };
  stateAt(0);
  return { run, tip, stateAt, END, dispose };
}

// ===== 手紙をひらく（2026-12-25 ユーザー決定「さっとほどく」）=====
// 封筒を手に取る→ふたを起こす→手紙を引き抜く→上のはしをつまんで振り上げると、残りは重さでほどけて揺れる→もとの場所でカードになる
const mj = (t, a, b) => {
    const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return u * u * u * (10 - 15 * u + 6 * u * u);
  }, // なめらかに動き出して、なめらかに止まる（手の動きに近い最小躍度の曲線）
  hump = (t, a, m, b) => mj(t, a, m) * (1 - mj(t, m, b));

// 紙1枚を横から見た60節の鎖として、重さ・空気の抵抗・紙のかたさ・折りぐせで動かし、1秒120コマの形にしておく（1回だけ計算する）
const OL = 260, // 手紙の1辺。この大きさで計算し、画面に合わせて伸び縮みさせる
  ON = 60;
let unfoldMemo = null;
function unfoldSim() {
  if (unfoldMemo) return unfoldMemo;
  const N = ON,
    l = OL / N,
    HZ = 120,
    SUB = 6,
    h = 1 / (HZ * SUB),
    F = Math.round(1.4 * HZ) + 1,
    mid = N / 2,
    PI = Math.PI;
  // 三つ折りの折り目。上は手紙1枚ぶん大きく回る。値は、その節で曲がる割合
  const TOP = { 19: 1 / 3, 20: 1 / 3, 21: 1 / 3 },
    BOT = { 40: 0.5, 41: 0.5 },
    // 折りぐせは、手を離すとすぐゆるみ、少しだけ残る
    rest = (i, t) =>
      TOP[i]
        ? TOP[i] * (PI - (PI - 0.35) * mj(t, 0, 0.3))
        : BOT[i]
          ? BOT[i] * (PI - (PI - 0.45) * mj(t, 0.08, 0.5))
          : 0,
    // つまんだ上のはし
    hand = t => [175 * mj(t, 0, 0.42), 105 * mj(t, 0, 0.2) * (1 - mj(t, 0.16, 0.6))];
  const [y, z, py, pz, vy, vz] = Array.from({ length: 6 }, () => new Float64Array(N + 1));
  let a = -PI;
  for (let i = 1; i <= N; i++) {
    if (i > 1) a += (TOP[i - 1] || BOT[i - 1] || 0) * PI;
    y[i] = y[i - 1] - Math.cos(a) * l;
    z[i] = z[i - 1] + Math.sin(a) * l;
  }
  const oy = y[mid],
    oz = z[mid];
  for (let i = 0; i <= N; i++) {
    y[i] -= oy;
    z[i] -= oz;
  }
  const y0 = y[0],
    z0 = z[0],
    A = [],
    R = [];
  // 形は、節ごとの向き（角度）と真ん中の点で持つ。向きは真ん中から外へつなげて、1周ずれないようにする
  const save = () => {
    const q = new Float32Array(N),
      an = i => Math.atan2(z[i + 1] - z[i], y[i] - y[i + 1]),
      near = (v, w) => v + Math.round((w - v) / (2 * PI)) * 2 * PI;
    q[mid] = near(an(mid), A.length ? A[A.length - 1][mid] : 0);
    for (let i = mid + 1; i < N; i++) q[i] = near(an(i), q[i - 1] + (BOT[i] || 0) * 2);
    for (let i = mid - 1; i >= 0; i--) q[i] = near(an(i), q[i + 1] - (TOP[i + 1] || 0) * 2);
    A.push(q);
    R.push([y[mid], z[mid]]);
  };
  const step = t => {
    for (let i = 0; i <= N; i++) {
      // 空気：面に当たる向きは強く、すべる向きは弱く
      const j = Math.max(0, i - 1),
        k = Math.min(N, i + 1),
        ty = y[k] - y[j],
        tz = z[k] - z[j],
        tl = Math.hypot(ty, tz) || 1,
        ny = -tz / tl,
        nz = ty / tl,
        vn = vy[i] * ny + vz[i] * nz,
        c = Math.min(0.5, 7 * (1 + Math.abs(vn) / 900) * h);
      vy[i] -= vn * ny * c + 7200 * h;
      vz[i] -= vn * nz * c;
    }
    // 紙の中の摩擦
    for (let i = 1; i < N; i++) {
      vy[i] += (vy[i - 1] + vy[i + 1] - 2 * vy[i]) * 0.12;
      vz[i] += (vz[i - 1] + vz[i + 1] - 2 * vz[i]) * 0.12;
    }
    for (let i = 0; i <= N; i++) {
      py[i] = y[i];
      pz[i] = z[i];
      y[i] += vy[i] * h;
      z[i] += vz[i] * h;
    }
    const [hy, hz] = hand(t),
      hold = () => {
        y[0] = hy + y0;
        z[0] = hz + z0;
      };
    for (let it = 0; it < 14; it++) {
      hold();
      const rev = it & 1;
      // 曲がり方：3つの点を、決まった角度に少しずつ寄せる
      for (let q = 1; q < N; q++) {
        const i = rev ? N - q : q,
          cr = TOP[i] ? 0.05 : BOT[i] ? 0.045 : 0.55,
          by = y[i],
          bz = z[i],
          ay = y[i - 1] - by,
          az = z[i - 1] - bz,
          cy = y[i + 1] - by,
          cz = z[i + 1] - bz,
          bendNow = Math.atan2(cz, -cy) - Math.atan2(-az, ay);
        let d = bendNow - rest(i, t);
        d -= Math.round(d / (2 * PI)) * 2 * PI;
        const full = (TOP[i] || BOT[i] || 0) * PI;
        if (full) {
          const v = bendNow - Math.round((bendNow - full) / (2 * PI)) * 2 * PI;
          if (v > full) d += ((v - full) * 0.6) / cr; // 折りたたんだ所より先へは曲がらない
        }
        const e = d * cr * 0.25,
          co = Math.cos(e),
          si = Math.sin(e),
          a1 = ay * co + az * si,
          a2 = az * co - ay * si,
          c1 = cy * co - cz * si,
          c2 = cz * co + cy * si,
          my = (a1 + c1 - ay - cy) / 3,
          mz = (a2 + c2 - az - cz) / 3;
        y[i - 1] = by + a1 - my;
        z[i - 1] = bz + a2 - mz;
        y[i + 1] = by + c1 - my;
        z[i + 1] = bz + c2 - mz;
        y[i] = by - my;
        z[i] = bz - mz;
      }
      // 重なった紙どうしは、突きぬけない
      for (let n = 0; n < 38; n++) {
        const bt = n < 19,
          i = bt ? 42 + n : n - 19,
          j = bt ? 81 - i : 40 - i,
          i1 = Math.max(0, i - 1),
          i2 = Math.min(N, i + 1),
          dy = y[j + 1] - y[j - 1],
          dz = z[j + 1] - z[j - 1],
          D = Math.hypot(dy, dz) || 1;
        if ((y[i2] - y[i1]) * dy + (z[i2] - z[i1]) * dz > 0.1 * D * D) continue;
        const ny = dz / D,
          nz = -dy / D,
          gy = y[i] - y[j],
          gz = z[i] - z[j],
          gap = gy * ny + gz * nz,
          need = bt ? 3.6 : 4.4;
        if (gap >= need || gap < -9 || Math.hypot(gy, gz) > 16) continue;
        const k = (need - gap) * 0.4;
        y[i] += ny * k;
        z[i] += nz * k;
        y[j] -= ny * k;
        z[j] -= nz * k;
      }
      // 紙は伸びない
      for (let q = 0; q < N; q++) {
        const i = rev ? N - 1 - q : q,
          dy = y[i + 1] - y[i],
          dz = z[i + 1] - z[i],
          D = Math.hypot(dy, dz) || 1,
          k = (0.5 * (D - l)) / D;
        y[i] += dy * k;
        z[i] += dz * k;
        y[i + 1] -= dy * k;
        z[i + 1] -= dz * k;
      }
    }
    hold();
    for (let i = 0; i <= N; i++) {
      vy[i] = (y[i] - py[i]) / h;
      vz[i] = (z[i] - pz[i]) / h;
    }
  };
  save();
  for (let f = 1; f < F; f++) {
    for (let k = 1; k <= SUB; k++) step((f - 1) / HZ + k * h);
    save();
  }
  // t 秒の形。out に向きを入れ、真ん中の点を返す
  return (unfoldMemo = (t, out) => {
    const x = Math.min(F - 1.001, Math.max(0, t * HZ)),
      i = x | 0,
      u = x - i,
      p = A[i],
      q = A[i + 1];
    for (let k = 0; k < N; k++) out[k] = p[k] + (q[k] - p[k]) * u;
    return [R[i][0] + (R[i + 1][0] - R[i][0]) * u, R[i][1] + (R[i + 1][1] - R[i][1]) * u];
  });
}

// ばね：動かす指を少し遅れて追い、行きすぎて戻る
function springOf(fn, dur, w, damp) {
  const n = Math.ceil(dur * 480),
    a = new Float32Array(n + 2);
  let x = (a[0] = fn(0)),
    v = 0;
  for (let i = 1; i <= n + 1; i++) {
    v += (w * w * (fn(i / 480) - x) - 2 * damp * w * v) / 480;
    a[i] = x += v / 480;
  }
  return t => {
    const k = Math.min(n, Math.max(0, t * 480)),
      i = k | 0;
    return a[i] + (a[i + 1] - a[i]) * (k - i);
  };
}

// w,h: 画面のCSSサイズ、wax: 封ろうの絵。1つ作って、何通でも使いまわす
export function makeOpenScene({ w, h, wax }) {
  const { r, slow } = makeRenderer(w, h),
    dist = h / 2 / Math.tan(Math.PI / 12),
    sc = new T.Scene(),
    cam = new T.PerspectiveCamera(30, w / h, 20, dist * 3),
    { key, K } = addLights(sc, dist),
    zoom = Math.min(1.25, w / 390, h / 640); // 手に取ったときの大きさ
  cam.position.z = dist;
  key.shadow.radius = 5;
  key.shadow.normalBias = 1.2;
  Object.assign(key.shadow.camera, {
    left: -w * 0.65,
    right: w * 0.65,
    top: h * 0.6,
    bottom: -h * 0.6,
    near: 10,
    far: dist * 3
  });
  const ground = new T.Mesh(new T.PlaneGeometry(w * 2, h * 2), new T.ShadowMaterial({ opacity: 0.35 }));
  ground.position.z = -3;
  ground.receiveShadow = true;
  sc.add(ground);

  // ---- 手紙 ----
  const NX = 14,
    NY = 240,
    COL = NX + 1,
    geo = new T.PlaneGeometry(OL, OL, NX, NY),
    pos = geo.attributes.position,
    letter = new T.Group(),
    mats = [T.FrontSide, T.BackSide].map(side => paperMaterial(null, side, K)),
    sim = unfoldSim(),
    ang = new Float32Array(ON);
  for (const m of mats) {
    const e = new T.Mesh(geo, m);
    e.castShadow = e.receiveShadow = true;
    e.frustumCulled = false;
    letter.add(e);
  }
  sc.add(letter);
  const blank = document.createElement('canvas');
  blank.width = blank.height = 8;
  blank.getContext('2d').fillStyle = '#f7f0e2';
  blank.getContext('2d').fillRect(0, 0, 8, 8);
  let tx = null;
  const setPaper = c => {
    tx && (tx.front.dispose(), tx.back.dispose());
    tx = paperSides(c, c.width / 174);
    mats[0].map = tx.front;
    mats[1].map = tx.back;
  };
  setPaper(blank);
  // ts: ほどけはじめてからの秒、flat: 平らにもどした割合、bow: 持った紙のわん曲。右の列ほど少し遅らせて、ねじれをつける
  const shape = (ts, flat, bow) => {
    const dy = OL / NY,
      k = 1 - flat,
      mid = NY / 2;
    for (let ix = 0; ix < COL; ix++) {
      const X = ix / NX - 0.5,
        [ry, rz] = sim(ts - 0.03 * (X > -0.35 ? 1 : -0.4) * (X + 0.35), ang),
        zb = bow * (1 - 4 * X * X),
        put = (iy, y, z) => pos.setXYZ(iy * COL + ix, X * OL, y, z + zb),
        al = iy => {
          const s = Math.min(ON - 1.001, Math.max(0, ((iy + 0.5) / NY) * ON - 0.5)),
            i = s | 0;
          return (ang[i] + (ang[i + 1] - ang[i]) * (s - i)) * k;
        };
      let y = ry * k,
        z = rz * k;
      put(mid, y, z);
      for (let iy = mid; iy < NY; iy++) {
        const a = al(iy);
        put(iy + 1, (y -= Math.cos(a) * dy), (z += Math.sin(a) * dy));
      }
      y = ry * k;
      z = rz * k;
      for (let iy = mid - 1; iy >= 0; iy--) {
        const a = al(iy);
        put(iy, (y += Math.cos(a) * dy), (z -= Math.sin(a) * dy));
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  };

  // ---- 封筒 ----
  const EW = OL * 0.966,
    EH = EW / 2,
    FL = EH * 0.64,
    { env, flapTo, gFront, ROLL } = makeEnvelope(EW, EH, FL, {
      puff: 10.5,
      rF: 6,
      root: 6,
      backZ: -0.8,
      // 根もとの近くだけが反り、封ろうの付いた先はまっすぐ
      curl: (s, roll) => {
        const u = Math.min(1, Math.max(0, (s - roll * 0.6) / (FL * 0.5)));
        return u * u * (3 - 2 * u);
      }
    });
  env.traverse(e => (e.frustumCulled = false));
  sc.add(env);
  // ふたのふちが前の面に落とす、やわらかい影（一覧の封筒の絵と同じ濃さ）
  const shade = (() => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 512;
    const g = c.getContext('2d');
    g.filter = 'blur(7px)';
    g.beginPath();
    for (const [x, y] of [
      [-12, -30],
      [1036, -30],
      [1036, 16],
      [540, 345]
    ])
      g.lineTo(x, y);
    g.quadraticCurveTo(512, 362, 484, 345);
    g.lineTo(-12, 16);
    g.fill();
    const e = new T.Mesh(
      gFront,
      new T.MeshBasicMaterial({
        map: new T.CanvasTexture(c),
        transparent: true,
        depthWrite: false,
        toneMapped: false
      })
    );
    e.position.set(0, -1.5, 0.5);
    env.add(e);
    return e;
  })();
  // 封ろう：ふたの先に付いたまま、いっしょに動く
  const seal = new T.Group();
  {
    const map = new T.Texture(wax),
      g = new T.PlaneGeometry(EW * 0.27, EW * 0.27);
    map.colorSpace = T.SRGBColorSpace;
    map.needsUpdate = true;
    map.anisotropy = 4;
    [T.FrontSide, T.BackSide].forEach((side, i) => {
      const e = new T.Mesh(
        g,
        new T.MeshBasicMaterial({
          map,
          side,
          transparent: true,
          alphaTest: 0.4,
          color: i ? 0x6a3a3c : 0xffffff,
          toneMapped: false
        })
      );
      e.position.z = i ? -0.4 : 1.6;
      e.castShadow = !i;
      seal.add(e);
    });
    env.add(seal);
  }
  const WAX = ROLL + FL * 0.805;
  // v 0..1：指でどこまで起こしたか（1を少し行きすぎて戻る）
  const flapAt = v => {
    const c = Math.min(1, Math.max(0, v)),
      a = v > 1 ? v : c * c * (3 - 2 * c);
    shade.material.opacity = 0.45 * (1 - mj(c, 0.02, 0.42));
    shade.visible = c < 0.42;
    flapTo(
      Math.PI - (Math.PI + 0.08) * a,
      1.25 * Math.sin(Math.PI * Math.pow(c, 0.62)) + Math.max(0, v - 1) * 4,
      (s0, s1, y, z, th) => {
        if (s0 >= WAX || s1 < WAX) return;
        seal.position.set(0, EH / 2 - 6 + y, z);
        seal.rotation.x = th - Math.PI;
        seal.translateZ(1.2);
      }
    );
  };

  // ---- 時間割（秒）----
  const LIFT = 0.44, // 手に取る
    OUT = 0.86, // 手紙が封筒から抜ける
    HOME = [0.86, 1.5], // 抜けてから、もとの場所へもどる
    END = OUT + HOME[1],
    EY = h * 0.033, // 手に取った封筒の高さ（画面の真ん中から下へ）
    flapV = springOf(t => mj(t, 0.26, 0.68), END, 42, 0.5),
    m4 = new T.Matrix4(),
    eu = new T.Euler(),
    [p1, p2, s1, s2] = [0, 0, 0, 0].map(() => new T.Vector3()),
    q1 = new T.Quaternion(),
    q2 = new T.Quaternion();
  // slot: 一覧の中の、手紙の場所 {x,y（左上）,s（1辺）}。返り値は、まわりの暗さ
  const stateAt = (t, slot) => {
    const u = mj(t, 0, LIFT),
      out = t - OUT,
      home = mj(out, ...HOME),
      sc0 = slot.s / OL,
      cx = slot.x + slot.s / 2 - w / 2,
      eY = h / 2 - slot.ey,
      lY = h / 2 - slot.y - slot.s / 2,
      pull = 122 * mj(t, 0.62, 1);
    // 封筒：持ち上げるとき、重さで少し傾く。引き抜くときは、手紙に少しつられる
    env.position.set(
      cx * (1 - u),
      eY + (-EY - eY) * u + 26 * Math.sin(Math.PI * u) + 7 * hump(pull, 0, 26, 60),
      90 * zoom * u
    );
    env.rotation.set(
      -0.42 * hump(t, 0, LIFT * 0.45, LIFT * 1.25) - 0.13 * u,
      0.2 * hump(t, 0, LIFT * 0.5, LIFT * 1.3),
      -0.075 * hump(t, 0, LIFT * 0.5, LIFT * 1.35) + 0.018 * u
    );
    env.scale.setScalar(sc0 + (0.98 * zoom - sc0) * u);
    env.updateMatrix();
    flapAt(flapV(t));
    // 手紙：中にある間は封筒といっしょ
    m4.compose(p1.set(0, -EH / 2 + 45 + pull, 1.6), q1.identity(), s1.set(0.9, 0.9, 0.5))
      .premultiply(env.matrix)
      .decompose(p1, q1, s1);
    const free = mj(out, 0, 0.7);
    p1.lerp(p2.set(0, -EY + 105 * zoom, 100 * zoom), free);
    q1.slerp(q2.setFromEuler(eu.set(0, 0.1 * hump(out, 0, 0.35, 0.9), 0.035 * hump(out, 0, 0.4, 1.1))), free);
    s1.lerp(s2.setScalar(zoom), free);
    // もとの場所へもどって、カードになる
    const arc = Math.sin(Math.PI * home);
    p1.lerp(p2.set(cx, lY, 0), home);
    p1.z += 22 * arc;
    q1.slerp(q2.identity(), home).multiply(q2.setFromEuler(eu.set(-0.22 * arc, 0, 0.03 * arc)));
    s1.lerp(s2.setScalar(sc0), home);
    letter.position.copy(p1);
    letter.quaternion.copy(q1);
    letter.scale.copy(s1);
    shape(out - 0.05, mj(out, 0.8, 1.35), 9 * hump(out, 0.05, 0.95, 1.45) + 5 * arc);
    // 抜けたあとの封筒は、重さで落ちていく
    const d = Math.max(0, out - 0.04);
    env.position.y -= 2300 * d * d;
    env.position.z -= 60 * d;
    env.rotation.z -= 0.9 * d * d;
    env.rotation.x += 1.1 * d * d;
    env.visible = env.position.y > -h / 2 - 260 * zoom;
    ground.material.opacity = 0.35 * Math.max(1 - mj(t, 0, 0.3), mj(home, 0.55, 1));
    const lit = 0.92 + 0.08 * home; // 光のほうへ傾いても白くとばないように
    for (const m of mats) m.color.setRGB(K[0] * lit, K[1] * lit, K[2] * lit);
    r.render(sc, cam);
    return 0.62 * u * (1 - home);
  };
  const scene = {
    canvas: r.domElement,
    w,
    h,
    END,
    lost: false,
    setPaper,
    stateAt,
    slow,
    dispose() {
      sc.traverse(e => {
        e.geometry?.dispose();
        e.material?.map?.dispose();
        e.material?.dispose();
      });
      r.dispose();
      r.forceContextLoss();
      r.domElement.remove();
    }
  };
  r.domElement.addEventListener('webglcontextlost', () => (scene.lost = true));
  // 1度描いておくと、押した瞬間に引っかからない
  stateAt(1.1, { x: 0, y: 0, s: 174, ey: 60 });
  return scene;
}
