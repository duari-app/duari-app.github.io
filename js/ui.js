// 画面の部品：知らせる・たずねる小窓、下のタブ、上の帯、名前とアイコン、国と時刻

// 知らせ方（2026-12-23 ユーザー決定：画面の下に浮く吹き出しは使わない）
//  見れば分かること … 何も出さない（hush で読み上げだけ）
//  それ以外 … tell。確認の小窓が開いていればその中、押したボタンに入る長さならボタンの字、ほかは画面の見出しの字が、しばらく入れかわる
const plain = t =>
  String(t)
    .replace(/<[^>]+>/g, ' ')
    .trim();
const hush = t => {
  const e = $('#live');
  e.textContent = '';
  setTimeout(() => {
    e.textContent = plain(t);
  }, 60);
};
let said = null,
  actBtn = null;
function tell(t, o = {}) {
  t = plain(t);
  if (!t) return;
  hush(t);
  const el = o.el || (actBtn && actBtn.isConnected ? actBtn : null),
    hold = o.wait ? 0 : Math.max(2400, 1200 + 110 * t.length);
  if ($('#dlg').classList.contains('on') && !$('#dlgSay').hidden) {
    unsay(true);
    const e = $('#dlgSay');
    e.textContent = t;
    if (!RM)
      e.animate(
        [
          { opacity: 0, transform: 'translateY(-4px)' },
          { opacity: 1, transform: 'none' }
        ],
        { duration: 220, easing: EASE }
      );
    return;
  }
  const ap = $('#askp:not(.bye) #apSay');
  if (ap) {
    unsay(true);
    ap.textContent = t;
    if (!RM) fade(ap, 0, 1);
    return;
  }
  if (said && said.at && said.at === el && inPlace(el, t)) said.t = t;
  else {
    unsay(true);
    if (el && inPlace(el, t)) said = { t, at: el };
    else {
      said = { t };
      headline(t, true);
    }
  }
  said.wait = !!o.wait;
  clearTimeout(tell.tm);
  if (hold) {
    said.end = Date.now() + hold;
    tell.tm = setTimeout(() => unsay(), hold);
  }
}
// 待っているあいだの一言は、仕事が終わったら引っこめる
const waited = () => {
  if (said && said.wait) unsay();
};
function unsay(now) {
  if (!said) return;
  const x = said;
  said = null;
  clearTimeout(tell.tm);
  const quick = now || RM;
  if (x.at) {
    backPlace(x.at, quick);
    return;
  }
  const e = x.line,
    hs = x.hid;
  if (!e) return;
  if (quick || !e.isConnected) {
    e.remove();
    hs.forEach(h => h.getAnimations().forEach(a => a.id === 'say' && a.cancel()));
    return;
  }
  e.animate(
    [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'translateY(6px)' }
    ],
    { duration: 150, easing: 'ease-in', fill: 'forwards' }
  ).finished.then(
    () => e.remove(),
    () => {}
  );
  hs.forEach(h =>
    h
      .getAnimations()
      .filter(a => a.id === 'say')
      .forEach(a => {
        a.cancel();
        h.animate(
          [
            { opacity: 0, transform: 'translateY(-6px)' },
            { opacity: 1, transform: 'none' }
          ],
          { duration: 280, delay: 140, easing: EASE, fill: 'backwards' }
        );
      })
  );
}
// 押したものの字を、その場で入れかえる。入りきらない・画面の外なら false
function inPlace(el, t) {
  const q = el.getBoundingClientRect();
  if (
    !q.width ||
    q.top < 0 ||
    q.bottom > (window.visualViewport?.height || innerHeight) ||
    el.classList.contains('nud')
  )
    return false;
  if (!el.matches('.btn,.suid,.swt')) return false;
  let a = el._swa,
    b;
  const had = !!a;
  if (!had) {
    a = document.createElement('span');
    a.className = 'swa';
    a.append(...el.childNodes);
    b = document.createElement('span');
    b.className = 'swb nobx';
    b.append(document.createElement('span'));
    el.append(a, b);
    el.classList.add('swp');
    el._swa = a;
    el._swb = b;
  }
  b = el._swb;
  const c = b.firstChild,
    was = c.textContent;
  c.textContent = t;
  b.getAnimations().forEach(x => x.cancel());
  if (
    c.offsetWidth >
    Math.max(
      el.clientWidth - (el.matches('.btn') ? 20 : 0),
      el.matches('.swt')
        ? (el.closest('.cap,.pa') || el.parentNode).getBoundingClientRect().right - q.left
        : el.matches('.suid')
          ? 200
          : 0
    )
  ) {
    if (had) c.textContent = was;
    else unwrap(el);
    return false;
  }
  if (!RM) {
    if (!had)
      a.animate(
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'translateY(-7px)' }
        ],
        { duration: 150, easing: 'ease-in' }
      );
    b.animate(
      [
        { opacity: 0, transform: 'translateY(7px)' },
        { opacity: 1, transform: 'none' }
      ],
      { duration: 280, delay: had ? 0 : 140, easing: EASE, fill: 'backwards' }
    );
  }
  return true;
}
function unwrap(el) {
  const a = el._swa;
  if (!a) return;
  el._swa = null;
  if (a.isConnected) a.replaceWith(...a.childNodes);
  el._swb.remove();
  el.classList.remove('swp');
}
function backPlace(el, quick) {
  const a = el._swa,
    b = el._swb;
  if (!a) return;
  if (quick || !el.isConnected) {
    unwrap(el);
    return;
  }
  b.animate(
    [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'translateY(7px)' }
    ],
    { duration: 150, easing: 'ease-in', fill: 'forwards' }
  );
  a.animate(
    [
      { opacity: 0, transform: 'translateY(-7px)' },
      { opacity: 1, transform: 'none' }
    ],
    { duration: 280, delay: 140, easing: EASE, fill: 'both' }
  ).finished.then(
    () => {
      if (el._swa === a) unwrap(el);
    },
    () => {}
  );
}
// 見出しの字を入れかえる。プロフィールは名前の所、見出しのない画面はいちばん上の余白に、字だけ出す
function headline(t, anim) {
  const e = document.createElement('div');
  e.className = 'sayl nobx';
  const me1 = view === 'me' && $('.shero .snm'),
    g = $('#gate .gl') || me1;
  const top = n => {
    const q = n.getBoundingClientRect(),
      c = q.width && document.elementFromPoint(innerWidth / 2, q.top + q.height / 2);
    return c && n.contains(c);
  };
  const nav =
    !g &&
    [...document.querySelectorAll('.nav')]
      .filter(n => !n.closest('.gho'))
      .reverse()
      .find(top);
  let h = null;
  const s = document.createElement('span');
  s.textContent = t;
  e.append(s);
  if (g) {
    h = g;
    e.classList.add('g');
    g.parentNode.insertBefore(e, g);
    e.style.top = g.offsetTop + 'px';
    const u = me1 === g && $('#myId'),
      z = u && u.offsetHeight ? u : g;
    e.style.minHeight = z.offsetTop + z.offsetHeight - g.offsetTop + 'px';
    if (z !== g) h = [g, z];
  } else if (nav) {
    h = nav.querySelector('.t') || nav.querySelector('.logo');
    const r = nav.getBoundingClientRect(),
      q = h && h.getBoundingClientRect();
    if (h && h.matches('.logo')) {
      const z = nav.querySelector('.bell');
      e.classList.add('l');
      e.style.left = q.left - r.left + 'px';
      e.style.right = r.right - (z ? z.getBoundingClientRect().left : r.right - 16) + 'px';
      h = null; // ロゴと小さい題は、知らせがあるあいだ css（.nav:has(> .sayl)）が両方かくす。送っている途中で入れかわっても重ならない
    } else if (h) {
      e.style.left = q.left - r.left + 'px';
      e.style.right = r.right - q.right + 'px';
    }
    nav.append(e);
  } else {
    e.classList.add('free');
    document.body.append(e);
  }
  said.line = e;
  said.hid = h = h ? [].concat(h) : [];
  said.nav = nav || g || null;
  h.forEach(n => {
    const a = n.animate(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: 'translateY(-6px)' }
      ],
      { duration: anim && !RM ? 150 : 1, easing: 'ease-in', fill: 'forwards' }
    );
    a.id = 'say';
  });
  if (anim && !RM)
    s.animate(
      [
        { opacity: 0, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'none' }
      ],
      { duration: 280, delay: 140, easing: EASE, fill: 'backwards' }
    );
}
// 知らせている途中で画面が描き直されたら、新しい見出しに引きつぐ
new MutationObserver(() => {
  const x = said;
  if (
    !x ||
    x.wait ||
    (x.at
      ? app.contains(x.at) || !x.at.closest || (x.at.isConnected && !x.at.closest('.gho'))
      : !x.nav || (x.nav.isConnected && !x.nav.closest('.gho')))
  )
    return;
  if (x.at) unwrap(x.at);
  else x.line.remove();
  said = { t: x.t, end: x.end };
  headline(x.t, false);
}).observe($('#app'), { childList: true });
let askEnd = null; // いま出ている小窓を終わらせる
function ask(html, yes = 'はい', o = {}) {
  askEnd?.(); // 小窓は1つなので、前の小窓は「やめる」で終わらせる。返事を待ったままだと、押したボタンが止まり続ける
  return new Promise(r => {
    $('#dlgMsg').innerHTML = html;
    $('#dlgOpts').innerHTML = o.opts || '';
    $('#dlgYes').textContent = yes;
    $('#dlgYes').className = o.red ? 'red' : '';
    $('#dlgNo').hidden = !!o.single;
    $('#dlgNo').textContent = o.no || 'やめる';
    $('#dlgSay').hidden = !o.check;
    $('#dlgSay').textContent = o.say || '';
    $('#dlg').classList.add('on');
    $(o.red ? '#dlgNo' : '#dlgYes').focus(); // もとにもどせない操作は、Enter を押しても消えないように
    layer(
      $('#dlg'),
      () => done(o.single ? true : false),
      () => $('#dlg').classList.contains('on')
    );
    const done = v => {
      askEnd = null;
      $('#dlg').classList.remove('on');
      r(v);
    };
    askEnd = () => r(!!o.single);
    $('#dlgYes').onclick = () => {
      if (o.check && !o.check()) return;
      done(true);
    };
    $('#dlgNo').onclick = () => done(false);
  });
}
const explain = html => ask(html, 'OK', { single: true });
// 名前・ID・紹介など、字を打って変えるものは、小窓でなく、iPhoneの設定と同じ1画面で変える（2026-12-28 ユーザー決定）。
// 右上の ✓（o.btn があるときは、らんの下の、その字のボタン）で o.save を呼び、うまくいったら閉じる。だめなときは、わけを入力欄の下に出して、打った字はそのまま残す
function askPage(title, o) {
  return new Promise(r => {
    const el = document.createElement('div');
    el.id = 'askp';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', title);
    el.innerHTML = `<div class="nav"><button class="nbtn l" id="apX" aria-label="戻る">${IC.back}</button><span class="t">${esc(title)}</span>${o.btn ? '<span class="nbtn"></span>' : `<button class="nbtn r ok" id="apOk" aria-label="${esc(o.yes || '保存する')}">${IC.check}</button>`}</div><form class="opts" novalidate>${o.opts}<p class="say" id="apSay" role="alert"></p>${o.foot ? `<p class="foot">${esc(o.foot)}</p>` : ''}${o.btn ? `<button type="button" class="btn" id="apOk">${esc(o.btn)}</button>` : ''}</form>`;
    const fs = () => [...el.querySelectorAll('input,textarea')],
      was = fs().map(f => f.value),
      ok = el.querySelector('#apOk'),
      done = v => {
        if (el._bye) return;
        document.activeElement?.blur();
        bye(el, 400);
        r(v);
      },
      same = () => fs().every((f, i) => f.value === was[i]);
    // 長い文を書きかえたまま戻るときは、iPhoneの標準アプリと同じように、捨ててよいか聞く
    let asking = false;
    const quit = async () => {
      if (el._bye || asking) return;
      if (same() || !el.querySelector('textarea')) return done(false);
      asking = true;
      el.classList.remove('flung', 'held');
      el.style.translate = '';
      layer(el, quit); // 端からのスワイプで戻ったときは、履歴がもう消えているので、足し直す
      const go = await ask('変更を破棄しますか？', '破棄する', { red: true, no: '編集を続ける' });
      asking = false;
      if (go) done(false);
    };
    ok.disabled = true;
    layer(el, quit);
    document.body.append(el);
    tugPage(el, quit);
    el.addEventListener('input', () => {
      ok.disabled = same();
      el.querySelector('#apSay').textContent = '';
    });
    const save = async () => {
      if (ok.disabled) return;
      if (o.check && !o.check()) return;
      ok.disabled = true;
      ok.classList.add('wait');
      try {
        if ((await o.save()) !== false) done(true);
      } catch (e) {
        console.error(e);
        tell(errText(e));
      }
      ok.classList.remove('wait');
      ok.disabled = false;
    };
    ok.onclick = save;
    el.querySelector('form').onsubmit = e => {
      e.preventDefault();
      save();
    };
    el.querySelector('#apX').onclick = quit;
    const f = fs()[0];
    f.focus({ preventScroll: true });
    f.setSelectionRange?.(f.value.length, f.value.length);
  });
}
// 字数をこえた分は、いま打った所（カーソルの前）から削る。うしろの文は消さず、カーソルも動かさない
function cap(t, max) {
  const at = t.selectionStart,
    a = [...t.value.slice(0, at)],
    b = [...t.value.slice(at)],
    over = a.length + b.length - max;
  if (over <= 0) return;
  a.splice(Math.max(0, a.length - over));
  const head = a.join('');
  t.value = head + b.slice(0, max - a.length).join('');
  if (document.activeElement === t) t.setSelectionRange(head.length, head.length);
}
// メニューの絵。全部の項目にあるときだけ出す（あったりなかったりすると、字の頭がそろわない）
const MIC = [
  [
    /^ノートの設定$/,
    '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'
  ],
  [
    /^(メンバー|友だちになる|フレンドリクエストを送る|全員に送る)$/,
    '<circle cx="9" cy="8.500" r="3.200"/><path d="M3 19c.6-3.500 3-5.300 6-5.300s5.400 1.800 6 5.300M15.500 5.600a3.200 3.200 0 0 1 0 5.800M17.500 14.300c1.900.7 3.100 2.300 3.500 4.700"/>'
  ],
  [
    /^困ったとき$/,
    '<circle cx="12" cy="12" r="8.800"/><path d="M9.700 9.600a2.400 2.400 0 1 1 3.500 2.300c-.8.4-1.200.9-1.200 1.800M12 16.800v.1"/>'
  ],
  [/固定$/, '<path d="M9 3.500h6M10 3.500v6l-3 3.800h10l-3-3.800v-6M12 13.300V20.500"/>'],
  [
    /(招待|リンクを送る)$/,
    '<path d="M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1"/>'
  ],
  [
    /^制限/,
    '<path d="M3 3l18 18M9.500 5.300A10 10 0 0 1 12 5c5 0 8.300 4 9.500 7-.5 1.100-1.300 2.400-2.400 3.600M6.300 7.300C4.400 8.600 3.100 10.500 2.500 12c1.200 3 4.500 7 9.500 7 1.500 0 2.900-.4 4.100-1"/>'
  ],
  [/通報$/, '<path d="M5.500 21V4M5.500 5c4-2.500 7 2.500 13 0v9c-6 2.500-9-2.500-13 0"/>'],
  [
    /^(友だちをやめる|このノートから抜ける|リクエストを取り消す)$/,
    '<circle cx="10" cy="8.500" r="3.500"/><path d="M3.500 19.500c.6-3.700 3.200-5.600 6.500-5.600 1.500 0 2.900.4 4 1.200M15.500 18.500h5.500"/>'
  ],
  [/(ブロック(する)?|利用を止める)$/, '<circle cx="12" cy="12" r="8.800"/><path d="m5.800 5.800 12.400 12.400"/>'],
  [
    /消す$/,
    '<path d="M4.500 6.500h15M9.500 6.500V4h5v2.500M6.500 6.500l1 13.500h9l1-13.500M10.200 10.500v5.500M13.800 10.500v5.500"/>'
  ],
  [
    /(書き直す|変える|名前と写真|を書く)$/,
    '<path d="M15.200 4.300a2.600 2.600 0 0 1 3.700 0l.8.8a2.600 2.600 0 0 1 0 3.700L9.200 19.300 4 20.500l1.200-5.200z"/>'
  ],
  [
    /^写真を(見る|選ぶ)$/,
    '<rect x="3.500" y="5" width="17" height="14" rx="3"/><path d="m4 16.500 4.500-4.500 3.500 3.500 3-3 5 5"/>'
  ],
  [
    /撮り直す$/,
    '<path d="M4 8.500a2 2 0 0 1 2-2h2l1.400-2h5.200l1.400 2h2a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.500" r="3.500"/>'
  ],
  [/^メールで送る$/, '<rect x="3.500" y="5.500" width="17" height="13" rx="2.500"/><path d="m4 7.500 8 6 8-6"/>'],
  [
    /コピー$/,
    '<rect x="8.500" y="8.500" width="12" height="12" rx="2.500"/><path d="M15.500 5.500a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2"/>'
  ],
  [
    /^日付を合わせる国$/,
    '<circle cx="12" cy="12" r="8.800"/><path d="M3.200 12h17.600M12 3.200c5 5 5 12.600 0 17.600M12 3.200c-5 5-5 12.600 0 17.600"/>'
  ],
  [
    /^前のノート/,
    '<path d="M12 6.500C10 5 7.500 4.500 4 4.500v13.500c3.500 0 6 .5 8 2 2-1.500 4.500-2 8-2V4.500c-3.500 0-6 .5-8 2zM12 6.500V20"/>'
  ],
  [/外す$/, '<circle cx="12" cy="12" r="8.800"/><path d="M8 12h8"/>'],
  [/^注意する$/, '<circle cx="12" cy="12" r="8.800"/><path d="M12 7.500v5.500M12 16.300v.2"/>'],
  [/(終わりにする|退会させる)$/, '<path d="M10 3.500H5v17h5M15.500 7.500 20 12l-4.500 4.500M20 12H9.500"/>'],
  [/再開(する)?$/, '<path d="M19.500 12a7.500 7.500 0 1 1-2.300-5.400M19.500 3.500v4h-4"/>']
];
const mIcon = l => {
  const m = MIC.find(([re]) => re.test(l));
  return m
    ? `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${m[1]}</svg>`
    : '';
};
// メニューは、押した物のすぐそばに開く（2026-12-26 ユーザー決定）。メニューの中で押して次のメニューが出るときは、同じ場所に開く
let menuAt = null;
document.addEventListener(
  'click',
  e => {
    const el = e.target.closest?.('button,a,[role=button]') || e.target;
    if (el.getBoundingClientRect && !el.closest('#sheet,#dlg')) menuAt = { el, r: el.getBoundingClientRect() };
  },
  true
);
// 長く押したまま指を動かすと、出たメニューの項目をそのまま選べる（s はその指の覚え書き）
function menuSlide(s, p) {
  const b = document.elementFromPoint(p.clientX, p.clientY)?.closest('#sheetBox [data-i]') || null;
  if (b === s.hit) return;
  s.hit?.classList.remove('hv');
  b?.classList.add('hv');
  if (b) hap();
  s.hit = b;
}
function menuDrop(s, ok) {
  s.hit?.classList.remove('hv');
  if (ok) s.hit?.click();
}
// box の中の sel を長く押すと、open(行) でメニューを出す。「…」と同じメニューへの近道（ノートの一覧は shelf.js の rowTouch）
function holdRow(box, sel, open) {
  let s = null;
  const drop = () => {
    clearTimeout(s?.t);
    s = null;
  };
  box.addEventListener(
    'touchstart',
    e => {
      drop();
      const row = e.target.closest(sel),
        p = e.touches[0];
      if (!row || e.touches.length > 1 || p.clientX < 24) return;
      const me = (s = { x: p.clientX, y: p.clientY });
      me.t = setTimeout(() => {
        if (s !== me || !row.isConnected) return;
        me.on = true;
        hap();
        menuAt = { el: row, r: row.getBoundingClientRect() };
        open(row);
      }, 420);
    },
    { passive: true }
  );
  box.addEventListener(
    'touchmove',
    e => {
      if (!s) return;
      const p = e.touches[0],
        far = Math.hypot(p.clientX - s.x, p.clientY - s.y);
      if (!s.on) return void (far > 9 && drop());
      if (e.cancelable) e.preventDefault();
      e.stopImmediatePropagation(); // 手紙を引いて閉じる動きと重ねない
      if (far > 12 || s.hit) menuSlide(s, p);
    },
    { passive: false }
  );
  const end = ok => e => {
    const t = s;
    drop();
    if (!t?.on) return;
    if (e.cancelable) e.preventDefault(); // このあとの「押した」で、行をひらかない
    e.stopImmediatePropagation();
    menuDrop(t, ok);
  };
  box.addEventListener('touchend', end(true), { passive: false });
  box.addEventListener('touchcancel', end(false));
}
function placeMenu() {
  const b = $('#sheetBox'),
    el = menuAt?.el.isConnected && menuAt.el.offsetWidth ? menuAt.el : null,
    r = el ? el.getBoundingClientRect() : menuAt?.r,
    W = innerWidth,
    nav = (el?.closest('#pf,#lt,.lmw,main') || app).querySelector('.nav'),
    top = Math.max(12, (nav?.getBoundingClientRect().bottom || 0) + 8),
    tb = $('#tabbar'),
    end = Math.min(
      (visualViewport?.height || innerHeight) - 20,
      tb && !tb.classList.contains('off') && tb.offsetHeight ? tb.getBoundingClientRect().top - 8 : Infinity
    );
  // 項目が多くても、上の帯のボタン（閉じる・戻る）と下のタブにはかからない高さまでにして、中を上下に動かす
  b.firstElementChild.style.maxHeight = Math.max(140, end - top) + 'px';
  const w = b.offsetWidth,
    h = b.offsetHeight,
    q = r || { left: W - 60, right: W - 16, top: top - 52, bottom: top - 8 },
    right = (q.left + q.right) / 2 > W / 2;
  // 下に入ればすぐ下、入らなければすぐ上、どちらにも入らなければ画面の中に収める
  const y = q.bottom + 8 + h <= end ? q.bottom + 8 : q.top - 8 - h >= top ? q.top - 8 - h : Math.max(top, end - h),
    x = Math.min(Math.max(16, right ? q.right - w : q.left), W - 16 - w);
  b.style.left = x + 'px';
  b.style.top = y + 'px';
  // 押した物の所から広がり、そこへ戻る
  b.style.transformOrigin = `${Math.min(w, Math.max(0, (q.left + q.right) / 2 - x))}px ${Math.min(h, Math.max(0, (q.top + q.bottom) / 2 - y))}px`;
}
// lift＝長く押した行。同じ物をメニューの上に浮かせて見せる
function sheet(items, lift) {
  const ic = items.map(x => x.face || (x.label ? mIcon(x.label) : '')),
    all = items.every((x, i) => !x.label || ic[i]);
  $('#sheetBox').innerHTML =
    `<div class="grp">${items.map((x, i) => (x.html ? `<div class="shd">${x.html}</div>` : x.hint ? `<div class="hint">${esc(x.hint)}</div>` : `<button data-i="${i}" class="${x.red ? 'red' : ''}">${all ? ic[i] : ''}<span>${esc(x.label)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span></button>`)).join('')}</div><button id="shNo" class="live">閉じる</button>`;
  placeMenu();
  // 画面に入りきらない長いメニューだけは、上下のスクロールにする（それ以外は、指でなぞって選べる。tiny.js）
  const g = $('#sheetBox .grp');
  g.classList.toggle('long', g.scrollHeight > g.clientHeight + 1);
  $('#sheet .lft')?.remove();
  $('#sheet').classList.toggle('lifted', !!lift);
  if (lift) {
    const q = lift.getBoundingClientRect(),
      c = document.createElement('div');
    c.className = 'lft';
    c.setAttribute('aria-hidden', 'true');
    c.style.cssText = `left:${q.left}px;top:${q.top}px;width:${q.width}px`;
    c.append(lift.cloneNode(true));
    $('#sheet').prepend(c);
  }
  $('#sheet').classList.add('on');
  const close = () => {
    $('#sheet').classList.remove('on');
    const c = $('#sheet .lft');
    if (c) setTimeout(() => c.remove(), 300);
  };
  layer($('#sheet'), close, () => $('#sheet').classList.contains('on'));
  $('#shNo').onclick = close;
  $('#sheet').onclick = e => {
    if (e.target.id === 'sheet') close();
  };
  $('#sheetBox')
    .querySelectorAll('[data-i]')
    .forEach(
      b =>
        (b.onclick = () => {
          close();
          items[+b.dataset.i].go();
        })
    );
}
// 重ねて開く画面（2026-12-21）：iPhoneの「左端から右へスワイプ」（戻る）で、アプリ全体を戻さずにその画面だけを閉じる。
// 開くときに同じURLの履歴を1つ足し、戻る操作が来たら画面を閉じる。ボタンなどで閉じたときは、足した履歴を戻しておく。
const LAYERS = [];
let layerSelfBack = 0,
  layerSeq = 0;
// 下からのメニュー（#sheet）と確認の小窓（#dlg）は、消さずに .on を付け外しする画面なので、on() で開いているかを見る（2026-12-21）
function layer(el, close, on) {
  if (!on)
    on = () => {
      if (el._bye) return false;
      if (el.isConnected) return (el._in = true);
      return !el._in;
    };
  const old = el.id && LAYERS.find(x => x.el.id === el.id);
  if (old) {
    old.el = el;
    old.close = close;
    old.on = on;
    return;
  }
  const id = 'L' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    seq = ++layerSeq;
  LAYERS.push({ id, seq, el, close, on });
  if (on && !el._lo) {
    el._lo = 1;
    new MutationObserver(layerGone).observe(el, { attributes: true, attributeFilter: ['class'] });
  }
  try {
    history.pushState({ layer: id, seq }, '', location.href);
  } catch (e) {}
}
function layerGone() {
  for (let i = LAYERS.length - 1; i >= 0; i--) {
    const L = LAYERS[i];
    if (L.on ? L.on() : L.el.isConnected) continue;
    LAYERS.splice(i, 1);
    if (history.state && history.state.layer === L.id) {
      layerSelfBack++;
      history.back();
    }
  }
}
new MutationObserver(layerGone).observe(document.body, { childList: true });
// パソコンの Esc は、いちばん上の画面だけを閉じる。日本語の変換を取り消す Esc では閉じない
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.isComposing) return;
  for (let i = LAYERS.length - 1; i >= 0; i--) {
    const L = LAYERS[i];
    if (!(L.on ? L.on() : L.el.isConnected)) continue;
    e.preventDefault();
    L.close();
    return;
  }
});
window.addEventListener('popstate', e => {
  if (layerSelfBack) {
    layerSelfBack--;
    return;
  }
  const st = e.state || {},
    seq = st.seq || 0;
  for (let i = LAYERS.length - 1; i >= 0; i--) {
    const L = LAYERS[i];
    if (L.seq <= seq) continue;
    LAYERS.splice(i, 1);
    if (L.on ? L.on() : L.el.isConnected) L.close();
  }
  // 閉じたあとに残った古い履歴（もう開いていない画面のもの）に戻ったときは、もう1つ戻して空振りをなくす
  if (st.layer && !LAYERS.some(L => L.id === st.layer)) {
    layerSelfBack++;
    history.back();
  }
});
/* 全部の絵文字から1つ選ぶ（2026-12-25）。一覧は vendor/emoji-ja.json（作り方は tools/emoji.mjs）。
   この端末で出せない新しい絵文字は、並べない */
let emoAll = null;
const toned = (e, n) =>
  n ? e.replace(/(\p{Emoji_Modifier_Base})\uFE0F?/gu, '$1' + String.fromCodePoint(0x1f3fa + n)) : e;
const yomi = s =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
// 色のついた1つの絵になれば出せる（出せないと、白黒の四角か、2つ以上に分かれた絵になる）
function emoCan(e) {
  const c = document.createElement('canvas'),
    x = c.getContext('2d', { willReadFrequently: true });
  c.width = c.height = 32;
  x.font = `20px ${getComputedStyle(document.body).fontFamily}`;
  if (x.measureText(e).width > x.measureText('😀').width * 1.4) return false;
  x.fillText(e, 2, 24);
  const d = x.getImageData(0, 0, 32, 32).data;
  for (let i = 0; i < d.length; i += 4)
    if (d[i + 3] > 99 && Math.abs(d[i] - d[i + 1]) + Math.abs(d[i + 1] - d[i + 2]) > 24) return true;
  return false;
}
async function loadEmoji() {
  const r = await fetch('vendor/emoji-ja.json');
  if (!r.ok) throw NETERR;
  const ok = {};
  return (await r.json()).map(g =>
    g
      .map(l => {
        const [e, v, w, t] = l.split('|');
        return { e, v, w: yomi(w), t };
      })
      .filter(x => !x.v || (ok[x.v] ??= emoCan(x.e)))
  );
}
function pickEmoji(done) {
  const o = document.createElement('div');
  o.id = 'emo';
  const MARK = ['😀', '👋', '🐻', '🍔', '🚗', '⚽', '💡', '🏁'],
    NAME = ['顔', '人と体', '動物と自然', '食べ物', '旅行と場所', '遊び', '物と記号', '旗'];
  o.innerHTML = `<div class="sh" role="dialog" aria-modal="true" aria-label="絵文字を選ぶ"><i class="grab"></i>
    <div class="et"><label>${IC.search}<input type="search" placeholder="探す" aria-label="絵文字を探す" autocomplete="off" enterkeyhint="search">${CLR}</label><button class="ek" aria-label="肌の色を変える"></button></div>
    <div class="el"></div>
    <div class="eg" role="group" aria-label="種類">${MARK.map((m, i) => `<button data-g="${i}" aria-label="${NAME[i]}">${m}</button>`).join('')}</div></div>`;
  const vv = window.visualViewport,
    fit = () => {
      o.style.top = vv.offsetTop + 'px';
      o.style.bottom = Math.max(0, innerHeight - vv.height - vv.offsetTop) + 'px';
    },
    close = () => {
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
      bye(o, 400);
    };
  vv?.addEventListener('resize', fit);
  vv?.addEventListener('scroll', fit);
  const box = o.querySelector('.el'),
    inp = o.querySelector('input'),
    ek = o.querySelector('.ek'),
    tabs = [...o.querySelectorAll('[data-g]')],
    last = ls.get('emoLast', []);
  let G = null,
    skin = ls.get('emoSkin', 0);
  const face = x => (!skin || !x.t ? x.e : x.t === '1' ? toned(x.e, skin) : x.t.split(' ')[skin - 1]),
    cells = L => L.map(e => `<button>${esc(e)}</button>`).join(''),
    draw = () => {
      ek.textContent = toned('✋', skin);
      if (!G) {
        box.innerHTML = LOAD;
        return;
      }
      const q = yomi(inp.value.trim());
      if (q) {
        const L = G.flat().filter(x => x.w.includes(q) || x.e === inp.value.trim());
        box.innerHTML = L.length ? `<div>${cells(L.map(face))}</div>` : '<p class="empty">見つかりません</p>';
      } else
        box.innerHTML =
          (last.length ? `<div class="last">${cells(last)}</div>` : '') +
          G.map(
            (g, i) => `<div data-s="${i}" style="height:${Math.ceil(g.length / 8) * 44}px">${cells(g.map(face))}</div>`
          ).join('');
      spy();
    },
    // いま見えている種類に印を付ける
    spy = () => {
      const S = [...box.querySelectorAll('[data-s]')],
        now = S.filter(s => s.offsetTop <= box.scrollTop + 60).pop() || S[0];
      tabs.forEach(b => b.classList.toggle('on', b.dataset.g === now?.dataset.s));
    };
  box.onscroll = spy;
  box.addEventListener('touchstart', e => box.scrollTop > 0 && e.stopPropagation(), { passive: true });
  box.onclick = e => {
    const b = e.target.closest('button');
    if (!b || o._bye) return;
    const v = b.textContent;
    ls.set('emoLast', [v, ...last.filter(x => x !== v)].slice(0, 16));
    close();
    setTimeout(() => done(v), RM ? 0 : 240);
  };
  inp.oninput = () => {
    draw();
    box.scrollTop = 0;
  };
  ek.onclick = () => {
    const y = box.scrollTop;
    ls.set('emoSkin', (skin = (skin + 1) % 6));
    draw();
    box.scrollTop = y;
  };
  tabs.forEach(
    b =>
      (b.onclick = () => {
        if (inp.value) {
          inp.value = '';
          draw();
        }
        const s = box.querySelector(`[data-s="${b.dataset.g}"]`);
        if (s) box.scrollTop = s.offsetTop;
      })
  );
  o.onclick = e => e.target === o && close();
  draw();
  layer(o, close);
  document.body.appendChild(o);
  pull(o, '.sh', close);
  (emoAll ||= loadEmoji()).then(
    g => {
      G = g;
      draw();
      arrive(box.children);
    },
    () => {
      emoAll = null;
      close();
      tell(NETERR);
    }
  );
}
function stopSubs() {
  clearTimeout(tick);
  if (typeof lmap !== 'undefined' && lmap) {
    const m = lmap;
    lmap = null;
    clus = null;
    setTimeout(() => {
      try {
        killMap(m);
      } catch (e) {}
    }, 950);
  }
  unsub.forEach(f => {
    try {
      f();
    } catch (e) {}
  });
  unsub = [];
}
// 1つ目のタブは「デイリーレター」（2026-12-25 ユーザー決定。1通ずつは「手紙」と呼ぶ）。真ん中の「書く」はなくし、手紙は手紙の画面の自分の便せんから書く（2026-12-23 ユーザー決定）。行き先の名前は #home のまま
const TN = 'デイリーレター';
// 探すらんの右の「×」。何か書くと出て、押すと空にもどる
const CLR = `<button type="button" class="sx" aria-label="入力を消す">${IC.close}</button>`;
document.addEventListener('click', e => {
  const i = e.target.closest?.('.sx')?.previousElementSibling;
  if (!i) return;
  e.preventDefault();
  i.value = '';
  i.focus();
  i.dispatchEvent(new Event('input', { bubbles: true }));
});
// ホーム画面のアイコンに出す赤い数字（書く番・届いたページ・リクエスト・招待・お知らせ）。通知が来たときは sw.js が1つずつ足す
function iconN() {
  if (!STANDALONE || !navigator.setAppBadge) return;
  const n = me ? Object.values(info).filter(i => i?.go).length + asksN + frN + unseenNews().length : 0;
  navigator.setAppBadge(n).catch(() => {});
  caches
    .open('duari-badge')
    .then(c => c.put('/n', new Response(JSON.stringify({ n, tags: [] }))))
    .catch(() => {});
}
// 「ノート」のタブの赤い点（書く番か、読んでいないページがある）。一覧を読み直すたびに合わせる
function tabDot() {
  const e = $('#tabbar a[href="#shelf"]'),
    h = e?.querySelector('.bd');
  if (e && !e.classList.contains('on') && Object.values(info).some(i => i?.go)) {
    if (!h) e.insertAdjacentHTML('beforeend', '<span class="bd"></span>');
  } else h?.remove();
}
function tabs(on) {
  iconN();
  const t = [
    ['home', TN, IC.letter],
    ['shelf', 'ノート', IC.note],
    [
      'places',
      'みんなの日記',
      '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 22s-7-6.6-7-12a7 7 0 0 1 14 0c0 5.4-7 12-7 12zm0-14.600a2.600 2.600 0 1 0 0 5.200 2.600 2.600 0 0 0 0-5.200z" fill="currentColor" fill-rule="evenodd"/></svg>'
    ],
    ['me', 'プロフィール', IC.user]
  ];
  const bar = $('#tabbar');
  bar.classList.toggle('off', !on);
  const k0 = t.findIndex(x => x[0] === on);
  if (k0 >= 0) {
    const p = bar.querySelector('.tp'),
      was = bar.style.getPropertyValue('--k');
    bar.style.setProperty('--k', k0);
    // すべるあいだ、板が進む向きへほんの少しのびる
    if (p && !RM && was !== String(k0))
      p.firstChild.animate(
        [{ transform: 'none' }, { transform: 'scale(1.14,.94)', offset: 0.3 }, { transform: 'none' }],
        { duration: 460, easing: 'ease-in-out' }
      );
  }
  const links = bar.querySelectorAll('a');
  if (links.length) {
    links.forEach((e, i) => {
      const k = t[i][0];
      if (on) {
        e.classList.toggle('on', k === on);
        if (k === on) e.setAttribute('aria-current', 'page');
        else e.removeAttribute('aria-current');
      }
    });
    tabDot();
    return;
  }
  bar.innerHTML =
    '<span class="rim" aria-hidden="true"></span><span class="tp" aria-hidden="true"><i></i></span>' +
    t
      .map(
        ([k, l, ic]) =>
          `<a href="#${k}" class="${k === on ? 'on' : ''}" ${k === on ? 'aria-current="page"' : ''}>${ic}${l}</a>`
      )
      .join('');
  tabDot();
}
// 今いるタブをもう一度押すと、画面のいちばん上へもどる
$('#tabbar').addEventListener('click', e => {
  const a = e.target.closest('a.on');
  if (!a || a.getAttribute('href') !== (location.hash || '#home')) return;
  e.preventDefault();
  scrollTo({ top: 0, behavior: RM ? 'auto' : 'smooth' });
});
// アプリ版（iOS 26〜）：下のタブと上の丸いボタンを、Apple純正のガラスで出す（app/DuariTabs.swift）。
// 画面のほうのタブは、見えなくして場所だけ残す。そこに何かが重なっていないかを見て、純正のタブを出し入れする
async function natTabs() {
  const N = NATIVE && Capacitor.Plugins.DuariTabs,
    bar = $('#tabbar');
  if (!N) return;
  // 純正の部品は、ほかのページへ移っても残る。ページをひらくたびに片づける行は、app/build.mjs が入れる
  while (!bar.querySelector('a')) await wait(100);
  const links = [...bar.querySelectorAll('a')],
    items = await Promise.all(links.map(async a => ({ t: a.textContent, i: await svgPng(a.querySelector('svg')) })));
  if (!(await N.make({ items })).on) return;
  bar.classList.add('nat');
  // 重なりの見方：タブの4か所が、どれも画面のほうのタブなら出す。小窓やメニューのうしろの暗い所だけなら、出したまま押せなくする
  // 暗い所の下が、タブではなく別の画面（友だちのプロフィール・手紙など）のときは出さない
  const at = (a, r = a.getBoundingClientRect()) => {
    const L = document.elementsFromPoint(r.x + r.width / 2, r.y + r.height / 2),
      e = L.find(x => x.id !== 'sheet' && x.id !== 'dlg');
    return !e || !a.contains(e) ? '' : e === L[0] ? 'on' : 'dim';
  };
  let was = '',
    wasB = '';
  const tab = force => {
    const on = links.map(a => at(a)),
      s = {
        on: links.findIndex(a => a.classList.contains('on')),
        dot: links.findIndex(a => a.querySelector('.bd')),
        show: on.every(Boolean),
        dim: on.includes('dim')
      },
      j = JSON.stringify(s);
    if (j === was && !force) return;
    was = j;
    N.set(s);
  };
  // 付いている物に付け直すと、それも「変わった」と知らされて止まらなくなるので、ない物だけに付ける
  const hide = () =>
    document.querySelectorAll(BEADS).forEach(b => b.classList.contains('ntb') || b.classList.add('ntb'));
  // 上の丸いボタンと、プロフィールの歯車。画面のほうのボタンは見えなくして、同じ場所に純正のガラスのボタンを置く
  let live = {},
    turn = 0;
  const pngs = {};
  const beads = async () => {
    const my = ++turn,
      moving = !!document.querySelector('.gho,#app.mv'),
      L = [];
    let dim = false;
    live = {};
    for (const b of document.querySelectorAll(BEADS)) {
      if (b.closest('.gho')) continue;
      const nav = b.closest('.nav'),
        a = moving && b.closest('#app') ? 'on' : at(b);
      if (!a) continue;
      if (a === 'dim') dim = true;
      // 画面が動いている途中でも、止まったときの場所に置く
      let x = b.offsetLeft,
        y = b.offsetTop;
      for (let e = b.offsetParent; e && e !== nav; e = e.offsetParent) {
        if (!nav) y += e.offsetTop;
        x += e.offsetLeft;
      }
      const k = nav ? (x > innerWidth / 2 ? 'r' + Math.round(innerWidth - x) : 'l' + Math.round(x)) : 'page';
      live[k] = b;
      L.push({
        k,
        x,
        y,
        page: !nav,
        dot: !!b.querySelector('.bd'),
        c: getComputedStyle(b)
          .color.match(/[\d.]+/g)
          .slice(0, 3)
          .map(Number),
        svg: b.querySelector('svg')
      });
    }
    for (const q of L) {
      const h = q.svg.outerHTML;
      q.i = pngs[h] ??= await svgPng(q.svg);
      delete q.svg;
    }
    if (my !== turn) return;
    const j = JSON.stringify([L, dim]);
    if (j === wasB) return;
    wasB = j;
    N.beads({ list: L, dim });
  };
  const send = () => {
    tab();
    beads().catch(e => console.warn(e));
  };
  // 動きの終わりは知らせが来ないことがあるので、変わったあとしばらく、間をあけて見なおす
  let ts = [];
  const soon = () => {
    ts.forEach(clearTimeout);
    ts = [80, 250, 500, 800].map(ms => setTimeout(send, ms));
  };
  N.addListener('tab', e => {
    links[e.n]?.click();
    // 書きかけを残すかを聞いて移らなかったときは、選んだ印を元のタブへもどす
    setTimeout(() => tab(true), 500);
  });
  N.addListener('bead', e => live[e.k]?.isConnected && live[e.k].click());
  let last = 0;
  new MutationObserver(() => {
    // 新しいボタンは、画面に出る前に見えなくする
    hide();
    if (Date.now() - last > 100) {
      last = Date.now();
      requestAnimationFrame(send);
    }
    soon();
  }).observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['class', 'hidden', 'disabled']
  });
  for (const k of ['focusin', 'focusout', 'resize']) addEventListener(k, soon);
  // 規約などから戻って、前の画面がそのまま出たときは、片づけた部品を出し直す
  addEventListener('pageshow', e => {
    if (!e.persisted) return;
    was = wasB = '';
    send();
  });
  document.documentElement.classList.add('nat');
  bar.setAttribute('aria-hidden', 'true');
  hide();
  send();
}
// 白く塗った「決定」のボタン（.ok）と、場所の画面の色の変わるボタン以外
const BEADS = '.nav .nbtn:not(.ok, .send):has(> svg), .shero > a.pic.r';
// 絵を、純正のタブに渡せる形（白い所だけが残る PNG、3倍の大きさ）にする
async function svgPng(svg) {
  const c = svg.cloneNode(true),
    w = 3 * (svg.getAttribute('width') || 26),
    h = 3 * (svg.getAttribute('height') || 26);
  c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  c.setAttribute('width', w);
  c.setAttribute('height', h);
  c.setAttribute('color', '#fff');
  const im = new Image();
  im.src = 'data:image/svg+xml,' + encodeURIComponent(c.outerHTML.replaceAll('var(--bg)', '#000'));
  await im.decode();
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d');
  g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, w, h);
  for (let i = 0; i < d.data.length; i += 4) {
    d.data[i + 3] = (d.data[i + 3] * d.data[i]) / 255;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = 255;
  }
  g.putImageData(d, 0, 0);
  return cv.toDataURL().split(',')[1];
}
natTabs().catch(e => console.warn(e));
/* 上の帯：ロゴ・ベル・日数 */
let myDays = null;
async function loadDays() {
  if (!me) return;
  try {
    const r = await rpcAll('my_days', { p_tz: myTz || null });
    myDays = new Set(r.map(x => (typeof x === 'string' ? x : x.my_days)));
  } catch (e) {}
}
function streakN() {
  if (!myDays) return 0;
  let d = new Date(),
    n = 0;
  if (!myDays.has(ymd(d))) d.setDate(d.getDate() - 1);
  while (myDays.has(ymd(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
// 手紙を届けたら、右上の「連続○日目」の数字がくるっと1つ進む
let stkWas = null;
function rollStreak() {
  const e = $('#stkN'),
    a = stkWas,
    b = streakN();
  stkWas = null;
  if (!e) return;
  e.parentElement.hidden = b === 0;
  if (!myDays) {
    e.textContent = stkT();
    return;
  }
  hush('連続' + b + '日目');
  if (a == null || a === b || RM) {
    e.textContent = b;
    return;
  }
  const lab = e.previousElementSibling,
    x0 = lab.getBoundingClientRect().left,
    B = String(b),
    A = String(a).padStart(B.length, ' ').slice(-B.length);
  e.innerHTML = [...B]
    .map((c, i) =>
      c === A[i] ? `<span>${c}</span>` : `<span class="rl"><i>${c}</i><i aria-hidden="true">${A[i].trim()}</i></span>`
    )
    .join('');
  const T = { duration: 760, delay: 260, easing: 'cubic-bezier(.5,0,.15,1)', fill: 'both' };
  const dx = x0 - lab.getBoundingClientRect().left;
  if (dx) lab.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], T);
  const an = [...e.querySelectorAll('.rl')].flatMap(r => [
    r.children[0].animate([{ transform: 'translateY(110%)' }, { transform: 'none' }], T),
    r.children[1].animate([{ transform: 'none' }, { transform: 'translateY(-110%)' }], T)
  ]);
  Promise.all(an.map(x => x.finished)).then(
    () => {
      e.querySelectorAll('.rl').forEach(r => {
        const c = document.createElement('span');
        c.className = 'rd';
        c.textContent = r.firstChild.textContent;
        r.replaceWith(c);
      });
    },
    () => {}
  );
}
// 下へ送ったときの上の帯：大きな題がかくれたら帯の中に小さく出し、中身が帯の下にかかったら、ふちをぼかす
function navFold() {
  const n = $('#app>.nav');
  if (!n) return;
  n.classList.toggle('sc', scrollY > 4);
  const h = $('#app h1.big');
  if (!h || !n.querySelector('.logo')) return;
  if (!n.querySelector('.nt'))
    n.insertAdjacentHTML('afterbegin', `<span class="nt" aria-hidden="true">${esc(h.textContent)}</span>`);
  n.classList.toggle('cl', h.getBoundingClientRect().bottom < n.getBoundingClientRect().bottom + 8);
}
addEventListener('scroll', navFold, { passive: true });
// 画面に出す物が1つもないとき。まん中に絵と短い文
const nil = (d, t) => `<div class="none nil">${SI(d, 52)}<h3>${t}</h3></div>`;
function topNav() {
  const bd = asksN || frN || unseenNews().length;
  return `<div class="nav">${logo}<span class="sp"></span><a class="nbtn r bell" href="#news" aria-label="お知らせ">${IC.bell}${bd ? '<span class="bd"></span>' : ''}</a><span class="stk"${(stkWas ?? stkT()) === 0 ? ' hidden' : ''} aria-label="つづけた日数"><small>連続</small><b id="stkN">${stkWas ?? stkT()}</b><small>日目</small></span></div>`;
}
const stkT = () => (myDays ? streakN() : '–'); // 読めていないときに「0」とは言わない
function refreshTop() {
  const e = $('#stkN');
  if (e && stkWas == null) {
    e.textContent = stkT();
    e.parentElement.hidden = stkT() === 0;
  }
}

/* ---------- 名前とアイコン ---------- */
let ADMINS = new Set();
const admB = id =>
  ADMINS.has(id)
    ? '<svg class="admb" viewBox="0 0 24 24" role="img" aria-label="管理人"><title>管理人</title><path d="m12 2 8.5 3.4v6.3c0 5.1-3.6 9.2-8.5 10.6-4.9-1.4-8.5-5.5-8.5-10.6V5.4z" fill="var(--wine)"/><path d="m8.2 12.2 2.6 2.6 5-5.4" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    : '';
// 非公開の人の名前に付ける南京錠
const keyB = on =>
  on
    ? '<svg class="keyb" viewBox="0 0 24 24" role="img" aria-label="非公開" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>'
    : '';
// 非公開の人に shut を付ける。k は人のIDが入っている名前
const markShut = async (L, k = 'id') => {
  const p_ids = [...new Set(L.map(x => x[k]))].slice(0, 200);
  const S = new Set((p_ids.length && (await rpc('shut_ids', { p_ids }).catch(() => []))) || []);
  L.forEach(x => (x.shut = S.has(x[k])));
  return L;
};
function nameOf(id, d) {
  // ノートから抜けた人は、名前の記録がないことがある
  const out = d?.members?.length && !d.members.includes(id);
  return prof[id]?.name || d?.nick?.[id] || (id === me ? 'あなた' : out ? '前のメンバー' : '誰か');
}
// グループの名前。付けていなければ、メンバーの名前を並べる
const gName = d =>
  d.gname && d.gname !== 'グループ'
    ? d.gname
    : (d.members || [])
        .filter(id => id !== me)
        .map(id => nameOf(id, d))
        .join('、') || 'グループ';
function av(id, d, size = '') {
  const n = nameOf(id, d);
  const p = prof[id]?.photo;
  const hidePhoto = d?.mode === 'random' && id !== me;
  if (p && !hidePhoto && src(p)) return `<img class="av ${size}" src="${esc(src(p))}" alt="${esc(n)}">`;
  return `<span class="av ${size}" style="--c:${COLORS[hue(id) % COLORS.length]}" aria-label="${esc(n)}">${esc(ch1(n))}</span>`;
}
function gIcon(d, size = '') {
  const n = gName(d);
  const c = /^#[0-9a-fA-F]{6}$/.test(d.gcolor || '') ? d.gcolor : GCOLORS[0];
  const u = d.id && gPh[d.id];
  if (d.id) setTimeout(() => loadGPhoto(d), 0);
  return `<span class="av gi ${size}${u ? ' ph' : ''}" style="--c:${c}" aria-label="${esc(n)}" data-gid="${esc(d.id || '')}">${u ? `<img src="${esc(u)}" alt="">` : esc(ch1(n))}</span>`;
}
// グループの写真（2026-12-20）：メンバーだけが見られる pages/{ノート}/{メンバー}/ に gicon-{時刻}.jpg を置き、いちばん新しいものを使う。gicon-off-{時刻}.png は「写真なし」の印
const gPh = {},
  gPhAsk = {};
async function loadGPhoto(d, force) {
  if (!d || !d.id || d.mode !== 'group' || (gPhAsk[d.id] && !force)) return;
  gPhAsk[d.id] = 1;
  // 次の月のノートにまだ写真がなければ、前の月のノートの写真を使う（2026-12-24 総点検108）。写真を決めた人がぬけても残す（総点検113）
  const find = async id => {
    // グループの写真は photo_gicons がまとめて返す（古い置き場の分も）。置き場の一覧をメンバーの数だけ呼ぶと、サーバー全体が遅くなる（2026-12-27 夜の点検N1）
    const { data, error } = await sb.rpc('photo_gicons', { p_diary: id });
    if (error && error.code !== 'PGRST202') throw error;
    return (data || [])
      .map(path => {
        const n = path.split('/').pop();
        return { path, t: +((n.match(/^gicon-(?:off-)?(\d+)/) || [])[1] || 0), off: /^gicon-off-/.test(n) };
      })
      .sort((x, y) => y.t - x.t)[0];
  };
  try {
    let top = null;
    for (let id = d.id, p = d.prevId, k = 0; id && k < 24 && !(top = await find(id)); k++) {
      id = p;
      p = Object.values(info).find(i => i.d.id === id)?.d.prevId;
    }
    if (!top || top.off) gPh[d.id] = null;
    else {
      await sign([top.path]);
      gPh[d.id] = src(top.path) || null;
      if (!gPh[d.id]) gPhAsk[d.id] = 0;
    }
    document.querySelectorAll(`[data-gid="${d.id}"]`).forEach(x => {
      const u = gPh[d.id];
      if (u) {
        x.innerHTML = `<img src="${esc(u)}" alt="">`;
        x.classList.add('ph');
      } else {
        x.textContent = ch1(gName(d));
        x.classList.remove('ph');
      }
    });
  } catch (e) {
    gPhAsk[d.id] = 0;
    console.warn(e);
  }
}
async function loadProfiles(ids, force) {
  const need = [...new Set(ids)].filter(id => id && (force || !(id in prof)));
  if (!need.length) return true;
  need.forEach(id => {
    if (!(id in prof)) prof[id] = null;
  });
  try {
    const rows = await rpc('get_profiles', { p_ids: need });
    (rows || []).forEach(r => (prof[r.id] = { name: r.name, photo: r.photo, tz: r.tz, cc: r.cc }));
    await sign((rows || []).map(r => r.photo));
    return true;
  } catch (e) {
    need.forEach(id => {
      if (prof[id] === null) delete prof[id];
    });
    return false;
  }
}

/* ---------- 時差・国旗 ---------- */
const TZC = {
  'Asia/Tokyo': 'JP',
  'Asia/Seoul': 'KR',
  'Asia/Shanghai': 'CN',
  'Asia/Hong_Kong': 'HK',
  'Asia/Taipei': 'TW',
  'Asia/Singapore': 'SG',
  'Asia/Bangkok': 'TH',
  'Asia/Manila': 'PH',
  'Asia/Jakarta': 'ID',
  'Asia/Ho_Chi_Minh': 'VN',
  'Asia/Saigon': 'VN',
  'Asia/Kuala_Lumpur': 'MY',
  'Asia/Kolkata': 'IN',
  'Asia/Calcutta': 'IN',
  'Asia/Dubai': 'AE',
  'Australia/Sydney': 'AU',
  'Australia/Melbourne': 'AU',
  'Australia/Brisbane': 'AU',
  'Australia/Perth': 'AU',
  'Australia/Adelaide': 'AU',
  'Pacific/Auckland': 'NZ',
  'Pacific/Honolulu': 'US',
  'Europe/London': 'GB',
  'Europe/Dublin': 'IE',
  'Europe/Paris': 'FR',
  'Europe/Berlin': 'DE',
  'Europe/Madrid': 'ES',
  'Europe/Rome': 'IT',
  'Europe/Amsterdam': 'NL',
  'Europe/Brussels': 'BE',
  'Europe/Zurich': 'CH',
  'Europe/Vienna': 'AT',
  'Europe/Stockholm': 'SE',
  'Europe/Oslo': 'NO',
  'Europe/Copenhagen': 'DK',
  'Europe/Helsinki': 'FI',
  'Europe/Warsaw': 'PL',
  'Europe/Prague': 'CZ',
  'Europe/Lisbon': 'PT',
  'Europe/Athens': 'GR',
  'Europe/Istanbul': 'TR',
  'Europe/Moscow': 'RU',
  'America/New_York': 'US',
  'America/Chicago': 'US',
  'America/Denver': 'US',
  'America/Phoenix': 'US',
  'America/Los_Angeles': 'US',
  'America/Anchorage': 'US',
  'America/Detroit': 'US',
  'America/Boise': 'US',
  'America/Toronto': 'CA',
  'America/Vancouver': 'CA',
  'America/Edmonton': 'CA',
  'America/Winnipeg': 'CA',
  'America/Halifax': 'CA',
  'America/St_Johns': 'CA',
  'America/Regina': 'CA',
  'America/Cambridge_Bay': 'CA',
  'America/Yellowknife': 'CA',
  'America/Whitehorse': 'CA',
  'America/Iqaluit': 'CA',
  'America/Mexico_City': 'MX',
  'America/Sao_Paulo': 'BR',
  'America/Argentina/Buenos_Aires': 'AR',
  'America/Santiago': 'CL',
  'America/Lima': 'PE',
  'America/Bogota': 'CO',
  'Africa/Cairo': 'EG',
  'Africa/Johannesburg': 'ZA',
  'Africa/Lagos': 'NG',
  'Africa/Nairobi': 'KE'
};
const tzNow = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch (e) {
    return '';
  }
};
const ccNow = tz =>
  /^(UTC|Etc\/|GMT)/.test(tz || '')
    ? ''
    : TZC[tz] || ((navigator.language || '').split('-')[1] || '').toUpperCase().slice(0, 2) || '';
let myTz = tzNow(),
  myCc = ccNow(myTz);
// ひらいたまま国を移ったときも、戻ってきたら今の国の時刻に合わせる（2026-12-24 総点検78）
async function syncTz() {
  const t = tzNow();
  if (t && t !== myTz) {
    myTz = t;
    myCc = ccNow(t);
    homeC = null;
  }
  const p = myProf();
  if (!p.name || (p.tz === (myTz || null) && p.cc === (myCc || null))) return;
  try {
    await rpc('touch_profile', { p_tz: myTz || null, p_cc: myCc || null });
    prof[me] = { ...prof[me], tz: myTz || null, cc: myCc || null };
  } catch (e) {}
}
const flag = cc =>
  /^[A-Z]{2}$/.test(cc || '') ? String.fromCodePoint(...[...cc].map(c => 0x1f1e6 + c.charCodeAt(0) - 65)) : '';
// ノートの国の時刻で「5:02／昨日／12/26」を出す。一覧とノートの中で時刻がそろうように（2026-12-27 点検85）
const whenIn = (t, tz) => {
  if (!t) return '';
  const day = ymdIn(tz, t),
    now = ymdIn(tz);
  if (day === now) return tzTime(t, tz);
  if (day === ymdIn(tz, Date.now() - 864e5)) return '昨日';
  const [y, m, d] = day.split('-').map(Number);
  return `${y === +now.slice(0, 4) ? '' : y + '/'}${m}/${d}`;
};
const tzTime = (t, tz, withDate) => {
  try {
    const o = { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz || undefined };
    if (withDate) {
      o.month = 'numeric';
      o.day = 'numeric';
    }
    const parts = new Intl.DateTimeFormat('en-US', o).formatToParts(new Date(t));
    const g = k => parts.find(x => x.type === k)?.value || '';
    const hm = `${+g('hour') % 24}:${g('minute')}`; // 「5:02」の形（base.js の hm と同じ）
    return withDate ? `${g('month')}/${g('day')} ${hm}` : hm;
  } catch (e) {
    return '';
  }
};

/* ---------- キーボードの決定キー ---------- */
// 書いてある言葉のとおりに動く。「次へ」=次のらん、「開く」=となりのボタン、「検索」「完了」=キーボードをしまう
document.addEventListener('keydown', e => {
  const i = e.target;
  if (e.key !== 'Enter' || e.isComposing || e.defaultPrevented || !i.matches?.('input[enterkeyhint]')) return;
  const k = i.enterKeyHint;
  if (k === 'next') {
    const L = [...document.querySelectorAll('input,textarea')].filter(x => x.offsetWidth),
      n = L[L.indexOf(i) + 1];
    if (!n) return;
    e.preventDefault();
    n.focus();
  } else if (i.form) return;
  else if (k === 'go') i.parentNode.querySelector('button')?.click();
  else if (k === 'search' || k === 'done') i.blur();
});

/* ---------- ボタンの仕事をする ---------- */
function notReady() {
  explain(failMsg ? esc(failMsg) : '準備中です。少し待ってから、もう一度押してください。');
}
// 押したボタンの仕事をする。終わるまでボタンを止め、だめなら理由を出す
async function run(fn, btn) {
  if (btn) btn.disabled = true;
  actBtn = btn || null;
  try {
    await fn();
  } catch (e) {
    console.error(e);
    tell(errText(e), { el: btn });
  }
  waited();
  if (actBtn === btn) actBtn = null;
  if (btn) btn.disabled = false;
}
const errText = (e, other = NETERR) => (typeof e === 'string' ? e : other);
const banMsg = () =>
  `管理人が、このアカウントの利用を止めています（${banUntil ? dt(banUntil) + 'まで' : '期限なし'}）。今は書けません。`;
async function guard(fn, btn) {
  if (!ready || !me) {
    notReady();
    return;
  }
  if (amBanned && !isOwner) {
    explain(banMsg());
    return;
  }
  if (!myProf().name) {
    location.hash = 'me';
    return;
  }
  return run(fn, btn);
}
const stopped = () => {
  if (!amBanned || isOwner) return false;
  explain(banMsg());
  return true;
};
async function guardLite(fn, btn) {
  if (!ready || !me) {
    notReady();
    return;
  }
  return run(fn, btn);
}
// 日付の基準にできる国と都市（2026-12-20：メンバーに関係なく、いろいろな国から選べるように）
const TZL = [
  ['日本', 'JP', 'Asia/Tokyo'],
  ['韓国', 'KR', 'Asia/Seoul'],
  ['中国', 'CN', 'Asia/Shanghai'],
  ['台湾', 'TW', 'Asia/Taipei'],
  ['香港', 'HK', 'Asia/Hong_Kong'],
  ['モンゴル', 'MN', 'Asia/Ulaanbaatar'],
  ['フィリピン', 'PH', 'Asia/Manila'],
  ['ベトナム', 'VN', 'Asia/Ho_Chi_Minh'],
  ['タイ', 'TH', 'Asia/Bangkok'],
  ['カンボジア', 'KH', 'Asia/Phnom_Penh'],
  ['マレーシア', 'MY', 'Asia/Kuala_Lumpur'],
  ['シンガポール', 'SG', 'Asia/Singapore'],
  ['インドネシア（ジャカルタ）', 'ID', 'Asia/Jakarta'],
  ['インドネシア（バリ）', 'ID', 'Asia/Makassar'],
  ['インド', 'IN', 'Asia/Kolkata'],
  ['ネパール', 'NP', 'Asia/Kathmandu'],
  ['スリランカ', 'LK', 'Asia/Colombo'],
  ['バングラデシュ', 'BD', 'Asia/Dhaka'],
  ['パキスタン', 'PK', 'Asia/Karachi'],
  ['アラブ首長国連邦（ドバイ）', 'AE', 'Asia/Dubai'],
  ['サウジアラビア', 'SA', 'Asia/Riyadh'],
  ['カタール', 'QA', 'Asia/Qatar'],
  ['イスラエル', 'IL', 'Asia/Jerusalem'],
  ['トルコ', 'TR', 'Europe/Istanbul'],
  ['エジプト', 'EG', 'Africa/Cairo'],
  ['モロッコ', 'MA', 'Africa/Casablanca'],
  ['ケニア', 'KE', 'Africa/Nairobi'],
  ['ナイジェリア', 'NG', 'Africa/Lagos'],
  ['南アフリカ', 'ZA', 'Africa/Johannesburg'],
  ['イギリス', 'GB', 'Europe/London'],
  ['アイルランド', 'IE', 'Europe/Dublin'],
  ['フランス', 'FR', 'Europe/Paris'],
  ['ドイツ', 'DE', 'Europe/Berlin'],
  ['イタリア', 'IT', 'Europe/Rome'],
  ['スペイン', 'ES', 'Europe/Madrid'],
  ['ポルトガル', 'PT', 'Europe/Lisbon'],
  ['オランダ', 'NL', 'Europe/Amsterdam'],
  ['ベルギー', 'BE', 'Europe/Brussels'],
  ['スイス', 'CH', 'Europe/Zurich'],
  ['オーストリア', 'AT', 'Europe/Vienna'],
  ['デンマーク', 'DK', 'Europe/Copenhagen'],
  ['スウェーデン', 'SE', 'Europe/Stockholm'],
  ['ノルウェー', 'NO', 'Europe/Oslo'],
  ['フィンランド', 'FI', 'Europe/Helsinki'],
  ['アイスランド', 'IS', 'Atlantic/Reykjavik'],
  ['ポーランド', 'PL', 'Europe/Warsaw'],
  ['チェコ', 'CZ', 'Europe/Prague'],
  ['ハンガリー', 'HU', 'Europe/Budapest'],
  ['ギリシャ', 'GR', 'Europe/Athens'],
  ['ウクライナ', 'UA', 'Europe/Kiev'],
  ['ロシア（モスクワ）', 'RU', 'Europe/Moscow'],
  ['アメリカ（ニューヨーク）', 'US', 'America/New_York'],
  ['アメリカ（シカゴ）', 'US', 'America/Chicago'],
  ['アメリカ（デンバー）', 'US', 'America/Denver'],
  ['アメリカ（ロサンゼルス）', 'US', 'America/Los_Angeles'],
  ['アメリカ（アラスカ）', 'US', 'America/Anchorage'],
  ['アメリカ（ハワイ）', 'US', 'Pacific/Honolulu'],
  ['カナダ（トロント）', 'CA', 'America/Toronto'],
  ['カナダ（バンクーバー）', 'CA', 'America/Vancouver'],
  ['カナダ（カルガリー）', 'CA', 'America/Edmonton'],
  ['カナダ（レジャイナ）', 'CA', 'America/Regina'],
  ['カナダ（ウィニペグ）', 'CA', 'America/Winnipeg'],
  ['カナダ（ハリファックス）', 'CA', 'America/Halifax'],
  ['メキシコ', 'MX', 'America/Mexico_City'],
  ['ブラジル（サンパウロ）', 'BR', 'America/Sao_Paulo'],
  ['アルゼンチン', 'AR', 'America/Argentina/Buenos_Aires'],
  ['チリ', 'CL', 'America/Santiago'],
  ['ペルー', 'PE', 'America/Lima'],
  ['コロンビア', 'CO', 'America/Bogota'],
  ['オーストラリア（シドニー）', 'AU', 'Australia/Sydney'],
  ['オーストラリア（メルボルン）', 'AU', 'Australia/Melbourne'],
  ['オーストラリア（ブリスベン）', 'AU', 'Australia/Brisbane'],
  ['オーストラリア（アデレード）', 'AU', 'Australia/Adelaide'],
  ['オーストラリア（パース）', 'AU', 'Australia/Perth'],
  ['ニュージーランド', 'NZ', 'Pacific/Auckland'],
  ['グアム', 'GU', 'Pacific/Guam'],
  ['フィジー', 'FJ', 'Pacific/Fiji']
];
const tzName = tz => {
  const l = TZL.find(x => x[2] === tz);
  if (l) return l[0];
  const c = TZC[tz];
  const n = {
    JP: '日本',
    KR: '韓国',
    CN: '中国',
    TW: '台湾',
    HK: '香港',
    US: 'アメリカ',
    CA: 'カナダ',
    GB: 'イギリス',
    FR: 'フランス',
    DE: 'ドイツ',
    AU: 'オーストラリア',
    NZ: 'ニュージーランド',
    SG: 'シンガポール',
    TH: 'タイ',
    PH: 'フィリピン',
    VN: 'ベトナム',
    ID: 'インドネシア',
    MY: 'マレーシア',
    IN: 'インド',
    BR: 'ブラジル',
    MX: 'メキシコ',
    IT: 'イタリア',
    ES: 'スペイン'
  }[c];
  const city = String(tz || '')
    .split('/')
    .pop()
    .replace(/_/g, ' ');
  return n ? `${n}（${city}）` : city || 'この端末';
};
const tzOff = tz => {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' })
      .formatToParts(new Date())
      .find(x => x.type === 'timeZoneName')
      .value.replace('GMT', 'UTC');
  } catch (e) {
    return '';
  }
};
function tzPicker(d, reload) {
  const now = baseTz(d);
  $('#tzp')?.remove();
  const ok = tz => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
      return true;
    } catch (e) {
      return false;
    }
  };
  const top = [];
  const seen = new Set();
  const add = (tz, cc, who) => {
    if (!tz || seen.has(tz) || !ok(tz)) return;
    seen.add(tz);
    top.push({ tz, cc: cc || TZL.find(x => x[2] === tz)?.[1] || TZC[tz] || '', name: tzName(tz), who });
  };
  (d.members || []).forEach(id => add(prof[id]?.tz, prof[id]?.cc, id === me ? 'あなた' : nameOf(id, d) + 'さん'));
  add(myTz, myCc, 'この端末');
  const all = TZL.filter(x => ok(x[2])).map(([name, cc, tz]) => ({ tz, cc, name }));
  const row = x =>
    `<button class="tzr${x.tz === now ? ' on' : ''}" data-tz="${esc(x.tz)}" data-cc="${esc(x.cc || '')}"><span class="fl">${esc(flag(x.cc)) || '🌐'}</span><span class="nm"><b>${esc(x.name)}</b>${x.who ? `<small>${esc(x.who)}</small>` : ''}</span><span class="tm">${esc(tzTime(Date.now(), x.tz))}<small>${esc(tzOff(x.tz))}</small></span>${x.tz === now ? `<span class="ck">${IC.check}</span>` : ''}</button>`;
  const o = document.createElement('div');
  o.id = 'tzp';
  o.innerHTML = `<div class="fnav"><button class="nbtn l" id="tzx" aria-label="閉じる">${IC.back}</button><span class="t">日付を合わせる国</span><span class="nbtn"></span></div>
   <div class="tzs">${IC.search}<input type="search" id="tzq" placeholder="国や都市" aria-label="国や都市の名前で探す" autocomplete="off" autocorrect="off" enterkeyhint="search">${CLR}</div>
   <div class="tzl" id="tzl"></div>`;
  const close = () => bye(o, 400);
  layer(o, close);
  document.body.appendChild(o);
  tugPage(o, close);
  const draw = () => {
    const q = ($('#tzq').value || '').trim().toLowerCase();
    const hit = x => !q || x.name.toLowerCase().includes(q) || x.tz.toLowerCase().replace(/_/g, ' ').includes(q);
    const t = top.filter(hit),
      r = all.filter(x => hit(x) && !seen.has(x.tz));
    $('#tzl').innerHTML =
      (t.length ? `<div class="sec">メンバーとこの端末</div><div class="grp">${t.map(row).join('')}</div>` : '') +
      (r.length ? `<div class="sec">国と都市</div><div class="grp">${r.map(row).join('')}</div>` : '') +
      (!t.length && !r.length ? '<p class="empty">見つかりませんでした</p>' : '');
    $('#tzl')
      .querySelectorAll('[data-tz]')
      .forEach(
        b =>
          (b.onclick = () => {
            const tz = b.dataset.tz,
              cc = b.dataset.cc || null;
            if (tz === now) {
              close();
              return;
            }
            guard(async () => {
              await rpc('set_diary_tz', { p_diary: d.id, p_tz: tz, p_cc: cc });
              close();
              tell(`${flag(cc)}${tzName(tz)}の日付に変えました`);
              reload();
            });
          })
      );
  };
  $('#tzq').oninput = draw;
  $('#tzx').onclick = close;
  draw();
}
