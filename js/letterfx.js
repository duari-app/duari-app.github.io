/* ---------- 手紙の画面の動き（2026-12-24 見本をユーザーが見て「いれよ」）----------
   1. 開封の時刻ちょうど：残り10秒で封筒が下へさがり、数字が紙のようにめくれ、0で封筒が1通ずつすべりこむ（封のまま）
   2. 画面を開いているあいだに友だちの手紙が届く　3. リアクションが便せんに押される
   決まり：動かすのは位置・大きさ・傾き・透けかただけ。数字だけは小さい canvas に描く（めくれているあいだだけ動く）。いつ動かすかは app.js が決める */
window.LFX = (() => {
  const cl = u => Math.min(1, Math.max(0, u)),
    seg = (t, a, b) => cl((t - a) / (b - a)),
    mj = u => u * u * u * (10 - 15 * u + 6 * u * u),
    mix = (a, b, q) => a + (b - a) * q;
  const keys = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n)),
    done = a => a.finished.catch(() => {});

  // 紙のようにめくれる数字。上半分の紙が、上のふちから遅れてしなりながら手前に倒れ、裏に刷ってある次の数字が出る。
  // 紙の面を画面の点にそろえた細い横の帯に分けて描くので、つなぎ目の線が出ない
  function flip(el) {
    const n = el.firstChild,
      txt = el.textContent,
      b = el.getBoundingClientRect(),
      cs = getComputedStyle(el),
      H = b.height,
      hg = H / 2,
      P = H * 9,
      PD = Math.ceil(H * 0.35),
      K = Math.min(3, Math.max(2, Math.round(devicePixelRatio || 1))),
      GP = 6,
      lag = 0.16,
      ls = parseFloat(cs.letterSpacing) || 0;
    const xs = [...txt].map((_, i) => {
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + 1);
        const q = r.getBoundingClientRect();
        return [q.left - b.left, q.width];
      }),
      W = xs.at(-1)[0] + xs.at(-1)[1];
    if (cs.position === 'static') el.style.position = 'relative';
    const cv = document.createElement('canvas');
    cv.width = (W + PD * 2) * K;
    cv.height = (H + PD * 2) * K;
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = `position:absolute;left:${-PD}px;top:${-PD}px;width:${W + PD * 2}px;height:${H + PD * 2}px;max-width:none;pointer-events:none;display:none`;
    el.append(cv);
    const g = cv.getContext('2d'),
      font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`,
      col = cs.color,
      cache = {};
    const glyph = (c, w) =>
      cache[c + w] ||
      (cache[c + w] = (() => {
        const o = document.createElement('canvas');
        o.width = Math.ceil((w + GP * 2) * K);
        o.height = Math.ceil(H * K);
        const q = o.getContext('2d');
        q.scale(K, K);
        q.font = font;
        q.fillStyle = col;
        q.textAlign = 'center';
        const m = q.measureText('0'),
          zi = [...txt].findIndex(d => /\d/.test(d)),
          z = Math.min(1.15, Math.max(0.85, xs[zi][1] / (m.width + ls)));
        q.translate(GP + (w - ls) / 2, hg + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2);
        q.scale(z, 1);
        q.fillText(c, 0, 0);
        return o;
      })());
    let cur = txt,
      raf = 0,
      over = null;
    const paint = (from, list) => {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, cv.width, cv.height);
      g.setTransform(K, 0, 0, K, PD * K, PD * K);
      const half = (c, x, w, up) =>
          g.drawImage(glyph(c, w), 0, up ? 0 : hg * K, (w + GP * 2) * K, hg * K, x - GP, up ? 0 : hg, w + GP * 2, hg),
        mv = [];
      [...from].forEach((c, i) => {
        const [x, w] = xs[i],
          o = list.find(o => o.i === i);
        if (!o || o.p <= 0 || o.p >= 1) {
          g.drawImage(glyph(o && o.p >= 1 ? o.to : c, w), x - GP, 0, w + GP * 2, H);
          return;
        }
        half(o.to, x, w, 1);
        half(c, x, w, 0);
        mv.push([c, o, x, w, x - ls / 2]);
      });
      const th = (p, k) => Math.PI * mj(Math.pow(cl((p - lag * k) / (1 - lag)), 1.12));
      for (const [, o, , w, e] of mv) {
        const A = th(o.p, 0.5),
          d = (180 * A) / Math.PI;
        let q = g.createLinearGradient(0, 0, 0, hg);
        q.addColorStop(0, 'rgba(10,9,9,.15)');
        q.addColorStop(1, 'rgba(10,9,9,1)');
        g.globalAlpha = 0.75 * (1 - seg(d, 0, 115));
        g.fillStyle = q;
        g.fillRect(e, 0, w, hg);
        q = g.createLinearGradient(0, hg, 0, H);
        q.addColorStop(0, 'rgba(10,9,9,1)');
        q.addColorStop(1, 'rgba(10,9,9,.2)');
        g.globalAlpha = 0.65 * Math.pow(Math.sin(A), 1.2) * seg(d, 15, 110);
        g.fillStyle = q;
        g.fillRect(e, hg, w, hg);
        g.globalAlpha = 1;
      }
      for (const [c, o, x, w, e] of mv) {
        const M = Math.max(8, Math.round(hg * 1.5)),
          ds = hg / M,
          R = [],
          cx = W / 2;
        let y = 0,
          z = 0;
        for (let j = 0; j < M; j++) {
          const a = th(o.p, (j + 0.5) / M),
            y1 = y - Math.cos(a) * ds,
            z1 = z + Math.sin(a) * ds,
            k0 = P / (P - z),
            k1 = P / (P - z1);
          R.push({
            j,
            a,
            Y0: Math.round((hg + y * k0) * K) / K,
            Y1: Math.round((hg + y1 * k1) * K) / K,
            k: (k0 + k1) / 2,
            z
          });
          y = y1;
          z = z1;
        }
        R.sort((p, q) => p.z - q.z);
        for (const r of R) {
          const up = r.Y1 < r.Y0,
            t = Math.min(r.Y0, r.Y1),
            h = Math.abs(r.Y1 - r.Y0);
          if (!h) continue;
          const sn = Math.sin(r.a),
            l = Math.round(10 + 30 * sn),
            X = v => cx + (v - cx) * r.k;
          g.fillStyle = `rgb(${l},${l - 1},${l - 1})`;
          g.fillRect(X(e), t, w * r.k, h);
          g.drawImage(
            glyph(up ? c : o.to, w),
            0,
            (up ? hg - (r.j + 1) * ds : hg + r.j * ds) * K,
            (w + GP * 2) * K,
            ds * K,
            X(x - GP),
            t,
            (w + GP * 2) * r.k,
            h
          );
          g.fillStyle = '#000';
          g.globalAlpha = (up ? 0.38 : 0.5) * sn;
          g.fillRect(X(e), t, w * r.k, h);
          g.globalAlpha = 1;
        }
      }
    };
    // めくっているあいだは本物の字を透明にして、上に描く。読み上げと文字の選択は本物の字のまま
    const on = () => {
        cv.style.display = '';
        el.style.webkitTextFillColor = 'transparent';
      },
      fin = () => {
        cancelAnimationFrame(raf);
        raf = 0;
        if (over) {
          const f = over;
          over = null;
          f();
        }
      };
    return {
      get text() {
        return cur;
      },
      el,
      to(s, { D = 520, stag = 0 } = {}) {
        fin();
        if (s === cur) return Promise.resolve();
        if (s.length !== cur.length) {
          cur = s;
          n.data = s;
          return Promise.resolve();
        }
        const from = cur,
          ch = [...from].map((_, i) => i).filter(i => from[i] !== s[i]),
          T = D + stag * (ch.length - 1);
        cur = s;
        n.data = s;
        on();
        return new Promise(ok => {
          over = () => {
            paint(s, []);
            ok();
          };
          let t0 = 0;
          const step = t => {
            t0 = t0 || t;
            const q = t - t0;
            if (q >= T || !el.isConnected) {
              fin();
              return;
            }
            paint(
              from,
              ch.map((i, k) => ({ i, to: s[i], p: cl((q - (ch.length - 1 - k) * stag) / D) }))
            );
            raf = requestAnimationFrame(step);
          };
          raf = requestAnimationFrame(step);
          setTimeout(() => {
            if (raf && cur === s) fin();
          }, T + 1200);
        });
      },
      hold() {
        on();
        paint(cur, []);
      },
      end() {
        fin();
        cv.remove();
        el.style.webkitTextFillColor = '';
      }
    };
  }

  // 下へさがって見えなくなる。下のものから順に、同じ道のりを動くので、とちゅうで重ならない
  function away(els, { D = 1100, stag = 45 } = {}) {
    els = els.filter(e => e.isConnected);
    if (!els.length) return Promise.resolve();
    const far = Math.max(innerHeight, innerHeight - Math.min(...els.map(e => e.getBoundingClientRect().top)) + 20),
      q = u => mj(Math.pow(u, 0.9)) * 0.55 + Math.pow(u, 2.6) * 0.45;
    return Promise.all(
      els.map((e, i) => {
        const o = { duration: D, delay: (els.length - 1 - i) * stag, easing: 'linear', fill: 'both' },
          ev = e.querySelector('.evp');
        e.style.pointerEvents = 'none';
        ev &&
          ev.animate(
            keys(24, u => ({ transform: `rotate(${(i % 2 ? -4 : 3.5) * q(u)}deg)` })),
            o
          );
        return done(
          e.animate(
            keys(36, u => ({ transform: `translateY(${far * q(u)}px)` })),
            o
          )
        ).then(() => {
          e.style.visibility = 'hidden';
        });
      })
    );
  }

  // 机の上をすべってきて、まさつで止まる。だんだん遅くなり、傾きも同時に戻る
  function slideIn(e, { rot = -8, x = 0, delay = 0, D = 1500 } = {}) {
    const Y = Math.max(60, innerHeight - e.getBoundingClientRect().top + 30),
      o = { duration: D, delay, easing: 'linear', fill: 'both' },
      q = u => Math.pow(1 - u, 2.7),
      L = [];
    e.classList.add('in');
    e.querySelectorAll('.evp').forEach((v, i, A) => {
      L.push(
        v.animate(
          keys(48, u => ({ transform: `rotate(${rot * q(u)}deg)` })),
          o
        )
      );
      if (i === A.length - 1) {
        const s = document.createElement('i');
        s.className = 'shd';
        v.prepend(s);
        L.push(
          s.animate(
            keys(30, u => ({ opacity: 0.55 * Math.min(1, q(u) * 6) })),
            o
          )
        );
      }
    });
    const c = e.querySelector('.cap');
    c &&
      L.push(
        c.animate(
          keys(30, u => ({ opacity: mj(seg(u, 0.55, 0.85)) })),
          o
        )
      );
    const a = e.animate(
      keys(60, u => ({ transform: `translate(${x * q(u)}px,${Y * q(u)}px)` })),
      o
    );
    L.push(a);
    return done(a).then(() => {
      e.classList.remove('in');
      e.querySelectorAll('.shd').forEach(s => s.remove());
      L.forEach(a => a.cancel());
    });
  }

  // 前にいた所から、いまの所へ動く
  const shift = (e, dx, dy, o = {}) =>
    Math.abs(dx) + Math.abs(dy) < 0.5
      ? Promise.resolve()
      : done(
          e.animate(
            keys(30, u => ({ transform: `translate(${dx * (1 - mj(u))}px,${dy * (1 - mj(u))}px)` })),
            { duration: 640, easing: 'linear', fill: 'backwards', ...o }
          )
        );

  // 字がその場で入れかわる（上へ消えて、下から出る）
  function swap(el, to) {
    const go = () => {
      el.textContent = to;
      el.animate(
        [
          { opacity: 0, transform: 'translateY(7px)' },
          { opacity: 1, transform: 'none' }
        ],
        { duration: 280, easing: 'cubic-bezier(.32,.72,0,1)' }
      );
    };
    const b = el._swa;
    if (b) {
      b.textContent = to;
      return;
    }
    done(
      el.animate(
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'translateY(-7px)' }
        ],
        { duration: 150, easing: 'ease-in' }
      )
    ).then(() => {
      if (el._swa) el._swa.textContent = to;
      else go();
    });
  }

  // 届いたばかりの手紙は明るいまま。少ししてから、ほかの「まだひらけない」封筒と同じ暗さになる
  function lit(e) {
    const v = e.querySelector('.evp'),
      w = document.createElement('div');
    w.className = 'lit';
    Object.assign(w.style, { top: v.offsetTop + 'px', height: v.offsetHeight + 'px' });
    w.append(v.cloneNode(true));
    v.style.visibility = 'hidden';
    v.after(w);
    return {
      land() {
        v.style.visibility = '';
      },
      off() {
        return done(
          w.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, easing: 'ease-in-out', fill: 'forwards' })
        ).then(() => w.remove());
      }
    };
  }

  // リアクションのハンコ。押した絵文字が持ち上がり、便せんの右下に押されて残る。紙は押したところから沈んで、ゆっくり戻る
  const Z = 54,
    ROT = -11;
  function mark(k, ch) {
    const e = document.createElement('span');
    e.className = 'rkm';
    e.dataset.k = k;
    e.setAttribute('aria-hidden', 'true');
    e.textContent = ch;
    return e;
  }
  function stamp(ltl, b, k, ch) {
    const old = ltl.querySelector('.rkm'),
      mk = mark(k, ch),
      tx = [...b.childNodes].find(n => n.nodeType === 3) || b,
      rg = document.createRange();
    rg.selectNodeContents(tx);
    const P = ltl.getBoundingClientRect(),
      B = rg.getBoundingClientRect(),
      k0 = parseFloat(getComputedStyle(b).fontSize) / Z,
      cx = P.width - 54,
      cy = P.height - 50,
      sx = B.left + B.width / 2 - P.left,
      sy = B.top + B.height / 2 - P.top;
    const box = c => {
        const e = document.createElement('i');
        e.className = 'rkf ' + c;
        e.setAttribute('aria-hidden', 'true');
        ltl.append(e);
        return e;
      },
      dim = box('dm'),
      sh = box('sh'),
      em = box('em');
    em.textContent = ch;
    ltl.append(mk);
    ltl.insertBefore(mk, sh);
    ltl.classList.add('rk');
    {
      const o = document.createElement('canvas'),
        S = 360;
      o.width = o.height = S;
      const g = o.getContext('2d');
      g.font = Z * 3 + 'px ' + getComputedStyle(b).fontFamily;
      g.textAlign = 'center';
      const m = g.measureText(ch);
      g.shadowColor = '#000';
      g.shadowBlur = 30;
      g.shadowOffsetX = S * 3;
      g.fillText(ch, S / 2 - S * 3, S / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
      sh.append(o);
    }
    const A = 620,
      Hd = 690,
      C = 815,
      end = C + 640,
      at = (x, y, s, r) => `translate(${x}px,${y}px) rotate(${r}deg) scale(${s})`;
    const pos = t => {
      const u = mj(seg(t, 0, A)),
        dn = Math.pow(seg(t, Hd, C), 2.2);
      return {
        x: mix(sx, cx, u),
        y: mix(sy, cy, u) - 26 * Math.sin(Math.PI * u) * (1 - u),
        h: u * (1 - dn),
        s: mix(k0, 1, u) + 0.34 * Math.pow(u, 1.4) * (1 - dn),
        r: mix(0, ROT - 3, u) + 3 * dn
      };
    };
    const run = (e, T, n, f, o = {}) =>
        e.animate(
          keys(n, u => f(u * T)),
          { duration: T, easing: 'linear', fill: 'both', ...o }
        ),
      L = [];
    L.push(
      run(em, C, 60, t => {
        const p = pos(t);
        return { transform: at(p.x, p.y - 14 * p.h, p.s, p.r) };
      }),
      em.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 170, delay: C + 20, fill: 'both' })
    );
    L.push(
      run(sh, C, 60, t => {
        const p = pos(t);
        return {
          transform: at(p.x + 7 * p.h, p.y + 16 * p.h, p.s * (1 - 0.06 * p.h), p.r),
          opacity: 0.42 * Math.min(1, p.h * 3) * (1 - 0.35 * p.h)
        };
      })
    );
    L.push(
      mk.animate([{ opacity: 0 }, { opacity: 0, offset: 0.999 }, { opacity: 0.93 }], { duration: C, fill: 'both' })
    );
    const d = t => (1 - Math.pow(1 - seg(t, 0, 87), 2)) * (1 - mj(seg(t, 142, 632)));
    L.push(
      run(
        ltl,
        640,
        48,
        t => {
          const q = d(t);
          return {
            transform: `perspective(900px) translateZ(${-7 * q}px) rotateX(${-1.5 * q}deg) rotateY(${1.7 * q}deg)`
          };
        },
        { delay: C - 12, fill: 'none' }
      )
    );
    L.push(run(dim, 640, 48, t => ({ transform: at(cx, cy, 1, 0), opacity: 0.32 * d(t) }), { delay: C - 12 }));
    const clean = () => {
      L.forEach(a => a.cancel());
      [em, sh, dim].forEach(e => e.remove());
      ltl.classList.remove('rk');
    };
    let off = false,
      down = false;
    const hit = new Promise(r => setTimeout(r, C)).then(() => {
      down = true;
      if (old && !off) old.remove();
    });
    setTimeout(clean, end + 60);
    return {
      hit,
      undo() {
        off = true;
        if (down) {
          lift(mk);
          return;
        }
        mk.remove();
        L.forEach(a => a.pause());
        [em, sh].forEach(e => e.animate([{}, { opacity: 0 }], { duration: 200, easing: 'ease-out', fill: 'forwards' }));
        setTimeout(clean, 210);
      }
    };
  }
  // ハンコを取り消す
  function lift(e) {
    done(e.animate([{ opacity: 0.93 }, { opacity: 0 }], { duration: 220, easing: 'ease-out', fill: 'forwards' })).then(
      () => e.remove()
    );
  }
  return { flip, away, slideIn, shift, swap, lit, stamp, mark, lift };
})();
