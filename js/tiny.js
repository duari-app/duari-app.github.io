/* ---------- 小さな動き（2026-12-24）----------
   ユーザーが送ってくれた見本（Tiny Motions）を手本に、押した・えらんだ・届いたことが指に伝わる小さな動きを足す。
   決まり：動かすのは大きさ・位置・傾き・透けかただけ（iPhoneでも軽い）。「動きを減らす」の設定では何もしない。
   画面の中身はさわらず、外から見て動きだけを重ねる（app.js の描き直しとぶつからないように） */
(() => {
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (RM) return;
  const SPRING = 'cubic-bezier(.34,1.56,.64,1)';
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
    if (!o || !b || o.el === b || !live(s)) return;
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
      { duration: 380, easing: SPRING }
    );
    const end = () => {
      if (p.isConnected) {
        p.remove();
        if (!s.querySelector(':scope>.segp')) s.classList.remove('sl');
      }
    };
    a.finished.then(end, end);
    setTimeout(end, 600);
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

  /* 2. チェック・まる（お題をつける、えらぶ一覧）：入れたときにぽんと弾む */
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
      const i = b.querySelector('svg,img') || b;
      pop(i, 1.3);
    })
  ).observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-pressed'],
    attributeOldValue: true
  });

  /* 4. 下のタブ：えらんだタブのアイコンが小さく跳ねる。新しく出た赤い点はぽんと出る */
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
            i &&
              i.animate(
                [
                  { transform: 'none' },
                  { transform: 'translateY(-4px) scale(1.12)', offset: 0.35 },
                  { transform: 'translateY(1px) scale(.97)', offset: 0.7 },
                  { transform: 'none' }
                ],
                { duration: 460, easing: 'ease-out' }
              );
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
      const items = [...r.querySelectorAll('[data-rxinfo]')];
      if (!items.length && !r.querySelector('[data-rxadd]')) return;
      const key = (items[0] || r.querySelector('[data-rxadd]')).dataset[items[0] ? 'rxinfo' : 'rxadd']
        .split('|')
        .slice(0, 2)
        .join('|');
      const was = rxSeen.get(key),
        now = new Set(items.map(x => x.dataset.rxinfo));
      if (was)
        items.forEach(x => {
          if (!was.has(x.dataset.rxinfo)) {
            const i = x.querySelector('.rxi');
            i &&
              i.animate(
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

  /* 8. 「読みこんでいます…」の「…」が、ひとつずつ順に浮かぶ */
  function dots() {
    document.querySelectorAll('.ld:not([data-tnd])').forEach(e => {
      e.dataset.tnd = 1;
      const t = e.lastChild;
      if (!t || t.nodeType !== 3 || !t.data.endsWith('…')) return;
      t.data = t.data.slice(0, -1);
      const d = document.createElement('span');
      d.className = 'ldd';
      d.setAttribute('aria-hidden', 'true');
      d.innerHTML = '<i></i><i></i><i></i>';
      e.append(d);
    });
  }

  let tm = 0;
  const look = () => {
    tm = 0;
    bellCheck();
    rxCheck();
    dots();
  };
  const app = document.getElementById('app');
  if (app)
    new MutationObserver(() => {
      if (!tm) tm = requestAnimationFrame(look);
    }).observe(app, { childList: true, subtree: true });
})();
