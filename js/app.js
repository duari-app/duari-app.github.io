// いちばん最後に読みこむ：アドレス（#…）に合わせて画面を出し、アプリを始める

// いま画面に出ているものと、次に出すものの深さで、動く向きを決める（2026-12-23）
let shown = null;
// 戻ったときとタブを移ったときは、前に見ていた所から出す（iPhoneの標準アプリと同じ）。先へ進んだときは、いつも上から
const spots = {};
history.scrollRestoration = 'manual';
let spotOff = null;
function toSpot(y) {
  scrollTo(0, y);
  // 帯の題も、送ったあとの形で出しておく
  navFold();
  $('#app>.nav')
    ?.getAnimations({ subtree: true })
    .forEach(a => a.finish());
  if (Math.abs(scrollY - y) < 2) return;
  // 中身があとから届く画面は、のびるのを待って合わせる。先にさわられたら、やめる
  const ro = new ResizeObserver(() => {
      scrollTo(0, y);
      if (Math.abs(scrollY - y) < 2) spotOff?.();
    }),
    t = setTimeout(() => spotOff?.(), 3000);
  spotOff = () => {
    ro.disconnect();
    clearTimeout(t);
    spotOff = null;
  };
  ro.observe(app);
}
addEventListener('touchstart', () => spotOff?.(), { passive: true, capture: true });
addEventListener('wheel', () => spotOff?.(), { passive: true });
const depth = h =>
  /^(account|stranger|admin-.+|set-.+|lm-.{36}-.+)$/.test(h)
    ? 2
    : /^(d-|lm-|news|asks|start|settings|follows|admin|today)/.test(h)
      ? 1
      : 0;
function route() {
  const h = location.hash.slice(1),
    a = shown,
    b = h || 'home';
  if (swapEnd) swapEnd();
  if (a != null && a !== b) spots[a] = scrollY;
  spotOff?.();
  // 手紙を書く画面は、読みこんでから自分で画面を出す（openToday）。もどるときは、紙が元の場所に戻る動きを openHome がつける
  if (b === 'today' && ready && me) {
    route0();
    return;
  }
  const bk = /^lm-.{36}/.test(a) && a.slice(0, 39) === b.slice(0, 39) && (a.slice(40) || b.slice(40)); // 同じ場所の、並ぶ本と1冊のあいだ
  const kind =
    a == null || a === b || lmLand // lmLand：いま作った本へ。書いた紙がそのままおりる
      ? null
      : bk
        ? 'zoom'
        : a === 'today'
          ? $('.tdw.sealing')
            ? 'fade'
            : b === 'home' && !RM && !swiped
              ? null
              : 'down'
          : depth(b) > depth(a)
            ? 'push'
            : depth(b) < depth(a)
              ? 'pop'
              : 'fade';
  shown = b;
  const draw = () => {
    app.classList.remove('fit', 'sent', 'lm');
    route0(a === b);
    if (spots[b] && a !== b && a !== 'today' && depth(b) <= depth(a || '')) toSpot(spots[b]);
  };
  swap(kind, draw, bk);
}
function route0(same) {
  const h = location.hash.slice(1);
  const m = h.match(/^d-([A-Za-z0-9]{6})$/);
  if (/access_token=|error_description=/.test(h)) return;
  if (!same) window.scrollTo(0, 0);
  if (ready && me && !myProf().name && h !== 'me') {
    if (m || FL.test(h)) ls.set('after', h);
    location.hash = 'me';
    return;
  }
  if (m && ready && me) return openDiary(m[1].toUpperCase());
  if (FL.test(h) && ready && me) return openGuest(h.slice(2));
  const lm = h.match(/^lm-([0-9a-f-]{36})(?:-(0|[0-9a-f-]{36}))?$/); // 場所に並ぶ本。後ろに本があれば、その1冊
  if (lm && ready && me) return openLandmark(lm[1], lm[2]);
  if (h === 'news' && ready && me) return openNews();
  if (h === 'places') return openPlaces();
  if (h === 'shelf') return openShelf();
  if (h === 'asks' && ready && me) return openAsks();
  if (h === 'start') return openStart();
  if (h === 'write' && ready && me) return openWrite();
  if (h === 'today' && ready && me) return openToday();
  if (h === 'follows' && ready && me) return openFollows();
  if (h === 'stranger' && STRANGERS) return openStranger();
  if (h === 'me' && ready && me) return openMe();
  if (h === 'about') {
    location.replace('#settings');
    return;
  }
  if (h === 'settings' && ready && me) return openSettings();
  if (h === 'account' && ready && me) return openAccount();
  const st = {
    'set-push': openSetPush,
    'set-privacy': openSetPrivacy,
    'set-data': openSetData,
    'set-about': openSetAbout
  }[h];
  if (st && ready && me) return st();
  if (/^admin(-[a-z]+)?$/.test(h) && isOwner) return openAdmin(h.slice(6));
  openHome();
}
window.addEventListener('hashchange', route);
['contextmenu', 'dragstart', 'selectstart'].forEach(ev =>
  document.addEventListener(ev, e => {
    if (e.target && e.target.classList && e.target.classList.contains('ns')) e.preventDefault();
  })
);
// 電波がもどったら、読めなかった画面だけ読み直す
addEventListener('online', () => {
  if (!ready) return;
  if (view === 'home' && Object.values(urls).includes(null)) openHome();
  document.querySelectorAll('[data-re]').forEach(b => b.click());
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !ready) return;
  syncTz().then(wake);
});
function wake() {
  if (view === 'shelf')
    refreshInfo()
      .then(drawShelf)
      .catch(() => {});
  else if (
    view === 'home' &&
    (!homeC || homeC.k !== homeKey() || Date.now() - homeAt > 6e4) &&
    !paperOn &&
    !document.querySelector('.tne.op')
  )
    openHome();
  else if (view === 'diary' && !cur.writing && cur.reload) cur.reload();
}
openHome();

// ===== はじめての人向けの使い方案内（1画面ずつ「次へ」で進む）=====
// 最初の流れ（2026-12-25 ユーザー決定「物語が先、登録はあと」）：物語 → 輪を長押し → 登録（authGate）→ ペンネームとID → 説明書の基本編 → 友だちをさそう（showInvite）
// さそうリンクから来た人だけは、登録 → 友だちになる → 物語 → 輪 → 説明書。途中の印は ls の stSeen（物語を見た）・intro（登録が先だった人）・tourSeen（終わった）
const intro = { ring: false };
const introOn = () => !!ls.get('intro', 0) && !ls.get('tourSeen', 0);
function startStory() {
  location.href = 'story.html?first=1&v=' + Date.now();
}
// 押し終えた封ろうが、うしろで待っている登録の画面のロゴの場所まで上がっていき、そのまま輪に変わる
async function toGate(el) {
  for (let i = 0; i < 100 && !document.querySelector('#gate.on'); i++) await wait(50); // 電波が弱くて、まだ出ていないとき
  intro.ring = false;
  const gm = $('#gate .gm'),
    t = el.querySelector('#tour');
  if (gm && !RM) {
    const bg = document.createElement('div'),
      a = t.getBoundingClientRect(),
      b = gm.getBoundingClientRect(),
      o = { duration: 640, easing: 'cubic-bezier(.6,0,.16,1)', fill: 'forwards' };
    bg.className = 'wbg';
    el.prepend(bg);
    el.classList.add('fly');
    bg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, delay: 160, easing: 'ease-in-out', fill: 'both' });
    gm.animate([{ opacity: 0 }, { opacity: 0, offset: 0.72 }, { opacity: 1 }], { duration: 640 });
    t.animate(
      [
        { transform: 'none' },
        {
          transform: `translate(${b.left + b.width / 2 - a.left - a.width / 2}px,${b.top + b.height / 2 - a.top - a.height / 2}px) scale(${b.width / a.width})`
        }
      ],
      o
    );
    await t.animate([{ opacity: 1 }, { opacity: 1, offset: 0.72 }, { opacity: 0 }], { duration: 640, fill: 'forwards' })
      .finished;
  }
  el.remove();
}
function showRing() {
  // 最初のようこそ案内と同じ、封ろうにスタンプを押しこむ動き（見た目は #tour .seal の決まりをそのまま使う。2026-12-22 ユーザー決定）
  intro.ring = true;
  const fresh = !ls.get('intro', 0) && !ls.get('tourSeen', 0); // まだ登録していない人。押すと、うしろの登録の画面が出る
  const el = document.createElement('div');
  el.id = 'wel';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'はじめる');
  el.innerHTML = `<h1 class="w1">ここからは、<br>あなたの番。</h1><div id="tour" class="inw"><div class="seal" role="button" tabindex="0" aria-label="長押しして、はじめる"><div class="core"><img class="rk" src="mark.png" alt=""><img class="wx" src="img/wax-b.webp" alt=""><div class="stp"><img src="img/stamp-g2.webp" alt=""></div>${SEAL_FX}</div></div></div><p class="wh">長押し</p><p class="w2" role="status"></p>`;
  document.body.appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
  const seal = el.querySelector('.seal'),
    DROP = 420,
    DUR = 1150;
  let t0 = 0,
    raf = 0,
    hit = false,
    done = false,
    held = false,
    lastTick = 0;
  const setF = f => {
    seal.style.setProperty('--fx', f % 6);
    seal.style.setProperty('--fy', (f / 6) | 0);
  };
  const tick = now => {
    if (!hit) setF(Math.max(0, Math.min(29, Math.floor(((now - t0) / DROP) * 30))));
    if (!hit && now - t0 >= DROP) {
      hit = true;
      hap(2);
      seal.classList.add('hit');
    }
    const p = Math.max(0, Math.min(1, (now - t0 - DROP) / DUR));
    seal.style.setProperty('--p', p);
    if (navigator.vibrate && hit && now - lastTick > 150 - 110 * p) {
      lastTick = now;
      navigator.vibrate(8);
    }
    if (p >= 1) {
      fin();
      return;
    }
    raf = requestAnimationFrame(tick);
  };
  const down = e => {
    if (done || held) return;
    if (e.cancelable) e.preventDefault();
    held = true;
    hit = false;
    setF(0);
    seal.classList.remove('hit');
    seal.classList.add('hold');
    el.classList.add('hold');
    t0 = performance.now();
    raf = requestAnimationFrame(tick);
  };
  const up = () => {
    if (done || !held) return;
    held = false;
    cancelAnimationFrame(raf);
    hit = false;
    seal.classList.remove('hold', 'hit');
    el.classList.remove('hold');
    seal.style.setProperty('--p', 0);
  };
  const fin = () => {
    done = true;
    hap(3);
    if (!fresh) {
      ls.set('tourSeen', 1);
      ls.set('intro', 0);
    }
    el.classList.remove('hold');
    el.classList.add('go');
    const t1 = performance.now() + 80,
      lift = n => {
        const u = Math.max(0, (n - t1) / 380);
        setF(Math.max(0, 29 - Math.floor(u * u * 30)));
        if (u < 1) requestAnimationFrame(lift);
      };
    requestAnimationFrame(lift);
    seal.classList.add('pop');
    if (fresh) {
      setTimeout(() => toGate(el), 900);
      return;
    }
    setTimeout(
      () => {
        el.querySelector('.w2').textContent = '使い方を説明します';
        el.classList.add('say');
      },
      RM ? 0 : 640
    );
    setTimeout(() => el.classList.add('bye'), 2500);
    setTimeout(() => {
      location.href = 'guide.html?first=1';
    }, 2850);
  };
  el.addEventListener('touchstart', down, { passive: false });
  el.addEventListener('touchend', up);
  el.addEventListener('touchcancel', up);
  el.addEventListener('mousedown', e => {
    if (!('ontouchstart' in window)) down(e);
  });
  addEventListener('mouseup', () => {
    if (!('ontouchstart' in window)) up();
  });
  el.addEventListener('contextmenu', e => e.preventDefault());
  seal.onkeydown = e => {
    if ((e.key === 'Enter' || e.key === ' ') && !done) {
      e.preventDefault();
      cancelAnimationFrame(raf);
      seal.classList.add('hit');
      fin();
    }
  };
}

if ((/^#d-[A-Za-z0-9]{6}$/.test(location.hash) || FL.test(location.hash.slice(1))) && !ls.get('tourSeen', 0))
  ls.set('after', location.hash.slice(1));
const guided = location.hash === '#guidedone';
if (location.hash === '#storydone') {
  dropHash();
  ls.set('stSeen', 1);
  showRing();
} else if (guided) dropHash();

(async () => {
  if (!CFG.url || !CFG.key || !window.supabase) {
    failMsg = window.supabase ? NOSETUP : NOCONN;
    route();
    return;
  }
  sb = window.supabase.createClient(CFG.url, CFG.key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      ...(ls.get('testoff', 0) ? { storage: TESTSEAT } : {})
    }
  });
  try {
    let {
      data: { session }
    } = await sb.auth.getSession();
    if (session && !seatOK(session.user?.email)) {
      await sb.auth.signOut({ scope: 'local' });
      session = null;
    }
    // 前のアドレス：まだメールのない人は、ここで先にアカウントをつくる（記録がこの端末のログインにしか結びついていないため）。それから新しいほうへ
    if (MOVED) {
      const anon = !!session?.user?.is_anonymous;
      if (anon) {
        hideSplash();
        await authGate(session);
      }
      if (anon || STANDALONE) {
        hideSplash();
        movedGate();
      } else location.replace(MOVED + location.hash);
      return;
    }
    if (!session || session.user?.is_anonymous) {
      if (!session) await guestPeek();
      // はじめての人は、登録より先に物語を見る。前に使っていた人と、さそうリンクの人は、そのまま登録・ログインへ
      if (
        !session &&
        !guest &&
        !SEAT &&
        !['stSeen', 'tourSeen', 'hadAcct'].some(k => ls.get(k, 0)) &&
        !FL.test(ls.get('after', ''))
      ) {
        // ロゴが動いているあいだに、物語のプログラムを先に受け取っておく（物語の最初の案内が早く出る）
        const v = document.querySelector('script[src*="js/app.js?v="]')?.src.split('?')[1] || '';
        for (const f of ['story-sprites', 'story']) fetch(`js/${f}.js?${v}`).catch(() => {});
        if (IOS_BROWSER && !ls.get('after', '')) {
          hideSplash();
          await addGate();
        } else await wait(Math.max(0, 2300 - performance.now())); // 起動のロゴの動きが終わってから
        startStory();
        return;
      }
      hideSplash();
      session = await authGate(session);
    } else if (ls.get('pwNew', 0)) {
      // パスワードを決め直している途中で閉じた人は、その続きから
      hideSplash();
      session = await authGate(session);
    }
    user = session.user;
    me = user.id;
    openHome();
  } catch (e) {
    console.error(e);
    failMsg = NOCONN + '（ログインできませんでした）';
    route();
    hideSplash();
    return;
  }
  sb.auth.onAuthStateChange((ev, s) => {
    if (s?.user) {
      user = s.user;
      if (s.user.id !== me) location.reload();
    } else if (ev === 'SIGNED_OUT' && me) {
      forgetPhotos().finally(() => location.replace(location.pathname));
    }
  });
  if (/access_token=|error_description=/.test(location.hash)) dropHash();
  let needTerms = false,
    hasBirth = false;
  // 電波が弱くて読めないときに、はじめての人とまちがえない。読めるまで先に進まない（2026-12-24 総点検72）
  for (let n = 0; ; n++) {
    try {
      const [stt, bn, ok, rd] = await Promise.all([
        rpc('my_status'),
        sb.from('bans').select('*').eq('user_id', me).maybeSingle(),
        loadProfiles([me], true),
        rpc('my_reads').catch(() => null)
      ]);
      if (!stt || bn.error || !ok) throw NETERR;
      isOwner = !!stt.admin;
      noAdminYet = !stt.has_admin;
      approved = !!stt.approved;
      needTerms = stt.terms === false || stt.words === false;
      hasBirth = !!stt.birth;
      if (stt.review) OPEN_NOW = true;
      mergeReads(rd);
      if (bn.data) {
        amBanned = !bn.data.until || Date.parse(bn.data.until) > Date.now();
        banUntil = bn.data.until ? Date.parse(bn.data.until) : null;
      }
      break;
    } catch (e) {
      console.warn(e);
      if (n < 2) {
        await wait(700 * (n + 1));
        continue;
      }
      hideSplash();
      await new Promise(r => {
        const o = document.createElement('div');
        o.id = 'maint';
        o.innerHTML = RETRY;
        document.body.append(o);
        const go = () => {
          removeEventListener('online', go);
          o.remove();
          r();
        };
        o.querySelector('button').onclick = go;
        addEventListener('online', go);
      });
      n = 0;
    }
  }
  if (needTerms) {
    hideSplash();
    await termsGate(hasBirth);
  }
  // だれでも使える：同意まで済んだ人をその場で入れる。サーバーの直しがまだのときは、今までどおり合言葉が要る
  if (!approved) {
    try {
      approved = !!(await rpc('join_open'));
    } catch (e) {
      console.warn(e);
    }
  }
  try {
    await loadAdmins();
  } catch (e) {}
  loadDays().then(refreshTop);
  if (!isOwner) {
    try {
      const mt = await maintRow();
      const v = mt.data?.value;
      if (v && v.on) {
        document.body.insertAdjacentHTML(
          'beforeend',
          `<div id="maint"><b>ただいまメンテナンス中です</b><p>${esc(v.msg || 'しばらくしてから、もう一度ひらいてください。')}</p></div>`
        );
      }
    } catch (e) {}
  }
  if (isOwner && ls.get('testmode', false)) {
    TEST = true;
    TOFF = +ls.get('testoff', 0) || 0;
    try {
      await rpc('admin_test_off', { p_off: TOFF });
    } catch (e) {}
    if (TOFF) Date.now = () => _realNow() + TOFF * 864e5;
    document.body.insertAdjacentHTML(
      'afterbegin',
      `<div class="testbar">テストモード中${TOFF ? `・${TOFF}日後の世界` : ''}</div>`
    );
  }
  syncTz();
  if (pushIsOn() || (ls.get('pushWas', '') === me && PUSH_OK && Notification.permission === 'granted'))
    pushSave(false).catch(e => console.warn(e));
  ls.set('pushWas', '');
  try {
    const bl = await q(sb.from('blocks').select('blocked').eq('blocker', me));
    blocks = bl.map(x => x.blocked);
  } catch (e) {}
  try {
    const ns = await q(sb.from('notices').select('*').eq('user_id', me).eq('seen', false).order('at'));
    if (ns.length) {
      setTimeout(async () => {
        rpc('mark_notices_seen', { p_ids: ns.map(x => x.id) }).catch(() => {});
        const T = {
            nudge: 'あなたの番です',
            invite: 'ノートへの招待',
            info: 'ノートのお知らせ',
            warn: '管理人からの注意',
            result: '通報への対応',
            ban: '利用の停止',
            unban: '利用の再開'
          },
          head = x => T[x.kind] || '管理人から';
        // 同じ見出しが続くときは、1回だけ出す
        await explain(
          ns
            .map((x, i) =>
              i && head(x) === head(ns[i - 1])
                ? '<br>' + esc(x.body)
                : (i ? '<br><br>' : '') + `<b>${esc(head(x))}</b>` + esc(x.body)
            )
            .join('')
        );
        showNews();
      }, 600);
    } else setTimeout(showNews, 600);
  } catch (e) {
    setTimeout(showNews, 600);
  }
  if (myProf().name && !ls.get('intro', 0)) ls.set('tourSeen', 1);
  if (guided && approved && myProf().name && !ls.get('after', '')) {
    const L = await Promise.race([rpc('my_friends').catch(() => null), wait(4000)]);
    if (L && !L.some(x => x.friend || x.received)) showInvite();
  }
  ready = true;
  if (!introOn()) {
    const af = ls.get('after', '');
    if (af && myProf().name) {
      ls.set('after', '');
      if (!/^[df]-/.test(location.hash.slice(1))) history.replaceState(null, '', '#' + af);
    }
  }
  route();
  hideSplash();
  if (introOn() && !intro.ring && myProf().name && !FL.test(location.hash.slice(1))) startStory();
})();
// 書いている途中・写真を選んでいる途中・動きの途中は、新しい版に読みこみ直さない（下の check が見る。2026-12-24 総点検71）
window.__busy = () => {
  const a = document.activeElement;
  return (
    (view === 'diary' && !!cur.writing) ||
    view === 'today' ||
    view === 'first' ||
    !!document.querySelector('#lt,#crp,#wel,#inv,#gate[data-s=code],#dlg.on,#sheet.on,.fx') ||
    [...document.querySelectorAll('#gate input')].some(e => e.value) ||
    !!actBtn ||
    !!(a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.value)
  );
};

// 手元での試験用（公開した所では動かない）
if (location.hostname === 'localhost')
  window.__dbg = {
    openLetter,
    openPerson,
    setRpc: f => {
      rpc = f;
    }
  };

// 新しい版が出ていたら自動で読みこみ直す（ホーム画面のアプリに古い版が残らないように）
(function () {
  const mine = (document.querySelector('script[src*="js/app.js?v="]') || {}).getAttribute?.('src') || '';
  let busy = false;
  let seen = 0;
  async function check() {
    if (busy || !mine.includes('?v=')) return;
    busy = true;
    seen = Date.now();
    try {
      const t = await (await fetch('./?u=' + Date.now(), { cache: 'no-store' })).text();
      const m = t.match(/app\.js\?v=(\d+)/);
      const mv = +((mine.match(/v=(\d+)/) || [])[1] || 0);
      if (m && +m[1] > mv && !sessionStorage.getItem('upd:' + m[0])) {
        if (writing()) {
          pending = true;
        } else {
          pending = false;
          sessionStorage.setItem('upd:' + m[0], '1');
          location.replace(location.pathname + '?r=' + Date.now() + location.hash);
        }
      }
    } catch (e) {}
    busy = false;
  }
  // 書いている途中（日記・デイリーレター・コメント・小窓）は読みこみ直さず、画面を移ったときにもう一度見る（2026-12-22）
  let pending = false;
  const writing = () => !window.__busy || window.__busy();
  addEventListener('hashchange', () => {
    // ずっとひらいたままの画面でも、10分に1回は見る（2026-12-27）
    if (pending || Date.now() - seen > 6e5) setTimeout(check, 600);
  });
  setTimeout(check, 1500);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
})();
