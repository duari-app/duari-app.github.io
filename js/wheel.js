// ノートの下の、日にちのホイールと、続きのページがある紙のかど

/* 紙の束：何枚も重なってめくれる紙。日にちのホイールと、同じ日の続きのページ（PAGES）で使う */
// 紙を1枚組む。画面の外で字の大きさまで決めておく。made＝組んだ紙をとっておく所
function leafEl(made, i, src, back, w, h) {
  const key = [w, h, src, back].join('|');
  let m = made.get(i);
  if (m?.key === key) return m;
  m?.e.remove();
  m?.b.remove();
  const e = document.createElement('div'),
    b = document.createElement('div');
  e.className = 'lf';
  e.innerHTML = `<div class="ff"><div class="pgv" style="height:${h}px">${src}</div><i></i></div><div class="fb"></div>`;
  b.className = 'nb bh';
  b.innerHTML = back;
  let host = $('#whb');
  if (!host) {
    host = document.createElement('div');
    host.id = 'whb';
    host.className = 'flh';
    document.body.append(host);
  }
  host.style.width = w + 'px';
  host.append(e);
  fitPaper(e.querySelector('.paper'), h);
  e.remove();
  m = { key, e, b, s: e.querySelector('.ff > i'), k: e.querySelector('.fb') };
  made.set(i, m);
  return m;
}
// 今の紙の上に、束を置く。from＝今の紙、leaf(i,w,h)＝i枚目の紙、same＝同じ日の中（日付と写真は動かさない）
function leafStack(from, len, leaf, same) {
  const vw = $('#vw'),
    q = vw.getBoundingClientRect(),
    L = document.createElement('div');
  L.className = 'pgt rif' + (same ? ' same' : '');
  L.setAttribute('aria-hidden', 'true');
  Object.assign(L.style, { left: q.left + 'px', top: q.top + 'px', width: q.width + 'px', height: q.height + 'px' });
  // 今のページは、見えているとおりに写す（途中のページや、風になびくかども同じに見えるように）
  const e = document.createElement('div'),
    b = document.createElement('div');
  e.className = 'lf';
  e.innerHTML = '<div class="ff"><i></i></div><div class="fb"></div>';
  e.firstChild.prepend(pageCopy(vw, q.height));
  b.className = 'nb bh';
  if (!same)
    vw.parentElement.querySelectorAll(':scope > :is(.dn, .tk):not(.go)').forEach(x => b.append(x.cloneNode(true)));
  const now = { e, b, s: e.querySelector('.ff > i'), k: e.querySelector('.fb') };
  document.body.append(L);
  cur.hold = (cur.hold || 0) + 1; // めくれているあいだは、画面を描き直さない
  return { L, c: cur, from, len, leaf, same, now, w: vw.clientWidth, h: vw.clientHeight, on: new Map() };
}
// 束を p の位置にする。wide＝いちどにめくれる紙の広がり
function stackAt({ L, from, len, leaf, same, now, w, h, on }, p, wide) {
  const K = i => (i < 0 ? 1 : i >= len - 1 ? 0 : ramp((p - i - 0.5) / wide + 0.5, 0, 1)),
    a = Math.max(0, Math.floor(p) - 3),
    z = Math.min(len - 1, Math.ceil(p) + 3),
    keep = new Set();
  for (let i = a; i <= z; i++) {
    const k = K(i),
      pk = K(i - 1);
    if (k >= 1 || pk <= 0) continue;
    keep.add(i);
    const m = i === from ? now : leaf(i, w, h);
    if (!on.has(i)) {
      on.set(i, m);
      if (!same) L.prepend(m.b);
      L.append(m.e);
    }
    m.e.style.zIndex = k < 0.5 ? 200 - i : 300 + i;
    m.e.style.transform = k ? `perspective(1900px) rotateY(${-180 * k}deg)` : 'none';
    m.s.style.opacity =
      k > 0 ? 0.34 * Math.min(1, k * 2) : pk < 1 ? 0.42 * (1 - pk) + 0.12 * Math.sin(Math.PI * pk) : 0;
    m.k.style.opacity = k > 0.86 ? (1 - k) / 0.14 : 1;
    if (!same) m.b.style.transform = `translateY(${76 * Math.max(ramp(k, 0, 0.5), 1 - ramp(pk, 0.38, 1))}px)`;
  }
  for (const [i, m] of on)
    if (!keep.has(i)) {
      m.e.remove();
      m.b.remove();
      on.delete(i);
    }
}
// 束を片づける。めくれているあいだに届いていた変わり目は、ここで描く
function stackOff({ L, c }) {
  requestAnimationFrame(() => L.remove());
  if (!--c.hold && c.late) {
    c.late = false;
    if (cur === c && view === 'diary') c.reload();
  }
}

/* 日にちのホイール（2026-12-27 ユーザー決定）：iPhoneのタイマーの数字を横にした形。真ん中の日が大きく、左右は円筒のように小さく薄くなる。
   指で動かすのは、上に重ねた見えない横スクロール（流れ方と吸いつきは端末にまかせる）。その位置を1コマごとに読んで、数字と、上のノートの紙を描く。
   ゆっくりなら1枚ずつ、速いほど何枚も重なってめくれる */
const WHEEL = (() => {
  const W = 48, // 1日分の幅（css の .whl u と同じ）
    STEP = (15.5 * Math.PI) / 180,
    R = W / STEP,
    lim = (v, a, b) => Math.min(b, Math.max(a, v)),
    $a = s => app.querySelector(s);
  let B = null, // いまのノート {code, days（数字）, len（ひらける日の数）, fresh（まだ読んでいない日）, page(i), back(i)}
    pos = 0, // 見えている数字の位置。0が1枚目。途中の値もある
    goal = 0,
    raf = 0,
    live = null, // 指で回しているあいだの、紙の束
    down = false,
    roll = 0,
    idle = 0;
  const made = new Map(); // 前もって組んでおいた紙

  const html = b =>
    `<div class="whl" role="group" aria-label="${esc(b.label)}"><i></i><div class="nm" aria-hidden="true">${b.days
      .map((d, i) => `<b${b.fresh.has(i) ? ' class="new"' : ''}>${d}</b>`)
      .join('')}</div><div class="sc">${'<u></u>'.repeat(b.len)}</div></div>`;
  function paint() {
    const L = $a('.whl .nm')?.children;
    if (!L || !B) return;
    for (let i = 0; i < L.length; i++) {
      const a = (i - pos) * STEP,
        s = L[i].style,
        off = Math.abs(a) > 1.5;
      s.visibility = off ? 'hidden' : 'visible';
      if (off) continue;
      const near = lim(1 - Math.abs(i - pos), 0, 1);
      s.transform = `perspective(600px) translate3d(${R * Math.sin(a)}px,0,${R * (Math.cos(a) - 1)}px) rotateY(${a}rad) scale(${1 + 0.42 * near})`;
      s.opacity = (i >= B.len ? 0.32 : B.fresh.has(i) ? 1 : 0.66 + 0.34 * near) * Math.cos(a) ** 0.7;
    }
  }
  const show = p => {
    cancelAnimationFrame(raf);
    raf = 0;
    pos = goal = p;
    paint();
  };
  // 紙のほうがめくれたとき、数字が追いかける
  function to(p) {
    goal = p;
    if (RM) return show(p);
    if (raf || live) return;
    let last = performance.now();
    const step = t => {
      pos += (goal - pos) * (1 - Math.exp(-Math.min(40, Math.max(0, t - last)) / 90));
      last = t;
      if (Math.abs(goal - pos) < 0.003) pos = goal;
      paint();
      raf = pos === goal || view !== 'diary' ? 0 : requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  // 見えない横スクロールを、今のページに合わせる
  const sync = () => {
    const sc = $a('.whl .sc');
    if (sc && cur) sc.scrollLeft = cur.pi * W;
    paint();
  };
  const busy = () => cur.hold > (live ? 1 : 0) || !!$('.pgt:not(.rif)') || cur.writing;

  const leaf = (i, w, h) => leafEl(made, i, B.page(i), B.back(i), w, h);
  // 止まっているあいだに、となりの紙を組んでおく
  function ready() {
    clearTimeout(idle);
    const L = [1, -1, 2, -2, 3, -3].map(k => cur.pi + k).filter(i => i >= 0 && i < B.len),
      next = () => {
        const vw = $('#vw');
        if (!vw || view !== 'diary' || live || !L.length) return;
        if (!busy() && !swapEnd) leaf(L.shift(), vw.clientWidth, vw.clientHeight);
        idle = setTimeout(next, 60);
      };
    if (!RM) idle = setTimeout(next, 500);
  }
  function begin() {
    cancelAnimationFrame(raf);
    raf = 0;
    live = { ...leafStack(cur.pi, B.len, leaf), v: 0, p: pos, t: performance.now(), still: 0, tick: cur.pi };
    stackAt(live, pos, 1);
    requestAnimationFrame(spin);
  }
  function spin(t) {
    const s = live,
      sc = $a('.whl .sc');
    if (!s) return;
    if (!sc || cur !== s.c || view !== 'diary') return end();
    const dt = lim(t - s.t, 4, 40),
      p = sc.scrollLeft / W;
    s.t = t;
    s.v += ((Math.abs(p - s.p) / dt) * 1000 - s.v) * 0.25;
    s.still = p === s.p ? s.still + dt : 0;
    s.p = pos = goal = p;
    const n = lim(Math.round(p), 0, B.len - 1);
    if (n !== s.tick) {
      s.tick = n;
      if (down) hap();
    }
    paint();
    stackAt(s, p, 1 + lim((s.v - 2) * 0.14, 0, 1.8));
    if (s.still > 120 && !down && !roll) {
      if (Math.abs(p - n) < 0.02) return land(n);
      go(n); // 吸いつきが効かなかったとき
    }
    requestAnimationFrame(spin);
  }
  // 止まった日の画面を出してから、紙の束を片づける
  function land(n) {
    const c = cur;
    pos = goal = n;
    if (n !== c.pi) {
      NOTE.pi = n;
      drawDiary();
      phrase(app);
    } else paint();
    end();
  }
  function end() {
    const s = live,
      { c } = s;
    live = null;
    stackOff(s);
    if (cur === c && view === 'diary') ready();
  }

  // n日目まで自分で回る（数字や「届いたページを読む」を押したとき）
  function go(n) {
    const sc = $a('.whl .sc');
    if (!sc || busy()) return;
    n = lim(n, 0, B.len - 1);
    cancelAnimationFrame(roll);
    roll = 0;
    if (RM) {
      if (n !== cur.pi) {
        NOTE.pi = n;
        drawDiary();
      }
      return;
    }
    const a = sc.scrollLeft / W,
      ms = Math.min(1300, 380 + 90 * Math.abs(n - a)),
      t0 = performance.now(),
      f = t => {
        const u = lim((t - t0) / ms, 0, 1);
        sc.scrollLeft = W * (a + (n - a) * (1 - (1 - u) ** 3));
        roll = u < 1 && sc.isConnected ? requestAnimationFrame(f) : 0;
        if (!roll) sc.style.scrollSnapType = '';
      };
    if (Math.abs(n - a) < 0.004) return;
    sc.style.scrollSnapType = 'none';
    roll = requestAnimationFrame(f);
  }
  // 画面を描いたあとに呼ぶ
  function mount(b) {
    const same = B?.code === b.code;
    if (!same) {
      made.forEach(m => (m.e.remove(), m.b.remove()));
      made.clear();
      show(b.from ?? cur.pi);
    }
    B = b;
    const sc = $a('.whl .sc');
    sync();
    to(cur.pi);
    sc.addEventListener(
      'scroll',
      () => {
        if (live || Math.abs(sc.scrollLeft / W - cur.pi) < 0.004 || sc !== $a('.whl .sc')) return;
        if (busy() || swapEnd) sc.scrollLeft = cur.pi * W;
        else if (!RM) begin();
      },
      { passive: true }
    );
    const stop = () => {
      down = true;
      cancelAnimationFrame(roll);
      roll = 0;
      sc.style.scrollSnapType = '';
    };
    sc.addEventListener('touchstart', stop, { passive: true });
    ['touchend', 'touchcancel'].forEach(k =>
      sc.addEventListener(k, e => (down = e.touches.length > 0), { passive: true })
    );
    // 「動きを減らす」のときは、紙は動かさず、止まってから入れかえる
    if (RM) {
      let t = 0;
      sc.addEventListener('scroll', () => {
        show(sc.scrollLeft / W);
        clearTimeout(t);
        t = setTimeout(function rest() {
          if (!sc.isConnected) return;
          if (down) return void (t = setTimeout(rest, 160));
          const n = lim(Math.round(sc.scrollLeft / W), 0, B.len - 1);
          if (n !== cur.pi) land1(n);
        }, 160);
      });
    }
    sc.onclick = e => {
      const q = sc.getBoundingClientRect();
      go(Math.round(sc.scrollLeft / W + Math.asin(lim((e.clientX - q.left - q.width / 2) / R, -0.98, 0.98)) / STEP));
    };
    ready();
  }
  const land1 = n => {
    NOTE.pi = n;
    drawDiary();
  };
  // i日目を読み終えた
  const read = i => {
    B?.fresh.delete(i);
    $a('.whl .nm')?.children[i]?.classList.remove('new');
    paint();
  };
  return { html, mount, show, to, sync, go, read };
})();

/* 同じ日の続きのページを、まとめてめくる（2026-12-28 ユーザー要望「17回タップしないといけないのめんどくさい」）
   見本：PV = a 点をなぞる / b 顔の帯 / c かどを長押し */
const PV = window.PV || 'b';
const PAGES = (() => {
  const W = 36, // 1人分の幅（css の .pgs u と同じ）
    DOT = 11,
    lim = (v, a, b) => Math.min(b, Math.max(a, v)),
    $a = s => app.querySelector(s);
  let live = null,
    down = false,
    idle = 0,
    roll = 0,
    made = new Map(),
    of = '';
  const html = L =>
    L.length < 2 || PV === 'c'
      ? ''
      : PV === 'a'
        ? `<div class="pgs dt" style="--n:${L.length}"><div class="cap">${L.map(() => '<i></i>').join('')}</div></div>`
        : `<div class="pgs"><div class="cap"><div class="nm" aria-hidden="true">${L.map(x => `<b>${av(x.e.author, cur.d)}</b>`).join('')}</div><div class="sc">${'<u></u>'.repeat(L.length)}</div></div></div>`;
  const leaf = (i, w, h) => leafEl(made, i, cur.book.sheet(i), '', w, h);
  const busy = () => cur.hold > (live ? 1 : 0) || !!$('.pgt:not(.rif)') || cur.writing || !!swapEnd;
  function paint(p) {
    const L = $a('.pgs .nm')?.children || $a('.pgs.dt .cap')?.children;
    if (!L) return;
    for (let i = 0; i < L.length; i++) {
      const near = lim(1 - Math.abs(i - p), 0, 1);
      if (PV === 'a') {
        L[i].style.transform = `scale(${1 + 0.35 * near})`;
        L[i].style.opacity = 0.34 + 0.66 * near;
      } else {
        const x = i - p;
        L[i].style.visibility = Math.abs(x) > 4 ? 'hidden' : 'visible';
        L[i].style.transform = `translate3d(${x * W + lim(x, -1, 1) * 5}px,0,0) scale(${0.72 + 0.28 * near})`;
        L[i].style.opacity = 0.55 + 0.45 * near;
      }
    }
  }
  // drive(dt, p)＝いまの位置。done()＝もう動かないか
  function begin(drive, done) {
    if (live) return void Object.assign(live, { drive, done });
    if (busy()) return;
    clearTimeout(idle);
    live = {
      ...leafStack(cur.pj, cur.leaves.length, leaf, true),
      drive,
      done,
      v: 0,
      p: cur.pj,
      t: performance.now(),
      still: 0,
      tick: cur.pj
    };
    stackAt(live, live.p, 1);
    requestAnimationFrame(spin);
  }
  function spin(t) {
    const s = live;
    if (!s) return;
    if (cur !== s.c || view !== 'diary' || !$('#vw')) return end();
    const dt = lim(t - s.t, 4, 40),
      p = lim(s.drive(dt, s.p), 0, s.len - 1),
      n = Math.round(p);
    s.t = t;
    s.v += ((Math.abs(p - s.p) / dt) * 1000 - s.v) * 0.25;
    s.still = p === s.p ? s.still + dt : 0;
    s.p = p;
    if (n !== s.tick) {
      s.tick = n;
      if (down) hap();
    }
    paint(p);
    stackAt(s, p, 1 + lim((s.v - 2) * 0.14, 0, 1.8));
    if (s.still > (PV === 'b' ? 120 : 30) && !down && s.done()) {
      if (Math.abs(p - n) < 0.02) return land(n);
      if (PV === 'b') go(n);
    }
    requestAnimationFrame(spin);
  }
  // 止まったページの画面を出してから、紙の束を片づける
  function land(n) {
    if (n !== cur.pj) {
      SAMEDAY.pi = n;
      drawDiary();
      phrase(app);
    }
    end();
  }
  function end() {
    const s = live;
    live = null;
    stackOff(s);
    if (cur === s.c && view === 'diary') ready();
  }
  function ready() {
    clearTimeout(idle);
    if (RM || cur.leaves.length < 2) return;
    const c = cur,
      pi = cur.pi,
      L = cur.leaves
        .map((_, i) => i)
        .filter(i => i !== c.pj)
        .sort((a, b) => Math.abs(a - c.pj) - Math.abs(b - c.pj))
        .slice(0, 12),
      next = () => {
        const vw = $('#vw');
        if (!vw || view !== 'diary' || cur !== c || cur.pi !== pi || live || !L.length) return;
        if (!busy()) leaf(L.shift(), vw.clientWidth, vw.clientHeight);
        idle = setTimeout(next, 50);
      };
    idle = setTimeout(next, 350);
  }
  // 決まった位置へなめらかに寄る
  const near = (g, tau) => (dt, p) => (Math.abs(g() - p) < 0.004 ? g() : p + (g() - p) * (1 - Math.exp(-dt / tau)));
  const slide = () => {
    const sc = $a('.pgs .sc');
    return sc ? sc.scrollLeft / W : cur.pj;
  };
  // b：n人目まで自分で流れる
  function go(n) {
    const sc = $a('.pgs .sc');
    if (!sc || busy()) return;
    n = lim(n, 0, cur.leaves.length - 1);
    cancelAnimationFrame(roll);
    const a = sc.scrollLeft / W,
      ms = Math.min(1100, 360 + 80 * Math.abs(n - a)),
      t0 = performance.now(),
      f = t => {
        const u = lim((t - t0) / ms, 0, 1);
        sc.scrollLeft = W * (a + (n - a) * (1 - (1 - u) ** 3));
        roll = u < 1 && sc.isConnected ? requestAnimationFrame(f) : 0;
        if (!roll) sc.style.scrollSnapType = '';
      };
    if (Math.abs(n - a) < 0.004) return;
    if (RM) return land1(n);
    sc.style.scrollSnapType = 'none';
    roll = requestAnimationFrame(f);
  }
  const land1 = n => {
    SAMEDAY.pi = n;
    drawDiary();
  };
  function mountFaces() {
    const sc = $a('.pgs .sc');
    if (!sc) return;
    sc.scrollLeft = cur.pj * W;
    let t = 0;
    sc.addEventListener(
      'scroll',
      () => {
        if (sc !== $a('.pgs .sc') || live || Math.abs(sc.scrollLeft / W - cur.pj) < 0.004) return;
        if (busy()) sc.scrollLeft = cur.pj * W;
        else if (!RM) begin(slide, () => !roll);
        else {
          paint(slide());
          clearTimeout(t);
          t = setTimeout(function rest() {
            if (!sc.isConnected) return;
            if (down) return void (t = setTimeout(rest, 160));
            const n = lim(Math.round(slide()), 0, cur.leaves.length - 1);
            if (n !== cur.pj) land1(n);
          }, 160);
        }
      },
      { passive: true }
    );
    sc.addEventListener(
      'touchstart',
      () => {
        down = true;
        cancelAnimationFrame(roll);
        roll = 0;
        sc.style.scrollSnapType = '';
      },
      { passive: true }
    );
    ['touchend', 'touchcancel'].forEach(k =>
      sc.addEventListener(k, e => (down = e.touches.length > 0), { passive: true })
    );
    sc.onclick = e => {
      const q = sc.getBoundingClientRect();
      go(Math.round((sc.scrollLeft + e.clientX - q.left - q.width / 2) / W));
    };
  }
  // a：点をなぞる
  function mountDots() {
    const cap = $a('.pgs.dt .cap');
    if (!cap) return;
    let g = cur.pj;
    const at = e => {
      const L = cap.children,
        a = L[0].offsetLeft + L[0].offsetWidth / 2,
        z = L[L.length - 1].offsetLeft + L[0].offsetWidth / 2;
      return lim(((e.clientX - cap.getBoundingClientRect().left - a) / (z - a)) * (L.length - 1), 0, L.length - 1);
    };
    cap.onpointerdown = e => {
      if (busy()) return;
      cap.setPointerCapture(e.pointerId);
      down = true;
      cap.classList.add('on');
      g = at(e);
      begin(
        near(() => (down ? g : Math.round(g)), 55),
        () => true
      );
    };
    cap.onpointermove = e => down && (g = at(e));
    cap.onpointerup = cap.onpointercancel = () => {
      down = false;
      g = Math.round(g);
      cap.classList.remove('on');
    };
  }
  // c：かどを押しつづけると、だんだん速くめくれつづける
  function mountHold(vw) {
    vw.querySelectorAll('.cnr').forEach(b => {
      const d = b.matches('.nx') ? 1 : -1;
      let t = 0,
        held = false;
      b.onpointerdown = e => {
        held = false;
        b.setPointerCapture(e.pointerId);
        t = setTimeout(() => {
          if (busy()) return;
          held = down = true;
          hap();
          let v = 2.5,
            stop = null;
          begin(
            (dt, p) => {
              if (down) {
                v = Math.min(13, v + (dt / 1000) * 7);
                return p + (d * v * dt) / 1000;
              }
              stop ??= lim(d > 0 ? Math.ceil(p + v * 0.05) : Math.floor(p - v * 0.05), 0, cur.leaves.length - 1);
              return near(() => stop, 110)(dt, p);
            },
            () => true
          );
        }, 320);
      };
      b.onpointerup = b.onpointercancel = () => {
        clearTimeout(t);
        down = false;
      };
      const f = b.onclick;
      b.onclick = () => !held && f();
    });
  }
  function mount(vw) {
    const k = cur.code + '|' + cur.pi;
    if (k !== of) made = new Map();
    of = k;
    if (cur.leaves.length < 2) return;
    down = false;
    if (PV === 'a') mountDots();
    else if (PV === 'b') mountFaces();
    else mountHold(vw);
    paint(cur.pj);
    ready();
  }
  return { html, mount, paint };
})();

/* 続きのページがある紙の右下のかど（2026-12-27 ユーザー要望「ページの端をすこし捲れさせる」「靡かせる」）：
   斜めの折り目から先を円筒に丸め、細かい面に分けてぬる。紙そのものは、折り目から先を切り抜く */
const CORNER = (() => {
  const Z = 150, // 絵の大きさ（css の .crl と同じ）
    mix = (a, b, m) => a.map((v, i) => Math.round(v + (b[i] - v) * Math.min(1, Math.max(0, m))));
  let raf = 0,
    last = 0;
  function draw(cv, pp, t, amt) {
    const g = cv.getContext('2d'),
      gust = 0.5 + 0.5 * Math.sin(t * 0.9) * Math.sin(t * 0.53 + 1),
      phi = 0.86 + 0.05 * Math.sin(t * 1.7),
      cu = Math.cos(phi),
      su = Math.sin(phi),
      D = (54 + 6 * Math.sin(t * 2.1) * (0.35 + gust) + 7 * gust) * amt, // かどから折り目まで
      top = 2.25 + 0.4 * gust + 0.12 * Math.sin(t * 3.1); // かどの丸まりの角度
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    if (D < 2) {
      pp.style.clipPath = '';
      return;
    }
    const ex = D / cu,
      ey = D / su;
    pp.style.clipPath = `polygon(0 0,100% 0,100% calc(100% - ${ey - 0.5}px),calc(100% - ${ex - 0.5}px) 100%,0 100%)`;
    const s = cv.width / Z;
    g.setTransform(s, 0, 0, s, cv.width, cv.height);
    // d＝折り目からの長さ、m＝折り目にそった位置（0〜1）。原点は紙のかど
    const at = (d, m) => {
        const a0 = ((d - D) * cu) / su,
          a1 = ((D - d) * su) / cu,
          l = a0 + (a1 - a0) * m,
          q = (top + 0.2 * (0.3 + gust) * Math.sin(t * 4.6 + m * 2.2) * Math.min(1, 3 * (1 - d / D))) / D,
          a = d * q,
          al = Math.sin(a) / q,
          up = (1 - Math.cos(a)) / q;
        return { x: (al - D) * cu - l * su - up * 0.1, y: (al - D) * su + l * cu - up * 0.34, a };
      },
      N = 22,
      M = 8,
      G = Array.from({ length: N + 1 }, (_, i) =>
        Array.from({ length: M + 1 }, (_, k) => at((D * i * 0.9999) / N, k / M))
      );
    // 下の紙に落ちる影
    const sh = g.createLinearGradient(-D * cu, -D * su, -D * cu * 0.1, -D * su * 0.1);
    sh.addColorStop(0, 'rgba(50,30,14,.62)');
    sh.addColorStop(0.55, 'rgba(50,30,14,.26)');
    sh.addColorStop(1, 'rgba(50,30,14,.04)');
    g.fillStyle = sh;
    g.beginPath();
    g.moveTo(0, -ey);
    g.lineTo(0, 0);
    g.lineTo(-ex, 0);
    g.fill();
    g.lineWidth = 0.7;
    for (let i = 0; i < N; i++)
      for (let k = 0; k < M; k++) {
        const L = [G[i][k], G[i + 1][k], G[i + 1][k + 1], G[i][k + 1]],
          th = (L[0].a + L[2].a) / 2,
          lit = 0.75 * Math.cos(th) + 0.6 * Math.sin(th);
        g.fillStyle = g.strokeStyle = `rgb(${
          th > 1.35
            ? mix([236, 226, 208], [172, 152, 126], (2.35 - th) * 0.85)
            : lit > 0.75
              ? mix([244, 235, 219], [255, 251, 242], (lit - 0.75) * 4)
              : mix([244, 235, 219], [190, 172, 148], (0.75 - lit) * 1.4)
        })`;
        g.beginPath();
        L.forEach(v => g.lineTo(v.x, v.y));
        g.closePath();
        g.fill();
        g.stroke();
      }
    // 紙のふち
    g.beginPath();
    G.forEach(r => g.lineTo(r[0].x, r[0].y));
    [...G].reverse().forEach(r => g.lineTo(r[M].x, r[M].y));
    g.strokeStyle = 'rgba(120,92,60,.45)';
    g.lineWidth = 0.8;
    g.stroke();
  }
  function step(t) {
    raf = 0;
    const cv = app.querySelector('#vw > .crl');
    if (!cv || view !== 'diary') return;
    // めくれているあいだは、写した紙と形がずれないように止めておく
    if (!$('.pgt') && !cur.hold) {
      cv._k = Math.min(1, (cv._k || 0) + Math.min(40, Math.max(0, t - last)) / 420);
      draw(cv, app.querySelector('#vw > .paper'), RM ? 0 : t / 1000, RM ? 1 : ramp(cv._k, 0, 1));
      if (RM) return;
    }
    last = t;
    raf = requestAnimationFrame(step);
  }
  return () => {
    if (!raf) raf = requestAnimationFrame(step);
  };
})();
