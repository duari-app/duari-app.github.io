/* ---------- 手紙の画面の動き（2026-12-24 見本をユーザーが見て「いれよ」）----------
   1. 開封の時刻ちょうど：数字は近づくほど大きくなり、残り10秒で封筒が下へさがる。0で数字がしりぞいて、あいた所に封筒が1通ずつすべりこむ（封のまま）
   2. 画面を開いているあいだに友だちの手紙が届く　3. リアクションが便せんに押される
   決まり：動かすのは位置・大きさ・傾き・透けかただけ。数字だけは小さい canvas に描く（めくれているあいだだけ動く）。いつ動かすかは letter.js が決める */
window.LFX = (() => {
  const cl = u => Math.min(1, Math.max(0, u)),
    seg = (t, a, b) => cl((t - a) / (b - a)),
    mj = u => u * u * u * (10 - 15 * u + 6 * u * u),
    mix = (a, b, q) => a + (b - a) * q;
  const keys = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n)),
    done = a => a.finished.catch(() => {});

  // 開封までの数字（2026-12-25）。横幅いっぱいに置き、近づいて桁がへるたびに大きくなる（20:50:00 → 9:59 → 48 → 9）。
  // 数字は紙に刷ってあり、変わるときは紙がめくれる。上半分の紙が、上のふちから遅れてしなりながら手前に倒れ、裏に刷ってある次の数字が出る。
  // 紙の面を画面の点にそろえた細い横の帯に分けて描くので、つなぎ目の線が出ない
  const ZOOM = 860; // 大きさが変わる動きの長さ。下の並びも同じ長さで動かす
  function clock() {
    const el = document.createElement('div'),
      cv = document.createElement('canvas'),
      g = cv.getContext('2d'),
      probe = document.createElement('canvas').getContext('2d'),
      LAG = 0.16;
    el.className = 't';
    el.id = 'cdT';
    el.setAttribute('role', 'timer');
    cv.setAttribute('aria-hidden', 'true');
    el.append(cv);
    let sec = null,
      now = null, // いま出ている並び
      M = null, // 字の寸法（1の大きさのとき）
      W = 0,
      W0 = 0,
      VH = 0,
      L0 = 0,
      K = 2,
      top = 0,
      base = 0,
      cache = {},
      raf = 0,
      over = null;
    const text = s => {
        if (s == null) return '';
        const h = (s / 3600) | 0,
          m = ((s % 3600) / 60) | 0,
          p = v => String(v).padStart(2, '0');
        return h ? `${h}:${p(m)}:${p(s % 60)}` : m ? `${m}:${p(s % 60)}` : String(s);
      },
      say = s => {
        const m = Math.ceil(s / 60),
          h = (m / 60) | 0;
        return s < 60 ? `あと${s}秒` : `あと${h ? h + '時間' : ''}${m % 60 ? (m % 60) + '分' : ''}`;
      };
    const font = s => `800 ${s}px ${getComputedStyle(el).fontFamily}`;
    const measure = () => {
      probe.font = font(200);
      const q = c => {
          const m = probe.measureText(c);
          return {
            w: m.width / 200,
            l: -m.actualBoundingBoxLeft / 200,
            r: m.actualBoundingBoxRight / 200,
            a: m.actualBoundingBoxAscent / 200,
            d: m.actualBoundingBoxDescent / 200
          };
        },
        D = [...'0123456789'].map(q),
        o = D[0],
        c = q(':');
      M = {
        D,
        c,
        dw: Math.max(...D.map(d => d.w)) - 0.045,
        cw: c.r - c.l + 0.07,
        ink: o.a + o.d,
        up: (o.a - o.d) / 2, // 数字のまん中から、字の下の線まで
        cup: (c.a - c.d) / 2,
        gap: 0
      };
      M.gap = (M.dw - o.r + o.l) / 2;
    };
    const glyph = (c, S) =>
      cache[c + S] ||
      (cache[c + S] = (() => {
        const o = document.createElement('canvas'),
          col = c === ':',
          w = (col ? M.cw : M.dw) * S,
          H = M.ink * S * 1.16,
          gp = S * 0.06;
        o.gp = gp;
        o.width = Math.ceil((w + gp * 2) * K);
        o.height = Math.ceil(H * K);
        if (c === ' ') return o;
        const q = o.getContext('2d'),
          m = col ? M.c : M.D[c];
        q.scale(K, K);
        q.font = font(S);
        q.fillStyle = getComputedStyle(el).color;
        q.fillText(c, gp + (w - (m.l + m.r) * S) / 2, H / 2 + (col ? M.cup : M.up) * S);
        return o;
      })());
    // 左の端が細い「1」のとき、せまくなるぶん
    const thin = () => M.D[0].r - M.D[0].l - M.D[1].r + M.D[1].l - 0.015;
    // 並び：右の端から数えた番号で持つ。桁がへっても、同じ番号の字は同じ物として動く
    const lay = s => {
      const t = text(s),
        // 桁の数ごとに大きさは1つ。1けたになっても、2けたのときの大きさのまま
        ref = t.length < 3 ? '00' : t,
        n = [...ref].filter(c => c !== ':').length,
        k = n * M.dw + (ref.length - n) * M.cw - M.gap * 2 - (ref[0] === '1' ? thin() : 0),
        S = Math.min(W / k, (VH * 0.27) / M.ink),
        it = [];
      let x = 0;
      [...t].forEach((c, i) => {
        const w = (c === ':' ? M.cw : M.dw) * S,
          // 細い「1」は、まわりが間のびしないように左右をつめる（紙も同じだけ細い）。毎秒変わるいちばん右だけは、場所を動かさない
          cut = c !== '1' || (i && i === t.length - 1) ? 0 : ((M.dw - M.D[1].r + M.D[1].l) / 2 - M.gap - 0.015) * S;
        x -= cut;
        if (!i) x = -(w - (M.D[c].r - M.D[c].l) * S) / 2; // 左の端を、上の一言とそろえる
        it.push({ c, x, w, cut });
        x += w - cut;
      });
      return { t, S, it: it.reverse(), h: M.ink * S };
    };
    // 絵を描く板。いちばん大きいときの高さ h に合わせる。めくれる紙が上下左右に少しはみ出すので、そのぶん広い
    const size = h => {
      top = Math.ceil(h * 0.1);
      base = h;
      const w = Math.ceil((W + L0 * 2) * K),
        q = Math.ceil((h * 1.16 + top * 2) * K);
      if (cv.width !== w || cv.height !== q) {
        cv.width = w;
        cv.height = q;
      }
      cv.style.cssText = `left:${-L0}px;top:${-(h * 0.08 + top)}px;width:${w / K}px;height:${q / K}px`;
    };
    const th = (p, k) => Math.PI * mj(Math.pow(cl((p - LAG * k) / (1 - LAG)), 1.12));
    // list の1つ＝{a 前の字, b 次の字, p めくれ具合, x, w, S いまの場所と大きさ, R 絵の大きさ}
    // from があれば、そこより右だけを描き直す（毎秒のめくれは、変わる字の所だけでよい）
    const paint = (list, h, from) => {
      const H = h * 1.16,
        hg = Math.round((H / 2) * K) / K, // 折り目を画面の点にそろえる（ずれると細い線が出る）
        P = H * 9,
        cx = L0 + W / 2;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.save();
      if (from != null) {
        g.beginPath();
        g.rect(Math.max(0, Math.floor((L0 + from) * K)), 0, cv.width, cv.height);
        g.clip();
        list = list.filter(o => o.x + o.w > from);
      }
      g.clearRect(0, 0, cv.width, cv.height);
      g.setTransform(K, 0, 0, K, 0, Math.round((top + (base - h) * 0.08) * K));
      const img = (o, c, sy, sh, x, y, w, hh) => {
        const G = glyph(c, o.R),
          f = G.height / H;
        g.drawImage(G, 0, sy * f, G.width, sh * f, x, y, w, hh);
      };
      const dots = [];
      // 左から1字ずつ描く。右の字が、左の紙の上になる
      for (const o of [...list].reverse()) {
        const G = (o.S / o.R) * glyph(o.b, o.R).gp;
        o.gx = L0 + o.x - G;
        o.gw = o.w + G * 2;
        if (o.a === o.b || o.p <= 0 || o.p >= 1) {
          if (o.b === ':') dots.push(o);
          else img(o, o.p >= 1 ? o.b : o.a, 0, H, o.gx, 0, o.gw, H);
          continue;
        }
        img(o, o.b, 0, hg, o.gx, 0, o.gw, hg);
        img(o, o.a, hg, H - hg, o.gx, hg, o.gw, H - hg);
        const A = th(o.p, 0.5),
          d = (180 * A) / Math.PI,
          e = L0 + o.x + o.cut,
          pw = o.w - o.cut * 2;
        let q = g.createLinearGradient(0, 0, 0, hg);
        q.addColorStop(0, 'rgba(10,9,9,.15)');
        q.addColorStop(1, 'rgba(10,9,9,1)');
        g.globalAlpha = 0.75 * (1 - seg(d, 0, 115));
        g.fillStyle = q;
        g.fillRect(e, 0, pw, hg);
        q = g.createLinearGradient(0, hg, 0, H);
        q.addColorStop(0, 'rgba(10,9,9,1)');
        q.addColorStop(1, 'rgba(10,9,9,.2)');
        g.globalAlpha = 0.65 * Math.pow(Math.sin(A), 1.2) * seg(d, 15, 110);
        g.fillStyle = q;
        g.fillRect(e, hg, pw, hg);
        g.globalAlpha = 1;
        const N = Math.max(8, Math.round(Math.min(hg * 0.9, 80))),
          ds = hg / N,
          R = [];
        let y = 0,
          z = 0;
        for (let j = 0; j < N; j++) {
          const a = th(o.p, (j + 0.5) / N),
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
            hh = Math.abs(r.Y1 - r.Y0);
          if (!hh) continue;
          const sn = Math.sin(r.a),
            l = Math.round(10 + 30 * sn),
            X = v => cx + (v - cx) * r.k;
          g.fillStyle = `rgb(${l},${l - 1},${l - 1})`;
          g.fillRect(X(e), t, pw * r.k, hh);
          img(o, up ? o.a : o.b, up ? hg - (r.j + 1) * ds : hg + r.j * ds, ds, X(o.gx), t, o.gw * r.k, hh);
          g.fillStyle = '#000';
          g.globalAlpha = (up ? 0.38 : 0.5) * sn;
          g.fillRect(X(e), t, pw * r.k, hh);
          g.globalAlpha = 1;
        }
      }
      // 「:」はいちばん上に描く。出入りするときは、点の大きさが0から変わる
      for (const o of dots) {
        const k = o.k ?? 1;
        if (k > 0) img(o, ':', 0, H, o.gx + (o.gw * (1 - k)) / 2, (H * (1 - k)) / 2, o.gw * k, H * k);
      }
      g.restore();
    };
    const still = A => {
      size(A.h);
      paint(
        A.it.map(i => ({ ...i, a: i.c, b: i.c, p: 1, S: A.S, R: A.S })),
        A.h
      );
    };
    const fin = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      if (over) {
        const f = over;
        over = null;
        f();
      }
    };
    // 画面に置いたあとに呼ぶ。幅が前と同じなら、動いている途中でもそのまま続ける
    const fit = () => {
      if (!el.isConnected || (now && el.offsetWidth === W0 && now.t === text(sec))) return;
      const w = Math.min(el.offsetWidth, 480);
      if (!w) return;
      W0 = el.offsetWidth;
      VH = innerHeight;
      fin();
      cache = {};
      W = w;
      L0 = 0;
      for (let e = el; e; e = e.offsetParent) L0 += e.offsetLeft;
      L0 = Math.min(L0, 48);
      K = Math.min(3, Math.max(2, Math.round(devicePixelRatio || 1)));
      measure();
      now = lay(sec);
      el.style.height = Math.round(now.h) + 'px';
      still(now);
    };
    return {
      el,
      fit,
      get sec() {
        return sec;
      },
      get busy() {
        return !!raf;
      },
      // 数字を変える。by は、進みぐあい（0〜1）を毎コマ受け取る：下の並びを同じコマで動かすため（別々に動かすと、重いときにずれて重なる）。move なら紙がめくれ、桁の数が変わるときは大きさも変わる。もどり値の dy は、高さがどれだけ変わったか
      // 1時間より前は、めくれるのを短くして目立たせない（電池にもやさしい）
      set(s, { move = false, D = s >= 3600 ? 340 : 480, stag = 48, by } = {}) {
        fin();
        const A = now;
        sec = s;
        if (s != null) {
          const t = say(s);
          if (el.getAttribute('aria-label') !== t) el.setAttribute('aria-label', t);
        }
        if (!M || !el.isConnected) return { dy: 0, done: Promise.resolve() };
        const B = (now = s == null ? { ...A, it: [], t: '' } : lay(s)),
          dy = Math.round(B.h) - Math.round(A.h),
          zoom = s != null && (A.t.length !== B.t.length || Math.abs(A.S - B.S) > 0.1);
        if (A.t === B.t) return { dy: 0, done: Promise.resolve() };
        if (dy) el.style.height = Math.round(B.h) + 'px';
        if (!move) {
          still(B);
          return { dy, done: Promise.resolve() };
        }
        const big = Math.max(A.h, B.h),
          R = Math.max(A.S, B.S),
          n = Math.max(A.it.length, B.it.length),
          // 向こうにない字は、いちばん左の字のさらに左に、同じならびで続いているものとして動かす
          ext = (Q, O, i) => {
            const l = Q.it.at(-1),
              m = O.it[Q.it.length - 1],
              f = Q.S / O.S;
            return l ? { x: l.x + (O.it[i].x - m.x) * f, w: O.it[i].w * f, cut: O.it[i].cut * f } : O.it[i];
          },
          its = [];
        let f = 0; // 右の数字から順に、少しずつ遅れてめくれる
        for (let i = 0; i < n; i++) {
          const a = A.it[i],
            b = B.it[i],
            c = (a || b).c === ':';
          its.push({
            a: a ? a.c : c ? ':' : ' ',
            b: b ? b.c : c ? ':' : ' ',
            u: a || ext(A, B, i),
            v: b || ext(B, A, i),
            f: (a?.c ?? ' ') !== (b?.c ?? ' ') && !c ? f++ : -1,
            io: c && !a ? 1 : c && !b ? -1 : 0
          });
        }
        const Z = zoom ? ZOOM : 0,
          // 場所が変わらない字の右から描き直す。紙は遠近で少し広がるので、そのぶん左も
          mvd = its.filter(o => o.a !== o.b || Math.abs(o.u.x - o.v.x) > 0.01),
          from = Z ? null : Math.min(...mvd.map(o => Math.min(o.u.x, o.v.x))) - W * 0.06,
          T = Math.max(Z, D + stag * Math.max(0, f - 1));
        size(big);
        const frame = q => {
          const e = mj(cl(q / (Z || D))),
            S = mix(A.S, B.S, e);
          paint(
            its.map(o => ({
              a: o.a,
              b: o.b,
              x: mix(o.u.x, o.v.x, e),
              w: mix(o.u.w, o.v.w, e),
              cut: Math.min(o.u.cut * (S / A.S), o.v.cut * (S / B.S)), // 紙は、前と次の広いほうの字に合わせる
              S,
              R,
              p: o.f < 0 ? 1 : cl((q - o.f * stag) / D),
              k: o.io ? mj(cl(o.io > 0 ? (q / Z - 0.35) / 0.65 : 1 - q / Z / 0.65)) : 1
            })),
            mix(A.h, B.h, e),
            from
          );
          by?.(e);
        };
        frame(0);
        return {
          dy,
          done: new Promise(ok => {
            over = () => {
              if (now === B) still(B);
              by?.(1);
              ok();
            };
            let t0 = 0;
            const step = t => {
              t0 = t0 || t;
              const q = t - t0;
              if (q >= T || !el.isConnected) return fin();
              frame(q);
              raf = requestAnimationFrame(step);
            };
            raf = requestAnimationFrame(step);
            setTimeout(() => {
              if (raf && now === B) fin();
            }, T + 1200);
          })
        };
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

  // 数字の大きさといっしょに動く。dy だけずれた所から、いまの所へ
  const ride = (els, dy) => e =>
    els.forEach(x => (x.style.transform = e < 1 && dy ? `translate3d(0,${dy * (1 - e)}px,0)` : ''));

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
  const ROT = -11;
  function mark(k, ch) {
    const e = document.createElement('span');
    e.className = 'rkm';
    e.dataset.k = k;
    e.setAttribute('aria-hidden', 'true');
    e.textContent = ch;
    return e;
  }
  // ltl＝ハンコを置く所（大きさと場所は css の .rkm）、paper＝沈む紙、mk＝紙に残る跡
  function stamp(ltl, b, k, ch, paper = ltl, mk = mark(k, ch)) {
    const old = ltl.querySelector('.rkm'),
      tx = [...b.childNodes].find(n => n.nodeType === 3) || b,
      rg = document.createRange();
    rg.selectNodeContents(tx);
    ltl.append(mk);
    const Z = parseFloat(getComputedStyle(mk).fontSize),
      P = ltl.getBoundingClientRect(),
      B = rg.getBoundingClientRect(),
      k0 = parseFloat(getComputedStyle(b).fontSize) / Z,
      cx = mk.offsetLeft + mk.offsetWidth / 2,
      cy = mk.offsetTop + mk.offsetHeight / 2,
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
    em.style.fontSize = Z + 'px';
    ltl.insertBefore(mk, sh);
    paper.classList.add('rk');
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
        paper,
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
      paper.classList.remove('rk');
    };
    let off = false,
      down = false;
    const hit = new Promise(r => setTimeout(r, C)).then(() => {
      down = true;
      if (old && !off) old.remove();
    });
    return {
      hit,
      end: new Promise(r => setTimeout(r, end + 60)).then(clean),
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
  return { clock, ZOOM, away, slideIn, shift, ride, swap, lit, stamp, mark, lift };
})();
