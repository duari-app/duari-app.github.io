// 「プロフィール」の画面：思い出の本、ひとこと紹介、友だち

// 自分のプロフィールの、前に見たときの中身。届く前にこれで描いておくと、届いたときに下の物がずれない
const myOld = () => {
    const m = ls.get('mine', null);
    return m && m.me === me ? m : {};
  },
  keepMine = o => ls.set('mine', { ...myOld(), ...o, me });
const frDot = n => (n ? `<i class="frd" role="img" aria-label="リクエスト${n}件"></i>` : '');
function heroHtml() {
  const p = myProf().photo,
    u = p && src(p),
    n = myProf().name || '',
    old = myOld(),
    id = ids[me] ?? old.id,
    bio = bios[me] ?? old.bio;
  const nb = Object.values(info).filter(i => i && i.d && !i.d.closed).length;
  return `<div class="shero"><a class="pic r" href="#settings" aria-label="設定"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/></svg></a>
  <div class="mav">${u ? `<img src="${esc(u)}" alt="">` : `<span style="--c:${COLORS[hue(me) % COLORS.length]}">${esc(ch1(n))}</span>`}</div>
  <b class="snm">${esc(n)}${keyB(old.shut)}</b><button class="suid" id="myId"${id ? '' : ' hidden'}>${id ? '@' + esc(id) : ''}</button><button class="sed" id="bId"${id === '' ? '' : ' hidden'}>＋ ユーザーIDを決める</button>
  <p class="sbio" id="myBio"${bio ? '' : ' hidden'}>${esc(bio || '')}</p><button class="sed" id="bBioH"${bio === '' ? '' : ' hidden'}>＋ ひとこと紹介を書く</button>
  <div class="sct"><span><b>${stkT()}</b>日連続</span><a href="#follows"><b id="mutN">${old.fr ?? '–'}</b>${frDot(old.rq)}友だち</a><span><b id="nbN">${nb}</b>ノート</span></div></div>`;
}
let memC = null;
// 自分の手紙ぜんぶ。断片のある日には、その並びをつける
async function myLetters() {
  const [L, B] = await Promise.all([rpcAll('my_posts'), rpcAll('my_bits')]),
    by = {};
  B.forEach(b => (by[b.day] = by[b.day] || []).push({ at: b.tm, t: b.body, p: b.photo, s: b.more }));
  L.forEach(x => (x.bits = by[x.day]));
  return L;
}
async function loadMems() {
  if (memC && memC.me === me) drawMems(memC.L);
  let L = [];
  try {
    L = await myLetters();
    await sign(
      L.slice(0, 60)
        .map(x => x.photo)
        .filter(Boolean)
    );
  } catch (e) {
    if (memC && memC.me === me) return;
    const b = $('#mems');
    if (b && view === 'me') {
      b.innerHTML = RETRY;
      retry(b, () => {
        b.innerHTML = LOAD;
        loadMems();
      });
    }
    return;
  }
  const same = memC && memC.me === me && JSON.stringify(memC.L) === JSON.stringify(L) && $('#mems .book');
  memC = { me, L };
  if (!same) drawMems(L);
}
function drawMems(L) {
  const box = $('#mems');
  if (!box || view !== 'me') return;
  if (!L.length) {
    box.innerHTML = '<p class="empty">デイリーレターを書くと、月ごとに1冊の日記帳になります。</p>';
    return;
  }
  drawBooks(box, L);
}
// 月ごとの本の表紙。自分の思い出と、友だちのプロフィールに並ぶ「2人のノート」で同じものを使う
const bookHtml = (k, attr, n) => {
  const [y, m] = k.split('-');
  return `<button class="book" ${attr}><img src="img/bookb-${+m}.webp" alt="${+m}月"><span class="bkc">${y}年${+m}月${n ? `・${n}ページ` : ''}</span></button>`;
};
// 手紙を月ごとの本にして並べる
function drawBooks(box, L) {
  const md = d => {
    const [y, m, dd] = String(d).split('-');
    return `${+m}月${+dd}日`;
  };
  const M = {};
  L.forEach(x => {
    const k = String(x.day).slice(0, 7);
    (M[k] = M[k] || []).push(x);
  });
  box.className = 'books';
  box.innerHTML = Object.keys(M)
    .sort()
    .reverse()
    .map(k => bookHtml(k, `data-k="${k}"`, M[k].length))
    .join('');
  box.querySelectorAll('.book').forEach(
    b =>
      (b.onclick = () => {
        const k = b.dataset.k,
          [y, m] = k.split('-');
        openBook(b, M[k], `${y}年${+m}月`, md);
      })
  );
}
function openMe() {
  if (!myProf().name) return openFirst();
  view = 'me';
  stopSubs();
  const draw = () => {
    app.innerHTML = `${heroHtml()}<div class="sec hd">思い出</div><div id="mems" class="books">${LOAD}</div>`;
    const fill = v => {
      if (!(me in bios)) return; // 読めなかったときは、前の中身のまま
      keepMine({ bio: v });
      const e = $('#myBio'),
        h = $('#bBioH');
      if (e) {
        e.textContent = v;
        e.hidden = !v;
      }
      if (h) h.hidden = !!v;
    };
    getBio(me, true).then(fill);
    const fid = () => {
      if (!(me in ids)) return;
      keepMine({ id: ids[me] });
      const e = $('#myId'),
        h = $('#bId');
      if (e) {
        e.textContent = ids[me] ? '@' + ids[me] : '';
        e.hidden = !ids[me];
      }
      if (h) h.hidden = ids[me] !== '';
    };
    getIds([me], true).then(fid);
    $('#bId').onclick = () => editId(fid);
    $('#myId').onclick = async () => {
      try {
        await navigator.clipboard.writeText($('#myId').textContent.slice(1));
        tell('コピーしました', { el: $('#myId') });
      } catch (e) {}
    };
    $('#bBioH').onclick = () => editBio(fill);
    rpc('my_friends')
      .then(L => {
        const e = $('#mutN'),
          fr = (L || []).filter(x => x.friend).length,
          rq = (L || []).filter(x => x.received).length;
        keepMine({ fr, rq });
        if (!e) return;
        e.textContent = fr;
        e.parentElement.querySelector('.frd')?.remove();
        e.insertAdjacentHTML('afterend', frDot(rq));
      })
      .catch(() => {});
    rpc('my_letter_to')
      .then(x => {
        const e = $('.shero .snm'),
          shut = !!x && !x.open;
        keepMine({ shut });
        if (!e || !!e.querySelector('.keyb') === shut) return;
        e.querySelector('.keyb')?.remove();
        e.insertAdjacentHTML('beforeend', keyB(shut));
      })
      .catch(() => {});
    loadMems();
    (Object.keys(info).length ? Promise.resolve() : refreshInfo())
      .then(() => {
        const e = $('#nbN');
        if (e) e.textContent = Object.values(info).filter(i => i && i.d && !i.d.closed).length;
      })
      .catch(() => {});
  };
  draw();
  tabs('me');
  if (!myDays)
    loadDays().then(() => {
      const e = $('.sct b');
      if (view === 'me' && e) e.textContent = stkT();
    });
}
async function pickAvatar() {
  if (!approved) throw 'いまは新しい登録を止めています';
  const f = await pickFile();
  if (!f) return null;
  tell('写真を読み込んでいます', { wait: 1 });
  const b = await cropPhoto(f, 720, () => $('#pick .av'));
  if (!b) return null;
  tell('写真を送っています', { wait: 1 });
  return upload('avatars/' + me, b);
}
async function saveMe(o) {
  const p = { name: myProf().name, photo: myProf().photo || null, ...o };
  await rpc('save_profile', { p_name: p.name, p_photo: p.photo || null, p_tz: myTz || null, p_cc: myCc || null });
  prof[me] = { ...prof[me], ...p, tz: myTz, cc: myCc };
}
async function followSheet(uid, name, extra = [], lift) {
  let f;
  try {
    f = await rpc('friend_state', { p_user: uid });
  } catch (e) {
    tell(e);
    return;
  }
  // アプリ版でリクエストを送れるのは、友だちの友だちまで（2026-12-24 ユーザー「友達の友達とは繋がれるようにして」）
  const fof =
    !STRANGERS &&
    !f.friend &&
    !f.sent &&
    !f.received &&
    ((await rpc('friend_suggestions').catch(() => [])) || []).find(x => x.id === uid);
  const items = [],
    re = () => {
      if (view === 'follows') openFollows();
    };
  const off = (t, q, y) => async () => {
    if (!(await ask(q, y, { red: true, no: '戻る' }))) return;
    guardLite(async () => {
      await rpc('friend_remove', { p_user: uid });
      if (view === 'follows') {
        hush(t);
        re();
      } else tell(t);
    });
  };
  if (f.friend) {
    items.push({
      label: f.restricted ? '制限をやめる' : '制限する',
      sub: f.restricted ? '' : 'あなたの手紙を見せない',
      go: () =>
        guardLite(async () => {
          await rpc('restrict_user', { p_user: uid, p_on: !f.restricted });
          tell(f.restricted ? '制限をやめました' : '制限しました');
          re();
        })
    });
    items.push({
      label: '友だちをやめる',
      red: true,
      go: off(
        '友だちをやめました',
        `<b>${esc(name)}さんと友だちをやめますか？</b>相手には伝わりません。`,
        '友だちをやめる'
      )
    });
  } else if (f.sent)
    items.push(
      { hint: 'リクエストを送りました' },
      {
        label: 'リクエストを取り消す',
        red: true,
        go: off('取り消しました', `<b>リクエストを取り消しますか？</b>相手には伝わりません。`, '取り消す')
      }
    );
  else if (STRANGERS || f.received || fof) {
    if (fof) items.push({ hint: `${fof.via.join('、')}さんの友だち` });
    items.push({
      label: f.received ? '友だちになる' : 'フレンドリクエストを送る',
      go: () =>
        guardLite(async () => {
          if (f.received && !(await friendOk(name))) return;
          const r = await rpc('friend_request', { p_user: uid });
          const t = r.friend ? '友だちになりました' : 'リクエストを送りました';
          if (view === 'follows') {
            hush(t);
            re();
          } else tell(t);
        })
    });
  }
  sheet(
    [...items, ...extra, { label: '通報', go: () => setTimeout(() => reportPerson(uid), 260) }],
    lift?.isConnected && lift
  );
}
// 友だち：届いたリクエスト・おすすめ・友だち・送ったリクエスト（2026-12-23 フォローをやめて、リクエストに）
async function openFollows() {
  view = 'follows';
  stopSubs();
  app.innerHTML = `<div class="nav"><a class="nbtn l" href="#me" aria-label="戻る">${IC.back}</a><span class="t">友だち</span><span class="nbtn"></span></div>
   <form class="grp" id="idF"><div class="srw"><button class="scb" type="submit" aria-label="探す">${SI(SD.mag, 22)}</button><input type="text" id="idQ" maxlength="21" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="ユーザーID" aria-label="ユーザーID" enterkeyhint="search">${CLR}</div></form><div id="idR"></div><div class="grp">${sRow(SD.link, '友だちを誘う', { id: 'fInv' })}</div><div id="fl">${LOAD}</div>`;
  holdRow($('#fl'), '.nr[data-row]', r => {
    const b = r.querySelector('[data-fu]');
    if (!b.disabled) followSheet(b.dataset.fu, b.dataset.fn, [], r);
  });
  tabs('me');
  const pics = {};
  const face = x =>
    (pics[x.id] = x.photo) && src(x.photo)
      ? `<img class="av" src="${esc(src(x.photo))}" alt="">`
      : `<span class="av" style="--c:${COLORS[hue(x.id) % COLORS.length]}">${esc(ch1(x.name))}</span>`;
  const row = (x, sub, act = '') =>
    `<div class="nr" data-row="${esc(x.id)}"><button class="fwho" data-fu="${esc(x.id)}" data-fn="${esc(x.name)}">${face(x)}<span class="nm"><b>${esc(x.name)}${keyB(x.shut)}</b>${sub ? `<span class="sub">${sub}</span>` : ''}</span></button>${act}</div>`;
  const askB = (x, t = 'リクエスト') =>
    `<button class="btn sml sub" data-ask="${esc(x.id)}" aria-label="${esc(x.name)}さんにフレンドリクエストを送る">${t}</button>`;
  const okB = x => `<button class="btn sml" data-ok="${esc(x.id)}">友だちになる</button>`;
  const noB = (x, k, l) => `<button class="nbtn frx" data-${k}="${esc(x.id)}" aria-label="${l}">${IC.close}</button>`;
  const at = x => (ids[x.id] ? '@' + esc(ids[x.id]) : '');
  const sec = (t, h, r = '') =>
    h
      ? `<section><div class="sec">${t}${r ? `<span style="float:right;font-weight:400;color:var(--sub)">${r}</span>` : ''}</div><div class="grp">${h}</div></section>`
      : '';
  // 終わった行は、その場でたたんで消す。最後の1行なら見出しごと
  const drop = b => {
    const r = b.closest('.nr'),
      s = r.closest('section');
    shrinkOut(s && s.querySelectorAll('.nr').length === 1 ? s : r);
  };
  // 押したボタンの字だけが変わって残る
  const done = (b, t) => {
    b.disabled = true;
    b.classList.add('fdone');
    b.textContent = t;
    if (!RM) b.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: EASE });
  };
  const bind = o => {
    o.querySelectorAll('[data-fu]').forEach(
      b =>
        (b.onclick = () => {
          if (b.disabled) return;
          openPerson(b.dataset.fu, { name: b.dataset.fn, photo: pics[b.dataset.fu], from: b.querySelector('.av') });
        })
    );
    o.querySelectorAll('[data-ask],[data-ok]').forEach(
      b =>
        (b.onclick = () =>
          guardLite(async () => {
            if (b.dataset.ok && !(await friendOk(b.closest('.nr')?.querySelector('.nm b')?.textContent))) return;
            const r = await rpc('friend_request', { p_user: b.dataset.ask || b.dataset.ok });
            const x = b.closest('.nr').querySelector('.frx');
            if (x) x.remove();
            hush(r.friend ? '友だちになりました' : 'リクエストを送りました');
            setTimeout(() => done(b, r.friend ? '友だち' : '送りました'), 0);
            loadAsks();
          }, b))
    );
    o.querySelectorAll('[data-no]').forEach(
      b =>
        (b.onclick = async () => {
          if (!(await askDecline())) return;
          guardLite(async () => {
            await rpc('friend_remove', { p_user: b.dataset.no });
            drop(b);
            loadAsks();
          }, b);
        })
    );
    o.querySelectorAll('[data-cx]').forEach(
      b =>
        (b.onclick = async () => {
          if (!(await ask('<b>リクエストを取り消しますか？</b>相手には伝わりません。', '取り消す', { no: '戻る' })))
            return;
          guardLite(async () => {
            await rpc('friend_remove', { p_user: b.dataset.cx });
            drop(b);
          }, b);
        })
    );
    o.querySelectorAll('[data-sx]').forEach(
      b =>
        (b.onclick = () =>
          guardLite(async () => {
            await rpc('hide_suggestion', { p_user: b.dataset.sx });
            drop(b);
          }, b))
    );
  };
  bindInvite($('#fInv'));
  // IDでさがす（2026-12-22）：ぴったり同じIDの人だけ
  $('#idF').onsubmit = e => {
    e.preventDefault();
    const b = e.submitter || e.target.querySelector('button');
    guardLite(async () => {
      const v = normId($('#idQ').value),
        w = v ? badId(v) : 'ユーザーIDを入力してください';
      if (w) throw w;
      $('#idQ').blur();
      const x = ((await rpc('find_handle', { p_handle: v })) || [])[0],
        o = $('#idR');
      if (x) await markShut([x]);
      if (!o?.isConnected) return;
      if (!x) {
        o.innerHTML =
          '<p class="empty">見つかりませんでした。<br>IDが合っているときは、招待リンクを送ってください。</p>';
        return;
      }
      const fr = x.i_follow && x.follows_me;
      o.innerHTML = `<div class="grp">${row(x, `@${esc(x.handle)}${x.is_me ? '・あなた' : fr ? '・友だち' : x.i_follow ? '・リクエスト中' : ''}`, x.is_me || x.i_follow ? '' : x.follows_me ? okB(x) : askB(x))}</div>`;
      bind(o);
      if (x.is_me) o.querySelector('.fwho').disabled = true;
    }, b);
  };
  let L = [],
    S = [],
    bad = false;
  try {
    [L, S] = await Promise.all([
      rpc('my_friends'),
      rpc('friend_suggestions').catch(() => []),
      Object.keys(info).length ? null : refreshInfo().catch(() => {})
    ]);
    L = L || [];
    S = S || [];
    await markShut([...L, ...S]);
  } catch (e) {
    bad = true;
  }
  if (bad) {
    const o = $('#fl');
    if (o && view === 'follows') {
      o.innerHTML = RETRY;
      retry(o, openFollows);
    }
    return;
  }
  await Promise.all([
    sign(L.map(x => x.photo)),
    getIds(
      L.map(x => x.id),
      true
    )
  ]);
  const box = $('#fl');
  if (!box || view !== 'follows') return;
  // ノートがいっしょの人で、まだ何もしていない人。知らない人とのノートの相手は出さない
  const have = new Set([...L, ...S].map(x => x.id));
  const mates = [
    ...new Set(
      Object.values(info)
        .flatMap(i => (i && i.d && !i.d.closed && i.d.mode !== 'random' ? i.d.members || [] : []))
        .filter(v => v !== me && !have.has(v) && !blocks.includes(v))
    )
  ].map(v => ({ id: v, name: nameOf(v), photo: prof[v]?.photo || null }));
  const via = x =>
    x.via && x.via.length
      ? x.via.map(v => esc(v) + 'さん').join('、') +
        (x.mutual > x.via.length ? `、ほか${x.mutual - x.via.length}人` : '') +
        'の友だち'
      : '';
  box.innerHTML =
    sec(
      'フレンドリクエスト',
      L.filter(x => x.received)
        .map(x => row(x, at(x), okB(x) + noB(x, 'no', '断る')))
        .join('')
    ) +
      sec(
        'おすすめ',
        mates.map(x => row(x, 'ノートの仲間', askB(x))).join('') +
          S.map(x => row(x, via(x), askB(x) + noB(x, 'sx', 'おすすめから消す'))).join('')
      ) +
      sec(
        '友だち',
        L.filter(x => x.friend)
          .map(x => row(x, at(x) + (x.restricted ? (at(x) ? '・' : '') + '制限中' : '')))
          .join('')
      ) +
      sec(
        '送ったリクエスト',
        L.filter(x => x.sent)
          .map(x => row(x, at(x), noB(x, 'cx', 'リクエストを取り消す')))
          .join('')
      ) || '<p class="empty">まだ友だちがいません。IDを聞いて探すか、リンクを送ってください。</p>';
  bind(box);
}
// リンクを送る。共有の画面は押した直後でないと開けないので、先に読んでおく
let myLink = '';
const loadLink = async n => (myLink = APP_URL + '#f-' + (await rpc('my_friend_link', { p_new: !!n })));
// done：送り終えたあとにすること
function bindInvite(b, done) {
  if (!b) return;
  loadLink().catch(() => {});
  b.onclick = () =>
    guardLite(async () => {
      if (!myLink) await loadLink();
      const t = `Duariで、毎晩21時に手紙をひらきあおう。\n${myLink}`;
      if (navigator.share) {
        try {
          await navigator.share({ text: t });
          done?.();
          return;
        } catch (e) {
          if (e?.name === 'AbortError') return;
        }
      }
      try {
        await navigator.clipboard.writeText(t);
        tell('コピーしました。LINEなどに貼れます', { el: b });
        if (done) setTimeout(done, 1800);
      } catch (e) {
        explain(esc(t).replace(/\n/g, '<br>'));
      }
    }, b);
}
async function openGuest(code) {
  view = 'guest';
  stopSubs();
  app.innerHTML = `<div class="nav"></div>${LOAD}`;
  tabs('');
  const next = () => {
    ls.set('after', '');
    guest = null;
    if (introOn()) {
      startStory();
      return;
    }
    location.replace('#home');
  };
  let x;
  try {
    x = await rpc('friend_link_peek', { p_code: code });
  } catch (e) {
    if (view === 'guest') {
      app.innerHTML = RETRY;
      retry(app, () => openGuest(code));
    }
    return;
  }
  if (view !== 'guest') return;
  if (x && x.friend && !introOn()) {
    next();
    return;
  }
  const ok = x && !x.me && !x.friend;
  app.innerHTML = `<div class="nav"></div><div class="gst">${x ? `<span class="av xl" style="--c:${COLORS[hue(code) % COLORS.length]}">${esc(ch1(x.name))}</span>` : ''}
   <h1 class="big">${!x ? 'このリンクは、もう使えません' : x.me ? 'あなたのリンクです' : x.friend ? `${esc(x.name)}さんとは、もう友だちです` : `${esc(x.name)}さんと<br>友だちになりますか？`}</h1>
   ${ok ? '<p class="lead">毎晩21時に、お互いの手紙を読めるようになります。</p>' : !x ? '<p class="lead">友だちに、新しいリンクをもらってください。</p>' : ''}
   <button class="btn" id="gY">${ok ? '友だちになる' : '次へ'}</button>${ok ? '<button class="linkbtn" id="gN">あとで</button>' : ''}</div>`;
  $('#gN') && ($('#gN').onclick = next);
  $('#gY').onclick = e => {
    if (!ok) {
      next();
      return;
    }
    guardLite(async () => {
      if (!approved) throw INVITE_ONLY;
      const r = await rpc('friend_link_accept', { p_code: code });
      homeC = null;
      noFr = false;
      // 前に友だちだった人のリンクは、リクエストとして届く（相手が受けたら友だちに戻る。2026-12-28 点検115）
      hush(r?.asked ? 'リクエストを送りました' : '友だちになりました');
      next();
    }, e.currentTarget);
  };
}
// 「…」メニュー（2026-12-20 短く）：ノートの設定／メンバー／困ったとき。まれな項目は中にまとめた
// 友だちをノートに招待（2026-12-21）：友だちを、空きのあるノートに誘う
async function inviteSheet(d) {
  let L = [],
    S = null;
  try {
    [L, S] = await Promise.all([
      rpc('invitable_friends', { p_diary: d.id }),
      rpc('diary_seats', { p_diary: d.id }).catch(() => null)
    ]);
    L = L || [];
  } catch (e) {
    tell(e);
    return;
  }
  // 返事を待っている招待も、席に数える（2026-12-28 点検111）
  const left = S
    ? Math.max(0, S.max - S.members - S.waiting)
    : (d.max || 2) - (d.members || []).length - L.filter(x => x.invited).length;
  sheet([
    { hint: left > 0 ? `あと${left}人、招待できます` : '席がうまっています。返事を待っている招待も数えています' },
    { label: 'リンクを送る', go: () => sendLink(d.code) },
    ...L.map(x =>
      x.invited
        ? {
            face: ltAv(x.id, x.name, x.photo),
            label: `${x.name}さんの招待を取り消す`,
            go: () =>
              guardLite(async () => {
                await rpc('cancel_diary_invite', { p_diary: d.id, p_user: x.id });
                tell('取り消しました');
              })
          }
        : {
            face: ltAv(x.id, x.name, x.photo),
            label: `${x.name}さんを招待する`,
            go: () =>
              guardLite(async () => {
                await rpc('invite_to_diary', { p_diary: d.id, p_user: x.id });
                tell(`${x.name}さんに招待を送りました`);
              })
          }
    )
  ]);
}

/* ---------- ひとこと紹介（Bio）（2026-12-20）：知らない人とのノートで、相手がどんな人か分かるように ---------- */
const BIO_MAX = 100;
const bios = {};
async function getBio(id, fresh) {
  if (!id) return '';
  if (!fresh && id in bios) return bios[id];
  try {
    bios[id] = (await rpc('get_bio', { p_user: id })) || '';
  } catch (e) {
    // 読めなかったときは覚えない。空だと思って書き直すと、前の紹介が消えるため
  }
  return bios[id] || '';
}
function bioField(id, v, note = true) {
  return `<textarea id="${id}" class="bio" maxlength="${BIO_MAX}" rows="3" placeholder="例：大学2年。朝の散歩と、古い映画が好きです。" aria-label="ひとこと紹介">${esc(v || '')}</textarea><div class="bioc"><span>${note ? '本名・連絡先・住所は書かないでください。' : ''}</span><span id="${id}N">${[...(v || '')].length}/${BIO_MAX}</span></div>`;
}
function bindBio(id, on) {
  const t = $('#' + id);
  if (!t) return;
  const n = $('#' + id + 'N');
  const up = () => {
    const L = t.value.split('\n');
    if (L.length > 3) {
      const at = t.selectionStart;
      t.value = L.slice(0, 3).join('\n') + ' ' + L.slice(3).join(' ');
      if (document.activeElement === t) t.setSelectionRange(at, at);
    }
    if (n) n.textContent = [...t.value].length + '/' + BIO_MAX;
  };
  t.oninput = () => {
    up();
    on && on(t.value);
  };
  up();
}
async function saveBio(v) {
  const r = await say('save_bio', { p_bio: v || '' });
  bios[me] = r || '';
  return bios[me];
}
async function editBio(after) {
  const v0 = await getBio(me);
  askPage('ひとこと紹介', {
    foot: `友だちとノートの相手に見えます。${STRANGERS ? '知らない人とのノートでも見えます。' : ''}`,
    opts: bioField('bioE', v0),
    save: async () => {
      const r = await saveBio($('#bioE').value);
      hush(r ? 'ひとこと紹介を保存しました' : 'ひとこと紹介を消しました');
      after && after(r);
    }
  });
  bindBio('bioE');
}
/* ---------- ユーザーID（2026-12-22）：ペンネームとは別の、重ならないID。友だちはこれでさがせる ---------- */
const ids = {};
const normId = v =>
  String(v || '')
    .trim()
    .normalize('NFKC')
    .replace(/^@/, '')
    .toLowerCase();
const ID_CH = /[^a-z0-9_.]/,
  ID_DOT = /^\.|\.$|\.\./;
function badId(v) {
  if (!v) return 'ユーザーIDを入力してください';
  if (ID_CH.test(v)) return 'IDに使えるのは、半角の英小文字・数字・_ と . です';
  if (v.length < 4 || v.length > 20) return 'IDは4〜20文字にしてください';
  if (ID_DOT.test(v)) return '「.」は、最初と最後には使えません。2つ続けても使えません';
  return '';
}
// 運営とまちがえる名前は使えない。サーバーの _safe_guard・save_handle と同じ決まりで、管理人だけは使える
const OURS_ID = /duari|^(admin|administrator|official|support|staff|help|info|system|root|moderator)$/;
function badName(v) {
  if (isOwner) return '';
  const m = String(v || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s・.。、,_*/|-]/g, '')
    .match(/管理人|管理者|運営|公式|事務局|duari|official|^admin/);
  return m ? `ペンネームに「${m[0]}」は使えません` : '';
}
// IDの決まり：打つ前から見せ、打つたびに、守れた所は ✓、だめな所は ✕ にする。めったに当たらない決まりは、当たったときだけ出す
const idRules = id => `<ul class="uidr" id="${id}R" aria-live="polite"></ul>`;
function idLive(t, taken) {
  const R = $('#' + t.id + 'R');
  if (!R) return;
  const v = normId(t.value),
    row = (s, x) => `<li class="${s}">${x}</li>`,
    ch = ID_CH.test(v);
  R.innerHTML =
    row(!v || v.length < 4 ? '' : v.length > 20 ? 'ng' : 'ok', '4〜20文字') +
    row(!v ? '' : ch ? 'ng' : 'ok', '半角の英小文字と数字、「_」「.」だけ') +
    (ID_DOT.test(v) ? row('ng', '「.」は、最初・最後・2つ続けては使えません') : '') +
    (!isOwner && OURS_ID.test(v)
      ? row('ng', /duari/.test(v) ? '「duari」は使えません' : `「${esc(v)}」は使えません`)
      : '') +
    (taken ? row('ng', `「${esc(v)}」は、もう使われています`) : '');
}
async function getIds(list, fresh) {
  const q = list.filter(x => fresh || !(x in ids));
  if (!q.length) return;
  try {
    const L = (await rpc('get_handles', { p_ids: q })) || [];
    q.forEach(x => (ids[x] = ''));
    L.forEach(x => (ids[x.id] = x.handle));
  } catch (e) {}
}
async function saveId(v) {
  v = normId(v);
  const w = badId(v);
  if (w) throw w;
  if (v !== ids[me])
    try {
      ids[me] = await rpc('save_handle', { p_handle: v });
    } catch (e) {
      {
        const t = $('#uidA') || $('#uidE');
        if (/もう使われて/.test(e) && t) idLive(t, true);
      }
      throw e;
    }
  return ids[me];
}
function idField(id, v) {
  return `<label class="uid"><span>@</span><input type="text" id="${id}" maxlength="21" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="例：sora_123" aria-label="ユーザーID" value="${esc(v || '')}" oninput="if(/^[@＠]/.test(this.value))this.value=this.value.slice(1);idLive(this)" onchange="this.value=normId(this.value)"></label>`;
}
function editId(after) {
  askPage('ユーザーID', {
    foot: '友だちは、このIDであなたを探せます。',
    opts: idField('uidE', ids[me]) + idRules('uidE'),
    save: async () => {
      const r = await saveId($('#uidE').value);
      hush('@' + r + 'に決めました');
      after && after(r);
    }
  });
  idLive($('#uidE'));
}
// 人そのものの通報（名前・アイコン・紹介。ノートからなら、グループの名前も）
const reportPerson = (uid, d) =>
  askWhy('この人', w => rpc('report_person', { p_user: uid, p_reason: w, p_diary: d?.id || null }));
// ノートで自分の名前を押したとき：自分の紹介を書きかえる
async function mySheet(d) {
  const b = await getBio(me, true);
  sheet([
    {
      html: `<div class="psh">${av(me, d, 'l')}<b>${esc(nameOf(me, d))}${admB(me)}</b><p class="${b ? '' : 'nob'}">${b ? esc(b) : 'ひとこと紹介はまだありません'}</p></div>`
    },
    {
      label: b ? 'ひとこと紹介を書き直す' : 'ひとこと紹介を書く',
      go: () =>
        setTimeout(
          () =>
            editBio(() => {
              if (view === 'diary' && cur.reload) cur.reload();
            }),
          260
        )
    }
  ]);
}
/* ---------- 友だちのプロフィール（2026-12-23） ---------- */
// 友だちの関係を読む・変える所は、ここだけ
// 友だちのリクエストを受ける前の一言（2026-12-24 点検42）：IDだけで知らない人とつながり、2人のノートに招待できてしまうので
const friendOk = name =>
  ask(
    `<b>${esc(name || 'この人')}さんと友だちになりますか？</b>友だちになると、お互いの手紙を読めて、ノートにも招待できます。会ったことのない人なら、断っても大丈夫です。相手には伝わりません。知らない人とのノートは、18歳から使えます。`,
    '友だちになる'
  );
const friendApi = {
  state: u => rpc('friend_state', { p_user: u }),
  request: u => rpc('friend_request', { p_user: u }),
  accept: u => rpc('friend_request', { p_user: u }),
  remove: u => rpc('friend_remove', { p_user: u })
};
// o: name・photo=分かっている名前と写真／from=押したアイコン（そこから大きくなる）／d=ノート（知らない人の写真を隠すため）／extra=「…」に足す項目
async function openPerson(uid, o = {}) {
  if (!uid) return;
  if (uid === me) return mySheet(o.d);
  if ($('#pf')) return;
  const d = o.d,
    rnd = d?.mode === 'random',
    adm = view === 'diary' && !!cur.admin,
    name = o.name || nameOf(uid, d),
    pr = prof[uid] || {},
    u = !rnd && src(o.photo || pr.photo);
  const el = document.createElement('div');
  el.id = 'pf';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', name + 'のプロフィール');
  el.innerHTML = `<i class="pfb"></i><div class="pfc"><div class="nav"><button class="nbtn l" id="pfX" aria-label="戻る">${IC.back}</button><span class="t"></span>${adm ? '<span class="nbtn"></span>' : `<button class="nbtn r" id="pfM" aria-label="その他の操作">${IC.more}</button>`}</div>
   <div class="shero"><div class="mav">${u ? `<img src="${esc(u)}" alt="">` : `<span style="--c:${COLORS[hue(uid) % COLORS.length]}">${esc(ch1(name) || '?')}</span>`}</div>
    <b class="snm">${esc(name)}${admB(uid)}</b><span class="suid" id="pfI" hidden></span>
    ${pr.cc && pr.tz && pr.tz !== myTz ? `<small class="pft">${esc(flag(pr.cc))} ${esc(tzTime(Date.now(), pr.tz))}</small>` : ''}
    <p class="sbio" id="pfBio" hidden></p><div id="pfA"></div></div>
   <div id="pfL"></div></div>`;
  const av0 = el.querySelector('.mav'),
    from = o.from && o.from.isConnected ? o.from : null,
    pfb = el.querySelector('.pfb'),
    pfc = el.querySelector('.pfc'),
    rest = () => [...el.querySelectorAll('.pfc>.nav,.pfc>#pfL,.shero>:not(.mav)')];
  let f = null,
    bio = '',
    changed = false;
  // 押したアイコンが、そのまま大きくなって上に来る。もどると元の場所に帰る
  const fly = open => {
    const q = from.getBoundingClientRect(),
      B = av0.getBoundingClientRect(),
      opt = { duration: open ? 420 : 340, easing: EASE, fill: 'both', direction: open ? 'normal' : 'reverse' };
    from.style.visibility = 'hidden';
    const t = `translate(${q.left + q.width / 2 - B.left - B.width / 2}px,${q.top + q.height / 2 - B.top - B.height / 2}px) scale(${q.width / B.width})`;
    // 引いて閉じるときは、引いて薄くなったところから消す
    const op = e => getComputedStyle(e).opacity;
    const A = [
      fade(pfb, 0, op(pfb), { ...opt, duration: open ? 300 : 340 }),
      ...rest().map(e => fade(e, 0, op(e), { ...opt, duration: open ? 300 : 200, delay: open ? 120 : 0 })),
      av0.animate([{ transform: t }, { transform: 'none' }], opt)
    ];
    return A.at(-1).finished.then(() => open && A.forEach(a => a.cancel())); // 残すと、引いても薄くならない
  };
  const near = () => {
    if (!from || !from.isConnected) return false;
    const q = from.getBoundingClientRect();
    return q.width > 0 && q.bottom > 0 && q.top < innerHeight;
  };
  const done = () => {
    if (from) from.style.visibility = '';
    if (changed && view === 'follows') openFollows();
  };
  const close = () => {
    if (el._bye) return;
    if (RM || swiped || !near() || el.scrollTop > 40) {
      done();
      bye(el, 400);
      return;
    }
    el._bye = 1;
    el.style.pointerEvents = 'none';
    el.getAnimations({ subtree: true }).forEach(a => a.cancel());
    fly(false)
      .catch(() => {})
      .then(() => {
        el.remove();
        done();
      });
  };
  layer(el, close);
  document.body.append(el);
  el.querySelector('#pfX').onclick = close;
  // 上か下に引くと、アイコンが指についてきて、離すと元の場所に帰る（2026-12-27 ユーザー「ほかのところも同じように」）
  let ready = true,
    back = 0;
  tug(el, {
    can: e => (!ready || el._bye || e.touches[0].clientX <= 24 ? null : tugRoom(e, el)),
    hold: (y, tr) => {
      if (el._bye) return;
      const tn = t => (tr ? t : 'none');
      clearTimeout(back);
      pfc.style.marginBottom = '100vh'; // 上へずらしても、読んでいた所が動かないように
      pfc.style.transition = tn(`translate .3s ${SMOOTH}`);
      pfc.style.translate = `0 ${y}px`;
      pfb.style.transition = tn('opacity .3s');
      pfb.style.opacity = 1 - 0.55 * Math.min(1, Math.abs(y) / 320);
      rest().forEach(e => {
        e.style.transition = tn('opacity .3s');
        e.style.opacity = Math.max(0, 1 - Math.abs(y) / 140);
      });
      if (tr)
        back = setTimeout(() => {
          pfc.style.marginBottom = pfc.style.transition = pfc.style.translate = '';
          [pfb, ...rest()].forEach(e => (e.style.transition = e.style.opacity = ''));
        }, 320);
    },
    close: () => {
      el.classList.add('flung');
      close();
    }
  });
  if (!RM) {
    if (near()) {
      ready = false;
      fly(true).then(
        () => {
          ready = true;
          if (!el._bye) from.style.visibility = '';
        },
        () => {}
      );
    } else el.classList.add('in');
  }
  // 友だちでないときだけ、主役のボタンが1つ出る
  const act = () => {
    const b = el.querySelector('#pfA');
    if (adm || !f) return;
    b.innerHTML = f.friend
      ? ''
      : f.sent
        ? '<p class="pfn">リクエストを送りました</p>'
        : `<button class="btn" id="pfF">${f.received ? '友だちになる' : 'フレンドリクエストを送る'}</button>`;
    const g = b.querySelector('#pfF');
    if (g) {
      arrive([g]);
      g.onclick = () =>
        guardLite(async () => {
          if (f.received && !(await friendOk(name))) return;
          await friendApi[f.received ? 'accept' : 'request'](uid);
          changed = true;
          homeC = null;
          hush(f.received ? '友だちになりました' : 'リクエストを送りました');
          await load();
        }, g);
    }
  };
  const books = async () => {
    const b = el.querySelector('#pfL');
    // 公開の人は、公開にしてからの手紙の本が並ぶ（2026-12-25 ユーザー決定）
    const O = (!adm && f?.open && (await rpc('open_book', { p_user: uid }).catch(() => []))) || [];
    if (el._bye) return;
    const old = document.createElement('div');
    if (O.length) {
      old.innerHTML = '<div class="sec hd">思い出</div><div></div>';
      drawBooks(old.lastElementChild, O);
    }
    if (adm || !f || !f.friend) {
      b.replaceChildren(...old.children);
      arrive(b.children);
      return;
    }
    // 非公開の友だちの手紙の記録は、その人のもの。ここには出さず、2人のノートだけを並べる（2026-12-24 ユーザー決定）
    if (!Object.keys(info).length) await refreshInfo().catch(() => {});
    if (el._bye) return;
    const L = Object.values(info)
      .map(i => ({ d: i.d, k: (i.d.start || ymd(new Date(i.d.created))).slice(0, 7) }))
      .filter(x => x.d.mode === 'pair' && x.d.members.includes(uid))
      .sort((x, y) => (x.k < y.k ? 1 : x.k > y.k ? -1 : y.d.created - x.d.created));
    if (!L.length) {
      b.replaceChildren(...old.children);
      arrive(b.children);
      return;
    }
    b.replaceChildren(...old.children);
    b.insertAdjacentHTML(
      'beforeend',
      `<div class="sec hd">2人のノート</div><div class="books">${L.map(x => bookHtml(x.k, `data-d="${esc(x.d.code)}"`)).join('')}</div>`
    );
    b.querySelectorAll('[data-d]').forEach(
      x =>
        (x.onclick = () => {
          const h = '#d-' + x.dataset.d;
          if (location.hash === h) return close();
          location.hash = h;
          done();
          bye(el, 400);
          document.querySelector('#lt #ltX')?.click();
        })
    );
    arrive(b.children);
  };
  const load = async () => {
    const [s, b] = await Promise.all([friendApi.state(uid).catch(() => null), getBio(uid, true), getIds([uid], true)]);
    if (el._bye) return;
    f = s;
    bio = b;
    const i = el.querySelector('#pfI'),
      p = el.querySelector('#pfBio');
    if (ids[uid] && i.hidden) {
      i.textContent = '@' + ids[uid];
      i.hidden = false;
      arrive([i]);
    }
    if (bio && p.hidden) {
      p.textContent = bio;
      p.hidden = false;
      phrase(p);
      arrive([p]);
    }
    const n = el.querySelector('.snm');
    if (f?.shut && !n.querySelector('.keyb')) {
      n.insertAdjacentHTML('beforeend', keyB(true));
      arrive([n.lastElementChild]);
    }
    act();
    await books();
  };
  const block = async () => {
    if (!Object.keys(info).length) await refreshInfo().catch(() => {});
    const two = Object.values(info)
      .map(x => x && x.d)
      .filter(x => x && !x.closed && (x.mode === 'pair' || x.mode === 'random') && (x.members || []).includes(uid));
    if (
      !(await ask(
        `<b>${esc(name)}さんをブロックしますか？</b>お互いの手紙が見えなくなります。${two.length ? '2人のノートも終わります。' : ''}解除は、設定の「プライバシー」からできます。`,
        'ブロック',
        { red: true }
      ))
    )
      return;
    guard(async () => {
      for (const x of two) await rpc('block_user', { p_diary: x.id, p_user: uid });
      await rpc('block_person', { p_user: uid });
      blocks = [...new Set([...blocks, uid])];
      homeC = null;
      hush('ブロックしました');
      changed = true;
      close();
      document.querySelector('#lt #ltX')?.click();
      if (view === 'home') openHome();
      else if (view === 'diary' && cur.reload) cur.reload();
    });
  };
  const m = el.querySelector('#pfM');
  if (m)
    m.onclick = () => {
      if (!f) {
        load();
        return;
      }
      const later = fn => () => setTimeout(fn, 260);
      sheet([
        ...(o.extra || []),
        ...(f.friend
          ? [
              {
                label: f.restricted ? '制限をやめる' : '制限する',
                sub: f.restricted ? '' : 'あなたの手紙を見せない',
                go: () =>
                  guardLite(async () => {
                    const on = !f.restricted;
                    await rpc('restrict_user', { p_user: uid, p_on: on });
                    f.restricted = on;
                    changed = true;
                    tell(on ? '手紙を見せないようにしました' : '制限をやめました');
                  })
              }
            ]
          : []),
        { label: '通報', go: later(() => reportPerson(uid, d)) },
        ...(f.friend || f.sent
          ? [
              {
                label: f.friend ? '友だちをやめる' : 'リクエストを取り消す',
                red: f.friend,
                go: later(async () => {
                  if (
                    f.friend &&
                    !(await ask(
                      `<b>${esc(name)}さんと友だちをやめますか？</b>お互いの手紙が見えなくなります。相手には伝わりません。`,
                      '友だちをやめる',
                      { red: true, no: '閉じる' }
                    ))
                  )
                    return;
                  guardLite(async () => {
                    await friendApi.remove(uid);
                    changed = true;
                    homeC = null;
                    await load();
                  });
                })
              }
            ]
          : []),
        { label: 'ブロックする', red: true, go: later(block) }
      ]);
    };
  await load();
}
