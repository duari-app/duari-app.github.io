// procedural sprites: trees & clouds (pre-rendered)
(function () {
  let sd = 1;
  const R_ = () => {
    sd = (sd * 16807) % 2147483647;
    return sd / 2147483647;
  };
  const gauss = () => {
    let u = 0;
    for (let i = 0; i < 4; i++) u += R_();
    return (u - 2) / 2;
  };
  const hx = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const mixc = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const ramp = (cols, f) => {
    f = Math.max(0, Math.min(1, f)) * (cols.length - 1);
    const i = Math.min(cols.length - 2, Math.floor(f));
    return mixc(cols[i], cols[i + 1], f - i);
  };
  const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const K = 2; // sprite pixel scale
  function nightOf(cv) {
    const n = document.createElement('canvas');
    n.width = cv.width;
    n.height = cv.height;
    const q = n.getContext('2d');
    q.drawImage(cv, 0, 0);
    q.globalCompositeOperation = 'source-atop';
    q.fillStyle = 'rgba(10,14,38,.8)';
    q.fillRect(0, 0, n.width, n.height);
    return n;
  }
  function branch(q, x, y, ang, len, wid, depth, tips, col, spread) {
    const x2 = x + Math.sin(ang) * len,
      y2 = y - Math.cos(ang) * len;
    const mx = (x + x2) / 2 + gauss() * len * 0.12,
      my = (y + y2) / 2;
    q.strokeStyle = col;
    q.lineCap = 'round';
    q.lineWidth = wid;
    q.beginPath();
    q.moveTo(x, y);
    q.quadraticCurveTo(mx, my, x2, y2);
    q.stroke();
    if (depth <= 0 || len < 6) {
      tips.push([x2, y2, depth]);
      return;
    }
    const n = 2 + (R_() < 0.4 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const a = ang + (i - (n - 1) / 2) * spread + gauss() * 0.25;
      branch(q, x2, y2, a, len * (0.68 + R_() * 0.14), wid * 0.66, depth - 1, tips, col, spread);
    }
    if (depth < 3) tips.push([x2, y2, depth + 1]);
  }
  function leafDab(q, x, y, s, rot, c, a) {
    q.save();
    q.translate(x, y);
    q.rotate(rot);
    q.fillStyle = css(c, a);
    q.beginPath();
    q.ellipse(0, 0, s, s * 0.55, 0, 0, 7);
    q.fill();
    q.restore();
  }
  function foliage(q, clusters, cols, dens, lx, ly, W, H, base) {
    // pass 1: depth (dark), pass 2: lit
    const all = [];
    for (const [cx, cy, r] of clusters) {
      const n = Math.round(r * r * dens);
      for (let i = 0; i < n; i++) {
        const ang = R_() * 6.283,
          rr = Math.sqrt(R_()) * r;
        const x = cx + Math.cos(ang) * rr * 1.05,
          y = cy + Math.sin(ang) * rr * 0.85;
        const nx = (x - cx) / r,
          ny = (y - cy) / r;
        let f = 0.45 + (nx * lx + ny * ly) * 0.45 + (1 - (y - (base - H)) / H) * 0.25 + gauss() * 0.12; // light + height
        const edge = rr / r;
        f -= (1 - edge) * 0.12;
        all.push([y + -f * 6, x, y, f, edge]);
      }
    }
    all.sort((a, b) => a[3] - b[3]);
    for (const [, x, y, f, edge] of all) {
      const s = (1.6 + R_() * 2.0) * K;
      leafDab(q, x, y, s, R_() * 6.283, ramp(cols, f), 0.9);
    }
  }
  function makeTree(kind, seed, sz) {
    sd = seed * 7919 + 13;
    const Ww = 240 * sz,
      Hh = 260 * sz;
    const cv = document.createElement('canvas');
    cv.width = Ww * K;
    cv.height = Hh * K;
    const q = cv.getContext('2d');
    const bx = cv.width / 2,
      by = cv.height - 4 * K;
    const lx = -0.62,
      ly = -0.78;
    const bark = ['#3a2c25', '#5a463a', '#7d6655'].map(hx);
    if (kind == 'round' || kind == 'cherry') {
      const tips = [];
      const trunkH = (kind == 'cherry' ? 52 : 62) * sz * K;
      // trunk with gradient
      const tg = q.createLinearGradient(bx - 8 * K, 0, bx + 8 * K, 0);
      tg.addColorStop(0, css(bark[2]));
      tg.addColorStop(1, css(bark[0]));
      q.strokeStyle = tg;
      q.lineCap = 'round';
      q.lineWidth = 9 * sz * K;
      q.beginPath();
      q.moveTo(bx, by);
      q.quadraticCurveTo(bx + gauss() * 6 * K, by - trunkH * 0.5, bx + gauss() * 4 * K, by - trunkH);
      q.stroke();
      const topx = bx,
        topy = by - trunkH;
      for (let i = 0; i < 3; i++)
        branch(
          q,
          topx,
          topy,
          (i - 1) * 0.55 + gauss() * 0.15,
          (kind == 'cherry' ? 42 : 36) * sz * K,
          6 * sz * K,
          3,
          tips,
          css(bark[1]),
          kind == 'cherry' ? 0.62 : 0.5
        );
      const clusters = tips
        .filter(t => t[1] < topy + 10 * K)
        .map(([x, y, d]) => [
          x + gauss() * 4 * K,
          y - 8 * K,
          (kind == 'cherry' ? 20 : 24) * sz * K * (0.8 + R_() * 0.5)
        ]);
      // add crown fill
      const cy0 = topy - 52 * sz * K;
      for (let i = 0; i < 9; i++)
        clusters.push([bx + gauss() * 40 * sz * K, cy0 + gauss() * 26 * sz * K, (kind == 'cherry' ? 20 : 26) * sz * K]);
      const cols =
        kind == 'cherry'
          ? ['#8a4a5a', '#b8707f', '#d996a5', '#efbdc7', '#fde6ea', '#ffffff'].map(hx)
          : ['#101d15', '#1b3023', '#2a4630', '#3f603f', '#62824f', '#93ab6c'].map(hx);
      foliage(q, clusters, cols, kind == 'cherry' ? 0.05 : 0.07, lx, ly, cv.width, by - topy + 120 * sz * K, by);
      if (kind == 'cherry') {
        // visible twigs over blossoms
        q.globalAlpha = 0.55;
        const t2 = [];
        branch(q, topx, topy, -0.3, 30 * sz * K, 2.2 * sz * K, 2, t2, css(bark[0]), 0.7);
        q.globalAlpha = 1;
      }
    } else if (kind == 'pine') {
      // conifer (cedar-like)
      const tg = q.createLinearGradient(bx - 5 * K, 0, bx + 5 * K, 0);
      tg.addColorStop(0, css(bark[2]));
      tg.addColorStop(1, css(bark[0]));
      q.fillStyle = tg;
      q.fillRect(bx - 4 * sz * K, by - 170 * sz * K, 8 * sz * K, 170 * sz * K);
      const cols = ['#0f1f17', '#1b3124', '#294733', '#3d5f44', '#5e7d5a'].map(hx);
      const tiers = 9;
      for (let i = 0; i < tiers; i++) {
        const k = i / (tiers - 1);
        const ty = by - (24 + k * 158) * sz * K;
        const w = (62 * (1 - k) + 10) * sz * K;
        const clusters = [];
        for (let j = -3; j <= 3; j++) {
          const x = bx + (j / 3) * w * 0.9;
          clusters.push([x, ty + Math.abs(j / 3) * 10 * sz * K, (10 + (1 - Math.abs(j / 3)) * 6) * sz * K]);
        }
        const all = [];
        for (const [cx, cy, r] of clusters) {
          for (let n = 0; n < r * r * 0.32; n++) {
            const x = cx + gauss() * r,
              y = cy + gauss() * r * 0.45;
            let f = 0.45 + ((x - bx) / w) * lx * 0.35 + gauss() * 0.12 - 0.1 * (1 - k);
            all.push([f, x, y]);
          }
        }
        all.sort((a, b) => a[0] - b[0]);
        for (const [f, x, y] of all) {
          q.strokeStyle = css(ramp(cols, f), 0.9);
          q.lineWidth = 1.1 * K;
          q.beginPath();
          const a = (x < bx ? -1 : 1) * (1.1 + gauss() * 0.35);
          q.moveTo(x, y);
          q.lineTo(x + Math.sin(a) * 4.5 * K, y + Math.cos(a) * 3.2 * K);
          q.stroke();
        }
      }
    } else {
      // cypress / columnar
      q.fillStyle = css(bark[1]);
      q.fillRect(bx - 3 * sz * K, by - 30 * sz * K, 6 * sz * K, 30 * sz * K);
      const cols = ['#0f2018', '#1c3526', '#2d4e37', '#46694b', '#6f8d63'].map(hx);
      const clusters = [];
      for (let i = 0; i < 14; i++) {
        const k = i / 13;
        const y = by - (26 + k * 150) * sz * K;
        const w = (20 * Math.sin(Math.PI * (0.15 + k * 0.85)) + 6) * sz * K;
        clusters.push([bx + gauss() * 3 * K, y, w]);
      }
      foliage(q, clusters, cols, 0.09, lx, ly, cv.width, 170 * sz * K, by);
    }
    return { day: cv, night: nightOf(cv), w: Ww, h: Hh };
  }
  function makeCloud(seed, w) {
    sd = seed * 104729 + 7;
    const h = Math.round(w * 0.6);
    const PW = Math.round(w * 1.2),
      PH = Math.round(h * 1.2);
    const P = new Uint8Array(512);
    for (let i = 0; i < 256; i++) P[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = (R_() * (i + 1)) | 0;
      [P[i], P[j]] = [P[j], P[i]];
    }
    for (let i = 0; i < 256; i++) P[i + 256] = P[i];
    const fade = t => t * t * (3 - 2 * t);
    const hv = (x, y) => P[P[x & 255] + (y & 255)] / 255;
    const vn = (x, y) => {
      const xi = Math.floor(x),
        yi = Math.floor(y),
        xf = x - xi,
        yf = y - yi;
      const u = fade(xf),
        v = fade(yf);
      return (
        (hv(xi, yi) * (1 - u) + hv(xi + 1, yi) * u) * (1 - v) + (hv(xi, yi + 1) * (1 - u) + hv(xi + 1, yi + 1) * u) * v
      );
    };
    const fbm = (x, y) => {
      let s = 0,
        a = 0.5,
        f = 1;
      for (let o = 0; o < 5; o++) {
        s += a * vn(x * f, y * f);
        a *= 0.5;
        f *= 2.03;
      }
      return s;
    };
    // blobs envelope
    const base = 0.8;
    const blobs = [];
    const nb = 7 + ((R_() * 4) | 0);
    for (let i = 0; i < nb; i++) {
      const u = (i / (nb - 1) - 0.5) * 1.4 + gauss() * 0.08;
      const hh = Math.pow(Math.max(0.15, 1 - Math.abs(u) / 0.8), 0.8) * (0.75 + R_() * 0.35);
      const br = 0.1 + hh * 0.13;
      blobs.push([0.5 + u * 0.33, base - br * 0.7 - hh * 0.22, br]);
    }
    const ox = R_() * 100,
      oy = R_() * 100;
    const D = new Float32Array(PW * PH);
    const dens = (x, y) => {
      const nx = x / PW,
        ny = y / PH;
      let e = 0;
      for (const [bx, by, br] of blobs) {
        const dx = (nx - bx) / br,
          dy = ny < by ? (ny - by) / (br * 0.9) : Math.max(0, ny - base) / (br * 0.9);
        e = Math.max(e, 1 - Math.sqrt(dx * dx + dy * dy));
      }
      const n = fbm(nx * 6 + ox, ny * 6 + oy);
      if (e <= 0) return -1;
      let d = e * 1.7 + (n - 0.5) * 1.15 * Math.min(1, e * 2.5 + 0.35) - 0.12;
      const bf = (ny - base) / 0.05;
      if (bf > 0) d -= bf * bf * 0.6;
      return d;
    };
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) D[y * PW + x] = dens(x, y);
    const L = new Float32Array(PW * PH);
    const lx = -0.55,
      ly = -0.85;
    for (let y = 0; y < PH; y++)
      for (let x = 0; x < PW; x++) {
        const i = y * PW + x;
        if (D[i] <= 0) continue;
        let acc = 0;
        for (let k = 1; k <= 6; k++) {
          const sx = Math.round(x + lx * k * PW * 0.018),
            sy = Math.round(y + ly * k * PH * 0.03);
          if (sx < 0 || sy < 0 || sx >= PW || sy >= PH) continue;
          acc += Math.max(0, D[sy * PW + sx]);
        }
        L[i] = Math.exp(-acc * 0.28);
      }
    const variants = {
      day: ['#ffffff', '#e6ebf3', '#8e9cb6'],
      dusk: ['#fff1e4', '#f2b49c', '#7e6189'],
      night: ['#66708f', '#434b6a', '#1e2440']
    };
    const out = { w, h };
    for (const k in variants) {
      const [li, mi, sh] = variants[k].map(hx);
      const c = document.createElement('canvas');
      c.width = PW;
      c.height = PH;
      const q = c.getContext('2d');
      const im = q.createImageData(PW, PH);
      for (let y = 0; y < PH; y++)
        for (let x = 0; x < PW; x++) {
          const i = y * PW + x;
          const d = D[i];
          if (d <= 0) continue;
          const l = L[i];
          const bot = Math.max(0, (y / PH - 0.55) / 0.3);
          let col = l > 0.5 ? mixc(mi, li, (l - 0.5) * 2) : mixc(sh, mi, l * 2);
          col = mixc(col, sh, Math.min(1, bot) * 0.35);
          const a = Math.min(1, d * 2.2);
          const j = i * 4;
          im.data[j] = col[0];
          im.data[j + 1] = col[1];
          im.data[j + 2] = col[2];
          im.data[j + 3] = a * 255;
        }
      q.putImageData(im, 0, 0);
      out[k] = c;
    }
    return out;
  }
  window.SPR = { makeTree, makeCloud };
})();
