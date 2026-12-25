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

function paperTexture(W, H, text, dateLabel, F) {
  // 画面の便せん（.tdcard）と同じ寸法で描く：余白20・日付14px・本文16px/行30px
  const S = 1024 / W,
    c = document.createElement('canvas');
  c.width = 1024;
  c.height = Math.round(H * S);
  const g = c.getContext('2d');
  g.scale(S, S);
  g.fillStyle = '#f7f0e2';
  g.fillRect(0, 0, W, H); // 手紙の画面の便せんと同じクリーム色（2026-12-23 見本）
  for (let i = 0; i < 1400; i++) {
    {
      const v = (90 + Math.random() * 40) | 0;
      g.fillStyle = `rgba(${v},${v},${v},${Math.random() * 0.03})`;
    }
    g.fillRect(Math.random() * W, Math.random() * H, 0.4 + Math.random(), 0.4 + Math.random());
  }
  const pad = 20,
    top = 50,
    lh = (F && F.lh) || 30,
    fam = '"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP",sans-serif';
  g.strokeStyle = 'rgba(142,36,48,.22)';
  g.lineWidth = 1;
  for (let y = top + lh - 0.5; y < H - 30; y += lh) {
    g.beginPath();
    g.moveTo(pad, y);
    g.lineTo(W - pad, y);
    g.stroke();
  }
  const ls = v => {
    try {
      g.letterSpacing = v || '0px';
    } catch (_) {}
  };
  g.fillStyle = '#100b0d';
  g.textBaseline = 'alphabetic';
  g.font = F && F.date ? F.date.font : `800 14px ${fam}`;
  ls(F && F.date && F.date.ls);
  g.fillText(dateLabel, pad, 20 + 15);
  g.font = F && F.body ? F.body.font : `400 16px ${fam}`;
  ls(F && F.body && F.body.ls);
  if (F && F.rows) {
    g.textBaseline = 'alphabetic';
    F.rows.forEach(r => {
      g.font = r.font;
      ls(r.ls);
      g.fillStyle = r.color;
      const m = g.measureText('あ');
      g.fillText(r.t, r.x, r.y + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2);
    });
  }
  const lines = (F && F.rows ? [] : F && F.lines ? F.lines : wrapLines(g, text, W - pad * 2)).slice(
    0,
    Math.floor((H - top - 30) / lh)
  );
  g.fillStyle = '#100b0d';
  g.strokeStyle = 'rgba(16,11,13,.55)';
  g.lineWidth = 0.3;
  lines.forEach((l, i) => {
    g.fillText(l, pad, top + lh * i + 20);
    g.strokeText(l, pad, top + lh * i + 20);
  });
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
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
  { w, h, LW, LH: LH0, text, dateLabel, cx = 0, cy = 0, inplace = false, fonts = null }
) {
  const LH = LH0 || Math.round(LW * 1.32),
    third = LH / 3;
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
  sc.add(new T.HemisphereLight(0xfff6ea, 0x8a7a72, 1.5));
  const key = new T.DirectionalLight(0xffffff, 1.9);
  key.position.set(-dist * 0.25, dist * 0.35, dist);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 6;
  key.shadow.bias = -0.0015;
  key.shadow.normalBias = 1.5;
  const sCam = key.shadow.camera;
  sCam.left = -w;
  sCam.right = w;
  sCam.top = h;
  sCam.bottom = -h;
  sCam.near = 10;
  sCam.far = dist * 3;
  sc.add(key);
  const ground = new T.Mesh(new T.PlaneGeometry(w * 2, h * 2), new T.ShadowMaterial({ opacity: 0.28 }));
  ground.position.z = -2;
  ground.receiveShadow = true;
  sc.add(ground);

  // ---- 便せん ----
  const NX = 12,
    NY = 520;
  const geo = new T.PlaneGeometry(LW, LH, NX, NY);
  const base = geo.attributes.position.array.slice();
  const front = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({
      map: paperTexture(LW, LH, text, dateLabel, fonts),
      roughness: 0.92,
      side: T.FrontSide
    })
  );
  front.material.toneMapped = false;
  front.material.color.setRGB(1.16, 1.19, 1.24); // 画面の便せんと同じ明るさに
  const back = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({ color: 0xfbf7ef, emissive: 0x4a463e, roughness: 0.92, side: T.BackSide })
  );
  front.castShadow = back.castShadow = true;
  front.receiveShadow = back.receiveShadow = true;
  const letter = new T.Group();
  letter.add(front, back);
  letter.position.set(cx, -cy, 1);
  sc.add(letter);
  const y1 = -third / 2,
    y2 = third / 2,
    rA = 3,
    rB = 6.5;
  const curl = (s, a, rr) => {
    // 折り目からの距離 s を、角度 a・半径 rr で曲げたときの (前に進む量, 高さ)
    const L = rr * a;
    if (s <= L) {
      const p = s / rr;
      return [rr * Math.sin(p), rr * (1 - Math.cos(p))];
    }
    return [rr * Math.sin(a) + (s - L) * Math.cos(a), rr * (1 - Math.cos(a)) + (s - L) * Math.sin(a)];
  };
  const fold = (a1, a2, lift) => {
    const p = geo.attributes.position.array;
    for (let i = 0; i < p.length; i += 3) {
      const x = base[i],
        y = base[i + 1];
      let ny = y,
        nz = 0;
      if (y < y1) {
        const [d, z] = curl(y1 - y, a1, rA);
        ny = y1 - d;
        nz = z;
      } else if (y > y2) {
        const [d, z] = curl(y - y2, a2, rB);
        ny = y2 + d;
        nz = z;
      }
      // 折る途中は紙が少したわむ
      nz += lift * Math.sin(Math.PI * (x / LW + 0.5)) * 0.6;
      p[i] = x;
      p[i + 1] = ny;
      p[i + 2] = nz;
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
  };
  fold(0, 0, 0);

  // ---- 封筒 ----
  const EW = LW * 1.1,
    EH = third * 1.2,
    FL = EH * 0.66,
    D = EH / 2 + third / 2 + 4;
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
  const gFront = new T.ShapeGeometry(rr(EW, EH - 3, 5));
  uvFit(gFront, EW, EH - 3);
  const fr = mk(gFront, new T.MeshStandardMaterial({ map: envTexture(EW, EH, 'front'), roughness: 0.75 }), 17);
  fr.position.y = -1.5;
  env.add(fr);
  // ふた：上の辺を軸に回る三角形（角は少し丸い）
  const fs = new T.Shape();
  fs.moveTo(-EW / 2, 0);
  fs.lineTo(EW / 2, 0);
  fs.lineTo(10, FL - 5);
  fs.quadraticCurveTo(0, FL + 2, -10, FL - 5);
  fs.lineTo(-EW / 2, 0);
  const gFlap = new T.ShapeGeometry(fs, 8);
  {
    const uv = gFlap.attributes.uv,
      ps = gFlap.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) / EW + 0.5, ps.getY(i) / FL);
  }
  const flapM = new T.MeshStandardMaterial({ map: envTexture(EW, FL, 'flap'), roughness: 0.75, side: T.DoubleSide });
  const hinge = new T.Group();
  hinge.position.set(0, EH / 2, 10);
  env.add(hinge);
  const flap = mk(gFlap, flapM, -10);
  hinge.add(flap);
  env.position.y = -h;
  env.visible = false;

  const stateAt = t0 => {
    // t: ミリ秒（その場から始めるときは最初の待ちを省く）
    const t = inplace ? t0 + 200 : t0;
    const ap = inplace ? 1 : easeOut(seg(t, 0, 380));
    letter.scale.setScalar(0.94 + 0.06 * ap);
    r.domElement.style.opacity = ap;
    const f1 = ease(seg(t, 380, 1120)),
      f2 = ease(seg(t, 1040, 1800));
    const lift = Math.sin(Math.PI * seg(t, 380, 1120)) + Math.sin(Math.PI * seg(t, 1040, 1800));
    fold(Math.PI * f1, Math.PI * f2, lift);
    letter.position.z = 1 + 6 * Math.sin(Math.PI * seg(t, 380, 1800));
    const e1 = easeOut(seg(t, 1760, 2320)),
      e2 = ease(seg(t, 2380, 3000));
    env.visible = t > 1760;
    env.position.y = -cy - h * 0.9 + (h * 0.9 - D) * e1 + D * e2;
    const c = ease(seg(t, 3000, 3560));
    hinge.rotation.x = Math.PI * c;
    // 封筒が上がるとき、手紙がわずかに押されて沈む
    letter.position.y = -cy - 4 * Math.sin(Math.PI * seg(t, 2380, 3000));
    camAt(
      TILT * (inplace ? Math.min(ease(seg(t, 300, 1200)), 1 - ease(seg(t, 2900, 3600))) : 1 - ease(seg(t, 2900, 3600)))
    );
    r.render(sc, cam);
  };
  const END = inplace ? 3400 : 3600;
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
