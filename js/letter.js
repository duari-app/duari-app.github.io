// 「デイリーレター」の画面：手紙を書く・ひらく、21時の開封

// 手紙の画面と便せんの行き来：同じ1枚の紙が、大きくなって手前に来る・元の場所に戻る（2026-12-23）
let paperGo = null,
  paperOn = null;
// 1日の断片：時刻つきの一言と写真を今日の便せんにためて、21時に1通の手紙になる（2026-12-25 ユーザー決定）
let myBits = { d: '', L: [] };
const BITS = 5; // 1日にのこせる数（サーバーの keep_bit と同じ）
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
// 21時のあとに書き足した人を、書き足した時刻の新しい順に前へ。自分の手紙はいつも先頭（つづきを書く所なので）（2026-12-27 ユーザー決定）
const psAt = x =>
    x.mine
      ? 0
      : Math.max(0, ...(x.bits || []).filter(b => b.s).map(b => +b.at.split(':')[0] * 60 + +b.at.split(':')[1])),
  psTop = L => L.sort((a, b) => !!b.opened - !!a.opened || !!b.mine - !!a.mine || psAt(b) - psAt(a));
// 小さいカードに入りきらないときは、いちばん下にいちばん新しいつづきを出す
const cardRows = (L, n) => (L.length > n && L[L.length - 1].s ? [...L.slice(0, n - 1), L[L.length - 1]] : L);
// 朝から順に現れる動きを、もう見たか。1行だけの手紙には付けない
const ltNew = x =>
  !!x.bits && !x.mine && !RM && x.bits.length + x.bits.some(b => b.p) > 1 && !ls.get('ltPlay', []).includes(x.id);
// 断片の並び。時刻・一言・写真で1行。小さいカードも大きい紙も同じ並び。only=時刻だけ（まだ読んでいない手紙）
const bitRows = (L, only) =>
  `<div class="bts${only ? ' only' : ''}">${L.map((b, i) => `<div class="bt${b.p ? ' hp' : ''}${b.s ? ' ps' : ''}" data-k="${b.k ?? i}"><time>${b.at}</time><p>${esc(b.t || '')}</p></div>`).join('')}</div>`;
// 写真は便せんのうしろにはさむ。古い順に左から。slot=次の1枚をとる所
const bitTk = (L, slot = '', hide) => {
  const A = L.filter(b => b.p && src(b.p)),
    n = A.length + (slot ? 1 : 0);
  return n
    ? `<div class="tk" style="--n:${n}">${A.map((b, i) => `<figure class="duo" style="--i:${n - 1 - i}${hide ? ';visibility:hidden' : ''}"><img class="bk" src="${esc(src(b.p))}" alt="写真"></figure>`).join('')}${slot}</div>`
    : '';
};
// 押した所が、文の何文字目か。改行のための見えない文字（\u200b）は数えない
function hitAt(p, x, y) {
  const g = document.caretRangeFromPoint?.(x, y),
    n = s => s.replace(/\u200b/g, '').length;
  if (!g || !p.contains(g.startContainer)) return n(p.textContent);
  const h = document.createRange();
  h.setStart(p, 0);
  h.setEnd(g.startContainer, g.startOffset);
  return n(h.toString());
}
// 文が増えたら、字を少しずつ小さくして1枚におさめる
const fitBits = (root, H) => {
  const t = root.querySelector('.lpt'),
    b = t && t.querySelector('.bts');
  if (!b) return;
  phrase(b);
  for (const [f, l] of [
    [16, 30],
    [15, 27],
    [14, 24],
    [13, 21]
  ]) {
    t.style.setProperty('--fs', f + 'px');
    t.style.setProperty('--rw', l + 'px');
    let h = 0; // ためた行の下にある、いま書いている行の高さ
    t.querySelectorAll('textarea').forEach(a => {
      a.style.height = l + 'px';
      a.style.height = Math.max(l, Math.round(a.scrollHeight / l) * l) + 'px';
      if (!b.contains(a)) h += a.offsetHeight;
    });
    if (b.offsetHeight + h <= H) break;
  }
};
const paperMini = v =>
  bitsOf().length
    ? `<i class="lpg"></i><b>${new Date().getMonth() + 1}月${new Date().getDate()}日</b><div class="mb"><i class="lpr"></i>${bitRows(bitsOf())}</div>${bitsOf().length < BITS ? IC.pen : ''}${bitTk(bitsOf())}`
    : `<i class="lpg"></i><b>${new Date().getMonth() + 1}月${new Date().getDate()}日</b><p class="${v ? '' : 'nt'}">${v ? esc(v) : '今日あったことを、ひとこと。'}</p>${IC.pen}`;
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
  // 紙の光は1つにまとめ、小さい紙の形から大きい紙の形へのばす。紙の目は、小さい紙の細かさから大きい紙の細かさへ
  F.querySelectorAll('.lpg').forEach(e => e.remove());
  F.insertAdjacentHTML(
    'afterbegin',
    `<i class="pfn" style="width:${S.width}px;height:${S.height}px;transform:scale(${1 / k})"></i><i class="lpg"></i>`
  );
  F.inert = true;
  F.setAttribute('aria-hidden', 'true');
  document.body.appendChild(F);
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
  const even = Array.from({ length: n + 1 }, (_, i) => mj(i / n));
  F.querySelector('.pfn').animate(
    even.map(e => ({ opacity: grow ? 1 - e : e })),
    o
  );
  F.querySelector('.lpg').animate(
    even.map(e => ({ transform: `scaleY(${(H + (L.height - H) * (grow ? e : 1 - e)) / L.height})` })),
    o
  );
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
    [...big.querySelectorAll('.bt')].forEach((r, i) => {
      const m = R0[i],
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
    });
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
    F._w && F._w();
    F.remove();
    l.remove();
    if (paperOn === p) paperOn = null;
  }));
  return p;
}
// 次の開封まで、あと何秒か。切り上げ：0になるのが、ちょうど開封の時刻。
// 開封と開封の間は、いつも24時間とはかぎらない（夏時間の切りかわりや、開封の時刻が変わる夜）
const cdNow = () => {
  const n = new Date(),
    at = d => new Date(d.getFullYear(), d.getMonth(), d.getDate(), openH(d)),
    a = at(n);
  if (a > n) return Math.ceil((a - n) / 1000);
  const b = at(nextDay(n));
  return Math.min((b - a) / 1000 - 1, Math.ceil((b - n) / 1000));
};
const homeKey = () => ymd() + isOpen(); // 日づけか開封の時刻をまたぐと変わる
const AHEAD = '時差の分、遅れてひらきます'; // 国を移った日は、前の国の21時まで待つ（2026-12-24 総点検62）
let homeC = null,
  homeAt = 0; // 前に見た手紙の画面の中身。戻ってきたときに、読みこみを待たずに出す
let pubOK = false; // 「友だちの友だち」の手紙を使えるか（18歳から。アプリ版にはない）
async function openHome() {
  if (view === 'today' && bitKeep) bitKeep({ leave: true }).catch(tell); // 書いた一言は、もどるだけでたまる
  const back =
    view === 'today' && !RM && !swiped && $('#tdCard') && !$('.tdw.sealing')
      ? { r: $('#tdCard').getBoundingClientRect(), v: $('#tdB')?.value || '', l: paperKeep() }
      : null;
  view = 'home';
  stopSubs();
  // ログインする前は、うしろに何も出さない（登録や「ホーム画面に追加」の裏に「読み込んでいます…」が残るため）
  if (!me && !failMsg) {
    app.innerHTML = '';
    return;
  }
  app.innerHTML = `${topNav()}
   <h1 class="big">${TN}</h1>
   ${ready ? '' : failMsg ? `<div class="warn">${esc(failMsg)}</div>` : LOAD}
   <div id="pa"></div><div id="hm"></div>`;
  // iPhoneのSafariで使っている人に、通知はホーム画面から、と一度だけ伝える（2026-12-24 点検17）
  if (ready && me && approved && IS_IOS && !STANDALONE && !ls.get('iosHomeTip', 0)) {
    $('#pa').innerHTML =
      `<div class="card pa"><div class="row" style="flex-wrap:nowrap"><div style="flex:1"><h3>通知を受け取るには</h3><p>Safariの共有ボタンから「ホーム画面に追加」して、そちらからひらくと、番が来たときなどに通知が届きます。</p></div><button class="nbtn" id="iosN" aria-label="とじる" style="color:var(--sub)">${IC.close}</button></div></div>`;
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
    // 12/26 にアドレスが変わり、通知の登録が0台になった。オンになっていない人には、新しいアドレスでもう一度だけ聞く（2026-12-28 点検127）
    // すでに許可していても登録が消えている人がいるので、「許可していない」ときだけでなく「オンになっていない」ときに出す。断られた（denied）ときは出さない
    pushPerm() !== 'denied' &&
    !pushIsOn() &&
    !ls.get('pushAsk2', 0) &&
    (STANDALONE || !IS_IOS)
  ) {
    $('#pa').innerHTML =
      `<div class="card pa"><div class="row" style="flex-wrap:nowrap"><div style="flex:1"><h3>通知をオンにしますか？</h3><p>${PUSH_WHAT}</p></div><button class="btn sml" id="paY">オン</button><button class="nbtn" id="paN" aria-label="あとで" style="color:var(--sub)">${IC.close}</button></div></div>`;
    $('#paY').onclick = e =>
      guardLite(async () => {
        ls.set('pushAsk2', 1);
        paBye((await pushSave(true)) ? '通知をオンにしました' : '設定から、いつでもオンにできます');
      }, e.currentTarget);
    $('#paN').onclick = () => {
      ls.set('pushAsk2', 1);
      paBye('設定から、いつでもオンにできます');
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
    pn = [], // 友だちの友だちの、公開の手紙
    pl = [], // その、昨日の分
    pub = false, // 「友だちの友だち」を見ている
    show = false,
    late1 = false,
    zero = false,
    gone = null,
    sec0 = 99, // 1つ前に出した残り秒
    renewing = false,
    tickOn = null;
  const clk = LFX.clock();
  clk.set(cdNow());
  const hm0 = $('#hm'),
    here = () => view === 'home' && $('#hm') === hm0; // show：開封の動きの最中（描き直しは終わってから）。zero：数字を0で止めておく。
  // bad：通信できず、今日の手紙が読めていない（書いていないとは言わない。2026-12-24 総点検68）
  // ひらける手紙は、自分で押すまで封のまま。読んだら「開封済み」（2026-12-22）
  // 封をひらいただけでは手紙の画面に進まない。その場で開封済みのカードになり、もう一度押すと手紙の画面（2026-12-22 ユーザー決定）
  const sealed = x => x.opened && !x.mine && !!x.id && !ltRead(x.id);
  // まだ読んでいない手紙は、封をして送り出すときと同じ封筒で見せる（2026-12-22 ユーザー決定）。go=いま押してひらける
  const envCard = (x, go) =>
    `<div class="tne${go ? ' go' : ''}" data-id="${esc(x.id || '')}"${go ? ` data-lt="${esc(x.id)}" role="button" tabindex="0"` : ''} aria-label="${esc(x.name)}の手紙、${go ? '未開封。押すとひらきます' : 'まだひらけません'}"><div class="evp" aria-hidden="true"><img class="eb" src="img/env-back.webp" alt=""><img class="ef" src="img/env-front.webp" alt=""><img class="fs" src="img/env-flap.webp" alt=""><span class="fp"><img class="fo" src="img/env-flap.webp" alt=""><img class="wx" src="img/wax-b.webp" alt=""></span></div><div class="cap">${ltAv(x.author, x.name, x.photo_av)}<div><b>${esc(x.name)}</b></div></div></div>`;
  // ひらいた手紙と自分の手紙は、封筒から出した便せんそのもの。並び（だれ・写真・文）は、押して大きくしたときの紙と同じ（2026-12-23 見本）
  const tcard = x => {
    if (!x.mine && (!x.opened || sealed(x))) return envCard(x, x.opened);
    const ph = !x.bits && x.photo && src(x.photo),
      op = x.opened && !x.mine,
      rx = x.rx || x.cm,
      pw = psOpen(x),
      pn = psN(x),
      sl = x.mine && !x.opened, // 封をして、ひらくのを待っている自分の手紙
      ft = op || rx || pw || pn || sl;
    return `<div class="tnc ltpaper${ph ? ' wp' : ''}${ft ? ' ft' : ''}"${x.id ? ` data-lt="${esc(x.id)}" role="button" tabindex="0"` : ''}>${letterIn(x, ph, ft ? 4 : 5)}${
      ft
        ? `<div class="lpf">${sl ? `<span class="opd sl"><img src="img/wax-b.webp" alt="">封済み</span>` : pw ? `<span class="opd pw">${IC.pen}つづき</span>` : op ? `<span class="opd">${IC.opened}開封済み</span>` : ''}<span class="tcm">${!x.mine && pn ? `<b class="pn${psSeen(x) ? '' : ' new'}">+${pn}</b>${rx ? '　' : ''}` : ''}${
            x.rx
              ? x.rk
                ? x.rk
                    .slice(0, 2)
                    .map(k => esc(rxE(k)))
                    .join('') + (x.rx > 1 ? ' ' + x.rx : '')
                : `♡ ${x.rx}`
              : ''
          }${x.rx && x.cm ? '　' : ''}${x.cm ? `💬 ${x.cm}` : ''}${sl ? `${openH()}時に届く` : ''}</span></div>`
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
    // あなたの番のノートだけを数える。まだ読んでいないページは別に出す（2026-12-27 点検79）
    const gos = codes.filter(c => info[c].st.k === 'mine'),
      unr = codes.filter(c => info[c].unread && info[c].st.k !== 'mine');
    const late = isOpen(),
      at = openH() + '時',
      at2 = openH(nextDay()) + '時';
    const fN = tn.filter(x => !x.mine).length;
    // 開封までは数字の上の一言で、条件（書く）と時刻と、何が読めるかを伝える（2026-12-28 文はユーザー決定）
    const cond =
      fN && `${tw || bitsOf().length ? '' : 'デイリーレターを書くと、\n'}${at}に友だちの手紙を読めるようになります。`;
    const sub =
      late &&
      (!tw
        ? '今から書いても、友だちの手紙を読めます'
        : tn.some(x => !x.mine && !x.opened)
          ? AHEAD
          : fN && `明日の${at2}まで読めます`);
    // 今日まだ書いていなければ、自分の便せんがいちばん前。押すとそのまま書く画面になる
    const wr = got && !tw,
      ns = wr ? 3 : 4;
    // 4枚までは1画面に。残りは「ほか○人」を押すと、その下に出る（2026-12-24 総点検56）
    const rest = (L, n, k) =>
      L.length <= n
        ? ''
        : more[k]
          ? `<div class="tng tnm${L[0].opened ? ' op' : 'yq'.includes(k) && !L[0].wrote ? ' mini' : ''}">${L.slice(n).map(tcard).join('')}</div>`
          : `<button class="tnn tnr" data-more="${k}">ほか${L.length - n}人${IC.chev}</button>`;
    const k0 = $('.cdn .k');
    $('#hm').innerHTML =
      `<div class="cdn"><div class="k${late ? (tw ? '' : ' now') : ' pre'}">${late && tw ? '次の開封まで' : late ? '開封の時間です' : (!bad && cond) || '開封まで'}</div>${late && !tw ? '' : '<div id="cdP"></div>'}${sub && !bad ? `<div class="d" id="cdD">${sub}</div>` : ''}</div>
      ${frN || asksN ? `<div class="grp frg">${frN ? sRow(SD.ppl, 'フレンドリクエスト', { href: '#follows', v: frN }) : ''}${asksN ? sRow(SD.book, asksWord(), { href: '#asks', v: asksN }) : ''}</div>` : ''}
      <div class="sec hd opw">今日${pubOK && (tw || pn.length || pl.length) ? `<span class="seg ops" role="group" aria-label="見る手紙"><button class="${pub ? '' : 'on'}" data-op="0" aria-pressed="${!pub}">友だち</button><button class="${pub ? 'on' : ''}" data-op="1" aria-pressed="${pub}">友だちの友だち</button></span>` : ''}</div>
      ${pub ? `<div class="tng${pn[0]?.opened ? ' op' : ''}" id="tnOpen">${pn.slice(0, 4).map(tcard).join('')}</div>${pn.length ? rest(pn, 4, 'o') : '<p class="empty">友だちの友だちの手紙は、まだありません</p>'}${pl.length ? `<div class="sec hd">昨日<span style="float:right;font-weight:600">${pl[0].opened ? `今日の${at}まで` : pl[0].wrote ? AHEAD : '書かなかったので、読めません'}</span></div><div class="tng${pl[0].opened ? ' op' : pl[0].wrote ? '' : ' mini'}">${pl.slice(0, 4).map(tcard).join('')}</div>${rest(pl, 4, 'q')}` : ''}` : ''}
      ${pub ? '' : tn.length || wr ? `<div class="tng${tn[0]?.opened ? ' op' : ''}" id="tnToday">${wr ? `<div class="tnw" id="tnW" role="button" tabindex="0" aria-label="今日のデイリーレターを書く">${paperMini(ls.get('tdraft-' + ymd(), ''))}</div>` : ''}${tn.slice(0, ns).map(tcard).join('')}</div>` : ''}
      ${pub ? '' : tn.length ? `${rest(tn, ns, 't')}` : got ? `<p class="empty">${bitsOf().length ? '友だちは、まだ書いていません' : 'まだ誰も書いていません'}</p>` : bad ? RETRY : LOAD}
      ${!pub && noFr && !frN ? `<div class="grp frl">${sRow(SD.link, '友だちを誘う', { href: '#follows' })}</div>` : ''}
      ${!pub && an.length ? `<div class="sec hd" id="anS">明日<span style="float:right;font-weight:600">明日の${at2}から</span></div><div class="tng" id="anG">${an.slice(0, 4).map(tcard).join('')}</div>${rest(an, 4, 'a')}` : ''}
      ${!pub && ln.length ? `<div class="sec hd">昨日<span style="float:right;font-weight:600">${ln[0].opened ? (late ? '届いてから24時間' : `今日の${at}まで`) : ln[0].wrote ? AHEAD : '書かなかったので、読めません'}</span></div><div class="tng${ln[0].opened ? ' op' : ln[0].wrote ? '' : ' mini'}">${ln.slice(0, 4).map(tcard).join('')}</div>${rest(ln, 4, 'y')}` : ''}
      ${!pub && (gos.length || unr.length) ? `<div class="grp frl">${gos.length ? sRow(SD.book, 'あなたの番のノート', { href: '#write', v: gos.length }) : ''}${unr.length ? sRow(SD.mail, 'まだ読んでいないノート', { href: unr.length === 1 ? '#d-' + esc(unr[0]) : '#shelf', v: unr.length }) : ''}</div>` : ''}`;
    $('#cdP')?.replaceWith(clk.el);
    clk.fit();
    const k1 = $('.cdn .k');
    if (k0 && !RM && k0.textContent !== k1.textContent && k0.className === k1.className) {
      const t = k1.textContent;
      k1.textContent = k0.textContent;
      LFX.swap(k1, t);
    }
    const bind = el => {
      const x = [...tn, ...ln, ...pn, ...pl].find(y => y.id === el.dataset.lt);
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
        el.classList.add('op'); // ひらいている間は、一覧を描き直さない
        const tk = /class="tk\b/.test(html);
        el.classList.toggle('wtk', tk); // うしろの写真が出る分のすきまを、先にゆっくりあける
        const off = RM ? null : await openLetterFx(el, html);
        if (!el.isConnected) return off?.();
        const w = document.createElement('div');
        w.innerHTML = html;
        const n = w.firstElementChild;
        await Promise.race([
          Promise.all([...n.querySelectorAll('img')].map(i => i.decode().catch(() => {}))),
          wait(800)
        ]);
        // 3Dの紙の下に本物のカードを置いてから、紙を消す。3Dが使えないときは、封筒にカードを重ねてゆっくり入れかえる
        if (!off) {
          n.classList.add('ov');
          el.appendChild(n);
          await n
            .animate([{ opacity: 0 }, { opacity: 1 }], { duration: RM ? 160 : 360, fill: 'both' })
            .finished.catch(() => {});
          if (!el.isConnected) return;
          n.getAnimations().forEach(a => a.cancel());
          n.classList.remove('ov');
        }
        el.replaceWith(n);
        phrase(n); // 行の切れ目を先に決めておく（あとから行が変わって見えないように）
        off?.();
        // うしろの写真は、紙の陰からすべり出す
        if (tk && !RM)
          n.querySelectorAll('.tk .duo').forEach((e, i) =>
            e.animate([{ translate: '0 14px' }, { translate: '0 0' }], {
              duration: 420,
              delay: 60 * i,
              fill: 'backwards',
              easing: 'cubic-bezier(.2,.8,.3,1)'
            })
          );
        bind(n);
        if (!document.querySelector('.tne.op')) {
          if (late0) {
            late0 = false;
            draw();
          } else if (!tn.some(sealed)) {
            const d = $('#cdD');
            if (d && tn.some(y => y.mine) && isOpen()) d.textContent = '今日の手紙は、全部ひらきました';
          }
        }
      };
      el.onclick = go;
      el.onkeydown = e => {
        if (e.key === 'Enter') go();
      };
    };
    $('#hm').querySelectorAll('[data-lt]').forEach(bind);
    // 封筒の下のアイコンと名前は、その人のプロフィール（2026-12-28 ユーザー要望）
    const shut = root => {
      root.querySelectorAll('.tne:not(.go)').forEach(shutTap);
      root.querySelectorAll('.tne').forEach(e => {
        const x = [...tn, ...an, ...ln, ...pn, ...pl].find(y => y.id === e.dataset.id);
        if (x) who(e.querySelector('.cap'), x.author, { name: x.name, photo: x.photo_av });
      });
    };
    $('#hm')
      .querySelectorAll('[data-more]')
      .forEach(
        b =>
          (b.onclick = () => {
            const k = b.dataset.more,
              w = document.createElement('div');
            more[k] = 1;
            w.innerHTML = k === 't' ? rest(tn, ns, k) : rest({ a: an, o: pn, q: pl }[k] || ln, 4, k);
            const m = w.firstElementChild;
            b.after(m);
            m.querySelectorAll('[data-lt]').forEach(bind);
            shut(m);
            phrase(m);
            grow(m);
            shrinkOut(b);
          })
      );
    retry($('#hm'), openHome);
    $('#hm')
      .querySelectorAll('[data-op]')
      .forEach(
        b =>
          (b.onclick = () => {
            if (pub === (b.dataset.op === '1')) return;
            pub = !pub;
            // 板だけは前の物を残して使う。描き直した物だと、板がすべらずに飛ぶ
            const s = b.parentElement,
              p = s.querySelector('.segp'),
              { transform, width } = p ? getComputedStyle(p) : {};
            draw();
            $('#hm .ops')?.replaceWith(s);
            if (p && !RM) p.animate([{ transform, width }, {}], { duration: 460, easing: SNAP }); // すべらせてはなした所からつづける
            s.querySelectorAll('[data-op]').forEach(x => {
              x.classList.toggle('on', x === b);
              x.setAttribute('aria-pressed', x === b);
            });
            const g = $(pub ? '#tnOpen' : '#tnToday');
            if (g && !RM) fade(g, 0, 1, { duration: 240 });
          })
      );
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
        const o = [...tn, ...an, ...ln, ...pn, ...pl].filter(x => !x.mine),
          x = o.find(y => y.id === e.dataset.id) || {},
          td = tn.includes(x) || pn.includes(x);
        tell(
          an.includes(x)
            ? `明日の${at2}に読めます`
            : td && !tw
              ? 'あなたも書くと読めます'
              : td && !late
                ? `${at}に読めます`
                : x.wrote
                  ? AHEAD
                  : '書かなかったので、読めません'
        );
        if (!RM)
          e.querySelector('.evp').animate(
            [0, -1.6, 1.3, -0.8, 0.4, 0].map(a => ({ transform: `rotate(${a}deg)` })),
            { duration: 420, easing: 'ease-out' }
          );
      });
    shut($('#hm'));
    // 1秒ごとに数字がめくれる。残り10秒で封筒がさがり、0になったら openNow
    const tick = () => {
        if (!here() || zero) return;
        const s = cdNow(),
          seen = !RM && !document.hidden && !busy();
        if (homeKey() !== hk) {
          if (isOpen() && !late && sec0 <= 10 && got && seen) {
            openNow();
            return;
          }
          renew();
        } else if (!late && s <= 10 && (tw || bitsOf().length) && got && seen && !gone) {
          show = true;
          gone = LFX.away(leave());
        }
        sec0 = s;
        if (clk.busy) {
          clearTimeout(window._cdI);
          window._cdI = setTimeout(tick, 50); // 大きさが変わり終わったら、すぐ追いつく
          return;
        }
        put(s, seen);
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
  // 数字を出す。桁がへって大きくなるときは、下の並びもいっしょに動く
  const put = (s, move) => {
    let go = null;
    const r = clk.set(s, { move: move && clk.el.getBoundingClientRect().bottom > 0, by: e => go?.(e) });
    if (r.dy && clk.busy) {
      go = LFX.ride(
        [$('#cdD'), ...under()].filter(e => e),
        -r.dy
      );
      go(0);
    }
    return r.done;
  };
  // 数字の下にあるもの全部
  const under = () => {
    const L = [];
    for (let e = $('.cdn')?.nextElementSibling; e; e = e.nextElementSibling) L.push(e);
    return L;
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
    return psTop(L);
  };
  const opens = async () => {
    if (NATIVE) return []; // 公開のアカウントは、最初のアプリ版には入れない
    const L = ((await rpc('open_letters', { p_tz: myTz || null })) || []).map(x => ({ ...x, open: true }));
    await withBits(L);
    await Promise.all([kinds(L), sign(L.map(x => x.photo_av))]);
    return psTop(L);
  };
  // 今日の分と、21時までは昨日の分（eve）に分ける
  const putOpens = L => {
    pn = L.filter(x => !x.eve);
    pl = L.filter(x => x.eve);
  };
  const ahead = async () => {
    const L = (await rpc('ahead_letters', { p_tz: myTz || null })) || [];
    await sign(L.map(x => x.photo_av));
    return L;
  };
  const lastNight = async () => {
    const L = ((await rpc('last_night', { p_tz: myTz || null })) || []).sort((a, b) => b.opened - a.opened);
    await withBits(L).catch(() => {});
    await Promise.all([kinds(L), sign(L.flatMap(x => [x.photo, x.photo_av, ...(x.bits || []).map(b => b.p)]))]).catch(
      () => {}
    );
    return psTop(L);
  };
  const keep = () => {
    hk = homeKey();
    dated();
    homeC = { k: hk, me, tn, ln, an };
    homeAt = Date.now();
  };
  // 開いたまま日づけや開封の時刻をまたいだとき：数字はそのまま進み、下の手紙だけが入れかわる
  const renew = async () => {
    if (renewing) return;
    renewing = true;
    await wait(1000 + Math.random() * 2500); // 全員が同じ瞬間に読みに行かないよう、少しずらす（2026-12-22）
    const L =
      here() &&
      !busy() &&
      (await Promise.all([tonight(), lastNight(), ahead(), opens().catch(() => null)]).catch(() => 0));
    renewing = false;
    if (!here() || L === false || busy() || document.querySelector('.tne.op')) return; // 重ねた画面を閉じたら、次の1秒でもう一度
    if (!L) {
      route();
      return;
    }
    if (!RM) await Promise.all(under().map(e => fade(e, 1, 0, { fill: 'forwards' }).finished.catch(() => {})));
    if (!here()) return;
    [tn, ln, an] = L;
    if (L[3]) putOpens(L[3]);
    got = true;
    bad = show = late1 = false;
    gone = null;
    keep();
    draw(true);
    phrase($('#hm'));
    if (!RM) [$('#cdD'), $('.cdn .k.now'), ...under()].forEach(e => e && fade(e, 0, 1, { duration: 360 }));
  };
  // 開封の時刻ちょうど（2026-12-24）：数字を0で止め、手紙を読みに行く。読めたら、数字が次の開封までの大きさにしりぞき、あいた所に封筒が1通ずつすべりこむ。封は今までどおり自分で押してひらく
  const openNow = async () => {
    show = zero = true;
    let tw = tn.some(x => x.mine) || bitsOf().length > 0; // ためた一言は、時刻になるとサーバーが1通の手紙にする
    const t0 = Date.now(),
      f0 = put(0, true),
      out = () => {
        zero = show = false;
        gone = null;
        sec0 = 99;
      };
    try {
      if (tw) gone = gone || LFX.away(leave(), { D: 600 });
      await wait(Math.random() * 900); // 全員が同じ瞬間に読みに行かないように
      // 端末の時計が少し進んでいると、サーバーではまだ開封の前のことがある。そのときは少し待ってもう一度
      let L = null;
      for (let i = 0; i < 3 && here(); i++) {
        if (i) await wait(1300);
        L = await tonight().catch(() => null);
        if (L && (!tw || L.every(x => x.mine) || L.some(x => !x.mine && x.opened))) break;
      }
      // 友だちの友だちの手紙も、今のものにする。おそいときは待たず、届いてから描く
      if (L)
        opens()
          .then(x => {
            putOpens(x);
            if (zero || !here()) return;
            if (show) late1 = true;
            else draw();
          })
          .catch(() => {});
      await Promise.all([f0, gone, wait(Math.max(0, t0 + 1250 - Date.now()))]);
      if (!here()) return;
      if (L) tw = L.some(x => x.mine);
      if (!L) {
        out();
        route();
        return;
      }
      if (paperOn) await paperOn;
      // まだ書いていない日は、最後の紙がめくれて白紙になり、下の並びが上がってくる
      if (!tw)
        await Promise.all([
          clk.set(null, { move: true }).done,
          ...[$('.cdn .k'), ...leave().filter(e => !e.matches('#tnToday .tne'))].map(e =>
            fade(e, 1, 0, { duration: 400, fill: 'forwards' }).finished.catch(() => {})
          )
        ]);
      else await (gone = gone || LFX.away(leave(), { D: 600 }));
      if (!here()) return;
      const slide = !!gone,
        pw = $('#tnW'),
        y0 = $('#tnToday')?.getBoundingClientRect().top;
      tn = L;
      ln = [];
      keep();
      draw(true);
      phrase($('#hm'));
      zero = false;
      let go = null;
      if (tw) clk.set(cdNow(), { move: true, by: e => go?.(e) });
      const g = $('#tnToday'),
        dy = g && y0 != null ? y0 - g.getBoundingClientRect().top : 0,
        nw = $('.cdn .k.now');
      if (nw) fade(nw, 0, 1, { duration: 400 });
      if ($('#cdD')) fade($('#cdD'), 0, 1, { duration: 400, delay: tw ? 760 : 150 });
      if (tw) {
        go = LFX.ride(under(), dy);
        go(0);
      }
      for (const e of under()) {
        if (!tw) LFX.shift(e, 0, dy, { duration: LFX.ZOOM });
        if (g && g.compareDocumentPosition(e) & 4) fade(e, 0, 1, { duration: 500, delay: tw ? 1900 : 500 });
      }
      tickOn();
      // ためた一言が1通の手紙になった：同じ場所の紙の字だけが、すっと入れかわる
      const me1 = pw && !$('#tnW') && g?.querySelector('.tnc');
      if (me1) {
        const b = me1.getBoundingClientRect(),
          a = g.getBoundingClientRect();
        pw.removeAttribute('id');
        pw.inert = true;
        Object.assign(pw.style, {
          position: 'absolute',
          left: b.left - a.left + 'px',
          top: b.top - a.top + 'px',
          width: b.width + 'px',
          height: b.height + 'px'
        });
        g.style.position = 'relative';
        g.append(pw);
        fade(pw, 1, 0, { duration: 500, fill: 'forwards' }).finished.then(
          () => pw.remove(),
          () => pw.remove()
        );
      }
      const R = [-9, 8, -6],
        X = [-26, 22, -14];
      if (slide)
        await Promise.all(
          [...(g ? g.querySelectorAll('.tne') : [])].map((e, i) =>
            LFX.slideIn(e, { rot: R[i % 3], x: X[i % 3], delay: 260 + i * 210 })
          )
        );
      out();
      if (late1 && here()) {
        late1 = false;
        draw();
      }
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
    if (clk.busy) await wait(900); // 数字の大きさが変わっている途中で、並びを変えない
    if (!L || !here() || show || busy() || homeKey() !== hk) return;
    homeAt = Date.now();
    const sig = A => JSON.stringify(A.map(x => [x.id, x.opened, x.rx, x.rk, x.cm, x.name, x.photo_av, psN(x)]));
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
      y0 = s0 && box(s0).top;
    tn = L;
    dated();
    homeC = { k: hk, me, tn, ln, an };
    draw();
    const g = $('#tnToday');
    if (RM || !window.LFX || !g) return;
    phrase($('#hm'));
    if (fresh.size)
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
        sm.textContent = '今、届きました';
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
      opens()
        .then(putOpens)
        .catch(() => {}),
      NATIVE
        ? null
        : rpc('my_letter_to')
            .then(v => (pubOK = !!v?.can))
            .catch(() => {}),
      Promise.resolve(bitGo)
        .catch(() => {})
        .then(loadBits)
        .catch(() => {}),
      lastNight()
        .then(L => {
          ln = L;
          ok1 = true;
        })
        .catch(() => {})
    ]);
  } catch (e) {}
  if (ok0 && !ls.get('hasFr', 0))
    rpc('my_friends')
      .then(L => {
        const has = (L || []).some(x => x.friend);
        if (has) ls.set('hasFr', 1);
        if (noFr === !has) return;
        noFr = !has;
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
    addEventListener('resize', clk.fit);
    unsub.push(() => removeEventListener('resize', clk.fit));
    const pk = setInterval(peek, 3e4);
    unsub.push(() => clearInterval(pk));
    // ひらける手紙があれば、手がすいたときに3Dの封筒を用意しておく
    const warm = setTimeout(() => {
      if (!RM && here() && [...tn, ...ln].some(sealed)) readyOpen().catch(() => {});
    }, 900);
    unsub.push(() => {
      clearTimeout(warm);
      dropOpen();
    });
    unsub.push(
      live([['diary_members', 'user_id=eq.' + me], ['pages'], ['diaries']], async () => {
        if (!here()) return;
        try {
          await refreshInfo();
          draw();
        } catch (e) {}
      })
    );
  }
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
// デイリーレターをひらいた画面：リアクション（絵文字）とコメント（2026-12-20）。自撮りは2026-12-24にやめた（送るボタンだけ外し、前に送られた写真は見える）
const ltAv = (id, name, ph, c = '') =>
  `<span class="ltca ${c}" style="background:${COLORS[hue(id) % COLORS.length]}">${ph && src(ph) ? `<img src="${esc(src(ph))}" alt="">` : esc(ch1(name || '?'))}</span>`;
// 名前やアイコンを押すと、その人のプロフィール。封筒の中にあっても、封筒は押したことにしない
const who = (b, uid, o) => {
  if (!b || !uid || uid === me) return;
  b.classList.add('who');
  b.setAttribute('role', 'button');
  b.tabIndex = 0;
  b.onclick = e => {
    e?.stopPropagation();
    openPerson(uid, { ...o, from: b.querySelector('.ltca') || b });
  };
  b.onkeydown = e => {
    if (e.key !== 'Enter') return;
    e.stopPropagation();
    b.onclick();
  };
};
// 便せんの中身。小さいカードと大きい紙で同じものを使う
// 大きい紙で、行ごとに時刻がある手紙は、見出しの時刻を出さない（2026-12-27 ユーザー「見出しの時刻を消して」）
const letterIn = (x, ph, card) => {
  const nw = ltNew(x),
    sub = x.via
      ? esc(x.via) + 'の友だち'
      : x.open
        ? '友だちの友だち'
        : !card && x.bits
          ? ''
          : when(Date.parse(x.at) + (x.bits ? 1000 : 0));
  return `<i class="lpc"></i><div class="lph">${ltAv(x.author, x.name, x.photo_av)}<b>${x.mine ? 'あなた' : esc(x.name)}</b>${sub ? `<small>${sub}</small>` : ''}</div>${ph ? `<img class="lpp" src="${esc(ph)}" alt="">` : ''}<div class="lpt"><i class="lpr"></i>${x.bits ? bitRows(card ? cardRows(x.bits, card) : x.bits, nw) + (!card && psOpen(x) ? psNow() : '') : `<p>${esc(x.body || '')}</p>`}</div>${x.bits ? bitTk(x.bits, '', nw) : ''}`;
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
      `<b>この手紙を消しますか？</b>${String(x.day) >= ymd(new Date(Date.now() - 864e5)) ? '同じ日の友だちの手紙も読めなくなります。' : ''}コメントとリアクションも消えて、元には戻せません。`,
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
  if (x.open) el.className = 'opn';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'デイリーレター');
  const ck = 'cdraft-' + x.id,
    pk = 'psdraft-' + x.id;
  let rkOn = false,
    cmMenu, // コメントのメニュー
    tapNow = null, // いま出ている並びの押し方（選んでいるあいだに描き直されることがある）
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
      letterMorph(el, c, false).then(() => el.remove());
    } else bye(el);
  };
  layer(el, close);
  document.body.appendChild(el);
  holdRow(el, '.ltc', r => cmMenu(r.querySelector('[data-cm]'), r));
  letterPull(el, x.id, close);
  const draw = () => {
    const mine = th.reactions.find(r => r.user_id === me);
    const old = el.querySelector('.ltw'),
      st = el.querySelector('.ltb')?.scrollTop || 0;
    const html = `<div class="ltw"><div class="nav"><button class="nbtn l" id="ltX" aria-label="閉じる">${IC.close}</button><span class="t">デイリーレター</span><button class="nbtn r" id="ltM" aria-label="その他の操作">${IC.more}</button></div>
    <div class="ltb"><div class="ltl ltpaper">${letterIn(x, !x.bits && x.photo && src(x.photo))}</div>
    ${rxRow(th.reactions, true)}
    ${th.reactions.some(r => r.user_id) ? `<div class="ltx">${th.reactions.map((r, i) => (!r.user_id ? '' : `<button data-rv="${i}"><span class="ltxi${r.photo && src(r.photo) ? ' ph' : ''}">${r.photo && src(r.photo) ? `<img src="${esc(src(r.photo))}" alt="自撮り">` : ltAv(r.user_id, r.name, r.photo_av) + `<i>${esc(rxE(r.kind))}</i>`}</span><small>${esc(r.user_id === me ? 'あなた' : r.name)}</small></button>`)).join('')}</div>` : ''}
    ${
      !loaded
        ? ''
        : thBad
          ? RETRY
          : `<div class="sec lts">${IC.talk}コメント${th.comments.length ? ` ${th.comments.length}` : ''}</div>
    ${th.comments.length ? th.comments.map(c => `<div class="ltc">${ltAv(c.user_id, c.name, c.photo_av)}<div><b>${esc(c.user_id === me ? 'あなた' : c.name)}</b><small>${when(Date.parse(c.at))}</small><p>${esc(c.body)}</p></div><button class="nbtn lmo" data-cm="${esc(c.id)}"${c.user_id === me ? ' data-own' : ''} aria-label="${c.user_id === me ? 'あなた' : esc(c.name) + 'さん'}のコメントのその他の操作">${IC.more}</button></div>`).join('') : '<p class="empty" style="padding:8px 0">まだコメントはありません</p>'}`
    }
    </div><div class="ltf">${ltAv(me, myProf().name, myProf().photo)}<input id="ltIn" maxlength="200" placeholder="コメントを書く" aria-label="コメント" enterkeyhint="send"><button class="btn" id="ltS" aria-label="送る">${IC.up}</button></div></div>`;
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
    // 書きかけのコメントは、手紙を閉じても残す
    if (!old) inp.value = ls.get(ck, '');
    inp.oninput = () => ls.set(ck, inp.value);
    el.querySelectorAll('[data-re]').forEach(
      b =>
        (b.onclick = () => {
          b.disabled = true;
          load();
        })
    );
    el.querySelector('#ltX').onclick = close;
    who(el.querySelector('.ltl .lph'), x.author, { name: x.name, photo: x.photo_av });
    el.querySelectorAll('.ltc').forEach((r, i) => {
      const c = th.comments[i],
        o = { name: c.name, photo: c.photo_av };
      // 友だちでない人のコメントは、名前もアイコンも出さないので押せない（2026-12-27 夜の点検N16）
      if (!c.user_id) return;
      who(r.querySelector('.ltca'), c.user_id, o);
      const n = r.querySelector('b');
      who(n, c.user_id, o);
      if (c.user_id !== me) n.onclick = () => r.querySelector('.ltca').onclick();
    });
    const tap = b =>
      !(mine?.kind !== b.dataset.rk && stopped()) &&
      guardLite(async () => {
        if (rkOn) return;
        rkOn = true;
        const k = b.dataset.rk,
          on = mine?.kind !== k;
        let s = null;
        try {
          if (on && !RM && window.LFX) s = LFX.stamp(el.querySelector('.ltl'), b, k, rxE(k));
          await Promise.all([rpc('daily_react', { p_post: x.id, p_kind: on ? k : null }), s?.hit]);
          changed = true;
          await load();
        } catch (e) {
          s?.undo();
          draw();
          throw e;
        } finally {
          rkOn = false;
        }
      });
    el.querySelectorAll('[data-rk]').forEach(b => (b.onclick = () => tap(b)));
    el.querySelectorAll('[data-rp]').forEach(
      b =>
        (b.onclick = () =>
          rxPick(
            () => el.querySelector('.ltr'),
            x => tapNow(x)
          ))
    );
    tapNow = tap;
    rkSync(el.querySelector('.ltl'), mine?.kind, k => LFX.mark(k, rxE(k)));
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
    cmMenu = (b, lift) => {
      const p = b.closest('.ltc').querySelector('p');
      sheet(
        [
          {
            label: 'コピー',
            go: () =>
              navigator.clipboard.writeText(p.textContent.replace(/\u200b/g, '')).then(
                () => tell('コピーしました'),
                () => tell('コピーできませんでした')
              )
          },
          ...('own' in b.dataset ? [] : [{ label: '通報', go: () => reportLetter(x.id, b.dataset.cm) }]),
          ...(x.mine || 'own' in b.dataset ? [{ label: '消す', red: true, go: () => del(b.dataset.cm) }] : [])
        ],
        lift
      );
    };
    el.querySelectorAll('[data-cm]').forEach(b => (b.onclick = () => cmMenu(b)));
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
        // 送っているあいだに次の文を書きはじめていたら、消さない
        if (inp.value.trim() === v) inp.value = '';
        ls.set(ck, inp.value);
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
  const fitL = () => x.bits && fitBits(el.querySelector('.ltl'), FH);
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
    t.value = ls.get(pk, '');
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
        if (!psOpen(x)) throw '日付が変わりました。今日の手紙に書いてください';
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
            ).then(() => ls.set(pk, t.value.trim() === v ? '' : t.value)),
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
      ls.set(pk, t.value);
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
      if (!e.target.closest('.bt,.lph,.tk,textarea')) t.focus();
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
        rows().map(r => [
          r.dataset.k ?? (add ? psN(x) + 'n' : 'now'),
          r.offsetTop + r.parentElement.offsetTop * !!r.closest('.bts')
        ])
      );
    const at0 = pt.querySelector('.now')?.offsetTop;
    pt.querySelector('.bts').remove();
    pt.querySelector('.now')?.remove();
    pt.insertAdjacentHTML('beforeend', bitRows(x.bits) + (psOpen(x) ? psNow() : ''));
    fitL();
    psRow();
    if (RM) return;
    const o = { duration: 420, easing: EASE, fill: 'backwards' },
      h1 = pl.offsetHeight,
      f1 = parseFloat(pt.style.getPropertyValue('--fs')),
      L = rows(),
      last = add ? L.filter(r => !r.matches('.now')).pop() : null;
    if (h0 !== h1) pl.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], o);
    L.forEach(r => {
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
    const p = r.querySelector('p'),
      g = x.bits[i].p ? GS[gi++] : null,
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
    const [m, n] = q1(k);
    if (!m) continue;
    // 大きい紙に見出しの時刻がないときは、カードの時刻を薄くして消す
    if (!n) {
      go(m, fd(0, 0.4, 1, 0));
      continue;
    }
    const a = at(m),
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
  c.querySelectorAll('.bt').forEach(o => {
    if (o.querySelector('time').style.visibility !== 'hidden') o.style.visibility = 'hidden';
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
  // 引いて閉じるときは、引いて薄くなったところから続ける
  const [bg, ui] = el._pull || [1, 1];
  go(k, fd(0, 0.6, 0, bg));
  el.querySelectorAll('.ltw>.nav,.ltf,.ltb>:not(.ltl)').forEach(e => go(e, fd(0.55, 1, 0, ui)));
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
// 手紙を上か下に引くと、紙が指についてきて、離すと元のカードに戻る（2026-12-26 ユーザー「スワイプがうまくできない」、12-27「ほかのところも同じように」）
function letterPull(el, id, close) {
  let card = null,
    on = false;
  const rest = () => el.querySelectorAll('.ltw>.nav,.ltf,.ltb>:not(.ltl)'),
    set = (y, tr) => {
      const a = 1 - 0.55 * Math.min(1, Math.abs(y) / 320),
        b = Math.max(0, 1 - Math.abs(y) / 140),
        w = el.querySelector('.ltw');
      el._pull = y ? [a, b] : null;
      el.style.transition = tr ? 'background-color .3s' : 'none';
      el.style.backgroundColor = `rgb(10 9 9 / ${a})`;
      w.style.transition = tr ? `transform .3s ${SMOOTH}` : 'none';
      w.style.transform = y ? `translateY(${y}px)` : 'none';
      rest().forEach(e => {
        e.style.transition = tr ? 'opacity .3s' : 'none';
        e.style.opacity = b;
      });
    },
    clear = () => {
      const w = el.querySelector('.ltw');
      el.style.transition = el.style.backgroundColor = w.style.transition = w.style.transform = '';
      rest().forEach(e => (e.style.transition = e.style.opacity = ''));
      if (card) card.style.visibility = '';
      card = null;
    };
  tug(el, {
    can: e => (!el._open || el._bye || el.matches('.pl') || e.touches[0].clientX <= 24 ? null : tugRoom(e, el)),
    hold: (y, tr) => {
      if (el._bye) return;
      if (!tr && !on) {
        clearTimeout(el._pt);
        clear();
        card = [...document.querySelectorAll('#hm [data-lt]')].find(c => c.dataset.lt === id);
        if (card) card.style.visibility = 'hidden';
      }
      on = !tr;
      set(y, tr);
      if (tr) el._pt = setTimeout(clear, 320);
    },
    close: () => {
      if (RM && card) card.style.visibility = '';
      close();
    }
  });
}
// リアクションを大きく見る。自分の分はここで取り消せる（2026-12-22）
function ltView(r, del) {
  $('#rxs')?.remove();
  const o = document.createElement('div');
  o.id = 'rxs';
  o.className = 'top';
  const my = r.user_id === me,
    u = r.photo && src(r.photo);
  o.innerHTML = `<div class="sh" role="dialog" aria-label="リアクション"><i class="grab"></i><div class="bigc${u ? ' ph' : ''}">${u ? `<img src="${esc(u)}" alt="自撮り" draggable="false">` : `<span class="em">${esc(rxE(r.kind))}</span>`}</div>${my ? '<b class="nm">あなた</b>' : `<button class="nm who">${esc(r.name)}</button>`}<span class="tm">${r.at ? esc(dt(Date.parse(r.at))) : ''}</span>${my ? '<button class="linkb" style="color:var(--red)">取り消す</button>' : ''}</div>`;
  const close = () => bye(o, 400);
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
let todayN = 0, // 書く画面をひらいた回数
  bitKeep = null, // いま書いている一言をためる。書く画面をはなれるときに呼ぶ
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
  let isOpenTo = false; // 今日の手紙が、友だちの友だちにも読まれるか
  rpc('my_letter_to', { p_tz: myTz || null })
    .then(v => (isOpenTo = !!v?.today))
    .catch(() => {});
  const go = paperGo;
  paperGo = null;
  view = 'today';
  bitKeep = null; // 前にひらいた紙の物。この紙が出る前に呼ばれると、前の紙の行を空で上書きしてしまう
  const turn = ++todayN,
    on = () => view === 'today' && turn === todayN; // すぐもどって来たとき、前の紙の続きを動かさない
  // もう書いてあれば手紙の画面へ。便せんを押して来たときは待たずに出し、確かめるのは後ろで
  const wrote = async () => {
    try {
      const L = (await rpc('tonight', { p_tz: myTz || null })) || [];
      if (!on() || $('.tdw.sealing')) return true;
      if (L.some(x => x.mine)) {
        homeC = null;
        location.replace('#home');
        tell(isOpen() ? '今日の手紙は、もうひらいています' : `今日の手紙は、もう書きました。${openH()}:00にひらきます`);
        return true;
      }
    } catch (e) {}
    return !on();
  };
  if (!go && (await wrote())) return;
  stopSubs();
  const dlOf = () => {
      const n = new Date();
      return `${n.getMonth() + 1}月${n.getDate()}日`;
    },
    late = isOpen,
    noteOf = () => {
      // 封をしないまま届く日もあるので、だれが読めるかはここでも知らせる
      const to = isOpenTo ? '友だちの友だちも読めます。' : '';
      if (late()) return '封をすると、すぐに友だちへ届きます。' + to;
      const n = BITS - past().length;
      return `${n > 0 ? `今日はあと${n}つ。` : `今日の${BITS}つを書き終えました。`}${openH()}:00に、1通の手紙になります。${to}`;
    };
  let dl = dlOf(),
    dk = 'tdraft-' + ymd(),
    id = crypto.randomUUID(), // いま書いている行の断片。「書きとめる」を押すと紙の行になり、次の行がひらく
    blob = null, // とったばかりで、まだ送っていない写真
    path = null, // いまの行の写真
    busy = null,
    ed = null, // 紙の上で書き直している行（edit）
    idle = 0;
  const cur = () => bitsOf().find(b => b.id === id), // いまの行の、もうためた分
    past = () => bitsOf().filter(b => b.id !== id), // 紙にのこっている行
    fresh = () => {
      id = crypto.randomUUID();
      blob = path = null;
    },
    text = () => ($('#tdB') ? $('#tdB').value.trim() : ''),
    room = i => 200 - bitsOf().reduce((n, b) => n + (b.id === i ? 0 : [...b.t].length + 1), 0), // その行に書ける字数
    put = (i, t, p) => say('keep_bit', { p_id: i, p_body: t, p_photo: p, p_tz: myTz || null });
  // いまの行をためる
  // c：もうためてある、この行
  const save = async (t, d, i, c) => {
    if (i !== id) return; // 待っているあいだに「書きとめる」で次の行に移っていたら、もうためてある
    if (blob && !path) {
      const b = blob,
        u = await upload('daily/' + me, b);
      if (blob === b) path = u;
      else dropPhoto(u);
    }
    if (c ? c.t === t && (c.p || null) === path : !t && !path) return;
    await put(i, t, path);
    if (c?.p && c.p !== path) dropPhoto(c.p);
    if (ls.get(d, '').trim() === t) ls.set(d, '');
    blob = null;
    await loadBits();
  };
  // force=開封の時刻をすぎていてもためる（封をするとき）。leave=手紙の画面へもどるとき。送り終わるのを待たずに、小さい便せんにも出しておく
  const keep = async ({ force, leave } = {}) => {
    clearTimeout(idle);
    ed?.done();
    if (late() && !force) return;
    const t = text(),
      d = dk,
      i = id;
    let had = cur(); // 下で小さい便せん用に myBits へ入れる前の物とくらべる。入れたあとの物とくらべると、もうためたことになって送られない
    if (leave && (t || path || blob)) {
      if (blob) urls.now = snap();
      const b = { id, at: cur()?.at || hm(new Date()), t, p: blob ? 'now' : path };
      myBits = { d: ymd(), L: [...past(), b] };
    } else if (leave && cur()) myBits = { d: ymd(), L: past() };
    while (busy) {
      await busy.catch(() => {});
      had = cur();
    }
    const job = (busy = bitGo = save(t, d, i, had));
    try {
      await job;
    } finally {
      if (busy === job) busy = null;
    }
  };
  // 書いているあいだに0時や開封の時刻をまたいだら、紙の日づけ・下書き・下の一言を今に合わせる（届くのは封をした日の手紙。2026-12-24 総点検70）
  let was = late();
  const today = () => {
    const c = $('#tdCard');
    if (!on() || !c || $('.tdw.sealing')) return;
    const k = 'tdraft-' + ymd(),
      n = new Date(),
      t = $('#tdB');
    if (k !== dk) {
      ed?.done();
      ls.set(k, text());
      ls.set(dk, '');
      dk = k;
      dl = dlOf();
      fresh();
      draw();
    }
    // 開封の少し前に、書きかけもためておく。時刻になったら、手紙になっているか確かめる
    if (n.getHours() === openH() - 1 && n.getMinutes() === 59 && n.getSeconds() >= 40) keep().catch(() => {});
    if (late() && !was) {
      onlySeal();
      wrote();
    }
    was = late();
    if (!cur() && t) $('.bt.now time').textContent = hm(n);
    const p = $('.tdnote'),
      m = noteOf();
    if (p.dataset.t !== m) {
      p.dataset.t = m;
      p.textContent = m;
      phrase(p);
    }
  };
  // ひらく時刻をすぎたら、できるのは封だけ。入力中でもボタンだけ入れかえる
  const onlySeal = () => {
    $('#tdK')?.remove();
    $('#tdS')?.classList.remove('sub');
  };
  clearInterval(window._tdI);
  window._tdI = setInterval(() => (on() ? today() : clearInterval(window._tdI)), 2000);
  bitKeep = keep;
  const snap = () => (blob ? blob.u || (blob.u = URL.createObjectURL(blob)) : path && src(path)),
    fit = () => {
      const p = $('#tdCard .lpt');
      if (!p) return;
      p.classList.remove('sc');
      fitBits($('#tdCard'), p.clientHeight);
      if (p.scrollHeight <= p.clientHeight + 1) return;
      // 封をするときは初めの行から見せ、はみ出す分だけ隠す
      if ($('.tdw.sealing')) {
        p.style.overflow = 'hidden';
        p.scrollTop = 0;
        return;
      }
      // 書いている行は、いつも見えるところに
      p.classList.add('sc');
      p.scrollTop = ed ? Math.max(0, ed.r.offsetTop + ed.r.offsetHeight - p.clientHeight) : p.scrollHeight;
    };
  const draw = () => {
    ed?.done();
    const v = $('#tdB')?.value || ls.get(dk, '') || cur()?.t || '',
      L = past(),
      open = L.length < BITS,
      ph = L.filter(b => b.p),
      now = snap(),
      slot =
        !open || (!now && ph.length > 2)
          ? ''
          : now
            ? `<figure class="duo" id="tdP" style="--i:0"><img class="bk" src="${esc(now)}" alt="いまの写真"></figure>`
            : `<button class="duo slot" id="tdP" style="--i:0" aria-label="写真を撮る">${CAM}</button>`;
    const LW = Math.round(Math.min(innerWidth - 48, (innerHeight - 290) / 1.32, 340)),
      LH = Math.round(LW * 1.32);
    app.innerHTML = `<div class="tdw"><div class="nav"><a class="nbtn l" href="#home" aria-label="戻る">${IC.back}</a><span class="t">デイリーレター</span><button class="nbtn r ok" id="tdOk" aria-label="書き直しを終える">${IC.check}</button></div>
   <div class="tdm"><div class="tdq">${bitTk(L, slot)}<div class="tdcard" id="tdCard" style="width:${LW}px;height:${LH}px"><i class="lpg"></i><div class="tdd">${dl}</div><div class="lpt"><i class="lpr"></i>${bitRows(L)}${open ? `<div class="bt now"><time>${cur()?.at || hm(new Date())}</time><textarea id="tdB" rows="1" placeholder="${L.length ? 'いま、ひとこと。' : `今日あった${LW < 240 ? '\n' : ''}ことを、${LW < 300 ? '\n' : ''}ひとこと。`}" aria-label="いまのひとこと"></textarea></div>` : ''}</div></div></div></div>
   <div class="tdf"><div class="tdbs">${open && !late() ? '<button class="btn" id="tdK">書きとめる</button>' : ''}<button class="btn${late() ? '' : ' sub'}" id="tdS">封をする</button><button class="btn sub" id="tdX">この行を消す</button></div>
   <p class="tdnote" data-t="${noteOf()}">${noteOf()}</p></div></div>`;
    const t = $('#tdB');
    if (t) {
      t.value = v;
      t.oninput = () => {
        cap(t, Math.max(0, room(id)));
        ls.set(dk, t.value);
        fit();
        clearTimeout(idle);
        if (!late()) idle = setTimeout(() => on() && keep().catch(() => {}), 4000);
      };
      t.onblur = () => on() && !$('.tdw.sealing') && keep().catch(tell);
      $('.tdf').prepend(care(t));
    }
    fit();
    // のこした行を押すと、その場で書き直せる
    app.querySelectorAll('.bts .bt').forEach((r, i) => {
      r.setAttribute('role', 'button');
      r.setAttribute('aria-label', `${L[i].at} ${L[i].t} 書き直す`);
      r.tabIndex = 0;
      r.onclick = e => edit(r, L[i].id, e);
      r.onkeydown = e => {
        if (e.key === 'Enter' && e.target === r) {
          e.preventDefault();
          edit(r, L[i].id);
        }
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
              const f = await pickFile(true);
              if (f) shot(await shrink(f, 640, 50000)); // 1枚50KBまで（2026-12-26 ユーザー決定）
            });
    if ($('#tdK')) $('#tdK').onclick = e => guardLite(leaveBit, e.currentTarget);
    $('#tdOk').onclick = () => ed?.done();
    // 押したときに入力らんから離れると、書き直しが先に終わってしまうので、離れさせない
    $('#tdX').onmousedown = e => e.preventDefault();
    $('#tdX').onclick = () => ed?.drop();
    $('#tdS').onclick = e =>
      guardLite(async () => {
        today();
        if (!text() && !path && !blob && !past().length) throw '何か書いてから封をしてください';
        if (
          (!late() || isOpenTo) &&
          !(await ask(
            `<b>今日の手紙に封をしますか？</b>${late() ? '' : `${openH()}:00にひらくまで、書き足せません。`}${isOpenTo ? '友だちの友だちも読めます。' : ''}`,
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
        bitKeep = null; // 封をしたあとに、もどる動きでもう一度ためようとしない（「もう書きました」と出てしまう）
        homeC = null;
        const card = $('#tdCard');
        // 送っている途中で画面を離れていたら、動きは見せずに終える（2026-12-24 総点検73）
        if (!on() || !card) {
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
        const rows = card.querySelector('.bts'),
          nw = card.querySelector('.bt.now');
        // 空の「いま、ひとこと。」は紙に書いた字ではないので、パッと消さずに薄れて消える（2026-12-25 ユーザー「文字が一瞬変わる」）
        if (nw && L.length === past().length && !RM)
          nw.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: 240,
            easing: 'ease-out',
            fill: 'forwards'
          }).finished.then(() => nw.remove());
        else nw?.remove();
        rows.outerHTML = bitRows(L);
        fit();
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
  // 「書きとめる」：書いた行が紙に書きこまれて、写真がうしろにおさまる。封をする動きとは分けて、短く終える
  const leaveBit = async () => {
    today();
    if (!text() && !path && !blob) throw 'ひとことを書くか、写真を撮ってください';
    $('#tdB')?.blur();
    await keep();
    const b = cur();
    if (!on() || !b || late()) return;
    ls.set(dk, '');
    $('#tdB').value = '';
    fresh();
    draw();
    const c = $('#tdCard'),
      r = c.querySelectorAll('.bts .bt')[bitsOf().indexOf(b)];
    if (RM || !r) return;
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
  // 書き直すのは、紙の上でそのまま（2026-12-28 ユーザー「ノートに直接の方がいいかも」）。押した字の所にカーソルが入り、
  // 右上の ✓・ほかの所を押す・キーボードを閉じるで終わって、そのまま残る。字を全部消すと、行ごと消える
  const edit = (r, key, e, v) => {
    if (ed?.r === r || $('.tdw.sealing')) return;
    ed?.done();
    const b = bitsOf().find(x => x.id === key),
      p = r.querySelector('p');
    if (!b || !p) return;
    const at = e?.detail ? hitAt(p, e.clientX, e.clientY) : b.t.length,
      t = document.createElement('textarea');
    t.rows = 1;
    t.value = v ?? b.t;
    t.setAttribute('aria-label', '書き直す文');
    p.replaceWith(t);
    r.classList.add('ed');
    $('.tdw').classList.add('ed');
    const end = () => {
      if (ed !== me) return false;
      ed = null;
      r.classList.remove('ed');
      $('.tdw')?.classList.remove('ed');
      return true;
    };
    const me = (ed = {
      r,
      done() {
        if (!end()) return;
        const w = t.value.trim(),
          old = b.t;
        if (!w && !b.p) {
          t.replaceWith(p);
          drop(b);
          return;
        }
        b.t = w;
        p.textContent = w;
        t.replaceWith(p);
        r.setAttribute('aria-label', `${b.at} ${w} 書き直す`);
        fit();
        if (w === old) return;
        const was = busy,
          job =
            (busy =
            bitGo =
              (async () => {
                await was?.catch(() => {});
                await put(b.id, w, b.p || null);
                await loadBits();
              })());
        job
          .catch(async x => {
            await wait(300); // ほかの行を押して終わったときは、そちらにカーソルが入るのを待つ
            // 送れなかったら元の文にもどし、打った字は書き直しの続きとして残す
            const o = bitsOf().find(x => x.id === key);
            if (o) o.t = old;
            tell(errText(x));
            if (on() && r.isConnected && !ed) edit(r, key, null, w);
          })
          .finally(() => {
            if (busy === job) busy = null;
          });
      },
      async drop() {
        const left = t.value.trim() || b.p;
        me.done();
        if (left && (await ask(`${b.at}の行を消しますか？`, '消す', { red: true })))
          drop(bitsOf().find(x => x.id === key) || b);
      }
    });
    t.oninput = () => {
      cap(t, Math.max(0, room(b.id)));
      fit();
    };
    t.onblur = () => me.done();
    fit();
    // 送り直しのとき（v）に、もう次の行を書いていたら、カーソルはとらない
    if (v == null || document.activeElement !== $('#tdB')) {
      t.focus();
      t.setSelectionRange(at, at);
    }
  };
  // 写真をとった・外した：うしろの紙が、とった写真に入れかわる
  const shot = b => {
    if (!on()) return;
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
      await busy?.catch(() => {}); // 書き直しを送っている途中なら、終わってから消す（あとから届くと、消した行がもどる）
      await rpc('drop_bit', { p_id: b.id });
      if (b.p) dropPhoto(b.p);
      const r = [...app.querySelectorAll('.bts .bt')][past().findIndex(x => x.id === b.id)];
      if (r) await new Promise(k => shrinkOut(r, k));
      await loadBits();
      if (on()) draw();
    });
  if (!go) await loadBits().catch(() => {});
  if (!on()) return;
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
