// 演出：手紙に封をする、ノートを閉じて届ける、本をひらく（3Dは fx3d.js と fxnote.js）

// 3Dの道具も、このファイルと同じ版（?v=…）を読む
const VER = new URL(document.currentScript.src).search;
// 封ろうを押したときの風と湯気
const SEAL_FX = `<div class="wnd"><b></b>${Array.from({ length: 14 }, (_, k) => `<i style="--a:${(k * 360) / 14 + (k % 2) * 9}deg;--l:${22 + (k % 3) * 12}px"></i>`).join('')}</div><div class="stm">${Array.from({ length: 9 }, (_, k) => `<i style="--a:${k * 40 + 12}deg;--dl:${(k % 3) * 0.35 + k * 0.05}s"></i>`).join('')}</div>`;
function fxLayer(html, cls) {
  const d = document.createElement('div');
  d.className = 'fx ' + cls;
  d.innerHTML = html;
  document.body.appendChild(d);
  return d;
}
let fx3d = null;
const loadFx3d = () =>
  fx3d ||
  (fx3d = import('./fx3d.js' + VER).catch(e => {
    fx3d = null;
    throw e;
  }));
// 開封の時刻を過ぎてから封をした手紙は、すぐに届く
const sealNote = () => (isOpen() ? '友だちに届きました' : `${openH()}時に、いっせいにひらきます`);
async function sealFx(text, o = {}) {
  if (RM) return;
  try {
    const M = await Promise.race([
      loadFx3d(),
      wait(2500).then(() => {
        throw 'slow';
      })
    ]);
    return await sealFx3d(M, text, o);
  } catch (e) {
    console.warn('fx3d', e);
  }
  if (o.card) o.card.style.visibility = 'hidden';
  return sealFxCss(text);
}
// 画面の紙（css の --lp・--lpn・--lpg）と同じ紙を canvas に描く。3Dの紙と入れかわる瞬間に、目や色が変わらないように
const paperImg = new Image();
paperImg.src = 'img/paper.webp';
function paintPaper(x, l, t, w, h) {
  const fill = s => {
      x.fillStyle = s;
      x.fillRect(0, 0, w, h);
    },
    grad = (g, c, ...stops) => {
      stops.forEach(([at, a]) => g.addColorStop(at, `rgba(${c},${a})`));
      fill(g);
    };
  x.save();
  x.translate(l, t);
  fill('#f7f0e2');
  if (paperImg.naturalWidth) {
    x.beginPath();
    x.rect(0, 0, w, h);
    x.clip();
    for (let j = 0; j < h; j += 320) for (let i = 0; i < w; i += 320) x.drawImage(paperImg, i, j, 320, 320);
  }
  // css の linear-gradient(200deg) は、向きにそって箱の角から角まで
  const a = (200 * Math.PI) / 180,
    L = (Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a))) / 2,
    dx = Math.sin(a) * L,
    dy = -Math.cos(a) * L,
    edge = '134,98,56';
  grad(x.createLinearGradient(0, 0, 0, h), edge, [0, 0.1], [0.06, 0], [0.94, 0], [1, 0.1]);
  grad(x.createLinearGradient(0, 0, w, 0), edge, [0, 0.1], [0.07, 0], [0.93, 0], [1, 0.1]);
  grad(x.createLinearGradient(w / 2 - dx, h / 2 - dy, w / 2 + dx, h / 2 + dy), '120,84,44', [0.6, 0], [1, 0.1]);
  // 左上の光は横長の丸。縦横の比だけ変えて描く
  x.translate(w * 0.18, 0);
  x.scale(w * 1.2, h * 0.9);
  const g = x.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, 'rgba(255,252,240,.5)');
  g.addColorStop(0.6, 'rgba(255,252,240,0)');
  x.fillStyle = g;
  x.fillRect(-0.15, 0, 1 / 1.2, 1 / 0.9);
  x.restore();
}
const inkOf = e => {
  const c = getComputedStyle(e);
  return {
    font: `${c.fontStyle} ${c.fontWeight} ${c.fontSize} ${c.fontFamily}`,
    ls: c.letterSpacing === 'normal' ? '0px' : c.letterSpacing,
    color: c.color
  };
};
// 見た目の1字ずつに分ける（組み合わせの絵文字を途中で切らない）
const chars = v => (Intl.Segmenter ? [...new Intl.Segmenter('ja').segment(v)].map(s => s.segment) : [...v]);
// 紙に写すときに1つずつ置く、ひとかたまり。かな・漢字・ハングルは1字ずつ、数字や英字は続きのまま
// （「14:38」は、数字にはさまれた「:」の高さを書体が直すので、1字ずつに切ると形が変わる。絵文字も途中で切らない）
const CJK = /^[\u3000-\u9fff\uac00-\ud7a3\uf900-\ufaff\uff00-\uffef]/;
const letterParts = t => {
  const one = c => CJK.test(c) || /\p{Extended_Pictographic}/u.test(c),
    out = [];
  let run = false;
  for (const c of chars(t)) {
    const solo = one(c) || /\s/.test(c);
    if (run && !solo) out[out.length - 1] += c;
    else out.push(c);
    run = !solo;
  }
  return out;
};
// 日付・時刻・一言を、紙の上の場所といっしょに取り出す。y は字の足もと（ベースライン）の高さ
function letterRows(card) {
  const r0 = card.getBoundingClientRect(),
    rows = [],
    rg = document.createRange();
  for (const el of card.querySelectorAll('.tdd, .bts time, .bts p')) {
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT),
      ink = inkOf(el),
      mk = document.createElement('i');
    // 高さ0の印を行のはじめに置いて、画面が字を並べた足もとの高さを読む
    mk.style.cssText = 'display:inline-block;width:0;height:0';
    el.prepend(mk);
    const foot = mk.getBoundingClientRect().bottom - r0.top;
    mk.remove();
    let n,
      top = null;
    while ((n = tw.nextNode())) {
      let i = 0;
      for (const t of letterParts(n.data)) {
        // 長い英字は途中で折り返すことがあるので、行ごとに分ける
        let cur = null;
        for (const ch of t) {
          rg.setStart(n, i);
          rg.setEnd(n, (i += ch.length));
          const q = rg.getClientRects()[0];
          if (!q || !q.width) {
            if (cur) cur.t += ch;
            continue;
          }
          top ??= q.top;
          if (cur && Math.abs(q.top - cur.top) < 4) {
            cur.t += ch;
            cur.x = Math.min(cur.x, q.left - r0.left);
          } else rows.push((cur = { ...ink, t: ch, x: q.left - r0.left, y: foot + q.top - top, top: q.top }));
        }
      }
    }
  }
  const lh = parseFloat(getComputedStyle(card.querySelector('.lpt')).getPropertyValue('--rw')) || 30,
    lr = card.querySelector('.lpr').getBoundingClientRect();
  // 罫線のある範囲も、画面の便せんと同じにする
  return { rows, lh, rt: lr.top - r0.top, rb: lr.bottom - r0.top };
}
// ノートを届けるとき：書いた紙の書体と改行位置を、そのまま3Dの紙に写す
function letterFonts(card) {
  if (!card) return null;
  const ta = card.querySelector('textarea'),
    dt = card.querySelector('.tdd');
  if (!ta) return null;
  const c = getComputedStyle(ta),
    m = document.createElement('div');
  Object.assign(m.style, {
    position: 'fixed',
    left: '-9999px',
    top: '0',
    width: ta.clientWidth + 'px',
    font: c.font,
    letterSpacing: c.letterSpacing,
    lineHeight: c.lineHeight,
    whiteSpace: 'pre-wrap',
    wordBreak: c.wordBreak,
    overflowWrap: c.overflowWrap,
    lineBreak: c.lineBreak,
    fontFeatureSettings: c.fontFeatureSettings,
    textAlign: 'left',
    padding: '0',
    border: '0'
  });
  const chs = [...ta.value];
  m.innerHTML = chs.map(ch => (ch === '\n' ? '<br>' : `<span>${esc(ch)}</span>`)).join('');
  document.body.appendChild(m);
  const lines = [];
  let cur = '',
    top = null;
  let k = 0;
  for (const ch of chs) {
    if (ch === '\n') {
      lines.push(cur);
      cur = '';
      top = null;
      continue;
    }
    const sp = m.querySelectorAll('span')[k++];
    const t = sp.offsetTop;
    if (top !== null && t > top + 2) {
      lines.push(cur);
      cur = '';
    }
    top = t;
    cur += ch;
  }
  lines.push(cur);
  m.remove();
  return { date: dt ? inkOf(dt) : null, body: inkOf(ta), lines };
}
async function sealFx3d(M, text, o = {}) {
  // 2026-12-21 ユーザー決定: 封筒は赤をやめクリーム色の紙。閉じ口に先にロウを垂らしておき、長押しでスタンプを押して封をして送る
  const W = innerWidth,
    H = innerHeight,
    n = new Date();
  let rc = o.card && o.card.getBoundingClientRect();
  if (rc) {
    // 便せんを画素の境目にそろえておく（はんぱな位置のままだと、3Dの紙と字が1画素ずれる）
    const p = devicePixelRatio || 1,
      to = v => Math.round(v * p) / p - v; // iPhone（WebKit）が箱を描く位置と同じ丸め方
    o.card.style.translate = `${to(rc.left)}px ${to(rc.top)}px`;
    rc = o.card.getBoundingClientRect();
  }
  const LW = rc ? rc.width : Math.min(W * 0.68, 280);
  const d = fxLayer(
    `<div class="lmv"><div class="stg3"></div><div class="wxb3"><img class="wxm" src="mark.png" alt=""><img class="wx2" src="img/wax-b.webp" alt=""><div class="stp2"><img src="img/stamp-g2.webp" alt=""></div>${SEAL_FX}</div></div>
   <p class="lhint">手紙は送りました。長押しで封をしてください</p>
   <p class="fxt"><b>封をしました</b><span>${sealNote()}</span></p>`,
    'fxseal fx3' + (rc ? ' inpl' : '')
  );
  const stg = d.querySelector('.stg3'),
    hint = d.querySelector('.lhint');
  let S;
  try {
    S = M.makeLetterScene(stg, {
      w: W,
      h: H,
      LW,
      LH: rc ? rc.height : 0,
      cx: rc ? rc.left + rc.width / 2 - W / 2 : 0,
      cy: rc ? rc.top + rc.height / 2 - H / 2 : 0,
      inplace: !!rc,
      ink: rc ? letterRows(o.card) : null,
      text: text.slice(0, 200),
      dateLabel: o.date || `${n.getMonth() + 1}月${n.getDate()}日`
    });
  } catch (e) {
    d.remove();
    throw e;
  }
  const wb = d.querySelector('.wxb3');
  wb.style.left = W / 2 + S.tip.x + 'px';
  wb.style.top = H / 2 + S.tip.y + 'px';
  const sp = d.querySelector('.stp2'),
    f = k => {
      sp.style.setProperty('--fx', k % 6);
      sp.style.setProperty('--fy', (k / 6) | 0);
    };
  f(0);
  let fr = 0,
    gen = 0;
  const play = (b, ms) =>
    new Promise(r => {
      const a = fr,
        t0 = performance.now(),
        g = ++gen;
      const st = () => {
        if (g !== gen) return r();
        const u = Math.min(1, (performance.now() - t0) / ms);
        fr = Math.round(a + (b - a) * u);
        f(fr);
        u < 1 ? requestAnimationFrame(st) : r();
      };
      requestAnimationFrame(st);
    });
  d.classList.add('on');
  // 画面の便せんの上に3Dの紙を重ねて、止まっている間に入れかえる。1コマで切りかえると、わずかな違いでも「変わった」と見える
  if (rc) {
    stg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140, easing: 'linear' }).finished.then(() => {
      o.card.style.visibility = 'hidden';
    });
  }
  await S.run();
  d.classList.add('drip');
  await wait(380);
  // 長押し：押すとスタンプが下り、ろうに当たったら押している間ぐっと沈む。途中で離すと持ち上がってやり直し
  d.classList.add('stmp', 'ask');
  await new Promise(res => {
    let hold = false,
      hit = false,
      raf = 0,
      t1 = 0,
      done = false;
    const HOLD = 900;
    const sink = now => {
      if (!hold || done) return;
      const p = Math.min(1, (now - t1) / HOLD);
      d.style.setProperty('--p', p);
      if (p >= 1) {
        fin();
        return;
      }
      raf = requestAnimationFrame(sink);
    };
    const down = async e => {
      if (done || hold) return;
      e.preventDefault();
      hold = true;
      hint.classList.add('off');
      d.style.setProperty('--p', 0);
      await play(29, Math.max(140, (29 - fr) * 14));
      if (!hold || done) return;
      hit = true;
      d.classList.add('hit');
      try {
        hap(2);
      } catch (_) {}
      sfxPatan();
      t1 = performance.now();
      raf = requestAnimationFrame(sink);
    };
    const up = async () => {
      if (done || !hold) return;
      hold = false;
      cancelAnimationFrame(raf);
      d.style.setProperty('--p', 0);
      if (hit) {
        hit = false;
        d.classList.remove('hit');
      }
      hint.classList.remove('off');
      await play(0, 260);
    };
    d.onpointerdown = down;
    d.onpointerup = up;
    d.onpointercancel = up;
    d.onpointerleave = up;
    d.oncontextmenu = e => e.preventDefault();
    // 長押しができない人のために（2026-12-24 点検43）：キーボードのEnter・スペース、または少しあとに出る「スタンプを押す」ボタンでも進める
    const fin = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      d.style.setProperty('--p', 1);
      sk.remove();
      removeEventListener('keydown', kd);
      res();
    };
    const kd = e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fin();
      }
    };
    addEventListener('keydown', kd);
    const sk = document.createElement('button');
    sk.type = 'button';
    sk.textContent = 'スタンプを押す';
    sk.setAttribute(
      'style',
      'position:fixed;left:50%;bottom:calc(28px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:9999;background:rgba(255,255,255,.14);color:#fff;border:0;border-radius:999px;padding:10px 18px;font-size:15px;opacity:0;transition:opacity .4s'
    );
    sk.onclick = fin;
    d.appendChild(sk);
    setTimeout(() => {
      if (!done) sk.style.opacity = '1';
    }, 3500);
  });
  d.onpointerdown = d.onpointerup = d.onpointercancel = d.onpointerleave = null;
  try {
    hap(3);
  } catch (_) {}
  d.classList.remove('ask');
  d.classList.add('sealed');
  await play(0, 380);
  d.classList.add('lift');
  await wait(380);
  // 封をした手紙を、上へ送り出す
  d.classList.add('send');
  await wait(620);
  d.classList.add('done');
  await wait(1300);
  d.classList.add('out');
  await wait(260);
  o.under && o.under();
  await wait(260);
  S.dispose();
  d.remove();
}
async function sealFxCss(text) {
  const LW = Math.min(innerWidth * 0.7, 260),
    LH = Math.round(LW * 1.32),
    h = LH / 3,
    t = esc(text.slice(0, 200));
  const tx = o =>
    `<div class="tx" style="top:${-o}px;height:${LH}px"><span class="dt">${new Date().getMonth() + 1}月${new Date().getDate()}日</span><p>${t}</p></div>`;
  const d = fxLayer(
    `<div class="stg" style="--w:${LW}px;--h:${LH}px;--ph:${h}px">
   <div class="ev"><div class="eb"></div><div class="lt"><div class="pn p2"><div class="fa">${tx(h)}</div></div><div class="pn p3"><div class="fa">${tx(2 * h)}</div><i class="bf"></i></div><div class="pn p1"><div class="fa">${tx(0)}</div><i class="bf"></i></div></div><div class="ef"></div><div class="fl"><i></i></div>
    <div class="wxb"><img class="wx2" src="img/wax-b.webp" alt=""><div class="stp2"><img src="img/stamp-g2.webp" alt=""></div><i class="fxs"></i><i class="fxs"></i><i class="fxs"></i></div></div></div>
   <p class="fxt"><b>封をしました</b><span>${sealNote()}</span></p>`,
    'fxseal'
  );
  const sp = d.querySelector('.stp2'),
    f = k => {
      sp.style.setProperty('--fx', k % 6);
      sp.style.setProperty('--fy', (k / 6) | 0);
    };
  f(0);
  const play = (a, b, ms) =>
    new Promise(r => {
      const t0 = performance.now();
      const st = () => {
        const u = Math.min(1, (performance.now() - t0) / ms);
        f(Math.round(a + (b - a) * u));
        u < 1 ? requestAnimationFrame(st) : r();
      };
      requestAnimationFrame(st);
    });
  await wait(30);
  d.classList.add('on');
  await wait(600);
  d.classList.add('f3');
  await wait(480);
  d.classList.add('f1');
  await wait(520);
  d.classList.add('env');
  await wait(560);
  d.classList.add('ins');
  await wait(450);
  d.classList.add('cls');
  await wait(560);
  d.classList.add('stmp');
  await play(0, 29, 420);
  d.classList.add('hit');
  try {
    hap(2);
  } catch (e) {}
  await wait(420);
  await play(29, 0, 380);
  d.classList.add('done');
  await wait(1300);
  d.classList.add('out');
  await wait(520);
  d.remove();
}
async function sendFx(text) {
  if (RM) return;
  const d = fxLayer(
    `<div class="fxc"><div class="fxp"><p>${esc(text.slice(0, 120))}</p><i class="ink"></i></div></div><p class="fxt"><b>届けました</b><span>次の人の番です</span></p>`,
    'fxsend'
  );
  await wait(30);
  d.classList.add('on');
  await wait(2350);
  d.classList.add('out');
  await wait(480);
  d.remove();
}
// ノートを書き終えたとき：書く画面の紙がそのままノートになり、しおりを挟んで閉じ、輪の印を押して次の人へ（2026-12-21 ユーザー決定 C）
// 小さな効果音（iPhoneは最初のタップで音を使えるようにしておく）
let FXA = null;
const fxAudio = () => {
  try {
    if (!FXA) {
      FXA = new (window.AudioContext || window.webkitAudioContext)();
      const b = FXA.createBuffer(1, 1, 22050),
        s = FXA.createBufferSource();
      s.buffer = b;
      s.connect(FXA.destination);
      s.start(0);
    }
    if (FXA.state === 'suspended') FXA.resume();
  } catch (e) {}
  return FXA;
};
addEventListener(
  'pointerdown',
  () => {
    if (!FXA) fxAudio();
  },
  { once: true, capture: true }
);
function sfxPatan() {
  if (!sndOn()) return;
  const A = fxAudio();
  if (!A || A.state !== 'running') return;
  const t = A.currentTime;
  const o = A.createOscillator(),
    g = A.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(140, t);
  o.frequency.exponentialRampToValueAtTime(55, t + 0.12);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.5, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  o.connect(g).connect(A.destination);
  o.start(t);
  o.stop(t + 0.2);
  const n = A.createBuffer(1, A.sampleRate * 0.09, A.sampleRate),
    d = n.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  const s = A.createBufferSource();
  s.buffer = n;
  const lp = A.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1400;
  const g2 = A.createGain();
  g2.gain.value = 0.32;
  s.connect(lp).connect(g2).connect(A.destination);
  s.start(t);
}
let fxn = null;
const loadFxNote = () =>
  fxn ||
  (fxn = import('./fxnote.js' + VER).catch(e => {
    fxn = null;
    throw e;
  }));
async function noteFx(text, o = {}) {
  if (RM) return;
  const card = $('.wpaper');
  try {
    if (!card) throw 'nocard';
    const M = await Promise.race([
      loadFxNote(),
      wait(2500).then(() => {
        throw 'slow';
      })
    ]);
    return await noteFx3d(M, card, o);
  } catch (e) {
    console.warn('fxnote', e);
  }
  return sendFx(text);
}
// 3Dの紙に貼る絵の細かさ（2026-12-24）：3倍の画面では3倍で描く
const TXS = Math.min(3, Math.max(2, devicePixelRatio || 1));
// 3D の本は左のページまで写る。画面の紙と入れかわる瞬間は紙の形に切りぬき、本が離れる（近づく）につれて広げる（しぼる）。t は動きの時刻
function pageClip(cv, r, W, H, rad, t) {
  const u = Math.min(1, Math.max(0, (t - 30) / 260)),
    k = 1 - u * u * (3 - 2 * u);
  cv.style.clipPath = k
    ? `inset(${r.top * k}px ${(W - r.right) * k}px ${(H - r.bottom) * k}px ${r.left * k}px round ${rad * k}px)`
    : '';
}
async function noteFx3d(M, card, o) {
  const W = innerWidth,
    H = innerHeight,
    r = card.getBoundingClientRect(),
    d = o.d;
  const cover = card.closest('.nb');
  // 紙のうしろの写真を先にしまい、使わない天気が紙から消えるのも待つ
  cover.querySelector('.tk')?.animate([{ transform: 'none' }, { transform: 'translateY(92px)' }], {
    duration: 220,
    easing: 'ease-in',
    fill: 'forwards'
  });
  await wait(230);
  const right = await paintCard(card);
  // 左のページ：前に書いた人の日記（読めるものだけ）。画面の外に同じ紙を作って写す
  const op = ls.get('opened-' + (cur && cur.code), {});
  const prev = (o.pages || [])
    .filter(p => p.author !== o.writer && !p.hidden && (p.author === me || op[p.n] || cur.admin))
    .slice(-1)[0];
  const box = document.createElement('div');
  box.style.cssText = `position:fixed;left:-9999px;top:0;width:${r.width}px;height:${r.height}px`;
  box.innerHTML = `<article class="paper">${prev ? entryHtml(prev, d) : ''}</article>`;
  document.body.append(box);
  const lp = box.firstChild;
  fitPaper(lp, r.height);
  lp.style.height = r.height + 'px';
  const lc = await paintCard(lp);
  box.remove();
  const next = holderOf(d, { author: o.writer }) || o.writer;
  const mem = d.members || [];
  const f = fxLayer(
    `<div class="stg3"></div><div class="nfa${mem.length > 5 ? ' two' : ''}">${mem.map(id => `<span class="nfv${id === o.writer ? ' on' : ''}" data-id="${esc(id)}">${av(id, d)}<small>${esc(id === me ? 'あなた' : nameOf(id, d))}</small></span>`).join('')}</div>
    <p class="fxt"><b>${esc(next === me ? 'あなた' : nameOf(next, d) + 'さん')}に渡しました</b><span>次は、${esc(next === me ? 'あなた' : nameOf(next, d) + 'さん')}の番です</span></p>`,
    'fxnote fx3'
  );
  const tv = f.querySelector(`.nfv[data-id="${CSS.escape(next)}"]`);
  let target = null;
  if (tv) {
    const q = tv.getBoundingClientRect();
    target = { x: q.left + q.width / 2, y: q.top + q.height / 2 - 8 };
  }
  let S;
  try {
    S = M.makeNoteScene(f.querySelector('.stg3'), {
      w: W,
      h: H,
      rect: r,
      right,
      left: lc,
      target
    });
  } catch (e) {
    f.remove();
    throw e;
  }
  const wv = f.querySelector(`.nfv[data-id="${CSS.escape(o.writer)}"]`);
  let hit = false;
  await Promise.race([S.ready, wait(500)]);
  S.stateAt(0);
  card.style.visibility = 'hidden';
  cover.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: 'ease-out', fill: 'forwards' }); // 紙のうしろの日付は、3Dの左のページがひらくのに合わせて消える
  f.classList.add('on');
  const rad = parseFloat(getComputedStyle(card).borderTopRightRadius) || 0;
  pageClip(S.canvas, r, W, H, rad, 0);
  await wait(40); // 3Dの1枚目が画面に出てから動きはじめる
  await S.run(t => {
    pageClip(S.canvas, r, W, H, rad, t);
    {
      const A = Math.min(1, Math.max(0, t / 300));
      f.style.background = `radial-gradient(120% 70% at 50% 40%,rgba(52,38,30,${A}),rgba(10,9,9,${A}) 62%)`;
    }
    f.style.setProperty('--ua', Math.min(1, Math.max(0, (t - 700) / 400)));
    if (t > 740 && !hit) {
      hit = true;
      try {
        sfxPatan();
      } catch (e) {}
    }
  });
  // 閉じた本がそのまま、光の筋を引いて次の人のアイコンへ一気に飛ぶ
  const bx = S.bookBox(),
    cv = S.canvas;
  if (target) {
    const cx = bx.x + bx.w / 2,
      cy = bx.y + bx.h / 2,
      dx = target.x - cx,
      dy = target.y - cy,
      L = Math.hypot(dx, dy);
    const st = document.createElement('i');
    st.className = 'streak';
    Object.assign(st.style, {
      left: cx + 'px',
      top: cy + 'px',
      width: L + 'px',
      transform: `rotate(${Math.atan2(dy, dx)}rad)`
    });
    f.appendChild(st);
    cv.style.transformOrigin = `${cx}px ${cy}px`;
    cv.classList.add('fly');
    await wait(20);
    st.classList.add('go');
    cv.style.transition = 'transform .52s cubic-bezier(.7,0,.25,1),opacity .16s .4s';
    cv.style.transform = `translate(${dx}px,${dy}px) scale(.1) rotate(10deg)`;
    cv.style.opacity = '0';
  }
  await wait(500);
  if (tv) {
    wv && wv.classList.remove('on');
    tv.classList.add('on', 'got');
  }
  f.classList.add('done');
  if (o.under) await Promise.all([wait(850), Promise.race([o.under(), wait(4000)])]);
  else await wait(850);
  f.classList.add('out');
  tuck($('.nb'), null, 260);
  await wait(380);
  S.dispose();
  f.remove();
  card.style.visibility = '';
  cover.getAnimations().forEach(a => a.cancel());
}
// 届いたノートをひらく（2026-12-21）：書き終えたときの逆。黒い本が届いて、横たわり、ひらいて、しおりが上がり、ページに近づく
// よその場所の写真をそのまま描くと、canvas が「汚れて」3D のページが真っ黒になる（iPhoneで確認）。描いてよい写真か先に確かめる
function imgSafe(im) {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const x = c.getContext('2d');
    x.drawImage(im, 0, 0, 1, 1);
    x.getImageData(0, 0, 1, 1);
    return true;
  } catch (e) {
    return false;
  }
}
// 写真は crossOrigin で読み直して描く（Supabase の写真は CORS で読める）。読めなければ灰色の丸
const corsImg = src =>
  new Promise(res => {
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.onload = () => res(i);
    i.onerror = () => res(null);
    i.src = src;
    setTimeout(() => res(null), 1200);
  });
// 紙の上の写真と小さな絵（svg）を、canvas に描ける形で用意する
async function cardPics(card) {
  const alt = new Map(),
    pics = [...card.querySelectorAll('img')];
  pics.forEach(i => (i.loading = 'eager'));
  await Promise.race([Promise.all(pics.map(i => i.decode().catch(() => {}))), wait(1200)]);
  await Promise.all(
    pics
      .filter(a => a.complete && !imgSafe(a))
      .map(async a => {
        const i = await corsImg(a.currentSrc || a.src);
        if (i && imgSafe(i)) alt.set(a, i);
      })
  );
  await Promise.all(
    [...card.querySelectorAll('svg')].map(async v => {
      const n = v.cloneNode(true),
        q = v.getBoundingClientRect(),
        st = getComputedStyle(v),
        i = new Image();
      n.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      n.setAttribute('width', q.width * 3);
      n.setAttribute('height', q.height * 3);
      const t = new XMLSerializer()
        .serializeToString(n)
        .replace(/var\((--[\w-]+)\)/g, (_, k) => st.getPropertyValue(k).trim())
        .replace(/currentColor/gi, st.color);
      i.src = 'data:image/svg+xml,' + encodeURIComponent(t);
      await i.decode().catch(() => {});
      if (i.naturalWidth) alt.set(v, i);
    })
  );
  return alt;
}
// 画面のノートの紙を、見えているとおりに絵にする
async function paintCard(card) {
  const alt = await cardPics(card);
  // 長いページは3倍だとiPhoneの絵の大きさの上限に近づくので、1200万画素までに収める
  const r = card.getBoundingClientRect(),
    S = Math.max(1, Math.min(TXS, Math.sqrt(12e6 / Math.max(1, r.width * r.height)))),
    c = document.createElement('canvas');
  c.width = Math.round(r.width * S);
  c.height = Math.round(r.height * S);
  c._s = S;
  const x = c.getContext('2d'),
    at = e => {
      const q = e.getBoundingClientRect();
      return { x: q.left - r.left, y: q.top - r.top, w: q.width, h: q.height };
    },
    clear = v => /^(transparent|rgba\(0, 0, 0, 0\))$/.test(v),
    // 紙の中のどこかで薄くしてあれば、そのとおりに薄く描く
    alpha = e => {
      let a = 1;
      for (; e && e !== card; e = e.parentElement) a *= +getComputedStyle(e).opacity;
      return a;
    },
    cover = (im, q) => {
      const iw = im.naturalWidth || im.width,
        ih = im.naturalHeight || im.height,
        k = Math.max(q.w / iw, q.h / ih);
      x.drawImage(im, (iw - q.w / k) / 2, (ih - q.h / k) / 2, q.w / k, q.h / k, q.x, q.y, q.w, q.h);
    };
  x.scale(S, S);
  paintPaper(x, 0, 0, r.width, r.height);
  card.querySelectorAll('.ent').forEach(e => {
    const q = at(e);
    paintPaper(x, q.x, q.y, q.w, q.h);
    // 罫線（css の .ptx::before・.ta と同じ）：文のうしろに引き、文の下の3行で消えていく
    const t = e.querySelector('.ptx:not(.sys),.ta');
    if (!t) return;
    const tq = at(t),
      l = parseFloat(getComputedStyle(t).lineHeight),
      ta = t.matches('.ta'),
      fade = !ta && !t.matches('.clamp') ? l * 3 : 0;
    x.save();
    x.beginPath();
    x.rect(q.x, q.y, q.w, ta ? tq.y + tq.h - q.y : q.h);
    x.clip();
    for (let y = l; y <= tq.h + fade + 1; y += l) {
      const a = fade ? Math.min(1, (tq.h + fade - y) / fade) : 1;
      x.fillStyle = `rgba(142,36,48,${0.24 * a})`;
      x.fillRect(tq.x, tq.y + y - 1, tq.w, 1);
    }
    x.restore();
  });
  card.querySelectorAll('.pn,.av,.ltr button,svg').forEach(e => {
    const q = at(e),
      st = getComputedStyle(e),
      o = alpha(e);
    if (!q.w || !o || st.visibility === 'hidden') return;
    const rad = Math.min(
      q.h / 2,
      st.borderRadius.endsWith('%') ? (parseFloat(st.borderRadius) / 100) * q.h : parseFloat(st.borderRadius) || 0
    );
    x.save();
    x.globalAlpha = o;
    x.beginPath();
    x.roundRect(q.x, q.y, q.w, q.h, rad);
    x.clip();
    if (!clear(st.backgroundColor)) {
      x.fillStyle = st.backgroundColor;
      x.fillRect(q.x, q.y, q.w, q.h);
    }
    const im = alt.get(e) || (e.tagName === 'IMG' && e.complete && e.naturalWidth && imgSafe(e) ? e : null);
    if (im) cover(im, q);
    else if (e.tagName === 'IMG') {
      x.fillStyle = '#5a5560';
      x.fillRect(q.x, q.y, q.w, q.h);
    }
    x.restore();
    if (e.matches('.ltr button')) {
      x.save();
      x.globalAlpha = o;
      x.strokeStyle = st.borderTopColor;
      x.lineWidth = 1;
      x.beginPath();
      x.roundRect(q.x + 0.5, q.y + 0.5, q.w - 1, q.h - 1, rad);
      x.stroke();
      x.restore();
    }
  });
  x.textAlign = 'left';
  x.textBaseline = 'alphabetic';
  // 行の真ん中から、字の下の線（ベースライン）まで。画面の字とぴったり重ねるため、字体の寸法から出す
  const mid = () => {
    const m = x.measureText('あ');
    return (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
  };
  const tw = document.createTreeWalker(card, NodeFilter.SHOW_TEXT),
    rg = document.createRange();
  let nd;
  while ((nd = tw.nextNode())) {
    const pe = nd.parentElement;
    if (!pe || pe.closest('svg,select,textarea,.rkm') || !nd.nodeValue.trim()) continue;
    const st = getComputedStyle(pe),
      o = alpha(pe);
    if (st.visibility === 'hidden' || st.display === 'none' || !o) continue;
    const clip = pe.closest('.ptx,.ph b')?.getBoundingClientRect();
    x.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
    x.fillStyle = st.color;
    x.globalAlpha = o;
    const dy = mid();
    let i = 0;
    for (const ch of chars(nd.nodeValue)) {
      const j = i;
      i += ch.length;
      if (!ch.trim() || ch === '\u200b') continue;
      rg.setStart(nd, j);
      rg.setEnd(nd, i);
      const q = rg.getClientRects()[0];
      if (!q || !q.width) continue;
      if (clip && (q.bottom > clip.bottom + 4 || q.right > clip.right + 1)) continue;
      x.fillText(ch, q.left - r.left, q.top - r.top + q.height / 2 + dy);
    }
  }
  // リアクションのハンコは、かたむけて押す
  card.querySelectorAll('.rkm').forEach(e => {
    const q = at(e),
      st = getComputedStyle(e);
    x.save();
    x.globalAlpha = +st.opacity;
    x.globalCompositeOperation = 'multiply';
    x.font = `${st.fontSize} ${st.fontFamily}`;
    x.textAlign = 'center';
    x.translate(q.x + q.w / 2, q.y + q.h / 2);
    x.rotate((-11 * Math.PI) / 180);
    x.fillText(e.textContent, 0, mid());
    x.restore();
  });
  x.globalAlpha = 1;
  // 書いている途中の紙は、入力らんの字も同じ行の分け方で描く
  const ta = card.querySelector('textarea');
  if (ta) {
    const F = letterFonts(card),
      q = at(ta),
      st = getComputedStyle(ta),
      l = parseFloat(st.lineHeight);
    x.save();
    x.beginPath();
    x.rect(q.x, q.y, q.w, q.h);
    x.clip();
    x.font = F.body.font;
    x.fillStyle = st.color;
    const dy = mid();
    F.lines.forEach((t, i) => x.fillText(t, q.x, q.y - ta.scrollTop + (i + 0.5) * l + dy));
    x.restore();
  }
  return c;
}
// ===== 手紙をひらく（2026-12-25）：一覧の封筒が、そのまま手元に来てひらき、もとの場所でカードになる。3Dは fx3d.js の makeOpenScene =====
// 「開封済み」のカードを、画面に出るとおりに絵にする。html を画面の外に置いて、場所を読みとって描く
async function paintLetter(html, size) {
  const box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = `position:fixed;left:-9999px;top:0;width:${size}px;height:${size}px;pointer-events:none`;
  box.innerHTML = html;
  const card = box.firstElementChild;
  card.removeAttribute('data-lt');
  card.removeAttribute('tabindex');
  document.body.append(box);
  try {
    phrase(card);
    const alt = await cardPics(card),
      S = Math.min(5, Math.max(3, 1.6 * (devicePixelRatio || 1))), // 手元で大きくなる分まで細かく
      r = card.getBoundingClientRect(),
      c = document.createElement('canvas'),
      x = c.getContext('2d'),
      at = e => {
        const q = e.getBoundingClientRect();
        return { x: q.left - r.left, y: q.top - r.top, w: q.width, h: q.height };
      };
    c.width = c.height = Math.round(size * S);
    x.scale(S, S);
    x.beginPath();
    x.roundRect(0, 0, size, size, parseFloat(getComputedStyle(card).borderTopLeftRadius) || 0);
    x.clip();
    paintPaper(x, 0, 0, size, size);
    // 三つ折りの折り目（css の .lpc と同じ）
    for (const f of [size / 3, (size * 2) / 3]) {
      const g = x.createLinearGradient(0, f - 9, 0, f),
        l = x.createLinearGradient(0, f, 0, f + 8);
      g.addColorStop(0, 'rgba(96,70,40,0)');
      g.addColorStop(1, 'rgba(96,70,40,.07)');
      l.addColorStop(0, 'rgba(255,255,255,.4)');
      l.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
      x.fillRect(0, f - 9, size, 9);
      x.fillStyle = l;
      x.fillRect(0, f, size, 8);
    }
    // 罫線
    const lr = card.querySelector('.lpr'),
      rw = parseFloat(getComputedStyle(lr).getPropertyValue('--rw')) || 24,
      q0 = at(lr);
    x.fillStyle = 'rgba(142,36,48,.22)';
    for (let y = rw; y <= q0.h + 0.5; y += rw) x.fillRect(q0.x, q0.y + y - 1, q0.w, 1);
    // アイコン・写真・小さな絵
    for (const e of card.querySelectorAll('.ltca,img,svg')) {
      const q = at(e),
        st = getComputedStyle(e);
      if (!q.w || st.visibility === 'hidden') continue;
      const im = alt.get(e) || (e.tagName === 'IMG' && e.naturalWidth && imgSafe(e) ? e : null),
        round = e.closest('.ltca') ? q.w / 2 : parseFloat(st.borderTopLeftRadius) || 0;
      x.save();
      x.beginPath();
      x.roundRect(q.x, q.y, q.w, q.h, round);
      x.clip();
      if (e.tagName !== 'svg') {
        x.fillStyle = e.tagName === 'IMG' && !im ? '#ddd2c0' : st.backgroundColor;
        x.fillRect(q.x, q.y, q.w, q.h);
      }
      if (im) {
        const iw = im.naturalWidth || im.width,
          ih = im.naturalHeight || im.height,
          k = Math.max(q.w / iw, q.h / ih);
        x.drawImage(im, (iw - q.w / k) / 2, (ih - q.h / k) / 2, q.w / k, q.h / k, q.x, q.y, q.w, q.h);
      }
      x.restore();
    }
    // 字
    const tw = document.createTreeWalker(card, NodeFilter.SHOW_TEXT),
      rg = document.createRange();
    x.textBaseline = 'alphabetic';
    for (let n; (n = tw.nextNode());) {
      const pe = n.parentElement,
        st = getComputedStyle(pe);
      if (pe.closest('svg') || st.visibility === 'hidden' || st.display === 'none' || !n.data.trim()) continue;
      const ink = inkOf(pe),
        bx = pe.closest('.lpt p,.lph b'), // はみ出した分は「…」になる
        cut = bx && (bx.scrollHeight > bx.clientHeight + 2 || bx.scrollWidth > bx.clientWidth + 1),
        lim = bx && bx.getBoundingClientRect(),
        mk = document.createElement('i');
      let op = 1,
        bot = 1e9; // これより下は、はみ出して見えない
      for (let e = pe; e !== card; e = e.parentElement) {
        const c = getComputedStyle(e);
        op *= +c.opacity;
        if (c.overflowY !== 'visible') bot = Math.min(bot, e.getBoundingClientRect().bottom);
      }
      if (!op) continue;
      // 字の足もとの高さ。高さ0の印を行のはじめに置いて読む。まん中にそろえる箱（flex・grid）の中では、書体の寸法から出す
      let foot = null;
      if (!/flex|grid/.test(st.display)) {
        mk.style.cssText = 'display:inline-block;width:0;height:0';
        pe.insertBefore(mk, n);
        foot = mk.getBoundingClientRect().bottom;
        mk.remove();
      }
      x.font = ink.font;
      try {
        x.letterSpacing = ink.ls;
      } catch (_) {}
      x.fillStyle = ink.color;
      x.globalAlpha = op;
      let i = 0,
        top = null,
        out = [];
      for (const t of letterParts(n.data)) {
        let cur = null;
        for (const ch of t) {
          rg.setStart(n, i);
          rg.setEnd(n, (i += ch.length));
          const q = rg.getClientRects()[0];
          if (!q || !q.width) {
            if (cur) cur.t += ch;
            continue;
          }
          top ??= q.top;
          if (foot === null) {
            const m = x.measureText('あ');
            foot = q.top + (q.height + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
          }
          if (q.top + q.height / 2 > bot) continue;
          if (cur && Math.abs(q.top - cur.top) < 4) {
            cur.t += ch;
            cur.r = Math.max(cur.r, q.right);
          } else out.push((cur = { t: ch, l: q.left, r: q.right, top: q.top }));
        }
      }
      if (cut && out.length) {
        const w = x.measureText('…').width,
          y = Math.max(...out.map(o => o.top));
        while (out.length > 1 && out.at(-1).r + w > lim.right + 1) out.pop();
        out.push({ t: '…', l: out.at(-1).r, top: y });
      }
      for (const o of out) if (o.t.trim()) x.fillText(o.t, o.l - r.left, foot - r.top + o.top - top);
      x.globalAlpha = 1;
    }
    return c;
  } finally {
    box.remove();
  }
}
let openScene = null;
// 押した瞬間に引っかからないよう、ひらける手紙があるときは先に作っておく
async function readyOpen() {
  const w = innerWidth,
    h = innerHeight;
  if (openScene && !openScene.lost && openScene.w === w && openScene.h === h) return openScene;
  const M = await loadFx3d(),
    wax = new Image();
  wax.src = 'img/wax-b.webp';
  await wax.decode();
  dropOpen();
  return (openScene = M.makeOpenScene({ w, h, wax }));
}
function dropOpen() {
  if (openScene && !openScene.busy) {
    openScene.dispose();
    openScene = null;
  }
}
// el: 一覧の封筒（.tne）、html: ひらいたあとのカード。終わったら、3Dの紙を消す関数を返す。3Dが使えなければ null
async function openLetterFx(el, html) {
  let S, d;
  const evp = el.querySelector('.evp');
  try {
    S = await Promise.race([
      Promise.all([readyOpen(), paintLetter(html, el.getBoundingClientRect().width)]).then(([a, c]) => {
        if (!a.busy) a.setPaper(c);
        return a;
      }),
      wait(2500).then(() => {
        throw 'slow';
      })
    ]);
    if (!el.isConnected || S.busy) {
      S = null;
      return null;
    }
    S.busy = true;
    d = fxLayer('<i class="dm"></i>', 'fxopen');
    d.append(S.canvas);
    const dm = d.firstElementChild,
      slot = () => {
        const q = el.getBoundingClientRect(),
          e = evp.getBoundingClientRect();
        return { x: q.left, y: q.top, s: q.width, ey: e.top + e.height / 2 };
      };
    S.stateAt(0, slot());
    // 一覧の封筒の上に3Dの封筒を重ねて、止まっている間に入れかえる
    await S.canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 90, fill: 'both' }).finished.catch(() => {});
    evp.style.visibility = 'hidden';
    await new Promise(done => {
      const t0 = performance.now(),
        tick = () => {
          const t = (performance.now() - t0) / 1000;
          if (S.lost || !el.isConnected) return done();
          S.slow();
          dm.style.opacity = S.stateAt(Math.min(t, S.END), slot());
          t < S.END ? requestAnimationFrame(tick) : done();
        };
      requestAnimationFrame(tick);
    });
  } catch (e) {
    console.warn('open', e);
    d?.remove();
    if (S) S.busy = false;
    evp.style.visibility = '';
    return null;
  }
  return async () => {
    if (el.isConnected || !S.lost)
      await d.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'both' }).finished.catch(() => {});
    d.remove();
    S.busy = false;
  };
}
async function openNoteFx(n, from, d, covered) {
  const card = $('#vw .paper');
  if (RM || !card) return;
  let M;
  try {
    M = await Promise.race([
      loadFxNote(),
      wait(2500).then(() => {
        throw 0;
      })
    ]);
  } catch (e) {
    return;
  }
  const W = innerWidth,
    H = innerHeight;
  let r = card.getBoundingClientRect();
  // 本の形は思い出の本と同じ縦横（約1:1.48）。読む画面が縦に長いときは、上の部分だけを本のページにする
  // ページは上から書かれて見えるように：新しい日記まで紙の上の部分に入るなら一番上へ、入らなければ新しい日記が上に来るようにスクロールしてから、見えている部分を本のページにする
  const vw = $('#vw'),
    en = card.querySelector(`.ent[data-en="${n}"]`);
  if (vw) {
    const c0 = card.getBoundingClientRect(),
      v0 = vw.getBoundingClientRect(),
      cap = Math.min(v0.height, c0.width * 1.6);
    if (!en || en.getBoundingClientRect().bottom - c0.top <= cap) vw.scrollTop = 0;
    else vw.scrollTop += en.getBoundingClientRect().top - v0.top - 12;
  }
  r = card.getBoundingClientRect();
  const vb = (vw || card).getBoundingClientRect(),
    vt = Math.max(r.top, vb.top),
    vbt = Math.min(r.bottom, vb.bottom);
  const full = await paintCard(card),
    rh = Math.max(40, Math.min(vbt - vt, r.width * 1.6)),
    rr = { left: r.left, top: vt, width: r.width, height: rh, right: r.right, bottom: vt + rh };
  const right = document.createElement('canvas');
  right.width = full.width;
  right.height = Math.round(rh * full._s);
  right.getContext('2d').drawImage(full, 0, -Math.round((vt - r.top) * full._s));
  const lc = document.createElement('canvas');
  lc.width = right.width;
  lc.height = right.height;
  const lx = lc.getContext('2d');
  lx.scale(full._s, full._s);
  paintPaper(lx, 0, 0, r.width, rh);
  const cover = card.closest('.nb');
  const nm = from ? (from === me ? 'あなた' : nameOf(from, d) + 'さん') : '';
  const f = fxLayer(
    `<div class="stg3"></div><p class="fxt fxtop">${nm ? `<b>${esc(nm)}から届きました</b>` : ''}</p>`,
    'fxnote fxopen'
  );
  let S;
  try {
    S = M.makeNoteScene(f.querySelector('.stg3'), {
      w: W,
      h: H,
      rect: rr,
      right,
      left: lc,
      shine: false
    });
  } catch (e) {
    f.remove();
    return;
  }
  const back = cover ? [...cover.querySelectorAll('.tk,.dn')] : []; // 日付と写真は、紙が置かれてから出てくる
  f.style.background = 'radial-gradient(120% 70% at 50% 40%,#34261e,#0a0909 62%)';
  S.canvas.style.opacity = '0';
  fade(f, 0, 1, { duration: 320 })
    .finished.catch(() => {})
    .then(() => {
      card.style.visibility = 'hidden';
      if (cover) cover.style.opacity = '0';
      back.forEach(e => (e.style.visibility = 'hidden'));
      covered && covered();
    });
  S.stateAt(S.END);
  const bx = S.bookBox(),
    cv = S.canvas;
  cv.style.transformOrigin = `${bx.x + bx.w / 2}px ${bx.y + bx.h / 2}px`;
  cv.style.transition = 'none';
  cv.style.transform = `translate(0,${-(bx.y + bx.h)}px) scale(.25) rotate(-12deg)`;
  await Promise.race([S.ready, wait(600)]);
  S.stateAt(S.END); // 表紙の輪が読みこまれてから見せる
  // 本が手前にそっと置かれる（下からすべりこんで止まる。はねたり光ったりはしない）
  cv.style.transition = 'none';
  cv.style.transform = `translate(0,${H - bx.y + 20}px)`;
  await wait(30);
  f.classList.add('done');
  cv.style.transition = 'transform .6s cubic-bezier(.2,.7,.25,1),opacity .2s';
  cv.style.opacity = '1';
  cv.style.transform = 'none';
  await wait(560);
  try {
    sfxPatan();
  } catch (e) {}
  await wait(220);
  cv.style.transition = 'none';
  // 書き終えたときの動きを逆に再生：本がひらき、相手のページへだんだん近づいて、そのまま読む画面に戻る
  const T0 = performance.now(),
    END = S.END,
    P1 = END - 380,
    DV = 900,
    rad = parseFloat(getComputedStyle(vw || card).borderTopRightRadius) || 0;
  await new Promise(res => {
    const tick = () => {
      const t = performance.now() - T0;
      let tt;
      if (t < P1) tt = END - t;
      else {
        const u = Math.min(1, (t - P1) / DV);
        tt = 380 * (1 - (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2));
      }
      S.stateAt(tt);
      pageClip(cv, rr, W, H, rad, tt);
      if (tt < 300) f.classList.remove('done');
      if (cover) cover.style.opacity = tt < 14 ? 1 - tt / 14 : 0; // ページが元の場所に着くころ、画面の紙が出てくる
      if (tt < 260) {
        const A = Math.max(0, tt - 10) / 250;
        f.style.background = `radial-gradient(120% 70% at 50% 40%,rgba(52,38,30,${A}),rgba(10,9,9,${A}) 62%)`;
      }
      tt > 0 ? requestAnimationFrame(tick) : res();
    };
    requestAnimationFrame(tick);
  });
  card.style.visibility = '';
  if (cover) cover.style.opacity = '';
  back.forEach(e => (e.style.visibility = ''));
  tuck(cover, null, 120);
  f.style.transition = 'opacity .35s';
  f.style.opacity = '0';
  await wait(360);
  f.remove();
  S.dispose();
}
window.DuariFx = { sealFx: (t, o) => sealFx(t, o), sendFx: t => sendFx(t) };
async function openBook(btn, items, label, md) {
  if (btn._op) return;
  btn._op = 1;
  await sign(items.flatMap(x => [x.photo, ...(x.bits || []).map(b => b.p)]).filter(Boolean));
  btn._op = 0;
  if (!btn.isConnected) return; // 写真は、ひらく本の分だけ用意する
  const img = btn.querySelector('img'),
    r = img.getBoundingClientRect(),
    m = +btn.dataset.k.split('-')[1];
  const L = [...items].sort((a, b) => (String(a.day) < String(b.day) ? -1 : 1));
  const n = L.length;
  let W = Math.min(innerWidth * 0.76, 380),
    H = W / 0.744;
  if (H > innerHeight - 210) {
    H = innerHeight - 210;
    W = H * 0.744;
  }
  const X0 = (innerWidth - W) / 2,
    X = Math.min(innerWidth - W - 14, X0 + W * 0.42),
    Y = Math.max(70, (innerHeight - H) / 2 - 24);
  const wd = '日月火水木金土';
  const dl = x => {
    const [yy, mm, dd] = String(x.day).split('-');
    const t = new Date(+yy, +mm - 1, +dd);
    return `${+mm}月${+dd}日<small>（${wd[t.getDay()]}）</small>`;
  };
  const pics = x => {
    const P = (x.bits ? x.bits.map(b => b.p) : [x.photo]).filter(p => p && src(p));
    return P.length > 1
      ? `<div class="pis">${P.map(p => `<img src="${esc(src(p))}" alt="">`).join('')}</div>`
      : P.length
        ? `<img class="pi" src="${esc(src(P[0]))}" alt="">`
        : '';
  };
  const leaves = [
    `<div class="lf cv" style="z-index:${n + 2}"><div class="fr"><img src="img/bookf-${m}.webp" alt=""></div><div class="bk2"></div></div>`
  ]
    .concat(
      L.map(
        (x, k) =>
          `<div class="lf" style="z-index:${n + 1 - k}"><div class="fr pgx"><div class="ph">${dl(x)}</div>${pics(x)}${x.bits ? bitRows(x.bits) : `<p>${esc(x.body)}</p>`}<span class="pn">${k + 1}</span></div><div class="bk2 pb"></div></div>`
      )
    )
    .join('');
  const T0 = `translate(${r.left - X0}px,${r.top - Y}px) scale(${r.width / W},${r.height / H})`;
  const d = fxLayer(
    `<div class="fly" style="left:${X0}px;top:${Y}px;width:${W}px;height:${H}px;transform:${T0}"><img class="fa" src="${esc(img.getAttribute('src'))}" alt=""><img class="fb" src="img/bookf-${m}.webp" alt=""></div>
    <div class="rd" style="left:${X0}px;top:${Y}px;width:${W}px;height:${H}px"><div class="lf end"><div class="fr pgx"><div class="ph">${esc(label)}</div><p class="fin">おしまい。<br>${n}ページ書きました。</p></div></div>${leaves}</div>
    <div class="rdi" style="top:${Y + H + 18}px"><b id="rdN"></b><span>左右でめくる・上下で閉じる</span></div><button class="bkx bkm" aria-label="このページのその他の操作" hidden>${IC.more}</button><button class="bkx" id="bkX" aria-label="閉じる">${IC.close}</button>`,
    'fxbook'
  );
  img.style.visibility = 'hidden';
  const fly = d.querySelector('.fly'),
    rd = d.querySelector('.rd'),
    lf = [...rd.querySelectorAll('.lf:not(.end)')];
  let at = 0,
    closing = false;
  const lab = () => {
    d.querySelector('.bkm').hidden = at === 0 || at > n;
    const e = d.querySelector('#rdN');
    if (e) e.innerHTML = at === 0 ? esc(label) : at > n ? 'おしまい' : `${at} / ${n}`;
  };
  // 読んでいる紙は、止まっているあいだだけ平らにする。立体のままだと、長い手紙を指で動かせない
  let flat = 0;
  const still = () => {
    clearTimeout(flat);
    lf.forEach(e => e.classList.remove('still'));
    if (!closing) flat = setTimeout(() => lf[at]?.classList.add('still'), RM ? 0 : 720);
  };
  const turn = k => {
    const e = lf[k];
    clearTimeout(e._t);
    e.style.zIndex = 200 + k;
    e.style.setProperty('--o', k);
    e.classList.add('turned');
  };
  const back = k => {
    const e = lf[k];
    e.style.zIndex = 400 + k;
    e.classList.remove('turned');
    e._t = setTimeout(() => {
      e.style.zIndex = n + 2 - k;
    }, 720);
  };
  const next = () => {
    if (at > n || closing) return;
    turn(at);
    at++;
    still();
    lab();
    try {
      hap(1);
    } catch (e) {}
  };
  const prev = () => {
    if (at <= 0 || closing) return;
    at--;
    back(at);
    still();
    lab();
    try {
      hap(1);
    } catch (e) {}
  };
  const ap = $('#app');
  ap && ap.classList.add('recede');
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  d.classList.add('dim', 'go');
  fly.style.transform = 'none';
  await wait(RM ? 0 : 560);
  d.classList.add('flat');
  rd.classList.add('slide');
  rd.style.transform = `translateX(${X - X0}px)`;
  lab();
  next();
  let sx = null,
    sy = 0,
    oy = 0; // 上下に引いた分
  rd.onpointerdown = e => {
    sx = e.clientX;
    sy = e.clientY;
  };
  rd.onpointercancel = () => {
    sx = null;
  };
  /* 長い手紙を上下に動かしたとき */ rd.onpointerup = e => {
    if (sx == null) return;
    const dx = e.clientX - sx,
      dy = Math.abs(e.clientY - sy);
    sx = null;
    if (dy > 12 && dy > Math.abs(dx)) return; // 縦の動きでは、めくらない
    if (dx < -30) next();
    else if (dx > 30) prev();
    else (e.clientX - X > W * 0.25 ? next : prev)();
  };
  // 上か下に引くと、本が指についてきて、離すと棚へ戻る（2026-12-26 ユーザー「上にスワイプしたら閉じれるように」）
  const dim = a => d.style.setProperty('--pull', a),
    hold = (y, tr) => {
      oy = y;
      rd.style.transition = tr ? '' : 'none';
      rd.style.transform = `translate(${X - X0}px,${y}px)`;
      d.classList.toggle('held', !tr);
      dim(1 - Math.min(1, Math.abs(y) / 220));
    };
  let g = null;
  d.addEventListener(
    'touchstart',
    e => {
      if (g?.on) hold(0, true);
      g = null;
      if (e.touches.length > 1 || closing || !d.matches('.flat') || e.target.closest('.bkx')) return;
      const t = e.touches[0],
        b = [...(e.target.closest('.pgx')?.querySelectorAll(':scope > p, :scope > .bts') || [])].find(
          x => x.contains(e.target) && x.scrollHeight > x.clientHeight + 1
        );
      g = {
        x: t.clientX,
        y: t.clientY,
        // 長い手紙は、読み終わりより下・読みはじめより上へ引いたときだけ、本を動かす
        up: !b || b.scrollTop + b.clientHeight >= b.scrollHeight - 1,
        down: !b || b.scrollTop <= 0,
        P: []
      };
    },
    { passive: true }
  );
  d.addEventListener(
    'touchmove',
    e => {
      if (!g || closing) return;
      const x = e.touches[0].clientX - g.x,
        y = e.touches[0].clientY - g.y;
      if (!g.on) {
        if (Math.abs(x) >= Math.abs(y) || !(y < 0 ? g.up : g.down)) {
          if (Math.hypot(x, y) > 8) g = null;
          return;
        }
        if (e.cancelable) e.preventDefault();
        if (Math.abs(y) < 6) return;
        g.on = true;
        sx = null; // 引いたあと元の場所で離しても、めくらない
        g.y += Math.sign(y) * 6;
      }
      if (e.cancelable) e.preventDefault();
      const v = e.touches[0].clientY - g.y;
      g.P.push([performance.now(), v]);
      while (g.P.length > 2 && g.P.at(-1)[0] - g.P[0][0] > 90) g.P.shift();
      hold(v);
    },
    { passive: false }
  );
  const drop = go => {
    const t = g;
    g = null;
    if (!t?.on || closing) return;
    const [t1, y1] = t.P[0],
      s = Math.sign(oy) || 1,
      v = ((oy - y1) * s) / Math.max(1, performance.now() - t1);
    if (go && v > -0.2 && Math.abs(oy) > 24 && (Math.abs(oy) > 80 || v > 0.4)) {
      rd.style.transition = '';
      d.classList.remove('held');
      close();
    } else hold(0, true);
  };
  d.addEventListener('touchend', () => drop(true));
  d.addEventListener('touchcancel', () => drop(false));
  const close = async () => {
    if (closing) return;
    closing = true;
    still();
    // 引いて閉じるときは、引いた場所で本を閉じて、そこから棚へ戻す
    const rest = oy ? `translateY(${oy}px)` : '';
    d.classList.add('shut');
    if (at > 0 && !RM) {
      lf.forEach(e => {
        clearTimeout(e._t);
        e.classList.remove('turned');
      });
      rd.style.transform = rest;
      await wait(330);
      lf.forEach((e, k) => {
        e.style.zIndex = n + 2 - k;
      });
      await wait(400);
    }
    lf.forEach((e, k) => {
      e.classList.add('nt');
      e.classList.remove('turned');
      e.style.zIndex = n + 2 - k;
    });
    rd.classList.remove('slide');
    rd.style.transform = rest;
    at = 0;
    if (rest) {
      fly.style.transition = 'none';
      fly.style.transform = rest;
      fly.offsetWidth;
      fly.style.transition = '';
    }
    await wait(RM ? 0 : 60);
    d.classList.remove('flat');
    await wait(RM ? 0 : 120);
    const r2 = img.getBoundingClientRect();
    d.classList.remove('go');
    fly.style.transform = `translate(${r2.left - X0}px,${r2.top - Y}px) scale(${r2.width / W},${r2.height / H})`;
    d.classList.remove('dim');
    ap && ap.classList.remove('recede');
    await wait(RM ? 0 : 560);
    img.style.visibility = '';
    d.remove();
  };
  // いま開いているページの手紙を消す
  d.querySelector('.bkm').onclick = () => {
    const x = L[at - 1];
    if (x)
      sheet([
        {
          label: '消す',
          red: true,
          go: () =>
            deleteLetter(x, async () => {
              await close();
              if (view === 'me') loadMems();
            })
        }
      ]);
  };
  d.querySelector('#bkX').onclick = close;
  d.onclick = e => {
    if (e.target === d) close();
  };
  layer(d, close);
}
