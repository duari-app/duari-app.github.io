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
  // 裏：薄い紙なので、表の字と罫線がうっすら透けて見える（裏から見るので左右が逆になる）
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

// stage: 描く要素、w,h: そのCSSサイズ、LW: 便せんの幅(px)
export function makeLetterScene(
  stage,
  { w, h, LW, LH: LH0, text, dateLabel, cx = 0, cy = 0, inplace = false, ink = null }
) {
  const LH = LH0 || Math.round(LW * 1.32),
    third = LH / 3;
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
  const hemi = new T.HemisphereLight(0xfff6ea, 0x8a7a72, 1.5);
  sc.add(hemi);
  const key = new T.DirectionalLight(0xffffff, 1.9);
  key.position.set(-dist * 0.25, dist * 0.35, dist);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 2048); // 画面のまわりだけを細かく写す（折ったときの影のふちがギザギザにならないように）
  key.shadow.radius = 6;
  key.shadow.bias = -0.0015;
  key.shadow.normalBias = 1.5;
  const sCam = key.shadow.camera;
  sCam.left = -w * 0.65;
  sCam.right = w * 0.65;
  sCam.top = h * 0.6;
  sCam.bottom = -h * 0.6;
  sCam.near = 10;
  sCam.far = dist * 3;
  sc.add(key);
  const ground = new T.Mesh(new T.PlaneGeometry(w * 2, h * 2), new T.ShadowMaterial({ opacity: 0.28 }));
  ground.position.z = -2;
  ground.receiveShadow = true;
  sc.add(ground);

  // ---- 便せん ----
  // 平らで正面を向いた紙が、画面の便せんとちょうど同じ色になるように、光の強さで割っておく
  const K = (() => {
    const nl = key.position.clone().normalize().z,
      sky = hemi.color,
      gr = hemi.groundColor,
      c = ['r', 'g', 'b'].map(
        ch => (key.intensity * nl * key.color[ch] + hemi.intensity * (sky[ch] + gr[ch]) * 0.5) / Math.PI
      );
    return c.map(v => 1 / v);
  })();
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
  const env = new T.Group();
  env.position.x = cx;
  sc.add(env);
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
  env.add(mk(gBack, new T.MeshStandardMaterial({ map: envTexture(EW, EH, 'back'), roughness: 0.8 }), 0));
  // 前の面：左右と下のふちが後ろの面にくっつき、手紙の入る真ん中だけがふくらむ（すき間から中の手紙が見えないように）
  const EF = EH - 3,
    PUFF = 17,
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
      const z = PUFF * up(EW / 2 - Math.abs(x)) * up(y + EF / 2);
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
  const rF = 10,
    ROLL = Math.PI * rF,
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
  flap.position.y = EH / 2 - 1;
  env.add(flap);
  // a: 折る角度、lag: 動いている間の先の遅れ
  const flapTo = (a, lag) => {
    const ps = gFlap.attributes.position,
      row = FX + 1;
    let d = 0,
      z = 0,
      was = 0;
    // 網の目は上（先）から並んでいるので、根もとから順にたどる
    for (let iy = FY; iy >= 0; iy--) {
      const s0 = flapS[iy * row],
        sm = (s0 + was) / 2,
        u = Math.max(0, sm - ROLL) / FL,
        th = Math.min(sm / rF, a) - lag * u * u;
      d += Math.cos(th) * (s0 - was);
      z += Math.sin(th) * (s0 - was);
      was = s0;
      for (let ix = 0; ix < row; ix++) {
        ps.setY(iy * row + ix, d);
        ps.setZ(iy * row + ix, z);
      }
    }
    ps.needsUpdate = true;
    gFlap.computeVertexNormals();
  };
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
