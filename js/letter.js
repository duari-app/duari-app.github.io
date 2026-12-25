// 「デイリーレター」の画面：手紙を書く・ひらく、21時の開封

// 手紙の画面と便せんの行き来：同じ1枚の紙が、大きくなって手前に来る・元の場所に戻る（2026-12-23）
let paperGo = null,
  paperOn = null;
// 1日の断片：時刻つきの一言と写真を今日の便せんにためて、21時に1通の手紙になる（2026-12-25 ユーザー決定）
let myBits = { d: '', L: [] };
const bitsOf = () => (myBits.d === ymd() ? myBits.L : []);
async function loadBits() {
  const d = ymd(),
    L = ((await rpc('my_bits', { p_tz: myTz || 'Asia/Tokyo' })) || []).map(b => ({
      id: b.id,
      at: b.tm,
      t: b.body,
      p: b.photo
    }));
  await sign(L.map(b => b.p));
  myBits = { d, L };
}
// ひらける手紙に、断片の並びをつける
async function withBits(L) {
  const p_ids = L.filter(x => x.id && (x.mine || x.opened)).map(x => x.id);
  if (!p_ids.length) return;
  const by = Object.fromEntries(
    ((await rpc('letter_bits', { p_ids }).catch(() => null)) || []).map(r => [r.post_id, r.bits])
  );
  L.forEach(x => {
    x.bits = by[x.id];
    x.bits?.forEach((b, i) => (b.k = i));
  });
}
// 手紙のつづき：ひらいた自分の手紙に、その日の終わりまで5回書き足せる（消すと、その分また書ける）。行の s がその印。名前は付けず、時刻の色だけで見分ける（2026-12-25 ユーザー決定）
const PS_MAX = 5;
const psN = x => (x.bits || []).filter(b => b.s).length,
  psOpen = x =>
    !!(x.mine && x.opened && x.bits?.[0] && 's' in x.bits[0] && x.day === ymd() && isOpen() && psN(x) < PS_MAX),
  psSeen = x => (ls.get('psSeen', {})[x.id] || 0) >= psN(x),
  psSee = x => {
    if (!psN(x)) return;
    const o = Object.entries(ls.get('psSeen', {})).slice(-60);
    ls.set('psSeen', { ...Object.fromEntries(o), [x.id]: psN(x) });
  };
// 小さいカードに入りきらないときは、いちばん下にいちばん新しいつづきを出す
const cardRows = (L, n) => (L.length > n && L[L.length - 1].s ? [...L.slice(0, n - 1), L[L.length - 1]] : L);
// 朝から順に現れる動きを、もう見たか。1行だけの手紙には付けない
const ltNew = x =>
  !!x.bits && !x.mine && !RM && x.bits.length + x.bits.some(b => b.p) > 1 && !ls.get('ltPlay', []).includes(x.id);
// 断片の並び。時刻・一言・写真で1行。小さいカードも大きい紙も同じ並び。only=時刻だけ（まだ読んでいない手紙）。i0=はじめの行が何番目か
const bitRows = (L, only, i0 = 0) =>
  `<div class="bts${only ? ' only' : ''}">${L.map((b, i) => `<div class="bt${b.p ? ' hp' : ''}${b.s ? ' ps' : ''}" data-k="${b.k ?? i0 + i}"><time>${b.at}</time><p>${esc(b.t || '')}</p></div>`).join('')}</div>`;
// 写真は便せんのうしろにはさむ。古い順に左から。slot=次の1枚をとる所
const bitTk = (L, slot = '', hide) => {
  const A = L.filter(b => b.p && src(b.p)),
    n = A.length + (slot ? 1 : 0);
  return n
    ? `<div class="tk" style="--n:${n}">${A.map((b, i) => `<figure class="duo" style="--i:${n - 1 - i}${hide ? ';visibility:hidden' : ''}"><img class="bk" src="${esc(src(b.p))}" alt="写真"></figure>`).join('')}${slot}</div>`
    : '';
};
// 文が増えたら、字を少しずつ小さくして1枚におさめる。それでも入らなければ便せんを足して、めくって読む（2026-12-25 ユーザー決定）
// last=書く画面。いま書いている行のある、いちばんうしろの1枚を出す
const fitBits = (root, H, last) => {
  const t = root.querySelector('.lpt'),
    b = t && t.querySelector('.bts');
  if (!b) return;
  phrase(b);
  const now = t.querySelector('.bt.now'),
    a = now && now.querySelector('textarea'),
    R = [...b.children, ...(now ? [now] : [])],
    size = ([f, l]) => {
      t.style.setProperty('--fs', f + 'px');
      t.style.setProperty('--rw', l + 'px');
      if (a) {
        a.style.height = l + 'px';
        a.style.height = Math.max(l, Math.round(a.scrollHeight / l) * l) + 'px';
      }
      return R.map(r => r.offsetHeight);
    },
    Z = [
      [16, 30],
      [15, 27],
      [14, 24],
      [13, 21]
    ],
    sum = L => L.reduce((n, h) => n + h, 0);
  R.forEach(r => (r.hidden = false));
  if (Z.some(z => sum(size(z)) <= H)) {
    root._s = null;
    sheetUi(root);
    return;
  }
  const h1 = H - 24; // 下の「めくる」の分
  let hs,
    l = 30;
  for (const z of Z) {
    hs = size(z);
    l = z[1];
    if (Math.max(...hs) <= h1) break;
  }
  const S = [[]];
  let n = 0;
  R.forEach((r, i) => {
    if (n && n + hs[i] > h1) {
      S.push([]);
      n = 0;
    }
    S.at(-1).push(r);
    n += hs[i];
  });
  root._s = { S, at: 0, h: Math.floor(h1 / l) * l };
  sheetUi(root);
  showSheet(root, last ? S.length - 1 : 0);
};
// 便せんが何枚かあるときの「めくる」と、うしろに重なる紙
const sheetUi = root => {
  const s = root._s,
    host = root.matches('.tdcard') ? root.parentElement : root,
    t = root.querySelector('.lpt');
  root.classList.toggle('mul', !!s);
  t.style.height = s ? s.h + 'px' : '';
  host.querySelector(':scope > .shs')?.remove();
  root.querySelector(':scope > .shn')?.remove();
  if (!s) return;
  const e = document.createElement('div');
  e.className = 'shs';
  e.setAttribute('aria-hidden', 'true');
  e.innerHTML = '<i></i>'.repeat(Math.min(4, s.S.length - 1));
  if (host === root) root.append(e);
  else root.before(e);
  root.insertAdjacentHTML(
    'beforeend',
    '<div class="shn"><button type="button" data-d="-1">前へ</button><span></span><button type="button" data-d="1">めくる</button></div>'
  );
  root.querySelectorAll('.shn button').forEach(
    b =>
      (b.onclick = e => {
        e.stopPropagation();
        turnSheet(root, +b.dataset.d);
      })
  );
  if (root._sw) return;
  root._sw = 1;
  let x = null,
    y = 0;
  root.addEventListener('pointerdown', e => {
    x = root._s && !e.target.closest('button,textarea') ? e.clientX : null;
    y = e.clientY;
  });
  root.addEventListener('pointerup', e => {
    if (x == null) return;
    const d = e.clientX - x;
    x = null;
    if (Math.abs(d) > 36 && Math.abs(d) > Math.abs(e.clientY - y) * 1.4) {
      root._sk = Date.now(); // なぞったあとの「押した」は、行を押したことにしない
      turnSheet(root, d < 0 ? 1 : -1);
    }
  });
};
const showSheet = (root, k) => {
  const s = root._s;
  if (!s) return;
  s.at = k;
  s.S.forEach((L, i) => L.forEach(r => (r.hidden = i !== k)));
  const n = root.querySelector(':scope > .shn');
  n.querySelector('span').textContent = `${k + 1} / ${s.S.length}枚`;
  n.firstChild.style.visibility = k ? '' : 'hidden';
  n.lastChild.style.visibility = k < s.S.length - 1 ? '' : 'hidden';
};
// 読んだ1枚が左へぬけて、束のうしろに回る。もどるときは、うしろから出てきて上にのる
async function turnSheet(root, d) {
  const s = root._s,
    to = s ? s.at + d : -1;
  if (!s || s.on || to < 0 || to >= s.S.length) return;
  if (RM) return showSheet(root, to);
  s.on = 1;
  const k = s.at;
  if (d < 0) showSheet(root, to);
  const c = root.cloneNode(true),
    a = root.querySelector('textarea'),
    out = { transform: 'translate(-108%,6px) rotate(-7deg)' },
    back = { transform: 'translate(2.5px,4px) rotate(.7deg)' },
    go = (f, t, duration, easing) => c.animate([f, t], { duration, easing, fill: 'forwards' }).finished.catch(() => {});
  if (d < 0) showSheet(root, k);
  if (a) c.querySelector('textarea').value = a.value;
  c.querySelectorAll('.tk,.shs').forEach(e => e.remove());
  c.querySelectorAll('[id]').forEach(e => e.removeAttribute('id'));
  c.removeAttribute('id');
  c.inert = true;
  c.setAttribute('aria-hidden', 'true');
  Object.assign(c.style, {
    position: 'absolute',
    left: root.offsetLeft + 'px',
    top: root.offsetTop + 'px',
    width: root.offsetWidth + 'px',
    height: root.offsetHeight + 'px',
    margin: 0,
    zIndex: d > 0 ? 5 : -1
  });
  root.before(c);
  if (d > 0) showSheet(root, to);
  try {
    await go(d > 0 ? { transform: 'none' } : back, out, 300, 'cubic-bezier(.4,0,.8,.6)');
    c.style.zIndex = d > 0 ? -1 : 5;
    await go(out, d > 0 ? back : { transform: 'none' }, 330, EASE);
  } finally {
    if (d < 0 && root._s === s) showSheet(root, to);
    c.remove();
    s.on = 0;
  }
}
// 小さい便せんに出す、うしろの5行
const MINI = 5,
  mini0 = L => Math.max(0, L.length - MINI);
const paperMini = v =>
  bitsOf().length
    ? `<b>${new Date().getMonth() + 1}月${new Date().getDate()}日</b><div class="mb"><i class="lpr"></i>${bitRows(bitsOf().slice(-MINI), 0, mini0(bitsOf()))}</div>${IC.pen}${bitTk(bitsOf())}`
    : `<b>${new Date().getMonth() + 1}月${new Date().getDate()}日</b><p class="${v ? '' : 'nt'}">${v ? esc(v) : '今日あったことを、ひとこと。'}</p>${IC.pen}`;
// いまの画面をそのまま上に重ねておく（下で次の画面に描きかえて、重ねた分をうすくして消す）
function paperKeep() {
  const a = app.getBoundingClientRect(),
    l = document.createElement('div'),
    m = document.createElement('main');
  l.className = 'pfl';
  l.setAttribute('aria-hidden', 'true');
  Object.assign(m.style, {
    position: 'absolute',
    boxSizing: 'border-box',
    margin: 0,
    left: a.left + 'px',
    top: a.top + 'px',
    width: a.width + 'px',
    maxWidth: 'none'
  });
  const old = [...app.childNodes];
  l.appendChild(m);
  m.append(...old);
  l.inert = true;
  document.body.appendChild(l);
  return l;
}
// S=小さい便せんの場所、L=書く画面の便せんの場所。grow=大きくなる向き。to=着いた先の本物の紙（動いている間はかくす）
function paperFly(l, S, L, grow, to, text) {
  const k = S.width / L.width,
    H = S.height / k,
    D = grow ? 460 : 400,
    F = document.createElement('div');
  F.className = 'pfly';
  Object.assign(F.style, { width: L.width + 'px', height: L.height + 'px' });
  F.innerHTML = `<div class="tnw" style="width:${S.width}px;height:${S.height}px;transform:scale(${1 / k})">${paperMini(text)}</div><div class="tdcard">${(grow ? to : l.querySelector('#tdCard')).innerHTML.replace(/ id="[^"]*"/g, '')}</div>`;
  {
    const a = (grow ? to : l).querySelector('textarea'),
      b = F.querySelector('textarea');
    if (a && b) {
      b.value = a.value;
      b.style.height = a.style.height;
    }
  }
  F.inert = true;
  F.setAttribute('aria-hidden', 'true');
  document.body.appendChild(F);
  // うしろに重なる紙は、行き来のあいだは隠す
  const sh = document.querySelectorAll('.tdq > .shs');
  sh.forEach(e => (e.style.visibility = 'hidden'));
  to.style.visibility = 'hidden';
  const src0 = l.querySelector(grow ? '#tnW' : '#tdCard');
  if (src0) src0.style.visibility = 'hidden';
  const n = 30,
    mj = u => u * u * u * (10 - 15 * u + 6 * u * u),
    ks = [],
    o = { duration: D, fill: 'both', easing: 'linear' };
  for (let i = 0; i <= n; i++) {
    const e = mj(i / n),
      q = grow ? e : 1 - e,
      z = k + (1 - k) * q;
    ks.push({
      transform: `translate(${S.left + (L.left - S.left) * q}px,${S.top + (L.top - S.top) * q}px) scale(${z})`,
      clipPath: `inset(0 0 ${(L.height - H) * (1 - q)}px 0 round ${6 / z}px)`
    });
  }
  const big = F.querySelector('.tdcard'),
    small = F.querySelector('.tnw');
  if (bitsOf().length) {
    // 日づけ・時刻・一言・写真・罫線は、それぞれ同じ1つの物として、小さい紙の場所から大きい紙の場所へ動く
    phrase(F);
    const at = e => {
        const r = e.getBoundingClientRect();
        return { x: r.left, y: r.top, w: r.width, h: r.height };
      },
      cs = (e, p) => parseFloat(getComputedStyle(e)[p]),
      mix = (a, b, q) => a + (b - a) * q,
      sg = (u, a, b) => Math.min(1, Math.max(0, (u - a) / (b - a))),
      go = (e, f) =>
        e &&
        e.animate(
          Array.from({ length: n + 1 }, (_, i) => {
            const e = mj(i / n);
            return f(grow ? e : 1 - e, grow ? i / n : 1 - i / n);
          }),
          o
        ),
      text = (m, b, swap) => {
        const A = at(m),
          B = at(b),
          z = 1 / k,
          s0 = (cs(m, 'fontSize') * z) / cs(b, 'fontSize'),
          ca = A.y + (cs(m, 'lineHeight') * z) / 2,
          lb = cs(b, 'lineHeight'),
          cb = B.y + lb / 2;
        b.style.transformOrigin = m.style.transformOrigin = '0 0';
        go(b, (q, u) => {
          const s = mix(s0, 1, q);
          return {
            transform: `translate(${(A.x - B.x) * (1 - q)}px,${mix(ca, cb, q) - B.y - (s * lb) / 2}px) scale(${s})`,
            opacity: swap ? sg(u, 0.4, 0.75) : 1,
            ...(swap
              ? {
                  clipPath: `inset(-4px -4px ${Math.max(0, B.h - mix(24 / k, Math.max(B.h, b.closest('.bt').offsetHeight), q) / s)}px -4px)`
                }
              : {})
          };
        });
        if (!swap) {
          m.style.visibility = 'hidden';
          return;
        }
        const la = cs(m, 'lineHeight');
        go(m, (q, u) => {
          const s = mix(1, 1 / s0, q);
          return {
            transform: `translate(${(mix(A.x, B.x, q) - A.x) * k}px,${(mix(ca, cb, q) - A.y) * k - (s * la) / 2}px) scale(${s})`,
            opacity: 1 - sg(u, 0.05, 0.35)
          };
        });
      },
      box = (m, b) => {
        const A = at(m),
          B = at(b);
        b.style.transformOrigin = '0 0';
        go(b, q => ({
          transform: `translate(${(A.x - B.x) * (1 - q)}px,${(A.y - B.y) * (1 - q)}px) scale(${mix(A.w / B.w, 1, q)},${mix(A.h / B.h, 1, q)})`
        }));
        m.style.visibility = 'hidden';
      },
      late = e => go(e, (q, u) => ({ opacity: sg(u, 0.78, 1) }));
    text(small.querySelector('b'), big.querySelector('.tdd'));
    {
      const m = small.querySelector('.lpr'),
        b = big.querySelector('.lpr'),
        A = at(m),
        B = at(b);
      b.style.transformOrigin = '0 0';
      go(b, q => ({
        transform: `translate(${(A.x - B.x) * (1 - q)}px,${(A.y - B.y) * (1 - q)}px) scale(${mix(A.w / B.w, 1, q)},${mix(24 / k / 30, 1, q)})`
      }));
      m.style.visibility = 'hidden';
    }
    const R0 = [...small.querySelectorAll('.bt')];
    [...big.querySelectorAll('.bt')].forEach(r => {
      if (r.hidden) return;
      const m = R0.find(e => e.dataset.k === r.dataset.k),
        p = r.querySelector('p,textarea');
      if (!m) {
        [...r.children].forEach(late);
        return;
      }
      text(m.querySelector('time'), r.querySelector('time'));
      // 書いている行の時刻は、赤から灰色へ少しずつ変わる
      if (r.matches('.now')) {
        const c = [m, r].map(e => getComputedStyle(e.querySelector('time')).color);
        r.querySelector('time').animate({ color: grow ? c : c.reverse() }, o);
      }
      text(m.querySelector('p'), p, true);
      m._on = 1;
    });
    R0.forEach(m => m._on || go(m, (q, u) => ({ opacity: 1 - sg(u, 0.05, 0.35) })));
    // うしろの写真は、紙の下の層で、同じ1枚が大きくなる
    {
      const T0 = grow ? l.querySelector('#tnW .tk') : to.querySelector('.tk'),
        T1 = (grow ? to.parentElement : l.querySelector('#tdCard').parentElement).querySelector('.tk'),
        H0 = [T0, T1].filter(Boolean),
        W = document.createElement('div'),
        A = T0 ? [...T0.children] : [];
      F.querySelectorAll('.tnw .tk').forEach(e => e.remove());
      W.className = 'pfp';
      document.body.append(W);
      const O1 = grow ? L : { left: L.left, top: L.top };
      (T1 ? [...T1.children] : []).forEach((b, i) => {
        const a = A[i],
          w = b.offsetWidth,
          h = b.offsetHeight,
          z = b.cloneNode(true),
          M = new DOMMatrix(getComputedStyle(b).transform),
          rot = (Math.atan2(M.b, M.a) * 180) / Math.PI,
          cx = O1.left + b.offsetLeft + w / 2,
          cy = O1.top + b.offsetTop + h / 2;
        z.removeAttribute('id');
        z.style.cssText = `position:absolute;left:0;top:0;right:auto;width:${w}px;height:${h}px;margin:0;transform-origin:0 0`;
        W.append(z);
        const s0 = a ? a.offsetWidth / w : 0.42,
          x0 = a ? S.left + a.offsetLeft + a.offsetWidth / 2 : S.left + S.width - 32,
          y0 = a ? S.top + a.offsetTop + a.offsetHeight / 2 : S.top + 40;
        go(z, q => ({
          transform: `translate(${mix(x0, cx, q)}px,${mix(y0, cy, q)}px) rotate(${rot}deg) scale(${mix(s0, 1, q)}) translate(${-w / 2}px,${-h / 2}px)`
        }));
      });
      H0.forEach(e => (e.style.visibility = 'hidden'));
      F._w = () => {
        W.remove();
        H0.forEach(e => (e.style.visibility = ''));
      };
    }
    go(small.querySelector(':scope > svg'), (q, u) => ({ opacity: 1 - sg(u, 0, 0.35) }));
    small.style.overflow = 'visible';
    small.querySelectorAll('.bt,.bts,.mb').forEach(e => (e.style.overflow = 'visible'));
  } else
    big.animate(
      grow
        ? [{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1, offset: 0.8 }, { opacity: 1 }]
        : [{ opacity: 1 }, { opacity: 0, offset: 0.6 }, { opacity: 0 }],
      o
    );
  if (!bitsOf().length)
    small.animate(
      grow
        ? [{ opacity: 1 }, { opacity: 0, offset: 0.45 }, { opacity: 0 }]
        : [{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }],
      o
    );
  l.animate([{ opacity: 1 }, { opacity: 0 }], { duration: D * 0.7, fill: 'both', easing: 'ease-out' });
  const p = (paperOn = Promise.race([F.animate(ks, o).finished.catch(() => {}), wait(D + 400)]).then(() => {
    to.style.visibility = '';
    sh.forEach(e => (e.style.visibility = ''));
    F._w && F._w();
    F.remove();
    l.remove();
    if (paperOn === p) paperOn = null;
  }));
  return p;
}
const cdNow = () => {
  const n = new Date(),
    t = new Date(n);
  t.setHours(openH(n), 0, 0, 0);
  let max = 86399;
  if (t <= n) {
    const m = nextDay(n);
    max += (openH(m) - openH(n)) * 3600; // 時刻が変わる前の夜だけ、24時間より長い
    t.setTime(m.setHours(openH(m)));
  }
  const x = Math.min(max, Math.ceil((t - n) / 1000));
  return [(x / 3600) | 0, ((x % 3600) / 60) | 0, x % 60].map(v => String(v).padStart(2, '0')).join(':');
}; // 次の開封まで。切り上げ：0になるのが、ちょうど開封の時刻
const homeKey = () => ymd() + isOpen(); // 日づけか開封の時刻をまたぐと変わる
const AHEAD = '時差のぶん、あとでひらきます'; // 国を移った日は、前の国の21時まで待つ（2026-12-24 総点検62）
let homeC = null,
  homeAt = 0; // 前に見た手紙の画面の中身。戻ってきたときに、読みこみを待たずに出す
async function openHome() {
  if (view === 'today' && bitKeep) bitKeep({ leave: true }).catch(tell); // 書いた一言は、もどるだけでたまる
  const back =
    view === 'today' && !RM && !swiped && $('#tdCard') && !$('.tdw.sealing')
      ? { r: $('#tdCard').getBoundingClientRect(), v: $('#tdB')?.value || '', l: paperKeep() }
      : null;
  view = 'home';
  stopSubs();
  app.innerHTML = `${topNav()}
   <h1 class="big">${TN}</h1>
   ${!ready ? `<div class="warn">${failMsg ? esc(failMsg) : '読みこんでいます…'}</div>` : ''}
   <div id="pa"></div><div id="hm"></div>`;
  // iPhoneのSafariで使っている人に、通知はホーム画面から、と一度だけ伝える（2026-12-24 点検17）
  if (ready && me && approved && IS_IOS && !STANDALONE && !ls.get('iosHomeTip', 0)) {
    $('#pa').innerHTML =
      `<div class="card pa"><div class="row" style="flex-wrap:nowrap"><div style="flex:1"><h3>通知を受けとるには</h3><p>Safariの共有ボタンから「ホーム画面に追加」して、そちらからひらくと、番が来たときなどに通知が届きます。</p></div><button class="nbtn" id="iosN" aria-label="とじる" style="color:var(--sub)">${IC.close}</button></div></div>`;
    $('#iosN').onclick = () => {
      ls.set('iosHomeTip', 1);
      $('#pa').innerHTML = '';
    };
  }
  if (
    ready &&
    me &&
    approved &&
    PUSH_OK &&
    Notification.permission === 'default' &&
    !ls.get('pushAsk', 0) &&
    (STANDALONE || !IS_IOS)
  ) {
    $('#pa').innerHTML =
      `<div class="card pa"><div class="row" style="flex-wrap:nowrap"><div style="flex:1"><h3>通知をオンにしますか？</h3><p>${PUSH_WHAT}</p></div><button class="btn sml" id="paY">オン</button><button class="nbtn" id="paN" aria-label="あとで" style="color:var(--sub)">${IC.close}</button></div></div>`;
    $('#paY').onclick = e =>
      guardLite(async () => {
        ls.set('pushAsk', 1);
        await pushSave(true);
        paBye('通知をオンにしました');
      }, e.currentTarget);
    $('#paN').onclick = () => {
      ls.set('pushAsk', 1);
      paBye('プロフィールの設定で、オンにできます');
    };
    const paBye = t => {
      const c = $('#pa').firstElementChild,
        h = c.querySelector('h3');
      hush(t);
      c.style.pointerEvents = 'none';
      c.querySelectorAll('p,button').forEach(e =>
        e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: RM ? 1 : 200, fill: 'forwards' })
      );
      h.classList.add('swt');
      inPlace(h, t);
      setTimeout(() => shrinkOut(c), 1900);
    };
  }
  tabs('home');
  if (!ready || !me) {
    back?.l.remove();
    return;
  }
  // 前に読んだ分があれば先に見せる（ホームに戻るたびに、手紙が消えて出なおすのを防ぐ）
  let hk = homeKey();
  const hc = homeC && homeC.k === hk && homeC.me === me ? homeC : null;
  let tn = hc ? hc.tn : [],
    ln = hc ? hc.ln : [],
    an = hc ? hc.an : [], // 日付が先の国の友だちが、もう書いた明日の手紙。封のまま見せる（2026-12-24 ユーザー決定）
    got = !!hc,
    bad = false,
    show = false,
    late1 = false,
    zero = false,
    gone = null,
    fl = null,
    tickOn = null;
  const hm0 = $('#hm'),
    here = () => view === 'home' && $('#hm') === hm0; // show：開封の動きの最中（描き直しは終わってから）。zero：数字を0で止めておく。
  // bad：通信できず、今日の手紙が読めていない（書いていないとは言わない。2026-12-24 総点検68）
  // ひらける手紙は、自分で押すまで封のまま。読んだら「開封済み」（2026-12-22）
  // 封をひらいただけでは手紙の画面に進まない。その場で開封済みのカードになり、もう一度押すと手紙の画面（2026-12-22 ユーザー決定）
  const sealed = x => x.opened && !x.mine && !!x.id && !ltRead(x.id);
  // まだ読んでいない手紙は、封をして送り出すときと同じ封筒で見せる（2026-12-22 ユーザー決定）。go=いま押してひらける
  const envCard = (x, go) =>
    `<div class="tne${go ? ' go' : ''}" data-id="${esc(x.id || '')}"${go ? ` data-lt="${esc(x.id)}" role="button" tabindex="0"` : ''} aria-label="${esc(x.name)}の手紙、${go ? '未開封。押すとひらきます' : 'まだひらけません'}"><div class="evp" aria-hidden="true"><img class="eb" src="img/env-back.webp" alt=""><img class="ef" src="img/env-front.webp" alt=""><img class="fs" src="img/env-flap.webp" alt=""><span class="fp"><img class="fo" src="img/env-flap.webp" alt=""><img class="fi" src="img/env-flapin.webp" alt=""><img class="wx" src="img/wax-a.webp" alt=""><img class="wx r" src="img/wax-a.webp" alt=""></span></div><div class="cap">${ltAv(x.author, x.name, x.photo_av)}<div><b>${esc(x.name)}</b></div></div></div>`;
  // ひらいた手紙と自分の手紙は、封筒から出した便せんそのもの。並び（だれ・写真・文）は、押して大きくしたときの紙と同じ（2026-12-23 見本）
  const tcard = x => {
    if (!x.mine && (!x.opened || sealed(x))) return envCard(x, x.opened);
    const ph = !x.bits && x.photo && src(x.photo),
      op = x.opened && !x.mine,
      rx = x.rx || x.cm,
      pw = psOpen(x),
      pn = psN(x),
      ft = op || rx || pw || pn;
    return `<div class="tnc ltpaper${ph ? ' wp' : ''}${ft ? ' ft' : ''}"${x.id ? ` data-lt="${esc(x.id)}" role="button" tabindex="0"` : ''}>${letterIn(x, ph, ft ? 4 : 5)}${
      ft
        ? `<div class="lpf">${pw ? `<span class="opd pw">${IC.pen}つづき</span>` : op ? `<span class="opd">${IC.opened}開封済み</span>` : ''}<span class="tcm">${!x.mine && pn ? `<b class="pn${psSeen(x) ? '' : ' new'}">+${pn}</b>${rx ? '　' : ''}` : ''}${
            x.rx
              ? x.rk
                ? x.rk
                    .slice(0, 2)
                    .map(k => RX[k])
                    .join('') + (x.rx > 1 ? ' ' + x.rx : '')
                : `♡ ${x.rx}`
              : ''
          }${x.rx && x.cm ? '　' : ''}${x.cm ? `💬 ${x.cm}` : ''}</span></div>`
        : ''
    }</div>`;
  };
  const more = {}; // 「ほか○人」を押して、残りも出したか
  let late0 = false; // 封をひらいている最中の描き直しは、動きが終わってから
  const draw = force => {
    if (!here()) return;
    if (show && !force) {
      late1 = true;
      return;
    }
    if (document.querySelector('.tne.op')) {
      late0 = true;
      return;
    }
    if (paperOn) {
      paperOn.then(() => draw());
      return;
    }
    const tw = tn.some(x => x.mine);
    const codes = Object.keys(info);
    const gos = codes.filter(c => info[c].go);
    const cd = () => (zero ? '00:00:00' : cdNow());
    const late = isOpen(),
      at = openH() + ':00',
      at2 = openH(nextDay()) + ':00';
    const fN = tn.filter(x => !x.mine).length;
    // 開封までは数字の上の一言で、条件（書く）と、ひらく時刻と数をまとめて伝える
    const cond = fN && `${tw || bitsOf().length ? '' : '書くと、'}${at}に${fN}通ひらきます`;
    const sub =
      late &&
      (!tw
        ? '書いて封をすると、すぐに読めます'
        : tn.some(x => !x.mine && !x.opened)
          ? AHEAD
          : fN && `明日の${at2}まで、ここにあります`);
    // 今日まだ書いていなければ、自分の便せんがいちばん前。押すとそのまま書く画面になる
    const wr = got && !tw,
      ns = wr ? 3 : 4;
    // 4枚までは1画面に。残りは「ほか○人」を押すと、その下に出る（2026-12-24 総点検56）
    const rest = (L, n, k) =>
      L.length <= n
        ? ''
        : more[k]
          ? `<div class="tng tnm${L[0].opened ? ' op' : k === 'y' && !L[0].wrote ? ' mini' : ''}">${L.slice(n).map(tcard).join('')}</div>`
          : `<button class="tnn tnr" data-more="${k}">ほか${L.length - n}人${IC.chev}</button>`;
    $('#hm').innerHTML =
      `<div class="cdn"><div class="k${late && !tw ? ' now' : ''}">${late && tw ? '次の開封まで' : late ? '開封の時間です' : (!bad && cond) || '開封まで'}</div>${late && !tw ? '' : `<div class="t" id="cdT">${cd()}</div>`}${sub && !bad ? `<div class="d" id="cdD">${sub}</div>` : ''}</div>
      ${frN ? `<a class="hmore" href="#follows" style="display:block;margin:0 0 12px">フレンドリクエストが${frN}件あります</a>` : ''}
      ${asksN ? `<a class="hmore" href="#asks" style="display:block;margin:0 0 12px">${asksWord()}が${asksN}件あります</a>` : ''}
      <div class="sec">今日</div>
      ${tn.length || wr ? `<div class="tng${tn[0]?.opened ? ' op' : ''}" id="tnToday">${wr ? `<div class="tnw" id="tnW" role="button" tabindex="0" aria-label="今日のデイリーレターを書く">${paperMini(ls.get('tdraft-' + ymd(), ''))}</div>` : ''}${tn.slice(0, ns).map(tcard).join('')}</div>` : ''}
      ${tn.length ? `${rest(tn, ns, 't')}` : got ? '<p class="empty">まだ誰も書いていません</p>' : bad ? '<button class="tnn tnr" id="hmR">もう一度読みこむ</button>' : '<p class="empty ld">読みこんでいます…</p>'}
      ${noFr && !frN ? '<a class="hmore" href="#follows" style="display:block;margin-top:14px">友だちをさそう</a>' : ''}
      ${an.length ? `<div class="sec" id="anS">明日<span style="float:right;font-weight:600">明日の${at2}から</span></div><div class="tng" id="anG">${an.slice(0, 4).map(tcard).join('')}</div>${rest(an, 4, 'a')}` : ''}
      ${ln.length ? `<div class="sec">昨日<span style="float:right;font-weight:600">${ln[0].opened ? (late ? '届いてから24時間' : `今日の${at}まで`) : ln[0].wrote ? AHEAD : '書かなかったので、ひらきません'}</span></div><div class="tng${ln[0].opened ? ' op' : ln[0].wrote ? '' : ' mini'}">${ln.slice(0, 4).map(tcard).join('')}</div>${rest(ln, 4, 'y')}` : ''}
      ${gos.length ? `<a class="hmore" href="#write" style="display:block;margin-top:10px">あなたの番のノートが${gos.length}冊あります</a>` : ''}`;
    const bind = el => {
      const x = [...tn, ...ln].find(y => y.id === el.dataset.lt);
      if (!x) return;
      const go = async () => {
        if (!sealed(x)) {
          openLetter(
            x,
            () => {
              if (view === 'home') route();
            },
            el
          );
          return;
        }
        if (el._op) return;
        el._op = 1;
        ltRead(x.id, true);
        const html = tcard(x);
        await letterOut(el, html);
        if (!el.isConnected) return;
        const w = document.createElement('div');
        w.innerHTML = html;
        const n = w.firstElementChild;
        await Promise.race([
          Promise.all([...n.querySelectorAll('img')].map(i => i.decode().catch(() => {}))),
          wait(800)
        ]); // 1px未満のずれも見えないよう、重ねてから入れかえる
        if (el.classList.contains('op')) {
          n.classList.add('ov');
          el.appendChild(n);
          await n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, fill: 'both' }).finished.catch(() => {});
          if (!el.isConnected) return;
          n.getAnimations().forEach(a => a.cancel());
          n.classList.remove('ov');
        }
        el.replaceWith(n);
        bind(n);
        if (!document.querySelector('.tne.op')) {
          if (late0) {
            late0 = false;
            draw();
          } else if (!tn.some(sealed)) {
            const d = $('#cdD'),
              f = $('#tnF');
            if (d && tn.some(y => y.mine) && isOpen()) d.textContent = '今日の封はひらきました';
            if (f && tn[0]?.opened) f.textContent = '今日の封は、ぜんぶひらきました';
          }
        }
      };
      el.onclick = go;
      el.onkeydown = e => {
        if (e.key === 'Enter') go();
      };
    };
    $('#hm').querySelectorAll('[data-lt]').forEach(bind);
    const shut = root => root.querySelectorAll('.tne:not(.go)').forEach(shutTap);
    $('#hm')
      .querySelectorAll('[data-more]')
      .forEach(
        b =>
          (b.onclick = () => {
            const k = b.dataset.more,
              w = document.createElement('div');
            more[k] = 1;
            w.innerHTML = k === 't' ? rest(tn, ns, k) : rest(k === 'a' ? an : ln, 4, k);
            const m = w.firstElementChild;
            b.after(m);
            m.querySelectorAll('[data-lt]').forEach(bind);
            shut(m);
            phrase(m);
            grow(m);
            shrinkOut(b);
          })
      );
    $('#hmR') && ($('#hmR').onclick = () => openHome());
    const pw = $('#tnW');
    if (pw)
      pw.onkeydown = e => {
        if (e.key === 'Enter') pw.click();
      };
    if (pw)
      pw.onclick = () => {
        if (paperOn) return;
        if (swapEnd) swapEnd();
        if (approved && !RM)
          paperGo = { r: pw.getBoundingClientRect(), v: ls.get('tdraft-' + ymd(), ''), l: paperKeep() };
        location.hash = 'today';
      };
    const shutTap = e =>
      (e.onclick = () => {
        const o = [...tn, ...an, ...ln].filter(x => !x.mine),
          x = o.find(y => y.id === e.dataset.id) || {},
          td = tn.includes(x);
        tell(
          an.includes(x)
            ? `明日の${at2}にひらきます`
            : td && !tw
              ? 'あなたも書くと読めます'
              : td && !late
                ? `${at}にひらきます`
                : x.wrote
                  ? AHEAD
                  : '書かなかった日の分です'
        );
        if (!RM)
          e.querySelector('.evp').animate(
            [0, -1.6, 1.3, -0.8, 0.4, 0].map(a => ({ transform: `rotate(${a}deg)` })),
            { duration: 420, easing: 'ease-out' }
          );
      });
    shut($('#hm'));
    // 1秒ごとの数字。残り10秒からは紙のようにめくれ、0になったら openNow（2026-12-24）
    const fx = !RM && window.LFX,
      tick = () => {
        const e = $('#cdT');
        if (!e || !here() || zero) return;
        const v = cd(),
          n = /^00:00:(\d\d)$/.test(v) ? +v.slice(6) : 99,
          big = fx && !late && !document.hidden;
        if (homeKey() !== hk) {
          if (big && got && new Date().getHours() === openH() && fl && fl.el === e) {
            openNow(tw);
            return;
          }
          setTimeout(
            () => {
              if (here()) route();
            },
            1000 + Math.random() * 2500
          );
          return;
        } /* 全員が同じ瞬間に読みに行かないよう、少しずらす（2026-12-22） */
        if (big && n <= 10 && n > 0 && got && !$('.tne.op')) {
          if (!fl || fl.el !== e) {
            fl?.end();
            e.textContent = v;
            fl = LFX.flip(e);
          } else fl.to(v);
          if (tw && !gone && !busy()) {
            show = true;
            gone = LFX.away(leave());
          }
        } else {
          if (fl) {
            fl.end();
            fl = null;
          }
          e.textContent = v;
        }
        next();
      },
      next = () => {
        clearTimeout(window._cdI);
        window._cdI = setTimeout(tick, 1000 - (Date.now() % 1000) + 12);
      };
    clearTimeout(window._cdI);
    tickOn = next;
    if (!zero) next();
    [...tn, ...ln]
      .filter(x => sealed(x) && x.photo && src(x.photo))
      .slice(0, 8)
      .forEach(x => {
        new Image().src = src(x.photo);
      });
    tabs('home');
  };
  const busy = () => !!(paperOn || document.querySelector('#lt,#pf,#sheet.on,#dlg.on,.fxbook,.tne.op'));
  // さがっていくもの：友だちの封筒と、その下ぜんぶ。自分の手紙だけが残る
  const leave = () => {
    const t = $('#tnToday');
    if (!t) return [];
    const L = [...t.querySelectorAll('.tne')];
    for (let e = t.nextElementSibling; e; e = e.nextElementSibling) L.push(...(e.matches('.tng') ? e.children : [e]));
    return L;
  };
  // 友だちの手紙は、画面に出る3通だけ新しいものを届いた順に（新しい封筒がいつも最後に並ぶ）。残りは「ほか○人」
  const order = L => {
    const f = L.filter(x => !x.mine).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    return [...L.filter(x => x.mine), ...f.slice(0, 3).reverse(), ...f.slice(3)];
  };
  const dated = () =>
    [
      [tn, 0],
      [ln, 1]
    ].forEach(([L, b]) =>
      L.forEach(x => {
        x.day = hk.slice(0, 10);
        if (b) {
          const d = new Date(x.day + 'T12:00');
          d.setDate(d.getDate() - 1);
          x.day = ymd(d);
        }
      })
    );
  // 付いた絵文字を、多い順に。読めなければ「♡ 数」のまま
  const kinds = async L => {
    const p_ids = L.filter(x => x.rx && (x.mine || x.opened)).map(x => x.id);
    if (!p_ids.length) return;
    const by = Object.fromEntries(
      ((await rpc('daily_rx', { p_ids }).catch(() => null)) || []).map(r => [r.post_id, r.kinds])
    );
    L.forEach(x => (x.rk = by[x.id]));
  };
  const tonight = async () => {
    const L = order((await rpc('tonight', { p_tz: myTz || null })) || []);
    await withBits(L);
    await Promise.all([kinds(L), sign(L.flatMap(x => [x.photo, x.photo_av, ...(x.bits || []).map(b => b.p)]))]);
    return L;
  };
  const ahead = async () => {
    const L = (await rpc('ahead_letters', { p_tz: myTz || null })) || [];
    await sign(L.map(x => x.photo_av));
    return L;
  };
  // 開封の時刻ちょうど（2026-12-24）：数字を0で止め、手紙を読みに行き、封筒を1通ずつすべりこませる。並んだら、次の開封までの数字へめくれる。封は今までどおり自分で押してひらく
  const openNow = async tw => {
    show = zero = true;
    const t0 = Date.now(),
      f0 = fl.to('00:00:00'),
      out = () => {
        zero = show = false;
        fl?.end();
        fl = null;
      };
    try {
      if (!tw) {
        await wait(1000 + Math.random() * 1500);
        out();
        if (here()) route();
        return;
      }
      gone = gone || LFX.away(leave(), { D: 600 });
      await wait(Math.random() * 900); // 全員が同じ瞬間に読みに行かないように
      // 端末の時計が少し進んでいると、サーバーではまだ開封の前のことがある。そのときは少し待ってもう一度
      let L = null;
      for (let i = 0; i < 3 && here(); i++) {
        if (i) await wait(1300);
        L = await tonight().catch(() => null);
        if (L && (L.every(x => x.mine) || L.some(x => !x.mine && x.opened))) break;
      }
      await Promise.all([f0, gone]);
      if (!here()) {
        return;
      }
      if (!L) {
        out();
        route();
        return;
      }
      if (paperOn) await paperOn;
      const y0 = $('#tnToday')?.getBoundingClientRect().top,
        k0 = $('.cdn .k')?.textContent,
        nx = $('#hm');
      tn = L;
      ln = [];
      hk = homeKey();
      dated();
      homeC = { k: hk, me, tn, ln, an };
      homeAt = Date.now();
      draw(true);
      phrase(nx);
      fl.end();
      fl = LFX.flip($('#cdT'));
      fl.hold();
      const g = $('#tnToday'),
        dy = g && y0 != null ? y0 - g.getBoundingClientRect().top : 0,
        k = $('.cdn .k'),
        k1 = k.textContent;
      if (k0 && k0 !== k1) {
        k.textContent = k0;
        LFX.swap(k, k1);
      }
      fade($('#cdD'), 0, 1, { duration: 400, delay: 300 });
      for (let e = $('.cdn').nextElementSibling; e; e = e.nextElementSibling) {
        LFX.shift(e, 0, dy);
        if (g && g.compareDocumentPosition(e) & 4) fade(e, 0, 1, { duration: 500, delay: 1900 });
      }
      const R = [-9, 8, -6],
        X = [-26, 22, -14];
      await Promise.all(
        [...(g ? g.querySelectorAll('.tne') : [])].map((e, i) =>
          LFX.slideIn(e, { rot: R[i % 3], x: X[i % 3], delay: 120 + i * 210 })
        )
      );
      await wait(Math.max(0, t0 + 3000 - Date.now()));
      if (!here()) return;
      await fl.to(cdNow(), { stag: 48 });
      out();
      if (late1) {
        late1 = false;
        draw();
      } else tickOn();
    } catch (e) {
      console.error(e);
      out();
      if (here()) route();
    }
  };
  // 明日の手紙が届いたとき：下の「昨日」がすべって場所をあけ、封筒が入ってくる
  const aheadIn = A => {
    const old = new Set(an.map(x => x.id)),
      box = e => e.getBoundingClientRect(),
      below = () => {
        const s = [...document.querySelectorAll('#hm>.sec')].find(e => /^昨日/.test(e.textContent));
        const L = [];
        for (let e = s; e; e = e.nextElementSibling) L.push(e);
        return L;
      },
      y0 = below()[0] && box(below()[0]).top;
    an = A;
    homeC = { k: hk, me, tn, ln, an };
    draw();
    if (RM || !window.LFX) return;
    phrase($('#hm'));
    const b = below();
    if (b[0]) {
      const d = y0 - box(b[0]).top;
      if (d) b.forEach(e => LFX.shift(e, 0, d));
    }
    if (!old.size && $('#anS')) fade($('#anS'), 0, 1, { duration: 500 });
    let i = 0;
    for (const e of $('#anG')?.children || [])
      if (!old.has(e.dataset.id)) LFX.slideIn(e, { rot: -8, x: -20, delay: 120 + 210 * i++ });
  };
  // 開いているあいだに、友だちの手紙が届いたかを見る（2026-12-24）
  const peek = async () => {
    if (document.hidden || !here() || show || !got || busy() || homeKey() !== hk) return;
    const [L, A] = await Promise.all([tonight().catch(() => null), ahead().catch(() => an)]);
    if (!L || !here() || show || busy() || homeKey() !== hk) return;
    homeAt = Date.now();
    const sig = A => JSON.stringify(A.map(x => [x.id, x.opened, x.rx, x.rk, x.cm, x.name, x.photo_av]));
    if (sig(L) === sig(tn)) {
      if (sig(A) !== sig(an)) aheadIn(A);
      return;
    }
    const fresh = new Set(L.filter(x => !x.mine && !tn.some(y => y.id === x.id)).map(x => x.id)),
      g0 = $('#tnToday'),
      id = e => e.id || e.dataset.id || e.dataset.lt,
      was = new Map(),
      box = e => e.getBoundingClientRect();
    if (g0) for (const e of g0.children) was.set(id(e), [box(e), e]);
    const sec = () =>
        [...document.querySelectorAll('#hm>*')].filter(
          e => $('#tnToday') && $('#tnToday').compareDocumentPosition(e) & 4
        ),
      s0 = sec().find(e => e.matches('.sec')),
      y0 = s0 && box(s0).top,
      c0 = $('#hm .sec span')?.textContent || '';
    tn = L;
    dated();
    homeC = { k: hk, me, tn, ln, an };
    draw();
    const g = $('#tnToday');
    if (!fresh.size || RM || !window.LFX || !g) return;
    phrase($('#hm'));
    hush(
      `${L.filter(x => fresh.has(x.id))
        .map(x => x.name)
        .join('、')}の手紙が届きました`
    );
    const s1 = sec().find(e => e.matches('.sec'));
    if (s1 && y0 != null) {
      const d = y0 - box(s1).top;
      sec().forEach(e => LFX.shift(e, 0, d));
    }
    let i = 0;
    const now = new Set();
    for (const e of [...g.children]) {
      const k = id(e),
        b = box(e),
        o = was.get(k);
      now.add(k);
      if (o) {
        LFX.shift(e, o[0].left - b.left, o[0].top - b.top);
        continue;
      }
      if (!fresh.has(k) || !e.matches('.tne')) continue;
      const go = e.matches('.go'),
        sm = go ? null : document.createElement('small'),
        lt = go ? null : LFX.lit(e);
      if (sm) {
        sm.textContent = 'いま届きました';
        e.querySelector('.cap > div').append(sm);
      }
      LFX.slideIn(e, { rot: -8, x: -20, delay: 120 + 210 * i++ }).then(async () => {
        lt?.land();
        await wait(1450);
        if (sm?.isConnected) shrinkOut(sm);
        lt?.off();
      });
    }
    // 並びきらなくなった手紙は、下へさがって「ほか○人」に入る
    for (const [k, [b, e]] of was)
      if (!now.has(k) && e.matches('.tne')) {
        e.classList.add('pst');
        Object.assign(e.style, {
          left: b.left + 'px',
          top: b.top + 'px',
          width: b.width + 'px',
          height: b.height + 'px'
        });
        document.body.append(e);
        LFX.away([e], { D: 800 }).then(() => e.remove());
      }
    const c = $('#hm .sec span'),
      m0 = c0.match(/^\d+/),
      m1 = c?.textContent.match(/^\d+/);
    if (m0 && m1 && m0[0] !== m1[0] && m0[0].length === m1[0].length) {
      const n = document.createElement('span'),
        rest = c.textContent.slice(m1[0].length);
      n.className = 'cnt';
      n.textContent = m0[0];
      c.textContent = rest;
      c.prepend(n);
      const f = LFX.flip(n);
      wait(1150)
        .then(() => f.to(m1[0]))
        .then(() => f.end());
    }
  };
  draw();
  if (back) {
    const w = $('#tnW');
    if (w) paperFly(back.l, w.getBoundingClientRect(), back.r, false, w, back.v);
    else
      fade(back.l, 1, 0, { fill: 'both' }).finished.then(
        () => back.l.remove(),
        () => back.l.remove()
      );
  }
  let ok0 = false,
    ok1 = false;
  try {
    await Promise.all([
      refreshInfo().catch(() => {}),
      loadAsks(),
      loadDays(),
      favSet.size ? null : loadFavs(),
      tonight()
        .then(L => {
          tn = L;
          ok0 = true;
        })
        .catch(() => {}),
      ahead()
        .then(L => (an = L))
        .catch(() => {}),
      Promise.resolve(bitGo)
        .catch(() => {})
        .then(loadBits)
        .catch(() => {}),
      rpc('last_night', { p_tz: myTz || null })
        .then(async r => {
          ln = (r || []).sort((a, b) => b.opened - a.opened);
          ok1 = true;
          await withBits(ln);
          await Promise.all([kinds(ln), sign(ln.flatMap(x => [x.photo, x.photo_av, ...(x.bits || []).map(b => b.p)]))]);
        })
        .catch(() => {})
    ]);
  } catch (e) {}
  if (ok0 && !ls.get('hasFr', 0) && !noFr)
    rpc('my_friends')
      .then(L => {
        if ((L || []).some(x => x.friend)) {
          ls.set('hasFr', 1);
          return;
        }
        noFr = true;
        if (view === 'home') draw();
      })
      .catch(() => {});
  got = ok0 || !!hc;
  bad = !got;
  homeAt = ok0 && ok1 ? Date.now() : 0;
  dated();
  if ((ok0 && ok1) || hc) homeC = { k: hk, me, tn, ln, an };
  draw();
  refreshTop();
  const bl = document.querySelector('.nav .bell');
  if (bl && (asksN || frN) && !bl.querySelector('.bd')) bl.insertAdjacentHTML('beforeend', '<span class="bd"></span>');
  if (here()) {
    const pk = setInterval(peek, 3e4);
    unsub.push(() => clearInterval(pk));
  }
  unsub.push(
    live([['diary_members', 'user_id=eq.' + me], ['pages'], ['diaries']], async () => {
      if (view !== 'home') return;
      try {
        await refreshInfo();
        draw();
      } catch (e) {}
    })
  );
}
// 読んだ手紙の印（この端末に、新しい200通ぶんだけ残す）（2026-12-22）
function ltRead(id, set) {
  const L = ls.get('ltRead', []);
  if (set && !L.includes(id)) {
    ls.set('ltRead', [...L, id].slice(-200));
    markRead([id]);
  }
  return L.includes(id);
}
// 封をひらく動き（2026-12-22 ユーザー方針「現実に起こりうる動き・滑らかさ。急に切りかえない」）
// 封ろうがふたに付いたまま持ち上がる→三つ折りの手紙を引き出す→手前に持ってきて広げる→広げた紙の内側が、そのまま開封済みのカード。
// 紙の内側は本物のカード（html）を3つに切って貼ったものなので、最後に入れかえても見た目は変わらない。封筒は fx3d.js と同じ3Dを部品ごとに撮った絵
async function letterOut(c, html) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ev = c.querySelector('.evp'),
    fp = c.querySelector('.fp');
  if (!ev || !fp.animate) return;
  const cr = c.getBoundingClientRect(),
    er = ev.getBoundingClientRect(),
    S = cr.width,
    H = cr.height,
    h = H / 3,
    eh = er.height,
    top = er.top - cr.top;
  const sh = document.createElement('div');
  sh.className = 'sheet';
  Object.assign(sh.style, { top: -top + 'px', width: S + 'px', height: H + 'px' });
  sh.innerHTML =
    [1, 2, 0]
      .map(
        i =>
          `<div class="pn p${i}" style="top:${i * h}px;height:${h}px"><div class="in"><div class="cv" style="top:${-i * h}px;width:${S}px;height:${H}px">${html}</div><i class="dk"></i></div>${i === 1 ? '' : '<i class="ou"></i>'}</div>`
      )
      .join('') + `<div class="fl">${html}</div>`;
  sh.querySelectorAll('[data-lt]').forEach(e => {
    e.removeAttribute('data-lt');
    e.removeAttribute('tabindex');
    e.removeAttribute('role');
  });
  await Promise.race([Promise.all([...sh.querySelectorAll('img')].map(i => i.decode().catch(() => {}))), wait(1500)]);
  if (!c.isConnected) return;
  c.classList.add('op');
  ev.appendChild(sh);
  // なめらかに動き出して、なめらかに止まる（手の動きに近い最小躍度の曲線）。動きどうしを重ねて、途中で止まらないようにする
  const D = 2850,
    mj = (t, a, b) => {
      const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
      return u * u * u * (10 - 15 * u + 6 * u * u);
    },
    hump = (t, a, m, b) => mj(t, a, m) * (1 - mj(t, m, b));
  const run = (e, f) => {
    const n = 95,
      k = [];
    for (let i = 0; i <= n; i++) k.push(f((D * i) / n));
    return e.animate(k, { duration: D, fill: 'both', easing: 'linear' }).finished;
  };
  const flap = t => 0.04 * mj(t, 0, 260) + 0.96 * mj(t, 160, 900);
  const y0 = top + eh * 0.53 - H / 2,
    up = eh * 0.5 + h * 0.45 + 12,
    down = Math.max(0, eh * 0.63 - top + 8);
  const a0 = t => 0.94 * mj(t, 1650, 2330) + 0.06 * mj(t, 2000, D),
    a2 = t => 0.94 * mj(t, 1850, 2520) + 0.06 * mj(t, 2150, D);
  const q = k => sh.querySelector(k),
    dk = a => ({ opacity: 0.5 * Math.sin(Math.PI * a) ** 0.8 * (1 - a) + 0.28 * (1 - a) });
  await Promise.all(
    [
      run(fp, t => ({
        transform: `translateY(${down * mj(t, 1150, 2050)}px) translateZ(${-5 - 8 * flap(t)}px) rotateX(${180 * flap(t)}deg)`
      })),
      ...['.eb', '.ef'].map((k, i) =>
        run(ev.querySelector(k), t => ({
          transform: `translateY(${down * mj(t, 1150, 2050)}px) translateZ(${i ? -6 : -14}px)`
        }))
      ),
      run(ev.querySelector('.fs'), t => ({
        opacity: 0.5 * (1 - mj(t, 160, 620)),
        transform: `translateY(${2 + 14 * mj(t, 160, 620)}px) translateZ(-5.6px)`
      })),
      run(sh, t => {
        const u = mj(t, 700, 1480),
          v = mj(t, 1240, 2080);
        return {
          transform: `translateY(${(y0 - up * u) * (1 - v)}px) translateZ(${-11 * (1 - mj(t, 1300, 1500)) + 58 * hump(t, 1300, 1800, 2700)}px) rotateZ(${-2.4 * hump(t, 760, 1450, 2200)}deg) rotateX(${-9 * hump(t, 1250, 1750, 2500)}deg) scale(${0.9 + 0.1 * mj(t, 1300, 2200)})`
        };
      }),
      run(q('.p0'), t => ({ transform: `translateZ(${1.2 * (1 - a0(t))}px) rotateX(${-180 * (1 - a0(t))}deg)` })),
      run(q('.p2'), t => ({ transform: `translateZ(${0.6 * (1 - a2(t))}px) rotateX(${180 * (1 - a2(t))}deg)` })),
      run(q('.fl'), t => ({ opacity: mj(t, 2520, 2800) })), // 折り目が消えて、1枚のカードになる
      run(q('.p0 .dk'), t => dk(a0(t))),
      run(q('.p2 .dk'), t => dk(a2(t))),
      run(q('.p1 .dk'), t => ({ opacity: 0.3 * (1 - 0.5 * a0(t) - 0.5 * a2(t)) }))
    ].map(p => p.catch(() => {}))
  );
}
// デイリーレターをひらいた画面：リアクション（絵文字）とコメント（2026-12-20）。自撮りは2026-12-24にやめた（送るボタンだけ外し、前に送られた写真は見える）
const ltAv = (id, name, ph, c = '') =>
  `<span class="ltca ${c}" style="background:${COLORS[hue(id) % COLORS.length]}">${ph && src(ph) ? `<img src="${esc(src(ph))}" alt="">` : esc(ch1(name || '?'))}</span>`;
// 便せんの中身。小さいカードと大きい紙で同じものを使う
const letterIn = (x, ph, card) => {
  const nw = ltNew(x);
  return `<i class="lpc"></i><div class="lph">${ltAv(x.author, x.name, x.photo_av)}<b>${x.mine ? 'あなた' : esc(x.name)}</b><small>${when(Date.parse(x.at) + (x.bits ? 1000 : 0))}</small></div>${ph ? `<img class="lpp" src="${esc(ph)}" alt="">` : ''}<div class="lpt"><i class="lpr"></i>${x.bits ? bitRows(card ? cardRows(x.bits, card) : x.bits, nw) + (!card && psOpen(x) ? psNow() : '') : `<p>${esc(x.body || '')}</p>`}</div>${x.bits ? bitTk(x.bits, '', nw) : ''}`;
}; // 自動で出た手紙の時刻は開封の1秒前（20:59:59）なので、1秒足して21:00と出す
// つづきを書く行。便せんのつづきの、次の罫線
const psNow = () =>
  `<div class="bt now ps"><time>${hm(new Date())}</time><textarea id="psB" rows="1" maxlength="100" placeholder="つづきを書く" aria-label="手紙のつづきを書く" enterkeyhint="send"></textarea></div>`;
// 手紙・コメントを管理人に知らせる／自分の手紙を消す（2026-12-24 総点検63）
async function reportLetter(post, comment) {
  askWhy(comment ? 'このコメント' : 'この手紙', w =>
    rpc('report_letter', { p_post: post, p_comment: comment || null, p_reason: w })
  );
}
const dropPhoto = p =>
  (onCf(p) ? sb.rpc('photo_drop', { p_path: p }) : sb.storage.from('photos').remove([p])).then(
    () => {},
    () => {}
  );
async function deleteLetter(x, after) {
  if (
    !(await ask(
      `<b>この手紙を消しますか？</b>${String(x.day) >= ymd(new Date(Date.now() - 864e5)) ? '同じ日の友だちの手紙も、読めなくなります。' : ''}コメントとリアクションも消えて、もとにはもどせません。`,
      '消す',
      { red: true }
    ))
  )
    return;
  // 先に手紙を消す。消せなかったのに、写真だけがなくなることがないように（2026-12-24 総点検75）
  guardLite(async () => {
    await rpc('delete_my_letter', { p_day: x.day });
    new Set([x.photo, ...(x.bits || []).map(b => b.p)]).forEach(p => p && dropPhoto(p));
    homeC = memC = null;
    hush('手紙を消しました');
    after();
  });
}
async function openLetter(x, onClose, card) {
  document.getElementById('lt')?.remove();
  const el = document.createElement('div');
  el.id = 'lt';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'デイリーレター');
  let rkOn = false,
    th = { reactions: [], comments: [] },
    changed = false,
    loaded = false,
    first = true,
    thBad = false;
  // iPhoneでキーボードが出たら、見えている範囲に画面を合わせて、下のコメント欄が隠れないようにする（2026-12-21）
  const vv = window.visualViewport;
  const fit = () => {
    if (!vv) return;
    el.style.top = vv.offsetTop + 'px';
    el.style.bottom = Math.max(0, innerHeight - vv.height - vv.offsetTop) + 'px';
    if (document.activeElement?.id === 'psB') document.activeElement.scrollIntoView({ block: 'center' });
  };
  if (vv) {
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
  }
  const close = () => {
    if (vv) {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
    }
    if (el._bye) return;
    if (changed && onClose) onClose();
    const c = [...document.querySelectorAll('#hm [data-lt]')].find(e => e.dataset.lt === x.id);
    if (!RM && !swiped && c && el._open) {
      el._bye = 1;
      el.classList.add('bye');
      showSheet(el.querySelector('.ltl'), 0);
      letterMorph(el, c, false).then(() => el.remove());
    } else bye(el);
  };
  layer(el, close);
  document.body.appendChild(el);
  const draw = () => {
    const mine = th.reactions.find(r => r.user_id === me);
    const cnt = {};
    th.reactions.forEach(r => {
      if (r.kind) cnt[r.kind] = (cnt[r.kind] || 0) + 1;
    });
    const old = el.querySelector('.ltw'),
      st = el.querySelector('.ltb')?.scrollTop || 0;
    const html = `<div class="ltw"><div class="nav"><button class="nbtn l" id="ltX" aria-label="とじる">${IC.close}</button><span class="t">デイリーレター</span><button class="nbtn r" id="ltM" aria-label="そのほかの操作">${IC.more}</button></div>
    <div class="ltb"><div class="ltl ltpaper">${letterIn(x, !x.bits && x.photo && src(x.photo))}</div>
    <div class="ltr" role="group" aria-label="リアクション">${Object.entries(RX)
      .map(
        ([k, v]) =>
          `<button data-rk="${k}" aria-pressed="${mine?.kind === k}" class="${mine?.kind === k ? 'on' : ''}">${v}${cnt[k] ? `<i>${cnt[k]}</i>` : ''}</button>`
      )
      .join('')}</div>
    ${th.reactions.length ? `<div class="ltx">${th.reactions.map((r, i) => `<button data-rv="${i}"><span class="ltxi${r.photo && src(r.photo) ? ' ph' : ''}">${r.photo && src(r.photo) ? `<img src="${esc(src(r.photo))}" alt="自撮り">` : ltAv(r.user_id, r.name, r.photo_av) + `<i>${r.kind ? RX[r.kind] || '' : ''}</i>`}</span><small>${esc(r.user_id === me ? 'あなた' : r.name)}</small></button>`).join('')}</div>` : ''}
    ${
      !loaded
        ? ''
        : thBad
          ? RETRY
          : `<div class="sec lts">${IC.talk}コメント${th.comments.length ? ` ${th.comments.length}` : ''}</div>
    ${th.comments.length ? th.comments.map(c => `<div class="ltc">${ltAv(c.user_id, c.name, c.photo_av)}<div><b>${esc(c.user_id === me ? 'あなた' : c.name)}</b><small>${when(Date.parse(c.at))}</small><p>${esc(c.body)}</p></div>${c.user_id === me ? `<button class="linkbtn ltd" data-cd="${esc(c.id)}">消す</button>` : `<button class="nbtn lmo" data-cm="${esc(c.id)}" aria-label="${esc(c.name)}さんのコメントのそのほかの操作">${IC.more}</button>`}</div>`).join('') : '<p class="empty" style="padding:8px 0">まだコメントはありません</p>'}`
    }
    </div><div class="ltf">${ltAv(me, myProf().name, myProf().photo)}<input id="ltIn" maxlength="200" placeholder="コメントを書く" aria-label="コメント" enterkeyhint="send"><button class="btn" id="ltS">送る</button></div></div>`;
    // 描き直すのは、紙より下のリアクションとコメントだけ。入力らんは作り直さない（打っている途中で切れないように。2026-12-24 総点検83）
    if (!old) el.insertAdjacentHTML('beforeend', html);
    else {
      const t = document.createElement('template');
      t.innerHTML = html;
      const nb = t.content.querySelector('.ltb'),
        ob = old.querySelector('.ltb');
      [...ob.children].forEach(e => e.classList.contains('ltl') || e.remove());
      [...nb.children].forEach(e => e.classList.contains('ltl') || ob.append(e));
      ob.scrollTop = st;
      old.querySelector('.ltf .ltca').replaceWith(t.content.querySelector('.ltf .ltca'));
    }
    const inp = el.querySelector('#ltIn');
    el.querySelectorAll('[data-re]').forEach(
      b =>
        (b.onclick = () => {
          b.disabled = true;
          load();
        })
    );
    el.querySelector('#ltX').onclick = close;
    // 名前やアイコンを押すと、その人のプロフィール
    const who = (b, uid, o) => {
      if (!b || uid === me) return;
      b.classList.add('who');
      b.setAttribute('role', 'button');
      b.tabIndex = 0;
      b.onclick = () => openPerson(uid, { ...o, from: b.querySelector('.ltca') || b });
      b.onkeydown = e => {
        if (e.key === 'Enter') b.onclick();
      };
    };
    who(el.querySelector('.ltl .lph'), x.author, { name: x.name, photo: x.photo_av });
    el.querySelectorAll('.ltc').forEach((r, i) => {
      const c = th.comments[i],
        o = { name: c.name, photo: c.photo_av };
      who(r.querySelector('.ltca'), c.user_id, o);
      const n = r.querySelector('b');
      who(n, c.user_id, o);
      if (c.user_id !== me) n.onclick = () => r.querySelector('.ltca').onclick();
    });
    el.querySelectorAll('[data-rk]').forEach(
      b =>
        (b.onclick = () =>
          !(mine?.kind !== b.dataset.rk && stopped()) &&
          guardLite(async () => {
            if (rkOn) return;
            rkOn = true;
            const k = b.dataset.rk,
              on = mine?.kind !== k;
            let s = null;
            try {
              if (on && !RM && window.LFX) s = LFX.stamp(el.querySelector('.ltl'), b, k, RX[k]);
              await Promise.all([rpc('daily_react', { p_post: x.id, p_kind: on ? k : null }), s?.hit]);
              changed = true;
              await load();
            } catch (e) {
              s?.undo();
              throw e;
            } finally {
              rkOn = false;
            }
          }))
    );
    // 自分のリアクションは、便せんにハンコとして残る（2026-12-24）
    const pl = el.querySelector('.ltl'),
      mk = [...pl.querySelectorAll('.rkm')].pop();
    if (mine?.kind !== mk?.dataset.k && window.LFX) {
      if (mk) RM ? mk.remove() : LFX.lift(mk);
      if (mine?.kind) {
        const m = LFX.mark(mine.kind, RX[mine.kind]);
        pl.append(m);
        if (!RM) fade(m, 0, 0.93);
      }
    }
    el.querySelectorAll('[data-rv]').forEach(
      b =>
        (b.onclick = () => {
          const r = th.reactions[+b.dataset.rv];
          if (r.user_id !== me && !(r.photo && src(r.photo))) {
            openPerson(r.user_id, { name: r.name, photo: r.photo_av, from: b.querySelector('.ltca') });
            return;
          }
          ltView(th.reactions[+b.dataset.rv], async () => {
            await rpc('daily_react', { p_post: x.id, p_kind: null });
            changed = true;
            await load();
          });
        })
    );
    const del = id =>
      guardLite(async () => {
        if (!(await ask('このコメントを消しますか？', '消す'))) return;
        await rpc('daily_comment_delete', { p_id: id });
        changed = true;
        await load();
      });
    el.querySelectorAll('[data-cd]').forEach(b => (b.onclick = () => del(b.dataset.cd)));
    el.querySelectorAll('[data-cm]').forEach(
      b =>
        (b.onclick = () =>
          sheet([
            { label: '通報', go: () => reportLetter(x.id, b.dataset.cm) },
            ...(x.mine ? [{ label: '消す', red: true, go: () => del(b.dataset.cm) }] : [])
          ]))
    );
    el.querySelector('#ltM').onclick = () =>
      sheet([
        x.mine
          ? {
              label: '消す',
              red: true,
              go: () =>
                deleteLetter(x, () => {
                  changed = false;
                  el._open = 0;
                  close();
                  if (view === 'home') openHome();
                })
            }
          : { label: '通報', go: () => reportLetter(x.id) }
      ]);
    const send = () =>
      !stopped() &&
      guardLite(async () => {
        const v = inp.value.trim();
        if (!v) return;
        const same = c => c.filter(k => k.user_id === me && k.body === v).length,
          n0 = same(th.comments);
        await sure(
          'dc:' + x.id + v,
          () => say('daily_comment', { p_post: x.id, p_body: v }),
          async () => same((await rpc('daily_thread', { p_post: x.id })).comments || []) > n0
        );
        inp.value = '';
        changed = true;
        await load();
        const b = el.querySelector('.ltb');
        b && (b.scrollTop = b.scrollHeight);
      }, el.querySelector('#ltS'));
    el.querySelector('#ltS').onclick = send;
    inp.onkeydown = e => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        send();
      }
    };
  };
  let got = false;
  const tx = e => e.textContent.replace(/\u200b/g, '');
  /* 文節の改行で入る見えない字は、くらべるときに外す */ const load = async () => {
    try {
      th = (await rpc('daily_thread', { p_post: x.id })) || th;
      await sign(
        [...th.comments, ...th.reactions].flatMap(c => [c.photo_av, c.photo]).concat(x.photo_av, myProf().photo)
      );
      got = true;
      thBad = false;
    } catch (e) {
      if (got) tell(e);
      else thBad = true;
    }
    await opened;
    if (el._bye) return;
    const f0 = first;
    loaded = true;
    const had = new Set([...el.querySelectorAll('.ltc,.ltx>button')].map(tx)),
      k0 = el.querySelector('.ltr .on')?.dataset.rk;
    draw();
    arrive([...el.querySelectorAll('.ltc,.ltx>button')].filter(e => !had.has(tx(e))));
    const on = el.querySelector('.ltr .on');
    if (f0) {
      first = false;
      arrive(el.querySelectorAll('.lts,.ltb>.empty'));
    } else if (on && on.dataset.rk !== k0 && !RM && !window.LFX)
      on.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.16)', offset: 0.4 }, { transform: 'scale(1)' }], {
        duration: 320,
        easing: 'ease-out'
      });
  };
  draw();
  el.querySelectorAll('.tk .duo').forEach(f => (f.onclick = () => el._open && !el.matches('.pl') && viewPhoto(f)));
  // 何枚かあるときは、つづきを書く行のある、いちばんうしろの1枚を出す
  const fitL = last => x.bits && fitBits(el.querySelector('.ltl'), FH, last || !!el.querySelector('#psB'));
  const FH = el.querySelector('.ltb').clientHeight - 58 - 62 - 80 - 22;
  fitL();
  psSee(x);
  // つづき：便せんのつづきに書く。書いているあいだは、下のらんが「添える」だけになる
  const psRow = () => {
    const t = el.querySelector('#psB'),
      pl = el.querySelector('.ltl'),
      f = el.querySelector('.ltf');
    pl.querySelectorAll('.bts .bt.ps').forEach(r => {
      if (!x.mine) return;
      const b = x.bits[+r.dataset.k];
      r.setAttribute('role', 'button');
      r.tabIndex = 0;
      r.onclick = () =>
        Date.now() - (pl._sk || 0) > 400 &&
        sheet([
          {
            label: `${b.at}の分を消す`,
            red: true,
            go: () => guardLite(() => psTurn(() => rpc('drop_more', { p_id: b.id })))
          }
        ]);
      r.onkeydown = e => {
        if (e.key === 'Enter') r.onclick();
      };
    });
    if (!t) {
      // 5回書いたら、書く行はなくなり、下のらんはコメントに戻る
      pl.onclick = null;
      if (el.classList.contains('psw')) {
        el.classList.remove('psw');
        if (!RM) [...f.children].filter(e => e.id !== 'psS').forEach(e => fade(e, 0, 1, { duration: 180 }));
      }
      return;
    }
    let b = f.querySelector('#psS');
    if (!b) {
      b = document.createElement('button');
      b.id = 'psS';
      b.className = 'btn';
      b.textContent = '添える';
      f.append(b);
    }
    const on = () => {
      const w = document.activeElement === t || !!t.value.trim();
      if (w !== el.classList.contains('psw')) {
        el.classList.toggle('psw', w);
        if (!RM) (w ? [b] : [...f.children].filter(e => e !== b)).forEach(e => fade(e, 0, 1, { duration: 180 }));
      }
      b.disabled = !t.value.trim();
    };
    const send = () =>
      !stopped() &&
      guardLite(async () => {
        const v = t.value.trim();
        if (!v) return;
        if (!psOpen(x)) throw '0時をすぎました。つづきは、今日の手紙に書けます';
        const n = psN(x),
          k = 'ps:' + x.id + n + v;
        await psTurn(
          () =>
            sure(
              k,
              () => say('add_more', { p_post: x.id, p_body: v, p_tz: myTz || null }),
              async () => {
                const y = [{ ...x }];
                await withBits(y);
                return psN(y[0]) > n;
              }
            ),
          true
        );
      }, b);
    t.onfocus = () => {
      if (!t.value) t.closest('.bt').querySelector('time').textContent = hm(new Date());
      on();
    };
    t.onblur = on;
    t.oninput = () => {
      t.value = t.value.replace(/\n/g, '');
      fitL();
      on();
    };
    t.onkeydown = e => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        send();
      }
    };
    b.onpointerdown = e => e.preventDefault();
    b.onclick = send;
    pl.onclick = e => {
      if (!e.target.closest('.bt,.lph,.tk,.shn,textarea') && Date.now() - (pl._sk || 0) > 400) t.focus();
    };
    on();
  };
  // 書き足す・消す：紙の高さと行の場所を、今の所から次の所へなめらかに動かす
  const psTurn = async (f, add) => {
    await f();
    await withBits([x]);
    if (!el.isConnected) return;
    psSee(x);
    changed = true;
    const pl = el.querySelector('.ltl'),
      pt = pl.querySelector('.lpt'),
      h0 = pl.offsetHeight,
      f0 = parseFloat(pt.style.getPropertyValue('--fs')),
      rows = () => [...pt.querySelectorAll('.bt')],
      y0 = Object.fromEntries(
        rows()
          .filter(r => !r.hidden)
          .map(r => [
            r.dataset.k ?? (add ? psN(x) + 'n' : 'now'),
            r.offsetTop + r.parentElement.offsetTop * !!r.closest('.bts')
          ])
      );
    const at0 = pt.querySelector('.now')?.offsetTop;
    pt.querySelector('.bts').remove();
    pt.querySelector('.now')?.remove();
    pt.insertAdjacentHTML('beforeend', bitRows(x.bits) + (psOpen(x) ? psNow() : ''));
    fitL(true);
    psRow();
    if (RM) return;
    const o = { duration: 420, easing: EASE, fill: 'backwards' },
      h1 = pl.offsetHeight,
      f1 = parseFloat(pt.style.getPropertyValue('--fs')),
      L = rows(),
      last = add ? L.filter(r => !r.matches('.now')).pop() : null;
    if (h0 !== h1) pl.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], o);
    L.filter(r => !r.hidden).forEach(r => {
      const a = r === last ? at0 : r.matches('.now') ? (add ? null : y0.now) : y0[r.dataset.k];
      if (a == null) return;
      const d = a - r.offsetTop,
        z = f0 / f1;
      if (Math.abs(d) > 0.5 || z !== 1) {
        r.style.transformOrigin = '0 0';
        r.animate([{ transform: `translateY(${d}px) scale(${z})` }, { transform: 'none' }], o);
      }
    });
    if (last) {
      // 下書きの色の字が、書いた順にインクになる
      ink(last.querySelector('p'));
      const w = pt.querySelector('.now');
      if (w) fade(w, 0, 1, { duration: 420, delay: 520 });
    }
  };
  psRow();
  // 押したカードが、そのまま手紙の紙に広がる。閉じるときは同じカードに戻る（2026-12-23）
  const opened = (
    !RM && card && card.isConnected ? letterMorph(el, card, true) : fade(el, 0, 1).finished.catch(() => {})
  ).then(() => {
    el._open = 1;
  });
  if (el.querySelector('.bts.only')) {
    el.classList.add('pl');
    await opened;
    await playBits(el, x);
  }
  await load();
}
// 下書きのうすい字が、書いた順に濃いインクになる
function ink(p) {
  const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT),
    N = [];
  let n,
    i = 0;
  while ((n = w.nextNode())) N.push(n);
  const len = N.reduce((a, b) => a + b.data.length, 0),
    st = Math.min(34, 900 / len);
  N.forEach(n => {
    const f = document.createElement('span');
    for (const c of n.data) {
      const s = document.createElement('span');
      s.textContent = c;
      s.animate([{ opacity: 0.45 }, { opacity: 1 }], {
        duration: 260,
        delay: i++ * st,
        fill: 'backwards',
        easing: 'ease-out'
      });
      f.append(s);
    }
    n.replaceWith(f);
  });
}
// 朝からの断片が、1つずつ便せんにのって、1通の手紙になる
async function playBits(el, x) {
  const pl = el.querySelector('.ltl'),
    B = pl.querySelector('.bts'),
    W = pl.getBoundingClientRect();
  phrase(pl);
  B.classList.remove('only');
  const A = [],
    an = (e, k, o) => {
      const a = e.animate(k, { fill: 'both', ...o });
      A.push(a);
      return a;
    };
  let t = 250,
    gi = 0;
  const GS = [...pl.querySelectorAll('.tk .duo')],
    G = [],
    LHp = parseFloat(getComputedStyle(B.querySelector('p')).lineHeight);
  [...B.children].forEach((r, i) => {
    const g = x.bits[i].p ? GS[gi++] : null;
    if (r.hidden) return; // 2枚目からは、めくって読む
    const p = r.querySelector('p'),
      chars = [],
      w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT),
      N = [];
    let n;
    while ((n = w.nextNode())) N.push(n);
    N.forEach(n => {
      const f = document.createDocumentFragment();
      for (const c of n.data) {
        if (c === '\u200b') {
          f.append(c);
          continue;
        }
        const s = document.createElement('span');
        s.textContent = c;
        f.append(s);
        chars.push(s);
      }
      n.replaceWith(f);
    });
    const st = Math.min(48, 1900 / (chars.length || 1));
    chars.forEach((s, j) =>
      an(s, [{ opacity: 0 }, { opacity: 1 }], { duration: 170, delay: t + j * st, easing: 'ease-out' })
    );
    const tw = chars.length * st + 170;
    if (g) {
      // 大きい写真が文の下に来て、小さくなりながら紙の上へ出て、うしろにすべりこむ
      const w = g.offsetWidth,
        h = g.offsetHeight,
        gx = g.offsetLeft,
        gy = g.offsetTop,
        M = new DOMMatrix(getComputedStyle(g).transform),
        rot = (Math.atan2(M.b, M.a) * 180) / Math.PI,
        bw = 246,
        k = bw / w,
        bh = h * k,
        V = el.querySelector('.ltf').getBoundingClientRect().top - 14 - W.top,
        pr = p.getBoundingClientRect();
      let y = pr.top - W.top + Math.round(textH(p) / LHp) * LHp + 10;
      if (y + bh > V) y = Math.max(-50, pr.top - W.top - bh - 8);
      const z = g.cloneNode(true);
      z.style.cssText = `position:absolute;z-index:${60 + i};left:${gx}px;top:${gy}px;right:auto;width:${w}px;height:${h}px;margin:0;visibility:hidden`;
      pl.append(z);
      G.push(z);
      const lift = h + gy + 5,
        dx = W.width / 2 - (gx + w / 2),
        dy = y + bh / 2 - (gy + h / 2),
        D = 560,
        hold = Math.max(950, tw - 300),
        S = 640,
        all = D + hold + S,
        a = t + 120,
        T = (x, y, r, s) => `translate(${x}px,${y}px) rotate(${r}deg) scale(${s})`;
      an(
        z,
        [
          { transform: T(dx + W.width, dy + 30, 7, k), offset: 0, easing: 'cubic-bezier(.16,.8,.24,1)' },
          { transform: T(dx, dy, 0, k), offset: D / all, easing: 'linear' },
          { transform: T(dx, dy, 0, k), offset: (D + hold) / all, easing: 'cubic-bezier(.5,0,.25,1)' },
          { transform: T(0, -lift, rot, 1), offset: 1 }
        ],
        { duration: all, delay: a }
      );
      an(z, [{ visibility: 'visible' }, { visibility: 'visible' }], { duration: all, delay: a, fill: 'none' });
      an(
        z,
        [
          { boxShadow: '0 4px 10px rgba(30,15,5,.3)' },
          { boxShadow: '0 4px 10px rgba(30,15,5,.3)', offset: (D + hold) / all },
          { boxShadow: '0 0 0 .5px #0006' }
        ],
        { duration: all, delay: a }
      );
      an(
        g,
        [
          { transform: T(0, -lift, rot, 1), visibility: 'visible' },
          { transform: T(0, 0, rot, 1), visibility: 'visible' }
        ],
        { duration: 420, delay: a + all, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'forwards' }
      );
      t = a + all - 120;
    } else t += Math.max(tw, 700) + 350;
  });
  const end = t + 200;
  let done;
  const fin = new Promise(r => (done = r));
  pl.onclick = () => A.forEach(a => a.finish());
  Promise.all(A.map(a => a.finished)).then(done, done);
  await fin;
  pl.onclick = null;
  GS.forEach(e => (e.style.visibility = ''));
  A.forEach(a => a.cancel());
  G.forEach(e => e.remove());
  pl.style.zIndex = '';
  el.classList.remove('pl');
  ls.set('ltPlay', [...ls.get('ltPlay', []), x.id].slice(-200));
}
const textH = e => {
  const r = document.createRange();
  r.selectNodeContents(e);
  return r.getBoundingClientRect().height;
};
// 手紙を開く・閉じる：カードがそのまま広がって紙になる。形（場所・大きさ・角の丸み）は外側の1枚だけで決め、中身はその中で入れかわる（2026-12-23）
async function letterMorph(el, card, open) {
  phrase(el);
  const p = el.querySelector('.ltl');
  if (open) el.querySelector('.ltb').scrollTop = 0;
  const px = devicePixelRatio || 1,
    sn = e => {
      const r = e.getBoundingClientRect(),
        f = v => Math.round(v * px) / px;
      return { left: f(r.left), top: f(r.top), width: r.width, height: r.height, bottom: r.bottom };
    }; // 止まっているときの場所は画面の点にそろうので、動きの両はしもそろえる
  const A = sn(card),
    B = sn(p),
    D = open ? 600 : 520,
    N = 36,
    mj = u => u * u * u * (10 - 15 * u + 6 * u * u),
    mix = (a, b, q) => a + (b - a) * q;
  const w = document.createElement('div'),
    F = document.createElement('div');
  w.className = 'tng cgw';
  w.inert = true;
  w.setAttribute('aria-hidden', 'true');
  F.className = 'lfly ltpaper';
  w.append(F);
  const FH = Math.max(B.height, A.height);
  Object.assign(F.style, { width: B.width + 'px', height: FH + 'px' });
  const back = p.cloneNode(true),
    c = card.cloneNode(true);
  c.removeAttribute('data-lt');
  c.removeAttribute('tabindex');
  c.classList.add('cg');
  back.style.height = B.height + 'px';
  Object.assign(c.style, { width: A.width + 'px', height: A.height + 'px' });
  F.append(back, c);
  el.append(w);
  const L = [],
    go = (e, f) =>
      e &&
      L.push(
        e.animate(
          Array.from({ length: N + 1 }, (_, i) => f(open ? i / N : 1 - i / N)),
          { duration: D, fill: 'both', easing: 'linear' }
        )
      ),
    seg = (u, a, b) => Math.min(1, Math.max(0, (u - a) / (b - a))),
    fd = (a, b, x, y) => u => ({ opacity: x + (y - x) * seg(u, a, b) });
  // 紙は引きのばさず、ふちだけが広がる。だから角の丸みも文字も、途中でゆがまない
  go(F, u => {
    const q = mj(u);
    return {
      transform: `translate(${mix(A.left, B.left, q)}px,${mix(A.top, B.top, q)}px)`,
      clipPath: `inset(0px ${(B.width - A.width) * (1 - q)}px ${FH - mix(A.height, B.height, q)}px 0px round 6px)`
    };
  });
  // 紙が長い・スクロールしてあるとき、題名や入力らんの上に急にかぶさらないように、見えている枠もいっしょに広げる・せばめる
  const V = el.querySelector('.ltb').getBoundingClientRect();
  if (B.top < V.top || B.bottom > V.bottom)
    go(w, u => ({ clipPath: `inset(${V.top * mj(u)}px 0px ${(innerHeight - V.bottom) * mj(u)}px 0px)` }));
  const f0 = F.getBoundingClientRect(),
    at = e => {
      const r = e.getBoundingClientRect();
      return { x: r.left - f0.left, y: r.top - f0.top, w: r.width, h: r.height };
    },
    q1 = k => [c.querySelector(k), back.querySelector(k)];
  const move = (e, a, b, kx, ky = kx) =>
    go(e, u => {
      const q = mj(u);
      return {
        transform: `translate(${(a.x - b.x) * (1 - q)}px,${(a.y - b.y) * (1 - q)}px) scale(${mix(kx, 1, q)},${mix(ky, 1, q)})`
      };
    });
  // アイコン・名前・時刻・罫線・折り目は、それぞれ同じ1つの物として、カードの場所から紙の場所へ動く
  for (const k of ['.ltca', '.lph b', '.lph small']) {
    const [m, n] = q1(k),
      a = at(m),
      b = at(n);
    move(n, a, b, a.h / b.h);
    if (k === '.lph b' && m.scrollWidth > m.clientWidth + 1) {
      go(n, fd(0.3, 0.6, 0, 1));
      go(m, fd(0, 0.4, 1, 0));
    } else m.style.visibility = 'hidden';
  }
  for (const k of ['.lpr', '.lpc']) {
    const [m, n] = q1(k),
      a = at(m),
      b = at(n);
    move(
      n,
      a,
      b,
      a.w / b.w,
      k === '.lpr'
        ? parseFloat(getComputedStyle(m).backgroundSize.split(' ')[1]) /
            parseFloat(getComputedStyle(n).backgroundSize.split(' ')[1])
        : a.h / b.h
    );
    m.style.visibility = 'hidden';
  }
  const [i0, i1] = q1('.lpp');
  if (i0 && i1) {
    const a = at(i0),
      b = at(i1),
      z0 = a.w / b.w;
    i0.style.visibility = 'hidden';
    go(i1, u => {
      const q = mj(u),
        z = mix(z0, 1, q),
        cut = Math.max(0, (b.h - mix(a.h, b.h, q) / z) / 2);
      return {
        transform: `translate(${(a.x - b.x) * (1 - q)}px,${mix(a.y, b.y, q) - b.y - cut * z}px) scale(${z})`,
        clipPath: `inset(${cut}px 0px round ${3 / z}px)`
      };
    });
  }
  const R0 = [...c.querySelectorAll('.bt')],
    R1 = [...back.querySelectorAll('.bt')];
  R1.forEach(r => {
    const o = R0.find(e => e.dataset.k === r.dataset.k),
      T1 = r.querySelector('time'),
      P1 = r.querySelector('p,textarea');
    if (r.hidden) return;
    const vis =
      o &&
      o.getBoundingClientRect().bottom <=
        c.querySelector('.lpt').getBoundingClientRect().bottom - (c.matches('.ft') ? 20 : 0) + 1;
    if (!vis) {
      [T1, P1].forEach(e => go(e, fd(0.55, 0.95, 0, +getComputedStyle(e).opacity)));
      return;
    }
    const T0 = o.querySelector('time'),
      P0 = o.querySelector('p');
    const a = at(T0),
      b = at(T1);
    move(T1, a, b, a.h / b.h);
    T0.style.visibility = 'hidden';
    if (r.parentElement.matches('.only')) return;
    {
      const a = at(P0),
        b = at(P1),
        k = parseFloat(getComputedStyle(P0).fontSize) / parseFloat(getComputedStyle(P1).fontSize),
        dy = (24 - 30 * k) / 2;
      go(P1, u => {
        const q = mj(u);
        return {
          transform: `translate(${(a.x - b.x) * (1 - q)}px,${(a.y + dy - b.y) * (1 - q)}px) scale(${mix(k, 1, q)})`,
          opacity: seg(u, 0.4, 0.8)
        };
      });
      go(P0, u => {
        const q = mj(u);
        return {
          transform: `translate(${(b.x - a.x) * q}px,${(b.y - a.y - dy) * q}px) scale(${mix(1, 1 / k, q)})`,
          opacity: 1 - seg(u, 0.1, 0.5)
        };
      });
    }
  });
  c.querySelectorAll('.bt').forEach((o, i) => {
    if (i >= 0 && o.querySelector('time').style.visibility !== 'hidden') o.style.visibility = 'hidden';
  });
  // 文は、1行目の頭がずっと同じ場所にいるまま、行が長くなる。2行目からは、消えてから書きなおされる
  const [t0, t1] = q1('.lpt > p'),
    fc = e => {
      const t = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = t.nextNode()))
        if (n.data.trim()) {
          const i = n.data.search(/\S/),
            r = document.createRange();
          r.setStart(n, i);
          r.setEnd(n, i + 1);
          return at(r);
        }
    };
  const a = t0 && fc(t0),
    b = t1 && fc(t1);
  if (a && b) {
    const fs = e => parseFloat(getComputedStyle(e).fontSize),
      k = fs(t0) / fs(t1),
      o0 = at(t0),
      o1 = at(t1),
      rest = t0.cloneNode(true),
      row = parseFloat(getComputedStyle(t0).lineHeight);
    Object.assign(rest.style, { position: 'absolute', left: 0, top: 0, width: '100%' });
    t0.after(rest);
    const one = o0.h < row * 1.5 && t0.scrollHeight > o0.h + 4;
    t0.style.clipPath = `inset(0px 0px ${Math.max(0, o0.h - row)}px 0px)`;
    rest.style.clipPath = `inset(${row}px 0px 0px 0px)`;
    if (one) {
      t0.style.display = 'block';
      t0.style.height = row + 'px';
      let x = 0;
      const t = document.createTreeWalker(t0, NodeFilter.SHOW_TEXT),
        g = document.createRange();
      let n;
      while ((n = t.nextNode()))
        for (let i = 0; i < n.data.length; i++) {
          g.setStart(n, i);
          g.setEnd(n, i + 1);
          const z = at(g);
          if (z.y < a.y + row / 2) x = Math.max(x, z.x + z.w);
        }
      rest.style.clipPath = `inset(0px 0px 0px ${Math.max(0, x - o0.x)}px)`;
    } // 1行だけのときは「…」だけを先に消す

    const tr = (o, z, s) => {
      const x = (z === a ? a : b).x - o.x,
        y = (z === a ? a : b).y - o.y;
      return u => {
        const q = mj(u),
          e = s(q);
        return `translate(${mix(a.x, b.x, q) - o.x - x * e}px,${mix(a.y, b.y, q) - o.y - y * e}px) scale(${e})`;
      };
    };
    const m0 = tr(o0, a, q => mix(1, 1 / k, q)),
      m1 = tr(o1, b, q => mix(k, 1, q));
    go(t0, u => ({ transform: m0(u), opacity: 1 - seg(u, 0.84, 0.9) }));
    go(rest, u => ({ transform: m0(u), opacity: 1 - seg(u, 0.02, 0.3) }));
    go(t1, u => ({
      transform: m1(u),
      opacity: seg(u, 0.5, 0.84),
      clipPath: `inset(0px ${(B.width - A.width) * (1 - mj(u))}px 0px 0px)`
    }));
  }
  go(c.querySelector('.lpf'), fd(0, 0.28, 1, 0));
  go(back.querySelector('.rkm'), fd(0.5, 0.9, 0, 0.93));
  const k = document.createElement('i');
  k.className = 'lfk';
  el.prepend(k);
  el.style.background = 'none';
  go(k, fd(0, 0.6, 0, 1));
  el.querySelectorAll('.ltw>.nav,.ltf,.ltb>:not(.ltl)').forEach(e => go(e, fd(0.55, 1, 0, 1)));
  card.style.visibility = p.style.visibility = 'hidden';
  await Promise.race([Promise.all(L.map(x => x.finished)).catch(() => {}), wait(D + 400)]);
  L.forEach(x => {
    try {
      x.finish();
    } catch (e) {}
  });
  card.style.visibility = '';
  if (open) {
    p.querySelector('.tk')?.animate([{ transform: 'translateY(92px)' }, { transform: 'none' }], {
      duration: 380,
      delay: 60,
      easing: EASE,
      fill: 'backwards'
    });
    p.style.visibility = '';
    el.style.background = '';
  }
  // 1px未満のずれも見えないよう、本物の紙に重ねたまま消す
  await Promise.race([
    w.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'both' }).finished.catch(() => {}),
    wait(300)
  ]);
  if (open) {
    L.forEach(x => x.cancel());
    w.remove();
    k.remove();
  }
}
// リアクションを大きく見る。自分の分はここで取り消せる（2026-12-22）
function ltView(r, del) {
  $('#rxs')?.remove();
  const o = document.createElement('div');
  o.id = 'rxs';
  o.className = 'top';
  const my = r.user_id === me,
    u = r.photo && src(r.photo);
  o.innerHTML = `<div class="sh" role="dialog" aria-label="リアクション"><i class="grab"></i><div class="bigc${u ? ' ph' : ''}">${u ? `<img src="${esc(u)}" alt="自撮り" draggable="false">` : `<span class="em">${RX[r.kind] || ''}</span>`}</div>${my ? '<b class="nm">あなた</b>' : `<button class="nm who">${esc(r.name)}</button>`}<span class="tm">${r.at ? esc(dt(Date.parse(r.at))) : ''}</span>${my ? '<button class="linkb" style="color:var(--red)">取り消す</button>' : ''}</div>`;
  const close = () => bye(o);
  layer(o, close);
  document.body.appendChild(o);
  o.onclick = close;
  pull(o, '.sh', close);
  o.querySelector('.sh').onclick = e => e.stopPropagation();
  const w = o.querySelector('.who');
  if (w)
    w.onclick = () => {
      close();
      openPerson(r.user_id, { name: r.name, photo: r.photo_av });
    };
  const b = o.querySelector('.linkb');
  if (b)
    b.onclick = () =>
      guardLite(async () => {
        await del();
        close();
      }, b);
}
const CAM =
  '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.2"/></svg>';
const SEAL_H = 18; // この時から封ができる
let bitKeep = null, // いま書いている一言をためる。書く画面をはなれるときに呼ぶ
  bitGo = null; // ためている途中の仕事
document.addEventListener('visibilitychange', () => {
  if (document.hidden && view === 'today' && bitKeep) bitKeep().catch(() => {});
});
async function openToday() {
  if (!approved) {
    location.replace('#start');
    tell('先に、合言葉でノートに参加してください');
    return;
  }
  loadFx3d().catch(() => {});
  const go = paperGo;
  paperGo = null;
  view = 'today';
  // もう書いてあれば手紙の画面へ。便せんを押して来たときは待たずに出し、確かめるのは後ろで
  const wrote = async () => {
    try {
      const L = (await rpc('tonight', { p_tz: myTz || null })) || [];
      if (view !== 'today' || $('.tdw.sealing')) return true;
      if (L.some(x => x.mine)) {
        homeC = null;
        location.replace('#home');
        tell(
          isOpen()
            ? '今日のデイリーレターは、もうひらいています'
            : `今日のデイリーレターは書きました。${openH()}:00にひらきます`
        );
        return true;
      }
    } catch (e) {}
    return view !== 'today';
  };
  if (!go && (await wrote())) return;
  stopSubs();
  const dlOf = () => {
      const n = new Date();
      return `${n.getMonth() + 1}月${n.getDate()}日`;
    },
    late = isOpen,
    // 封ができるのは18時から。それまでは「のこす」だけを出す（2026-12-25 ユーザー決定）
    eve = () => late() || new Date().getHours() >= SEAL_H,
    noteOf = () => {
      if (late()) return '封をすると、すぐに友だちにひらきます。';
      const n = 3 - bitsOf().filter(b => b.p).length;
      return `${n > 0 ? `写真は、今日あと${n}枚。` : ''}${openH()}:00に、1通の手紙になります。`;
    };
  let dl = dlOf(),
    dk = 'tdraft-' + ymd(),
    cur = null, // いま書いている行の断片（自動でためた分）。「のこす」を押すと、紙の行になる
    blob = null, // とったばかりで、まだ送っていない写真
    path = null, // いまの断片の写真
    busy = null,
    idle = 0;
  const text = () => ($('#tdB') ? $('#tdB').value.trim() : ''),
    past = () => bitsOf().filter(b => b !== cur), // 紙にのこっている行
    put = (i, t, p) => say('keep_bit', { p_id: i || null, p_body: t, p_photo: p, p_tz: myTz || null }),
    fresh = () => {
      cur = blob = path = null;
    };
  // いまの行をためる
  const save = async (t, d) => {
    if (blob && !path) {
      const b = blob,
        u = await upload('daily/' + me, b);
      if (blob === b) path = u;
      else dropPhoto(u);
    }
    if (cur && cur.t === t && (cur.p || null) === path) return;
    if (!cur && !t && !path) return;
    const old = cur?.p,
      i = await put(cur?.id, t, path);
    if (old && old !== path) dropPhoto(old);
    if (ls.get(d, '').trim() === t) ls.set(d, '');
    blob = null;
    await loadBits();
    cur = bitsOf().find(b => b.id === i) || null;
    path = cur?.p || null;
  };
  // force=開封の時刻をすぎていてもためる（封をするとき）。leave=手紙の画面へもどるとき。送り終わるのを待たずに、小さい便せんにも出しておく
  const keep = async ({ force, leave } = {}) => {
    clearTimeout(idle);
    if (late() && !force) return;
    const t = text(),
      d = dk;
    if (leave && (t || path || blob)) {
      if (blob) urls.now = snap();
      const b = { id: cur?.id, at: cur?.at || hm(new Date()), t, p: blob ? 'now' : path };
      myBits = { d: ymd(), L: [...past(), b] };
    } else if (leave && cur) myBits = { d: ymd(), L: past() };
    while (busy) await busy.catch(() => {});
    busy = bitGo = save(t, d);
    try {
      await busy;
    } finally {
      busy = null;
    }
  };
  // 書いているあいだに0時や開封の時刻をまたいだら、紙の日づけ・下書き・下の一言を今に合わせる（届くのは封をした日の手紙。2026-12-24 総点検70）
  let was = late();
  const today = () => {
    const c = $('#tdCard');
    if (view !== 'today' || !c || $('.tdw.sealing')) return;
    const k = 'tdraft-' + ymd(),
      n = new Date(),
      t = $('#tdB');
    if (k !== dk) {
      ls.set(k, text());
      ls.set(dk, '');
      dk = k;
      dl = dlOf();
      fresh();
      draw();
    }
    // 開封の少し前に、書きかけもためておく。時刻になったら、手紙になっているか確かめる
    if (n.getHours() === openH() - 1 && n.getMinutes() === 59 && n.getSeconds() >= 40) keep().catch(() => {});
    if (late() && !was) wrote();
    was = late();
    if ((eve() !== !!$('#tdS') || (late() && $('#tdK'))) && !busy && document.activeElement !== t) draw();
    else if (!cur && t) $('.bt.now time').textContent = hm(n);
    const p = $('.tdnote'),
      m = noteOf();
    if (p.dataset.t !== m) {
      p.dataset.t = m;
      p.textContent = m;
      phrase(p);
    }
  };
  clearInterval(window._tdI);
  window._tdI = setInterval(() => (view === 'today' ? today() : clearInterval(window._tdI)), 2000);
  bitKeep = keep;
  let LHt = 0; // 紙の、書けるところの高さ
  const snap = () => (blob ? blob.u || (blob.u = URL.createObjectURL(blob)) : path && src(path)),
    fit = () => $('#tdCard') && fitBits($('#tdCard'), LHt, true);
  const draw = () => {
    const v = $('#tdB')?.value || ls.get(dk, '') || cur?.t || '',
      L = past(),
      seal = eve(),
      ph = L.filter(b => b.p),
      now = snap(),
      slot =
        !now && ph.length > 2
          ? ''
          : now
            ? `<figure class="duo" id="tdP" style="--i:0"><img class="bk" src="${esc(now)}" alt="いまの写真"></figure>`
            : `<button class="duo slot" id="tdP" style="--i:0" aria-label="写真をとる">${CAM}</button>`;
    const LW = Math.round(Math.min(innerWidth - 48, (innerHeight - 290) / 1.32, 340)),
      LH = Math.round(LW * 1.32);
    app.innerHTML = `<div class="tdw"><div class="nav"><a class="nbtn l" href="#home" aria-label="もどる">${IC.back}</a><span class="t">デイリーレター</span><span class="nbtn"></span></div>
   <div class="tdm"><div class="tdq">${bitTk(L, slot)}<div class="tdcard" id="tdCard" style="width:${LW}px;height:${LH}px"><div class="tdd">${dl}</div><div class="lpt"><i class="lpr"></i>${bitRows(L)}<div class="bt now" data-k="${L.length}"><time>${cur?.at || hm(new Date())}</time><textarea id="tdB" rows="1" placeholder="${L.length ? 'いま、ひとこと。' : '今日あったことを、ひとこと。'}" aria-label="いまのひとこと"></textarea></div></div></div></div></div>
   <div class="tdf"><div class="tdbs">${late() ? '' : '<button class="btn" id="tdK">のこす</button>'}${seal ? `<button class="btn${late() ? '' : ' sub'}" id="tdS">封をする</button>` : ''}</div>
   <p class="tdnote" data-t="${noteOf()}">${noteOf()}</p></div></div>`;
    LHt = LH - 72; // 上の余白20・日づけ30・下の余白22
    const t = $('#tdB');
    if (t) {
      t.value = v;
      t.oninput = () => {
        const cp = [...t.value];
        if (cp.length > 200) t.value = cp.slice(0, 200).join('');
        ls.set(dk, t.value);
        fit();
        clearTimeout(idle);
        if (!late()) idle = setTimeout(() => view === 'today' && keep().catch(() => {}), 4000);
      };
      t.onblur = () => view === 'today' && !$('.tdw.sealing') && keep().catch(tell);
      $('.tdf').prepend(care(t));
    }
    fit();
    // のこした行を押すと、書き直したり消したりできる
    app.querySelectorAll('.bts .bt').forEach((r, i) => {
      r.setAttribute('role', 'button');
      r.tabIndex = 0;
      r.onclick = () =>
        Date.now() - ($('#tdCard')._sk || 0) > 400 &&
        sheet([
          { label: '書き直す', go: () => again(L[i]) },
          { label: `${L[i].at}の分を消す`, red: true, go: () => drop(L[i]) }
        ]);
      r.onkeydown = e => {
        if (e.key === 'Enter') r.onclick();
      };
    });
    app.querySelectorAll('.tk .duo:not(#tdP)').forEach(f => (f.onclick = () => viewPhoto(f)));
    const P = $('#tdP');
    if (P)
      P.onclick = () =>
        now
          ? sheet([
              { label: '写真を見る', go: () => viewPhoto(P) },
              { label: '写真を外す', red: true, go: () => shot(null) }
            ])
          : guardLite(async () => {
              const f = await shoot('environment');
              if (f) shot(await shrink(f, 640));
            });
    if ($('#tdK')) $('#tdK').onclick = e => guardLite(leaveBit, e.currentTarget);
    if (!seal) return;
    $('#tdS').onclick = e =>
      guardLite(async () => {
        today();
        if (!text() && !path && !blob && !past().length) throw 'なにか書いてから封をしましょう';
        if (
          !late() &&
          !(await ask(
            `<b>今日の手紙に封をしますか？</b>今日はもう書き足せません。友だちにひらくのは、${openH()}:00です。`,
            '封をする'
          ))
        )
          return;
        await keep({ force: true });
        const L = bitsOf(),
          b = L.map(x => x.t)
            .filter(Boolean)
            .join('\n');
        await sure(
          'td:' + dk,
          () => say('post_today', { p_body: '', p_photo: null, p_tz: myTz || null }),
          async () => ((await rpc('tonight', { p_tz: myTz || null })) || []).some(x => x.mine)
        );
        ls.set(dk, '');
        homeC = null;
        const card = $('#tdCard');
        // 送っている途中で画面を離れていたら、動きは見せずに終える（2026-12-24 総点検73）
        if (view !== 'today' || !card) {
          await loadDays();
          refreshTop();
          if (view === 'home') openHome();
          else if (view === 'today') location.replace('#home');
          return;
        }
        const kb = document.activeElement === $('#tdB');
        $('.tdw').classList.add('sealing');
        $('#tdB')?.blur();
        // 入力らんを、ためた行と同じ形にしてから封をする。うしろの写真は、紙のかげへ下がる
        const rows = card.querySelector('.bts');
        card.querySelector('.bt.now')?.remove();
        rows.outerHTML = bitRows(L);
        fit();
        showSheet(card, 0);
        const tk = $('.tdq > .tk');
        if (tk)
          tk.animate([{ transform: 'none' }, { transform: 'translateY(96px)' }], {
            duration: RM ? 1 : 300,
            easing: 'cubic-bezier(.5,0,.7,.4)',
            fill: 'forwards'
          }).finished.then(() => tk.remove());
        await wait(kb ? 450 : 320);
        stkWas = myDays ? streakN() : null;
        await loadDays();
        let moved = false;
        const under = () => {
          if (!moved) {
            moved = true;
            location.hash = 'home';
          }
        };
        await sealFx(b, { card, date: dl, under });
        under();
        await wait(60);
        rollStreak();
      }, e.currentTarget);
  };
  // 「のこす」：書いた行が紙に書きこまれて、写真がうしろにおさまる。封をする動きとは分けて、短く終える（2026-12-25 ユーザー決定）
  const leaveBit = async () => {
    today();
    if (!text() && !path && !blob) throw '一言か写真を、のこしましょう';
    $('#tdB')?.blur();
    await keep();
    if (view !== 'today' || !cur || late()) return;
    const b = cur;
    ls.set(dk, '');
    $('#tdB').value = '';
    fresh();
    draw();
    const c = $('#tdCard'),
      r = c.querySelectorAll('.bts .bt')[bitsOf().indexOf(b)];
    if (RM || !r) return;
    // 1枚がいっぱいになったら、書きこまれるのを見せてから、新しい便せんにめくる
    if (r.hidden) {
      showSheet(
        c,
        c._s.S.findIndex(L => L.includes(r))
      );
      setTimeout(() => c.isConnected && c._s && turnSheet(c, 1), 900);
    }
    const go = (e, k, duration, o) => e && e.animate(k, { duration, easing: EASE, fill: 'backwards', ...o }),
      line = document.createElement('i');
    line.className = 'btl';
    r.append(line);
    go(r.querySelector('p'), [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0)' }], 420, {
      easing: 'cubic-bezier(.4,.1,.4,1)'
    });
    go(
      line,
      [
        { transform: 'scaleX(0)', opacity: 1 },
        { transform: 'none', opacity: 1, offset: 0.6 },
        { transform: 'none', opacity: 0 }
      ],
      700
    ).finished.then(() => line.remove());
    go(r.querySelector('time'), [{ color: '#8e2430', transform: 'scale(1.08)' }, {}], 420, { delay: 240 });
    go(c, [{ transform: 'none' }, { transform: 'translateY(3px)', offset: 0.35 }, { transform: 'none' }], 380, {
      delay: b.p ? 330 : 60
    });
    const f = b.p && [...app.querySelectorAll('.tdq > .tk .duo:not(#tdP)')].pop();
    if (f) {
      const t = getComputedStyle(f).transform;
      go(
        f,
        [
          { transform: `translateY(-44px) rotate(6deg) ${t}` },
          { transform: `translateY(6px) ${t}`, offset: 0.75 },
          { transform: t }
        ],
        620
      );
    }
  };
  const again = b =>
    guardLite(async () => {
      let t = '';
      if (
        !(await ask(`<b>${b.at}の分を書き直す</b>`, '保存する', {
          opts: `<textarea id="bitE" maxlength="400" rows="4" aria-label="書き直す文">${esc(b.t || '')}</textarea>`,
          check: () => {
            t = $('#bitE').value.trim();
            if ([...t].length > 200) tell('1つに書けるのは、200字までです');
            else if (!t && !b.p) tell('なにか書いてください');
            else return true;
            return false;
          }
        }))
      )
        return;
      await put(b.id, t, b.p || null);
      const i = cur?.id;
      await loadBits();
      cur = bitsOf().find(x => x.id === i) || null;
      if (view === 'today') draw();
    });
  // 写真をとった・外した：うしろの紙が、とった写真に入れかわる
  const shot = b => {
    if (view !== 'today') return;
    blob = b;
    path = null;
    draw();
    const P = $('#tdP');
    if (b && P && !RM)
      P.animate([{ transform: 'translateY(-56px) rotate(5deg)' }, { transform: getComputedStyle(P).transform }], {
        duration: 520,
        easing: EASE
      });
    if (!late()) keep().catch(tell);
  };
  const drop = b =>
    guardLite(async () => {
      await rpc('drop_bit', { p_id: b.id });
      if (b.p) dropPhoto(b.p);
      const r = [...app.querySelectorAll('.bts .bt')][past().indexOf(b)];
      if (r && !r.hidden) await new Promise(k => shrinkOut(r, k));
      const i = cur?.id;
      await loadBits();
      cur = bitsOf().find(x => x.id === i) || null;
      if (view === 'today') draw();
    });
  if (!go) await loadBits().catch(() => {});
  if (go) {
    // 便せんを押して来た：同じ紙が大きくなる動きだけにして、画面全体の動きは重ねない
    draw();
    shown = 'today';
    tabs('');
    const c = $('#tdCard'),
      L = c.getBoundingClientRect();
    wrote();
    await paperFly(go.l, go.r, L, true, c, go.v);
    return;
  }
  if (shown === 'today') draw();
  else swap(shown == null ? null : 'up', draw);
  shown = 'today';
  tabs('');
}
