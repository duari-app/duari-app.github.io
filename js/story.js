// ようこその物語「ある1日」（story.html）。長押しで進む

// 画面の細かさ（2026-12-24）：iPhoneの3倍の画面では3倍で描く。最初の数秒で動きが重いと分かったら2倍に下げる
const cv = document.getElementById('c');
let DPR = Math.min(3, devicePixelRatio || 1);
let W = innerWidth,
  H = innerHeight;
const fitCv = () => {
  cv.width = W * DPR;
  cv.height = H * DPR;
  cv.style.width = W + 'px';
  cv.style.height = H + 'px';
};
fitCv();
let g = cv.getContext('2d');
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
  ss = (a, b, x) => {
    x = cl((x - a) / (b - a));
    return x * x * (3 - 2 * x);
  },
  mix = (a, b, k) => a + (b - a) * k,
  eo = x => 1 - Math.pow(1 - cl(x), 3);
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const lc = (a, b, k) => {
  a = typeof a == 'string' ? hex(a) : a;
  b = typeof b == 'string' ? hex(b) : b;
  return a.map((v, i) => v + (b[i] - v) * k);
};
const rgb = (c, al = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${al})`;
const KEY = [
  [0, '#3a4c86', '#f4a88c'],
  [0.18, '#79a9df', '#f8dcc2'],
  [0.42, '#5c98dd', '#cfe6f4'],
  [0.62, '#5b4a8b', '#f6956a'],
  [0.76, '#1a2150', '#5a3462'],
  [0.9, '#080b1c', '#1a2244'],
  [1, '#05070f', '#121834']
];
function skyAt(p) {
  for (let i = 0; i < KEY.length - 1; i++) {
    const a = KEY[i],
      b = KEY[i + 1];
    if (p <= b[0]) {
      const k = ss(a[0], b[0], p);
      return [lc(a[1], b[1], k), lc(a[2], b[2], k)];
    }
  }
  return [hex('#05070f'), hex('#121834')];
}
// deterministic rand
let seed = 11;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
function shade(col, k) {
  return lc(col, lc(col, '#0b0f28', 0.9), k);
}
const C = (h, d) => rgb(shade(hex(h), d));
let DK = 0;
const F = h => {
  g.fillStyle = C(h, DK);
};
function rr(x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}
// windows: lit at night by seed
function win(x, y, w, h, k) {
  const on = NIGHT > 0 && ((k * 9301 + 49297) % 233280) / 233280 > 0.32;
  g.fillStyle = C('#efe9df', DK * 0.8);
  g.fillRect(x - 1, y - 1, w + 2, h + 2);
  if (on) {
    const a = NIGHT * ss(0, 1, NIGHT * 1.6 - (k % 5) * 0.12);
    const gr = g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, rgb(lc(shade(hex('#3b3a46'), DK), '#ffd690', a)));
    gr.addColorStop(1, rgb(lc(shade(hex('#2a2933'), DK), '#f0a24e', a)));
    g.fillStyle = gr;
    g.fillRect(x, y, w, h);
    if (a > 0.4) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = rgb([255, 180, 100], 0.1 * a);
      g.beginPath();
      g.arc(x + w / 2, y + h / 2, Math.max(w, h) * 1.4, 0, 7);
      g.fill();
      g.restore();
    }
  } else {
    const gr = g.createLinearGradient(x, y, x + w, y + h);
    gr.addColorStop(0, rgb(lc(shade(hex('#8fa3b8'), DK), SKYB, 0.3)));
    gr.addColorStop(0.45, C('#46505e', DK));
    gr.addColorStop(1, C('#2c303a', DK));
    g.fillStyle = gr;
    g.fillRect(x, y, w, h);
    g.fillStyle = `rgba(255,255,255,${0.28 * (1 - DK)})`;
    g.beginPath();
    g.moveTo(x, y + h * 0.7);
    g.lineTo(x + w * 0.6, y);
    g.lineTo(x + w * 0.85, y);
    g.lineTo(x, y + h);
    g.fill();
  }
  const cu = ((k * 7919 + 13) % 97) / 97;
  if (!on && cu < 0.35) {
    g.fillStyle = C(cu < 0.12 ? '#d9cbb2' : cu < 0.24 ? '#c7d3d6' : '#e6dccd', DK * 0.8);
    g.fillRect(x, y, w * 0.28, h);
    g.fillRect(x + w * 0.72, y, w * 0.28, h);
  }
  if (on && cu < 0.3) {
    g.fillStyle = `rgba(255,200,130,${0.5 * NIGHT})`;
    g.fillRect(x, y, w * 0.3, h);
  }
  g.fillStyle = 'rgba(10,8,20,.32)';
  g.fillRect(x, y, w, 1.6);
  g.fillRect(x, y, 1.2, h);
  if (w > 8) {
    g.fillStyle = C('#e3ddd2', DK * 0.8);
    g.fillRect(x + w / 2 - 0.5, y, 1, h);
  }
  g.fillStyle = `rgba(0,0,0,${0.18})`;
  g.fillRect(x - 1, y + h + 1, w + 2, 1.2);
  g.fillStyle = C('#f4f0e8', DK * 0.8);
  g.fillRect(x - 1.5, y + h, w + 3, 1.2);
}
let LD = -1,
  SKYB = [200, 200, 220];
function contact(w, a = 0.22) {
  const gr = g.createRadialGradient(-LD * w * 0.25, 0, 0, -LD * w * 0.25, 0, w);
  gr.addColorStop(0, `rgba(10,8,20,${a * (1 - NIGHT * 0.4)})`);
  gr.addColorStop(1, 'rgba(10,8,20,0)');
  g.fillStyle = gr;
  g.save();
  g.scale(1, 0.22);
  g.beginPath();
  g.arc(-LD * w * 0.25, 0, w, 0, 7);
  g.fill();
  g.restore();
}
const WTX = (() => {
  const n = 256,
    c = document.createElement('canvas');
  c.width = c.height = n;
  const q = c.getContext('2d');
  const im = q.createImageData(n, n);
  let sd = 7;
  const r = () => {
    sd = (sd * 16807) % 2147483647;
    return sd / 2147483647;
  };
  const P = new Float32Array(32 * 32);
  for (let i = 0; i < P.length; i++) P[i] = r();
  const vn = (x, y, f) => {
    x = (x * f) / n;
    y = (y * f) / n;
    const xi = Math.floor(x),
      yi = Math.floor(y),
      xf = x - xi,
      yf = y - yi,
      m = f;
    const h = (a, b) => P[(((a % m) + m) % m) + (((b % m) + m) % m) * 32];
    const u = xf * xf * (3 - 2 * xf),
      v = yf * yf * (3 - 2 * yf);
    return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v;
  };
  const streak = new Float32Array(n);
  for (let x = 0; x < n; x++) streak[x] = Math.pow(vn(x, 0, 32), 6) * 2.2;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let v = vn(x, y, 4) * 0.5 + vn(x, y, 8) * 0.3 + vn(x, y, 16) * 0.15 + vn(x, y, 32) * 0.05;
      v = (v - 0.5) * 0.9;
      v -= streak[x] * (0.35 + 0.65 * vn(x, y, 8)) * 0.35;
      v += (r() - 0.5) * 0.12;
      const k = Math.max(0, Math.min(255, 128 + v * 90));
      const i = (y * n + x) * 4;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = k;
      im.data[i + 3] = 255;
    }
  q.putImageData(im, 0, 0);
  return c;
})();
let WPAT = null;
const WAXI = new Image();
WAXI.src = 'img/wax-b.webp';
const DIMS = {
  house: o => [o.w, o.h],
  apt: o => [o.w, o.h],
  shop: o => [o.w, o.h],
  station: () => [190, 58],
  school: () => [210, 96],
  hospital: () => [120, 150]
};
function finishBld(o) {
  const d = DIMS[o.type];
  if (!d) return;
  const [w, h] = d(o);
  // plaster texture (mottling + rain streaks)
  if (!WPAT) WPAT = g.createPattern(WTX, 'repeat');
  g.save();
  g.beginPath();
  g.rect(-w / 2, -h, w, h);
  g.clip();
  g.globalCompositeOperation = 'overlay';
  g.globalAlpha = 0.8 * (1 - DK * 0.5);
  g.translate(((o.k || 0) * 37) % 256, 0);
  g.fillStyle = WPAT;
  g.fillRect(-w / 2 - 256, -h - 10, w + 512, h + 20);
  g.restore();
  // panel seams / floor slabs
  if (o.type == 'apt' || o.type == 'hospital' || o.type == 'school') {
    g.save();
    g.fillStyle = 'rgba(30,25,40,.10)';
    for (let x = -w / 2 + w / 3; x < w / 2 - 4; x += w / 3) g.fillRect(x, -h, 1, h);
    g.restore();
  }
  // parapet cap
  if (o.type != 'house') {
    g.fillStyle = `rgba(255,252,245,${0.5 * (1 - DK)})`;
    g.fillRect(-w / 2, -h, w, 1.4);
    g.fillStyle = 'rgba(20,15,30,.22)';
    g.fillRect(-w / 2, -h + 1.4, w, 3);
  }
  // house roof tiles
  if (o.type == 'house') {
    const rh = w * 0.48;
    g.save();
    g.beginPath();
    g.moveTo(-w / 2 - 5, -h + 2);
    g.lineTo(-w * 0.05, -h - rh);
    g.lineTo(w / 2 + 5, -h + 2);
    g.closePath();
    g.clip();
    let gr = g.createLinearGradient(LD < 0 ? -w / 2 : w / 2, 0, LD < 0 ? w / 2 : -w / 2, 0);
    gr.addColorStop(0, `rgba(255,245,230,${0.22 * (1 - DK)})`);
    gr.addColorStop(1, 'rgba(10,8,20,.22)');
    g.fillStyle = gr;
    g.fillRect(-w / 2 - 6, -h - rh, w + 12, rh + 4);
    g.fillStyle = 'rgba(10,8,20,.20)';
    for (let y = -h + 2; y > -h - rh; y -= 5) g.fillRect(-w / 2 - 6, y, w + 12, 1.1);
    g.fillStyle = `rgba(255,255,255,${0.1 * (1 - DK)})`;
    for (let y = -h + 0.8; y > -h - rh; y -= 5) g.fillRect(-w / 2 - 6, y, w + 12, 0.8);
    g.restore();
    g.fillStyle = 'rgba(15,10,25,.28)';
    g.fillRect(-w / 2, -h, w, 4);
  }
  // roof details
  if (o.type == 'apt' || o.type == 'hospital') {
    F('#9a948b');
    g.fillRect(-w * 0.3, -h - 9, 12, 7);
    g.fillRect(w * 0.08, -h - 7, 9, 5);
    F('#6d675f');
    g.fillRect(w * 0.3, -h - 22, 1.5, 16);
  }
  // light gradient
  let gr = g.createLinearGradient(0, -h, 0, 0);
  gr.addColorStop(0, `rgba(255,248,235,${0.12 * (1 - DK)})`);
  gr.addColorStop(0.6, 'rgba(0,0,0,0)');
  gr.addColorStop(1, `rgba(20,14,30,${0.16})`);
  g.fillStyle = gr;
  g.fillRect(-w / 2, -h, w, h);
  // shadow side
  gr = g.createLinearGradient(LD < 0 ? w / 2 : -w / 2, 0, LD < 0 ? w / 2 - w * 0.45 : -w / 2 + w * 0.45, 0);
  gr.addColorStop(0, `rgba(20,16,40,${0.16 - 0.06 * DK})`);
  gr.addColorStop(1, 'rgba(20,16,40,0)');
  g.fillStyle = gr;
  g.fillRect(-w / 2, -h, w, h);
  // lit edge
  g.fillStyle = `rgba(255,250,240,${0.35 * (1 - DK)})`;
  g.fillRect(LD < 0 ? -w / 2 : w / 2 - 1.2, -h, 1.2, h);
  // AO base
  gr = g.createLinearGradient(0, 0, 0, -16);
  gr.addColorStop(0, 'rgba(15,10,25,.3)');
  gr.addColorStop(1, 'rgba(15,10,25,0)');
  g.fillStyle = gr;
  g.fillRect(-w / 2, -16, w, 16);
  // haze for tall
  if (h > 100) {
    g.fillStyle = rgb(SKYB, 0.16 * (1 - DK * 0.5));
    g.fillRect(-w / 2, -h, w, h);
  }
}
const TYPES = {
  house(o) {
    const w = o.w,
      h = o.h;
    F(o.wall);
    g.fillRect(-w / 2, -h, w, h);
    F('#000');
    g.globalAlpha = 0.07;
    g.fillRect(w * 0.18, -h, w * 0.32, h);
    g.globalAlpha = 1;
    F(o.roof);
    g.beginPath();
    g.moveTo(-w / 2 - 5, -h + 2);
    g.lineTo(-w * 0.05, -h - w * 0.48);
    g.lineTo(w / 2 + 5, -h + 2);
    g.fill();
    if (o.chim) {
      F('#6d625a');
      g.fillRect(w * 0.18, -h - w * 0.42, 7, 16);
    }
    F('#5a4636');
    g.fillRect(-w * 0.32, -24, 11, 24);
    win(w * 0.02, -h + 14, 10, 11, o.k);
    win(w * 0.22, -h + 14, 10, 11, o.k + 1);
    if (h > 60) win(w * 0.02, -34, 10, 11, o.k + 2);
  },
  apt(o) {
    const w = o.w,
      h = o.h;
    F(o.wall);
    g.fillRect(-w / 2, -h, w, h);
    F('#000');
    g.globalAlpha = 0.08;
    g.fillRect(w * 0.25, -h, w * 0.25, h);
    g.globalAlpha = 1;
    F(o.trim);
    g.fillRect(-w / 2 - 2, -h - 5, w + 4, 5);
    const rows = Math.floor((h - 16) / 19),
      cols = Math.floor((w - 8) / 16);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) win(-w / 2 + 7 + c * 16, -h + 8 + r * 19, 9, 10, o.k + r * 7 + c);
      F(o.trim);
      g.fillRect(-w / 2, -h + 20 + r * 19, w, 2);
    }
  },
  shop(o) {
    const w = o.w,
      h = o.h;
    F(o.wall);
    g.fillRect(-w / 2, -h, w, h);
    F('#000');
    g.globalAlpha = 0.07;
    g.fillRect(w * 0.2, -h, w * 0.3, h);
    g.globalAlpha = 1;
    win(-w / 2 + 8, -h + 10, 12, 12, o.k);
    win(w / 2 - 20, -h + 10, 12, 12, o.k + 3);
    // awning stripes
    for (let i = 0; i < 6; i++) {
      F(i % 2 ? '#f4efe6' : o.aw);
      g.beginPath();
      g.moveTo(-w / 2 - 3 + (i * (w + 6)) / 6, -30);
      g.lineTo(-w / 2 - 3 + ((i + 1) * (w + 6)) / 6, -30);
      g.lineTo(-w / 2 - 3 + ((i + 1) * (w + 6)) / 6, -21);
      g.lineTo(-w / 2 - 3 + (i * (w + 6)) / 6, -21);
      g.fill();
    }
    g.fillStyle = NIGHT > 0 ? rgb(lc(shade(hex('#2d2b33'), DK), '#ffd89a', NIGHT)) : C('#2d2b33', DK);
    g.fillRect(-w / 2 + 5, -19, w - 10, 19);
    F(o.aw);
    rr(-w * 0.3, -h - 12, w * 0.6, 10, 3);
  },
  tower(o) {
    const H_ = 290; // lattice tower red/white
    for (let i = 0; i < 12; i++) {
      const y0 = (-i * H_) / 12,
        y1 = (-(i + 1) * H_) / 12;
      const w0 = mix(56, 6, Math.pow(i / 12, 0.75)),
        w1 = mix(56, 6, Math.pow((i + 1) / 12, 0.75));
      F(i % 2 ? '#f2eee8' : '#d8432f');
      g.beginPath();
      g.moveTo(-w0 / 2, y0);
      g.lineTo(-w1 / 2, y1);
      g.lineTo(-w1 / 2 + 3, y1);
      g.lineTo(-w0 / 2 + 4, y0);
      g.fill();
      g.beginPath();
      g.moveTo(w0 / 2, y0);
      g.lineTo(w1 / 2, y1);
      g.lineTo(w1 / 2 - 3, y1);
      g.lineTo(w0 / 2 - 4, y0);
      g.fill();
      g.strokeStyle = C(i % 2 ? '#e5ddd2' : '#b8382a', DK);
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(-w0 / 2 + 3, y0);
      g.lineTo(w1 / 2 - 2, y1);
      g.moveTo(w0 / 2 - 3, y0);
      g.lineTo(-w1 / 2 + 2, y1);
      g.stroke();
    }
    F('#f2eee8');
    rr(-15, -H_ * 0.38, 30, 10, 3);
    F('#d8432f');
    rr(-10, -H_ * 0.66, 20, 7, 2);
    F('#d8432f');
    g.fillRect(-1.5, -H_ - 30, 3, 32);
    if (NIGHT > 0) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      glow(0, -H_ * 0.45, 90, [255, 140, 60], 0.25 * NIGHT);
      glow(0, -H_ - 30, 14, [255, 80, 80], 0.8 * NIGHT * (0.6 + 0.4 * Math.sin(TT * 4)));
      g.restore();
    }
  },
  station(o) {
    const w = 190,
      h = 58;
    F('#e9e4da');
    g.fillRect(-w / 2, -h, w, h);
    F('#3a4250');
    g.fillRect(-w / 2 - 8, -h - 8, w + 16, 9);
    for (let i = 0; i < 7; i++) win(-w / 2 + 10 + i * 25, -h + 12, 16, 14, o.k + i);
    F('#2f6b8f');
    rr(-30, -h - 30, 60, 20, 4);
    F('#e9e4da');
    g.fillRect(-22, -h - 22, 44, 3);
    F('#5a4636');
    g.fillRect(-14, -22, 28, 22);
  },
  school(o) {
    const w = 210,
      h = 96;
    F('#efe6d6');
    g.fillRect(-w / 2, -h, w, h);
    F('#000');
    g.globalAlpha = 0.06;
    g.fillRect(w * 0.2, -h, w * 0.3, h);
    g.globalAlpha = 1;
    F('#b65a3c');
    g.fillRect(-w / 2 - 4, -h - 6, w + 8, 6);
    F('#efe6d6');
    g.fillRect(-18, -h - 30, 36, 30);
    F('#b65a3c');
    g.beginPath();
    g.moveTo(-22, -h - 30);
    g.lineTo(0, -h - 48);
    g.lineTo(22, -h - 30);
    g.fill();
    F('#3a3944');
    g.beginPath();
    g.arc(0, -h - 16, 7.5, 0, 7);
    g.fill();
    g.fillStyle = NIGHT > 0 ? rgb(lc(shade(hex('#f6f1e6'), DK), [255, 235, 190], NIGHT)) : C('#f6f1e6', DK * 0.7);
    g.beginPath();
    g.arc(0, -h - 16, 6, 0, 7);
    g.fill();
    g.strokeStyle = '#2a2a30';
    g.lineCap = 'round';
    g.lineWidth = 1.1;
    g.beginPath();
    g.moveTo(0, -h - 16);
    g.lineTo(0, -h - 20.5);
    g.moveTo(0, -h - 16);
    g.lineTo(3, -h - 15);
    g.stroke();
    g.fillStyle = '#2a2a30';
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      g.fillRect(Math.sin(a) * 4.9 - 0.3, -h - 16 - Math.cos(a) * 4.9 - 0.3, 0.6, 0.6);
    }
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 9; c++) {
        if (c == 4) continue;
        win(-w / 2 + 10 + c * 22, -h + 10 + r * 28, 14, 15, o.k + r * 9 + c);
      }
    F('#5a4636');
    g.fillRect(-10, -24, 20, 24);
    F('#888');
    g.fillRect(w / 2 + 14, -110, 2, 110);
    F('#c4283f');
    g.fillRect(w / 2 + 16, -110, 18, 11);
  },
  hospital(o) {
    const w = 120,
      h = 150;
    F('#f4f5f3');
    g.fillRect(-w / 2, -h, w, h);
    F('#000');
    g.globalAlpha = 0.06;
    g.fillRect(w * 0.2, -h, w * 0.3, h);
    g.globalAlpha = 1;
    F('#7fb6c9');
    g.fillRect(-w / 2, -h, w, 6);
    for (let r = 0; r < 6; r++)
      for (let c = 0; c < 5; c++) win(-w / 2 + 9 + c * 22, -h + 14 + r * 21, 13, 12, o.k + r * 5 + c);
    F('#cfe4ea');
    g.fillRect(-w / 2 + 6, -h - 14, w - 12, 14);
    F('#cfe4ea');
    g.fillRect(-20, -22, 40, 22);
  },
  shrine(o) {
    const ver = (x0, x1) => {
      const gr = g.createLinearGradient(x0, 0, x1, 0);
      gr.addColorStop(0, C('#e0553a', DK * 0.7));
      gr.addColorStop(0.45, C('#cf4630', DK * 0.7));
      gr.addColorStop(1, C('#962a1e', DK * 0.7));
      return gr;
    };
    // stone lanterns
    for (const sx of [-64, 64]) {
      g.fillStyle = C('#a9a399', DK * 0.7);
      g.fillRect(sx - 7, -4, 14, 4);
      g.fillRect(sx - 2.5, -26, 5, 22);
      g.fillRect(sx - 6, -30, 12, 4);
      g.fillStyle = NIGHT > 0 ? rgb(lc(shade(hex('#cfc9bd'), DK), [255, 200, 120], NIGHT)) : C('#cfc9bd', DK * 0.7);
      g.fillRect(sx - 4.5, -39, 9, 9);
      g.fillStyle = C('#8f897f', DK * 0.7);
      g.beginPath();
      g.moveTo(sx - 9, -39);
      g.lineTo(sx, -46);
      g.lineTo(sx + 9, -39);
      g.closePath();
      g.fill();
      g.fillRect(sx - 1, -49, 2, 3);
      if (NIGHT > 0) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        glow(sx, -34, 24, [255, 190, 110], 0.4 * NIGHT);
        g.restore();
      }
    }
    // pillars (slightly tapered) with black base
    for (const px of [-31, 31]) {
      g.fillStyle = ver(px - 4, px + 4);
      g.beginPath();
      g.moveTo(px - 3.4, -66);
      g.lineTo(px + 3.4, -66);
      g.lineTo(px + 4.2, -6);
      g.lineTo(px - 4.2, -6);
      g.closePath();
      g.fill();
      g.fillStyle = C('#2a2622', DK * 0.4);
      g.fillRect(px - 4.8, -7, 9.6, 7);
    }
    // nuki
    g.fillStyle = ver(-40, 40);
    g.fillRect(-42, -52, 84, 4.5);
    g.fillStyle = 'rgba(0,0,0,.18)';
    g.fillRect(-42, -47.5, 84, 1.2);
    // gakuzuka
    g.fillStyle = ver(-2, 2);
    g.fillRect(-2, -62, 4, 10);
    // shimaki + kasagi with upturned ends
    g.fillStyle = ver(-46, 46);
    g.beginPath();
    g.moveTo(-44, -62);
    g.lineTo(44, -62);
    g.lineTo(44, -67);
    g.lineTo(-44, -67);
    g.closePath();
    g.fill();
    g.fillStyle = C('#2b2726', DK * 0.4);
    g.beginPath();
    g.moveTo(-50, -73);
    g.quadraticCurveTo(0, -68, 50, -73);
    g.lineTo(54, -78);
    g.quadraticCurveTo(0, -73.5, -54, -78);
    g.closePath();
    g.fill();
    g.fillStyle = `rgba(255,255,255,${0.14 * (1 - DK)})`;
    g.beginPath();
    g.moveTo(-54, -78);
    g.quadraticCurveTo(0, -73.5, 54, -78);
    g.lineTo(53, -77);
    g.quadraticCurveTo(0, -72.6, -53, -77);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(0,0,0,.2)';
    g.fillRect(-44, -62, 88, 1.4);
  },
  ferris(o) {
    const r_ = 70,
      cy = -r_ - 24;
    const st = C('#e7e1d6', DK * 0.7),
      stD = C('#b9b2a6', DK * 0.7);
    // A-frame legs
    g.lineCap = 'round';
    for (const [bx, w] of [
      [-38, 4.5],
      [38, 4.5],
      [-26, 3],
      [26, 3]
    ]) {
      g.strokeStyle = bx < 0 ? st : stD;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(bx, 0);
      g.lineTo(0, cy);
      g.stroke();
    }
    g.strokeStyle = stD;
    g.lineWidth = 1.4;
    g.beginPath();
    for (let k = 1; k < 5; k++) {
      const t = k / 5;
      g.moveTo(-38 * (1 - t), cy * t);
      g.lineTo(38 * (1 - t), cy * t);
    }
    g.stroke();
    // rims + bracing
    g.strokeStyle = st;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, cy, r_, 0, 7);
    g.stroke();
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(0, cy, r_ * 0.9, 0, 7);
    g.stroke();
    g.lineWidth = 0.9;
    g.beginPath();
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * 6.283 + TT * 0.25,
        b = ((k + 0.5) / 40) * 6.283 + TT * 0.25;
      g.moveTo(Math.cos(a) * r_, cy + Math.sin(a) * r_);
      g.lineTo(Math.cos(b) * r_ * 0.9, cy + Math.sin(b) * r_ * 0.9);
    }
    g.stroke();
    g.lineWidth = 0.8;
    g.beginPath();
    for (let k = 0; k < 20; k++) {
      const a = (k / 20) * 6.283 + TT * 0.25;
      g.moveTo(Math.cos(a) * 5, cy + Math.sin(a) * 5);
      g.lineTo(Math.cos(a) * r_ * 0.9, cy + Math.sin(a) * r_ * 0.9);
    }
    g.stroke();
    // hub
    g.fillStyle = C('#8f887d', DK * 0.6);
    g.beginPath();
    g.arc(0, cy, 6, 0, 7);
    g.fill();
    g.fillStyle = C('#d8d1c4', DK * 0.6);
    g.beginPath();
    g.arc(0, cy, 3, 0, 7);
    g.fill();
    // night rim lights
    if (NIGHT > 0) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      const lc_ = [
        [255, 120, 140],
        [255, 210, 120],
        [140, 200, 255]
      ];
      for (let k = 0; k < 30; k++) {
        const a = (k / 30) * 6.283 + TT * 0.25;
        const c = lc_[(k + ((TT * 3) | 0)) % 3];
        g.fillStyle = rgb(c, 0.8 * NIGHT);
        g.beginPath();
        g.arc(Math.cos(a) * r_, cy + Math.sin(a) * r_, 1.4, 0, 7);
        g.fill();
      }
      g.restore();
    }
    // gondolas (hang straight down)
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 6.283 + TT * 0.25;
      const px = Math.cos(a) * r_,
        py = cy + Math.sin(a) * r_;
      const sw = Math.sin(TT * 2 + i) * 0.04;
      g.save();
      g.translate(px, py);
      g.rotate(sw);
      g.strokeStyle = C('#8f887d', DK * 0.6);
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, 4);
      g.stroke();
      const cc = ['#c4283f', '#2f6b8f', '#e9b44c', '#3f5a45', '#8a5fa0'][i % 5];
      const gr = g.createLinearGradient(-6, 0, 6, 0);
      gr.addColorStop(0, C(cc, DK * 0.7));
      gr.addColorStop(1, rgb(lc(shade(hex(cc), DK * 0.7), [0, 0, 10], 0.35)));
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(-5, 4);
      g.quadraticCurveTo(0, 1.5, 5, 4);
      g.lineTo(6.5, 14);
      g.quadraticCurveTo(0, 17, -6.5, 14);
      g.closePath();
      g.fill();
      g.fillStyle = NIGHT > 0 ? rgb(lc(shade(hex('#bcd2e0'), DK), [255, 215, 150], NIGHT)) : C('#bcd2e0', DK * 0.7);
      g.fillRect(-4.6, 6.5, 9.2, 4.2);
      g.fillStyle = 'rgba(0,0,0,.25)';
      g.fillRect(-0.4, 6.5, 0.8, 4.2);
      g.restore();
    }
    g.beginPath();
    g.moveTo(-30, 0);
    g.lineTo(0, -r_ - 24);
    g.lineTo(30, 0);
    g.stroke();
    if (NIGHT > 0) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      glow(0, -r_ - 24, r_ * 1.3, [255, 170, 90], 0.18 * NIGHT);
      g.restore();
    }
  }
};
// trees
const ROOF = ['#8e2430', '#3a3a44', '#b5503a', '#5b4a42', '#2f3340', '#6c7a86'];
const WALL = ['#f3efe8', '#e9e2d6', '#efe1cf', '#dfe3e2', '#f1e6d8'];
const AW = ['#c4283f', '#2f6b8f', '#3f5a45', '#e09a3a'];
const R = 1100,
  PXS = 118,
  BS = 2.1;
let CX = W / 2,
  CY0 = H * 0.8 + R;
let k = 1;
const nk = () => (k += 13);
const mk = {
  house: () => ({
    type: 'house',
    w: 40 + rnd() * 20,
    h: 44 + rnd() * 26,
    roof: ROOF[(rnd() * 6) | 0],
    wall: WALL[(rnd() * 5) | 0],
    chim: rnd() < 0.4
  }),
  apt: () => ({
    type: 'apt',
    w: 56 + rnd() * 20,
    h: 110 + rnd() * 70,
    wall: WALL[(rnd() * 5) | 0],
    trim: ['#c8bfb2', '#9aa3ab', '#b89b86'][(rnd() * 3) | 0]
  }),
  shop: () => ({
    type: 'shop',
    w: 50 + rnd() * 14,
    h: 58 + rnd() * 14,
    wall: WALL[(rnd() * 5) | 0],
    aw: AW[(rnd() * 4) | 0]
  }),
  station: () => ({ type: 'station', w: 190 }),
  tower: () => ({ type: 'tower', w: 60 }),
  school: () => ({ type: 'school', w: 230 }),
  hospital: () => ({ type: 'hospital', w: 124 }),
  ferris: () => ({ type: 'ferris', w: 150 }),
  shrine: () => ({ type: 'shrine', w: 96 })
};
const STOPS = [
  [6.6, 8.35],
  [10.3, 13.6],
  [16.6, 20.9]
];
const TEND = 30.7;
const stopAt = u => {
  let m = 0;
  for (const [a, b] of STOPS) m = Math.max(m, ss(a, a + 0.4, u) * (1 - ss(b - 0.4, b, u)));
  return m;
};
const DC = [];
{
  let d = 0;
  const dt = 1 / 60;
  for (let i = 0; i <= TEND * 60 + 2; i++) {
    DC.push(d);
    d += (1 - stopAt(i * dt + dt / 2)) * dt;
  }
}
function dist(t) {
  const tt = Math.min(t, TEND) * 60;
  const i = Math.floor(tt),
    f = tt - i;
  return DC[i] + (DC[Math.min(i + 1, DC.length - 1)] - DC[i]) * f;
}
const myS = t => dist(t) * PXS;
const ORDER = [
  'apt',
  'house',
  'shop',
  'station',
  'house',
  'tower',
  'apt',
  'shop',
  'house',
  'house',
  'apt',
  'hospital',
  'shop',
  'house',
  'ferris',
  'apt',
  'house',
  'shop',
  'shrine',
  'apt',
  'house'
];
const back = [];
let cur = -520;
for (let i = 0; cur < 2 * Math.PI * R - 500; i++) {
  const t = i < ORDER.length ? ORDER[i] : ['house', 'apt', 'shop', 'house'][(rnd() * 4) | 0];
  const o = mk[t]();
  o.k = nk();
  const w = o.w * BS;
  o.a = (cur + w / 2) / R;
  back.push(o);
  cur += w + 14 + rnd() * 30;
}
{
  const sS = myS(11.9);
  for (let i = back.length - 1; i >= 0; i--) {
    const o = back[i];
    const c = o.a * R,
      w = o.w * BS;
    if (Math.abs(c - sS) < w / 2 + 260) back.splice(i, 1);
  }
  const o = mk.school();
  o.k = nk();
  o.a = sS / R;
  back.push(o);
}
{
  // 旅先の場面：富士山の前は湖と木だけにする
  const c0 = myS(18.3);
  for (let i = back.length - 1; i >= 0; i--) {
    const o = back[i];
    if (o.type != 'school' && Math.abs(o.a * R - c0) < (o.w * BS) / 2 + 190) back.splice(i, 1);
  }
}
const trees = [];
const TT_ = ['round', 'cypress', 'pine', 'cherry'];
for (let x = -500; x < 2 * Math.PI * R - 400; x += 70 + rnd() * 120) {
  trees.push({ a: x / R, t: TT_[(rnd() * 4) | 0], s: 2.4 + rnd() * 0.9, front: rnd() < 0.28 && x > 3200 });
}
const lamps = [];
for (let x = -480, i = 0; x < 2 * Math.PI * R; x += 320, i++) lamps.push({ a: x / R, k: i % 2 });
const props = [];
{
  const PT = ['bench', 'post', 'vend', 'bike', 'bench', 'vend', 'post'];
  for (let x = -300, i = 0; x < 2 * Math.PI * R; x += 480, i++) props.push({ a: (x + 150) / R, t: PT[i % PT.length] });
}
for (const L of [lamps, props])
  for (let i = L.length - 1; i >= 0; i--) if (Math.abs(L[i].a * R - myS(18.3)) < 200) L.splice(i, 1);
const stars = [];
for (let i = 0; i < 170; i++) stars.push([rnd() * W, rnd() * H * 0.7, rnd() * 1.3 + 0.3, rnd()]);
// townsfolk: s0 px along ground, v px/s along ground (negative = walking left toward us), stand=true idle
const cross = (tc, v) => myS(tc) - v * tc;
const cars = [
  { lane: 0, v: 300, tc: 9.0, type: 'hatch', col: '#e9b44c', dog: 1 },
  { lane: 1, v: -260, tc: 2.4, type: 'sedan', col: '#2f3a4a' },
  { lane: 0, v: 330, tc: 15.3, type: 'kei', col: '#f1efe9' },
  { lane: 1, v: -280, tc: 25.6, type: 'van', col: '#b8323a' },
  { lane: 0, v: 300, tc: 24.7, type: 'sedan', col: '#6b7a88' },
  { lane: 1, v: -300, tc: 28.3, type: 'hatch', col: '#3f5a45' },
  { lane: 1, v: -250, tc: 14.9, type: 'kei', col: '#9fc3d8' },
  { lane: 0, v: 310, tc: 21.7, type: 'van', col: '#e7e1d6' }
].map(c => ({ ...c, s0: myS(c.tc) - c.v * c.tc }));

function drawDog(ph, d) {
  DK = d;
  g.save();
  g.translate(44, 0);
  g.scale(0.9, 0.9);
  const leg = (x, phi, col) => {
    const a = Math.sin(phi) * 0.5;
    g.strokeStyle = col;
    g.lineWidth = 3;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x, -12);
    g.lineTo(x + Math.sin(a) * 9, -1);
    g.stroke();
  };
  const c1 = C('#d8954a', DK * 0.6),
    c2 = rgb(lc(shade(hex('#d8954a'), DK * 0.6), [0, 0, 10], 0.3)),
    cw = C('#f3ead8', DK * 0.6);
  const tph = ph * 2.2;
  leg(-9, tph + Math.PI, c2);
  leg(7, tph, c2);
  g.fillStyle = c1;
  g.beginPath();
  g.ellipse(-1, -15, 12, 6, 0, 0, 7);
  g.fill();
  g.fillStyle = cw;
  g.beginPath();
  g.ellipse(1, -11.5, 8, 2.8, 0, 0, 7);
  g.fill();
  leg(-7, tph, c1);
  leg(9, tph + Math.PI, c1);
  // tail curl
  g.strokeStyle = c1;
  g.lineWidth = 3.4;
  g.beginPath();
  g.moveTo(-11, -18);
  g.quadraticCurveTo(-18, -26, -11, -27 + Math.sin(TT * 8) * 1.2);
  g.stroke();
  // head
  const hb = Math.sin(tph * 2) * 0.6;
  g.fillStyle = c1;
  g.beginPath();
  g.ellipse(12, -22 + hb, 6, 5.2, 0, 0, 7);
  g.fill();
  g.beginPath();
  g.ellipse(17, -20 + hb, 4, 2.8, 0, 0, 7);
  g.fill();
  g.fillStyle = cw;
  g.beginPath();
  g.ellipse(17.5, -18.6 + hb, 3.4, 1.8, 0, 0, 7);
  g.fill();
  g.fillStyle = c1;
  g.beginPath();
  g.moveTo(8, -25 + hb);
  g.lineTo(9, -31 + hb);
  g.lineTo(12.5, -26.5 + hb);
  g.fill();
  g.beginPath();
  g.moveTo(12, -26 + hb);
  g.lineTo(14.5, -31 + hb);
  g.lineTo(16, -25 + hb);
  g.fill();
  g.fillStyle = '#1d1a18';
  g.beginPath();
  g.arc(20.6, -20.4 + hb, 1.2, 0, 7);
  g.fill();
  g.beginPath();
  g.arc(14.2, -23.4 + hb, 0.9, 0, 7);
  g.fill();
  g.fillStyle = C('#c4283f', DK * 0.4);
  g.fillRect(8, -20 + hb, 3, 2.4);
  g.restore();
  // leash from walker hand
  g.strokeStyle = C('#3a2a22', DK * 0.4);
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(8, -50);
  g.quadraticCurveTo(30, -24, 52, -17);
  g.stroke();
}
const catsL = [
  { x: myS(3.2) + 130, pose: 'sit', col: '#2a2624' },
  { x: myS(15.9) + 260, pose: 'loaf', col: '#e9e2d6', spot: 1 },
  { x: myS(23.2) + 210, pose: 'sit', col: '#c98a4a' }
];
function drawCat(c, d) {
  DK = d;
  at(c.x / R, () => {
    contact(10, 0.2);
    g.scale(1.25, 1.25);
    const col = C(c.col, DK * 0.6),
      dk = rgb(lc(shade(hex(c.col), DK * 0.6), [0, 0, 10], 0.3));
    const tw = Math.sin(TT * 2.3 + c.x) * 0.5;
    g.strokeStyle = col;
    g.lineWidth = 2.6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-6, -3);
    g.quadraticCurveTo(-16, -2, -15 + tw * 4, -12 + tw * 2);
    g.stroke();
    if (c.pose === 'sit') {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(-7, 0);
      g.quadraticCurveTo(-9, -14, -2, -18);
      g.quadraticCurveTo(5, -16, 6, 0);
      g.closePath();
      g.fill();
      g.fillStyle = dk;
      g.fillRect(1, -6, 2.4, 6);
      g.fillRect(4, -6, 2.2, 6);
    } else {
      g.fillStyle = col;
      g.beginPath();
      g.ellipse(-1, -6, 9, 6, 0, 0, 7);
      g.fill();
    }
    const hy = c.pose === 'sit' ? -20 : -11,
      hx = c.pose === 'sit' ? 1 : 7;
    const look = Math.sin(TT * 0.7 + c.x) * 0.15;
    g.save();
    g.translate(hx, hy);
    g.rotate(look);
    g.fillStyle = col;
    g.beginPath();
    g.ellipse(0, 0, 5.2, 4.6, 0, 0, 7);
    g.fill();
    g.beginPath();
    g.moveTo(-4.6, -1.5);
    g.lineTo(-3.6, -7.5);
    g.lineTo(-0.8, -3.6);
    g.fill();
    g.beginPath();
    g.moveTo(0.8, -3.8);
    g.lineTo(3.8, -7.6);
    g.lineTo(4.8, -1.6);
    g.fill();
    if (c.spot) {
      g.fillStyle = C('#3a3230', DK * 0.5);
      g.beginPath();
      g.ellipse(-2, -2, 2.4, 1.8, 0, 0, 7);
      g.fill();
    }
    const bl = (TT + c.x) % 4.1 < 0.15;
    g.fillStyle = NIGHT > 0.3 ? '#d9e86a' : '#3a3a20';
    if (bl) {
      g.fillRect(-2.6, -0.4, 1.8, 0.5);
      g.fillRect(1, -0.4, 1.8, 0.5);
    } else {
      g.beginPath();
      g.ellipse(-1.8, -0.2, 0.9, 1.2, 0, 0, 7);
      g.ellipse(1.8, -0.2, 0.9, 1.2, 0, 0, 7);
      g.fill();
    }
    g.fillStyle = '#d9877a';
    g.beginPath();
    g.arc(0, 1.6, 0.6, 0, 7);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.5)';
    g.lineWidth = 0.4;
    g.beginPath();
    g.moveTo(1.5, 2);
    g.lineTo(5.5, 1.4);
    g.moveTo(1.5, 2.4);
    g.lineTo(5.5, 2.8);
    g.stroke();
    g.restore();
  });
}
function drawBirds(t) {
  const flock = (t0, t1, y0, n, dark) => {
    if (t < t0 || t > t1) return;
    const k = (t - t0) / (t1 - t0);
    for (let i = 0; i < n; i++) {
      const bx = -60 + k * (W + 160) + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * -18,
        by = y0 + Math.ceil(i / 2) * 9 + Math.sin(t * 1.3 + i) * 4;
      const fl = Math.sin(t * 12 + i * 1.7);
      g.strokeStyle = dark ? `rgba(30,26,40,${0.75})` : `rgba(60,64,80,.8)`;
      g.lineWidth = 1.6;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(bx - 7, by - fl * 4);
      g.quadraticCurveTo(bx - 3, by - 2 - fl * 2, bx, by);
      g.quadraticCurveTo(bx + 3, by - 2 - fl * 2, bx + 7, by - fl * 4);
      g.stroke();
    }
  };
  flock(1.2, 9.5, H * 0.36, 7, 0);
  flock(19.5, 25.5, H * 0.3, 5, 1);
}
function drawCar(c, t, d) {
  DK = d;
  const sp = c.s0 + c.v * t;
  at(sp / R, () => {
    const dir = c.v > 0 ? 1 : -1;
    const sc = c.lane ? 1.3 : 1.5;
    g.translate(0, c.lane ? 60 : 97);
    g.scale(dir * sc, sc);
    const col = c.col,
      B = shade(hex(col), DK * 0.75);
    const body = g.createLinearGradient(0, -70, 0, -8);
    body.addColorStop(0, rgb(lc(B, [255, 250, 240], 0.28 * (1 - DK))));
    body.addColorStop(0.45, rgb(B));
    body.addColorStop(1, rgb(lc(B, [0, 0, 10], 0.35)));
    const L = c.type === 'van' ? 150 : c.type === 'kei' ? 112 : c.type === 'hatch' ? 130 : 150;
    const Hb = c.type === 'van' ? 78 : c.type === 'kei' ? 70 : c.type === 'hatch' ? 60 : 52;
    const hx = -L / 2,
      fx = L / 2;
    // shadow
    g.fillStyle = 'rgba(10,8,20,.35)';
    g.beginPath();
    g.ellipse(0, 1, L * 0.55, 5, 0, 0, 7);
    g.fill();
    // body
    g.fillStyle = body;
    g.beginPath();
    if (c.type === 'sedan') {
      g.moveTo(hx, -14);
      g.lineTo(hx + 2, -34);
      g.quadraticCurveTo(hx + 18, -38, hx + 34, -38);
      g.lineTo(hx + 48, -56);
      g.quadraticCurveTo(0, -60, fx - 50, -55);
      g.lineTo(fx - 30, -38);
      g.quadraticCurveTo(fx - 4, -36, fx, -26);
      g.lineTo(fx, -12);
      g.quadraticCurveTo(0, -8, hx, -14);
    } else if (c.type === 'hatch') {
      g.moveTo(hx, -14);
      g.lineTo(hx + 1, -50);
      g.quadraticCurveTo(hx + 4, -62, hx + 22, -62);
      g.lineTo(fx - 48, -61);
      g.lineTo(fx - 26, -40);
      g.quadraticCurveTo(fx - 3, -37, fx, -26);
      g.lineTo(fx, -12);
      g.quadraticCurveTo(0, -8, hx, -14);
    } else if (c.type === 'kei') {
      g.moveTo(hx, -14);
      g.lineTo(hx, -66);
      g.quadraticCurveTo(hx + 2, -72, hx + 12, -72);
      g.lineTo(fx - 26, -72);
      g.quadraticCurveTo(fx - 12, -70, fx - 6, -46);
      g.quadraticCurveTo(fx, -40, fx, -28);
      g.lineTo(fx, -12);
      g.quadraticCurveTo(0, -8, hx, -14);
    } else {
      g.moveTo(hx, -14);
      g.lineTo(hx, -74);
      g.quadraticCurveTo(hx + 2, -80, hx + 12, -80);
      g.lineTo(fx - 30, -80);
      g.quadraticCurveTo(fx - 10, -76, fx - 4, -50);
      g.lineTo(fx, -40);
      g.lineTo(fx, -12);
      g.quadraticCurveTo(0, -8, hx, -14);
    }
    g.closePath();
    g.fill();
    // windows
    const glass = g.createLinearGradient(0, -Hb, 0, -36);
    glass.addColorStop(0, rgb(lc(shade(hex('#9fb3c6'), DK), SKYB, 0.3)));
    glass.addColorStop(1, C('#2a303a', DK));
    g.fillStyle = glass;
    const wy0 = c.type === 'sedan' ? -53 : c.type === 'hatch' ? -58 : c.type === 'kei' ? -68 : -76,
      wy1 = c.type === 'sedan' ? -39 : -40;
    const wx0 = c.type === 'sedan' ? hx + 38 : hx + 8,
      wx1 = c.type === 'sedan' ? fx - 34 : c.type === 'hatch' ? fx - 30 : fx - 14;
    g.beginPath();
    g.moveTo(wx0, wy1);
    g.lineTo(wx0 + (c.type === 'sedan' ? 10 : 0), wy0);
    g.lineTo(wx1 - (c.type === 'sedan' ? 14 : c.type === 'hatch' ? 18 : 8), wy0);
    g.lineTo(wx1, wy1);
    g.closePath();
    g.fill();
    g.fillStyle = rgb(B);
    for (const px of c.type === 'van' ? [-30, 15] : [c.dog ? -6 : -4]) g.fillRect(px - 2, wy0, 4, wy1 - wy0);
    g.fillStyle = `rgba(255,255,255,${0.25 * (1 - DK)})`;
    g.beginPath();
    g.moveTo(wx0 + 14, wy1);
    g.lineTo(wx0 + 24, wy0);
    g.lineTo(wx0 + 32, wy0);
    g.lineTo(wx0 + 22, wy1);
    g.fill();
    // dog in rear window (window open)
    if (c.dog) {
      g.fillStyle = C('#1e2026', DK * 0.3);
      g.beginPath();
      g.moveTo(wx0, wy1);
      g.lineTo(wx0, wy0);
      g.lineTo(-8, wy0);
      g.lineTo(-8, wy1);
      g.closePath();
      g.fill();
      const dx = hx + 24,
        dy = -47;
      g.fillStyle = C('#c99350', DK * 0.6);
      g.beginPath();
      g.ellipse(dx + 8, wy1 + 1, 4, 2.4, 0, 0, 7);
      g.ellipse(dx + 16, wy1 + 1, 4, 2.4, 0, 0, 7);
      g.fill();
      const flap = Math.sin(TT * 16) * 0.5;
      g.fillStyle = C('#d9a35b', DK * 0.6);
      g.beginPath();
      g.moveTo(dx - 8, dy + 8);
      g.quadraticCurveTo(dx - 6, dy - 6, dx + 4, dy - 10);
      g.quadraticCurveTo(dx + 16, dy - 12, dx + 20, dy - 4);
      g.lineTo(dx + 26, dy - 2);
      g.quadraticCurveTo(dx + 29, dy + 2, dx + 25, dy + 5);
      g.lineTo(dx + 16, dy + 6);
      g.quadraticCurveTo(dx + 6, dy + 12, dx - 8, dy + 8);
      g.fill();
      g.fillStyle = C('#a8743a', DK * 0.6);
      g.save();
      g.translate(dx + 4, dy - 7);
      g.rotate(-2.75 + flap * 0.6);
      g.beginPath();
      g.ellipse(6, 0, 8, 3.6, 0, 0, 7);
      g.fill();
      g.restore();
      g.fillStyle = '#1d1a18';
      g.beginPath();
      g.arc(dx + 27, dy + 1, 1.8, 0, 7);
      g.fill();
      g.beginPath();
      g.arc(dx + 13, dy - 5, 1.3, 0, 7);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,.8)';
      g.beginPath();
      g.arc(dx + 13.4, dy - 5.4, 0.4, 0, 7);
      g.fill();
      g.fillStyle = '#e0697a';
      g.beginPath();
      g.ellipse(dx + 22, dy + 8 + Math.sin(TT * 9) * 0.8, 2.4, 4, 0.3, 0, 7);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,.5)';
      g.lineWidth = 1;
      for (let k = 0; k < 3; k++) {
        g.beginPath();
        g.moveTo(dx - 14 - k * 7, dy - 6 + k * 5);
        g.lineTo(dx - 24 - k * 7, dy - 6 + k * 5);
        g.stroke();
      }
    }
    // door line, handle, trim
    g.strokeStyle = 'rgba(10,8,20,.25)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(c.dog ? -6 : -4, wy1);
    g.lineTo(c.dog ? -6 : -4, -14);
    g.stroke();
    g.fillStyle = 'rgba(10,8,20,.35)';
    g.fillRect(4, -34, 8, 2);
    g.fillRect(-26, -34, 8, 2);
    g.fillStyle = 'rgba(20,20,26,.55)';
    g.fillRect(hx, -22, L, 3);
    // lights
    g.fillStyle = NIGHT > 0 ? rgb(lc([240, 236, 220], [255, 248, 220], NIGHT)) : '#f1ede2';
    g.beginPath();
    g.ellipse(fx - 3, -28, 3, 4, 0, 0, 7);
    g.fill();
    g.fillStyle = C('#c4283f', DK * 0.3);
    g.fillRect(hx, -34, 3, 8);
    if (NIGHT > 0) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      const hg = g.createLinearGradient(fx, 0, fx + 160, 0);
      hg.addColorStop(0, `rgba(255,240,200,${0.35 * NIGHT})`);
      hg.addColorStop(1, 'rgba(255,240,200,0)');
      g.fillStyle = hg;
      g.beginPath();
      g.moveTo(fx, -30);
      g.lineTo(fx + 170, -46);
      g.lineTo(fx + 170, 4);
      g.lineTo(fx, -22);
      g.fill();
      glow(hx, -30, 22, [255, 60, 60], 0.45 * NIGHT);
      g.restore();
    }
    // wheels
    for (const wx of [hx + L * 0.2, fx - L * 0.2]) {
      g.fillStyle = '#17171b';
      g.beginPath();
      g.arc(wx, -8, 11, 0, 7);
      g.fill();
      g.fillStyle = C('#b9bcc2', DK * 0.5);
      g.beginPath();
      g.arc(wx, -8, 5.5, 0, 7);
      g.fill();
      g.save();
      g.translate(wx, -8);
      g.rotate((sp / 11) * dir);
      g.strokeStyle = 'rgba(40,40,48,.8)';
      g.lineWidth = 1.2;
      g.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = k * 1.2566;
        g.moveTo(0, 0);
        g.lineTo(Math.cos(a) * 5, Math.sin(a) * 5);
      }
      g.stroke();
      g.restore();
      g.fillStyle = 'rgba(10,8,20,.5)';
      g.beginPath();
      g.arc(wx, -8, 13.5, Math.PI, 0);
      g.lineTo(wx + 11, -8);
      g.arc(wx, -8, 11, 0, Math.PI, true);
      g.fill();
    }
  });
}

const folks = [
  {
    s: 0,
    v: -44,
    coat: '#7d8a9c',
    sc: '#e8e2d6',
    hair: '#2a2220',
    hs: 'pony',
    bag: 'shoulder',
    bagc: '#8e2430',
    gl: 1,
    pants: '#3b3f4a',
    shoe: '#e9e4da',
    skin: '#f0d2b6',
    role: 'pal'
  },
  {
    coat: '#2c3550',
    sc: null,
    col: '#f2efe8',
    hair: '#1d1a1a',
    hs: 'short',
    bag: 'back',
    bagc: '#c4283f',
    len: 'short',
    pants: '#3a3f4f',
    skin: '#dcb08c',
    role: 'g1'
  },
  {
    coat: '#2c3550',
    sc: '#e9b44c',
    hair: '#3a2a22',
    hs: 'bob',
    bag: 'tote',
    bagc: '#efe6d6',
    skirt: '#4a4f63',
    pants: '#2a2b33',
    boot: 1,
    shoe: '#3a2a22',
    role: 'g2'
  },
  {
    coat: '#2c3550',
    sc: null,
    hair: '#221d1d',
    hat: 'beanie',
    hatc: '#d9d2c3',
    bag: 'cross',
    bagc: '#2b2b2b',
    pants: '#504a44',
    shoe: '#f2f0ea',
    skin: '#f0d2b6',
    role: 'g3'
  },
  {
    coat: '#cdbba3',
    sc: '#8e2430',
    hair: '#3a2620',
    hs: 'long',
    bag: 'tote',
    bagc: '#efe6d6',
    skirt: '#5a3e3a',
    boot: 1,
    shoe: '#2a1e1c',
    role: 'lv'
  },
  {
    s: myS(23.9) + 175,
    v: 0,
    coat: '#4b5a4c',
    sc: null,
    hair: '#1d1a1a',
    hs: 'short',
    gl: 1,
    hat: 'cap',
    hatc: '#22252c',
    bag: 'back',
    bagc: '#2f3a30',
    len: 'short',
    pants: '#6b6256',
    skin: '#c99872',
    role: 'to'
  },
  {
    s: myS(27.9) - 150,
    v: 0,
    coat: '#5b5f73',
    sc: '#c4283f',
    hair: '#2a2220',
    hs: 'bun',
    bag: 'tote',
    bagc: '#d8c9ae',
    pants: '#2a2b33',
    shoe: '#5a3e2e',
    role: 'n1'
  },
  {
    s: cross(1.6, -40),
    v: -40,
    coat: '#b9a58c',
    sc: null,
    hair: '#4a3328',
    hat: 'beanie',
    hatc: '#3a4a5c',
    bag: 'none',
    pants: '#3a3f4f',
    skin: '#dcb08c'
  },
  {
    s: cross(25.9, -45),
    v: -45,
    coat: '#6b4a5a',
    sc: '#2f3340',
    hair: '#3a2a22',
    hs: 'long',
    bag: 'shoulder',
    bagc: '#1f1f22',
    phone: 1,
    skirt: '#2a2b33',
    boot: 1
  },
  {
    s: cross(23.1, -40),
    v: -40,
    coat: '#8a6b4f',
    sc: null,
    hair: '#2b2320',
    hs: 'short',
    bag: 'back',
    bagc: '#5d6b7a',
    len: 'short',
    pants: '#25324a',
    shoe: '#e9e4da',
    skin: '#c99872'
  },
  {
    s: cross(9.3, -36),
    v: -36,
    coat: '#7a6a58',
    sc: null,
    hair: '#9a9590',
    hs: 'short',
    hat: 'cap',
    hatc: '#3f5a45',
    bag: 'none',
    pants: '#3a3f4f',
    shoe: '#e9e4da',
    skin: '#e9c6a6',
    dog: 1
  },
  {
    s: cross(29.2, -35),
    v: -35,
    coat: '#a35a4a',
    sc: '#e8e2d6',
    hair: '#3a2a22',
    hs: 'pony',
    bag: 'tote',
    bagc: '#2f3340',
    phone: 1,
    pants: '#2a2b33'
  }
];
const SPEED = PXS / R;
let TH = 0,
  CY = 0,
  NIGHT = 0,
  P = 0,
  TT = 0,
  VIS = 0.4;
function onRim(a, h) {
  let q = a - TH;
  q = ((((q + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return [CX + Math.sin(q) * (R + h), CY - Math.cos(q) * (R + h), q];
}
function at(a, fn) {
  const [x, y, q] = onRim(a, 0);
  if (Math.abs(q) > VIS) return;
  g.save();
  g.translate(x, y);
  g.rotate(q);
  fn();
  g.restore();
}
function drawItem(o, d) {
  DK = d;
  at(o.a, () => {
    const ww = o.w * BS;
    const sink = (ww * ww) / (8 * R) + 3;
    g.translate(0, sink);
    g.scale(BS, BS);
    TYPES[o.type](o);
    finishBld(o);
  });
}
const TRS = [
  [-205, 'cherry', 2.9, 1],
  [-150, 'pine', 2.2, 2],
  [158, 'cherry', 2.7, 3],
  [222, 'pine', 2.8, 0]
];
const TSPR = {};
for (const k of ['round', 'cypress', 'pine', 'cherry']) {
  TSPR[k] = [];
  for (let i = 0; i < 5; i++) TSPR[k].push(SPR.makeTree(k, i + 1 + k.length * 11, 1.2));
}
for (let i = trees.length - 1; i >= 0; i--) if (i % 3 === 1) trees.splice(i, 1);
trees.forEach((tr, i) => {
  tr.v = i % 5;
  tr.i = i;
});
{
  const c0 = myS(18.3);
  for (let i = trees.length - 1; i >= 0; i--) if (Math.abs(trees[i].a * R - c0) < 270) trees.splice(i, 1);
  for (const [dx, t, s, v] of TRS) trees.push({ a: (c0 + dx) / R, t, s, v, spot: 1 });
}
function drawTree(tr, d) {
  if (!window.SSC) {
    window.SSC = [...STOPS.map(([a, b]) => myS((a + b) / 2)), myS(5.0)];
    trees.forEach(x => {
      const dd = Math.min(...SSC.map(c => Math.abs(x.a * R - c)));
      x.front = !x.spot && dd > 340 && x.i % 3 === 0;
    });
  }
  const ts = tr.a * R;
  if (!tr.front && !tr.spot && SSC.some(c => Math.abs(ts - c) < 120)) return;
  DK = d;
  at(tr.a, () => {
    const s = tr.s * (tr.front ? 1.15 : 1);
    contact(20 * s, 0.25);
    g.rotate(Math.sin(TT * 1.4 + tr.a * 40) * 0.012);
    const sp = TSPR[tr.t][tr.v];
    const k = (s * 0.27) / 1.2;
    const w = sp.w * 1.2 * k,
      h = sp.h * 1.2 * k;
    g.save();
    if (LD > 0) g.scale(-1, 1);
    g.drawImage(sp.day, -w / 2, -h + 4 * k, w, h);
    const na = Math.min(1, d * 1.15);
    if (na > 0) {
      g.globalAlpha = na;
      g.drawImage(sp.night, -w / 2, -h + 4 * k, w, h);
    }
    g.restore();
  });
}
function drawLamp(l, d) {
  DK = d;
  at(l.a, () => {
    if (NIGHT > 0) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.scale(1, 0.25);
      glow(0, 0, 110, [255, 190, 110], 0.35 * NIGHT);
      g.restore();
      g.save();
      g.globalCompositeOperation = 'lighter';
      const gr = g.createLinearGradient(0, -178, 0, 0);
      gr.addColorStop(0, `rgba(255,205,130,${0.22 * NIGHT})`);
      gr.addColorStop(1, 'rgba(255,205,130,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(-8, -178);
      g.lineTo(8, -178);
      g.lineTo(60, 0);
      g.lineTo(-60, 0);
      g.fill();
      g.restore();
    }
    contact(14, 0.2);
    g.scale(3, 3);
    F('#2a2a30');
    if (l.k === 1) {
      g.fillRect(-1, -60, 2, 60);
      g.strokeStyle = C('#2a2a30', DK * 0.3);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, -59);
      g.quadraticCurveTo(0, -66, 8, -65);
      g.stroke();
      F('#2a2a30');
      g.beginPath();
      g.moveTo(4, -66);
      g.lineTo(12, -66);
      g.lineTo(10.5, -62.5);
      g.lineTo(5.5, -62.5);
      g.closePath();
      g.fill();
      g.fillStyle = rgb(lc('#d8d2c6', '#ffd08a', NIGHT));
      g.fillRect(6, -62.8, 4, 1.2);
      if (NIGHT > 0) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        glow(8, -61, 32, [255, 200, 120], 0.35 * NIGHT);
        g.restore();
      }
      F('#2a2a30');
      g.fillRect(-2, -4, 4, 4);
    } else {
      g.fillRect(-1.2, -62, 2.4, 62);
      rr(-7, -64, 14, 3.5, 2);
      g.fillStyle = rgb(lc('#d8d2c6', '#ffd08a', NIGHT));
      g.beginPath();
      g.arc(-4, -59, 2.8, 0, 7);
      g.arc(4, -59, 2.8, 0, 7);
      g.fill();
      if (NIGHT > 0) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        glow(0, -59, 36, [255, 200, 120], 0.35 * NIGHT);
        g.restore();
      }
    }
  });
}
function drawProp(p, d) {
  DK = d;
  at(p.a, () => {
    contact(16, 0.22);
    g.scale(1.5, 1.5);
    const t = p.t;
    const lx = LD;
    const cyl = (x, w, c) => {
      const gr = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
      const b = shade(hex(c), DK * 0.65);
      gr.addColorStop(0, rgb(lc(b, [0, 0, 10], lx < 0 ? 0.0 : 0.35)));
      gr.addColorStop(lx < 0 ? 0.3 : 0.7, rgb(lc(b, [255, 250, 240], 0.25 * (1 - DK))));
      gr.addColorStop(1, rgb(lc(b, [0, 0, 10], lx < 0 ? 0.35 : 0)));
      return gr;
    };
    if (t === 'bench') {
      g.fillStyle = C('#2e2c2e', DK * 0.3);
      g.fillRect(-16, -9, 2.4, 9);
      g.fillRect(13.6, -9, 2.4, 9);
      g.fillRect(-16, -20, 2, 11);
      g.fillRect(14, -20, 2, 11);
      g.strokeStyle = C('#2e2c2e', DK * 0.3);
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(-17, -12);
      g.quadraticCurveTo(-18, -17, -15, -17);
      g.moveTo(17, -12);
      g.quadraticCurveTo(18, -17, 15, -17);
      g.stroke();
      for (let k = 0; k < 3; k++) {
        const wg = g.createLinearGradient(0, -12 + k * 1.6, 0, -10.4 + k * 1.6);
        wg.addColorStop(0, C('#a57d55', DK * 0.6));
        wg.addColorStop(1, C('#7a5a3c', DK * 0.6));
        g.fillStyle = wg;
        g.fillRect(-18, -12.2 + k * 1.5, 36, 1.3);
      }
      for (let k = 0; k < 2; k++) {
        g.fillStyle = C(k ? '#8a6a4a' : '#a07a52', DK * 0.6);
        g.fillRect(-18, -22 + k * 3.2, 36, 2.4);
      }
      g.fillStyle = 'rgba(0,0,0,.25)';
      g.fillRect(-18, -8.4, 36, 1);
    } else if (t === 'post') {
      g.fillStyle = C('#3a3a40', DK * 0.4);
      g.fillRect(-5, -3, 10, 3);
      g.fillStyle = cyl(0, 6, '#2a2a30');
      g.fillRect(-2.6, -12, 5.2, 9);
      g.fillStyle = cyl(0, 16, '#c8262d');
      g.beginPath();
      g.moveTo(-8, -12);
      g.lineTo(-8, -31);
      g.quadraticCurveTo(-8, -38, 0, -38);
      g.quadraticCurveTo(8, -38, 8, -31);
      g.lineTo(8, -12);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(0,0,0,.28)';
      g.fillRect(-8, -14, 16, 1.2);
      g.fillStyle = C('#1d1a1c', DK * 0.3);
      rr(-5.5, -27, 11, 2.2, 1);
      g.fillStyle = `rgba(255,255,255,${0.25 * (1 - DK)})`;
      g.fillRect(-5.5, -27.6, 11, 0.6);
      g.fillStyle = C('#e7e1d6', DK * 0.6);
      rr(-3.6, -22, 7.2, 5, 1);
      g.fillStyle = 'rgba(0,0,0,.2)';
      g.fillRect(-2.6, -20.4, 5.2, 0.6);
      g.fillRect(-2.6, -18.8, 3.6, 0.6);
      g.fillStyle = `rgba(255,255,255,${0.35 * (1 - DK)})`;
      g.beginPath();
      g.ellipse(lx < 0 ? -3 : 3, -34, 2.2, 1.2, 0, 0, 7);
      g.fill();
    } else if (t === 'vend') {
      g.fillStyle = 'rgba(0,0,0,.18)';
      g.fillRect(-12, -47, 24, 47);
      g.fillStyle = cyl(0, 22, '#e9eef1');
      rr(-11, -47, 22, 47, 2);
      g.fillStyle =
        NIGHT > 0 ? rgb(lc(shade(hex('#2c3a4c'), DK), [220, 240, 255], NIGHT * 0.9)) : C('#dfe9f1', DK * 0.6);
      g.fillRect(-9, -44, 18, 22);
      const cs = ['#c4283f', '#e9b44c', '#3a7bd5', '#4caf7a', '#f1efe9', '#6b3f2a'];
      for (let r = 0; r < 3; r++)
        for (let c = 0; c < 5; c++) {
          const x = -8 + c * 3.5,
            y = -43 + r * 7.3;
          g.fillStyle = C(cs[(r * 2 + c) % 6], DK * 0.4);
          rr(x, y + 1.2, 2.4, 4.4, 0.8);
          g.fillRect(x + 0.7, y + 0.3, 1, 1);
          g.fillStyle = `rgba(255,255,255,${0.4 * (1 - DK * 0.5)})`;
          g.fillRect(x + 0.3, y + 1.6, 0.5, 3.4);
          g.fillStyle = C('#2a2a30', DK * 0.4);
          g.fillRect(x, y + 6.1, 2.4, 0.7);
          g.fillStyle = NIGHT > 0 ? rgb([120, 230, 140], 0.9) : C('#4f9f5e', DK * 0.4);
          g.fillRect(x + 0.6, y + 6.2, 1, 0.5);
        }
      g.fillStyle = C('#cfd6dc', DK * 0.6);
      g.fillRect(-9, -20.5, 18, 7);
      g.fillStyle = C('#2a2a30', DK * 0.4);
      g.fillRect(4, -19.5, 3, 4.6);
      g.fillStyle = C('#9aa3ab', DK * 0.4);
      g.fillRect(-7, -18.6, 6, 1);
      g.fillStyle = C('#1b1b20', DK * 0.3);
      rr(-8, -10, 16, 5, 1);
      g.fillStyle = 'rgba(255,255,255,.2)';
      g.fillRect(-8, -10, 16, 0.6);
      g.fillStyle = 'rgba(255,255,255,.35)';
      g.fillRect(lx < 0 ? -10.4 : 9.6, -46, 0.8, 45);
      if (NIGHT > 0) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        glow(0, -33, 46, [190, 225, 255], 0.4 * NIGHT);
        g.restore();
      }
    } else if (t === 'bike') {
      g.strokeStyle = C('#2a2a30', DK * 0.3);
      g.lineWidth = 1.3;
      g.beginPath();
      g.arc(-9, -6, 6, 0, 7);
      g.moveTo(15, -6);
      g.arc(9, -6, 6, 0, 7);
      g.stroke();
      g.strokeStyle = 'rgba(120,120,130,.5)';
      g.lineWidth = 0.4;
      g.beginPath();
      for (const wx of [-9, 9])
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4;
          g.moveTo(wx, -6);
          g.lineTo(wx + Math.cos(a) * 5.6, -6 + Math.sin(a) * 5.6);
        }
      g.stroke();
      g.strokeStyle = C('#2f6b8f', DK * 0.4);
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(-9, -6);
      g.lineTo(-2, -16);
      g.lineTo(7, -16);
      g.lineTo(9, -6);
      g.moveTo(-2, -16);
      g.lineTo(0, -6);
      g.lineTo(-9, -6);
      g.moveTo(7, -16);
      g.lineTo(6, -20);
      g.stroke();
      g.strokeStyle = C('#2a2a30', DK * 0.3);
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(4.5, -20.5);
      g.lineTo(9, -20);
      g.stroke();
      F('#2a2a30');
      rr(-5, -19.4, 6, 1.8, 0.8);
      g.fillStyle = C('#cfd6dc', DK * 0.5);
      g.beginPath();
      g.arc(0, -6, 1.2, 0, 7);
      g.fill();
    }
  });
}
// elevated railway ring + train
const RH = 150;
const TALL = { apt: 1, school: 1, hospital: 1, tower: 1, ferris: 1 };
function drawRail(dark, t) {
  DK = dark;
  // pillars
  for (let x = -600; x < 2 * Math.PI * R; x += 150) {
    at(x / R, () => {
      F('#a39c92');
      g.fillRect(-5, -RH, 10, RH + 30);
    });
  }
  // girder ring
  g.strokeStyle = C('#8f887e', dark);
  g.lineWidth = 12;
  g.beginPath();
  g.arc(CX, CY, R + RH - 6, 0, 7);
  g.stroke();
  g.strokeStyle = C('#6d675f', dark);
  g.lineWidth = 2;
  g.beginPath();
  g.arc(CX, CY, R + RH, 0, 7);
  g.stroke();
  // train: cars along arc, moving opposite to walk
  const train = (tpos, dir) => {
    const N = 6,
      L = 96,
      gap = 4;
    for (let i = 0; i < N; i++) {
      const sx = tpos + i * (L + gap);
      const a = (sx + L / 2) / R;
      const head = dir > 0 ? i == N - 1 : i == 0;
      at(a, () => {
        g.translate(0, -RH);
        F('#d9dee2');
        rr(-L / 2, -34, L, 34, head ? (dir > 0 ? [4, 14, 4, 4] : [14, 4, 4, 4]) : 5);
        F('#2f8f5a');
        g.fillRect(-L / 2, -12, L, 4);
        for (let j = 0; j < 5; j++) win(-L / 2 + 8 + j * 18, -28, 12, 11, 90 + i * 7 + j);
        F('#3b3a44');
        g.fillRect(-L / 2 + 4, -1, L - 8, 3);
        if (head && NIGHT > 0) {
          g.save();
          g.globalCompositeOperation = 'lighter';
          glow((dir * L) / 2, -12, 40, [255, 240, 200], 0.5 * NIGHT);
          g.restore();
        }
      });
    }
  };
  train(-700 + AT * 260, 1);
  train(2500 - AT * 150, -1);
}
// --- person (side view, facing +x), feet at 0, ~105 tall at scale 1
function seg(x, y, a, l) {
  return [x + Math.sin(a) * l, y + Math.cos(a) * l];
}
function hand(e, p, col) {
  const a = Math.atan2(p[1] - e[1], p[0] - e[0]);
  g.save();
  g.translate(p[0], p[1]);
  g.rotate(a);
  g.fillStyle = col;
  g.beginPath();
  g.ellipse(1.6, 0, 3.6, 2.5, 0, 0, 7);
  g.fill();
  g.beginPath();
  g.ellipse(0.4, -2.1, 1.8, 1.1, -0.6, 0, 7);
  g.fill();
  g.fillStyle = 'rgba(60,25,20,.16)';
  g.beginPath();
  g.ellipse(2.4, 0.9, 2.4, 1.1, 0, 0, 7);
  g.fill();
  g.restore();
}
function stroke2(p0, p1, p2, w, col) {
  g.strokeStyle = col;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = w * 1.1;
  g.beginPath();
  g.moveTo(...p0);
  g.lineTo(...p1);
  g.stroke();
  g.lineWidth = w * 0.84;
  g.beginPath();
  g.moveTo(...p1);
  g.lineTo(...p2);
  g.stroke();
  g.fillStyle = col;
  g.beginPath();
  g.arc(p1[0], p1[1], w * 0.5, 0, 7);
  g.fill();
  g.lineWidth = w;
  const lx = LD * Math.sign(g.getTransform().a || 1);
  const dx = lx * w * 0.24;
  g.lineWidth = w * 0.34;
  g.strokeStyle = `rgba(255,248,235,${0.16 * (1 - DK)})`;
  g.beginPath();
  g.moveTo(p0[0] + dx, p0[1]);
  g.lineTo(p1[0] + dx, p1[1]);
  g.lineTo(p2[0] + dx, p2[1]);
  g.stroke();
  g.strokeStyle = 'rgba(8,6,18,.20)';
  g.beginPath();
  g.moveTo(p0[0] - dx, p0[1]);
  g.lineTo(p1[0] - dx, p1[1]);
  g.lineTo(p2[0] - dx, p2[1]);
  g.stroke();
  g.fillStyle = 'rgba(8,6,18,.18)';
  g.beginPath();
  g.arc(p1[0], p1[1], w * 0.22, 0, 7);
  g.fill();
}
// ph = gait phase (radians), walk = 0..1
function person(o, ph, walk, dark, opt = {}) {
  DK = dark;
  g.save();
  contact(18, 0.28);
  const SEED = (((o.coat.charCodeAt(2) * 13 + o.coat.charCodeAt(4) * 7 + o.hair.charCodeAt(3)) % 97) / 97) * 10;
  const bt = (TT + SEED) % 3.7;
  const BLINK = bt < 0.13 ? Math.abs(bt - 0.065) / 0.065 : 1;
  const HAPPY = opt.wave || opt.hold ? 1 : 0;
  const TALK = opt.hold ? Math.max(0, Math.sin(TT * 11 + SEED)) * 0.9 : 0;
  const BRE = (1 - walk) * Math.sin(TT * 2.2 + SEED) * 0.6;
  const A = 0.42 * walk;
  const bob = walk * (1 - Math.abs(Math.cos(ph))) * 2.6; // highest when legs cross
  g.translate(0, -bob - BRE * 0.5);
  const PC = o.pants || '#2a2b33',
    SK = o.skin || '#e9c6a6',
    HS = o.hs || (o.long ? 'long' : o.bob ? 'bob' : 'short');
  const pants = C(PC, dark * 0.6),
    pantsB = rgb(lc(shade(hex(PC), dark * 0.6), [0, 0, 0], 0.25)),
    coat = C(o.coat, dark * 0.7),
    coatB = rgb(lc(shade(hex(o.coat), dark * 0.7), [8, 8, 16], 0.32)),
    skin = C(SK, dark * 0.6),
    hair = C(o.hair, dark * 0.4);
  const hip = [0, -48];
  const leg = (phi, col) => {
    // thigh forward when sin(phi)>0
    const th = A * Math.sin(phi);
    const swing = Math.cos(phi) > 0; // moving forward
    const kn =
      walk *
      (swing
        ? 0.15 + 0.75 * Math.pow(Math.max(0, Math.cos(phi)), 1.5) * Math.max(0, 1 - Math.abs(Math.sin(phi)) * 0.6)
        : 0.08);
    const knee = seg(...hip, th, 24);
    const foot = seg(...knee, th - kn, 23);
    stroke2(hip, knee, foot, 8, col);
    const fa = swing ? -0.25 * walk * Math.cos(phi) : 0; // toe up when swinging forward
    g.save();
    g.translate(foot[0], foot[1]);
    g.rotate(fa);
    g.fillStyle = C(o.shoe || '#151519', dark * 0.3);
    g.beginPath();
    g.ellipse(4.5, 1.2, 8, 3.8, 0, 0, 7);
    g.fill();
    if (o.boot) {
      rr(-4, -9, 10, 11, 3);
    } else if (!o.shoe) {
      g.fillStyle = rgb([238, 238, 238], 1 - dark * 0.6);
      g.fillRect(-3, 3.6, 15, 1.5);
    } else {
      g.fillStyle = rgb([255, 255, 255], 0.5 * (1 - dark));
      g.fillRect(-3, 3.6, 15, 1.2);
    }
    g.restore();
  };
  leg(ph + Math.PI, pantsB);
  const sh = [1, -80];
  // far arm
  if (opt.wave) {
    const e = seg(...sh, -Math.PI + 0.5, 14);
    const hnd = seg(...e, -Math.PI + 0.1 + Math.sin(TT * 9) * 0.35, 13);
    stroke2(sh, e, hnd, 6, coatB);
    hand(e, hnd, rgb(lc(shade(hex(SK), dark * 0.6), [40, 20, 30], 0.25)));
  } else if (opt.phone) {
    const e = seg(...sh, 0.45, 14);
    const hnd = seg(...e, 2.0, 12);
    stroke2(sh, e, hnd, 6, coatB);
    hand(e, hnd, rgb(lc(shade(hex(SK), dark * 0.6), [40, 20, 30], 0.25)));
  } else {
    const aa = -A * 0.9 * Math.sin(ph + Math.PI);
    const e = seg(...sh, aa, 14);
    const hnd = seg(...e, aa + 0.25 + 0.2 * walk, 13);
    stroke2(sh, e, hnd, 6, coatB);
    hand(e, hnd, rgb(lc(shade(hex(SK), dark * 0.6), [40, 20, 30], 0.25)));
  }
  // torso (slight forward lean when walking)
  if (o.bag === 'back') {
    g.save();
    g.rotate(0.05 * walk);
    const bc = hex(o.bagc || '#3a3d46');
    const bg = g.createLinearGradient(-24, 0, -8, 0);
    bg.addColorStop(0, rgb(shade(bc, dark * 0.7 + 0.25)));
    bg.addColorStop(1, rgb(shade(bc, dark * 0.7)));
    g.fillStyle = bg;
    g.beginPath();
    g.roundRect(-23, -86, 15, 32, 5);
    g.fill();
    g.fillStyle = rgb([0, 0, 0], 0.18);
    g.fillRect(-22, -70, 13, 2);
    g.fillStyle = rgb(shade(bc, dark * 0.7 + 0.12));
    g.beginPath();
    g.roundRect(-24, -66, 9, 12, 3);
    g.fill();
    g.restore();
  }
  g.save();
  g.rotate(0.05 * walk);
  {
    const cg = g.createLinearGradient(-12, 0, 12, 0);
    cg.addColorStop(0, rgb(lc(shade(hex(o.coat), dark * 0.7), [0, 0, 10], 0.18)));
    cg.addColorStop(0.6, coat);
    cg.addColorStop(1, rgb(lc(shade(hex(o.coat), dark * 0.7), [255, 250, 240], 0.12)));
    g.fillStyle = cg;
  }
  g.beginPath();
  g.moveTo(-9, -86);
  const CB = o.len === 'short' ? -56 : -44;
  if (o.skirt) {
    g.save();
    g.fillStyle = C(o.skirt, dark * 0.6);
    g.beginPath();
    g.moveTo(-10, -54);
    g.lineTo(10, -54);
    g.lineTo(14, -33);
    g.quadraticCurveTo(0, -30, -14, -33);
    g.closePath();
    g.fill();
    g.restore();
  }
  g.fillStyle = g.fillStyle;
  {
    const cg = g.createLinearGradient(-12, 0, 12, 0);
    cg.addColorStop(0, rgb(lc(shade(hex(o.coat), dark * 0.7), [0, 0, 10], 0.18)));
    cg.addColorStop(0.6, coat);
    cg.addColorStop(1, rgb(lc(shade(hex(o.coat), dark * 0.7), [255, 250, 240], 0.12)));
    g.fillStyle = cg;
  }
  g.beginPath();
  g.moveTo(-9, -86);
  g.quadraticCurveTo(4, -90, 10, -85);
  g.lineTo(12, CB);
  g.quadraticCurveTo(0, CB + 4, -12, CB);
  g.closePath();
  g.fill();
  g.fillStyle = rgb([0, 0, 0], 0.1);
  g.beginPath();
  g.moveTo(3, -84);
  g.lineTo(5, CB);
  g.lineTo(12, CB);
  g.lineTo(10, -85);
  g.fill();
  if (o.len === 'short') {
    g.fillStyle = rgb([0, 0, 0], 0.16);
    g.fillRect(-12, CB - 3, 24, 3);
  }
  g.restore();
  leg(ph, pants);
  g.save();
  g.rotate(0.05 * walk);
  g.fillStyle = coat;
  g.beginPath();
  g.moveTo(-9, -86);
  g.quadraticCurveTo(4, -90, 10, -85);
  g.lineTo(11.5, -52);
  g.quadraticCurveTo(0, -48, -11.5, -52);
  g.closePath();
  g.fill();
  {
    const lx = LD * Math.sign(g.getTransform().a || 1);
    g.strokeStyle = 'rgba(8,6,18,.16)';
    g.lineWidth = 1.1;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-9, -62);
    g.quadraticCurveTo(0, -59, 9, -63);
    g.moveTo(-6, -74);
    g.quadraticCurveTo(-2, -68, -5, -60);
    g.moveTo(6, -78);
    g.quadraticCurveTo(3, -70, 7, -62);
    g.stroke();
    g.strokeStyle = `rgba(255,248,235,${0.25 * (1 - DK)})`;
    g.lineWidth = 1.3;
    g.beginPath();
    if (lx < 0) {
      g.moveTo(-9, -85);
      g.lineTo(-11.3, -53);
    } else {
      g.moveTo(10, -84);
      g.lineTo(11.3, -53);
    }
    g.stroke();
    g.fillStyle = 'rgba(8,6,18,.10)';
    for (let yy = -80; yy < -56; yy += 7) {
      g.beginPath();
      g.arc(1.2, yy, 0.9, 0, 7);
      g.fill();
    }
  }
  {
    const bt = o.bag;
    const bcol = o.bagc || '#5a3e2e';
    g.lineCap = 'round';
    if (bt === 'cross') {
      g.strokeStyle = C('#3a2a22', dark * 0.5);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(7, -85);
      g.lineTo(-8, -55);
      g.stroke();
      F(bcol);
      rr(-16, -58, 11, 12, 3);
      g.fillStyle = rgb([255, 255, 255], 0.12 * (1 - dark));
      g.fillRect(-15, -57, 9, 2);
    } else if (bt === 'back') {
      g.strokeStyle = C(o.bagc || '#3a3d46', dark * 0.7 + 0.1);
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(-5, -86);
      g.quadraticCurveTo(-1, -74, -6, -62);
      g.stroke();
    } else if (bt === 'tote') {
      g.strokeStyle = C(bcol, dark * 0.6 + 0.08);
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(2, -86);
      g.lineTo(-1, -62);
      g.moveTo(7, -85);
      g.lineTo(9, -62);
      g.stroke();
      F(bcol);
      g.beginPath();
      g.moveTo(-4, -63);
      g.lineTo(13, -63);
      g.lineTo(14, -44);
      g.lineTo(-5, -44);
      g.closePath();
      g.fill();
      g.fillStyle = rgb([0, 0, 0], 0.08);
      g.fillRect(-4, -63, 18, 3);
    } else if (bt === 'shoulder') {
      g.strokeStyle = C('#2a2224', dark * 0.5);
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(-3, -86);
      g.lineTo(-8, -66);
      g.stroke();
      F(bcol);
      g.beginPath();
      g.ellipse(-9, -62, 7, 6, 0, 0, 7);
      g.fill();
      g.fillStyle = rgb([255, 220, 150], 0.5 * (1 - dark));
      g.fillRect(-10, -65, 3, 2);
    }
  }
  if (o.sc) {
    F(o.sc);
    rr(-7, -91, 17, 7, 3);
    g.fillRect(-6, -87, 5, 13);
    const fl = Math.sin(TT * 6 + SEED) * (1.5 + walk * 2.5);
    g.fillStyle = C(o.sc, dark * 0.6 + 0.12);
    g.beginPath();
    g.moveTo(-7, -89);
    g.quadraticCurveTo(-13, -86 + fl * 0.4, -16 - walk * 3, -80 + fl);
    g.lineTo(-13 - walk * 2, -78 + fl);
    g.quadraticCurveTo(-10, -84, -6, -86);
    g.closePath();
    g.fill();
  } else {
    F(o.col || '#ece7dc');
    g.beginPath();
    g.moveTo(-6, -90);
    g.lineTo(9, -90);
    g.lineTo(5, -84);
    g.lineTo(1, -88);
    g.lineTo(-3, -84);
    g.closePath();
    g.fill();
  }
  // head (tilt down when looking at phone)
  g.save();
  g.translate(3, -93);
  g.rotate(
    opt.phone
      ? 0.32 + Math.sin(TT * 1.3 + SEED) * 0.03
      : opt.hold
        ? Math.sin(TT * 3.1 + SEED) * 0.07 - 0.04
        : opt.wave
          ? -0.08 + Math.sin(TT * 4) * 0.04
          : Math.sin(TT * 0.9 + SEED) * 0.025
  );
  g.fillStyle = skin;
  g.fillRect(-3, -2, 5, 5);
  g.beginPath();
  g.arc(0, -9, 10, 0, 7);
  g.fill();
  g.beginPath();
  g.moveTo(9, -11);
  g.lineTo(12, -7);
  g.lineTo(9, -5);
  g.fill();
  const BOB = HS === 'bob' || HS === 'long';
  if (HS === 'pony') {
    g.fillStyle = hair;
    g.save();
    g.translate(-9, -15);
    g.rotate(0.5 + Math.sin(TT * 7) * 0.25 * walk);
    g.beginPath();
    g.moveTo(0, -3);
    g.quadraticCurveTo(-9, 4, -5, 16);
    g.quadraticCurveTo(-1, 8, 3, 2);
    g.closePath();
    g.fill();
    g.restore();
  }
  if (HS === 'bun') {
    g.fillStyle = hair;
    g.beginPath();
    g.arc(-6, -20, 5.5, 0, 7);
    g.fill();
  }
  g.fillStyle = hair;
  if (HS === 'short') {
    const hg = g.createLinearGradient(0, -23, 0, -2);
    hg.addColorStop(0, rgb(lc(shade(hex(o.hair), dark * 0.4), [120, 100, 90], 0.18)));
    hg.addColorStop(1, hair);
    g.fillStyle = hg;
    g.beginPath();
    g.moveTo(-9.6, -2.5);
    g.quadraticCurveTo(-13.4, -12, -8.5, -18.5);
    g.quadraticCurveTo(-2, -24, 5, -21);
    g.quadraticCurveTo(10.5, -18.6, 11.2, -14);
    g.lineTo(10.2, -11.4);
    g.lineTo(8.8, -13.2);
    g.lineTo(7.6, -10.6);
    g.lineTo(6, -12.8);
    g.lineTo(4.2, -10.9);
    g.lineTo(2.8, -13.6);
    g.lineTo(1.4, -12.4);
    g.lineTo(1.1, -6.8);
    g.lineTo(-0.6, -6.6);
    g.lineTo(-2.6, -10.4);
    g.quadraticCurveTo(-6, -7, -6.2, -1.4);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,.25)';
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(-6, -19);
    g.quadraticCurveTo(-1, -16, 2, -12.8);
    g.moveTo(-1, -21.5);
    g.quadraticCurveTo(4, -18, 6.2, -12.6);
    g.moveTo(4, -21);
    g.quadraticCurveTo(8.5, -17.5, 8.9, -13);
    g.moveTo(-10, -14);
    g.quadraticCurveTo(-8, -9, -8.6, -3.5);
    g.stroke();
    g.strokeStyle = `rgba(255,255,255,${0.3 * (1 - dark)})`;
    g.lineWidth = 1.1;
    g.beginPath();
    g.moveTo(-6.5, -19.6);
    g.quadraticCurveTo(-2, -21.4, 2.5, -20.2);
    g.stroke();
  } else {
    g.beginPath();
    g.arc(-1, -11, 10.6, Math.PI * 0.92, Math.PI * 1.98);
    g.lineTo(10, -13);
    g.quadraticCurveTo(3, -12, -1, -8);
    g.lineTo(-11, -1 + (BOB ? 6 : 0));
    g.closePath();
    g.fill();
  }
  if (HS === 'bob') {
    g.beginPath();
    g.ellipse(-7, -5, 7, 9, 0, 0, 7);
    g.fill();
  }
  if (HS !== 'short') {
    g.strokeStyle = 'rgba(0,0,0,.22)';
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(-8, -17);
    g.quadraticCurveTo(-4, -14, -7, -6);
    g.moveTo(-3, -20);
    g.quadraticCurveTo(2, -16, 1, -11);
    g.moveTo(3, -20);
    g.quadraticCurveTo(7, -17, 8, -13);
    g.stroke();
  }
  if (HS !== 'short') {
    g.strokeStyle = `rgba(255,255,255,${0.22 * (1 - dark)})`;
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(-1, -11, 8, Math.PI * 1.25, Math.PI * 1.6);
    g.stroke();
  }
  if (HS === 'long') {
    const hs_ = Math.sin(TT * 5 + SEED) * walk * 2 + Math.sin(TT * 1.7 + SEED) * 0.8;
    g.fillStyle = hair;
    g.beginPath();
    g.moveTo(-11, -12);
    g.quadraticCurveTo(-15 - hs_, 6, -8 - hs_ * 1.3, 14);
    g.lineTo(-2 - hs_, 13);
    g.quadraticCurveTo(-4, 0, 0, -4);
    g.closePath();
    g.fill();
  }
  g.fillStyle = rgb(lc(shade(hex(SK), dark * 0.6), [150, 90, 70], 0.3));
  g.beginPath();
  g.arc(-1, -8, 2.2, 0, 7);
  g.fill();
  {
    const fg = g.createRadialGradient(5, -12, 1, 1, -8, 12);
    fg.addColorStop(0, `rgba(255,240,225,${0.18 * (1 - DK)})`);
    fg.addColorStop(0.6, 'rgba(0,0,0,0)');
    fg.addColorStop(1, 'rgba(60,20,20,.16)');
    g.fillStyle = fg;
    g.beginPath();
    g.arc(0, -9, 10, 0, 7);
    g.fill();
    if (HAPPY && !opt.phone && (TT * 0.7 + SEED) % 2 < 1.4) {
      g.strokeStyle = C('#2a1c18', DK * 0.3);
      g.lineWidth = 0.9;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(6.4, -9.6, 1.2, Math.PI * 1.1, Math.PI * 1.9);
      g.stroke();
    } else {
      g.fillStyle = C('#2a1c18', DK * 0.3);
      g.beginPath();
      g.ellipse(6.4, -10.2, 0.9, Math.max(0.15, 1.3 * BLINK), 0, 0, 7);
      g.fill();
      if (BLINK > 0.8) {
        g.fillStyle = 'rgba(255,255,255,.7)';
        g.beginPath();
        g.arc(6.7, -10.7, 0.3, 0, 7);
        g.fill();
      }
    }
    g.strokeStyle = C(o.hair, DK * 0.3);
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(4.6, -13.2 - HAPPY * 0.5);
    g.quadraticCurveTo(6.4, -14 - HAPPY * 0.7, 8, -13.6 - HAPPY * 0.3);
    g.stroke();
    g.fillStyle = `rgba(225,120,110,${0.28 * (1 - DK * 0.6)})`;
    g.beginPath();
    g.ellipse(5, -6, 2, 1.2, 0, 0, 7);
    g.fill();
    if (TALK > 0.15 || HAPPY) {
      g.fillStyle = 'rgba(110,40,40,.75)';
      g.beginPath();
      g.moveTo(7.4, -4.4);
      g.quadraticCurveTo(8.6, -2.6 - TALK * 1.4 - HAPPY * 0.4, 9.8, -4.6);
      g.closePath();
      g.fill();
    } else {
      g.strokeStyle = 'rgba(90,40,35,.4)';
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(7.9, -4);
      g.quadraticCurveTo(8.8, -3.5, 9.7, -4.1);
      g.stroke();
    }
  }
  if (o.gl) {
    g.strokeStyle = C('#1c1c20', dark * 0.3);
    g.lineWidth = 1.3;
    g.beginPath();
    g.arc(6.2, -10, 3, 0, 7);
    g.moveTo(3.2, -10.5);
    g.lineTo(-2, -11.5);
    g.stroke();
    g.fillStyle = rgb([255, 255, 255], 0.18 * (1 - dark));
    g.beginPath();
    g.arc(6.8, -11, 1, 0, 7);
    g.fill();
  }
  if (o.hat === 'beanie') {
    g.fillStyle = C(o.hatc || '#c9c2b4', dark * 0.6);
    g.beginPath();
    g.arc(-1, -12, 11.4, Math.PI * 1.02, Math.PI * 1.98);
    g.closePath();
    g.fill();
    g.fillStyle = C(o.hatc || '#c9c2b4', dark * 0.6 + 0.14);
    g.beginPath();
    g.roundRect(-13, -15, 24, 5, 2);
    g.fill();
    g.beginPath();
    g.arc(-2, -24, 3, 0, 7);
    g.fill();
  }
  if (o.hat === 'cap') {
    g.fillStyle = C(o.hatc || '#22252c', dark * 0.5);
    g.beginPath();
    g.arc(-1, -12, 11, Math.PI * 1.05, Math.PI * 1.98);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(8, -14);
    g.quadraticCurveTo(16, -14, 19, -11);
    g.lineTo(8, -11);
    g.closePath();
    g.fill();
  }
  g.restore();
  // near arm
  if (opt.phone) {
    const e = seg(4, -80, 0.35, 14);
    const hnd = seg(...e, 2.15, 13);
    stroke2([4, -80], e, hnd, 6.5, coat);
    g.save();
    g.translate(hnd[0] + 1, hnd[1] - 3);
    g.rotate(-0.5);
    F('#111');
    rr(-3, -10, 6.5, 16, 2);
    g.fillStyle = rgb(lc('#cfdcf5', '#f0f5ff', NIGHT));
    g.fillRect(-4.6, -9, 1.8, 14);
    g.restore();
    hand(e, [hnd[0] + 1, hnd[1]], skin);
    if (NIGHT > 0) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      glow(hnd[0] - 4, hnd[1] - 8, 30, [180, 205, 255], 0.4 * NIGHT);
      g.restore();
    }
    opt.hand = hnd;
  } else if (opt.hold) {
    const e = seg(4, -80, 0.5, 14);
    const hnd = seg(...e, 1.7, 13);
    stroke2([4, -80], e, hnd, 6.5, coat);
    hand(e, hnd, skin);
  } else {
    const aa = -A * 0.9 * Math.sin(ph);
    const e = seg(4, -80, aa, 14);
    const hnd = seg(...e, aa + 0.25 + 0.2 * walk, 13);
    stroke2([4, -80], e, hnd, 6.5, coat);
    hand(e, hnd, skin);
  }
  g.restore();
  g.restore();
}

// ===== 地球の内側の面：街・山・川（最後の引きで見える）（2026-12-20） =====
const FACE = (() => {
  let sd = 4242;
  const r = () => {
    sd = (sd * 16807) % 2147483647;
    return (sd - 1) / 2147483646;
  };
  const KS = 6.5,
    RF = R - 150,
    RMAX = (RF * 1.565) / KS,
    GA = 0.38,
    S = 90,
    W = 22,
    ca = Math.cos(GA),
    sa = Math.sin(GA);
  const toW = (u, v) => [u * ca - v * sa, u * sa + v * ca];
  const D = [
    [22, -15, 80],
    [-150, 110, 60],
    [165, 118, 55],
    [-105, -160, 50]
  ];
  const dens = (x, y) =>
    D.reduce((m, d) => Math.max(m, Math.exp(-((x - d[0]) ** 2 + (y - d[1]) ** 2) / (2 * d[2] * d[2]))), 0);
  // 川（ゆるい蛇行）
  const mkRiver = (x0, y0, ang, len, amp, ph) => {
    const P = [];
    const dx = Math.cos(ang),
      dy = Math.sin(ang);
    for (let t = -len; t <= len; t += 6) {
      const o = amp * Math.sin(t / 120 + ph) + amp * 0.3 * Math.sin(t / 47 + ph * 2);
      P.push([x0 + dx * t - dy * o, y0 + dy * t + dx * o]);
    }
    return P;
  };
  const rivers = [{ P: mkRiver(-40, 150, GA + 0.95, 700, 10, 1.3), w: 13 }];
  const segD = (x, y, a, b) => {
    const vx = b[0] - a[0],
      vy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy)));
    return Math.hypot(x - a[0] - vx * t, y - a[1] - vy * t);
  };
  const riverD = (x, y) =>
    rivers.reduce((m, rv) => {
      let d = 1e9;
      for (let i = 1; i < rv.P.length; i++) d = Math.min(d, segD(x, y, rv.P[i - 1], rv.P[i]));
      return Math.min(m, d - rv.w / 2);
    }, 1e9);
  // 山
  const MA = 2.3,
    MR = (RF * 0.92) / KS,
    MC = [Math.sin(MA) * MR, -Math.cos(MA) * MR];
  const inMt = (x, y) => Math.hypot(x - MC[0], y - MC[1]) < 70;
  // 線路
  const RA = GA + Math.PI / 2,
    rdx = Math.cos(RA),
    rdy = Math.sin(RA),
    rail0 = [D[0][0] + 30, D[0][1]];
  const railD = (x, y) => Math.abs((x - rail0[0]) * -rdy + (y - rail0[1]) * rdx);
  const cells = [];
  const SEEDS = [{ x: D[0][0], y: D[0][1], ga: GA, S: 90 }];
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * 6.283 + r() * 0.8,
      dd = (RF / KS) * (0.7 + r() * 0.5);
    SEEDS.push({ x: Math.sin(a) * dd, y: -Math.cos(a) * dd, ga: GA + (r() - 0.5) * 1.2, S: 82 + r() * 16 });
  }
  const wob = (x, y, k) => 14 * Math.sin(x / 50 + k * 1.7) * Math.cos(y / 55 - k);
  const own = (x, y) => {
    let bk = 0,
      bd = 1e9;
    SEEDS.forEach((sd, k) => {
      const d = Math.hypot(x - sd.x, y - sd.y) * (k ? 1 : 0.8) + wob(x, y, k);
      if (d < bd) {
        bd = d;
        bk = k;
      }
    });
    return bk;
  };
  let stadium = 0,
    schools = 0,
    shrines = 0,
    station = 0;
  SEEDS.forEach((sdd, k) => {
    const S = sdd.S,
      c_ = Math.cos(sdd.ga),
      s_ = Math.sin(sdd.ga);
    const N = Math.ceil((RMAX * 2) / S) + 1;
    for (let i = -N; i <= N; i++)
      for (let j = -N; j <= N; j++) {
        const x = sdd.x + i * S * c_ - j * S * s_,
          y = sdd.y + i * S * s_ + j * S * c_;
        const rho = Math.hypot(x, y);
        if (rho > RMAX) continue;
        if (own(x, y) !== k) continue;
        let nc = 0;
        for (const [u, v] of [
          [-0.5, -0.5],
          [0.5, -0.5],
          [0.5, 0.5],
          [-0.5, 0.5]
        ]) {
          const px = x + u * S * c_ - v * S * s_,
            py = y + u * S * s_ + v * S * c_;
          if (own(px, py) === k) nc++;
        }
        if (nc < 3) continue;
        const c = { k, i, j, x, y, ga: sdd.ga, S, main: [((i % 5) + 5) % 5 === 0, ((j % 5) + 5) % 5 === 0] };
        const rd = riverD(x, y);
        if (inMt(x, y)) {
          c.t = 'mt';
          cells.push(c);
          continue;
        }
        if (rd < 10) {
          c.t = 'water';
          cells.push(c);
          continue;
        }
        if (railD(x, y) < 9) {
          c.t = 'rail';
          if (!station && Math.hypot(x - D[0][0], y - D[0][1]) < 90) {
            c.t = 'station';
            station = 1;
          }
          cells.push(c);
          continue;
        }
        const d = dens(x, y),
          q = r();
        if (rd < S * 0.5) c.t = q < 0.12 ? 'park' : q < 0.4 ? 'aparto' : 'houses';
        else if (!stadium && d < 0.3 && d > 0.1 && rho < RF * 0.9 && q < 0.2) {
          c.t = 'stadium';
          stadium = 1;
        } else if (d > 0.62) c.t = q < 0.45 ? 'tower' : q < 0.75 ? 'office' : q < 0.97 ? 'shop' : 'plaza';
        else if (d > 0.3)
          c.t =
            q < 0.32
              ? 'apart'
              : q < 0.58
                ? 'shop'
                : q < 0.72
                  ? 'office'
                  : q < 0.8
                    ? 'aparto'
                    : q < 0.86
                      ? 'warehouse'
                      : q < 0.91
                        ? 'gas'
                        : q < 0.95
                          ? 'temple'
                          : 'parking';
        else if (d < 0.03 && q < 0.1) c.t = 'field';
        else {
          if (schools < 6 && q < 0.04) {
            c.t = 'school';
            schools++;
          } else if (shrines < 3 && q < 0.07) {
            c.t = 'shrine';
            shrines++;
          } else
            c.t =
              q < 0.05
                ? 'temple'
                : q < 0.08
                  ? 'gas'
                  : q < 0.11
                    ? 'sento'
                    : q < 0.13
                      ? 'park'
                      : q < 0.27
                        ? 'aparto'
                        : q < 0.38
                          ? 'apart'
                          : q < 0.43
                            ? 'shop'
                            : 'houses';
        }
        if (
          ['tower', 'office', 'apart'].includes(c.t) &&
          Math.hypot(x, y) > RMAX * 0.3 &&
          (railD(x, y) < S * 1.15 || Math.hypot(x, y) > RMAX * 0.72)
        )
          c.t = railD(x, y) < S * 1.15 ? 'shop' : 'aparto';
        c.seed = (r() * 1e6) | 0;
        cells.push(c);
      }
  });
  for (const tt of ['temple', 'gas', 'shrine']) {
    if (!cells.some(c => c.t === tt)) {
      const hc = cells.filter(c => c.t === 'houses' && Math.hypot(c.x, c.y) < RMAX * 0.7);
      if (hc.length) hc[(tt.length * 3) % hc.length].t = tt;
    }
  }
  // すき間の緑（区画に入らない所）
  const inCell = (x, y) =>
    cells.some(c => {
      if (c.t === 'water') return false;
      const dx = x - c.x,
        dy = y - c.y,
        cc = Math.cos(c.ga),
        ss = Math.sin(c.ga);
      return Math.abs(dx * cc + dy * ss) < c.S / 2 && Math.abs(-dx * ss + dy * cc) < c.S / 2;
    });
  const GS = 34,
    ca0 = Math.cos(GA + 0.25),
    sa0 = Math.sin(GA + 0.25),
    gp = (a, b) => [a * GS * ca0 - b * GS * sa0, a * GS * sa0 + b * GS * ca0];
  const NG = Math.ceil(RMAX / GS) + 1;
  const fr = new Set();
  const fok = (x, y) =>
    Math.hypot(x, y) < RMAX * 0.96 && !inCell(x, y) && riverD(x, y) > 13 && !inMt(x, y) && railD(x, y) > 15;
  for (let a = -NG; a <= NG; a++)
    for (let b = -NG; b <= NG; b++) {
      const [x, y] = gp(a, b);
      if (fok(x, y)) fr.add(a + ':' + b);
    }
  const LA = new Map(),
    LS = [];
  const lk = (a, b) => a + ':' + b;
  for (let a = -NG; a <= NG; a++)
    for (let b = -NG; b <= NG; b++) {
      if (!fr.has(lk(a, b))) continue;
      for (const [da, db] of [
        [1, 0],
        [0, 1]
      ]) {
        if (da && b % 2) continue;
        if (db && a % 2) continue;
        const a2 = a + da,
          b2 = b + db;
        if (!fr.has(lk(a2, b2))) continue;
        const m = gp(a + da * 0.5, b + db * 0.5);
        if (!fok(...m)) continue;
        const P = gp(a, b),
          Q = gp(a2, b2);
        LS.push([P[0], P[1], Q[0], Q[1]]);
        (LA.get(lk(a, b)) || LA.set(lk(a, b), []).get(lk(a, b))).push(lk(a2, b2));
        (LA.get(lk(a2, b2)) || LA.set(lk(a2, b2), []).get(lk(a2, b2))).push(lk(a, b));
      }
    }
  const onLane = (x, y) => {
    const u = (x * ca0 + y * sa0) / GS,
      v = (-x * sa0 + y * ca0) / GS;
    for (const [p, q] of [
      [Math.floor(u), Math.floor(v)],
      [Math.ceil(u), Math.floor(v)],
      [Math.floor(u), Math.ceil(v)],
      [Math.ceil(u), Math.ceil(v)]
    ]) {
      const N = LA.get(lk(p, q));
      if (!N) continue;
      for (const k2 of N) {
        const [p2, q2] = k2.split(':').map(Number);
        const A = gp(p, q),
          B = gp(p2, q2);
        const ex = B[0] - A[0],
          ey = B[1] - A[1],
          t = Math.max(0, Math.min(1, ((x - A[0]) * ex + (y - A[1]) * ey) / (ex * ex + ey * ey)));
        if (Math.hypot(x - A[0] - ex * t, y - A[1] - ey * t) < 15) return true;
      }
    }
    return false;
  };
  const gaps = [],
    hashG = new Map();
  const hk = (x, y) => ((x / 30) | 0) + ',' + ((y / 30) | 0);
  const near2 = (x, y) => {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const L2 = hashG.get(((x / 30) | 0) + i + ',' + (((y / 30) | 0) + j));
        if (L2 && L2.some(o => Math.hypot(o.x - x, o.y - y) < 17)) return true;
      }
    return false;
  };
  for (let k = 0; k < 32000; k++) {
    const a = r() * 6.283,
      dd = Math.sqrt(r()) * RMAX * 0.99,
      x = Math.sin(a) * dd,
      y = -Math.cos(a) * dd;
    if (riverD(x, y) < 9 || inMt(x, y) || railD(x, y) < 14 || inCell(x, y) || near2(x, y) || onLane(x, y)) continue;
    const ga = SEEDS[own(x, y)].ga;
    const o = {
      x,
      y,
      ga,
      kind: r() < 0.8 ? 'h' : r() < 0.7 ? 'a' : 't',
      s: 0.7 + r() * 0.6,
      c: r() < 0.15 ? '#b58aa0' : '#3f6a45'
    };
    gaps.push(o);
    const kk = hk(x, y);
    (hashG.get(kk) || hashG.set(kk, []).get(kk)).push(o);
  }
  const mts = [];
  for (let k = 0; k < 11; k++) {
    const a = r() * 6.283,
      dd = Math.sqrt(r()) * 42;
    mts.push({
      x: MC[0] + Math.cos(a) * dd,
      y: MC[1] + Math.sin(a) * dd,
      b: 26 + r() * 16,
      h: 45 + r() * 40,
      snow: r() < 0.8
    });
  }
  const LK = new Set(
    cells.filter(c => c.t !== 'water' && c.t !== 'mt' && c.t !== 'field').map(c => c.k + ':' + c.i + ':' + c.j)
  );
  const cars = [];
  {
    const TT = new Map(cells.map(c => [c.k + ':' + c.i + ':' + c.j, c.t]));
    const TALL = new Set([
      'tower',
      'office',
      'apart',
      'mt',
      'park',
      'water',
      'rail',
      'shrine',
      'field',
      'wild',
      'temple',
      'stadium'
    ]);

    const COLS = ['#c9ccd2', '#8a2f2f', '#2f4a7a', '#e8e8e8', '#3a3a3a', '#d8b04a', '#5a7a5a', '#c8c8c0'];
    const blk = cells.filter(
      c => LK.has(c.k + ':' + c.i + ':' + c.j) && !TALL.has(c.t) && Math.hypot(c.x, c.y) < RMAX * 0.97
    );
    blk.forEach(c => {
      const S2 = (c.S || S) / 2 - 5,
        c2 = Math.cos(c.ga),
        s2 = Math.sin(c.ga);
      const cn = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1]
      ].map(([a, b]) => [c.x + a * S2 * c2 - b * S2 * s2, c.y + a * S2 * s2 + b * S2 * c2]);
      const nC = 1 + (r() < 0.5 ? 1 : 0);
      for (let m = 0; m < nC; m++) {
        let rt = [...cn, cn[0]];
        if (r() < 0.5) rt = rt.reverse();
        cars.push({ route: rt, cyc: 1, ph: r() * 4, sp: 0.22 + r() * 0.12, col: COLS[(r() * 8) | 0] });
      }
    });
    const LK2 = [...LA.keys()];
    for (let n = 0; n < 300 && LK2.length && cars.filter(c => c.sm).length < 12; n++) {
      let key = LK2[(r() * LK2.length) | 0];
      const route = [key];
      let prev = null;
      for (let s2 = 0; s2 < 30; s2++) {
        let N = LA.get(key) || [];
        if (prev && N.length > 1) N = N.filter(q => q !== prev);
        if (!N.length) break;
        const q = N[(r() * N.length) | 0];
        prev = key;
        key = q;
        route.push(key);
      }
      if (route.length < 4) continue;
      cars.push({
        route: route.map(q => gp(...q.split(':').map(Number))),
        ph: r() * route.length,
        sp: 0.7 + r() * 0.3,
        col: COLS[(r() * 8) | 0],
        sm: 1
      });
    }
  }
  return { KS, RF, GA, S, W, ca, sa, cells, rivers, mts, D, rail0, rdx, rdy, toW, gaps, cars, LK, SEEDS, LS };
})();
function buildFace() {
  if (!FACE.cv) {
    const SZ = 3072,
      SZG = 2304,
      RR = R - 118,
      k = SZ / (2 * RR),
      kg = SZG / (2 * RR);
    const c = document.createElement('canvas');
    c.width = c.height = SZ;
    const cg = document.createElement('canvas');
    cg.width = cg.height = SZG;
    const og = g,
      oT = TH,
      oC = CY,
      oN = NIGHT;
    g = cg.getContext('2d');
    g.setTransform(kg, 0, 0, kg, SZG / 2 - CX * kg, SZG / 2 - CY0 * kg);
    TH = 0;
    CY = CY0;
    NIGHT = 1;
    FACE._rec = [];
    FACE._swap = () => {
      g = c.getContext('2d');
      g.setTransform(k, 0, 0, k, SZ / 2 - CX * k, SZ / 2 - CY0 * k);
      g.save();
      g.beginPath();
      g.arc(CX, CY0, R - 121, 0, 7);
      g.clip();
    };
    try {
      drawFace0();
    } finally {
      FACE.wins = FACE._rec;
      FACE._rec = null;
      FACE._swap = null;
      g = og;
      TH = oT;
      CY = oC;
      NIGHT = oN;
    }
    FACE.cv = c;
    FACE.cg = cg;
    FACE.RR = RR;
  }
}
function drawFace(dark, al) {
  buildFace();
  g.save();
  g.globalAlpha = al;
  g.translate(CX, CY);
  g.rotate(-TH);
  g.drawImage(FACE.cg, -FACE.RR, -FACE.RR, 2 * FACE.RR, 2 * FACE.RR);
  g.translate(-CX, -CY);
  faceCars();
  g.translate(CX, CY);
  g.drawImage(FACE.cv, -FACE.RR, -FACE.RR, 2 * FACE.RR, 2 * FACE.RR);
  if (FACE.wins) {
    const W2 = FACE.wins;
    for (let i = 0; i < W2.length; i++) {
      const w = W2[i];
      const ph = Math.sin(AT * 0.45 + i * 2.399) + Math.sin(AT * 0.23 + i * 1.13);
      if (ph < 1.35) continue;
      const on = !w[3];
      const q = w[2];
      g.fillStyle = on ? rgb(w[4], 0.95) : 'rgba(52,64,86,.95)';
      g.fillRect(w[0] - 2.6 * q, w[1] - 3 * q, 5.2 * q, 6 * q);
    }
  }
  g.restore();
}
function faceCars() {
  const F = FACE,
    KK = F.KS,
    RF = F.RF;
  const RMAXF = () => (RF * 1.565) / KK;
  const pr = (x, y, z = 0) => {
    x *= KK;
    y *= KK;
    z *= KK;
    const rho = Math.hypot(x, y) || 1e-6,
      th = rho / RF,
      f = (RF * Math.sin(th)) / rho,
      l = (z * Math.sin(th)) / rho;
    return [CX + x * f + x * l, CY + y * f + y * l];
  };
  for (const c of F.cars) {
    const R2 = c.route,
      L = R2.length - 1;
    let d = c.cyc ? (c.ph + c.sp * AT) % L : (c.ph + c.sp * AT) % (2 * L);
    let rev = false;
    if (!c.cyc && d > L) {
      d = 2 * L - d;
      rev = true;
    }
    const ix = Math.min(L - 1, Math.floor(d)),
      f = d - ix;
    const A = R2[ix],
      B1 = R2[ix + 1];
    const X = A[0] + (B1[0] - A[0]) * f,
      Y = A[1] + (B1[1] - A[1]) * f;
    const dv = (P, Q) => {
      const l = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1;
      return [(Q[0] - P[0]) / l, (Q[1] - P[1]) / l];
    };
    let v = dv(A, B1);
    if (f < 0.25 && (ix > 0 || c.cyc)) {
      const w = dv(R2[ix > 0 ? ix - 1 : L - 1], A),
        t = 0.5 + f * 2;
      v = [w[0] * (1 - t) + v[0] * t, w[1] * (1 - t) + v[1] * t];
    } else if (f > 0.75 && (ix < L - 1 || c.cyc)) {
      const w = dv(B1, R2[ix < L - 1 ? ix + 2 : 1]),
        t = (f - 0.75) * 2;
      v = [v[0] * (1 - t) + w[0] * t, v[1] * (1 - t) + w[1] * t];
    }
    if (rev) v = [-v[0], -v[1]];
    if (Math.hypot(X, Y) * KK > RF * 1.5) continue;
    const vl = Math.hypot(v[0], v[1]) || 1;
    const sc = c.sm ? 0.72 : 1;
    const fx = (v[0] / vl) * sc,
      fy = (v[1] / vl) * sc,
      nx = -fy,
      ny = fx;
    const Q = (a, b, z) => pr(X + fx * a + nx * b, Y + fy * a + ny * b, z);
    const B = [Q(10, 4.3, 2), Q(10, -4.3, 2), Q(-10, -4.3, 2), Q(-10, 4.3, 2)],
      T = [Q(4, 3.4, 5), Q(4, -3.4, 5), Q(-5.5, -3.4, 5), Q(-5.5, 3.4, 5)];
    const fp = (P, cl) => {
      g.fillStyle = cl;
      g.beginPath();
      P.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.closePath();
      g.fill();
    };
    const base = rgb(lc(c.col, '#0b1026', 0.38));
    fp([Q(12, 5.5, 0), Q(12, -5.5, 0), Q(-12, -5.5, 0), Q(-12, 5.5, 0)], 'rgba(5,6,10,.45)');
    fp(B, base);
    fp(T, rgb(lc(c.col, '#0b1026', 0.62)));
    g.save();
    g.globalCompositeOperation = 'lighter';
    const h1 = Q(11.5, 2.8, 2),
      h2 = Q(11.5, -2.8, 2),
      bm = Q(34, 0, 0);
    g.fillStyle = 'rgba(255,240,200,.16)';
    g.beginPath();
    g.moveTo(...h1);
    g.lineTo(...Q(40, 9, 0));
    g.lineTo(...Q(40, -9, 0));
    g.lineTo(...h2);
    g.closePath();
    g.fill();
    g.restore();
    for (const sg of [-1, 1]) {
      const a = Q(11.5, sg * 3, 2),
        b = Q(-11.5, sg * 3, 2);
      g.fillStyle = '#fffbe8';
      g.beginPath();
      g.arc(a[0], a[1], 4.5, 0, 7);
      g.fill();
      g.fillStyle = '#ff4636';
      g.beginPath();
      g.arc(b[0], b[1], 4, 0, 7);
      g.fill();
    }
  }
  for (const [tr, dirT, off0] of [
    [0, 1, 3.6],
    [1, -1, -3.6]
  ]) {
    const span = 2 * RMAXF() + 400;
    const head = ((AT * 38 + tr * 260) % span) - span / 2;
    for (let m = 0; m < 5; m++) {
      const u = (head - dirT * m * 29) * dirT;
      const cx0 = F.rail0[0] + F.rdx * u - F.rdy * off0,
        cy0 = F.rail0[1] + F.rdy * u + F.rdx * off0;
      if (Math.hypot(cx0, cy0) * KK > RF * 1.4) continue;
      const fx = F.rdx * dirT,
        fy = F.rdy * dirT,
        nx = -fy,
        ny = fx;
      const Q = (a, b, z) => pr(cx0 + fx * a + nx * b, cy0 + fy * a + ny * b, z);
      const fp = (P, cl) => {
        g.fillStyle = cl;
        g.beginPath();
        P.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
        g.closePath();
        g.fill();
      };
      fp([Q(13.5, 4.6, 0), Q(13.5, -4.6, 0), Q(-13.5, -4.6, 0), Q(-13.5, 4.6, 0)], 'rgba(4,5,9,.45)');
      fp([Q(13, 3.8, 1), Q(13, -3.8, 1), Q(-13, -3.8, 1), Q(-13, 3.8, 1)], '#5d636e');
      const T = [Q(13, 3.8, 7), Q(13, -3.8, 7), Q(-13, -3.8, 7), Q(-13, 3.8, 7)];
      fp(T, '#9aa1ab');
      fp([Q(12, 1.4, 7.2), Q(12, -1.4, 7.2), Q(-12, -1.4, 7.2), Q(-12, 1.4, 7.2)], '#7e8590');
      g.save();
      g.globalCompositeOperation = 'lighter';
      for (const sg of [-1, 1]) {
        const a = Q(12, sg * 3.9, 4),
          b = Q(-12, sg * 3.9, 4);
        g.strokeStyle = 'rgba(255,226,160,.85)';
        g.lineWidth = 2.4;
        g.beginPath();
        g.moveTo(...a);
        g.lineTo(...b);
        g.stroke();
      }
      if (m === 0) {
        const h = Q(13, 0, 3);
        g.fillStyle = 'rgba(255,245,210,.22)';
        g.beginPath();
        g.moveTo(...Q(13, 2.5, 1));
        g.lineTo(...Q(44, 9, 0));
        g.lineTo(...Q(44, -9, 0));
        g.lineTo(...Q(13, -2.5, 1));
        g.closePath();
        g.fill();
        g.fillStyle = '#fffbe8';
        g.beginPath();
        g.arc(h[0], h[1], 4, 0, 7);
        g.fill();
      }
      g.restore();
    }
  }
}
function drawFace0() {
  const F = FACE,
    { RF, W } = F;
  const KK = F.KS || 4;
  let S = F.S,
    ca = F.ca,
    sa = F.sa;
  const setC = c => {
    S = c.S || F.S;
    GA0 = c.ga ?? F.GA;
    ca = Math.cos(GA0);
    sa = Math.sin(GA0);
  };
  let sd = 99;
  const r = () => {
    sd = (sd * 16807) % 2147483647;
    return (sd - 1) / 2147483646;
  };
  const hm = th => {
    const t = Math.max(0, Math.min(1, (th - 1.0) / 0.56));
    return 1 + 0.4 * t * t * (3 - 2 * t);
  };
  const pr = (x, y, z = 0) => {
    x *= KK;
    y *= KK;
    z *= KK;
    const rho = Math.hypot(x, y) || 1e-6,
      th = rho / RF,
      f = (RF * Math.sin(th)) / rho,
      l = (z * hm(th) * Math.sin(th)) / rho;
    return [CX + x * f + x * l, CY + y * f + y * l];
  };
  const col = (h, k = 0.55) => rgb(lc(h, '#0b1026', k * 0.82));
  const poly = (pts, fill) => {
    g.fillStyle = fill;
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.closePath();
    g.fill();
  };
  const rect = (cx, cy, hu, hv, rot = 0) => {
    const c = Math.cos(GA0 + rot),
      s = Math.sin(GA0 + rot);
    return [
      [-hu, -hv],
      [hu, -hv],
      [hu, hv],
      [-hu, hv]
    ].map(([u, v]) => [cx + u * c - v * s, cy + u * s + v * c]);
  };
  let GA0 = F.GA;
  const L = t => (g.globalCompositeOperation = t);
  const NZ = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const x = c.getContext('2d');
    const id = x.createImageData(96, 96);
    for (let i = 0; i < id.data.length; i += 4) {
      const v = (Math.random() * 255) | 0;
      id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
      id.data[i + 3] = Math.random() < 0.5 ? 14 : 0;
    }
    x.putImageData(id, 0, 0);
    return g.createPattern(c, 'repeat');
  })();
  const noise = P => {
    g.save();
    g.fillStyle = NZ;
    g.beginPath();
    P.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.closePath();
    g.fill();
    g.restore();
  };
  const glw = (x, y, rad, c, a) => {
    L('lighter');
    glow(x, y, rad * KK * 0.5, c, a * 0.75);
    L('source-over');
  };
  const WIN = [
    [255, 214, 140],
    [255, 226, 170],
    [255, 240, 210],
    [200, 225, 255],
    [255, 196, 120]
  ];
  // 箱（壁は中心側だけ・窓・屋上）
  const box = (B, z0, z1, wall, roof, o = {}) => {
    const b = B.map(p => pr(p[0], p[1], z0)),
      t = B.map(p => pr(p[0], p[1], z1));
    if (t.some(p => Math.hypot(p[0] - CX, p[1] - CY) > R - 128)) return t;
    const ar = b.reduce((s, p, i) => {
      const q = b[(i + 1) % 4];
      return s + p[0] * q[1] - q[0] * p[1];
    }, 0);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const ex = b[j][0] - b[i][0],
        ey = b[j][1] - b[i][1];
      let nx = ey,
        ny = -ex;
      if (ar < 0) {
        nx = -nx;
        ny = -ny;
      }
      const mx = (b[i][0] + b[j][0]) / 2 - CX,
        my = (b[i][1] + b[j][1]) / 2 - CY;
      if (nx * mx + ny * my >= 0) continue;
      const lit = 0.75 + 0.25 * ((-nx * 0.6 - ny * 0.8) / (Math.hypot(nx, ny) || 1));
      poly([b[i], b[j], t[j], t[i]], col(wall, 0.62 - 0.18 * lit));
      const len = Math.hypot(B[j][0] - B[i][0], B[j][1] - B[i][1]),
        rows = Math.floor((z1 - z0) / (((o.fl || 17) * 2.8) / KK)),
        cols = Math.floor(len / (((o.wd || 13) * 3.4) / KK));
      for (let a = 0; a < rows; a++)
        for (let k = 0; k < cols; k++) {
          const on = r() <= Math.min(0.7, o.lit ?? 0.55);
          const u = (k + 0.5) / cols,
            v = (a + 0.45) / rows;
          const x0 = b[i][0] + (b[j][0] - b[i][0]) * u,
            y0 = b[i][1] + (b[j][1] - b[i][1]) * u,
            x1 = t[i][0] + (t[j][0] - t[i][0]) * u,
            y1 = t[i][1] + (t[j][1] - t[i][1]) * u;
          const wx = x0 + (x1 - x0) * v,
            wy = y0 + (y1 - y0) * v;
          const c = WIN[(r() * WIN.length) | 0];
          const ws = hm(Math.hypot(B[i][0], B[i][1]) / RF);
          {
            const q = ws * 2.5;
            g.fillStyle = 'rgba(20,22,30,.55)';
            g.fillRect(wx - 3.2 * q, wy - 3.6 * q, 6.4 * q, 7.2 * q);
            g.fillStyle = on ? rgb(c, 0.8 + 0.2 * r()) : 'rgba(52,64,86,.85)';
            g.fillRect(wx - 2.6 * q, wy - 3 * q, 5.2 * q, 6 * q);
            if (FACE._rec && Math.abs((wx * 13.1 + wy * 7.3) | 0) % 9 === 0)
              FACE._rec.push([wx - CX, wy - CY0, q, on ? 1 : 0, c]);
            if (on && r() < 0.5) {
              g.fillStyle = 'rgba(255,255,255,.25)';
              g.fillRect(wx - 2.6 * q, wy - 3 * q, 5.2 * q, 1.4 * q);
            }
          }
        }
      if (rows > 2 && !o.noBal) {
        g.strokeStyle = 'rgba(255,255,255,.10)';
        g.lineWidth = 2;
        for (let a = 1; a < rows; a++) {
          const v = a / rows;
          g.beginPath();
          g.moveTo(b[i][0] + (t[i][0] - b[i][0]) * v, b[i][1] + (t[i][1] - b[i][1]) * v);
          g.lineTo(b[j][0] + (t[j][0] - b[j][0]) * v, b[j][1] + (t[j][1] - b[j][1]) * v);
          g.stroke();
        }
      }
      if (o.shop) {
        const c = [
          [255, 90, 140],
          [90, 220, 255],
          [255, 200, 90],
          [160, 255, 170]
        ][(r() * 4) | 0];
        const p0 = [b[i][0] + (t[i][0] - b[i][0]) * 0.05, b[i][1] + (t[i][1] - b[i][1]) * 0.05],
          p1 = [b[j][0] + (t[j][0] - b[j][0]) * 0.05, b[j][1] + (t[j][1] - b[j][1]) * 0.05],
          p2 = [b[j][0] + (t[j][0] - b[j][0]) * 0.2, b[j][1] + (t[j][1] - b[j][1]) * 0.2],
          p3 = [b[i][0] + (t[i][0] - b[i][0]) * 0.2, b[i][1] + (t[i][1] - b[i][1]) * 0.2];
        poly([p0, p1, p2, p3], rgb(c, 0.85));
        glw((p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2, 40, c, 0.35);
      }
    }
    poly(t, col(roof, 0.5));
    g.strokeStyle = 'rgba(255,255,255,.16)';
    g.lineWidth = 3;
    g.beginPath();
    t.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.closePath();
    g.stroke();
    if (z1 - z0 > 25 && !o.noBal) {
      const cx0 = t.reduce((a, p) => a + p[0], 0) / 4,
        cy0 = t.reduce((a, p) => a + p[1], 0) / 4;
      const In = t.map(p => [cx0 + (p[0] - cx0) * 0.86, cy0 + (p[1] - cy0) * 0.86]);
      poly(In, col(roof, 0.62));
      g.strokeStyle = 'rgba(0,0,0,.18)';
      g.lineWidth = 1.5;
      const nl = 3 + ((r() * 3) | 0);
      for (let k = 1; k < nl; k++) {
        const v = k / nl;
        g.beginPath();
        g.moveTo(In[0][0] + (In[3][0] - In[0][0]) * v, In[0][1] + (In[3][1] - In[0][1]) * v);
        g.lineTo(In[1][0] + (In[2][0] - In[1][0]) * v, In[1][1] + (In[2][1] - In[1][1]) * v);
        g.stroke();
      }
    }
    return t;
  };
  const roofStuff = (cx, cy, hu, hv, z) => {
    if (r() < 0.22) {
      const c2 = [
        [255, 90, 140],
        [90, 220, 255],
        [255, 210, 90],
        [170, 255, 150]
      ][(r() * 4) | 0];
      const B = rect(cx, cy, hu * 0.7, 2.5, 0);
      const t = box(B, z, z + 9, '#2a2a30', '#2a2a30', { lit: 0, noBal: 1 });
      const b0 = B.map(p => pr(p[0], p[1], z + 2));
      poly([b0[0], b0[1], t[1], t[0]], rgb(c2, 0.85));
      glw((t[0][0] + b0[1][0]) / 2, (t[0][1] + b0[1][1]) / 2, 40, c2, 0.45);
    }
    {
      const q = r();
      if (q < 0.3) {
        const G = rect(cx - hu * 0.25 * ca, cy - hu * 0.25 * sa, hu * 0.4, hv * 0.6).map(p => pr(p[0], p[1], z + 0.5));
        poly(G, col('#4a6a40', 0.45));
        for (let k = 0; k < 6; k++) {
          const u = (r() - 0.5) * hu * 0.6,
            v = (r() - 0.5) * hv * 1.0;
          const q2 = pr(cx - hu * 0.25 * ca + u * ca - v * sa, cy - hu * 0.25 * sa + u * sa + v * ca, z + 2);
          g.fillStyle = col(['#3f6a45', '#55804a'][k % 2], 0.5);
          g.beginPath();
          g.arc(q2[0], q2[1], (3 + r() * 3) * KK, 0, 7);
          g.fill();
        }
      } else if (q < 0.55) {
        const P = rect(cx + hu * 0.2 * ca, cy + hu * 0.2 * sa, hu * 0.45, hv * 0.55).map(p => pr(p[0], p[1], z + 1));
        poly(P, 'rgba(30,45,80,.9)');
        g.strokeStyle = 'rgba(140,170,220,.35)';
        g.lineWidth = 1;
        for (let k = 1; k < 6; k++) {
          const v = k / 6;
          g.beginPath();
          g.moveTo(P[0][0] + (P[3][0] - P[0][0]) * v, P[0][1] + (P[3][1] - P[0][1]) * v);
          g.lineTo(P[1][0] + (P[2][0] - P[1][0]) * v, P[1][1] + (P[2][1] - P[1][1]) * v);
          g.stroke();
        }
      }
    }
    const n = 2 + ((r() * 4) | 0);
    for (let k = 0; k < n; k++) {
      const ux = (r() - 0.5) * hu * 1.2,
        vy = (r() - 0.5) * hv * 1.2;
      const R2 = rect(cx + ux * ca - vy * sa, cy + ux * sa + vy * ca, 4 + r() * 5, 3 + r() * 4, 0);
      box(R2, z, z + 5, '#9aa0a8', '#b8bec6', { lit: 0 });
    }
    if (r() < 0.4) {
      const p = pr(cx, cy, z + 8);
      g.fillStyle = col('#c9ccd2', 0.45);
      g.beginPath();
      g.arc(p[0], p[1], 7 * KK, 0, 7);
      g.fill();
    }
  };
  const house = (cx, cy, hu, hv, rot) => {
    const B = rect(cx, cy, hu, hv, rot),
      hw = 12 + r() * 4,
      rh = hw + 6 + r() * 3;
    if (
      B.some(p => {
        const q = pr(p[0], p[1], rh);
        return Math.hypot(q[0] - CX, q[1] - CY) > R - 128;
      })
    )
      return;
    const wall = ['#e9e2d4', '#d8cfbd', '#e3d8c6', '#cfd6dc', '#efe6d6'][(r() * 5) | 0],
      roofc = ['#8b4a3c', '#4f5e6e', '#6e5a4a', '#3f4b58', '#9a6b4e', '#5a6a5a', '#7b3f3f'][(r() * 7) | 0];
    box(B, 0, hw, wall, roofc, { lit: 0.35, fl: 14, wd: 10 });
    const long = hu >= hv;
    const m1 = long
        ? [(B[0][0] + B[3][0]) / 2, (B[0][1] + B[3][1]) / 2]
        : [(B[0][0] + B[1][0]) / 2, (B[0][1] + B[1][1]) / 2],
      m2 = long
        ? [(B[1][0] + B[2][0]) / 2, (B[1][1] + B[2][1]) / 2]
        : [(B[3][0] + B[2][0]) / 2, (B[3][1] + B[2][1]) / 2];
    const T = B.map(p => pr(p[0], p[1], hw)),
      r1 = pr(m1[0], m1[1], rh),
      r2 = pr(m2[0], m2[1], rh);
    const fa = long
      ? [
          [T[0], T[1], r2, r1],
          [T[3], T[2], r2, r1]
        ]
      : [
          [T[0], T[3], r2, r1],
          [T[1], T[2], r2, r1]
        ];
    const ex = f => {
      const cx0 = (f[0][0] + f[1][0] + f[2][0] + f[3][0]) / 4,
        cy0 = (f[0][1] + f[1][1] + f[2][1] + f[3][1]) / 4;
      return f.map((p, k) =>
        k < 2
          ? [p[0] + (p[0] - cx0) * 0.14, p[1] + (p[1] - cy0) * 0.14]
          : [p[0] + (p[0] - f[k ^ 1][0]) * 0.08, p[1] + (p[1] - f[k ^ 1][1]) * 0.08]
      );
    };
    fa.forEach((f0, i) => {
      const f = ex(f0);
      const nx = (f[0][0] + f[1][0]) / 2 - (r1[0] + r2[0]) / 2,
        ny = (f[0][1] + f[1][1]) / 2 - (r1[1] + r2[1]) / 2;
      const lit = (-nx * 0.6 - ny * 0.8) / (Math.hypot(nx, ny) || 1);
      const c0 = lc(roofc, '#0b1026', 0.41);
      const cc = lit > 0 ? lc(c0, [255, 240, 220], 0.14 * lit) : lc(c0, [0, 0, 8], -0.4 * lit);
      g.fillStyle = 'rgba(0,0,0,.35)';
      g.beginPath();
      f.forEach((p, k) => (k ? g.lineTo(p[0] + 1.5, p[1] + 2) : g.moveTo(p[0] + 1.5, p[1] + 2)));
      g.closePath();
      g.fill();
      poly(f, rgb(cc));
      g.strokeStyle = rgb(lc(cc, [0, 0, 0], 0.35), 0.7);
      g.lineWidth = 1.2;
      for (let k = 1; k < 5; k++) {
        const v = k / 5;
        g.beginPath();
        g.moveTo(f[0][0] + (f[3][0] - f[0][0]) * v, f[0][1] + (f[3][1] - f[0][1]) * v);
        g.lineTo(f[1][0] + (f[2][0] - f[1][0]) * v, f[1][1] + (f[2][1] - f[1][1]) * v);
        g.stroke();
      }
    });
    g.strokeStyle = 'rgba(230,225,215,.55)';
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(...r1);
    g.lineTo(...r2);
    g.stroke();
  };
  const TSP = new Map();
  const treeSprite = (c, v) => {
    const key = c + v;
    if (TSP.has(key)) return TSP.get(key);
    const N = 160,
      cv2 = document.createElement('canvas');
    cv2.width = cv2.height = N;
    const q = cv2.getContext('2d');
    let z = (v + 1) * 7919 + c.length * 131;
    const rn = () => (z = (z * 16807) % 2147483647) / 2147483647;
    const base = lc(c, '#0b1026', 0.5),
      hi = lc(lc(c, '#0b1026', 0.2), '#e8eec8', 0.22),
      dk = lc(c, '#03060c', 0.72),
      mid = lc(c, '#0b1026', 0.25);
    const lobes = [];
    const nl = 6 + ((rn() * 4) | 0);
    for (let k = 0; k < nl; k++) {
      const a = (k / nl) * 6.283 + rn() * 0.6,
        d = k === 0 ? 0 : N * (0.13 + rn() * 0.12);
      lobes.push([N / 2 + Math.cos(a) * d, N / 2 + Math.sin(a) * d, N * (0.15 + rn() * 0.09)]);
    }
    // 内側の暗い土台（枝のすき間の影）
    lobes.forEach(([x, y, rr]) => {
      q.fillStyle = rgb(dk);
      q.beginPath();
      q.arc(x, y, rr * 0.95, 0, 7);
      q.fill();
    });
    // 葉を一枚ずつ重ねる（光は左上から）
    for (let k = 0; k < 1900; k++) {
      const L2 = lobes[(rn() * lobes.length) | 0];
      const a = rn() * 6.283,
        d = Math.sqrt(rn()) * L2[2] * 1.08;
      const x = L2[0] + Math.cos(a) * d,
        y = L2[1] + Math.sin(a) * d;
      const nx = (x - L2[0]) / L2[2],
        ny = (y - L2[1]) / L2[2];
      const sh = Math.max(0, Math.min(1, 0.55 - (nx * 0.6 + ny * 0.75) * 0.55 + (rn() - 0.5) * 0.35));
      const gx = (x - N / 2) / (N * 0.4),
        gy = (y - N / 2) / (N * 0.4);
      const sh2 = Math.max(0, Math.min(1, sh * 0.75 + (0.5 - (gx * 0.5 + gy * 0.6) * 0.4) * 0.25));
      const col2 = sh2 > 0.62 ? lc(base, hi, (sh2 - 0.62) / 0.38) : lc(dk, mid, sh2 / 0.62);
      q.fillStyle = rgb(col2, 0.92);
      const lr = 1.3 + rn() * 2.4;
      q.beginPath();
      q.ellipse(x, y, lr, lr * 0.62, rn() * 3.14, 0, 7);
      q.fill();
    }
    // 枝がのぞく暗い穴
    for (let k = 0; k < 6; k++) {
      const L2 = lobes[(rn() * lobes.length) | 0];
      const a = rn() * 6.283,
        d = rn() * L2[2] * 0.5;
      q.fillStyle = rgb(dk, 0.55);
      q.beginPath();
      q.arc(L2[0] + Math.cos(a) * d, L2[1] + Math.sin(a) * d, 1.5 + rn() * 2.5, 0, 7);
      q.fill();
    }
    TSP.set(key, cv2);
    return cv2;
  };
  const tree = (x, y, s = 1, c = '#3f6a45', zo = 0) => {
    const sp = s * KK * 0.45;
    const p = pr(x, y, 14 * s + zo),
      b = pr(x, y, zo * 0.2);
    const R0 = 14 * sp;
    const sh = g.createRadialGradient(
      b[0] + R0 * 0.45,
      b[1] + R0 * 0.45,
      0,
      b[0] + R0 * 0.45,
      b[1] + R0 * 0.45,
      R0 * 1.25
    );
    sh.addColorStop(0, 'rgba(2,4,8,.5)');
    sh.addColorStop(1, 'rgba(2,4,8,0)');
    g.fillStyle = sh;
    g.beginPath();
    g.arc(b[0] + R0 * 0.45, b[1] + R0 * 0.45, R0 * 1.25, 0, 7);
    g.fill();
    const v = Math.abs((x * 13 + y * 7) | 0) % 6;
    const im = treeSprite(c, v);
    const D = R0 * 2.5;
    g.save();
    g.translate(p[0], p[1]);
    g.rotate((((x * 3 + y) | 0) % 7) * 0.9);
    g.drawImage(im, -D / 2, -D / 2, D, D);
    g.restore();
  };
  // 地面
  g.save();
  g.beginPath();
  g.arc(CX, CY, R - 121, 0, 7);
  g.clip();
  g.fillStyle = '#141a24';
  g.fillRect(CX - R, CY - R, 2 * R, 2 * R);
  const land = F.cells.filter(c => c.t !== 'water' && c.t !== 'mt');
  // 道路（各区画のまわり）
  g.fillStyle = '#232830';
  g.fillRect(CX - R, CY - R, 2 * R, 2 * R);
  land.forEach(c => {
    setC(c);
    if (c.t === 'wild' || c.t === 'field') return;
    const P = rect(c.x, c.y, S / 2, S / 2).map(p => pr(...p));
    poly(P, '#3a3e47');
    noise(P);
  });
  // 山すその森
  {
    const mc = F.mts.reduce((a, m) => [a[0] + m.x / F.mts.length, a[1] + m.y / F.mts.length], [0, 0]);
    const P = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * 6.283;
      const rr = 72 + 9 * Math.sin(a * 3) + 6 * Math.sin(a * 5 + 1);
      P.push(pr(mc[0] + Math.cos(a) * rr, mc[1] + Math.sin(a) * rr));
    }
    g.fillStyle = col('#2f4434', 0.45);
    g.beginPath();
    P.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.closePath();
    g.fill();
  }
  // 川
  F.rivers.forEach(rv => {
    for (const [w, c] of [
      [rv.w + 8, col('#3d5a44', 0.5)],
      [rv.w, '#1d3a5c'],
      [rv.w * 0.35, 'rgba(90,140,200,.18)']
    ]) {
      g.strokeStyle = c;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      rv.P.filter(p => Math.hypot(p[0], p[1]) * KK < RF * 1.565).forEach((p, i) => {
        const q = pr(p[0], p[1]);
        const rho = Math.hypot(p[0], p[1]);
        const sc = Math.max(0.3, Math.cos(rho / RF));
        i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]);
      });
      g.lineWidth = w * KK;
      g.stroke();
    }
  });
  // 橋（大通りが川をまたぐ）
  F.cells
    .filter(c => c.t === 'water')
    .forEach(c => {
      setC(c);
      [0, 1].forEach(ax => {
        if (!c.main[ax]) return;
        const hu = ax ? S / 2 : W * 0.8,
          hv = ax ? W * 0.8 : S / 2;
        const B = rect(c.x - (ax ? 0 : S / 2), c.y, hu, hv);
        poly(
          B.map(p => pr(...p)),
          '#3a404c'
        );
        g.strokeStyle = 'rgba(255,225,170,.5)';
        g.lineWidth = 2;
        const P = B.map(p => pr(...p));
        g.beginPath();
        g.moveTo(...P[0]);
        g.lineTo(...P[1]);
        g.moveTo(...P[3]);
        g.lineTo(...P[2]);
        g.stroke();
      });
    });
  // 区画のベース
  land.forEach(c => {
    setC(c);
    if (c.t === 'wild') return;
    const hs = S / 2 - W / 2 - (c.main[0] || c.main[1] ? 4 : 0);
    const base =
      {
        field: '#3a3f2a',
        parking: '#34373e',
        park: '#2f4a36',
        school: '#3a3a33',
        stadium: '#2a3a30',
        shrine: '#2a4632',
        houses: '#3d4a37',
        aparto: '#43473f',
        temple: '#5a574e',
        plaza: '#4a4d55',
        rail: '#2b2a2a',
        station: '#2b2a2a'
      }[c.t] || '#3a3d45';
    const sw = rect(c.x, c.y, hs + 3, hs + 3).map(p => pr(...p));
    poly(sw, col('#8a8c92', 0.55));
    const P = rect(c.x, c.y, hs, hs).map(p => pr(...p));
    poly(P, base);
    noise(P);
    if (c.t === 'houses' || c.t === 'aparto') {
      for (let k = 0; k < 10; k++) {
        const u = (r() - 0.5) * hs * 1.8,
          v = (r() - 0.5) * hs * 1.8;
        const q = pr(c.x + u * ca - v * sa, c.y + u * sa + v * ca);
        g.fillStyle = col(['#4f6a43', '#5b7448', '#6a6650', '#7d7a6c'][(r() * 4) | 0], 0.5);
        g.beginPath();
        g.ellipse(q[0], q[1], (5 + r() * 7) * KK, (4 + r() * 5) * KK, r() * 3, 0, 7);
        g.fill();
      }
      g.strokeStyle = 'rgba(20,24,20,.5)';
      g.lineWidth = 3;
      const nb = 4;
      for (let k = 1; k < nb; k++) {
        const v = (k / nb - 0.5) * hs * 2;
        const A = pr(c.x - v * sa - hs * ca, c.y + v * ca - hs * sa),
          B2 = pr(c.x - v * sa + hs * ca, c.y + v * ca + hs * sa);
        g.beginPath();
        g.moveTo(...A);
        g.lineTo(...B2);
        g.stroke();
      }
    }
  });
  g.save();
  g.strokeStyle = 'rgba(235,235,230,.35)';
  g.lineWidth = 5;
  land.forEach(c => {
    setC(c);
    if (!(c.main[0] || c.main[1]) || c.t === 'field') return;
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1]
    ]) {
      for (let k = 0; k < 5; k++) {
        const o = -8 + k * 4;
        const p1 = pr(
            c.x + ((a * S) / 2 + o) * ca - b * (S / 2 - W * 0.55) * sa,
            c.y + ((a * S) / 2 + o) * sa + b * (S / 2 - W * 0.55) * ca
          ),
          p2 = pr(
            c.x + ((a * S) / 2 + o) * ca - b * (S / 2 - W * 0.15) * sa,
            c.y + ((a * S) / 2 + o) * sa + b * (S / 2 - W * 0.15) * ca
          );
        g.beginPath();
        g.moveTo(...p1);
        g.lineTo(...p2);
        g.stroke();
      }
    }
  });
  g.restore();
  // 線路
  {
    const P0 = [F.rail0[0] - F.rdx * 2400, F.rail0[1] - F.rdy * 2400],
      P1 = [F.rail0[0] + F.rdx * 2400, F.rail0[1] + F.rdy * 2400];
    const pts = [];
    for (let k = 0; k <= 240; k++) {
      const u = k / 240;
      pts.push(pr(P0[0] + (P1[0] - P0[0]) * u, P0[1] + (P1[1] - P0[1]) * u));
    }
    const line = (w, c, off = 0) => {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.beginPath();
      for (let k = 0; k <= 240; k++) {
        const u = k / 240;
        const x = P0[0] + (P1[0] - P0[0]) * u - F.rdy * off,
          y = P0[1] + (P1[1] - P0[1]) * u + F.rdx * off;
        if (Math.hypot(x, y) * KK > RF * 1.56) continue;
        const q = pr(x, y);
        g.lineTo(q[0], q[1]);
      }
      g.stroke();
    };
    line(15 * KK, '#2e2c2a');
    line(3, 'rgba(200,205,215,.55)', -5);
    line(3, 'rgba(200,205,215,.55)', -2.2);
    line(3, 'rgba(200,205,215,.55)', 2.2);
    line(3, 'rgba(200,205,215,.55)', 5);
  }
  // 街灯（交差点）と車のライト
  g.save();
  g.setLineDash([30, 26]);
  g.strokeStyle = 'rgba(240,236,226,.38)';
  g.lineWidth = 2.4;
  land.forEach(c => {
    setC(c);
    if (c.t === 'field') return;
    const P = rect(c.x, c.y, S / 2, S / 2).map(p => pr(...p));
    g.beginPath();
    g.moveTo(...P[0]);
    g.lineTo(...P[1]);
    g.lineTo(...P[2]);
    g.stroke();
  });
  g.restore();
  land.forEach(c => {
    setC(c);
    if (c.t === 'wild' || c.t === 'field') return;
    const P = rect(c.x, c.y, S / 2, S / 2).map(p => pr(...p));
    glw(P[0][0], P[0][1], 34, [255, 196, 120], 0.38);
    g.fillStyle = '#ffe6b8';
    g.beginPath();
    g.arc(P[0][0], P[0][1], 1.5 * KK, 0, 7);
    g.fill();
  });
  // もの（外側から内側へ）
  if (F.LS) {
    g.lineCap = 'round';
    g.strokeStyle = '#2e323a';
    g.lineWidth = 13 * KK;
    g.beginPath();
    F.LS.forEach(([x1, y1, x2, y2]) => {
      const p = pr(x1, y1),
        q = pr(x2, y2);
      g.moveTo(p[0], p[1]);
      g.lineTo(q[0], q[1]);
    });
    g.stroke();
    g.strokeStyle = 'rgba(200,200,190,.18)';
    g.lineWidth = 1.2 * KK;
    g.beginPath();
    F.LS.forEach(([x1, y1, x2, y2]) => {
      const p = pr(x1, y1),
        q = pr(x2, y2);
      g.moveTo(p[0], p[1]);
      g.lineTo(q[0], q[1]);
    });
    g.stroke();
    for (let k = 0; k < F.LS.length; k += 2) {
      const [x1, y1, x2, y2] = F.LS[k];
      const q = pr((x1 + x2) / 2, (y1 + y2) / 2);
      glw(q[0], q[1], 24, [255, 214, 150], 0.32);
      g.fillStyle = '#fff2d6';
      g.beginPath();
      g.arc(q[0], q[1], 1.6 * KK, 0, 7);
      g.fill();
      if (k % 6 === 0) {
        const ex = x2 - x1,
          ey = y2 - y1,
          l = Math.hypot(ex, ey) || 1;
        const v = pr(x1 + ex * 0.25 - (ey / l) * 8, y1 + ey * 0.25 + (ex / l) * 8, 0),
          v2 = pr(x1 + ex * 0.25 - (ey / l) * 8, y1 + ey * 0.25 + (ex / l) * 8, 7);
        g.fillStyle = 'rgba(235,245,255,.9)';
        g.fillRect(Math.min(v[0], v2[0]) - 2 * KK, Math.min(v[1], v2[1]) - 1.5 * KK, 4 * KK, 3 * KK);
        glw(v2[0], v2[1], 14, [200, 230, 255], 0.5);
      }
    }
  }
  if (FACE._swap) FACE._swap();
  const objs = [];
  land.forEach(c => objs.push({ c, rho: Math.hypot(c.x, c.y) }));
  F.gaps.forEach(t => objs.push({ tr: t, rho: Math.hypot(t.x, t.y) }));
  F.mts.forEach(m => objs.push({ m, rho: Math.hypot(m.x, m.y) }));
  objs.sort((a, b) => b.rho - a.rho);
  for (const ob of objs) {
    if (ob.m) {
      const m = ob.m;
      sd = (Math.abs((m.x * 31 + m.y * 17) | 0) % 9973) + 7;
      const n = 60;
      for (let k = 0; k < n; k++) {
        const a = r() * 6.283,
          d = Math.sqrt(r()) * m.b * 0.95;
        const zz = m.h * (1 - (d / m.b) ** 2) * 0.6;
        tree(
          m.x + Math.cos(a) * d,
          m.y + Math.sin(a) * d,
          0.55 + r() * 0.45,
          r() < 0.12 ? '#6f8a5a' : r() < 0.5 ? '#3b6142' : '#2f5238',
          zz
        );
      }
      continue;
    }
    if (ob.tr) {
      const o = ob.tr;
      sd = (Math.abs((o.x * 7 + o.y * 13) | 0) % 2147483646) + 1;
      GA0 = o.ga;
      ca = Math.cos(GA0);
      sa = Math.sin(GA0);
      if (o.kind === 't') tree(o.x, o.y, o.s, o.c);
      else if (o.kind === 'h') house(o.x, o.y, 9 + r() * 3, 7 + r() * 2, r() < 0.5 ? 0 : Math.PI / 2);
      else {
        const h = 26 + r() * 16;
        box(rect(o.x, o.y, 11, 9), 0, h, ['#e2dccf', '#d3d6da', '#e8dcc8'][(r() * 3) | 0], '#8d9299', {
          lit: 0.6,
          fl: 14,
          wd: 9
        });
      }
      continue;
    }
    const c = ob.c;
    setC(c);
    sd = c.seed || 1;
    const hs = S / 2 - W / 2 - 6;
    switch (c.t) {
      case 'houses': {
        const nb = 4;
        for (let a = 0; a < 2; a++)
          for (let b = 0; b < nb; b++) {
            if (r() < 0.02) {
              tree(
                c.x + (a - 0.5) * hs * ca - (b - 1) * hs * 0.66 * sa,
                c.y + (a - 0.5) * hs * sa + (b - 1) * hs * 0.66 * ca,
                0.9
              );
              continue;
            }
            const u = (a - 0.5) * hs + (r() - 0.5) * 4,
              v = ((b + 0.5) / nb - 0.5) * hs * 1.9 + (r() - 0.5) * 3;
            const x = c.x + u * ca - v * sa,
              y = c.y + u * sa + v * ca;
            const lw = (hs * 0.95) / nb;
            const qq = r();
            if (qq < 0.12) {
              const h = 28 + r() * 22;
              box(
                rect(x, y, hs * 0.3, Math.min(lw * 0.8, hs * 0.24)),
                0,
                h,
                ['#e2dccf', '#d3d6da', '#e8dcc8', '#c9c2b8'][(r() * 4) | 0],
                '#8d9299',
                { lit: 0.6, fl: 14, wd: 9 }
              );
              continue;
            }
            if (qq < 0.16) {
              box(rect(x, y, hs * 0.32, Math.min(lw * 0.8, hs * 0.22)), 0, 16, '#f4f4f2', '#d0d4d8', {
                lit: 0.9,
                shop: 1,
                fl: 12
              });
              const q = pr(x, y);
              glw(q[0], q[1], 40, [230, 245, 255], 0.45);
              continue;
            }
            house(
              x,
              y,
              hs * (0.36 + r() * 0.08),
              Math.min(lw * 0.92, hs * (0.22 + r() * 0.04)),
              r() < 0.85 ? (r() - 0.5) * 0.06 : Math.PI / 2
            );
            if (r() < 0.18) {
              const q = pr(x + hs * 0.42 * ca, y + hs * 0.42 * sa);
              g.fillStyle = col(['#c9ccd2', '#8a2f2f', '#2f4a7a', '#e8e8e8'][(r() * 4) | 0], 0.5);
              g.fillRect(q[0] - 4 * KK, q[1] - 2.5 * KK, 8 * KK, 5 * KK);
            }
          }
        break;
      }
      case 'apart': {
        const Q4 = fn => {
          for (const [a, b] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1]
          ]) {
            const u = a * hs * 0.5,
              v = b * hs * 0.5;
            fn(c.x + u * ca - v * sa, c.y + u * sa + v * ca);
          }
        };
        Q4((x, y) => {
          if (r() < 0.15) {
            house(x, y, hs * 0.38, hs * 0.3, 0);
            return;
          }
          const hu = hs * 0.46,
            hv = hs * 0.44,
            h = 34 + r() * 22;
          box(
            rect(x, y, hu * 0.95, hv * 0.95),
            0,
            h,
            ['#d6d2ca', '#c9ced6', '#e0d6c6', '#bfc6cc'][(r() * 4) | 0],
            '#8d9299',
            { lit: 0.6 }
          );
          roofStuff(x, y, hu, hv, h);
        });
        break;
      }
      case 'shop': {
        const Q4 = fn => {
          for (const [a, b] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1]
          ]) {
            const u = a * hs * 0.5,
              v = b * hs * 0.5;
            fn(c.x + u * ca - v * sa, c.y + u * sa + v * ca);
          }
        };
        Q4((x, y) => {
          const h = 17 + r() * 7;
          box(
            rect(x, y, hs * 0.47, hs * 0.46),
            0,
            h,
            ['#d9cfc0', '#c7c0b6', '#e2d2bf', '#b9c2c9'][(r() * 4) | 0],
            '#6f747c',
            { lit: 0.7, shop: 1, fl: 14 }
          );
          roofStuff(x, y, hs * 0.4, hs * 0.4, h);
        });
        break;
      }
      case 'office': {
        const Q4 = fn => {
          for (const [a, b] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1]
          ]) {
            const u = a * hs * 0.5,
              v = b * hs * 0.5;
            fn(c.x + u * ca - v * sa, c.y + u * sa + v * ca);
          }
        };
        Q4((x, y) => {
          const h = 36 + r() * 24;
          box(rect(x, y, hs * 0.44, hs * 0.45), 0, h, ['#b8c2cc', '#9fb0c0', '#c9cfd6'][(r() * 3) | 0], '#7c8794', {
            lit: 0.5,
            fl: 15,
            wd: 11
          });
          roofStuff(x, y, hs * 0.4, hs * 0.38, h);
        });
        break;
      }
      case 'tower': {
        const Q4 = fn => {
          let i = 0;
          for (const [a, b] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1]
          ]) {
            const u = a * hs * 0.5,
              v = b * hs * 0.5;
            fn(c.x + u * ca - v * sa, c.y + u * sa + v * ca, i++);
          }
        };
        Q4((TX, TY, qi) => {
          if (qi) {
            const h = qi === 2 ? 36 + r() * 24 : 17 + r() * 7;
            box(
              rect(TX, TY, hs * 0.44, hs * 0.45),
              0,
              h,
              ['#b8c2cc', '#9fb0c0', '#c9cfd6', '#d9cfc0'][(r() * 4) | 0],
              '#7c8794',
              { lit: 0.55, fl: 15, wd: 11, shop: qi !== 2 }
            );
            roofStuff(TX, TY, hs * 0.4, hs * 0.4, h);
            return;
          }
          const h1 = 42 + r() * 20,
            h2 = h1 + 14 + r() * 18;
          const w = hs * 0.44;
          const t1 = box(
            rect(TX, TY, w, w),
            0,
            h1,
            ['#a9b8c8', '#8fa3b8', '#c2ccd6', '#9aa6b2'][(r() * 4) | 0],
            '#6c7886',
            { lit: 0.42, fl: 15, wd: 11 }
          );
          const w2 = w * 0.68;
          box(rect(TX, TY, w2, w2), h1, h2, ['#b9c6d4', '#a2b3c6'][(r() * 2) | 0], '#7c8896', {
            lit: 0.45,
            fl: 15,
            wd: 11
          });
          const tp = pr(TX, TY, h2 + 4);
          {
            const hp = pr(TX, TY, h2 + 0.5);
            g.fillStyle = 'rgba(40,44,52,.9)';
            g.beginPath();
            g.arc(hp[0], hp[1], w2 * 0.6 * KK, 0, 7);
            g.fill();
            g.strokeStyle = 'rgba(255,210,80,.8)';
            g.lineWidth = 2.5;
            g.beginPath();
            g.arc(hp[0], hp[1], w2 * 0.5 * KK, 0, 7);
            g.stroke();
            for (let k = 0; k < 8; k++) {
              const a = (k / 8) * 6.283;
              glw(hp[0] + Math.cos(a) * w2 * 0.6 * KK, hp[1] + Math.sin(a) * w2 * 0.6 * KK, 8, [120, 255, 140], 0.8);
            }
          }
          g.fillStyle = '#ff3b30';
          g.beginPath();
          g.arc(tp[0] + w2 * 0.4 * KK, tp[1], 3.5 * KK, 0, 7);
          g.fill();
          glw(tp[0] + w2 * 0.4 * KK, tp[1], 22, [255, 60, 50], 0.6);
        });
        break;
      }
      case 'plaza': {
        for (const [a, b] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1]
        ]) {
          const u = a * hs * 0.78,
            v = b * hs * 0.78;
          box(
            rect(c.x + u * ca - v * sa, c.y + u * sa + v * ca, hs * 0.2, hs * 0.2),
            0,
            18 + r() * 10,
            ['#d9cfc0', '#c7c0b6', '#e2d2bf'][(r() * 3) | 0],
            '#6f747c',
            { lit: 0.75, shop: 1, fl: 13 }
          );
        }
        poly(
          rect(c.x, c.y, hs * 0.55, hs * 0.55).map(p => pr(...p)),
          '#55585f'
        );
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * 6.283;
          tree(c.x + Math.cos(a) * hs * 0.55, c.y + Math.sin(a) * hs * 0.55, 0.7);
        }
        const p = pr(c.x, c.y);
        g.fillStyle = 'rgba(120,190,255,.6)';
        g.beginPath();
        g.arc(p[0], p[1], 7 * KK, 0, 7);
        g.fill();
        glw(p[0], p[1], 50, [150, 210, 255], 0.35);
        break;
      }
      case 'park': {
        const n = 7 + ((r() * 6) | 0);
        g.strokeStyle = 'rgba(210,200,170,.35)';
        g.lineWidth = 5 * KK;
        const a0 = pr(...rect(c.x, c.y, hs, hs)[0]),
          a2 = pr(...rect(c.x, c.y, hs, hs)[2]);
        g.beginPath();
        g.moveTo(...a0);
        g.lineTo(...a2);
        g.stroke();
        for (let k = 0; k < n; k++)
          tree(
            c.x + (r() - 0.5) * hs * 1.7,
            c.y + (r() - 0.5) * hs * 1.7,
            0.8 + r() * 0.6,
            r() < 0.2 ? '#b58aa0' : r() < 0.5 ? '#3f6a45' : '#4b7a4a'
          );
        for (let k = 0; k < 2; k++) {
          const q = pr(c.x + (r() - 0.5) * hs, c.y + (r() - 0.5) * hs);
          glw(q[0], q[1], 26, [255, 214, 150], 0.35);
        }
        break;
      }
      case 'school': {
        const B = rect(c.x - hs * 0.55 * ca, c.y - hs * 0.55 * sa, hs * 0.3, hs * 0.9);
        box(B, 0, 34, '#ecebe6', '#b9bcc2', { lit: 0.5, fl: 15 });
        const f = rect(c.x + hs * 0.35 * ca, c.y + hs * 0.35 * sa, hs * 0.55, hs * 0.85).map(p => pr(...p));
        poly(f, col('#8a6a4a', 0.55));
        g.strokeStyle = 'rgba(240,240,240,.45)';
        g.lineWidth = 2.5 * KK * 0.6;
        const fc = pr(c.x + hs * 0.35 * ca, c.y + hs * 0.35 * sa);
        g.beginPath();
        g.ellipse(fc[0], fc[1], hs * 0.38 * KK, hs * 0.62 * KK, GA0, 0, 7);
        g.stroke();
        poly(
          rect(c.x - hs * 0.1 * ca + hs * 0.7 * sa, c.y - hs * 0.1 * sa - hs * 0.7 * ca, hs * 0.18, hs * 0.1).map(p =>
            pr(...p)
          ),
          '#2f7fbf'
        );
        break;
      }
      case 'stadium': {
        const p = pr(c.x, c.y);
        const rx = hs * 0.95 * KK,
          ry = hs * 0.75 * KK;
        g.fillStyle = col('#c9ccd2', 0.45);
        g.beginPath();
        g.ellipse(p[0], p[1], rx, ry, GA0, 0, 7);
        g.fill();
        const t = pr(c.x, c.y, 26);
        g.fillStyle = col('#e4e6ea', 0.4);
        g.beginPath();
        g.ellipse(t[0], t[1], rx * 0.92, ry * 0.92, GA0, 0, 7);
        g.fill();
        g.fillStyle = '#4fae5a';
        g.beginPath();
        g.ellipse(t[0], t[1], rx * 0.62, ry * 0.58, GA0, 0, 7);
        g.fill();
        g.strokeStyle = 'rgba(255,255,255,.7)';
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(t[0], t[1], rx * 0.62, ry * 0.58, GA0, 0, 7);
        g.stroke();
        glw(t[0], t[1], ((rx * 1.3) / KK) * 2, [220, 240, 255], 0.35);
        for (let k = 0; k < 4; k++) {
          const a = GA0 + 0.6 + (k * Math.PI) / 2;
          glw(t[0] + Math.cos(a) * rx * 0.85, t[1] + Math.sin(a) * ry * 0.85, 20, [255, 255, 240], 0.9);
        }
        break;
      }
      case 'shrine': {
        for (let k = 0; k < 12; k++)
          tree(c.x + (r() - 0.5) * hs * 1.8, c.y + (r() - 0.5) * hs * 1.8, 0.9 + r() * 0.4, '#2f5a3a');
        const B = rect(c.x, c.y, hs * 0.32, hs * 0.22);
        box(B, 0, 14, '#c8b79a', '#5a3a2c', { lit: 0.2 });
        const T = B.map(p => pr(p[0], p[1], 14)),
          tp = pr(c.x, c.y, 26);
        for (let i = 0; i < 4; i++)
          poly([T[i], T[(i + 1) % 4], tp], col(['#6a4030', '#4a2c22', '#5a3628', '#3f251c'][i], 0.4));
        const gx = c.x + hs * 0.75 * sa,
          gy = c.y - hs * 0.75 * ca;
        const q1 = pr(gx - 14 * ca, gy - 14 * sa, 22),
          q2 = pr(gx + 14 * ca, gy + 14 * sa, 22);
        g.strokeStyle = '#d8432f';
        g.lineWidth = 6 * KK;
        g.beginPath();
        g.moveTo(...q1);
        g.lineTo(...q2);
        g.stroke();
        glw((q1[0] + q2[0]) / 2, (q1[1] + q2[1]) / 2, 26, [255, 170, 110], 0.4);
        break;
      }
      case 'station': {
        const B = rect(c.x, c.y, hs * 0.35, hs * 1.05, Math.PI / 2);
        box(B, 0, 22, '#d9dde2', '#aeb4bc', { lit: 0.8, fl: 11 });
        [-1, 1].forEach(sg => {
          const P = rect(c.x + sg * 26 * -sa, c.y + sg * 26 * ca, hs * 1.4, 7).map(p => pr(p[0], p[1], 12));
          poly(P, col('#e8ecf0', 0.35));
          glw((P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2, 60, [230, 240, 255], 0.35);
        });
        break;
      }
      case 'aparto': {
        const Q = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1]
        ];
        for (const [a, b] of Q) {
          const u = a * hs * 0.5,
            v = b * hs * 0.5;
          const x = c.x + u * ca - v * sa,
            y = c.y + u * sa + v * ca;
          if (r() < 0.3) {
            house(x, y, hs * 0.44, hs * 0.4, r() < 0.5 ? 0 : Math.PI / 2);
            continue;
          }
          const B = rect(x, y, hs * 0.47, hs * 0.4, 0);
          const t = box(
            B,
            0,
            20,
            ['#e6dfd0', '#d8d2c4', '#cfd3cf', '#e2d6c2'][(r() * 4) | 0],
            ['#6a5a4a', '#4f5e6e', '#8b4a3c'][(r() * 3) | 0],
            { lit: 0.65, fl: 9, wd: 8 }
          );
          const s1 = B.map(p => pr(p[0], p[1], 10));
          g.strokeStyle = 'rgba(230,230,225,.6)';
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(...s1[0]);
          g.lineTo(...s1[1]);
          g.stroke();
        }
        break;
      }
      case 'gas': {
        const cp = rect(c.x, c.y, hs * 0.7, hs * 0.45);
        poly(
          rect(c.x, c.y, hs * 0.95, hs * 0.95).map(p => pr(...p)),
          col('#5a5d64', 0.4)
        );
        const t = box(cp, 15, 17, '#d8432f', '#f6f6f4', { lit: 0, noBal: 1 });
        g.strokeStyle = '#d8432f';
        g.lineWidth = 4;
        g.beginPath();
        t.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
        g.closePath();
        g.stroke();
        const ctr = pr(c.x, c.y, 15);
        glw(ctr[0], ctr[1], 110, [240, 250, 255], 0.7);
        const P = pr(c.x, c.y, 0);
        for (let k = -1; k <= 1; k += 2) {
          const q = pr(c.x + k * hs * 0.3 * ca, c.y + k * hs * 0.3 * sa, 0);
          g.fillStyle = '#d8432f';
          g.fillRect(q[0] - 6, q[1] - 6, 12, 12);
        }
        box(rect(c.x + hs * 0.55 * sa, c.y - hs * 0.55 * ca, hs * 0.6, hs * 0.22), 0, 14, '#f4f4f2', '#c9ccd2', {
          lit: 0.9,
          shop: 1
        });
        break;
      }
      case 'temple': {
        poly(
          rect(c.x, c.y, hs * 0.95, hs * 0.95).map(p => pr(...p)),
          col('#8a857a', 0.5)
        );
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * 6.283;
          tree(c.x + Math.cos(a) * hs * 0.85, c.y + Math.sin(a) * hs * 0.85, 0.7, '#2f5a3a');
        }
        const B = rect(c.x, c.y, hs * 0.5, hs * 0.4);
        box(B, 0, 10, '#c8b79a', '#3a3a40', { lit: 0.25, noBal: 1 });
        const E = rect(c.x, c.y, hs * 0.72, hs * 0.6).map(p => pr(p[0], p[1], 10)),
          tp1 = pr(c.x - hs * 0.22 * ca, c.y - hs * 0.22 * sa, 30),
          tp2 = pr(c.x + hs * 0.22 * ca, c.y + hs * 0.22 * sa, 30);
        const mid = (a, b, t2) => {
          const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          return [m[0] + (t2[0] - m[0]) * 0.35, m[1] + (t2[1] - m[1]) * 0.35];
        };
        const curve = (A, B2, T1, T2, cc) => {
          g.fillStyle = cc;
          g.beginPath();
          g.moveTo(...A);
          g.quadraticCurveTo(...mid(A, B2, T2 || T1), ...B2);
          g.lineTo(...(T2 || T1));
          if (T2) g.lineTo(...T1);
          g.closePath();
          g.fill();
        };
        curve(E[0], E[1], tp1, tp2, col('#55585f', 0.4));
        curve(E[1], E[2], tp2, null, col('#3f4249', 0.4));
        curve(E[2], E[3], tp2, tp1, col('#2e3138', 0.4));
        curve(E[3], E[0], tp1, null, col('#474a51', 0.4));
        g.strokeStyle = 'rgba(0,0,0,.25)';
        g.lineWidth = 1.2;
        for (let k = 1; k < 7; k++) {
          const v = k / 7;
          g.beginPath();
          g.moveTo(E[0][0] + (tp1[0] - E[0][0]) * v, E[0][1] + (tp1[1] - E[0][1]) * v);
          g.lineTo(E[1][0] + (tp2[0] - E[1][0]) * v, E[1][1] + (tp2[1] - E[1][1]) * v);
          g.stroke();
        }
        g.strokeStyle = 'rgba(220,200,150,.55)';
        g.lineWidth = 3.5;
        g.beginPath();
        g.moveTo(...tp1);
        g.lineTo(...tp2);
        g.stroke();
        const l = pr(c.x + hs * 0.75 * sa, c.y - hs * 0.75 * ca, 4);
        glw(l[0], l[1], 30, [255, 200, 130], 0.5);
        break;
      }
      case 'warehouse': {
        const B = rect(c.x, c.y, hs * 0.85, hs * 0.55);
        const t = box(B, 0, 20, '#b9bcc2', '#9da2aa', { lit: 0.15, noBal: 1, fl: 12 });
        g.strokeStyle = 'rgba(255,255,255,.22)';
        g.lineWidth = 3;
        for (let k = 1; k < 6; k++) {
          const u = k / 6;
          g.beginPath();
          g.moveTo(t[0][0] + (t[1][0] - t[0][0]) * u, t[0][1] + (t[1][1] - t[0][1]) * u);
          g.lineTo(t[3][0] + (t[2][0] - t[3][0]) * u, t[3][1] + (t[2][1] - t[3][1]) * u);
          g.stroke();
        }
        for (let k = 0; k < 3; k++) {
          const q = pr(c.x + (k - 1) * hs * 0.5 * ca + hs * 0.75 * sa, c.y + (k - 1) * hs * 0.5 * sa - hs * 0.75 * ca);
          g.fillStyle = '#e8e8e8';
          g.fillRect(q[0] - 14, q[1] - 6, 28, 12);
        }
        break;
      }
      case 'sento': {
        box(rect(c.x, c.y, hs * 0.5, hs * 0.4), 0, 14, '#e6dfd0', '#4f5e6e', { lit: 0.8, noBal: 1 });
        box(rect(c.x + hs * 0.45 * ca, c.y + hs * 0.45 * sa, 3, 3), 0, 70, '#c9c2b8', '#8d9299', { lit: 0, noBal: 1 });
        const t = pr(c.x + hs * 0.45 * ca, c.y + hs * 0.45 * sa, 72);
        glw(t[0], t[1], 18, [255, 60, 50], 0.7);
        for (let k = 0; k < 4; k++) {
          const u = (k - 1.5) * hs * 0.5;
          house(c.x + u * ca - hs * 0.72 * sa, c.y + u * sa + hs * 0.72 * ca, hs * 0.2, hs * 0.18, 0);
        }
        break;
      }
      case 'field': {
        const B = rect(c.x, c.y, hs, hs);
        for (let k = 0; k < 6; k++) {
          const v = (k / 6 - 0.5 + 1 / 12) * hs * 2;
          poly(
            rect(c.x - v * sa, c.y + v * ca, hs * 0.95, (hs / 6) * 0.8).map(p => pr(...p)),
            col(['#55603a', '#6b6a3c', '#4c5a36'][k % 3], 0.5)
          );
        }
        if (r() < 0.5) house(c.x + hs * 0.6 * ca, c.y + hs * 0.6 * sa, 14, 10, 0);
        break;
      }
      case 'parking': {
        box(rect(c.x - hs * 0.6 * ca, c.y - hs * 0.6 * sa, hs * 0.35, hs * 0.9), 0, 22, '#d6d2ca', '#8d9299', {
          lit: 0.6,
          shop: 1
        });
        for (let k = 0; k < 22; k++) {
          const u = hs * (0.05 + (k % 3) * 0.3),
            v = ((((k / 3) | 0) + 0.5) / 8 - 0.5) * hs * 1.8;
          const q = pr(c.x + u * ca - v * sa, c.y + u * sa + v * ca);
          g.fillStyle = ['#c9ccd2', '#8a2f2f', '#2f4a7a', '#e8e8e8', '#3a3a3a'][(r() * 5) | 0];
          g.fillRect(q[0] - 5 * KK, q[1] - 3 * KK, 10 * KK, 6 * KK);
        }
        const q = pr(c.x, c.y);
        glw(q[0], q[1], 60, [255, 220, 170], 0.3);
        break;
      }
      case 'rail': {
        const dx = F.rdx,
          dy = F.rdy;
        const sdist = (c.x - F.rail0[0]) * -dy + (c.y - F.rail0[1]) * dx;
        for (const side of [-1, 1])
          for (let k = -1; k <= 1; k++) {
            const off = side * 16 - sdist;
            if (Math.abs(off) > hs) continue;
            const x = c.x + dx * k * hs * 0.62 - dy * off,
              y = c.y + dy * k * hs * 0.62 + dx * off;
            const ga = Math.atan2(dy, dx);
            const h = r() < 0.5 ? 28 + r() * 20 : 20;
            const cc = Math.cos(ga - GA0),
              ss = Math.sin(ga - GA0);
            if (h > 22)
              box(
                rect(x, y, hs * 0.28, 8, ga - GA0),
                0,
                h,
                ['#e2dccf', '#d3d6da', '#e8dcc8'][(r() * 3) | 0],
                '#8d9299',
                { lit: 0.6, fl: 14, wd: 9 }
              );
            else house(x, y, hs * 0.27, 8, ga - GA0);
          }
        break;
      }
    }
  }
  // 街のあかりのもや
  F.D.forEach(d => {
    const p = pr(d[0], d[1]);
    glw(p[0], p[1], d[2] * 1.6, [255, 170, 90], 0.16);
  });
  // 球の陰
  const gr = g.createRadialGradient(CX, CY, RF * 0.45, CX, CY, R - 120);
  gr.addColorStop(0, 'rgba(8,10,26,0)');
  gr.addColorStop(1, 'rgba(8,10,26,.08)');
  g.fillStyle = gr;
  g.fillRect(CX - R, CY - R, 2 * R, 2 * R);
  g.restore();
}
function glow(x, y, r, c, a) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, rgb(c, a));
  gr.addColorStop(1, rgb(c, 0));
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
}
// 旅先の富士山と湖（みんなの日記の場面）。絵は img/fuji.webp、夜の色は一度だけ作って重ねる
const FUJI = new Image();
FUJI.src = 'img/fuji.webp';
let FUJIN = null;
const FJ = { w: 1240, h: 560, top: 330 };
function drawFuji(t, dark) {
  if (!FUJI.naturalWidth) return;
  const [x, y, q] = onRim(myS(18.3) / R, 0);
  if (Math.abs(q) > (FJ.w / 2 + W / 2) / R + 0.12 && SC > 0.99) return;
  if (!FUJIN) {
    FUJIN = document.createElement('canvas');
    FUJIN.width = FJ.w;
    FUJIN.height = FJ.h;
    const c = FUJIN.getContext('2d');
    c.drawImage(FUJI, 0, 0, FJ.w, FJ.h);
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = 'rgba(20,20,56,.8)';
    c.fillRect(0, 0, FJ.w, FJ.h);
  }
  const n = cl(ss(19.5, 25, t) * 0.62 + dark * 0.45);
  g.save();
  g.translate(x, y);
  g.rotate(q);
  g.drawImage(FUJI, -FJ.w / 2, -FJ.top, FJ.w, FJ.h);
  if (n > 0) {
    g.globalAlpha = n;
    g.drawImage(FUJIN, -FJ.w / 2, -FJ.top, FJ.w, FJ.h);
    g.globalAlpha = 1;
  }
  // 湖：空の色と、さかさ富士
  const LH = 44,
    LW = 330;
  g.beginPath();
  g.moveTo(-LW, 60);
  g.quadraticCurveTo(-LW * 0.8, -LH + 34, -LW * 0.5, -LH + 9);
  g.quadraticCurveTo(0, -LH - 7, LW * 0.5, -LH + 9);
  g.quadraticCurveTo(LW * 0.8, -LH + 34, LW, 60);
  g.closePath();
  const lg = g.createLinearGradient(0, -LH, 0, 14);
  lg.addColorStop(0, rgb(lc(SKYB, '#ffffff', 0.12 * (1 - n))));
  lg.addColorStop(1, rgb(lc(SKYB, '#35406e', 0.62)));
  g.fillStyle = lg;
  g.fill();
  g.save();
  g.clip();
  g.globalAlpha = 0.34;
  g.save();
  g.translate(0, -LH);
  g.scale(1, -0.3);
  g.drawImage(n > 0.5 ? FUJIN : FUJI, -FJ.w / 2, -FJ.top - 34, FJ.w, FJ.h);
  g.restore();
  g.globalAlpha = 1;
  g.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const u = (i * 0.618) % 1,
      yy = -LH + 3 + Math.pow(u, 1.3) * 44,
      xx = ((i * 97.3) % 560) - 280 + Math.sin(TT * 0.5 + i) * 5,
      w = 7 + u * 20;
    g.strokeStyle = `rgba(255,236,220,${(0.16 + 0.2 * Math.sin(TT * 1.3 + i * 2.1)) * (1 - n * 0.7)})`;
    g.lineWidth = 0.7 + u * 0.7;
    g.beginPath();
    g.moveTo(xx - w, yy);
    g.lineTo(xx + w, yy);
    g.stroke();
  }
  g.restore();
  g.restore();
}
// 湖の前の木のさく
function drawFence(d) {
  DK = d * 0.9;
  const c0 = myS(18.3);
  for (let i = -6; i <= 6; i++)
    at((c0 + i * 46) / R, () => {
      const gr = g.createLinearGradient(-4, 0, 4, 0);
      gr.addColorStop(LD < 0 ? 0 : 1, C('#9a7a5c', DK));
      gr.addColorStop(LD < 0 ? 1 : 0, C('#4c382b', DK));
      contact(9, 0.2);
      g.fillStyle = gr;
      rr(-3.6, -42, 7.2, 43, 2);
      g.fillStyle = C('#b3957a', DK);
      rr(-3.6, -42, 7.2, 2.6, 1.3);
    });
  const x0 = (c0 - 276) / R - TH - Math.PI / 2,
    x1 = (c0 + 276) / R - TH - Math.PI / 2;
  if (Math.abs(c0 / R - TH) > VIS + 0.26) return;
  for (const [h, w] of [[33, 5], [17, 5]]) {
    g.lineCap = 'butt';
    for (const [dh, lw, col] of [[0, w, '#7d6048'], [1.6, 1.2, '#b39678'], [-1.9, 1.2, '#49362a']]) {
      g.strokeStyle = C(col, DK);
      g.lineWidth = lw;
      g.beginPath();
      g.arc(CX, CY, R + h + dh, x0, x1);
      g.stroke();
    }
  }
}
function drawPin(x, y, q, t) {
  const k = ss(17.15, 17.55, t),
    hit = t > 18.3 ? Math.exp(-(t - 18.3) * 5) * Math.sin((t - 18.3) * 16) * 0.09 : 0;
  g.save();
  g.translate(x, y);
  g.rotate(q);
  contact(15 * k, 0.32);
  g.translate(0, -4);
  g.scale(k * (1 + hit), k * (1 - hit));
  if (t > 18.2) glow(0, -76, 62, [255, 232, 196], 0.42 * ss(18.2, 18.7, t));
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(-5, -20, -27, -40, -27, -65);
  g.arc(0, -65, 27, Math.PI, 0);
  g.bezierCurveTo(27, -40, 5, -20, 0, 0);
  g.closePath();
  const gr = g.createLinearGradient(-27, -90, 27, -20);
  gr.addColorStop(LD < 0 ? 0 : 1, '#3a3a40');
  gr.addColorStop(0.5, '#17171a');
  gr.addColorStop(LD < 0 ? 1 : 0, '#0a0a0c');
  g.fillStyle = gr;
  g.fill();
  g.fillStyle = '#fbf7ef';
  g.beginPath();
  g.arc(0, -65, 18, 0, 7);
  g.fill();
  // 中に残った日記
  const w = ss(18.25, 18.6, t);
  if (w > 0) {
    g.strokeStyle = `rgba(40,34,40,${0.8 * w})`;
    g.lineWidth = 2;
    g.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.moveTo(-9, -71 + i * 6);
      g.lineTo(-9 + (i == 2 ? 10 : 18) * w, -71 + i * 6);
      g.stroke();
    }
  }
  g.restore();
}
function paper(x, y, rot, s) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(s, s);
  glow(0, 0, 30, [255, 236, 200], 0.5);
  g.fillStyle = '#fbf7ef';
  g.fillRect(-9, -12, 18, 24);
  g.strokeStyle = '#cfc6b6';
  g.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.moveTo(-6, -6 + i * 5);
    g.lineTo(6, -6 + i * 5);
    g.stroke();
  }
  g.restore();
}
function envelope(x, y, rot, s, flap, seal, open, gl, idx = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(s, s);
  if (gl > 0) glow(0, -open * 14, 60, [255, 222, 170], gl);
  g.fillStyle = '#f3ece0';
  g.fillRect(-22, -14, 44, 28);
  g.strokeStyle = 'rgba(0,0,0,.08)';
  g.beginPath();
  g.moveTo(-22, 14);
  g.lineTo(0, 0);
  g.lineTo(22, 14);
  g.stroke();
  // flap: flap=1 closed (pointing down), 0 open (pointing up)
  const fy = mix(-14 - 16, -14 + 16, flap);
  g.fillStyle = flap > 0.5 ? '#e8dfcf' : '#e2d7c4';
  g.beginPath();
  g.moveTo(-22, -14);
  g.lineTo(22, -14);
  g.lineTo(0, fy);
  g.closePath();
  g.fill();
  if (seal > 0) {
    g.save();
    g.translate(0, fy - 4);
    g.scale(seal, seal);
    g.drawImage(WAXI, -8, -8, 16, 16);
    g.restore();
  }
  if (open > 0) {
    const L = eo(Math.min(1, open * 1.2));
    g.save();
    g.translate(0, -L * 34);
    g.scale(0.8 + 0.5 * L, 0.8 + 0.5 * L);
    g.rotate((idx % 2 ? 1 : -1) * 0.05 * L);
    g.fillStyle = 'rgba(0,0,0,.18)';
    g.fillRect(-15, -19, 32, 40);
    g.fillStyle = '#fffaf2';
    g.fillRect(-16, -20, 32, 40);
    const ph = [
      ['#f2b28a', '#8a6fa8', '#3d3550'],
      ['#9fd0ee', '#e9f4fa', '#2f6b8f'],
      ['#ffe1b0', '#f4a27a', '#5a3e3a'],
      ['#c8e6c9', '#8fbf8f', '#3f5a45']
    ][idx % 4];
    const pg = g.createLinearGradient(0, -17, 0, -1);
    pg.addColorStop(0, ph[0]);
    pg.addColorStop(1, ph[1]);
    g.fillStyle = pg;
    g.fillRect(-13, -17, 26, 16);
    g.fillStyle = ph[2];
    if (idx % 4 === 0) {
      g.beginPath();
      g.moveTo(-13, -1);
      g.lineTo(-5, -9);
      g.lineTo(1, -4);
      g.lineTo(7, -10);
      g.lineTo(13, -3);
      g.lineTo(13, -1);
      g.fill();
      g.fillStyle = '#fff2c8';
      g.beginPath();
      g.arc(5, -12, 2.2, 0, 7);
      g.fill();
    } else if (idx % 4 === 1) {
      g.fillRect(-13, -6, 26, 5);
      g.fillStyle = 'rgba(255,255,255,.7)';
      g.fillRect(-9, -5, 6, 0.8);
      g.fillRect(2, -3.5, 7, 0.8);
    } else if (idx % 4 === 2) {
      g.beginPath();
      g.ellipse(0, -5, 8, 4, 0, 0, 7);
      g.fill();
      g.fillStyle = '#fffaf2';
      g.fillRect(-6, -10, 12, 4);
      g.fillStyle = '#c4283f';
      g.fillRect(-0.5, -14, 1, 4);
    } else {
      g.beginPath();
      g.arc(-5, -6, 4, 0, 7);
      g.arc(4, -7, 5, 0, 7);
      g.fill();
      g.fillStyle = '#e9b44c';
      g.beginPath();
      g.arc(-5, -6, 1.3, 0, 7);
      g.arc(4, -7, 1.6, 0, 7);
      g.fill();
    }
    g.strokeStyle = 'rgba(60,50,60,.55)';
    g.lineWidth = 0.8;
    g.lineCap = 'round';
    for (let r = 0; r < 3; r++) {
      g.beginPath();
      g.moveTo(-12, 4 + r * 4.5);
      for (let x = -12; x < 12 - (r == 2 ? 8 : 0); x += 2) g.lineTo(x, 4 + r * 4.5 + Math.sin(x * 1.7 + idx + r) * 0.6);
      g.stroke();
    }
    g.restore();
  }
  g.restore();
}
const caps = [
  ['k0', 0.3, 2.7],
  ['k3', 2.9, 9.0],
  ['k2', 9.4, 14.0],
  ['k1', 16.3, 21.9],
  ['k4', 22.5, 26.1],
  ['k5', 26.9, 30.6]
];
function arcp(a, b, k, lift) {
  return [mix(a[0], b[0], k), mix(a[1], b[1], k) - Math.sin(Math.PI * k) * lift];
}
const clouds = [];
for (let i = 0; i < 5; i++) {
  const pts = [];
  const n = 4 + ((rnd() * 4) | 0);
  for (let j = 0; j < n; j++) pts.push([(j - n / 2) * 26 + rnd() * 14, -rnd() * 16, 22 + rnd() * 20]);
  clouds.push({
    x: rnd() * W * 1.6 - W * 0.3,
    y: H * (0.22 + rnd() * 0.38),
    s: 0.7 + rnd() * 0.8,
    v: 4 + rnd() * 8,
    pts
  });
}
const CSPR = [];
for (let i = 0; i < 6; i++) CSPR.push(SPR.makeCloud(i + 3, 360 + ((i * 97) % 5) * 60));
clouds.forEach((c, i) => {
  c.sp = CSPR[i % 6];
});
function drawClouds(t, top, bot) {
  const dusk = ss(19, 24, t) * (1 - NIGHT);
  for (const c of clouds) {
    let x = ((((c.x - t * c.v * (1 + 0.6 * c.s)) % (W * 1.6)) + W * 1.6) % (W * 1.6)) - W * 0.3;
    const sp = c.sp,
      k = 0.5 * c.s * 0.62,
      w = sp.day.width * k,
      h = sp.day.height * k;
    const X = x - w / 2,
      Y = c.y - h * 0.8;
    g.save();
    const dw = Math.max(0, 1 - dusk - NIGHT);
    if (dw > 0) {
      g.globalAlpha = 0.95 * dw;
      g.drawImage(sp.day, X, Y, w, h);
    }
    if (dusk > 0) {
      g.globalAlpha = 0.95 * dusk;
      g.drawImage(sp.dusk, X, Y, w, h);
    }
    if (NIGHT > 0) {
      g.globalAlpha = 0.7 * NIGHT;
      g.drawImage(sp.night, X, Y, w, h);
    }
    g.restore();
  }
}
const NZ = document.createElement('canvas');
NZ.width = NZ.height = 256;
{
  const q = NZ.getContext('2d'),
    d = q.createImageData(256, 256);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = (Math.random() * 255) | 0;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    d.data[i + 3] = 255;
  }
  q.putImageData(d, 0, 0);
}
function post(t) {
  g.save();
  g.globalAlpha = 0.05;
  g.globalCompositeOperation = 'overlay';
  const ox = -((t * 977) % 256),
    oy = -((t * 613) % 256);
  for (let x = ox; x < W; x += 256) for (let y = oy; y < H; y += 256) g.drawImage(NZ, x, y);
  g.restore();
  const vg = g.createRadialGradient(W / 2, H * 0.48, H * 0.3, W / 2, H * 0.5, H * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(8,6,18,.32)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
}
// 途中でスマホの向きを変えたら、絵の大きさを画面に合わせ直す。星と雲も同じ割合の場所へ（2026-12-24 総点検93）
addEventListener('resize', () => {
  const w = innerWidth,
    h = innerHeight;
  if (!w || !h || (w === W && h === H)) return;
  const kx = w / W,
    ky = h / H;
  stars.forEach(s => {
    s[0] *= kx;
    s[1] *= ky;
  });
  clouds.forEach(c => {
    c.x *= kx;
    c.y *= ky;
  });
  W = w;
  H = h;
  CX = W / 2;
  CY0 = H * 0.8 + R;
  fitCv();
  window.render && window.render(AT);
});
let AT = 0,
  STILL = 0;
window.render = function (t) {
  TT = AT;
  if (t > TEND + 3 && window._e0 == null) window._e0 = AT;
  const D =
    dist(t) +
    (t > TEND ? eo((t - TEND) / 3) * 1.2 : 0) +
    (t > TEND + 3 && window._e0 != null ? (AT - window._e0) * 0.06 : 0);
  TH = SPEED * D;
  P = cl(t / 30.4);
  NIGHT = ss(25.1, 27.5, t);
  const zoom = ss(30.9, 33.5, t);
  SC = mix(1, 0.15, eo(zoom));
  VIS = zoom > 0 ? 3.3 : 0.42;
  const [top, bot] = skyAt(P);
  SKYB = bot;
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, rgb(top));
  gr.addColorStop(0.72, rgb(bot));
  gr.addColorStop(1, rgb(bot));
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  // stars
  const so = ss(25.9, 28.4, t);
  if (so > 0)
    stars.forEach(([x, y, r, tw]) => {
      g.fillStyle = rgb([255, 255, 255], so * (0.5 + 0.5 * Math.sin(t * 2 + tw * 9)));
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    });
  // sun & moon
  const sa = mix(Math.PI * 0.88, Math.PI * 0.05, cl(t / 26.4));
  const sx = CX + Math.cos(sa) * W * 0.62,
    sy = H * 0.66 - Math.sin(sa) * H * 0.26;
  const sc_ = lc('#fff3d6', '#ffb070', ss(19.9, 25.4, t));
  LD = sx < CX ? -1 : 1;
  glow(sx, sy, 140, sc_, 0.55);
  g.fillStyle = rgb(sc_);
  g.beginPath();
  g.arc(sx, sy, 26, 0, 7);
  g.fill();
  if (t > 25.4) {
    const ma = mix(Math.PI * 0.9, Math.PI * 0.66, ss(25.9, 33.9, t));
    const mx = CX + Math.cos(ma) * W * 0.6,
      my = H * 0.58 - Math.sin(ma) * H * 0.4;
    const mo = ss(25.9, 27.9, t);
    glow(mx, my, 90, [170, 195, 255], 0.3 * mo);
    if (!window.MC) {
      const c = document.createElement('canvas');
      c.width = c.height = 120;
      const q = c.getContext('2d');
      const gr = q.createRadialGradient(52, 58, 4, 60, 60, 40);
      gr.addColorStop(0, '#fbfcff');
      gr.addColorStop(1, '#d9e0ee');
      q.fillStyle = gr;
      q.beginPath();
      q.arc(60, 60, 38, 0, 7);
      q.fill();
      q.globalCompositeOperation = 'destination-out';
      q.beginPath();
      q.arc(78, 48, 34, 0, 7);
      q.fill();
      window.MC = c;
    }
    g.globalAlpha = mo;
    g.drawImage(MC, mx - 30, my - 30, 60, 60);
    g.globalAlpha = 1;
  }
  drawClouds(AT, top, bot);
  drawBirds(AT);
  {
    const t = AT;
    if (t > 8.6 && t < 19.5) {
      const k = (t - 8.6) / 10.9;
      const px = W + 90 - k * (W + 260),
        py = H * 0.3 + k * 26;
      const vis = ss(8.6, 9.2, t) * (1 - ss(18.9, 19.5, t)) * (1 - NIGHT);
      g.save();
      g.globalAlpha = vis;
      const tl = Math.min(260, (t - 8.6) * 60);
      const cg = g.createLinearGradient(px + 18, 0, px + 18 + tl, 0);
      cg.addColorStop(0, 'rgba(255,255,255,.75)');
      cg.addColorStop(1, 'rgba(255,255,255,0)');
      g.strokeStyle = cg;
      g.lineCap = 'round';
      for (const dy of [-1.6, 1.6]) {
        g.lineWidth = 2.2;
        g.beginPath();
        g.moveTo(px + 20, py + dy);
        g.lineTo(px + 20 + tl, py + dy - tl * 0.035);
        g.stroke();
      }
      g.translate(px, py);
      g.rotate(-0.035);
      const fb = g.createLinearGradient(0, -4, 0, 4);
      fb.addColorStop(0, '#ffffff');
      fb.addColorStop(1, '#b9c2cf');
      g.fillStyle = fb;
      g.beginPath();
      g.moveTo(-22, 0);
      g.quadraticCurveTo(-22, -3.4, -14, -3.6);
      g.lineTo(16, -3.2);
      g.lineTo(24, -10);
      g.lineTo(27, -10);
      g.lineTo(24, -2);
      g.lineTo(26, 1);
      g.quadraticCurveTo(10, 3.4, -14, 3.4);
      g.quadraticCurveTo(-22, 3.4, -22, 0);
      g.fill();
      g.fillStyle = '#c8cfd9';
      g.beginPath();
      g.moveTo(-4, 1);
      g.lineTo(8, 1);
      g.lineTo(14, 9);
      g.lineTo(10, 9);
      g.closePath();
      g.fill();
      g.fillStyle = '#9aa5b4';
      g.beginPath();
      g.ellipse(2, 4.2, 3.6, 1.6, 0, 0, 7);
      g.fill();
      g.fillStyle = '#c4283f';
      g.fillRect(-14, 0.8, 30, 0.9);
      g.fillStyle = '#3a4250';
      for (let i = 0; i < 9; i++) g.fillRect(-12 + i * 3.2, -1.6, 1.2, 1.1);
      g.fillStyle = '#2a303a';
      g.fillRect(-20, -1.8, 3, 1.4);
      g.restore();
    }
  }
  // world transform (zoom)
  const cyz = mix(CY0, H * 0.66, eo(zoom));
  CY = CY0;
  g.setTransform(DPR * SC, 0, 0, DPR * SC, DPR * (CX - CX * SC), DPR * (cyz - CY0 * SC));
  const dark = NIGHT * 0.85;
  const pg = g.createRadialGradient(CX, CY - R * 0.6, R * 0.2, CX, CY, R);
  pg.addColorStop(0, rgb(shade(hex('#ddd5c4'), NIGHT)));
  pg.addColorStop(1, rgb(shade(hex('#b9ae99'), NIGHT)));
  drawFuji(t, dark);
  back.forEach(o => TALL[o.type] && drawItem(o, dark));
  drawRail(dark, t);
  back.forEach(o => !TALL[o.type] && drawItem(o, dark));
  g.fillStyle = pg;
  g.beginPath();
  g.arc(CX, CY, R, 0, 7);
  g.fill();
  g.strokeStyle = rgb(shade(hex('#d8cfbe'), NIGHT));
  g.lineWidth = 12;
  g.beginPath();
  g.arc(CX, CY, R - 6, 0, 7);
  g.stroke();
  g.strokeStyle = rgb(shade(hex('#a39880'), NIGHT));
  g.lineWidth = 2;
  g.beginPath();
  g.arc(CX, CY, R - 12.5, 0, 7);
  g.stroke();
  g.strokeStyle = rgb(shade(hex('#8e9a78'), NIGHT));
  g.lineWidth = 10;
  g.beginPath();
  g.arc(CX, CY, R - 19, 0, 7);
  g.stroke();
  {
    const A0 = -Math.PI / 2 - TH;
    const sh = c => rgb(shade(hex(c), NIGHT * 0.9));
    g.strokeStyle = sh('#cfc6b4');
    g.lineWidth = 4;
    g.beginPath();
    g.arc(CX, CY, R - 26, 0, 7);
    g.stroke();
    const rg = g.createRadialGradient(CX, CY, R - 112, CX, CY, R - 28);
    rg.addColorStop(0, sh('#3b3c42'));
    rg.addColorStop(1, sh('#55565c'));
    g.strokeStyle = rg;
    g.lineWidth = 82;
    g.beginPath();
    g.arc(CX, CY, R - 69, 0, 7);
    g.stroke();
    if (!window.RPAT) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const q = c.getContext('2d');
      for (let i = 0; i < 900; i++) {
        q.fillStyle = `rgba(${Math.random() < 0.5 ? 255 : 0},${Math.random() < 0.5 ? 255 : 0},${Math.random() < 0.5 ? 255 : 0},${Math.random() * 0.08})`;
        q.fillRect(Math.random() * 128, Math.random() * 128, 1.5, 1.5);
      }
      window.RPAT = g.createPattern(c, 'repeat');
    }
    g.save();
    g.beginPath();
    g.arc(CX, CY, R - 28, 0, 7);
    g.arc(CX, CY, R - 110, 0, 7, true);
    g.clip();
    g.fillStyle = RPAT;
    g.fillRect(0, 0, W, H);
    g.restore();
    g.strokeStyle = `rgba(240,236,226,${0.75 - 0.35 * NIGHT})`;
    g.lineWidth = 2.4;
    g.setLineDash([30, 26]);
    g.beginPath();
    g.arc(CX, CY, R - 69, A0, A0 + 6.2831);
    g.stroke();
    g.setLineDash([]);
    g.strokeStyle = `rgba(240,236,226,${0.5 - 0.25 * NIGHT})`;
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(CX, CY, R - 33, 0, 7);
    g.stroke();
    g.beginPath();
    g.arc(CX, CY, R - 105, 0, 7);
    g.stroke();
    g.strokeStyle = sh('#c9bfad');
    g.lineWidth = 12;
    g.beginPath();
    g.arc(CX, CY, R - 116, 0, 7);
    g.stroke();
    g.strokeStyle = sh('#a59a84');
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(CX, CY, R - 110.5, 0, 7);
    g.stroke();
    if (zoom > 0) drawFace(dark, 1);
    else if (t > 19.9 && !FACE.cv && !window._fb) {
      window._fb = 1;
      setTimeout(buildFace, 400);
    }
    {
      g.strokeStyle = sh('#3f5a3a');
      g.lineWidth = 16;
      g.beginPath();
      g.arc(CX, CY, R - 131, 0, 7);
      g.stroke();
      g.strokeStyle = sh('#6f8f5a');
      g.lineWidth = 3;
      g.beginPath();
      g.arc(CX, CY, R - 124, 0, 7);
      g.stroke();
      const st = 9 / R;
      const a0 = TH - VIS - 0.05;
      for (let a = Math.floor(a0 / st) * st; a < TH + VIS + 0.05; a += st) {
        const n = Math.abs(Math.sin(a * R * 0.37) * 43758.5) % 1;
        at(a, () => {
          g.fillStyle = sh(n < 0.5 ? '#4f6f45' : '#5e7f50');
          g.beginPath();
          g.arc(0, 128 - n * 3, 6 + n * 3, 0, 7);
          g.fill();
          if (n > 0.86) {
            g.fillStyle = sh(n > 0.93 ? '#f3ead8' : '#e9a3b0');
            g.beginPath();
            g.arc(2, 124, 1.6, 0, 7);
            g.fill();
          }
        });
      }
      g.strokeStyle = 'rgba(15,20,10,.25)';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(CX, CY, R - 139, 0, 7);
      g.stroke();
    }
    for (let x = 300; x < 2 * Math.PI * R; x += 1500)
      at(x / R, () => {
        g.fillStyle = `rgba(242,238,230,${0.82 - 0.4 * NIGHT})`;
        for (let j = 0; j < 8; j++) g.fillRect(-56 + j * 14, 31, 8, 76);
      });
    for (let x = 1000; x < 2 * Math.PI * R; x += 1100)
      at(x / R, () => {
        g.fillStyle = sh('#2e2f34');
        g.beginPath();
        g.ellipse(0, 88, 14, 3.4, 0, 0, 7);
        g.fill();
        g.strokeStyle = sh('#6a6a70');
        g.lineWidth = 0.8;
        g.beginPath();
        g.ellipse(0, 88, 10, 2.2, 0, 0, 7);
        g.stroke();
      });
    if (NIGHT > 0) {
      lamps.forEach(l =>
        at(l.a, () => {
          g.save();
          g.globalCompositeOperation = 'lighter';
          g.scale(1, 0.18);
          glow(0, 330, 120, [255, 190, 110], 0.22 * NIGHT);
          g.restore();
        })
      );
    }
  }
  {
    const step = 46 / R;
    g.strokeStyle = rgb(shade(hex('#bfb4a0'), NIGHT));
    g.lineWidth = 1;
    const a0 = TH - VIS;
    for (let a = Math.floor(a0 / step) * step; a < TH + VIS; a += step) {
      const [x1, y1] = onRim(a, 0),
        [x2, y2] = onRim(a, -12);
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
    }
  }
  {
    const gr = g.createRadialGradient(CX, CY, R - 30, CX, CY, R - 200);
    gr.addColorStop(0, 'rgba(20,14,30,.12)');
    gr.addColorStop(1, 'rgba(20,14,30,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(CX, CY, R - 24, 0, 7);
    g.fill();
  }
  drawFence(dark);
  if (!window.SSC) drawTree(trees[0], dark);
  trees.filter(x => !x.front).forEach(x => drawTree(x, dark));
  lamps.forEach(l => drawLamp(l, dark));
  props.forEach(p => drawProp(p, dark));
  catsL.forEach(c => drawCat(c, dark));
  // folks
  const PS = 1.35,
    GA = Math.PI / (2 * 24 * 0.42);
  const fp = {};
  const S2 = myS(11.9),
    SL = myS(6.8);
  const T_ = t;
  const lvOff = mix(340, 54, eo((t - 2.8) / 1.6));
  const lvBase = SL - 54;
  folks.forEach((f, i) => {
    const t =
      f.role == 'lv'
        ? T_ + 10.4
        : f.role == 'g1' || f.role == 'g2' || f.role == 'g3'
          ? T_ - 0.7
          : f.role == 'pal'
            ? T_ - 13.3
            : f.role == 'to' || f.role == 'n1'
              ? T_ - 2.9
              : T_;
    let sx = f.s + f.v * Math.min(t, TEND),
      walk = f.v ? 1 : 0,
      ph = Math.abs(f.v || 0) * t * GA + i,
      face = f.v > 0 ? 1 : -1,
      turn = 0;
    const opt = {};
    if (f.role == 'pal') {
      // 旅先であとから来た人：左から来て、ピンの前で読み、もどっていく
      const sS = myS(18.3) - 126;
      const t0 = 5.0;
      if (t < 3.6 && W < 460) return;
      const go = Math.max(0, t - 8.0);
      const tr = sS - 66 * Math.max(0, t0 - t) - 50 * go;
      sx = tr;
      ph = (t < t0 ? tr : 2 * sS - tr) * GA;
      walk = t < t0 + 0.1 ? 1 - ss(t0 - 0.25, t0 + 0.05, t) : ss(8.0, 8.3, t);
      turn = ss(7.75, 8.1, t);
      opt.hold = t > 5.1 && t < 6.2;
      opt.phone = t >= 6.2 && t < 7.7;
      face = Math.cos(turn * Math.PI);
    }
    if (f.role == 'g1' || f.role == 'g2' || f.role == 'g3') {
      const off = { g1: 82, g2: 150, g3: -78 }[f.role];
      sx = S2 + off;
      face = off > 0 ? -1 : 1;
      if (f.role == 'g3') {
        if (t < 8.6) return;
        sx = S2 + off - 70 * Math.max(0, 9.7 - t);
        walk = t < 9.7 ? 1 - ss(9.5, 9.7, t) : 0;
        ph = sx * GA;
      }
      opt.hold = t > 9.7 && t < 12.1;
      opt.wave = t > 12.1 && t < 14.0;
    }
    if (f.role == 'lv') {
      if (t < 13.0) return;
      let tr;
      if (t < 17.0) {
        sx = myS(T_) - lvOff;
        tr = sx;
      } else if (t < 18.5) {
        sx = lvBase;
        tr = lvBase;
      } else {
        sx = lvBase - 50 * (t - 18.5);
        tr = lvBase + 50 * (t - 18.5);
      }
      ph = tr * GA;
      walk = t < 17 ? 1 : t < 18.5 ? 1 - ss(16.9, 17.2, t) : ss(18.5, 18.8, t);
      turn = ss(18.35, 18.65, t);
      face = Math.cos(turn * Math.PI);
      opt.phone = t < 16.9;
      opt.hold = t >= 16.9 && t < 17.85;
      opt.wave = (t > 17.85 && t < 18.5) || (t > 19.3 && t < 20.2);
      if (t > 19.1 && t < 20.3) {
        face = Math.cos(Math.PI * (1 - ss(19.1, 19.35, t) * (1 - ss(20.05, 20.3, t))));
        walk = 1 - ss(19, 19.2, t) * (1 - ss(20.1, 20.3, t));
        if (t > 19.15) sx = lvBase - 50 * (19.15 - 18.5) - 50 * Math.max(0, t - 20.2);
      }
    }
    if (f.role == 'to') opt.wave = t > 22.2 && t < 23.3;
    if (f.phone || f.role == 'n1') opt.phone = 1;
    const [x, y, q] = onRim(sx / R, 0);
    if (Math.abs(face) < 0.08) face = 0.08 * Math.sign(face || 1);
    fp[f.role || i] = [x + Math.sin(q) * 120 + Math.cos(q) * face * 14, y - Math.cos(q) * 120, q];
    if (Math.abs(q) > VIS) return;
    g.save();
    g.translate(x, y);
    g.rotate(q);
    g.scale(face * PS, PS);
    if (!walk) {
      g.translate(0, -Math.sin(t * 2.2 + i) * 0.6);
    }
    walk *= 1 - STILL;
    person(f, ph, walk, dark, opt);
    if (f.dog) drawDog(ph, dark);
    g.restore();
  });
  // me
  const stop = stopAt(t);
  const walk = (1 - stop) * (t < TEND ? 1 : 1 - ss(TEND, TEND + 0.6, t)) * (1 - STILL);
  const myPh = (D * PXS * GA) / PS;
  const meTurn = Math.max(ss(16.85, 17.2, t) * (1 - ss(20.5, 20.8, t)), ss(6.75, 7.05, t) * (1 - ss(8.05, 8.35, t)));
  let mf = Math.cos(meTurn * Math.PI);
  if (Math.abs(mf) < 0.08) mf = 0.08 * Math.sign(mf || 1);
  const holdMe = (t > 17.2 && t < 18.5) || (t > 10.4 && t < 12.8) || (t > 6.9 && t < 7.45);
  const waveMe = (t > 12.8 && t < 13.6) || (t > 7.45 && t < 8.1);
  const optMe = { phone: !holdMe && !waveMe && !(t > 18.4 && t < 20.7), hold: holdMe || waveMe, wave: waveMe };
  g.save();
  g.translate(CX, CY - R);
  g.scale(mf * PS, PS);
  person(
    { coat: '#1d1d22', sc: '#c4283f', hair: '#221d1d', hs: 'short', bag: 'cross', bagc: '#5a3e2e' },
    myPh,
    walk,
    dark * 0.6,
    optMe
  );
  g.restore();
  // みんなの日記のピン（地図のピンと同じ黒）
  if (t > 17.1 && t < 24) {
    const [x, y, q] = onRim((myS(18.3) - 62) / R, 0);
    fp.pin = [x + Math.sin(q) * 92, y - Math.cos(q) * 92, q];
    if (Math.abs(q) < VIS) drawPin(x, y, q, t);
  }
  trees.filter(x => x.front).forEach(x => drawTree(x, dark));
  {
    cars.filter(c => c.lane).forEach(c => drawCar(c, AT, dark));
    cars.filter(c => !c.lane).forEach(c => drawCar(c, AT, dark));
  }
  const meP = [CX + mf * 26, CY - R - 100];
  const P_ = { me: meP, ...fp };
  const fly = (t0, dur, A, B, lift) => {
    if (t > t0 && t < t0 + dur) {
      const a = P_[A],
        b = P_[B];
      if (!a || !b) return;
      const k = eo((t - t0) / dur);
      const p = arcp(a, b, k, lift);
      paper(
        p[0],
        p[1],
        k * 6.3 * (b[0] > a[0] ? 1 : -1),
        1.3 * ss(t0, t0 + 0.2, t) * (1 - ss(t0 + dur - 0.2, t0 + dur, t))
      );
    }
  };
  fly(17.2, 1.2, 'me', 'pin', 46);
  fly(18.55, 1.0, 'pin', 'pal', 40);
  fly(10.5, 1.0, 'me', 'g1', 60);
  fly(10.95, 1.0, 'g2', 'g3', 50);
  fly(11.4, 1.1, 'g3', 'me', 90);
  fly(11.8, 1.0, 'g1', 'g2', 50);
  fly(12.1, 1.0, 'me', 'g2', 80);
  fly(4.0, 1.2, 'me', 'lv', 50);
  fly(5.3, 1.2, 'lv', 'me', 50);
  const to = fp.to;
  {
    const t = T_ - 2.9;
    if (t > 19.5 && t < 22.5) {
      const base = [CX + 34, CY - R - 200];
      const k = eo((t - 21.1) / 1.3);
      const p = t < 21.1 ? base : arcp(base, [to[0], to[1]], k, 120);
      const s_ = (t < 21.1 ? eo((t - 19.5) / 0.35) * 1.6 : mix(1.6, 0.8, k)) * (1 - ss(22.2, 22.5, t));
      const seal = t > 20.3 ? mix(2.4, 1, eo((t - 20.3) / 0.2)) : 0;
      envelope(
        p[0],
        p[1],
        t > 21.1 ? Math.sin(k * Math.PI) * 0.4 : 0,
        s_,
        eo((t - 19.8) / 0.45),
        seal,
        0,
        (t > 20.3 && t < 20.9 ? 0.7 * (1 - ss(20.35, 20.9, t)) : 0) + (t > 21.1 ? 0.35 : 0)
      );
    }
    if (t > 23.6 && t < 27.9) {
      const srcs = [
        [fp.n1[0], fp.n1[1]],
        [to[0], to[1]],
        [-40, CY - R - 160],
        [W + 40, CY - R - 120]
      ];
      srcs.forEach((src, i) => {
        const st = 23.6 + i * 0.2;
        if (t < st) return;
        const k = eo((t - st) / 1.4);
        const slot = [CX + (i - 1.5) * 66, CY - R - 250 - (i % 2) * 20];
        const p = arcp(src, slot, k, 90);
        const op = ss(25.6, 26.0, t);
        const s_ = mix(0.4, 1.2, k) * (1 - ss(27.5, 27.9, t));
        envelope(
          p[0],
          p[1],
          (1 - k) * (i - 1.5) * 0.5,
          s_ * (1 + 0.25 * op),
          1 - op,
          op < 0.5 ? 1 : 0,
          op,
          0.25 + op * (1 - 0.5 * ss(26.1, 27.3, t)),
          i
        );
      });
      const fl = ss(25.6, 25.85, t) * (1 - ss(25.9, 26.7, t));
      if (fl > 0) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        glow(CX, CY - R - 255, 320, [255, 210, 150], fl * 0.5);
        g.restore();
      }
    }
  }
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  post(t);
  caps.forEach(([id, a, b]) => {
    document.getElementById(id).style.opacity = ss(a, a + 0.5, t) * (1 - ss(b - 0.4, b, t));
  });
  document.getElementById('fin').style.opacity = ss(32.3, 33.1, t);
};

// [止まる時刻, 案内の文, 止まる何秒前から案内を出すか]。案内が出てからの長押しだけを数える。止まる前に押し終えたら、止まらずに続く
const STOPP = [
  [0, '長押しで、はじめる', 0],
  [7.6, '長押しで、次へ', 3],
  [13.2, '長押しで、次へ', 1.2],
  [20.0, '長押しで、次へ', 1.2],
  [23.15, '長押しで、封をする', 0],
  [28.45, '長押しで、ひらく', 0],
  [33.6, '長押しで、はじめる', 0]
];
let T = 0,
  pi = 0,
  paused = false,
  holding = false,
  h0 = 0,
  last = 0,
  doneF = false;
const HOLD = 650,
  EARLY = 500, // 案内が出る直前に押した指は、このぶん（ミリ秒）だけ前まで認める。最初の場面だけは認めない（読みこみ中に触れた指のため）
  RC = 163.4;
const hint = document.getElementById('hint'),
  ht = document.getElementById('ht'),
  rf = document.getElementById('rf');

// ---- sound (original, generated) ----
let AC = null,
  MG = null,
  muted = (() => {
    try {
      return localStorage.getItem('duari:snd') === '0';
    } catch (_) {
      return false;
    }
  })();
const BPM = 84,
  SPB = 60 / BPM / 2;
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
function tone(f, t0, dur, vol, type = 'sine', dest) {
  const o = AC.createOscillator(),
    gn = AC.createGain();
  o.type = type;
  o.frequency.value = f;
  gn.gain.setValueAtTime(0, t0);
  gn.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  gn.gain.exponentialRampToValueAtTime(vol * 0.35, t0 + 0.25);
  gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(gn);
  gn.connect(dest || MG);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}
function startAudio() {
  if (AC) return;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    const lp = AC.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    MG = AC.createGain();
    MG.gain.value = 0;
    MG.connect(lp);
    const dl = AC.createDelay();
    dl.delayTime.value = SPB * 3;
    const fb = AC.createGain();
    fb.gain.value = 0.28;
    const wet = AC.createGain();
    wet.gain.value = 0.22;
    MG.connect(dl);
    dl.connect(fb);
    fb.connect(dl);
    dl.connect(wet);
    wet.connect(lp);
    lp.connect(AC.destination);
    MG.gain.linearRampToValueAtTime(muted ? 0 : 0.5, AC.currentTime + 1.5);
  } catch (_) {
    AC = null;
  }
}
let amb = null,
  nextChirp = 0;
function schedule() {
  if (!AC) return;
  if (!amb) {
    const n = AC.createBuffer(1, AC.sampleRate * 4, AC.sampleRate),
      d = n.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) {
      b = b * 0.985 + (Math.random() * 2 - 1) * 0.015;
      d[i] = b * 3;
    }
    amb = AC.createBufferSource();
    amb.buffer = n;
    amb.loop = true;
    const lp = AC.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    amb.connect(lp);
    lp.connect(MG);
    amb.start();
  }
  const morning = T < 14 && NIGHT < 0.2;
  if (morning && AC.currentTime > nextChirp) {
    const t0 = AC.currentTime + 0.05;
    const f0 = 2600 + Math.random() * 1400;
    for (let k = 0; k < 2 + ((Math.random() * 3) | 0); k++) {
      const o = AC.createOscillator(),
        gn = AC.createGain();
      o.type = 'sine';
      const tt = t0 + k * 0.13;
      o.frequency.setValueAtTime(f0, tt);
      o.frequency.exponentialRampToValueAtTime(f0 * 1.35, tt + 0.06);
      gn.gain.setValueAtTime(0, tt);
      gn.gain.linearRampToValueAtTime(0.05, tt + 0.01);
      gn.gain.exponentialRampToValueAtTime(0.0001, tt + 0.09);
      o.connect(gn);
      gn.connect(MG);
      o.start(tt);
      o.stop(tt + 0.12);
    }
    nextChirp = AC.currentTime + 1.2 + Math.random() * 2.5;
  }
}
function sfxStamp() {
  if (!AC || muted) return;
  const t0 = AC.currentTime;
  const o = AC.createOscillator(),
    gn = AC.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(140, t0);
  o.frequency.exponentialRampToValueAtTime(48, t0 + 0.25);
  gn.gain.setValueAtTime(0.7, t0);
  gn.gain.exponentialRampToValueAtTime(0.001, t0 + 0.35);
  o.connect(gn);
  gn.connect(AC.destination);
  o.start(t0);
  o.stop(t0 + 0.4);
  noise(t0, 0.12, 0.25, 900);
}
function noise(t0, dur, vol, fq) {
  const n = AC.createBuffer(1, AC.sampleRate * dur, AC.sampleRate),
    d = n.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = AC.createBufferSource();
  src.buffer = n;
  const bp = AC.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = fq;
  const gn = AC.createGain();
  gn.gain.value = vol;
  src.connect(bp);
  bp.connect(gn);
  gn.connect(AC.destination);
  src.start(t0);
}
function sfxPage() {
  if (!AC || muted) return;
  noise(AC.currentTime, 0.28, 0.14, 2400);
}
function sfxOpen() {
  if (!AC || muted) return;
  const t0 = AC.currentTime;
  [72, 76, 79, 84, 88].forEach((m, i) => tone(mtof(m), t0 + i * 0.07, 1.4, 0.05, 'sine', AC.destination));
}
const SFX = [
  [4.0, sfxPage],
  [5.3, sfxPage],
  [10.5, sfxPage],
  [11.4, sfxPage],
  [12.1, sfxPage],
  [17.2, sfxPage],
  [18.5, sfxPage],
  [23.2, sfxStamp],
  [28.5, sfxOpen]
];
let sfxI = 0;
document.getElementById('snd').classList.toggle('off', muted);
document.getElementById('snd').onclick = e => {
  e.stopPropagation();
  muted = !muted;
  e.currentTarget.classList.toggle('off', muted);
  if (AC) {
    MG.gain.cancelScheduledValues(AC.currentTime);
    MG.gain.linearRampToValueAtTime(muted ? 0 : 0.55, AC.currentTime + 0.3);
  }
};
const FIRST = new URLSearchParams(location.search).get('first') === '1',
  IN = document.getElementById('intro');
if (FIRST) {
  let n = '';
  try {
    n = JSON.parse(localStorage.getItem('duari:myname') || '""');
  } catch (_) {}
  IN.querySelector('p').textContent = (n ? n + 'さん、' : '') + 'ようこそ。';
  IN.hidden = false;
  STOPP[STOPP.length - 1][1] = '長押しで、次へ';
}
const finish = () => {
  if (doneF) return;
  doneF = true;
  if (AC) {
    MG.gain.linearRampToValueAtTime(0, AC.currentTime + 0.4);
  }
  if (window.parent !== window) {
    try {
      parent.postMessage({ duariStory: 'done' }, '*');
    } catch (_) {}
  } else {
    setTimeout(() => location.replace(FIRST ? './#storydone' : './#settings'), 450);
  }
};
document.getElementById('skip').onclick = e => {
  e.stopPropagation();
  finish();
};
const down = e => {
  const t = e.target && e.target.closest && e.target.closest('#skip,#snd');
  if (t) return;
  if (e.cancelable) e.preventDefault();
  startAudio();
  if (AC && AC.state === 'suspended') AC.resume();
  if (holding) return;
  holding = true;
  h0 = performance.now();
};
const up = () => {
  holding = false;
  rf.style.strokeDashoffset = RC;
};
let touchMode = false;
addEventListener(
  'touchstart',
  e => {
    touchMode = true;
    down(e);
  },
  { passive: false }
);
addEventListener(
  'touchend',
  e => {
    if (!e.touches.length) up();
  },
  { passive: false }
);
addEventListener('touchcancel', e => {
  if (!e.touches.length) up();
});
addEventListener('touchmove', e => e.preventDefault(), { passive: false });
addEventListener(
  'pointerdown',
  e => {
    if (touchMode || e.pointerType === 'touch') return;
    down(e);
  },
  { passive: false }
);
addEventListener('pointerup', e => {
  if (touchMode || e.pointerType === 'touch') return;
  up();
});
addEventListener('mouseup', () => {
  if (!touchMode) up();
});
addEventListener('contextmenu', e => e.preventDefault());
let hintAt = 0, // 案内を出した時刻。0 は、まだ出していない
  errShown = false;
function showErr(m) {
  console.error(m);
  if (errShown || !/[?&]debug/.test(location.search)) return;
  errShown = true;
  const d = document.createElement('div');
  d.style.cssText =
    'position:fixed;left:8px;right:8px;bottom:calc(env(safe-area-inset-bottom,0px) + 8px);z-index:20;color:#fff;background:rgba(160,20,40,.85);font:12px/1.4 -apple-system,sans-serif;padding:6px 8px;border-radius:8px';
  d.textContent = 'エラー: ' + m;
  document.body.appendChild(d);
}
addEventListener('error', e => showErr((e.message || '') + ' ' + (e.lineno || '')));
addEventListener('unhandledrejection', e => showErr(String(e.reason)));
let FQ = [],
  FN = 0,
  FL = 0;
function slowCheck(now) {
  if (DPR <= 2 || FN < 0) return;
  if (FL && ++FN > 15) FQ.push(now - FL);
  FL = now;
  if (FQ.length >= 40) {
    const m = FQ.sort((a, b) => a - b)[20];
    FN = -1;
    FQ = [];
    if (m > 21) {
      DPR = 2;
      fitCv();
    }
  }
}
function loop(now) {
  requestAnimationFrame(loop);
  try {
    slowCheck(now);
    loop1(now);
  } catch (err) {
    showErr(err.message + ' ' + (err.stack || '').split('\n')[0]);
  }
}
function loop1(now) {
  const dt = Math.min(0.05, (now - (last || now)) / 1000);
  last = now;
  AT += dt;
  if (!paused) {
    T += dt;
    const p = STOPP[pi];
    if (p && !hintAt && T >= p[0] - p[2]) {
      hintAt = now;
      ht.textContent = p[1];
      hint.classList.add('on');
    }
    if (p && T >= p[0]) {
      T = p[0];
      paused = true;
    }
  }
  if (holding && hintAt && h0 >= hintAt - (pi ? EARLY : 0)) {
    const k = Math.min(1, Math.max(0, now - Math.max(h0, hintAt)) / HOLD);
    rf.style.strokeDashoffset = RC * (1 - k);
    if (k >= 1) {
      holding = false;
      rf.style.strokeDashoffset = RC;
      hint.classList.remove('on');
      if (pi === STOPP.length - 1) {
        finish();
      } else {
        paused = false;
        hintAt = 0;
        pi++;
        IN.classList.add('out');
      }
    }
  }
  const stillTarget = paused && stopAt(T) < 0.5 && T < TEND ? 1 : 0;
  STILL += (stillTarget - STILL) * Math.min(1, dt * 6);
  while (sfxI < SFX.length && T >= SFX[sfxI][0]) {
    SFX[sfxI][1]();
    sfxI++;
  }
  schedule();
  render(T);
}
Promise.race([
  Promise.all([document.fonts.ready, WAXI.decode().catch(() => {})]), // 富士山の絵は3つめの場面で使うので、待たない
  new Promise(r => setTimeout(r, 1200)) // 黒い画面を長く見せない（2026-12-27 点検90）。字や絵が遅れても、先に始める
]).then(() => {
  render(0);
  document.getElementById('ld').classList.add('out');
  requestAnimationFrame(loop);
});
