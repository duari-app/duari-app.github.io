// 動きの土台：画面の切りかえ、開く・閉じる、引いて閉じる

/* ---------- 動き（2026-12-23）----------
   決まり：形・大きさ・画面を急に切りかえない。前の画面と次の画面を、同じ物の動きとしてつなぐ。動かすのは位置・傾き・透けかただけ（軽くて、かくつかない） */
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.32,.72,0,1)';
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
    if (swiped)
      setTimeout(() => {
        swiped = false;
      }, 120);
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
      if (e.nodeType === 1 && !e.matches('.nav,.cdn,h1,.ld,#pmap')) fade(e, 0, 1, { duration: 260 });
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
    { duration: 320, easing: EASE }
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
    { duration: 280, easing: EASE, fill: 'forwards' }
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
      box.style.transition = `transform .3s ${EASE}`;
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
/* 画面の移動。draw() が中身を入れかえたあと、前の中身を1枚の紙として残し、2枚をいっしょに動かす
   push=右から重なる／pop=右へどいて戻る／up・down=書く画面が下から出る・しまう／paper=ノートの紙がそのまま形を変える／fade=同じ階の移動 */
let swapEnd = null;
function swap(kind, draw) {
  if (swapEnd) swapEnd();
  $('.pgt')?.remove();
  const kids = [...app.childNodes],
    cls = app.className,
    y = scrollY,
    vw = $('#vw'),
    vs = vw ? vw.scrollTop : 0,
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
  const an = [],
    go = (e, k, o) => an.push(e.animate(k, { duration: 400, easing: EASE, fill: 'both', ...o }));
  const pb = pa && app.querySelector('.nb');
  if (kind === 'paper' && !pb) kind = 'fade';
  if (kind === 'push') {
    app.classList.add('mv');
    go(app, [{ transform: 'translateX(100%)' }, { transform: 'none' }]);
    go(g, [
      { transform: 'none', opacity: 1 },
      { transform: 'translateX(-28%)', opacity: 0.35 }
    ]);
  } else if (kind === 'pop') {
    g.classList.add('top');
    go(g, [{ transform: 'none' }, { transform: 'translateX(100%)' }]);
    go(app, [
      { transform: 'translateX(-28%)', opacity: 0.35 },
      { transform: 'none', opacity: 1 }
    ]);
  } else if (kind === 'up') {
    app.classList.add('mv');
    go(app, [{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 460 });
    go(g, [{ opacity: 1 }, { opacity: 0.35 }], { duration: 460 });
  } else if (kind === 'down') {
    g.classList.add('top');
    go(g, [{ transform: 'none' }, { transform: 'translateY(100%)' }], { duration: 400 });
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
    go(g, [{ opacity: 1 }, { opacity: 0 }], { duration: 130, easing: 'ease-out' });
    go(app, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 70, easing: 'ease-out' });
  }
  const end = () => {
    if (swapEnd !== end) return;
    swapEnd = null;
    an.forEach(x => x.cancel());
    app.classList.remove('mv');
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
