/* ---------- 小さな動き（2026-12-24）----------
   ユーザーが送ってくれた見本（Tiny Motions）を手本に、押した・えらんだ・届いたことが指に伝わる小さな動きを足す。
   決まり：動かすのは大きさ・位置・傾き・透けかただけ（iPhoneでも軽い）。「動きを減らす」の設定では何もしない。
   画面の中身はさわらず、外から見て動きだけを重ねる（app.js の描き直しとぶつからないように） */
/* 指をすべらせて選ぶ（2026-12-26 ユーザー要望「タップのやつをスライドできる仕組み、全部に入れてよ」）
   並んだ選択肢は、押した指をはなさずに動かすと、選ぶ所がついてきて、はなした所が選ばれる。外へ大きくそれてはなすと、何もしない。
   1つ追加するときは SLIDE に [囲み, 選ぶ物, 見せ方] を足し、app.css の「指をすべらせて選ぶ所」にも囲みを足す。
   見せ方：tab・seg＝板が指についてくる／hv＝指の下の物に .hv が付く／live＝なぞっているあいだも、そのつど選ぶ */
(() => {
  const SLIDE = [
      ['#tabbar', 'a', 'tab'],
      ['.seg', 'label,button', 'seg'],
      ['.ltr', 'button', 'hv'],
      ['span.wx[role=group]', 'button', 'hv'],
      ['#emo .eg', 'button', 'live'],
      ['#sheetBox .grp:not(.long)', '[data-i]', 'hv'],
      ['#dlg .bt', 'button:not([hidden])', 'hv'],
      ['#dlgOpts', 'label:has(input[type=radio]),[data-c]', 'hv'],
      ['.grp.pvo', '[role=radio]', 'hv']
    ],
    FAR = 56;
  let S = null,
    mute = 0;
  const find = t => {
    if (!t.closest) return null;
    const sw = t.closest('[role=switch]');
    if (sw) return { g: sw, how: 'sw', L: [] };
    for (const [box, item, how] of SLIDE) {
      const g = t.closest(box);
      if (g && t.closest(item)) return { g, how, L: [...g.querySelectorAll(item)].filter(e => e.offsetWidth) };
    }
    return null;
  };
  // 指にいちばん近い物。離れすぎたら null
  const near = (x, y) => {
    let hit = null,
      min = FAR;
    S.L.forEach(e => {
      const q = e.getBoundingClientRect(),
        d = Math.hypot(Math.max(q.left - x, 0, x - q.right), Math.max(q.top - y, 0, y - q.bottom));
      if (d < min) {
        min = d;
        hit = e;
      }
    });
    return hit;
  };
  const lit = e => {
    if (e === S.at) return;
    S.at?.classList.remove('hv');
    S.at = e;
    e?.classList.add('hv');
    if (S.moved && e) hap();
  };
  const isOn = e => e.matches('.on,[aria-pressed=true],[aria-checked=true]') || !!e.querySelector('input:checked');
  const begin = () => {
    S.moved = true;
    S.g.classList.add('drg');
    if (S.how === 'seg') {
      const a = S.L.find(isOn) || S.at,
        p = document.createElement('i');
      p.className = 'segp';
      Object.assign(p.style, {
        left: a.offsetLeft + 'px',
        top: a.offsetTop + 'px',
        width: a.offsetWidth + 'px',
        height: a.offsetHeight + 'px'
      });
      S.g.querySelectorAll(':scope>.segp').forEach(x => x.remove());
      S.g.prepend(p);
      p.offsetWidth; // 今の場所から動かしはじめる
      S.g.classList.add('sl');
      S.p = p;
      S.a = a;
    }
  };
  // 板を x の所へ（はしからは出ない）
  const plate = x => {
    const Q = S.L.map(e => e.getBoundingClientRect()),
      C = Q.map(q => q.left + q.width / 2),
      n = Q.length - 1,
      c = Math.min(Math.max(x, C[0]), C[n]),
      i = Math.max(
        0,
        C.findLastIndex((m, j) => j < n && m <= c)
      ),
      u = n ? (c - C[i]) / (C[i + 1] - C[i]) : 0,
      w = n ? Q[i].width + (Q[i + 1].width - Q[i].width) * u : Q[0].width; // 幅のちがう物のあいだでは、板の幅も少しずつ変わる
    if (S.how === 'tab') S.g.style.setProperty('--k', (i + u).toFixed(3));
    else {
      S.p.style.transform = `translateX(${c - w / 2 - S.a.getBoundingClientRect().left}px)`;
      S.p.style.width = w + 'px';
    }
  };
  const move = (x, y) => {
    if (S.how === 'sw') {
      const v = Math.min(15, Math.max(0, S.on * 15 + x - S.x));
      S.v = v;
      S.g.style.setProperty('--x', v + 'px');
      return;
    }
    const e = near(x, y);
    if (S.how === 'live' && e && e !== S.at) {
      lit(e);
      e.click();
    } else lit(e);
    if (S.how === 'tab' || S.how === 'seg') plate(e ? x : mid(S.L.find(isOn) || S.L[0]));
  };
  const mid = e => {
    const q = e.getBoundingClientRect();
    return (q.left + q.right) / 2;
  };
  const end = (e, ok) => {
    const s = S;
    if (!s || e.pointerId !== s.id) return;
    const to = s.at;
    if (s.moved && s.how !== 'sw') {
      const goal = (ok && to) || s.L.find(isOn);
      if (goal && (s.how === 'tab' || s.how === 'seg')) {
        s.g.classList.remove('drg');
        s.g.classList.add('drop');
        plate(mid(goal));
        setTimeout(() => {
          s.g.classList.remove('drop');
          if (s.p) {
            s.p.remove();
            s.g.classList.remove('sl');
          }
        }, 520);
      }
    }
    s.L.forEach(x => x.classList.remove('hv'));
    S = null;
    s.g.classList.remove('drg');
    if (!s.moved) return;
    mute = performance.now() + 400; // このあとブラウザが送ってくる「押した」は、二重になるので捨てる
    if (!ok) return;
    if (s.how === 'sw') {
      if (s.v > 7.5 !== s.on) s.g.click();
    } else if (to && s.how !== 'live') to.click();
  };
  addEventListener(
    'pointerdown',
    e => {
      if (S || !e.isPrimary || e.button) return;
      const f = find(e.target);
      if (!f) return;
      if (f.how === 'sw') {
        const t = f.g.querySelector('.tgl');
        if (!t || f.g.disabled || e.clientX < t.getBoundingClientRect().left - 12) return;
        f.on = f.g.getAttribute('aria-checked') === 'true';
      }
      S = { ...f, id: e.pointerId, x: e.clientX, y: e.clientY, at: null, moved: false };
      if (S.how === 'hv') lit(near(S.x, S.y));
    },
    true
  );
  addEventListener(
    'pointermove',
    e => {
      if (!S || e.pointerId !== S.id) return;
      if (!S.g.isConnected) {
        S = null;
        return;
      }
      if (!S.moved) {
        if (Math.hypot(e.clientX - S.x, e.clientY - S.y) < 8) return;
        begin();
      }
      move(e.clientX, e.clientY);
    },
    true
  );
  addEventListener('pointerup', e => end(e, true), true);
  addEventListener('pointercancel', e => end(e, false), true);
  addEventListener(
    'click',
    e => {
      if (!e.isTrusted || performance.now() > mute) return;
      mute = 0;
      e.preventDefault();
      e.stopPropagation();
    },
    true
  );
  // 紙のめくりや、引いて閉じる動きと、同時に動かないようにする
  ['touchstart', 'touchmove', 'touchend', 'touchcancel', 'mousedown'].forEach(k =>
    document.addEventListener(k, e => find(e.target) && e.stopPropagation(), { passive: true, capture: true })
  );
  // 書く画面の帯を押しても、キーボードをしまわない（Androidとパソコン）
  addEventListener('mousedown', e => e.target.closest?.('.phb') && e.preventDefault(), true);
  // パソコンで、リンクの文字や絵をつかんで持っていく動きにしない
  document.addEventListener('dragstart', e => S && e.preventDefault(), true);
})();

(() => {
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (RM) return;
  const live = el => el && el.isConnected && !el.closest('.gho');
  // ぽんと弾む（えらんだ・入れた）
  const pop = (el, s = 1.22) => {
    if (!live(el)) return;
    el.animate(
      [
        { transform: 'scale(1)' },
        { transform: `scale(${s})`, offset: 0.35 },
        { transform: 'scale(.96)', offset: 0.7 },
        { transform: 'scale(1)' }
      ],
      { duration: 420, easing: 'ease-out' }
    );
  };

  /* 1. えらぶ板（2択・人数）：白い板が、前の所から次の所へすべる */
  const segOn = s => [...s.children].find(c => c.matches('label:has(input:checked),button.on'));
  const segWas = new WeakMap();
  const segRec = e => {
    const s = e.target.closest && e.target.closest('.seg');
    if (s && live(s)) {
      const a = segOn(s);
      segWas.set(s, a && { el: a, x: a.offsetLeft, y: a.offsetTop, w: a.offsetWidth, h: a.offsetHeight });
    }
  };
  addEventListener('pointerdown', segRec, true);
  addEventListener('keydown', segRec, true);
  function segSlide(s) {
    const o = segWas.get(s);
    segWas.delete(s);
    const b = segOn(s);
    if (!o || !b || o.el === b || !live(s) || s.matches('.drg,.drop')) return;
    s.querySelectorAll(':scope>.segp').forEach(x => x.remove());
    const p = document.createElement('i');
    p.className = 'segp';
    p.setAttribute('aria-hidden', 'true');
    Object.assign(p.style, {
      left: b.offsetLeft + 'px',
      top: b.offsetTop + 'px',
      width: b.offsetWidth + 'px',
      height: b.offsetHeight + 'px'
    });
    s.prepend(p);
    s.classList.add('sl');
    const a = p.animate(
      [
        { transform: `translate(${o.x - b.offsetLeft}px,${o.y - b.offsetTop}px)`, width: o.w + 'px' },
        { transform: 'none', width: b.offsetWidth + 'px' }
      ],
      { duration: 480, easing: SNAP }
    );
    const end = () => {
      if (p.isConnected) {
        p.remove();
        if (!s.querySelector(':scope>.segp')) s.classList.remove('sl');
      }
    };
    a.finished.then(end, end);
    setTimeout(end, 700);
  }
  addEventListener(
    'change',
    e => {
      const s = e.target.closest('.seg');
      if (s) segSlide(s);
    },
    true
  );
  addEventListener('click', e => {
    const s = e.target.closest && e.target.closest('.seg');
    if (s && e.target.closest('button')) requestAnimationFrame(() => segSlide(s));
  });

  /* 2. チェック・まる（えらぶ一覧など）：入れたときにぽんと弾む */
  addEventListener(
    'change',
    e => {
      const t = e.target;
      if (t.matches && t.matches('input[type=checkbox],input[type=radio]') && t.checked && !t.closest('.seg'))
        pop(t, 1.25);
    },
    true
  );

  /* 3. 押して入れるボタン（お気に入りの星・今日の天気・リアクションの種類など）：入れたときにぽんと弾む（光を散らすなどの飾りは、方針「動きは現実に起こりうるもの」に合わないので付けない） */
  new MutationObserver(ms =>
    ms.forEach(m => {
      const b = m.target;
      if (m.oldValue === 'true' || b.getAttribute('aria-pressed') !== 'true') return;
      // えらぶ板（.seg）は板がすべって知らせるので、弾ませない（管理人の画面の分け方など）
      if (b.closest('.seg')) return;
      const i = b.querySelector('svg,img') || b;
      pop(i, 1.3);
    })
  ).observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-pressed'],
    attributeOldValue: true
  });

  /* 4. 下のタブ：えらんだタブのアイコンが、板が来るのに合わせてふくらむ。新しく出た赤い点はぽんと出る */
  const bar = document.getElementById('tabbar');
  if (bar)
    new MutationObserver(ms =>
      ms.forEach(m => {
        if (m.type === 'attributes') {
          const a = m.target;
          if (
            a.tagName === 'A' &&
            a.classList.contains('on') &&
            !/\bon\b/.test(m.oldValue || '') &&
            !bar.classList.contains('off')
          ) {
            const i = a.querySelector('svg,span');
            i && i.animate([{ transform: 'scale(.86)' }, { transform: 'none' }], { duration: 520, easing: SNAP });
          }
        } else
          m.addedNodes.forEach(n => {
            if (n.nodeType === 1 && n.matches('.bd'))
              n.animate(
                [{ transform: 'scale(0)' }, { transform: 'scale(1.35)', offset: 0.6 }, { transform: 'scale(1)' }],
                { duration: 380, easing: 'ease-out' }
              );
          });
      })
    ).observe(bar, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class'],
      attributeOldValue: true
    });

  /* 5. お知らせのベル：新しい知らせが来たら、ベルが揺れて赤い点がぽんと出る（同じ知らせで何度も揺らさない） */
  let bellHad = null;
  function bellCheck() {
    const b = [...document.querySelectorAll('.nav .bell')].find(live);
    if (!b) return;
    const has = !!b.querySelector('.bd');
    if (has && bellHad !== true) {
      const s = b.querySelector('svg'),
        d = b.querySelector('.bd');
      s &&
        s.animate(
          [
            { transform: 'rotate(0)' },
            { transform: 'rotate(16deg)', offset: 0.15 },
            { transform: 'rotate(-13deg)', offset: 0.32 },
            { transform: 'rotate(9deg)', offset: 0.5 },
            { transform: 'rotate(-5deg)', offset: 0.68 },
            { transform: 'rotate(2deg)', offset: 0.84 },
            { transform: 'rotate(0)' }
          ],
          { duration: 760, delay: 180, easing: 'ease-out' }
        );
      d &&
        d.animate([{ transform: 'scale(0)' }, { transform: 'scale(1.35)', offset: 0.6 }, { transform: 'scale(1)' }], {
          duration: 380,
          delay: 120,
          easing: 'ease-out',
          fill: 'backwards'
        });
    }
    bellHad = has;
  }

  /* 6. リアクション：新しく付いたリアクションが、ぽんと出る（開いたときにすでにあったものは動かさない） */
  const rxSeen = new Map();
  function rxCheck() {
    document.querySelectorAll('.rx').forEach(r => {
      if (!live(r)) return;
      const items = [...r.querySelectorAll('[data-w]')],
        id = x => x.dataset.w + (x.dataset.rk || ''),
        key = r.dataset.rx;
      const was = rxSeen.get(key),
        now = new Set(items.map(id));
      if (was)
        items.forEach(x => {
          if (!was.has(id(x))) {
            x.animate(
              [
                { transform: 'scale(.3)', opacity: 0 },
                { transform: 'scale(1.15)', opacity: 1, offset: 0.6 },
                { transform: 'scale(1)', opacity: 1 }
              ],
              { duration: 460, easing: 'ease-out', fill: 'backwards' }
            );
          }
        });
      rxSeen.set(key, now);
    });
  }

  /* 7. 押したボタンがサーバーの返事を待っているあいだ、ゆっくり息をするように薄くなったり戻ったりする（0.35秒より早く終われば何も出ない） */
  let hitB = null,
    hitT = 0;
  addEventListener(
    'click',
    e => {
      hitB = e.target.closest && e.target.closest('button');
      hitT = Date.now();
    },
    true
  );
  new MutationObserver(ms =>
    ms.forEach(m => {
      const b = m.target;
      if (b.tagName !== 'BUTTON') return;
      if (b.disabled) {
        if (m.oldValue === null && b === hitB && Date.now() - hitT < 400) {
          clearTimeout(b._tnw);
          b._tnw = setTimeout(() => {
            if (b.disabled && live(b)) b.classList.add('tnyw');
          }, 350);
        }
      } else {
        clearTimeout(b._tnw);
        b.classList.remove('tnyw');
      }
    })
  ).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['disabled'], attributeOldValue: true });

  /* 9. 長押しでメニューが出る行（ノート・友だち・コメント）：押しているあいだ、行が少しずつ沈む。
     メニューが出る（420ミリ秒）か、指が動いたら戻る。すぐはなす「押す」では沈まない（2026-12-28） */
  let hin = null;
  const hinOff = () => {
    if (!hin) return;
    clearTimeout(hin.t);
    hin.row.classList.remove('hin');
    hin = null;
  };
  addEventListener(
    'touchstart',
    e => {
      hinOff();
      const row = e.target.closest?.('.ltc,.nr');
      if (!row || row.closest('#endL,.gho,#sheet') || e.touches.length > 1 || e.touches[0].clientX < 24) return;
      const me = (hin = { row, x: e.touches[0].clientX, y: e.touches[0].clientY });
      me.t = setTimeout(() => hin === me && row.isConnected && row.classList.add('hin'), 110);
    },
    { passive: true, capture: true }
  );
  addEventListener(
    'touchmove',
    e => {
      if (hin && Math.hypot(e.touches[0].clientX - hin.x, e.touches[0].clientY - hin.y) > 9) hinOff();
    },
    { passive: true, capture: true }
  );
  addEventListener('touchend', hinOff, { passive: true, capture: true });
  addEventListener('touchcancel', hinOff, { passive: true, capture: true });
  // メニューが出たら、行は戻る（浮いた行がメニューの上に出る）
  const sh = document.getElementById('sheet');
  if (sh) new MutationObserver(() => sh.classList.contains('on') && hinOff()).observe(sh, { attributes: true, attributeFilter: ['class'] });

  let tm = 0;
  const look = () => {
    tm = 0;
    bellCheck();
    rxCheck();
  };
  const app = document.getElementById('app');
  if (app)
    new MutationObserver(() => {
      if (!tm) tm = requestAnimationFrame(look);
    }).observe(app, { childList: true, subtree: true });
})();
