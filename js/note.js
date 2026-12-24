// ノートの中：読む、書く、めくる、リアクション、ノートの設定

async function loadDiary(code) {
  const row = await q(sb.from('diaries').select(DSEL).eq('code', code).maybeSingle());
  if (!row) return null;
  const d = mapD(row);
  const [full, heads] = await Promise.all([
    q(sb.from('pages').select('*').eq('diary_id', d.id).order('n')),
    rpc('page_heads', { p_ids: [d.id] })
  ]);
  const byN = {};
  (full || []).forEach(r => (byN[r.n] = r));
  const pages = (heads || []).map(h => mapP(byN[h.n] || h)).sort((a, b) => a.n - b.n);
  const link = [d.prevId, d.nextId].filter(Boolean);
  if (link.length) {
    try {
      const ls2 = await q(sb.from('diaries').select('id,code').in('id', link));
      ls2.forEach(x => {
        if (x.id === d.prevId) d.prev = x.code;
        if (x.id === d.nextId) d.next = x.code;
      });
    } catch (e) {}
  }
  try {
    const [pl, pr] = await Promise.all([
      q(sb.from('diary_places').select('*').eq('diary_id', d.id).maybeSingle()),
      q(sb.from('place_presence').select('until').eq('diary_id', d.id).eq('user_id', me).maybeSingle())
    ]);
    if (pl) {
      d.place = mapPlace(pl);
      d.hereUntil = pr ? Date.parse(pr.until) : 0;
    }
  } catch (e) {}
  await loadProfiles(d.members || []);
  if (isOwner) {
    const hid = pages.filter(p => p.hidden && p.id);
    if (hid.length) {
      try {
        const hs = await q(
          sb
            .from('hidden_pages')
            .select('page_id,body,photo')
            .in(
              'page_id',
              hid.map(p => p.id)
            )
        );
        hs.forEach(h => {
          const p = pages.find(x => x.id === h.page_id);
          if (p) {
            p.text = h.body;
            p.photo = h.photo ? { back: h.photo } : null;
          }
        });
      } catch (e) {}
    }
  }
  const pids = pages.filter(p => p.id).map(p => p.id);
  if (pids.length) {
    try {
      const rs = await q(
        sb.from('page_reactions').select('page_id,user_id,kind,photo,at').in('page_id', pids).order('at')
      );
      pages.forEach(p => (p.reacts = rs.filter(r => r.page_id === p.id)));
    } catch (e) {
      console.warn(e);
    }
  }
  await sign([...pages.map(p => p.photo?.back), ...pages.flatMap(p => (p.reacts || []).map(r => r.photo))]);
  return { d, pages };
}
let carry = null; // 書いている途中で月がかわったときに、写真ごと次の月の紙へ移る
function openDiary(code) {
  view = 'diary';
  stopSubs();
  cur = { code, d: null, pages: [], writing: false, pi: null };
  app.innerHTML = `<div class="nav"><a class="nbtn l" href="#shelf" aria-label="ノートへ">${IC.back}</a><span class="t"></span><span class="nbtn"></span></div><p class="empty ld">ノートをひらいています…</p>`;
  tabs('');
  const load = async first => {
    let r;
    try {
      r = await loadDiary(code);
    } catch (e) {
      if (first && view === 'diary' && cur.code === code) {
        app.innerHTML = `<div class="nav"><a class="nbtn l" href="#shelf">${IC.back}</a></div>${RETRY}`;
        retry(app, () => openDiary(code));
      }
      return;
    }
    if (view !== 'diary' || cur.code !== code) return;
    if (!r) {
      // メンバーでない：合言葉（リンク）から来た人には参加をすすめる
      app.innerHTML = `<div class="nav"><a class="nbtn l" href="#shelf">${IC.back}</a></div><div class="card" style="margin-top:20px;align-items:center;text-align:center"><h3>このノートに参加しますか？</h3><p>合言葉 <b style="font-family:ui-monospace,monospace;letter-spacing:.15em">${esc(code)}</b></p><button class="btn" id="bj">参加する</button></div>`;
      $('#bj').onclick = e => joinByCode(code, e.currentTarget);
      return;
    }
    // 前の月のノートに残った書きかけは、次の月のノートへ移す（2026-12-24 総点検105）
    if (r.d.prev) {
      const o = 'draft-' + r.d.prev,
        v = ls.get(o, '');
      if (v && !ls.get('draft-' + code, '')) {
        ls.set('draft-' + code, v);
        ls.set(o, '');
      }
    }
    const fresh = !cur.d;
    cur.d = r.d;
    cur.pages = r.pages;
    cur.admin = !(r.d.members || []).includes(me) && isOwner;
    if (fresh && !cur.admin) {
      unsub.push(
        live(
          [
            ['pages', 'diary_id=eq.' + r.d.id],
            ['diaries', 'id=eq.' + r.d.id],
            ['diary_members', 'diary_id=eq.' + r.d.id],
            ['page_reactions']
          ],
          () => {
            if (view === 'diary' && cur.code === code) load();
          }
        )
      );
    }
    if (fresh && carry && carry.code === code) {
      const x = carry;
      carry = null;
      if (state(r.d, r.pages).k === 'mine') {
        cur.ph = { code, back: x.back };
        startWriting();
        return;
      }
    }
    drawDiary();
    if (fresh && !cur.admin) askFollow(r.d);
  };
  cur.reload = () => load();
  load(true);
}
// ノートの相手がまだ友だちでなければ、フレンドリクエストを1回だけ聞く（2026-12-20、2026-12-23 リクエストに変更）
async function askFollow(d) {
  if (d.mode === 'random' || d.is_test) return;
  const others = (d.members || []).filter(x => x !== me);
  if (!others.length) return;
  const key = 'askF:' + d.id + ':' + others.length;
  if (ls.get(key, 0)) return;
  const st = (
    await Promise.all(
      others.map(u =>
        rpc('friend_state', { p_user: u })
          .then(f => [u, f])
          .catch(() => null)
      )
    )
  ).filter(Boolean);
  if (view !== 'diary' || cur.d?.id !== d.id) return;
  ls.set(key, 1);
  const todo = st.filter(([u, f]) => !f.friend && !f.sent);
  if (!todo.length) return;
  const fo = list =>
    guardLite(async () => {
      let r;
      for (const [u] of list) r = await rpc('friend_request', { p_user: u });
      tell(list.length === 1 && r.friend ? '友だちになりました' : 'リクエストを送りました');
    });
  sheet([
    { hint: '友だちになると、毎晩20時に手紙がとどきます' },
    ...(todo.length > 1 ? [{ label: '全員にフレンドリクエストを送る', go: () => fo(todo) }] : []),
    ...todo.map(x => ({
      label: nameOf(x[0], d) + (x[1].received ? 'さんと友だちになる' : 'さんにリクエストを送る'),
      go: () => fo([x])
    }))
  ]);
}
const RX = { heart: '❤️', good: '👍', laugh: '😂', wow: '😮', sad: '😢' };
function rxHtml(t, id, list, canAdd, nameFn) {
  const mine = (list || []).find(r => r.user_id === me);
  const items = (list || [])
    .map(r => {
      const nm = isMeName(r.user_id, nameFn);
      const isMe = r.user_id === me;
      const inner =
        r.photo && src(r.photo)
          ? `<img class="${isMe ? '' : 'ns'}" src="${esc(src(r.photo))}" alt="" draggable="false">`
          : r.kind
            ? RX[r.kind] || ''
            : '';
      if (!inner) return '';
      return `<button class="rxw" data-rxinfo="${t}|${esc(id)}|${esc(r.user_id)}|${esc(nm)}|${esc(r.at || '')}|${r.kind && !r.photo ? esc(r.kind) : ''}" data-rxsrc="${r.photo ? esc(src(r.photo)) : ''}"><span class="rxi ${r.photo ? '' : 'e'}">${inner}</span><span class="rxn">${esc([...nm].slice(0, 5).join(''))}</span></button>`;
    })
    .join('');
  const add =
    canAdd && !mine
      ? `<button class="rxw" data-rxadd="${t}|${esc(id)}" aria-label="リアクション"><span class="rxa">${IC.rxface}</span><span class="rxn">リアクション</span></button>`
      : '';
  return items || add ? `<div class="rx">${items}${add}</div>` : '';
}
const isMeName = (uid, nameFn) => (uid === me ? 'あなた' : nameFn(uid));
async function rxAdd(t, id, reload) {
  sheet(
    Object.entries(RX).map(([k, e]) => ({
      label: e,
      go: () =>
        guard(async () => {
          await rpc(
            t === 'p' ? 'react_page' : 'react_lm',
            t === 'p' ? { p_page: +id, p_kind: k } : { p_note: id, p_kind: k }
          );
          await reload();
        })
    }))
  );
}
function rxSheet(b, reload) {
  const all = [...b.closest('.rx').querySelectorAll('[data-rxinfo]')];
  let k = all.indexOf(b);
  $('#rxs')?.remove();
  const o = document.createElement('div');
  o.id = 'rxs';
  const show = () => {
    const x = all[k];
    const [t, id, uid, nm, at, kd] = x.dataset.rxinfo.split('|');
    const u = x.dataset.rxsrc;
    const isMe = uid === me;
    const big = u
      ? `<img class="${isMe ? '' : 'ns'}" src="${esc(u)}" alt="" draggable="false">`
      : `<span class="em">${kd ? RX[kd] || '' : ''}</span>`;
    o.innerHTML = `<div class="sh" role="dialog" aria-label="リアクション"><i class="grab"></i>
    <div class="bigc">${big}${u && kd && RX[kd] ? `<span class="bdge">${RX[kd]}</span>` : ''}</div>
    ${isMe || t !== 'p' ? `<b class="nm">${isMe ? 'あなた' : esc(nm)}</b>` : `<button class="nm who">${esc(nm)}</button>`}<span class="tm">${at ? esc(dt(Date.parse(at))) : ''}</span>
    ${isMe ? '<button class="linkb" id="rxDel" style="color:var(--red)">取り消す</button>' : ''}
    ${all.length > 1 ? `<div class="row2">${all.map((y, i) => `<button data-i="${i}" class="${i === k ? 'on' : ''}" aria-label="${esc(y.dataset.rxinfo.split('|')[3])}">${y.querySelector('.rxi').outerHTML}</button>`).join('')}</div>` : ''}</div>`;
    o.querySelectorAll('[data-i]').forEach(
      y =>
        (y.onclick = ev => {
          ev.stopPropagation();
          if (k === +y.dataset.i) return;
          k = +y.dataset.i;
          o.classList.add('still');
          show();
          arrive(o.querySelectorAll('.bigc,.nm,.tm'));
        })
    );
    o.querySelector('.sh').onclick = ev => ev.stopPropagation();
    const w = o.querySelector('.who');
    if (w)
      w.onclick = () => {
        close();
        openPerson(uid, { d: cur.d });
      };
    $('#rxDel') &&
      ($('#rxDel').onclick = () =>
        guard(async () => {
          bye(o);
          await rpc(
            t === 'p' ? 'react_page' : 'react_lm',
            t === 'p' ? { p_page: +id, p_kind: null } : { p_note: id, p_kind: null }
          );
          await reload();
        }));
  };
  const close = () => bye(o);
  show();
  layer(o, close);
  document.body.appendChild(o);
  o.onclick = close;
  pull(o, '.sh', close);
}
function bindRx(root, reload) {
  root.querySelectorAll('[data-rxadd]').forEach(
    b =>
      (b.onclick = () => {
        const [t, id] = b.dataset.rxadd.split('|');
        rxAdd(t, id, reload);
      })
  );
  root.querySelectorAll('[data-rxinfo]').forEach(b => (b.onclick = () => rxSheet(b, reload)));
}
function entryHtml(p, d) {
  const mine = p.author === me;
  return `<div class="ent${mine ? ' me' : ''}" data-en="${p.n}"><div class="ph" data-pu="${esc(p.author)}">${av(p.author, d, 'xs')}<span>${esc(nameOf(p.author, d))}${admB(p.author)}</span><span class="pt">${
    p.at
      ? (() => {
          const bt = baseTz(d);
          const bd = ymdIn(bt, p.at);
          const ad = p.tz ? ymdIn(p.tz, p.at) : bd;
          const lo =
            ad !== bd ? `<span class="lo">${esc(flag(p.cc))} ${+ad.slice(5, 7)}/${+ad.slice(8, 10)}</span>` : '';
          return lo + esc(tzTime(p.at, bt));
        })()
      : ''
  }</span></div>
   ${p.photo && !(p.hidden && !cur.admin) ? duo(p.photo, src, !mine) : ''}
   ${p.hidden && !cur.admin ? '<div class="ptx" style="color:var(--ps)">この日記は管理人によって非表示になりました。</div>' : `<div class="ptx">${esc(p.text)}</div>${p.hidden ? '<p style="color:#d70015;font-size:13px">（非表示中・管理人にだけ見えています）</p>' : ''}`}
   ${p.id && !(p.hidden && !cur.admin) ? rxHtml('p', p.id, p.reacts, !mine && !cur.admin && !p.hidden, id => nameOf(id, d)) : ''}
   ${p.ai ? `<div class="pf"><span>AIと書いた日記</span></div>` : ''}</div>`;
}
// 紙のノート（2026-12-20）：罫線を端末の文字の下端に合わせ、紙の中の日記の高さを罫線の間隔（28px）の倍数にそろえる
let RB = null;
function snapPaper(root) {
  root.querySelectorAll('.paper').forEach(pp => {
    const g = parseFloat(getComputedStyle(pp).getPropertyValue('--g')) || 28;
    if (RB == null) {
      const t = document.createElement('div');
      t.className = 'ptx';
      t.style.cssText = 'position:absolute;visibility:hidden;left:0;top:0;white-space:nowrap';
      t.innerHTML = '日記あ<span style="display:inline-block;width:0;height:0"></span>';
      pp.appendChild(t);
      const b = t.lastChild.offsetTop;
      t.remove();
      if (b > 0) RB = Math.max(16, Math.min(g - 2, Math.round(b + 3)));
    }
    if (RB != null) pp.style.setProperty('--rb', RB + 'px');
    const es = [...pp.children].filter(x => x.classList.contains('ent'));
    es.forEach((x, i) => {
      x.style.marginBottom = '';
      const h = x.offsetHeight;
      const add = (g - (h % g)) % g;
      const base = i === es.length - 1 ? 0 : g;
      if (add) x.style.marginBottom = base + add + 'px';
    });
  });
}
function openFull(e, d) {
  $('#full')?.remove();
  const o = document.createElement('div');
  o.id = 'full';
  o.innerHTML = `<div class="fnav"><button class="nbtn l" id="fx" aria-label="とじる">${IC.back}</button><span class="t">${esc(nameOf(e.author, d))}</span><span class="nbtn"></span></div><div class="fbody paper">${entryHtml(e, d)}</div>`;
  const close = () => {
    if (o._bye) return;
    bye(o, 340);
    if (view === 'diary' && cur.d) drawDiary();
  };
  layer(o, close);
  document.body.appendChild(o);
  $('#fx').onclick = close;
  bindRx(o, () => {
    bye(o, 340);
    cur.reload();
  });
  snapPaper(o);
  o.querySelectorAll('.duo').forEach(f => (f.onclick = () => viewPhoto(f)));
  o.querySelectorAll('.ph[data-pu]').forEach(
    x =>
      (x.onclick = ev => {
        ev.stopPropagation();
        openPerson(x.dataset.pu, { d, from: x.querySelector('.av') });
      })
  );
}
/* ページめくり（2026-12-23）：左の背を軸に、紙が1枚めくれる。指で横に動かすと、紙が指についてくる。途中で離せば元に戻る */
// めくる動きは transform と透明度だけにして、画面の合成にまかせる（2026-12-23 iPhoneでカクついたため）。1コマごとに計算すると、少し忙しいだけでコマが落ちる
function turnPage(n, drag) {
  const vw = $('#vw');
  if (!vw || RM) {
    cur.pi = n;
    drawDiary();
    return null;
  }
  $('.pgt')?.remove();
  const from = cur.pi,
    fwd = n > from,
    r = vw.getBoundingClientRect(),
    st = vw.scrollTop;
  const copy = (v, h) => {
    const c = v.cloneNode(true);
    c.removeAttribute('id');
    c.className = 'pgv';
    c.style.cssText = `height:${h}px`;
    return c;
  };
  const old = copy(vw, r.height),
    was = [...app.childNodes];
  cur.pi = n;
  drawDiary();
  phrase(app);
  const v2 = $('#vw');
  if (!v2) return null;
  const neu = copy(v2, v2.getBoundingClientRect().height);
  // 指でめくるあいだは前のページの画面に戻しておき、決まったら次のページの画面を出す（作り直さず、同じ部品を入れかえる）
  let next = null;
  if (drag) {
    next = [...app.childNodes];
    cur.pi = from;
    app.replaceChildren(...was);
    vw.scrollTop = st;
  }
  const L = document.createElement('div');
  L.className = 'pgt';
  L.setAttribute('aria-hidden', 'true');
  Object.assign(L.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  L.innerHTML =
    '<div class="un"><i></i></div><div class="ov"><div class="fr"><i></i></div><div class="bk"></div></div>';
  const un = L.querySelector('.un'),
    ov = L.querySelector('.ov'),
    fr = L.querySelector('.fr'),
    bk = L.querySelector('.bk'),
    us = un.querySelector('i'),
    fs = fr.querySelector('i');
  un.prepend(fwd ? neu : old);
  fr.prepend(fwd ? old : neu);
  document.body.append(L);
  old.scrollTop = st;
  const short = !fwd && parseFloat(neu.style.height) < r.height - 1; // 前のページのほうが背が低いとき、下に残る紙のふちを、閉じぎわに消す
  // k＝紙の開き具合（0で右、1で左にめくり終わり）。透明度は裏の面だけに付ける（めくれる紙全体に付けると、立体がつぶれて表の面が透ける）
  const look = v => {
    const k = fwd ? v : 1 - v;
    return [
      [ov, { transform: `rotateY(${-180 * k}deg)` }],
      [bk, { opacity: k > 0.86 ? Math.max(0, (1 - k) / 0.14) : 1 }],
      [fs, { opacity: 0.34 * Math.min(1, k * 2) }],
      [us, { opacity: 0.42 * (1 - k) * (k > 0 ? 1 : 0) + 0.12 * Math.sin(Math.PI * k) }],
      ...(short ? [[un, { opacity: Math.min(1, k / 0.2) }]] : [])
    ];
  };
  let p = 0;
  const set = v => {
    p = v;
    look(v).forEach(([e, s]) => Object.assign(e.style, s));
  };
  const run = (to, ms, ease) => {
    const a = p,
      N = Math.max(12, Math.round(ms / 16)),
      K = Array.from({ length: N + 1 }, (_, i) => look(a + (to - a) * ease(i / N)));
    return Promise.all(
      K[0].map(
        ([e], i) =>
          e.animate(
            K.map(f => f[i][1]),
            { duration: ms, fill: 'both' }
          ).finished
      )
    ).then(
      () => L.isConnected,
      () => false
    );
  };
  const commit = async (ms, ease) => {
    if (drag) {
      cur.pi = n;
      if (app.firstChild === was[0]) app.replaceChildren(...next);
      else drawDiary();
    }
    if (await run(1, ms, ease)) L.remove();
  };
  set(0);
  if (!drag) {
    commit(620, u => u * u * u * (10 - 15 * u + 6 * u * u));
  }
  const out = u => 1 - Math.pow(1 - u, 3);
  return {
    set,
    commit: () => commit(220 + 300 * (1 - p), out),
    cancel: async () => {
      if (await run(0, 160 + 200 * p, out)) L.remove();
    }
  };
}
function turnTouch(vw, pi, len) {
  let x0,
    y0,
    t0,
    st = null,
    T = null,
    d = 0;
  vw.addEventListener(
    'touchstart',
    e => {
      const t = e.touches[0];
      st = e.touches.length > 1 || t.clientX < 24 || $('.pgt') ? 'no' : null;
      x0 = t.clientX;
      y0 = t.clientY;
      t0 = performance.now();
      T = null;
      d = 0;
    },
    { passive: true }
  );
  vw.addEventListener(
    'touchmove',
    e => {
      if (st === 'no') return;
      const t = e.touches[0],
        dx = t.clientX - x0,
        dy = t.clientY - y0;
      if (!st) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        const n = pi + (dx < 0 ? 1 : -1);
        if (Math.abs(dx) < Math.abs(dy) * 1.2 || n < 0 || n >= len || cur.pi !== pi) {
          st = 'no';
          return;
        }
        st = 'on';
        d = dx < 0 ? -1 : 1;
        x0 = t.clientX;
        t0 = performance.now();
        if (RM) {
          turnPage(n);
          st = 'no';
          return;
        }
        T = turnPage(n, true);
        if (!T) st = 'no';
        return;
      }
      if (e.cancelable) e.preventDefault();
      T.set(Math.min(0.98, Math.max(0, (dx * d) / (innerWidth * 0.8))));
      T.v = dx * d;
    },
    { passive: false }
  );
  const end = ok => () => {
    if (st !== 'on' || !T) return;
    const v = T.v || 0;
    ok && (v > innerWidth * 0.28 || (v > 16 && v / (performance.now() - t0) > 0.35)) ? T.commit() : T.cancel();
    T = null;
    st = 'no';
  };
  vw.addEventListener('touchend', end(true));
  vw.addEventListener('touchcancel', end(false));
}
// そっと知らせる：1日1回。知らせたあとは、同じボタンの字が「知らせました」に変わって、その日はそのまま残る
const nudgeHtml = (d, last) => {
  const v = ls.get('nudged-' + d.id, null);
  if (!v || v.day !== bymd(d))
    return `<button class="btn sub nud" id="dk" data-a="nudge"><span class="nl"><i>そっと</i><b>知らせ</b><i>る</i></span></button>`;
  return `<p class="btn sub nud done"><span class="nl">${v.n === last.n ? '<b>知らせ</b><i>ました</i>' : '今日はもう知らせました'}</span></p>`;
};
function nudge(b, d, last) {
  if (b._busy) return;
  b._busy = true;
  guard(async () => {
    let n = last.n;
    try {
      await rpc('nudge', { p_diary: d.id });
    } catch (e) {
      if (!String(e).startsWith('今日はもう知らせました')) throw e;
      n = 0;
    }
    ls.set('nudged-' + d.id, { day: bymd(d), n });
    if (!b.isConnected) return;
    const t = document.createElement('template');
    t.innerHTML = nudgeHtml(d, last);
    const p = t.content.firstChild;
    p.setAttribute('role', 'status');
    const old = b.querySelector('.nl'),
      key = old.querySelector('b'),
      x0 = key.getBoundingClientRect().left,
      o = old.getBoundingClientRect(),
      q = b.getBoundingClientRect();
    b.replaceWith(p);
    const to = p.querySelector('b');
    if (RM) return;
    // 「知らせ」の3文字はそのまま横へずれ、「そっと」「る」が引いて「ました」が続く
    const go = (e, k, o) => e.animate(k, { easing: 'cubic-bezier(.32,.72,0,1)', fill: 'backwards', ...o });
    const g = document.createElement('span');
    g.className = 'nl was';
    g.setAttribute('aria-hidden', 'true');
    g.append(...old.childNodes);
    Object.assign(g.style, { left: o.left - q.left + 'px', top: o.top - q.top + 'px' });
    p.append(g);
    const gone = [...g.querySelectorAll('i')],
      nl = p.querySelector('.nl');
    p.classList.remove('done');
    p.offsetWidth;
    p.classList.add('done');
    if (to) {
      const dx = x0 - to.getBoundingClientRect().left;
      g.querySelector('b').style.visibility = 'hidden';
      go(to, [{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 520, delay: 60 });
      gone.forEach((e, i) =>
        go(
          e,
          [
            { opacity: 1, transform: 'none' },
            { opacity: 0, transform: i ? 'none' : `translateX(${-dx * 0.5}px)` }
          ],
          { duration: 220, fill: 'both' }
        )
      );
      const m = p.querySelector('i');
      m.innerHTML = [...m.textContent].map(c => `<u>${c}</u>`).join('');
      [...m.children].forEach((e, i) =>
        go(
          e,
          [
            { opacity: 0, transform: `translateX(${Math.sign(dx) * 10}px)` },
            { opacity: 1, transform: 'none' }
          ],
          { duration: 380, delay: 220 + i * 70 }
        )
      );
    } else {
      go(g, [{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'both' });
      go(nl, [{ opacity: 0 }, { opacity: 1 }], { duration: 320, delay: 160 });
    }
    setTimeout(() => g.remove(), 700);
  }).finally(() => {
    b._busy = false;
  });
}
function drawDiary() {
  if (cur.writing || view !== 'diary' || !cur.d) return;
  const { d, pages, code } = cur;
  const ms = d.members || [];
  const grp = d.mode === 'group';
  const others = ms.filter(v => v !== me);
  const pid = others[0];
  const title = grp
    ? d.gname || 'グループ'
    : pid
      ? nameOf(pid, d)
      : d.mode === 'random'
        ? '知らない誰か'
        : '新しいノート';
  const st = cur.admin ? { k: 'admin' } : state(d, pages);
  const opened = ls.get('opened-' + code, {});
  const now = Date.now();
  const last = pages[pages.length - 1];
  const vis = pages.filter(p => p.full && (cur.admin || p.author === me || (p.deliverAt || 0) <= now));
  const unread = p => !cur.admin && p.author !== me && !opened[p.n];
  const P = per(d);
  const sheets = [];
  const lastDay = Math.min(
    totalOf(d, pages),
    Math.max(st.today || 0, ...vis.map(p => pDay(p, d, pages)), pages.length ? 1 : 0)
  );
  for (let g = 1; g <= lastDay; g++) sheets.push({ g, es: vis.filter(p => pDay(p, d, pages) === g) });
  const fuE = vis.find(unread);
  const fu = fuE ? sheets.findIndex(sh => sh.es.includes(fuE)) : -1;
  const stt = startOf(d, pages);
  const dateOfDay = g => {
    if (!stt) return bymd(d);
    const [y, m, dd] = stt.split('-').map(Number);
    const t = new Date(Date.UTC(y, m - 1, dd + g - 1));
    return (
      t.getUTCFullYear() +
      '-' +
      String(t.getUTCMonth() + 1).padStart(2, '0') +
      '-' +
      String(t.getUTCDate()).padStart(2, '0')
    );
  };
  if (cur.pi == null || cur.piLen !== vis.length) {
    cur.piLen = vis.length;
    cur.pi = fu >= 0 ? fu : sheets.length - 1;
  }
  const pi = Math.max(0, Math.min(cur.pi, sheets.length - 1));
  const cs = sheets[pi];
  const cu = cs ? cs.es.find(unread) : null;
  const head = {
    mine: 'あなたの番',
    tomorrow: '今日はもう書きました',
    theirs: `${nameOf(st.holder, d)} さんの番`,
    transit: st.mine ? '配達中' : 'ノートが向かっています',
    wait: d.mode === 'random' ? 'つながる相手をさがしています' : grp ? '仲間を待っています' : '相手を待っています',
    full: `${monthOf(d, pages)}月のノートを書き終えました`,
    closed: 'この交換日記は終わりました',
    admin: '管理人として閲覧中'
  }[st.k];

  let dock = '';
  if (cu) dock = `<button class="btn" id="dk" data-a="open">ひらいて読む</button>`;
  else if (fu >= 0) dock = `<button class="btn" id="dk" data-a="jump">届いたページを読む</button>`;
  else if (st.k === 'mine' || (st.k === 'wait' && st.canFirst))
    dock = `<button class="btn${st.k === 'wait' && d.mode !== 'random' ? ' sub' : ''}" id="dk" data-a="write">今日の日記を書く</button>`;
  else if (st.k === 'theirs' && !cur.admin && last) dock = nudgeHtml(d, last);
  else if (st.k === 'full' && !cur.admin)
    dock = d.next
      ? `<a class="btn" href="#d-${esc(d.next)}">次の月のノートをひらく</a>`
      : `<button class="btn" id="dk" data-a="next">次の月のノートへ</button>`;
  // いつまでに書けば番が回らないか（holderOf と同じ数え方）
  if (st.k === 'mine' && !cu && fu < 0 && last && !d.test && d.skipDays > 0 && ms.length > 1) {
    const e = dnum(bymd(d)) - dnum(last.date),
      n = e < 1 ? d.skipDays : d.skipDays - 1 - ((e - 1) % d.skipDays);
    dock += `<p class="dn">${n ? (n === 1 ? '明日中' : n + '日後まで') : '今日中'}に書かないと、${grp ? '次の人' : '相手'}の番</p>`;
  }
  if (fuE) cur.autoNext = true; // 読んでいないページがあれば、先に読めるように次の月へ進まない（2026-12-24 総点検106）
  if (st.k === 'full' && !cur.admin && !d.next && !cur.autoNext && !(TEST && TOFF && !d.test)) {
    cur.autoNext = true;
    setTimeout(() => {
      if (view === 'diary' && cur.code === code) nextVolume().catch(() => {});
    }, 50);
  }
  const dots = Array.from({ length: totalOf(d, pages) }, (_, i) => {
    const si = i;
    const sh = sheets[si];
    if (!sh) return '<i class="b"></i>';
    const whoW = new Set(sh.es.map(e => e.author));
    return `<i class="${whoW.size >= Math.min(P, (d.members || []).length) ? 'me' : ''}${sh.es.some(unread) ? ' new' : ''}${si === pi ? ' on' : ''}" data-go="${si}"></i>`;
  }).join('');

  const blank = '';
  const tp = cs ? cs.es.find(e => e.topic) : null;
  const locked = !isHere(d);
  const placeLine = d.place
    ? `<div class="lt">場所：${esc(d.place.name)}${cur.admin ? '' : locked ? `（${d.place.radius}m以内でひらけます）` : `の近くにいます（${new Date(d.hereUntil).getHours()}:${String(new Date(d.hereUntil).getMinutes()).padStart(2, '0')}まで）`}</div>`
    : '';
  const ymd = cs ? dateOfDay(cs.g).split('-').map(Number) : null;
  const page = locked
    ? ''
    : cs
      ? `<article class="page paper">${tp ? `<div class="ptopic">お題：${esc(tp.topic)}</div>` : ''}${cs.es.map(e => (unread(e) ? `<div class="ent env2">${IC.env}<b>${esc(nameOf(e.author, d))} さんから届いています</b></div>` : entryHtml(e, d))).join('')}${blank}</article>`
      : '';
  app.innerHTML = `<div class="nav"><a class="nbtn l" href="${cur.admin ? '#admin' : '#shelf'}" aria-label="もどる">${IC.back}</a><span class="t"${d.mode !== 'group' && (d.members || []).find(v => v !== me) ? ` data-pu="${esc((d.members || []).find(v => v !== me))}" role="button"` : ''}>${esc(title)}<small>${esc(
    [
      cs && ymd
        ? `${flag(baseCc(d))} ${ymd[1]}/${ymd[2]}（${'日月火水木金土'[new Date(Date.UTC(ymd[0], ymd[1] - 1, ymd[2])).getUTCDay()]}）`
        : '',
      head,
      ...(() => {
        const zs = [];
        (d.members || [])
          .filter(id => id !== me && prof[id]?.tz && prof[id].tz !== myTz)
          .forEach(id => {
            const z = prof[id].tz;
            if (!zs.some(x => x.z === z)) zs.push({ z, cc: prof[id].cc });
          });
        return zs.length ? [zs.map(x => `${flag(x.cc)} ${tzTime(Date.now(), x.z)}`).join(' ')] : [];
      })()
    ]
      .filter(Boolean)
      .join('・')
  )}</small></span>${cur.admin ? '<span class="nbtn"></span>' : `<button class="nbtn r" id="more" aria-label="そのほかの操作">${IC.more}</button>`}</div>
   ${placeLine ? `<div class="turn">${placeLine}</div>` : ''}
   ${st.k === 'wait' && d.mode !== 'random' ? `<div class="card"><h3>合言葉</h3><div class="code">${esc(code)}</div><button class="btn" id="sh">リンクを送る</button><p>リンクをひらくだけで参加できます。</p></div>` : ''}
   ${d.mode === 'random' && !cur.admin && pages.length < 3 ? '<div class="warn">本名や連絡先は書かないでください。</div>' : ''}
   ${
     locked
       ? `<div class="env"><svg viewBox="0 0 24 24" width="44" height="44" aria-hidden="true"><path d="M12 21.5s-7-6.6-7-12a7 7 0 0 1 14 0c0 5.4-7 12-7 12z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="9.5" r="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg><b>「${esc(d.place.name)}」に置いてある日記です</b><p>${d.place.radius}m以内に来ると、読んだり書いたりできます。</p><button class="btn" id="bHere" style="max-width:280px">いまの場所でひらく</button></div>`
       : page
         ? `<div id="vw">${page}</div>${dock ? `<div class="dock">${dock}</div>` : ''}
    <div class="flip"><div class="dots" aria-label="${esc(jd(dateOfDay(cs.g)))}・${cs.g}/${totalOf(d, pages)}">${dots}</div></div>`
         : `${st.k === 'wait' && d.mode !== 'random' ? '' : '<div class="card" style="text-align:center"><p>まだ白紙のノートです。</p></div>'}${dock ? `<div class="dock">${dock}</div>` : ''}`
   }
   ${st.k === 'transit' && !st.mine && last ? `<p class="empty">あと${esc(left(last.deliverAt - now))}で届きます。</p>` : ''}`;
  app.classList.remove('sent');
  app.classList.toggle('fit', !!page);
  const goP = i => {
    const n = Math.max(0, Math.min(i, sheets.length - 1));
    if (n !== cur.pi) turnPage(n);
  };
  const openP = n => {
    const o = ls.get('opened-' + code, {});
    o[n] = 1;
    ls.set('opened-' + code, o);
    markRead([code + ':' + n]);
    if (info[code]) info[code].unread = false;
    const fromE = cu,
      v0 = $('#vw');
    let hold = null;
    if (!RM && v0) {
      const q = v0.getBoundingClientRect();
      hold = v0.cloneNode(true);
      hold.removeAttribute('id');
      hold.className = 'pgv hold';
      Object.assign(hold.style, {
        left: q.left + 'px',
        top: q.top + 'px',
        width: q.width + 'px',
        height: q.height + 'px'
      });
      document.body.append(hold);
    }
    drawDiary();
    const rel = () => {
      if (hold) {
        hold.remove();
        hold = null;
      }
    };
    openNoteFx(n, fromE ? fromE.author : null, d, rel)
      .catch(() => {
        const c = $('#vw .paper');
        if (c) c.style.visibility = '';
      })
      .finally(rel);
  };
  app.querySelectorAll('[data-go]').forEach(x => (x.onclick = () => goP(+x.dataset.go)));
  const vw = $('#vw');
  if (vw) turnTouch(vw, pi, sheets.length);
  const link = `${APP_URL}#d-${code}`;
  $('#sh') &&
    ($('#sh').onclick = async () => {
      const t = `Duariで交換日記しよう！\n${link}\n（ひらいて「参加する」を押してね。はじめての人は「アカウントをつくる」から。iPhoneは、Safariの共有ボタンから「ホーム画面に追加」してひらくと通知も届くよ。そのときは「はじめる」でこの合言葉を入れてね：${code}）`;
      try {
        if (navigator.share) {
          await navigator.share({ text: t });
          return;
        }
      } catch (e) {
        if (e?.name === 'AbortError') return;
      }
      try {
        await navigator.clipboard.writeText(t);
        tell('コピーしました。LINEなどに貼れます', { el: $('#sh') });
      } catch (e) {
        explain(esc(t).replace(/\n/g, '<br>'));
      }
    });
  $('#bHere') && ($('#bHere').onclick = e => enterPlace(e.currentTarget));
  $('#dk') &&
    ($('#dk').onclick = e => {
      const a = e.currentTarget.dataset.a;
      if (a === 'open') openP(cu.n);
      else if (a === 'jump') goP(fu);
      else if (a === 'write') startWriting();
      else if (a === 'nudge') nudge(e.currentTarget, d, last);
      else if (a === 'next') guard(nextVolume, e.currentTarget);
    });
  bindRx(app, () => cur.reload());
  app.querySelectorAll('#vw .duo').forEach(f => (f.onclick = () => viewPhoto(f)));
  app.querySelectorAll('#vw .ph[data-pu],.nav .t[data-pu]').forEach(
    x =>
      (x.onclick = e => {
        e.stopPropagation();
        openPerson(x.dataset.pu, { d, from: x.querySelector('.av') });
      })
  );
  const clampN = cs && cs.es.length > 2 ? 2 : 4;
  app.querySelectorAll('#vw .ent[data-en] .ptx').forEach(x => {
    x.style.setProperty('--cl', clampN);
    x.classList.add('clamp');
    if (x.scrollHeight > x.clientHeight + 4) {
      x.classList.add('more');
      x.onclick = () => {
        const e = cs.es.find(v => String(v.n) === x.closest('.ent').dataset.en);
        if (e) openFull(e, d);
      };
    } else x.classList.remove('clamp');
  });
  snapPaper(app);
  if (cu) loadFxNote().catch(() => {});
  $('#more') &&
    ($('#more').onclick = () =>
      moreMenu(st, cs ? cs.es.filter(e => !unread(e) && e.author !== me).slice(-1)[0] : null));
  clearTimeout(tick);
  const nt = [...pages.map(p => p.deliverAt || 0), d.place && !cur.admin ? d.hereUntil || 0 : 0]
    .filter(t => t > now)
    .sort((a, b) => a - b)[0];
  if (nt)
    tick = setTimeout(
      () => {
        if (view === 'diary' && cur.code === code) cur.reload();
      },
      Math.min(nt - now + 1500, 60000)
    );
}
function moreMenu(st, cp) {
  const { d, code, pages } = cur;
  const grp = d.mode === 'group';
  const pid = (d.members || []).find(v => v !== me);
  const items = [];
  const sub = xs => () => setTimeout(() => sheet(xs), 260);
  const pins = ls.get('pins', []);
  const pinned = pins.includes(code);
  const set = [];
  if (grp) set.push({ label: 'グループの名前と写真', go: () => setTimeout(groupSettings, 260) });
  set.push({ label: `日付の基準（${flag(baseCc(d))} ${tzName(baseTz(d))}）`, go: tzPicker });
  set.push({
    label: pinned ? '固定をやめる' : '一番上に固定',
    go: () => {
      ls.set('pins', pinned ? pins.filter(x => x !== code) : [...pins, code]);
      tell(pinned ? '固定をやめました' : '一番上に固定しました');
    }
  });
  if (d.place && !d.closed) set.push({ label: `場所を変える（いま ${d.place.name}）`, go: setPlace });
  if (d.prev) set.push({ label: `${(d.vol || 2) - 1}冊目を読む`, go: () => (location.hash = 'd-' + d.prev) });
  items.push({ label: 'ノートの設定', go: sub(set) });
  if ((d.mode === 'pair' || d.mode === 'group') && !d.closed && (d.members || []).length < (d.max || 2))
    items.push({ label: '友だちをこのノートに招待', go: () => setTimeout(() => inviteSheet(d), 260) });
  const others = (d.members || []).filter(v => v !== me);
  if (others.length)
    items.push({
      label: 'メンバー',
      go: sub(others.map(v => ({ label: `${nameOf(v, d)}`, go: () => setTimeout(() => openPerson(v, { d }), 260) })))
    });
  const help = [];
  if (cp && cp.author !== me) help.push({ label: '通報', go: () => report(cp.n) });
  if (d.mode === 'random' && pid && !d.closed)
    help.push({ label: `${nameOf(pid, d)} さんをブロック`, red: true, go: () => blockPartner(pid) });
  if (!d.closed && st.k !== 'full' && (d.members || []).length > 1)
    help.push({ label: grp ? 'このノートからぬける' : 'この交換日記を終わりにする', red: true, go: endDiary });
  if (!d.closed && (d.members || []).length < 2) help.push({ label: 'このノートを消す', red: true, go: endDiary });
  if (help.length) items.push({ label: '困ったとき', go: sub(help) });
  if (d.closed && d.closedBy === me && !grp && d.closedReason !== 'block')
    items.push({
      label: '交換日記を再開する',
      go: () =>
        guard(async () => {
          await rpc('reopen_diary', { p_diary: d.id });
          cur.reload();
        })
    });
  sheet(items);
}
async function endDiary() {
  const { d } = cur;
  const grp = d.mode === 'group';
  const alone = (d.members || []).length < 2;
  if (grp && !alone) {
    if (!(await ask('<b>このノートからぬけますか？</b>ノートはほかの仲間で回り続けます。', 'ぬける', { red: true })))
      return;
    return guard(async () => {
      await rpc('leave_diary', { p_diary: d.id });
      location.hash = 'shelf';
    });
  }
  if (
    !(await ask(
      alone
        ? '<b>このノートを消しますか？</b>まだ誰も参加していないので、ノートの一覧から消えます。'
        : '<b>この交換日記を終わりにしますか？</b>読み返しはできます。',
      alone ? '消す' : '終わりにする',
      { red: true }
    ))
  )
    return;
  guard(async () => {
    const r = await rpc('close_diary', { p_diary: d.id });
    if (r === 'deleted') location.hash = 'shelf';
    else cur.reload();
  });
}
async function blockPartner(pid) {
  const { d } = cur;
  if (
    !(await ask(`<b>${esc(nameOf(pid, d))} さんをブロックしますか？</b>この人とは二度とつながりません。`, 'ブロック', {
      red: true
    }))
  )
    return;
  guard(async () => {
    await rpc('block_user', { p_diary: d.id, p_user: pid });
    blocks = [...new Set([...blocks, pid])];
    tell('ブロックしました');
    cur.reload();
  });
}
async function groupSettings() {
  const { d } = cur;
  const has = !!gPh[d.id];
  sheet([
    {
      label: `名前を変える（いま ${d.gname || 'グループ'}）`,
      go: async () => {
        await wait(250);
        const ok = await ask('<b>グループの名前</b>', '保存', {
          opts: `<input type="text" id="gsn" maxlength="16" value="${esc(d.gname || '')}" placeholder="グループの名前" aria-label="グループの名前">`
        });
        if (!ok) return;
        const name = ($('#gsn')?.value || '').trim() || 'グループ';
        guard(async () => {
          await rpc('set_group', {
            p_diary: d.id,
            p_gname: name,
            p_gcolor: /^#[0-9a-fA-F]{6}$/.test(d.gcolor || '') ? d.gcolor : null
          });
          hush('名前を変えました');
          cur.reload();
        });
      }
    },
    {
      label: has ? '写真を変える' : '写真を選ぶ',
      go: () =>
        guardLite(async () => {
          const f = await pickFile();
          if (!f) return;
          tell('写真を読みこんでいます', { wait: 1 });
          const b = await cropPhoto(f, 480, () =>
            [...document.querySelectorAll(`#app [data-gid="${d.id}"]`)].find(e => e.offsetWidth)
          );
          if (!b) return;
          tell('写真を送っています', { wait: 1 });
          try {
            await upload(`pages/${d.id}/${me}`, b, 'gicon');
          } catch (e) {
            drawDiary();
            throw e;
          }
          await loadGPhoto(d, true);
          tell('グループの写真を変えました');
          drawDiary();
        })
    },
    ...(has
      ? [
          {
            label: '写真を外す',
            red: true,
            go: () =>
              guardLite(async () => {
                const c = document.createElement('canvas');
                c.width = c.height = 1;
                const b = await new Promise(r => c.toBlob(r, 'image/png'));
                try {
                  await upload(`pages/${d.id}/${me}`, b, 'gicon-off');
                } catch (e) {
                  throw '外せませんでした';
                }
                await loadGPhoto(d, true);
                tell('写真を外しました');
                drawDiary();
              })
          }
        ]
      : [])
  ]);
}
document.addEventListener('click', e => {
  const b = e.target.closest('#dlgOpts [data-c]');
  if (!b) return;
  document.querySelectorAll('#dlgOpts [data-c]').forEach(x => x.setAttribute('aria-pressed', x === b));
});
// テストモードで日付を進めていても、本物のノートは本当の日付で判定する（テストノートだけ日付を進める。2026-12-24）
async function nextVolume() {
  const r = await rpc('next_volume', { p_diary: cur.d.id, p_offset: TEST && cur.d.test ? TOFF : 0 });
  go(r.code);
}

/* ---------- 書く ---------- */
function startWriting() {
  if (!isHere(cur.d)) {
    enterPlace();
    return;
  }
  loadFxNote().catch(() => {});
  swap('paper', drawWriting);
}
function drawWriting() {
  const c = cur,
    { code, pages, d } = cur;
  cur.writing = true;
  app.classList.remove('fit');
  let day = bymd(d),
    tday;
  let today = dayOf(d, pages, bymd(d));
  tday = today;
  const key = 'draft-' + code;
  let wx = ls.get('wx-' + code + '-' + ymd(), '');
  app.innerHTML = `<div class="nav"><button class="nbtn l" id="wc" aria-label="とじる">${IC.close}</button><span class="t">${today}ページ目</span><button class="send" id="ws">届ける</button></div>
   <div class="page paper wpaper"><div class="ph"><span class="pd">${esc(jd(bymd(d)))}</span><span class="wx" role="group" aria-label="今日の天気">${Object.entries(
     WX
   )
     .map(
       ([k, v]) =>
         `<button type="button" data-wx="${k}" aria-pressed="${wx === k}" aria-label="${v[0]}">${v[1]}</button>`
     )
     .join('')}</span><span class="sp"></span><span id="cnt" style="font-weight:400;color:var(--sub)"></span></div>
    <label class="ptopic"><input type="checkbox" id="ut" ${d.mode === 'random' && today === 1 ? 'checked' : ''}><span class="tp">お題：${esc(topicFor(code, today))}</span></label>
    ${TEST && d.test ? `<div class="tsel">テスト<select id="asw">${(d.members || []).map(id => `<option value="${esc(id)}" ${id === (holderOf(d, pages[pages.length - 1]) || me) ? 'selected' : ''}>${esc(nameOf(id, d))}${id === me ? '（あなた）' : ''}として書く</option>`).join('')}</select></div>` : ''}<textarea class="ta" id="ta" maxlength="${LIMIT * 2}" placeholder="今日のことを書いてください" aria-label="今日のページ"></textarea><div class="phx" id="phx"></div></div>
   <div class="phb" id="phb"></div>`;
  snapPaper(app);
  const ta = $('#ta');
  ta.value = ls.get(key, '');
  cur.ph = cur.ph && cur.ph.code === code ? cur.ph : { code, back: null };
  // 写真のボタンは紙の外に置く（紙の上だと罫線と重なって読みにくい）。つけた写真だけ紙の上に見せる
  let noPh = false;
  const drawPh = () => {
    const x = $('#phx'),
      y = $('#phb');
    if (!x || !y) return;
    const ph = cur.ph;
    if (d.mode === 'random' || noPh) {
      cur.ph.back = null;
      x.innerHTML = '';
      y.innerHTML = `<p class="empty">${noPh ? 'このノート' : '知らない人とのノート'}には、写真はつけられません。</p>`;
      return;
    }
    x.innerHTML = ph.back ? duo({ back: ph.back }, b => URL.createObjectURL(b)) : '';
    y.innerHTML = ph.back
      ? '<button type="button" class="btn sub" id="ph1">撮り直す</button><button type="button" class="btn sub" id="ph0">写真を外す</button>'
      : `<button type="button" class="btn sub" id="ph1">${IC.cam}写真をつける</button>`;
    $('#ph1').onclick = async () => {
      try {
        const f = await shoot('environment');
        if (!f) return;
        cur.ph.back = await shrink(f);
        drawPh();
      } catch (e) {
        tell(String(e));
      }
    };
    $('#ph0') &&
      ($('#ph0').onclick = () => {
        cur.ph = { code, back: null };
        drawPh();
      });
  };
  drawPh();
  if (d.mode !== 'random')
    rpc('photo_ok', { p_diary: d.id }).then(
      ok => {
        if (ok === false && cur.d === d) {
          noPh = true;
          drawPh();
        }
      },
      () => {}
    );
  $('#phb').after(care(ta));
  // 1画面に収まる行数にする（6〜15行）
  {
    const c = $('.wpaper'),
      y = $('#phb'),
      g = 28,
      safe = parseFloat(getComputedStyle(app).paddingBottom) || 0;
    const over = c.getBoundingClientRect().bottom + scrollY + y.offsetHeight + 24 + safe - innerHeight;
    const n = Math.max(6, Math.min(15, Math.floor((ta.offsetHeight - over) / g)));
    ta.style.minHeight = ta.style.height = n * g + 'px';
  }
  const upd = () => {
    const cp = [...ta.value];
    if (cp.length > LIMIT) ta.value = cp.slice(0, LIMIT).join('');
    $('#cnt').textContent = `${Math.min(cp.length, LIMIT)}/${LIMIT}`;
    ls.set(key, ta.value);
  };
  upd();
  ta.addEventListener('input', upd);
  ta.focus();
  app.querySelectorAll('[data-wx]').forEach(
    b =>
      (b.onclick = () => {
        wx = wx === b.dataset.wx ? '' : b.dataset.wx;
        ls.set('wx-' + code + '-' + ymd(), wx);
        app.querySelectorAll('[data-wx]').forEach(x => x.setAttribute('aria-pressed', x.dataset.wx === wx));
      })
  );
  $('#wc').onclick = () => {
    cur.writing = false;
    swap('paper', drawDiary);
  };
  // 書いている途中で0時をすぎたら、紙の日づけ・何ページ目か・お題を今に合わせる。使うと決めたお題は変えない（2026-12-24 総点検76）
  const over = () => !(TEST && d.test) && !!startOf(d, pages) && dayOf(d, pages, bymd(d)) > totalOf(d, pages);
  let mv = null;
  const move = () =>
    mv ||
    (mv = (async () => {
      const r = await rpc('next_volume', { p_diary: d.id, p_offset: 0 });
      if (cur !== c || !c.writing || view !== 'diary') return;
      ls.set(key, ta.value);
      carry = { code: r.code, back: c.ph && c.ph.back };
      c.writing = false;
      go(r.code);
    })().finally(() => {
      mv = null;
    }));
  let tried = false;
  const sync = () => {
    if (over()) {
      if (!tried) {
        tried = true;
        move().catch(() => {});
      }
      return;
    }
    const n = bymd(d);
    if (n === day || !$('.wpaper')) return;
    day = n;
    today = dayOf(d, pages, n);
    $('.wpaper .pd').textContent = jd(n);
    app.querySelector('.nav .t').textContent = today + 'ページ目';
    if (!$('#ut').checked) {
      tday = today;
      $('.wpaper .tp').textContent = 'お題：' + topicFor(code, today);
    }
  };
  clearInterval(window._wrI);
  window._wrI = setInterval(() => {
    if (view === 'diary' && cur === c && c.writing) sync();
    else clearInterval(window._wrI);
  }, 2000);
  const send = async e => {
    if (over()) {
      guard(move, e?.currentTarget);
      return;
    }
    sync();
    const text = ta.value.trim();
    if (!text) return tell('なにか書いてから届けましょう');
    if (
      !(await ask(
        `<b>この日記を届けますか？</b>${d.mode === 'random' ? '相手' : 'このノートの人'}にだけ${d.delivery === 'slow' ? '、8時間後に' : '、すぐに'}届きます。届けた日記は書き直せません。`,
        '届ける'
      ))
    )
      return;
    guard(async () => {
      // 送っている途中で別のノートへ移っても、書いたノートに届ける（2026-12-24 総点検74）
      const T = TEST && d.test,
        as = T ? $('#asw')?.value || null : null,
        tp = $('#ut')?.checked ? topicFor(code, tday) : null,
        body = [...text].slice(0, LIMIT).join('').trim();
      let photo = null;
      if (c.ph && c.ph.back) {
        tell('写真を送っています', { wait: 1 });
        photo = await upload(`pages/${d.id}/${me}`, c.ph.back);
      }
      await sure(
        'pg:' + d.id,
        () =>
          say('write_page', {
            p_diary: d.id,
            p_body: body,
            p_weather: wx || null,
            p_topic: tp,
            p_photo: photo,
            p_tz: myTz || null,
            p_cc: myCc || null,
            p_as: as,
            p_offset: TEST ? TOFF : 0
          }),
        async () => {
          const r = await loadDiary(code),
            l = r && r.pages[r.pages.length - 1];
          return (
            !!l && l.author === (as || me) && l.n > (pages.length ? pages[pages.length - 1].n : 0) && l.text === body
          );
        }
      );
      if (cur !== c || !c.writing || view !== 'diary') {
        ls.set(key, '');
        c.ph = null;
        if (view === 'diary' && cur.reload && cur.code === code) cur.reload();
        else if (view === 'shelf')
          refreshInfo()
            .then(drawShelf)
            .catch(() => {});
        return;
      }
      ls.set(key, '');
      cur.ph = null;
      app.classList.add('sent');
      // 演出の幕がかかっているあいだに、下の画面を新しいページにしておく（幕が上がったとき、書く画面に戻って見えないように）
      let under = null;
      const next = () => under || ((cur.writing = false), (cur.pi = null), (under = cur.reload()));
      await noteFx(text, { d: cur.d, writer: as || me, pages: cur.pages, under: next });
      await next();
    }, e?.currentTarget);
  };
  $('#ws').onclick = send;
}
