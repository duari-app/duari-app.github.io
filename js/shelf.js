// 「ノート」の画面：一覧、ノートをはじめる、招待と申しこみ、お知らせ

async function randomMatch() {
  if (!(await ageGate()) || !(await yamiNote())) return;
  if (!approved) {
    explain(INVITE_ONLY);
    return;
  }
  const r = await rpc('random_match', { p_test: TEST, p_tz: myTz || null, p_cc: myCc || null });
  go(r.code);
}
function rowOf(code) {
  const i = info[code];
  if (!i) return '';
  const d = i.d,
    st = i.st,
    l = i.last;
  const ms = d.members || [];
  const others = ms.filter(v => v !== me);
  const grp = d.mode === 'group',
    gone =
      d.closed &&
      d.left
        .map(l => l.id)
        .filter(v => v !== me)
        .pop(); // 終わったノートを、相手が先に消していても、だれとのノートか分かるように
  const name = grp
    ? gName(d)
    : others.length
      ? nameOf(others[0], d)
      : gone
        ? nameOf(gone, d)
        : d.closed
          ? '相手が来なかったノート'
          : d.mode === 'random'
            ? '相手を探しています'
            : '相手を待っています';
  const icon = grp
    ? gIcon(d)
    : others.length || gone
      ? av(others[0] || gone, d)
      : `<span class="av" style="--c:#c7c7cc">？</span>`;
  const due = st.k === 'mine' && turnLeft(d, l); // 番が回ってしまう最後の日だけ、残り時間を添える
  // 名前の下は、だれの番かだけ（2026-12-23 ユーザー決定）。届いたページは右の赤い点で分かる
  const msg =
    i.unread && !['mine', 'theirs'].includes(st.k)
      ? 'ページが届きました'
      : {
          mine: 'あなたの番' + (due && due < 864e5 ? `・あと${roughly(due)}` : ''),
          tomorrow: '今日はもう書きました',
          theirs: `${nameOf(st.holder, d)}さんの番`,
          transit: !l
            ? ''
            : st.mine
              ? `配達中・あと${left(l.deliverAt - Date.now())}で届きます`
              : `あと${left(l.deliverAt - Date.now())}で届きます`,
          wait: d.mode === 'random' ? 'つながるのを待っています' : `合言葉 ${code}`,
          full: '書き終えました',
          closed: '終わった日記'
        }[st.k];
  const done = st.k === 'full' || st.k === 'closed';
  const pinned = ls.get('pins', []).includes(code);
  return `<a class="nr ${st.k === 'mine' ? 'go' : ''} ${done ? 'done' : ''}" href="#d-${esc(code)}">${icon}<div class="nm"><div${grp ? ' class="one"' : ''}><b>${esc(name)}</b>${d.test || d.vol > 1 || d.mode === 'random' ? `<span class="md">${[d.test ? 'テスト' : '', d.mode === 'random' ? MODE.random : '', d.vol > 1 ? `${d.vol}冊目` : ''].filter(Boolean).join('・')}</span>` : ''}</div><p>${esc(msg || '')}</p></div><span class="rt">${pinned ? `<span class="pin">${IC.pin}</span>` : ''}<small>${esc(whenIn(l?.at || d.created, baseTz(d)))}</small>${i.go ? '<span class="dot"></span>' : ''}</span></a>`;
}
// 終わったノート：終わりにしたものと、次の月のノートに続いたもの。次のノートをまだ作っていない「書き終えました」は、続きを始められるように上に残す
const ended = c => info[c].d.closed || (info[c].st.k === 'full' && !!info[c].d.nextId);
// 消すノートと、その続き。サーバーは続きのノートからもいっしょに抜けるので、続いているものがあれば消せない（null）
function dropSet(c) {
  const L = [];
  for (; c; c = Object.keys(info).find(k => info[k].d.id === info[L[L.length - 1]].d.nextId)) {
    if (!ended(c)) return null;
    L.push(c);
  }
  return L;
}
let endOn = false; // 「終わったノート」をひらいているか
async function dropDiary(c, btn) {
  const L = dropSet(c);
  if (!L) return;
  const alone = L.some(k => info[k].d.members.length < 2);
  if (
    !(await ask(
      `<b>${L.length > 1 ? `続きのノートもあわせて、${L.length}冊を消しますか？` : 'このノートを消しますか？'}</b>あなたの一覧から消えて、元には戻せません。${alone ? '書いた日記もなくなり、連続の日数が減ることがあります。' : 'ほかのメンバーのノートには残ります。'}`,
      '消す',
      { red: true }
    ))
  )
    return;
  guardLite(async () => {
    await rpc('leave_diary', { p_diary: info[c].d.id });
    infoAt = ++infoN; // 消す前に読みはじめた一覧で、元にもどさない
    L.forEach(k => delete info[k]);
    const r = btn.closest('.nre');
    if (r) shrinkOut(r, drawShelf);
    else drawShelf();
  }, btn);
}
/* 一覧の行：左に引くと固定、長く押すとその場でメニュー（2026-12-28 ユーザー決定。一覧の見た目は変えない） */
let rowOn = null, // 引いている・ひらいている行
  rowWait = false; // そのあいだに届いた描き直しは、行がもどってから
const rowCode = r => r.getAttribute('href').slice(3);
// 固定を切りかえて、行が新しい場所まですべる
function pinMove(code) {
  const on = pinTog(code),
    was = new Map([...document.querySelectorAll('#list .nr')].map(r => [rowCode(r), r.getBoundingClientRect().top]));
  drawShelf();
  hush(on ? '一番上に固定しました' : '固定を外しました');
  if (RM) return;
  document.querySelectorAll('#list .nr').forEach(r => {
    const c = rowCode(r),
      y = was.get(c) - r.getBoundingClientRect().top;
    if (!y) return;
    if (c === code) r.classList.add('mvd');
    r.animate([{ transform: `translateY(${y}px)` }, { transform: 'none' }], {
      duration: 520,
      easing: SMOOTH
    }).finished.finally(() => r.classList.remove('mvd'));
  });
}
function rowMenu(r) {
  const c = rowCode(r),
    { d } = info[c] || {};
  if (!d) return;
  const reload = async () => {
      await refreshInfo();
      drawShelf();
    },
    who = noteWho(d),
    set = noteSet({ d, code: c, reload }, false),
    sub = L => () => setTimeout(() => sheet(L), 260);
  menuAt = { el: r, r: r.getBoundingClientRect() };
  sheet(
    [
      { label: pinWord(c), go: () => setTimeout(() => pinMove(c), 180) },
      { label: 'ノートの設定', go: set.length > 1 ? sub(set) : set[0].go },
      ...(who.length ? [{ label: 'メンバー', go: sub(who) }] : [])
    ],
    r
  );
}
function rowTouch(list) {
  const OPEN = 76;
  let S = null;
  const at = (s, x, ms) => {
    s.x = x;
    const w = -x,
      full = w > s.w * 0.6,
      t = ms && !RM ? `transform ${ms}ms var(--smooth)` : 'none';
    if (full !== s.full && !ms) hap();
    s.full = full;
    s.row.style.transition = t;
    s.row.style.transform = x ? `translateX(${x}px)` : '';
    s.b.style.transition = ms && !RM ? `transform ${ms}ms var(--smooth), width ${ms}ms var(--smooth)` : 'none';
    s.b.style.width = Math.max(48, w - 28) + 'px';
    s.b.style.transform = `scale(${Math.min(1, Math.max(0, w / OPEN))})`;
  };
  // 行がひらいているあいだに外を押したら、もどす（一覧の中なら、もどすだけでノートはひらかない）
  const out = e => {
    const s = rowOn;
    if (!s || !s.box?.isConnected) return document.removeEventListener('touchstart', out, true);
    if (S === s || s.gone || s.box.contains(e.target)) return;
    if (list.contains(e.target)) e.preventDefault();
    shut(s);
  };
  const shut = s => {
    at(s, 0, 380);
    setTimeout(
      () => {
        s.box.remove();
        s.row.classList.remove('sw');
        if (rowOn === s) rowOn = null;
        if (rowWait && !rowOn) drawShelf();
      },
      RM ? 0 : 380
    );
  };
  const pin = s => {
    if (s.gone) return;
    s.gone = true;
    hap();
    // 行がもどりきる少し前から、新しい場所へすべりはじめる
    at(s, 0, 300);
    setTimeout(
      () => {
        rowOn = null;
        pinMove(s.code);
      },
      RM ? 0 : 200
    );
  };
  const begin = s => {
    s.how = 'sw';
    rowOn = s;
    const t = pinWord(s.code);
    s.w = s.row.offsetWidth;
    s.box = document.createElement('div');
    s.box.className = 'swb2';
    s.box.style.cssText = `top:${s.row.offsetTop}px;height:${s.row.offsetHeight}px`;
    s.box.innerHTML = `<button aria-label="${t}">${mIcon(t)}</button>`;
    s.b = s.box.firstChild;
    s.b.onclick = () => pin(s);
    s.row.classList.add('sw');
    s.row.parentNode.append(s.box);
    document.addEventListener('touchstart', out, { capture: true, passive: false });
  };
  const find = t => {
    const r = t.closest?.('.nr');
    return r && !r.closest('#endL') ? r : null;
  };
  const drop = () => {
    clearTimeout(S?.t);
    S = null;
  };
  list.addEventListener(
    'touchstart',
    e => {
      drop();
      if (rowOn) return;
      const row = find(e.target),
        p = e.touches[0];
      if (!row || e.touches.length > 1 || p.clientX < 24) return;
      const s = (S = { row, code: rowCode(row), x0: p.clientX, y0: p.clientY, x: 0, how: '' });
      s.t = setTimeout(() => {
        if (S !== s || !row.isConnected) return;
        s.how = 'menu';
        rowOn = s;
        hap();
        rowMenu(row);
      }, 420);
    },
    { passive: false }
  );
  list.addEventListener(
    'touchmove',
    e => {
      if (!S) return;
      const p = e.touches[0],
        dx = p.clientX - S.x0,
        dy = p.clientY - S.y0;
      if (!S.how) {
        if (Math.hypot(dx, dy) < 9) return;
        clearTimeout(S.t);
        if (dx > 0 || Math.abs(dy) > Math.abs(dx)) return drop();
        begin(S);
        S.x0 = p.clientX;
      }
      e.preventDefault();
      if (S.how === 'sw') {
        const x = Math.min(0, p.clientX - S.x0);
        S.v = (x - S.x) * 0.6 + (S.v || 0) * 0.4;
        at(S, x);
        return;
      }
      // 長く押したまま動かすと、そのまま項目を選べる
      if (Math.hypot(dx, dy) < 12 && !S.hit) return;
      const b = document.elementFromPoint(p.clientX, p.clientY)?.closest('#sheetBox [data-i]') || null;
      S.moved = true;
      if (b === S.hit) return;
      S.hit?.classList.remove('hv');
      b?.classList.add('hv');
      if (b) hap();
      S.hit = b;
    },
    { passive: false }
  );
  const end = (e, ok) => {
    const s = S;
    drop();
    if (!s || !s.how) return;
    if (e.cancelable) e.preventDefault(); // このあとの「押した」で、ノートをひらかない
    if (s.how === 'menu') {
      rowOn = null;
      s.hit?.classList.remove('hv');
      if (ok && s.hit) s.hit.click();
      if (rowWait) drawShelf();
      return;
    }
    if (ok && s.full) return pin(s);
    if (ok && (-s.x > OPEN * 0.5 || s.v < -4) && s.v < 3) at(s, -OPEN, 380);
    else shut(s);
  };
  list.addEventListener('touchend', e => end(e, true), { passive: false });
  list.addEventListener('touchcancel', e => end(e, false));
  // パソコンの右クリックと、Androidの長押し
  list.addEventListener('contextmenu', e => {
    const row = find(e.target);
    if (!row) return;
    e.preventDefault();
    if (S || $('#sheet').classList.contains('on')) return;
    rowMenu(row);
  });
  list.addEventListener('dragstart', e => find(e.target) && e.preventDefault());
}
function drawShelf() {
  if (view !== 'shelf') return;
  rowWait = !!rowOn && rowOn.row.isConnected;
  if (rowWait) return;
  rowOn = null;
  const pins = ls.get('pins', []);
  // まだ相手がいないノートは一覧に並べず、下に1行でまとめる（2026-12-21 ユーザー「邪魔」）
  const waitC = Object.keys(info).filter(c => {
    const d = info[c].d;
    return !d.closed && (d.members || []).length < 2;
  });
  const mineC = () => Object.keys(info).filter(c => !waitC.includes(c));
  let codes = mineC();
  if (query) {
    const qq = query.toLowerCase();
    codes = codes.filter(c => {
      const d = info[c].d;
      return [d.gname, ...(d.members || []).map(id => nameOf(id, d))].some(s =>
        String(s || '')
          .toLowerCase()
          .includes(qq)
      );
    });
  }
  const t = c => info[c].last?.at || info[c].d.created || 0;
  // 上が2人（知らない人も）、下がグループ（2026-12-24 ユーザー決定）。それぞれの中は、固定・自分の番・新しい順。終わったノートは、いちばん下にまとめてしまう（2026-12-27 ユーザー「見えずらい」）
  const end = c => info[c].st.k === 'full',
    my = c => info[c].st.k === 'mine';
  codes.sort((a, b) => end(a) - end(b) || pins.includes(b) - pins.includes(a) || my(b) - my(a) || t(b) - t(a));
  const all = mineC().length,
    done = codes.filter(ended).sort((a, b) => t(b) - t(a)),
    open = endOn || !!query; // 名前で探しているあいだは、終わったノートも見せる
  codes = codes.filter(c => !ended(c));
  const grp = (h, list) =>
    list.length ? `<div class="sec">${h}</div><div class="grp">${list.map(rowOf).join('')}</div>` : '';
  $('#list').innerHTML = !all
    ? `<div class="none"><img class="dmk2" src="${LOGO_IMG}" alt="" width="64" height="64"><h3>まだノートがありません</h3><p>合言葉をもらった人も、ここから参加できます。</p><a class="btn" href="#start">ノートをはじめる</a></div>`
    : (grp(
        '2人',
        codes.filter(c => info[c].d.mode !== 'group')
      ) +
        grp(
          'グループ',
          codes.filter(c => info[c].d.mode === 'group')
        ) || (done.length ? '' : '<p class="empty">見つかりませんでした</p>')) +
      (waitC.length
        ? `<button class="hmore" id="bWait" style="display:block;width:100%;margin-top:14px;border:0;background:none;color:var(--sub);font:inherit;text-align:center">相手を待っているノート ${waitC.length}冊</button>`
        : '') +
      (done.length
        ? `<button class="sec endh" id="bEnd" aria-expanded="${open}">終わったノート<span>${done.length}冊</span>${IC.chev}</button>${
            open
              ? `<div class="grp" id="endL">${done.map(c => `<div class="nre">${rowOf(c)}${dropSet(c) ? `<button class="nbtn" data-rm="${esc(c)}" aria-label="このノートを消す">${IC.trash}</button>` : ''}</div>`).join('')}</div>`
              : ''
          }`
        : '');
  if ($('#bEnd'))
    $('#bEnd').onclick = () => {
      if (query) return;
      endOn = !endOn;
      const L = $('#endL');
      if (!endOn && L) {
        $('#bEnd').setAttribute('aria-expanded', 'false');
        shrinkOut(L, drawShelf);
        return;
      }
      drawShelf();
      if ($('#endL')) grow($('#endL'));
    };
  $('#list')
    .querySelectorAll('[data-rm]')
    .forEach(b => (b.onclick = () => dropDiary(b.dataset.rm, b)));
  $('#bWait') &&
    ($('#bWait').onclick = () =>
      sheet([
        {
          hint: '相手がまだ参加していないノートです。合言葉を送ると、参加してもらえます。7日たっても誰も来なければ、自動で消えます'
        },
        ...waitC.map(c => {
          const d = info[c].d;
          return {
            label:
              d.mode === 'random'
                ? '知らない人・相手を探しています'
                : `${d.mode === 'group' ? 'グループ「' + gName(d) + '」' : '2人'}・合言葉 ${d.code || c}`,
            go: () => (location.hash = 'd-' + c)
          };
        })
      ]));
  tabs('shelf');
}
let noFr = false; // 友だちがまだ1人もいない。手紙の画面から、さそえるようにする
let asksN = 0,
  frN = 0; // frN＝届いているフレンドリクエストの数（2026-12-23）
let invs = [];
const asksWord = () =>
  invs.length && asksN === invs.length ? 'ノートへの招待' : invs.length ? '申し込みと招待' : '交換日記の申し込み';
let asksBad = false;
async function loadAsks() {
  if (!approved || !me) return [];
  let bad = false;
  const no = v => () => {
    bad = true;
    return v;
  };
  const [a, v, f] = await Promise.all([
    STRANGERS ? rpc('my_asks').catch(no(null)) : [],
    rpc('my_diary_invites').catch(no(null)),
    rpc('friend_asks').catch(no(null))
  ]);
  asksBad = bad;
  if (v) invs = v;
  else if (!bad) invs = [];
  if (f != null) frN = f;
  if (a) asksN0 = a.length;
  asksN = asksN0 + invs.length;
  return a || [];
}
let asksN0 = 0;
const askDecline = () => ask('<b>断りますか？</b>相手には伝わりません。', '断る');
async function openAsks() {
  view = 'asks';
  stopSubs();
  app.innerHTML = `<div class="nav"><a class="nbtn l" href="#home" aria-label="戻る">${IC.back}</a><span class="t">申し込み</span><span class="nbtn"></span></div><div id="al">${LOAD}</div>`;
  tabs('home');
  const [a, ab] = await Promise.all([loadAsks(), rpc('ask_bios').catch(() => [])]);
  const box = $('#al');
  if (!box || view !== 'asks') return;
  const bm = {};
  (ab || []).forEach(x => {
    if (x && x.bio) bm[x.id] = x.bio;
  });
  if (invs.length) app.querySelector('.nav .t').textContent = a.length ? '申し込みと招待' : 'ノートへの招待';
  const iv = invs.length
    ? `${a.length ? '<div class="sec">ノートへの招待</div>' : ''}<div class="grp">${invs.map(x => `<div class="ai ask"><div class="h"><b>${esc(x.from_name)}さんから</b><span style="color:var(--sub)">${dtWhen(Date.parse(x.at))}</span></div><span class="sub1">${x.mode === 'group' ? (x.gname && x.gname !== 'グループ' ? `グループ「${esc(x.gname)}」` : 'グループ') : '2人の交換日記'}・${esc((x.members || []).join('、'))}</span><div class="row"><button class="btn sml sub" data-in="${esc(x.id)}">断る</button><button class="btn sml" data-iy="${esc(x.id)}">参加する</button></div></div>`).join('')}</div>`
    : '';
  box.innerHTML =
    iv +
    (a.length && invs.length ? '<div class="sec">交換日記の申し込み</div>' : '') +
    (a.length
      ? `<div class="grp">${a.map(x => `<div class="ai ask"><div class="h"><b>${esc(x.from_name)}</b><span style="color:var(--sub)">${dtWhen(Date.parse(x.at))}</span></div>${bm[x.id] ? `<p class="abio">${esc(bm[x.id])}</p>` : ''}${x.my_note ? `<span class="sub1">あなたの日記「${esc(x.my_note)}${x.my_note.length >= 40 ? '…' : ''}」を読んで</span>` : ''}<div class="row"><button class="btn sml sub" data-an="${esc(x.id)}">断る</button><button class="btn sml" data-ay="${esc(x.id)}">はじめる</button></div></div>`).join('')}</div>`
      : invs.length || asksBad
        ? ''
        : '<p class="empty">申し込みはありません</p>') +
    (asksBad ? RETRY : '');
  box.querySelectorAll('[data-re]').forEach(b => (b.onclick = openAsks));
  box.querySelectorAll('[data-iy]').forEach(
    b =>
      (b.onclick = e =>
        guardLite(async () => {
          let r;
          try {
            r = await rpc('answer_diary_invite', { p_id: b.dataset.iy, p_ok: true });
          } catch (e) {
            // 期限切れなどで入れなかった招待は、一覧から消す（2026-12-28 点検119）
            if (view === 'asks') openAsks();
            throw e;
          }
          await refreshInfo().catch(() => {});
          location.hash = 'd-' + r.code;
        }, e.currentTarget))
  );
  box.querySelectorAll('[data-in]').forEach(
    b =>
      (b.onclick = async () => {
        if (!(await askDecline())) return;
        guardLite(async () => {
          await rpc('answer_diary_invite', { p_id: b.dataset.in, p_ok: false });
          openAsks();
        }, b);
      })
  );
  box.querySelectorAll('[data-ay]').forEach(
    b =>
      (b.onclick = e =>
        guardLite(async () => {
          if (!(await ageGate()) || !(await yamiNote())) return;
          const r = await rpc('answer_ask', { p_id: b.dataset.ay, p_ok: true, p_tz: myTz || null, p_cc: myCc || null });
          location.hash = 'd-' + r.code;
        }, e.currentTarget))
  );
  box.querySelectorAll('[data-an]').forEach(
    b =>
      (b.onclick = async () => {
        if (!(await askDecline())) return;
        guardLite(async () => {
          await rpc('answer_ask', { p_id: b.dataset.an, p_ok: false });
          openAsks();
        }, b);
      })
  );
}
async function openShelf() {
  view = 'shelf';
  stopSubs();
  app.innerHTML = `${topNav()}
   <div class="hd2"><h1 class="big">ノート</h1><a class="plusb" href="#start" aria-label="ノートを作る">${IC.add}</a></div>
   ${ready ? '' : failMsg ? `<div class="warn">${esc(failMsg)}</div>` : LOAD}
   ${Object.keys(info).length > 5 ? '<input type="text" class="search" id="q" autocomplete="off" autocorrect="off" enterkeyhint="search" placeholder="名前で探す" aria-label="名前で探す">' : ''}
   <div id="list">${ready ? LOAD : ''}</div>`;
  const qi = $('#q');
  if (qi) {
    qi.value = query;
    qi.oninput = () => {
      query = qi.value.trim();
      drawShelf();
    };
  }
  tabs('shelf');
  rowTouch($('#list'));
  if (!ready || !me) return;
  if (Object.keys(info).length) drawShelf();
  try {
    await refreshInfo();
  } catch (e) {
    if (!Object.keys(info).length) {
      if (view !== 'shelf') return;
      $('#list').innerHTML = RETRY;
      retry($('#list'), openShelf);
      return;
    }
  }
  drawShelf();
  unsub.push(
    live([['diary_members', 'user_id=eq.' + me], ['pages'], ['diaries']], async () => {
      if (view !== 'shelf') return;
      try {
        await refreshInfo();
        drawShelf();
      } catch (e) {}
    })
  );
}

/* ---------- お知らせ ---------- */
let news = [],
  newsBad = false;
const newsSeen = () => ls.get('newsSeen', 0);
const unseenNews = () => news.filter(n => Date.parse(n.at) > newsSeen());
async function loadNews() {
  newsBad = false;
  try {
    news = await q(
      sb
        .from('announcements')
        .select('*')
        .gte('at', new Date(Date.now() - 14 * 864e5).toISOString())
        .order('at', { ascending: false })
        .limit(100)
    ); /* 出すのは2週間分。規約の変更は、始まる日まで見えるように（2026-12-25） */
  } catch (e) {
    newsBad = true;
    console.warn(e);
  }
}
async function showNews() {
  if (introOn() || intro.ring) return;
  await loadNews();
  if (!newsSeen() && myProf().name) {
    ls.set('newsSeen', Date.now());
    return;
  }
  /* はじめての人に、前のお知らせをまとめて出さない（2026-12-24 点検46） */
  const un = unseenNews().filter(n => Date.parse(n.at) > ls.get('newsPop', 0));
  if (!un.length || !myProf().name) return;
  const top = un.slice(0, 3);
  await explain(
    `<b>お知らせ${un.length > 1 ? `（${un.length}件）` : ''}</b>` +
      top
        .map(
          n =>
            `<div style="text-align:left;margin-top:10px"><b style="font-size:15px">${esc(n.title)}</b><span style="display:block;font-size:14px;line-height:1.55">${esc(n.body)}</span></div>`
        )
        .join('') +
      (un.length > 3
        ? `<div style="margin-top:10px;font-size:14px">ほか${un.length - 3}件は、右上のベルから読めます。</div>`
        : '')
  );
  // ここに出しきれなかった分は未読のまま残し、この小窓だけもう出さない
  ls.set(un.length > 3 ? 'newsPop' : 'newsSeen', Date.parse(news[0].at));
  if (view === 'shelf') openShelf();
}
async function openNews() {
  view = 'news';
  stopSubs();
  app.innerHTML = `<div class="nav"><a class="nbtn l" href="#home" aria-label="戻る">${IC.back}</a><span class="t">お知らせ</span><span class="nbtn"></span></div>${LOAD}`;
  tabs('');
  await Promise.all([loadNews(), loadAsks()]);
  if (view !== 'news') return;
  const seen = newsSeen();
  app.innerHTML = `<div class="nav"><a class="nbtn l" href="#home" aria-label="戻る">${IC.back}</a><span class="t">お知らせ</span><span class="nbtn"></span></div>
   ${frN || asksN ? `<div class="grp">${frN ? sRow(SD.ppl, 'フレンドリクエスト', { href: '#follows', v: frN }) : ''}${asksN ? sRow(SD.book, asksWord(), { href: '#asks', v: asksN }) : ''}</div>` : ''}
   ${news.length ? `<div class="grp">${news.map(n => `<div class="ai"><div class="h"><b>${esc(n.title)}</b>${Date.parse(n.at) > seen ? '<span class="pill open">新着</span>' : ''}</div><span style="color:var(--sub)">${dtWhen(Date.parse(n.at))}</span><span style="white-space:pre-wrap">${esc(n.body)}</span>${isOwner ? `<div class="row"><button data-nd="${esc(n.id)}" style="color:var(--act)">消す</button></div>` : ''}</div>`).join('')}</div>` : newsBad || asksBad || frN || asksN ? '' : '<p class="empty">まだお知らせはありません</p>'}${newsBad || asksBad ? RETRY : ''}`;
  app.querySelectorAll('[data-re]').forEach(b => (b.onclick = openNews));
  if (news.length) ls.set('newsSeen', Date.parse(news[0].at));
  app.querySelectorAll('[data-nd]').forEach(
    b =>
      (b.onclick = async () => {
        if (
          !(await ask('<b>このお知らせを消しますか？</b>全員の画面から消えて、元には戻せません。', '消す', {
            red: true
          }))
        )
          return;
        guard(async () => {
          await rpc('admin_delete_announcement', { p_id: b.dataset.nd });
          openNews();
        });
      })
  );
}

/* ---------- ノートをはじめる ---------- */
function openStart() {
  view = 'start';
  stopSubs();
  if (ready && !approved) {
    app.innerHTML = `<div class="nav"><span class="t">はじめる</span></div>
   <div class="warn">${INVITE_ONLY}</div>
   <div class="card"><h3>合言葉をもらった人</h3><p>届いた6文字の合言葉を入力してください。</p>
     <input type="text" id="jc" maxlength="6" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go" placeholder="例：K7Q2MP" aria-label="合言葉" style="font-family:ui-monospace,monospace;letter-spacing:.2em;text-transform:uppercase">
     <button class="btn" id="bJoin">参加する</button></div>`;
    tabs('shelf');
    $('#bJoin').onclick = e => joinByCode($('#jc').value, e.currentTarget);
    return;
  }
  app.innerHTML = `<div class="nav"><a class="nbtn l" href="#shelf" aria-label="戻る">${IC.back}</a><span class="t">はじめる</span><span class="nbtn"></span></div>
   ${STRANGERS ? `<div class="grp"><div class="srw" aria-current="true">${SI(SD.ppl, 24)}<b>友だちと</b><span class="sv">2〜10人</span>${SI(SD.chk, 22)}</div>${sRow(SD.mail, '知らない誰かと', { href: '#stranger' })}</div>` : ''}
   <div class="seg" id="dlw" role="radiogroup" aria-label="届くまで"><label><input type="radio" name="dl" value="now" checked>すぐ届く</label><label><input type="radio" name="dl" value="slow">8時間後に届く</label></div>
   <button class="btn" id="bMk">ノートを作る</button>
   <div class="grp"><div class="srw">${SI(SD.link, 24)}<input type="text" id="jc" maxlength="6" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go" placeholder="6文字の合言葉" aria-label="合言葉"><button class="btn sub" id="bJoin">参加</button></div></div>`;
  tabs('shelf');
  $('#bMk').onclick = e =>
    guard(async () => {
      const dl = document.querySelector('input[name=dl]:checked')?.value || 'now';
      if (!Object.keys(info).length) await refreshInfo().catch(() => {});
      const had = unsure.had || (unsure.had = new Set(Object.keys(info)));
      const r = await sure(
        'mk',
        () =>
          rpc('create_diary', {
            p_mode: 'pair', // 3人目が入ると、サーバーがグループに変える
            p_delivery: dl,
            p_max: 10,
            p_tz: myTz || null,
            p_cc: myCc || null
          }),
        async () => {
          await refreshInfo();
          const c = Object.keys(info).find(c => {
            const x = info[c].d;
            return !had.has(c) && x.mode === 'pair' && x.created > _realNow() - 6e5 && (x.members || []).length === 1;
          });
          return c && { code: c };
        }
      );
      unsure.had = null;
      go(r.code);
    }, e.currentTarget);
  $('#bJoin').onclick = e => joinByCode($('#jc').value, e.currentTarget);
}
function openStranger() {
  view = 'stranger';
  stopSubs();
  app.innerHTML = `<div class="nav"><a class="nbtn l" href="#start" aria-label="戻る">${IC.back}</a><span class="t">知らない誰かと</span><span class="nbtn"></span></div>
   <p class="foot">書いた日記は、8時間後に相手へ届きます。18歳から使えます。</p>
   <div class="sec">ひとこと紹介</div><div class="card bioc1">${bioField('bioS', bios[me] || '', false)}</div>
   <p class="foot">ペンネーム・国旗・時刻も、相手に見えます。本名・連絡先・住所は書かないでください。</p>
   <button class="btn" id="bRand">誰かとつながる</button>`;
  tabs('shelf');
  let touched = false;
  bindBio('bioS', () => {});
  $('#bioS').addEventListener('input', () => {
    touched = true;
  });
  getBio(me).then(v => {
    const t = $('#bioS');
    if (!t || touched) return;
    t.value = v;
    bindBio('bioS');
  });
  $('#bRand').onclick = e =>
    guard(async () => {
      const t = $('#bioS');
      if (t && (touched || me in bios) && t.value.trim() !== (bios[me] || '').trim()) await saveBio(t.value);
      await randomMatch();
    }, e.currentTarget);
}
// あなたの番のノートへ：1冊ならそのノート、2冊以上ならノートのタブ（「あなたの番」がいちばん上に並ぶ）
async function openWrite() {
  view = 'write';
  stopSubs();
  app.innerHTML = LOAD;
  tabs('');
  try {
    await refreshInfo();
  } catch (e) {}
  if (view !== 'write') return;
  const gos = Object.keys(info).filter(c => info[c].st.k === 'mine');
  location.replace(gos.length === 1 ? '#d-' + gos[0] : '#shelf');
}
function askText(msg, def) {
  return ask(msg, '送る', {
    opts: `<textarea id="askT" class="ta" style="min-height:90px;background:var(--fill);border-radius:10px;padding:8px">${esc(def)}</textarea>`
  }).then(ok => (ok ? ($('#askT')?.value || '').trim() || null : null));
}
