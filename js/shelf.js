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
  const grp = d.mode === 'group';
  const name = grp
    ? d.gname || 'グループ'
    : others.length
      ? nameOf(others[0], d)
      : d.mode === 'random'
        ? '相手をさがしています'
        : '相手を待っています';
  const icon = grp ? gIcon(d) : others.length ? av(others[0], d) : `<span class="av" style="--c:#c7c7cc">？</span>`;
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
              : `届くまで あと${left(l.deliverAt - Date.now())}`,
          wait: d.mode === 'random' ? 'つながるのを待っています' : `合言葉 ${code}`,
          full: '書き終えました',
          closed: '終わった日記'
        }[st.k];
  const done = st.k === 'full' || st.k === 'closed';
  const pinned = ls.get('pins', []).includes(code);
  return `<a class="nr ${st.k === 'mine' ? 'go' : ''} ${done ? 'done' : ''}" href="#d-${esc(code)}">${icon}<div class="nm"><div><b>${esc(name)}</b>${d.test || d.vol > 1 || d.mode === 'random' ? `<span class="md">${[d.test ? 'テスト' : '', d.mode === 'random' ? MODE.random : '', d.vol > 1 ? `${d.vol}冊目` : ''].filter(Boolean).join('・')}</span>` : ''}</div><p>${esc(msg || '')}</p></div><span class="rt">${pinned ? `<span class="pin">${IC.pin}</span>` : ''}<small>${esc(when(l?.at || d.created))}</small>${i.go ? '<span class="dot"></span>' : ''}</span></a>`;
}
function drawShelf() {
  if (view !== 'shelf') return;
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
  // 上がふたり（知らない人も）、下がグループ（2026-12-24 ユーザー決定）。それぞれの中は、固定・自分の番・新しい順、終わったノートは最後
  const end = c => ['full', 'closed'].includes(info[c].st.k),
    my = c => info[c].st.k === 'mine';
  codes.sort((a, b) => end(a) - end(b) || pins.includes(b) - pins.includes(a) || my(b) - my(a) || t(b) - t(a));
  const all = mineC().length;
  const grp = (h, list) =>
    list.length ? `<div class="sec">${h}</div><div class="grp">${list.map(rowOf).join('')}</div>` : '';
  $('#list').innerHTML = !all
    ? `<div class="card" style="text-align:center;align-items:center;padding:28px 16px"><img class="dmk2" src="mark.png" alt="" width="64" height="64" style="margin:0 auto 12px"><h3>まだノートがありません</h3><p>合言葉をもらった人も、ここから。</p><a class="btn" href="#start" style="max-width:260px">ノートをはじめる</a></div>`
    : (grp(
        'ふたり',
        codes.filter(c => info[c].d.mode !== 'group')
      ) +
        grp(
          'グループ',
          codes.filter(c => info[c].d.mode === 'group')
        ) || '<p class="empty">見つかりませんでした</p>') +
      (waitC.length
        ? `<button class="hmore" id="bWait" style="display:block;width:100%;margin-top:14px;border:0;background:none;color:var(--sub);font:inherit;text-align:center">相手を待っているノート ${waitC.length}冊</button>`
        : '');
  $('#bWait') &&
    ($('#bWait').onclick = () =>
      sheet([
        { hint: 'まだ相手が参加していないノートです。合言葉を相手に送ると参加できます' },
        ...waitC.map(c => {
          const d = info[c].d;
          return {
            label:
              d.mode === 'random'
                ? '知らない人：相手をさがしています'
                : `${d.mode === 'group' ? 'グループ「' + (d.gname || 'グループ') + '」' : 'ふたり'}・合言葉 ${d.code || c}`,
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
  invs.length && asksN === invs.length ? 'ノートへの招待' : invs.length ? '申しこみと招待' : '交換日記の申しこみ';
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
const askDecline = () => ask('<b>ことわりますか？</b>相手には伝わりません。', 'ことわる');
async function openAsks() {
  view = 'asks';
  stopSubs();
  app.innerHTML = `<div class="nav"><a class="nbtn l" href="#home" aria-label="もどる">${IC.back}</a><span class="t">申しこみ</span><span class="nbtn"></span></div><div id="al"><p class="empty ld">読みこんでいます…</p></div>`;
  tabs('home');
  const [a, ab] = await Promise.all([loadAsks(), rpc('ask_bios').catch(() => [])]);
  const box = $('#al');
  if (!box || view !== 'asks') return;
  const bm = {};
  (ab || []).forEach(x => {
    if (x && x.bio) bm[x.id] = x.bio;
  });
  if (invs.length) app.querySelector('.nav .t').textContent = a.length ? '申しこみと招待' : 'ノートへの招待';
  const iv = invs.length
    ? `${a.length ? '<div class="sec">ノートへの招待</div>' : ''}<div class="grp">${invs.map(x => `<div class="ai ask"><div class="h"><b>${esc(x.from_name)}さんから</b><span style="color:var(--sub)">${dt(Date.parse(x.at))}</span></div><span class="sub1">${x.mode === 'group' ? `グループ「${esc(x.gname || 'グループ')}」` : 'ふたりの交換日記'}・${esc((x.members || []).join('、'))}</span><div class="row"><button class="btn sml" data-iy="${esc(x.id)}">参加する</button><button class="btn sml sub" data-in="${esc(x.id)}">ことわる</button></div></div>`).join('')}</div>`
    : '';
  box.innerHTML =
    iv +
    (a.length && invs.length ? '<div class="sec">交換日記の申しこみ</div>' : '') +
    (a.length
      ? `<div class="grp">${a.map(x => `<div class="ai ask"><div class="h"><b>${esc(x.from_name)}</b><span style="color:var(--sub)">${dt(Date.parse(x.at))}</span></div>${bm[x.id] ? `<p class="abio">${esc(bm[x.id])}</p>` : ''}${x.my_note ? `<span class="sub1">あなたの日記「${esc(x.my_note)}${x.my_note.length >= 40 ? '…' : ''}」を読んで</span>` : ''}<div class="row"><button class="btn sml" data-ay="${esc(x.id)}">はじめる</button><button class="btn sml sub" data-an="${esc(x.id)}">ことわる</button></div></div>`).join('')}</div>`
      : invs.length || asksBad
        ? ''
        : '<p class="empty">いまは申しこみはありません</p>') +
    (asksBad ? RETRY : '');
  box.querySelectorAll('[data-re]').forEach(b => (b.onclick = openAsks));
  box.querySelectorAll('[data-iy]').forEach(
    b =>
      (b.onclick = e =>
        guardLite(async () => {
          const r = await rpc('answer_diary_invite', { p_id: b.dataset.iy, p_ok: true });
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
   <div class="hd2"><h1 class="big">ノート</h1><a class="plusb" href="#start" aria-label="ノートをつくる">${IC.add}</a></div>
   ${!ready ? `<div class="warn">${failMsg ? esc(failMsg) : '読みこんでいます…'}</div>` : ''}
   ${Object.keys(info).length > 5 ? '<input type="text" class="search" id="q" placeholder="名前でさがす" aria-label="名前でさがす">' : ''}
   <div id="list">${ready ? '<p class="empty ld">ノートを集めています…</p>' : ''}</div>`;
  const qi = $('#q');
  if (qi) {
    qi.value = query;
    qi.oninput = () => {
      query = qi.value.trim();
      drawShelf();
    };
  }
  tabs('shelf');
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
        .gte('at', new Date(Date.now() - 7 * 864e5).toISOString())
        .order('at', { ascending: false })
        .limit(100)
    ); /* 1週間より前のお知らせは、今の画面と言葉がちがうので出さない（2026-12-24 点検46） */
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
  /* はじめての人に、前のお知らせをまとめて出さない（2026-12-24 点検46） */ const un = unseenNews();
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
      (un.length > 3 ? `<div style="margin-top:10px;font-size:14px"></div>` : '')
  );
  ls.set('newsSeen', Date.parse(news[0].at));
  if (view === 'shelf') openShelf();
}
async function openNews() {
  view = 'news';
  stopSubs();
  app.innerHTML = `<div class="nav"><a class="nbtn l" href="#home" aria-label="もどる">${IC.back}</a><span class="t">お知らせ</span><span class="nbtn"></span></div><p class="empty ld">読みこんでいます…</p>`;
  tabs('');
  await Promise.all([loadNews(), loadAsks()]);
  if (view !== 'news') return;
  const seen = newsSeen();
  app.innerHTML = `<div class="nav"><a class="nbtn l" href="#home" aria-label="もどる">${IC.back}</a><span class="t">お知らせ</span><span class="nbtn"></span></div>
   ${frN ? `<div class="grp" style="margin-bottom:12px"><a class="nr go" href="#follows"><div class="nm"><div><b>フレンドリクエスト</b></div><div class="sub">${frN}件</div></div></a></div>` : ''}
   ${asksN ? `<div class="grp" style="margin-bottom:12px"><a class="nr go" href="#asks"><div class="nm"><div><b>${asksWord()}</b></div><div class="sub">${asksN}件</div></div></a></div>` : ''}
   ${news.length ? `<div class="grp">${news.map(n => `<div class="ai"><div class="h"><b>${esc(n.title)}</b>${Date.parse(n.at) > seen ? '<span class="pill open">新着</span>' : ''}</div><span style="color:var(--sub)">${dt(Date.parse(n.at))}</span><span style="white-space:pre-wrap">${esc(n.body)}</span>${isOwner ? `<div class="row"><button data-nd="${esc(n.id)}" style="color:var(--act)">消す</button></div>` : ''}</div>`).join('')}</div>` : newsBad || asksBad ? '' : '<p class="empty">まだお知らせはありません</p>'}${newsBad || asksBad ? RETRY : ''}`;
  app.querySelectorAll('[data-re]').forEach(b => (b.onclick = openNews));
  if (news.length) ls.set('newsSeen', Date.parse(news[0].at));
  app.querySelectorAll('[data-nd]').forEach(
    b =>
      (b.onclick = async () => {
        if (
          !(await ask('<b>このお知らせを消しますか？</b>全員の画面から消えて、もとにはもどせません。', '消す', {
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
   <div class="card"><h3>合言葉をもらった人</h3><p>届いた6文字の合言葉を入れてください。</p>
     <input type="text" id="jc" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="例：K7Q2MP" aria-label="合言葉" style="font-family:ui-monospace,monospace;letter-spacing:.2em;text-transform:uppercase">
     <button class="btn" id="bJoin">参加する</button></div>`;
    tabs('shelf');
    $('#bJoin').onclick = e => joinByCode($('#jc').value, e.currentTarget);
    return;
  }
  const SIC = {
    pair: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="8.5" cy="9" r="3.2"/><circle cx="15.5" cy="9" r="3.2"/><path d="M3 19c.8-3 2.9-4.6 5.5-4.6S13.2 16 14 19M10 19c.8-3 2.9-4.6 5.5-4.6S20.2 16 21 19"/></svg>',
    str: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/></svg>'
  };
  app.innerHTML = `<div class="nav"><a class="nbtn l" href="#shelf" aria-label="もどる">${IC.back}</a><span class="t">はじめる</span><span class="nbtn"></span></div>
   <div class="stiles"${STRANGERS ? '' : ' hidden'}>
    <button class="tile2" data-k="fr">${SIC.pair}<b>友だちと</b><span>2〜6人で</span></button>
    <a class="tile2" href="#stranger">${SIC.str}<b>知らない誰かと</b><span>ペンネームで文通</span></a>
   </div>
   <div class="card" id="cfg" hidden></div>
   <div class="sec">合言葉をもらった人</div>
   <div class="joinrow"><input type="text" id="jc" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="6文字の合言葉" aria-label="合言葉" style="font-family:ui-monospace,monospace;letter-spacing:.2em;text-transform:uppercase"><button class="btn sub" id="bJoin">参加</button></div>`;
  tabs('shelf');
  const cfg = $('#cfg');
  document.querySelectorAll('.tile2[data-k]').forEach(
    t =>
      (t.onclick = () => {
        const on = t.classList.contains('on');
        document.querySelectorAll('.tile2').forEach(x => x.classList.remove('on'));
        if (on) {
          shrinkOut(cfg, () => {
            cfg.hidden = true;
          });
          return;
        }
        t.classList.add('on');
        cfg.hidden = false;
        cfg.innerHTML = `<div class="seg" role="radiogroup" aria-label="人数">${[2, 3, 4, 5, 6].map(n => `<label><input type="radio" name="gm" value="${n}" ${n === 2 ? 'checked' : ''}>${n}人</label>`).join('')}</div><input type="text" id="gn" maxlength="16" placeholder="グループの名前" aria-label="グループの名前" hidden><div class="seg" id="dlw" role="radiogroup" aria-label="届くまで"><label><input type="radio" name="dl" value="now" checked>すぐ届く</label><label><input type="radio" name="dl" value="slow">ひと晩おいて届く</label></div><button class="btn" id="bMk">ノートをつくる</button>`;
        grow(cfg);
        cfg.querySelectorAll('input[name=gm]').forEach(
          r =>
            (r.onchange = () => {
              const g = $('#gn'),
                h = +r.value < 3;
              if (h === g.hidden) return;
              if (h)
                shrinkOut(g, () => {
                  g.hidden = true;
                });
              else {
                g.hidden = false;
                grow(g);
              }
            })
        );
        $('#bMk').onclick = e =>
          guard(async () => {
            const n = +document.querySelector('input[name=gm]:checked').value,
              dl = document.querySelector('input[name=dl]:checked')?.value || 'now';
            if (!Object.keys(info).length) await refreshInfo().catch(() => {});
            const had = unsure.had || (unsure.had = new Set(Object.keys(info)));
            const r = await sure(
              'mk',
              () =>
                rpc(
                  'create_diary',
                  n === 2
                    ? { p_mode: 'pair', p_delivery: dl, p_max: 2, p_tz: myTz || null, p_cc: myCc || null }
                    : {
                        p_mode: 'group',
                        p_delivery: dl,
                        p_max: n,
                        p_gname: $('#gn').value.trim() || 'グループ',
                        p_gcolor: GCOLORS[hue(Date.now()) % GCOLORS.length],
                        p_tz: myTz || null,
                        p_cc: myCc || null
                      }
                ),
              async () => {
                await refreshInfo();
                const c = Object.keys(info).find(c => {
                  const x = info[c].d;
                  return (
                    !had.has(c) &&
                    x.mode === (n === 2 ? 'pair' : 'group') &&
                    x.created > _realNow() - 6e5 &&
                    (x.members || []).length === 1
                  );
                });
                return c && { code: c };
              }
            );
            unsure.had = null;
            go(r.code);
          }, e.currentTarget);
      })
  );
  $('#bJoin').onclick = e => joinByCode($('#jc').value, e.currentTarget);
  // えらぶものが1つなら、はじめからひらいておく
  if (!STRANGERS) $('.tile2[data-k]').click();
}
function openStranger() {
  view = 'stranger';
  stopSubs();
  app.innerHTML = `<div class="nav"><a class="nbtn l" href="#start" aria-label="もどる">${IC.back}</a><span class="t">知らない誰かと</span><span class="nbtn"></span></div>
   <div class="card"><p>日記は、8時間後に届きます。18歳から。</p></div>
   <div class="card"><h3>ひとこと紹介</h3><p>ペンネーム・国旗と時刻も、相手に見えます。</p>${bioField('bioS', bios[me] || '', false)}</div>
   <div class="warn">本名・連絡先・住所は書かないでください。</div>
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
  app.innerHTML = '<p class="empty ld">読みこんでいます…</p>';
  tabs('');
  try {
    await refreshInfo();
  } catch (e) {}
  if (view !== 'write') return;
  const gos = Object.keys(info).filter(c => info[c].go);
  location.replace(gos.length === 1 ? '#d-' + gos[0] : '#shelf');
}
function askText(msg, def) {
  return ask(msg, '送る', {
    opts: `<textarea id="askT" class="ta" style="min-height:90px;background:var(--fill);border-radius:10px;padding:8px">${esc(def)}</textarea>`
  }).then(ok => (ok ? ($('#askT')?.value || '').trim() || null : null));
}
