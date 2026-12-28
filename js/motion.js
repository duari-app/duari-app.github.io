// 動きの土台：画面の切りかえ、開く・閉じる、引いて閉じる

/* ---------- 動き（2026-12-23）----------
   決まり：形・大きさ・画面を急に切りかえない。前の画面と次の画面を、同じ物の動きとしてつなぐ。動かすのは位置・傾き・透けかただけ（軽くて、かくつかない） */
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.32,.72,0,1)';
// iPhoneと同じ「ばね」の動き（app.css の --smooth と --snap）。画面の移動は520ミリ秒で使う
const cssEase = (k, old) => getComputedStyle(document.documentElement).getPropertyValue(k).trim() || old;
const SMOOTH = cssEase('--smooth', EASE),
  SNAP = cssEase('--snap', EASE);
// 文節の改行（budoux.js）は次のコマで入るので、動かす前に済ませる。動きはじめてから行が変わると、紙の高さがとび、描き直しも増える
const phrase = e => {
  try {
    window.phraseNow && phraseNow(e);
  } catch (_) {}
};
// iPhoneの「左端からスワイプで戻る」は、画面の動きをiPhoneがつけてくれる。こちらの動きを重ねると2回動いて見えるので、そのときだけ止める
let edgeT = 0,
  swiped = false;
addEventListener(
  'touchstart',
  e => {
    const x = e.touches[0].clientX;
    edgeT = x < 28 || x > innerWidth - 28 ? Date.now() : 0;
  },
  { passive: true, capture: true }
);
addEventListener(
  'click',
  () => {
    edgeT = 0;
  },
  true
);
addEventListener(
  'popstate',
  e => {
    swiped = !!e.hasUAVisualTransition || Date.now() - edgeT < 1500;
    edgeT = 0;
    // 読みこみを待ってから描く画面もあるので、少し長めに覚えておく（2026-12-27 点検89）
    if (swiped)
      setTimeout(() => {
        swiped = false;
      }, 600);
  },
  true
);
// 重ねた画面を、動きをつけて片づける（.bye の動きは index.html）
function bye(el, ms = 260) {
  if (!el || el._bye) return;
  el._bye = 1;
  if (swiped || RM) {
    el.remove();
    return;
  }
  el.classList.add('bye');
  setTimeout(() => el.remove(), ms);
}
const fade = (el, a, b, o = {}) =>
  el.animate([{ opacity: a }, { opacity: b }], { duration: 220, easing: 'ease-out', fill: 'backwards', ...o });
// 読みこみが終わって出てくる中身は、ふわっと出す
const arrive = els => {
  if (!RM)
    [...els].forEach(e => {
      if (e.nodeType === 1 && !e.matches('.nav,.cdn,h1,.ld,.plw')) fade(e, 0, 1, { duration: 260 });
    });
};
let swapping = false;
new MutationObserver(ms => {
  if (swapping) return;
  ms.forEach(m => {
    if ([...m.removedNodes].some(n => n.nodeType === 1 && (n.matches('.ld') || n.querySelector('.ld'))))
      arrive(m.addedNodes);
  });
}).observe(app, { childList: true, subtree: true });
// 高さを変えながら出す・しまう
function grow(el) {
  if (RM) return;
  const c = getComputedStyle(el),
    h = el.offsetHeight;
  el.animate(
    [
      { height: 0, opacity: 0, paddingTop: 0, paddingBottom: 0, marginBottom: 0, overflow: 'hidden' },
      {
        height: h + 'px',
        opacity: 1,
        paddingTop: c.paddingTop,
        paddingBottom: c.paddingBottom,
        marginBottom: c.marginBottom,
        overflow: 'hidden'
      }
    ],
    { duration: 400, easing: SMOOTH }
  );
}
function shrinkOut(el, done) {
  const end = () => (done ? done() : el.remove());
  if (RM || !el.offsetHeight) return end();
  const c = getComputedStyle(el);
  el.style.pointerEvents = 'none';
  el.animate(
    [
      {
        height: el.offsetHeight + 'px',
        minHeight: 0,
        opacity: 1,
        paddingTop: c.paddingTop,
        paddingBottom: c.paddingBottom,
        marginBottom: c.marginBottom,
        overflow: 'hidden'
      },
      { height: 0, minHeight: 0, opacity: 0, paddingTop: 0, paddingBottom: 0, marginBottom: 0, overflow: 'hidden' }
    ],
    { duration: 360, easing: SMOOTH, fill: 'forwards' }
  ).finished.then(() => {
    el.getAnimations().forEach(x => x.cancel());
    el.style.pointerEvents = '';
    end();
  }, end);
}
// 下から出る画面は、指についてくる。60px以上おろすか、すばやく払うと閉じる
function pull(root, sel, close) {
  let y0 = null,
    box = null,
    dy = 0,
    t0 = 0;
  root.addEventListener(
    'touchstart',
    e => {
      box = e.target.closest(sel);
      y0 = box && box.scrollTop <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null;
      dy = 0;
      t0 = performance.now();
    },
    { passive: true }
  );
  root.addEventListener(
    'touchmove',
    e => {
      if (y0 == null) return;
      dy = e.touches[0].clientY - y0;
      if (dy <= 0) {
        if (box.style.transform) box.style.transform = '';
        return;
      }
      if (e.cancelable) e.preventDefault();
      box.style.transition = 'none';
      box.style.transform = `translateY(${dy}px)`;
    },
    { passive: false }
  );
  const end = () => {
    if (y0 == null) return;
    y0 = null;
    if (dy <= 0) return;
    box.style.transition = '';
    if (dy > 60 || dy / (performance.now() - t0) > 0.5) {
      close();
      if (box.closest('.dim')) box.style.transform = '';
    } else {
      box.style.transition = `transform .3s ${SMOOTH}`;
      box.style.transform = '';
      const b = box;
      setTimeout(() => {
        b.style.transition = '';
      }, 320);
    }
  };
  root.addEventListener('touchend', end);
  root.addEventListener('touchcancel', end);
}
// 中を上下に動かせる所では、読みはじめより上・読み終わりより下へ引いたときだけ、画面を動かす
const tugRoom = (e, el) => {
  const r = { up: true, down: true, stop: !e.target.closest('input,textarea') };
  for (let x = e.target; x; x = x === el ? null : x.parentElement) {
    if (x.scrollWidth > x.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(x).overflowX)) r.stop = false;
    if (x.scrollHeight <= x.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(x).overflowY)) continue;
    r.long = true;
    r.stop = false;
    if (x.scrollTop > 0) r.down = false;
    if (x.scrollTop + x.clientHeight < x.scrollHeight - 1) r.up = false;
  }
  return r;
};
// 重ねてひらいた画面は、上か下に引くと指についてきて、離すと閉じる
// can(e)=引いてよい向き {up, down}（だめなら null）／hold(y, tr)=y だけずらす（tr=もとの場所へ戻す）／close(y)=引いた場所から閉じる
// 文字を打っているあいだは閉じない。1回目に下へ引いたときは、キーボードだけをしまう
function tug(el, { can, hold, close }) {
  let g = null;
  el.addEventListener(
    'touchstart',
    e => {
      if (g?.on) hold(0, true);
      g = null;
      const c = e.touches.length === 1 && can(e),
        t = e.touches[0],
        a = document.activeElement,
        typing = el.contains(a) && a.matches('input,textarea') && a;
      if (!c) return;
      // 打っている文の上から引いたときは、すばやく下へ引いたときだけしまう（ゆっくりは、カーソルを動かす操作）
      const till = !typing ? 0 : !e.target.closest('input,textarea') ? Infinity : c.down ? performance.now() + 350 : 0;
      if (typing) c.up = c.down = false;
      g = { ...c, x: t.clientX, y: t.clientY, v: 0, P: [], key: typing, till };
    },
    { passive: true }
  );
  el.addEventListener(
    'touchmove',
    e => {
      if (!g) return;
      const x = e.touches[0].clientX - g.x,
        y = e.touches[0].clientY - g.y;
      if (!g.on) {
        if (g.no || Math.abs(x) >= Math.abs(y) || !(y < 0 ? g.up : g.down)) {
          if (Math.hypot(x, y) > 8) g.no = true;
          if (g.key && performance.now() < g.till && y > 24 && y > Math.abs(x)) {
            g.key.blur();
            g.key = null;
          }
          // 中に動かす物がないときは、うしろの画面が動かないように止める
          if (g.stop && e.cancelable) e.preventDefault();
          return;
        }
        if (e.cancelable) e.preventDefault();
        if (Math.abs(y) < 6) return;
        g.on = true;
        g.y += Math.sign(y) * 6;
      }
      if (e.cancelable) e.preventDefault();
      g.v = e.touches[0].clientY - g.y;
      g.P.push([performance.now(), g.v]);
      while (g.P.length > 2 && g.P.at(-1)[0] - g.P[0][0] > 90) g.P.shift();
      hold(g.v);
    },
    { passive: false }
  );
  const drop = go => {
    const t = g;
    g = null;
    if (!t?.on) return;
    const [t1, y1] = t.P[0],
      far = Math.abs(t.v),
      v = ((t.v - y1) * (Math.sign(t.v) || 1)) / Math.max(1, performance.now() - t1);
    // 長い文を読み終えた勢いで閉じてしまわないように、下のはしから上へは、しっかり引いたときだけ閉じる
    const ok = t.long && t.v < 0 ? far > 110 : far > 24 && (far > 80 || v > 0.4);
    if (go && v > -0.2 && ok) close(t.v);
    else hold(0, true);
  };
  el.addEventListener('touchend', () => drop(true));
  el.addEventListener('touchcancel', () => drop(false));
}
// 横から入ってくる画面は、画面ごと指についてきて、引いた向きへ出ていく
function tugPage(el, close) {
  el.classList.add('tug');
  tug(el, {
    can: e => (el._bye || e.touches[0].clientX <= 24 ? null : tugRoom(e, el)),
    hold: (y, tr) => {
      el.classList.toggle('held', !tr);
      el.style.translate = `0 ${y}px`;
    },
    close: y => {
      el.style.setProperty('--out', y < 0 ? '-100%' : '100%');
      el.classList.add('flung');
      close();
    }
  });
}
/* 画面の移動。draw() が中身を入れかえたあと、前の中身を1枚の紙として残し、2枚をいっしょに動かす
   push=右から重なる／pop=右へどいて戻る／up・down=書く画面が下から出る・しまう／paper=ノートの紙がそのまま形を変える／fade=同じ階の移動
   zoom=場所に並ぶ本が、手前に大きくなってひらく・閉じて帰る（bk がその本。js/map.js の bookZoom） */
let swapEnd = null;
function swap(kind, draw, bk) {
  if (swapEnd) swapEnd();
  $('.pgt')?.remove();
  const kids = [...app.childNodes],
    cls = app.className,
    y = scrollY,
    vw = $('#vw'),
    vs = vw ? vw.scrollTop : 0,
    sh = app.querySelector('.lmb'),
    sx = sh ? sh.scrollLeft : 0,
    pa = kind === 'paper' && app.querySelector('.nb'),
    A = pa && pa.getBoundingClientRect();
  swapping = true;
  let r;
  try {
    r = draw();
  } finally {
    queueMicrotask(() => {
      swapping = false;
    });
  }
  if (!kind || RM || swiped || !kids.length || app.contains(kids[0]) || document.hidden) return r;
  phrase(app);
  const g = document.createElement('div'),
    m = document.createElement('main');
  g.className = 'gho';
  g.inert = true;
  g.setAttribute('aria-hidden', 'true');
  m.className = cls;
  m.append(...kids);
  g.append(m);
  g.style.paddingTop = app.offsetTop + 'px';
  document.body.append(g);
  g.scrollTop = y;
  if (vw) vw.scrollTop = vs;
  if (sh) sh.scrollLeft = sx;
  const an = [],
    go = (e, k, o) => an.push(e.animate(k, { duration: 400, easing: SMOOTH, fill: 'both', ...o }));
  const pb = pa && app.querySelector('.nb');
  if (kind === 'paper' && !pb) kind = 'fade';
  // パソコンやiPadの広い画面では、中身は真ん中の600pxだけなので、横へ動かすと前と次の画面が並んで見える。その場で、前の画面を消してから次を出す
  const wide = document.documentElement.clientWidth > app.offsetWidth;
  const clean = kind === 'zoom' && bookZoom(g, m, bk, go);
  if (kind === 'zoom' && !clean) kind = app.querySelector('.lmk') ? 'push' : 'pop';
  if (wide && (kind === 'push' || kind === 'pop')) kind = 'fade';
  if (clean) {
    // 動きは bookZoom がつけた
  } else if (kind === 'push' || kind === 'pop') {
    // 前へ進むと右から重なり、戻ると右へどく。帯は同じだけ逆へ動かして、その場に止めておく
    const fwd = kind === 'push',
      W = app.offsetWidth,
      o = { duration: 520, easing: SMOOTH },
      x = v => ({ transform: `translateX(${v}px)` }),
      over = fwd ? app : m,
      under = fwd ? m : app,
      turn = L => (fwd ? L : L.reverse());
    g.classList.add('gsl');
    if (fwd) app.classList.add('mv');
    else g.classList.add('top');
    go(over, turn([x(W), x(0)]), o);
    go(
      under,
      turn([
        { ...x(0), opacity: 1 },
        { ...x(-W * 0.28), opacity: 0.4 }
      ]),
      o
    );
    const bar = (root, a, b, inn) => {
      const n = root.querySelector(':scope>.nav');
      if (!n) return;
      go(n, [x(-a), x(-b)], o);
      // 前の題が消えきってから次の題を出す。重なると「設定アカウント」のようにくっついて見える（2026-12-27 点検89）
      // 下になる画面は、帯の地を残して中身だけを消す。帯ごと消すと、うしろの一覧が題に重なって見える
      const o2 = { duration: inn ? 240 : 140, delay: inn ? 150 : 0, easing: 'ease-out' };
      const off = n.classList.contains('cl') ? '.logo' : '.nt'; // 送ったあとかどうかで、題とロゴの片方は出ていない（ui.js の navFold）
      (inn === fwd ? [n] : [...n.children].filter(e => !e.matches(off))).forEach(e =>
        go(e, inn ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], o2)
      );
      const t = n.querySelector('.t');
      if (t) go(t, inn ? [x(fwd ? 36 : -36), x(0)] : [x(0), x(fwd ? -36 : 36)], o);
    };
    if (fwd) {
      bar(app, W, 0, true);
      bar(m, 0, -W * 0.28, false);
    } else {
      bar(app, -W * 0.28, 0, true);
      bar(m, 0, W, false);
    }
  } else if (kind === 'up') {
    app.classList.add('mv');
    go(app, [{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 560, easing: SMOOTH });
    go(g, [{ opacity: 1 }, { opacity: 0.35 }], { duration: 560, easing: SMOOTH });
  } else if (kind === 'down') {
    g.classList.add('top');
    go(g, [{ transform: 'none' }, { transform: 'translateY(100%)' }], { duration: 460, easing: SMOOTH });
    go(app, [{ opacity: 0.35 }, { opacity: 1 }]);
  } else if (kind === 'paper') {
    g.classList.add('top', 'clr');
    const B = pb.getBoundingClientRect(),
      d = A.height - B.height,
      dy = A.top - B.top,
      ins = v => `inset(-100px -24px ${v}px -24px)`,
      o = { duration: 420 };
    // 読むノートと書くノートは同じ1冊。位置と高さをつなぎ、上に書いてあるものだけを入れかえる
    go(
      pb,
      [
        { transform: `translateY(${dy}px)`, clipPath: ins(d < 0 ? -d : -40) },
        { transform: 'none', clipPath: ins(-40) }
      ],
      o
    );
    go(
      pa,
      [
        { transform: 'none', clipPath: ins(-40) },
        { transform: `translateY(${-dy}px)`, clipPath: ins(d > 0 ? d : -40) }
      ],
      o
    );
    go(pa, [{ opacity: 1 }, { opacity: 0 }], { duration: 120, delay: 150, easing: 'linear' });
    // 紙のうしろの日付と写真は、しまってから、次の画面の物を出す
    tuck(pb, pa);
    pa.querySelectorAll('.tk,.dn').forEach(e => e.replaceChildren());
    pa.querySelectorAll('.ent').forEach(e =>
      go(e, [{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'ease-out' })
    );
    pb.querySelectorAll('.ent').forEach(e =>
      go(e, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 200, easing: 'ease-out' })
    );
    const rest = (root, p) => {
      const L = [];
      for (let e = p; e && e !== root; e = e.parentElement)
        L.push(...[...e.parentElement.children].filter(x => x !== e));
      return L;
    };
    rest(m, pa).forEach(e => go(e, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out' }));
    rest(app, pb).forEach(e =>
      go(e, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 120, easing: 'ease-out' })
    );
  } else {
    g.classList.add('top', 'clr');
    // タブどうしは、上の帯（ロゴ・ベル・日数）が同じなので、そのまま残して中身だけを入れかえる
    const same = [m, app].every(e => e.querySelector(':scope>.nav .logo')) && !app.querySelector('.nav.cl');
    if (same) m.querySelector(':scope>.nav').style.visibility = 'hidden';
    const L = same ? [...app.children].filter(e => !e.matches('.nav')) : [app];
    go(g, [{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'ease-out' });
    L.forEach(e =>
      go(e, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: wide ? 140 : 40, easing: 'ease-out' })
    );
  }
  const end = () => {
    if (swapEnd !== end) return;
    swapEnd = null;
    // 動かした本（.lmz）は、着いた所の形のまま外す。先に動きをやめると、大きな本が一瞬出る
    an.forEach(x => x.effect.target.closest('.lmz') || x.cancel());
    app.classList.remove('mv');
    clean && clean();
    g.remove();
  };
  swapEnd = end;
  Promise.all(an.map(x => x.finished)).then(end, end);
  setTimeout(end, 900);
  return r;
}
// 震え（Androidとアプリ版のみ。iPhoneのブラウザは震わせられない）
function hap(n = 1) {
  if (NATIVE) {
    Capacitor.Plugins.Haptics?.impact({ style: n > 2 ? 'HEAVY' : n > 1 ? 'MEDIUM' : 'LIGHT' }).catch(() => {});
    return;
  }
  if (navigator.vibrate) navigator.vibrate(n > 1 ? [18, 40, 30] : 10);
}
