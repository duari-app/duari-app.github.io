// 写真：撮る・えらぶ、丸く切りぬく、大きく見る

// 写真は長い辺800まで。1枚の大きさが半分くらいになり、0円で使える人数が増える（2026-12-24 ユーザー「お願いします」）
// cap を渡すと、その大きさ（バイト）に収まるまで、画質を少しずつ下げ、足りなければひと回り小さくする。端末によって、同じ画質でも大きさが倍ほど違うため
function shrink(file, max = 800, cap = Infinity) {
  return new Promise((ok, ng) => {
    const u = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas');
      const draw = m => {
        const k = Math.min(1, m / Math.max(im.width, im.height));
        c.width = Math.round(im.width * k);
        c.height = Math.round(im.height * k);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        save(m, 0.75);
      };
      const save = (m, q) =>
        c.toBlob(
          b => {
            if (b && b.size > cap && q > 0.5) return save(m, q - 0.08);
            if (b && b.size > cap && m > 320) return draw(m * 0.85);
            URL.revokeObjectURL(u);
            b ? ok(b) : ng('写真を読み込めませんでした');
          },
          'image/jpeg',
          q
        );
      draw(max);
    };
    im.onerror = () => {
      URL.revokeObjectURL(u);
      ng('写真を読み込めませんでした');
    };
    im.src = u;
  });
}
function shoot(face) {
  return new Promise(ok => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = 'image/*';
    i.setAttribute('capture', face);
    i.style.display = 'none';
    document.body.appendChild(i);
    i.onchange = () => {
      ok(i.files?.[0] || null);
      i.remove();
    };
    i.click();
  });
}
const duo = (ph, s = src, ns = false) =>
  ph && ph.back && s(ph.back)
    ? `<figure class="duo"><img class="bk${ns ? ' ns' : ''}" src="${esc(s(ph.back))}" alt="写真" loading="lazy">${ph.front && s(ph.front) ? `<img class="fr" src="${esc(s(ph.front))}" alt="内カメラの写真" loading="lazy">` : ''}</figure>`
    : '';
function pickFile() {
  return new Promise(ok => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = 'image/*';
    i.style.display = 'none';
    document.body.appendChild(i);
    i.onchange = () => {
      ok(i.files?.[0] || null);
      i.remove();
    };
    i.click();
  });
}
/* 日記の写真を紙に留めるクリップ（2026-12-27 ユーザー決定：細いシルバー）
   針金は2枚の絵に分ける。.ckb＝写真のうしろを通るほう、.ck＝紙の手前に出るほう。写真が何枚の日も、重なった所を1つで留める */
const CLIP = (() => {
  const Q = ':scope > :is(.ck, .ckb):not(.go)',
    UP = 25, // クリップの足が、紙のふちの上まで出る高さ
    all = nb => [...(nb?.querySelectorAll(Q) || [])],
    y = v => `0 ${v}px`,
    imgs = ['back', 'front'].map(n => {
      const i = new Image();
      i.src = `img/clip-${n}.webp`;
      return i;
    });
  // 上から入って、少し行きすぎてから留まる
  const drop = (nb, delay = 0) =>
    RM ||
    all(nb).forEach(e =>
      e.animate(
        [
          { translate: y(-62), opacity: 0, easing: 'cubic-bezier(.4,0,.35,1)' },
          { translate: y(-34), opacity: 1, offset: 0.34, easing: 'cubic-bezier(.4,0,.3,1)' },
          { translate: y(2.5), offset: 0.8, easing: 'ease-out' },
          { translate: y(0) }
        ],
        { duration: 520, delay, fill: 'backwards' }
      )
    );
  // 上へ抜ける。old＝前の画面のクリップ（写しを nb の中で動かす）
  const off = (nb, old) =>
    old.forEach(o => {
      const e = o.cloneNode(true),
        rm = () => e.remove();
      e.classList.add('go');
      nb.append(e);
      e.animate(
        [
          { translate: y(0), opacity: 1 },
          { translate: y(-30), opacity: 1, offset: 0.6 },
          { translate: y(-54), opacity: 0 }
        ],
        { duration: 260, easing: 'ease-in', fill: 'forwards' }
      ).finished.then(rm, rm);
    });
  return {
    html: n => (n ? ['ckb', 'ck'].map(c => `<i class="${c}${n > 1 ? ' two' : ''}"></i>`).join('') : ''),
    all,
    drop,
    off,
    // 画面や写真が変わったとき。前のクリップが抜け、写真が出たあとに、今のクリップが留まる
    swap(nb, old, delay = 0) {
      if (RM || !nb) return;
      off(nb, old);
      drop(nb, delay + 300 + (old.length ? 320 : 0));
    },
    // 写真を押したとき：少し持ち上がって、紙からはずれる
    up(f) {
      const E = all(f.closest('.nb'));
      if (RM || !E.length) return;
      return Promise.all(
        E.map(
          e =>
            e.animate([{ translate: y(0) }, { translate: y(-UP) }], {
              duration: 190,
              easing: 'cubic-bezier(.4,0,.3,1)',
              fill: 'forwards'
            }).finished
        )
      ).catch(() => {});
    },
    // 写真が戻ったとき：もう一度留まる
    down(f) {
      all(f.closest('.nb')).forEach(e => {
        e.style.visibility = '';
        e.getAnimations().forEach(a => a.cancel());
        if (RM) return;
        e.animate(
          [
            { translate: y(-UP), easing: 'cubic-bezier(.45,0,.4,1)' },
            { translate: y(2.5), offset: 0.68, easing: 'ease-out' },
            { translate: y(0) }
          ],
          { duration: 270 }
        );
      });
    },
    // 引き出すあいだは写真にのったまま動き、写真が大きくなるときに抜ける。2枚からは、残る写真のほうで待つ
    // 返すのは、写真と同じ時計で動かす関数（lift＝引き出す高さ、cut＝引き出し終わる所、o＝animate の設定）
    ride(v, f) {
      const nb = f.closest('.nb'),
        E = f.matches(':only-child') ? all(nb) : [];
      v.querySelectorAll('.rk').forEach(e => e.remove());
      const r = nb?.getBoundingClientRect(),
        L = E.map(e => {
          const c = document.createElement('span'),
            k = e.cloneNode(true),
            top = e.matches('.ck');
          c.className = 'rk nb' + (top ? ' f' : '');
          Object.assign(c.style, { left: r.left + 'px', top: r.top - UP + 'px', width: r.width + 'px' });
          k.style.visibility = '';
          c.append(k);
          e.style.visibility = 'hidden';
          v.querySelector('.pvo')[top ? 'after' : 'before'](c);
          return c;
        });
      return (lift, cut, o) =>
        L.forEach(c =>
          c.animate(
            [
              { transform: 'none', opacity: 1, offset: 0, easing: 'cubic-bezier(.5,0,.3,1)' },
              { transform: `translateY(${-lift}px)`, opacity: 1, offset: cut, easing: 'ease-in' },
              { transform: `translateY(${-lift - 26}px)`, opacity: 0, offset: cut + (1 - cut) * 0.42 },
              { transform: `translateY(${-lift - 26}px)`, opacity: 0, offset: 1 }
            ],
            o
          )
        );
    },
    // 3Dの紙の絵に、クリップ e を描く。x は紙の左上が原点
    paint(x, e) {
      const im = imgs[e?.matches('.ck') ? 1 : 0];
      if (!e || !im.naturalWidth) return;
      const w = e.offsetWidth,
        h = e.offsetHeight,
        m = new DOMMatrix(getComputedStyle(e).transform);
      x.save();
      x.translate(e.offsetLeft + w / 2, e.offsetTop + h / 2);
      x.transform(m.a, m.b, m.c, m.d, 0, 0);
      x.drawImage(im, -w / 2, -h / 2, w, h);
      x.restore();
    }
  };
})();
/* 写真を丸に合わせる画面（2026-12-24 ユーザー「アイコンにする時にズームしたりできないのが残念」）
   1本の指で動かす・2本の指で大きさ・2回たたくと寄る／もどる。丸の外は暗くするだけで、線は付けない。
   「この写真にする」を押すと、丸の中がそのまま縮んで、アイコンの場所（at が返す要素）におさまる。やめたら null */
const CROP_MAX = 4;
async function cropPhoto(file, size, at) {
  const u = URL.createObjectURL(file),
    im = new Image();
  try {
    im.src = u;
    await im.decode();
  } catch (e) {
    URL.revokeObjectURL(u);
    throw '写真を読み込めませんでした';
  }
  const iw = im.naturalWidth,
    ih = im.naturalHeight,
    pv = document.createElement('canvas'),
    z = Math.min(1, 2000 / Math.max(iw, ih));
  pv.width = Math.max(1, Math.round(iw * z));
  pv.height = Math.max(1, Math.round(ih * z));
  pv.getContext('2d').drawImage(im, 0, 0, pv.width, pv.height);
  waited();
  return new Promise(ok => {
    const o = document.createElement('div');
    o.id = 'crp';
    o.setAttribute('role', 'dialog');
    o.setAttribute('aria-label', '写真を合わせる');
    o.innerHTML = `<div class="crs"><i class="crm"></i></div><button class="nbtn" id="crx" aria-label="やめる">${IC.close}</button><p>2本の指で大きさを変えられます</p><button class="btn" id="cro">この写真にする</button>`;
    const st = o.querySelector('.crs'),
      mk = o.querySelector('.crm');
    st.prepend(pv);
    let D = 0,
      cx = 0,
      cy = 0,
      W = 0,
      H = 0,
      k = 1,
      x = 0,
      y = 0; // D=丸の直径、W・H=等倍のときの写真の大きさ、k・x・y=いま見えている大きさと位置
    const lim = q => [Math.max(0, (W * q - D) / 2), Math.max(0, (H * q - D) / 2)],
      clamp = (v, m) => Math.max(-m, Math.min(m, v));
    // 端より先は重くなる（指をはなすと戻る）。un はその逆
    const soft = (v, m) => {
        const c = clamp(v, m);
        return c + (v - c) * 0.4;
      },
      un = (v, m) => {
        const c = clamp(v, m);
        return c + (v - c) / 0.4;
      };
    const softK = q => (q < 1 ? 1 - (1 - q) * 0.4 : q > CROP_MAX ? CROP_MAX + (q - CROP_MAX) * 0.25 : q),
      unK = q => (q < 1 ? 1 - (1 - q) / 0.4 : q > CROP_MAX ? CROP_MAX + (q - CROP_MAX) / 0.25 : q);
    const put = t => {
      pv.style.transition = t || 'none';
      pv.style.transform = `translate(${x}px,${y}px) scale(${k})`;
    };
    const fit = () => {
      const w = st.clientWidth,
        h = st.clientHeight,
        d = Math.max(120, Math.min(w - 32, h - 250, 460)),
        r = D ? d / D : 1;
      D = d;
      x *= r;
      y *= r;
      cx = w / 2;
      cy = h / 2 - 24;
      const s = D / Math.min(iw, ih);
      W = iw * s;
      H = ih * s;
      pv.style.width = W + 'px';
      pv.style.height = H + 'px';
      pv.style.left = cx - W / 2 + 'px';
      pv.style.top = cy - H / 2 + 'px';
      mk.style.width = mk.style.height = D + 'px';
      mk.style.left = cx - D / 2 + 'px';
      mk.style.top = cy - D / 2 + 'px';
      put();
    };
    const P = new Map();
    let g = null,
      tr = [],
      tap = null,
      moved = 0;
    const now = () => performance.now(),
      pts = () => {
        const a = [...P.values()],
          n = a.length;
        return {
          mx: a.reduce((s, p) => s + p.x, 0) / n - cx,
          my: a.reduce((s, p) => s + p.y, 0) / n - cy,
          d: n > 1 ? Math.max(20, Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y)) : 0
        };
      };
    // 指の数が変わるたびに、いまの見た目を出発点にし直す（とばないように）
    const base = () => {
      const M = new DOMMatrix(getComputedStyle(pv).transform);
      k = M.a;
      x = M.e;
      y = M.f;
      put();
      tr = [];
      if (!P.size) {
        g = null;
        return;
      }
      const [a, b] = lim(k);
      g = { ...pts(), k, rk: unK(k), x: un(x, a), y: un(y, b) };
    };
    const settle = (t, ms = 420, e = EASE) => {
      k = t.k;
      const [a, b] = lim(k);
      x = clamp(t.x, a);
      y = clamp(t.y, b);
      put(RM ? 'none' : `transform ${ms}ms ${e}`);
    };
    const zoomAt = (q, mx, my) => settle({ k: q, x: mx - ((mx - x) * q) / k, y: my - ((my - y) * q) / k });
    st.addEventListener(
      'touchstart',
      e => {
        if (e.cancelable && (e.touches.length > 1 || e.touches[0].clientX >= 28)) e.preventDefault();
      },
      { passive: false }
    );
    st.addEventListener('pointerdown', e => {
      if (P.size > 1 || e.button > 0) return;
      try {
        st.setPointerCapture(e.pointerId);
      } catch (_) {}
      if (!P.size) moved = 0;
      else moved = 99;
      P.set(e.pointerId, { x: e.clientX, y: e.clientY });
      base();
      g.t = now();
      g.ox = e.clientX;
      g.oy = e.clientY;
    });
    st.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId) || !g) return;
      P.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const q = pts();
      if (q.d) k = softK((g.rk * q.d) / g.d);
      const [a, b] = lim(k);
      x = soft(q.mx - ((g.mx - g.x) * k) / g.k, a);
      y = soft(q.my - ((g.my - g.y) * k) / g.k, b);
      put();
      if (g.ox != null) moved = Math.max(moved, Math.hypot(e.clientX - g.ox, e.clientY - g.oy));
      const t = now();
      tr.push([t, q.mx, q.my]);
      while (tr.length > 2 && t - tr[0][0] > 90) tr.shift();
    });
    const up = e => {
      if (!P.has(e.pointerId)) return;
      const one = P.size === 1,
        t = now(),
        T = tr,
        g0 = g;
      P.delete(e.pointerId);
      base();
      if (P.size) return;
      if (one && e.type === 'pointerup' && moved < 8 && t - (g0.t || 0) < 260) {
        const c = { t, x: e.clientX, y: e.clientY };
        if (tap && t - tap.t < 320 && Math.hypot(tap.x - c.x, tap.y - c.y) < 40) {
          tap = null;
          zoomAt(k > 1.05 ? 1 : 2.5, c.x - cx, c.y - cy);
          return;
        }
        tap = c;
      } else tap = null;
      if (k < 1 || k > CROP_MAX) {
        const q = k < 1 ? 1 : CROP_MAX;
        settle({ k: q, x: (x * q) / k, y: (y * q) / k });
        return;
      }
      // 払ったときは、その速さのまま少しすべって止まる
      const a = T[0],
        z = T[T.length - 1],
        dt = z && z[0] - a[0];
      if (one && dt > 8 && t - z[0] < 60)
        settle(
          { k, x: x + ((z[1] - a[1]) / dt) * 171, y: y + ((z[2] - a[2]) / dt) * 171 },
          600,
          'cubic-bezier(.2,.7,.2,1)'
        );
      else settle({ k, x, y });
    };
    st.addEventListener('pointerup', up);
    st.addEventListener('pointercancel', up);
    st.addEventListener(
      'wheel',
      e => {
        e.preventDefault();
        base();
        const q = Math.max(1, Math.min(CROP_MAX, k * Math.exp(-e.deltaY * 0.002)));
        const mx = e.clientX - cx,
          my = e.clientY - cy,
          [a, b] = lim(q);
        x = clamp(mx - ((mx - x) * q) / k, a);
        y = clamp(my - ((my - y) * q) / k, b);
        k = q;
        put();
      },
      { passive: false }
    );
    const end = v => {
      removeEventListener('resize', fit);
      URL.revokeObjectURL(u);
      ok(v);
    };
    const close = () => {
      if (o._bye) return;
      bye(o, 340);
      end(null);
    };
    o.querySelector('#crx').onclick = close;
    o.querySelector('#cro').onclick = async () => {
      if (o._ok) return;
      o._ok = 1;
      P.clear();
      base();
      {
        const [a, b] = lim((k = Math.max(1, Math.min(CROP_MAX, k))));
        x = clamp(x, a);
        y = clamp(y, b);
        put();
      } // すべっている途中でも、いま見えている所で切りぬく
      const s = Math.min(iw, ih) / k,
        c = document.createElement('canvas'),
        r = iw / W / k;
      c.width = c.height = size;
      const cc = c.getContext('2d');
      cc.imageSmoothingQuality = 'high';
      cc.drawImage(
        im,
        Math.max(0, Math.min(iw - s, iw / 2 - s / 2 - x * r)),
        Math.max(0, Math.min(ih - s, ih / 2 - s / 2 - y * r)),
        s,
        s,
        0,
        0,
        size,
        size
      );
      const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88));
      if (o._bye) return;
      if (!b) {
        o._ok = 0;
        tell('写真を読み込めませんでした');
        return;
      }
      await cropLand(o, c, { left: cx - D / 2, top: cy - D / 2, width: D }, b, at && at());
      end(b);
    };
    document.body.appendChild(o);
    layer(o, close);
    fit();
    addEventListener('resize', fit);
  });
}
// 切りぬいた丸が、アイコンの場所まで縮んでいく。場所が画面に見えていなければ、画面ごと下にしまう
async function cropLand(o, c, A, b, to) {
  const q = to && to.isConnected && to.getBoundingClientRect(),
    see = q && q.width && q.bottom > 0 && q.top < innerHeight;
  if (!see) {
    bye(o, 340);
    return;
  }
  const im = new Image();
  im.alt = '';
  im.src = URL.createObjectURL(b);
  await im.decode().catch(() => {});
  const land = () => {
    if (!to.isConnected) return;
    if (to.matches('.gi')) {
      to.replaceChildren(im);
      to.classList.add('ph');
    } else {
      im.className = to.className;
      to.replaceWith(im);
    }
  };
  if (RM || swiped) {
    land();
    o._bye = 1;
    o.remove();
    return;
  }
  c.className = 'crf';
  c.style.cssText = `left:${A.left}px;top:${A.top}px;width:${A.width}px;height:${A.width}px`;
  document.body.append(c);
  const cam = to.parentElement.querySelector('.cam'),
    s = q.width / A.width;
  o.classList.add('ok');
  bye(o, 300);
  await c
    .animate([{ transform: 'none' }, { transform: `translate(${q.left - A.left}px,${q.top - A.top}px) scale(${s})` }], {
      duration: 480,
      easing: EASE,
      fill: 'forwards'
    })
    .finished.catch(() => {});
  land();
  c.remove();
  if (cam)
    cam.animate(
      [
        { opacity: 0, transform: 'scale(.6)' },
        { opacity: 1, transform: 'none' }
      ],
      { duration: 220, easing: EASE }
    );
}
function viewPhoto(f) {
  const im = f.querySelector('img.bk');
  if (!im) return;
  $('#pview')?.remove();
  const v = document.createElement('div');
  v.id = 'pview';
  v.innerHTML = `<i class="pvb"></i><span class="pvo"><span class="pvw"><img class="${im.classList.contains('ns') ? 'ns' : ''}" src="${esc(im.src)}" alt="写真" draggable="false"></span></span><button class="nbtn" id="pvx" aria-label="閉じる">${IC.close}</button>`;
  // 貼ってある写真が、そのまま手前に大きくなる。閉じると元の場所に戻る（2026-12-23）
  const b = v.querySelector('img'),
    pw = b.parentElement,
    po = pw.parentElement,
    bg = v.querySelector('.pvb'),
    bx = v.querySelector('#pvx'),
    mv = open => {
      const q = im.getBoundingClientRect(),
        A = {
          left: q.left + q.width / 2 - im.offsetWidth / 2,
          top: q.top + q.height / 2 - im.offsetHeight / 2,
          bottom: q.bottom,
          width: im.offsetWidth,
          height: im.offsetHeight
        },
        B = b.getBoundingClientRect(),
        M = new DOMMatrix(getComputedStyle(f).transform),
        rot = (Math.atan2(M.b, M.a) * 180) / Math.PI;
      if (!B.width || !A.width || A.bottom < 0 || A.top > innerHeight)
        return fade(v, open ? 0 : 1, open ? 1 : 0, { fill: 'both' }).finished;
      const s = Math.max(A.width / B.width, A.height / B.height),
        ix = (B.width - A.width / s) / 2,
        iy = (B.height - A.height / s) / 2,
        // ノートにはさんだ写真は、まずノートの上へ引き出してから大きくする
        nb = f.closest('.tk')?.parentElement,
        up = nb ? 300 : 0,
        o = {
          duration: open ? 400 : 340,
          delay: open ? up : 0,
          easing: EASE,
          fill: 'both',
          direction: open ? 'normal' : 'reverse'
        };
      im.style.visibility = 'hidden';
      const ride = CLIP.ride(v, f);
      // 引いて閉じるときは、引いて薄くなったところから消す
      [bg, bx].forEach(e => fade(e, 0, getComputedStyle(e).opacity, o));
      // 切り抜きは、外の枠を縮めて中の写真を同じだけ広げて作る（clip-path は1コマごとに描き直しになる）
      const x0 = 1 - (2 * ix) / B.width,
        y0 = 1 - (2 * iy) / B.height,
        ko = [],
        kw = [],
        kb = [],
        n = 24,
        dx = A.left + A.width / 2 - B.left - B.width / 2,
        dy = A.top + A.height / 2 - B.top - B.height / 2;
      for (let i = 0; i <= n; i++) {
        const e = i / n,
          u = 1 - e,
          x = x0 + (1 - x0) * e,
          y = y0 + (1 - y0) * e;
        ko.push({ transform: `translate(${dx * u}px,${dy * u}px) rotate(${rot * u}deg) scale(${s + (1 - s) * e})` });
        kw.push({ transform: `scale(${x},${y})` });
        kb.push({ transform: `scale(${1 / x},${1 / y})` });
      }
      pw.animate(kw, o);
      b.animate(kb, o);
      if (!nb) return po.animate(ko, o).finished;
      // 引き出すあいだは、ノートのふちより下を見せない
      const top = nb.getBoundingClientRect().top,
        lift = q.bottom - top + 4,
        all = up + o.duration,
        cut = up / all,
        at = (y, e) =>
          `translate(${dx * (1 - e)}px,${dy * (1 - e) - y}px) rotate(${rot * (1 - e)}deg) scale(${s + (1 - s) * e})`,
        edge = `inset(0 0 ${innerHeight - top}px 0)`;
      v.animate(
        [
          { clipPath: edge, offset: 0, easing: 'steps(1,end)' },
          { clipPath: 'inset(0)', offset: cut },
          { clipPath: 'inset(0)', offset: 1 }
        ],
        { ...o, delay: 0, duration: all, easing: 'linear' }
      );
      ride(lift, cut, { ...o, delay: 0, duration: all, easing: 'linear' });
      return po.animate(
        [
          { transform: at(0, 0), offset: 0, easing: 'cubic-bezier(.5,0,.3,1)' },
          { transform: at(lift, 0), offset: cut, easing: EASE },
          { transform: at(0, 1), offset: 1 }
        ],
        { ...o, delay: 0, duration: all, easing: 'linear' }
      ).finished;
    };
  const close = () => {
    if (v._bye) return;
    if (RM || swiped || !im.isConnected) {
      im.style.visibility = '';
      CLIP.down(f);
      bye(v);
      return;
    }
    v._bye = 1;
    v.classList.add('bye');
    v.getAnimations({ subtree: true }).forEach(x => x.cancel());
    mv(false)
      .catch(() => {})
      .then(() => {
        im.style.visibility = '';
        v.remove();
        CLIP.down(f);
      });
  };
  layer(v, close);
  document.body.appendChild(v);
  v.onclick = close;
  // 上か下に引くと、写真が指についてきて、離すと元の場所へ戻る（2026-12-27 ユーザー「日記の写真も指で上か下にスライドすれば」）
  let ready = RM;
  tug(v, {
    // 2本の指で大きくして見ているあいだは、1本の指は見る場所を動かすのに使う
    can: e =>
      ready && !v._bye && !e.target.closest('#pvx') && !(window.visualViewport?.scale > 1.01)
        ? { up: true, down: true }
        : null,
    hold: (y, tr) => {
      if (v._bye) return;
      v.classList.toggle('held', !tr);
      po.style.translate = `0 ${y}px`;
      v.style.setProperty('--pull', 1 - Math.min(1, Math.abs(y) / 220));
    },
    close
  });
  if (!RM) {
    v.style.opacity = 0;
    Promise.race([b.decode().catch(() => {}), wait(400)]).then(async () => {
      if (v._bye) return;
      await CLIP.up(f);
      if (v._bye) return;
      v.style.opacity = '';
      mv(true)
        .then(() => {
          if (v._bye) return;
          v.getAnimations({ subtree: true }).forEach(x => x.cancel()); // 残すと、引いても薄くならない
          ready = true;
        })
        .catch(() => {});
    });
  }
}
