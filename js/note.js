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
      await loadProfiles(rs.map(r => r.user_id));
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
  app.innerHTML = `<div class="nav"><a class="nbtn l" href="#shelf" aria-label="ノートへ">${IC.back}</a><span class="t"></span><span class="nbtn"></span></div>${LOAD}`;
  tabs('');
  let asked = 0,
    shows = 0; // 読みこみが重なったとき、先に聞いた古い返事を、あとから出さない
  const load = async first => {
    const n = ++asked;
    let r;
    try {
      r = await loadDiary(code);
    } catch (e) {
      if (first && view === 'diary' && cur.code === code) {
        app.innerHTML = `<div class="nav"><a class="nbtn l" href="#shelf">${IC.back}</a></div>${RETRY}`;
        retry(app, () => openDiary(code));
      }
      return false; // 読めなかった
    }
    if (view !== 'diary' || cur.code !== code || n < shows) return;
    shows = n;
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
    if (cur.hold) {
      cur.late = true;
      return;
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
  if (d.mode === 'random' || d.test) return;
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
  const todo = st.filter(([, f]) => !f.friend && !f.sent);
  if (!todo.length) return;
  const fo = list =>
    guardLite(async () => {
      let r;
      for (const [u] of list) r = await rpc('friend_request', { p_user: u });
      tell(list.length === 1 && r.friend ? '友だちになりました' : 'リクエストを送りました');
    });
  sheet([
    { hint: 'フレンドリクエストを送りますか？ 友だちになると、毎晩21時に手紙が届きます' },
    ...(todo.length > 1 ? [{ label: '全員に送る', go: () => fo(todo) }] : []),
    ...todo.map(x => ({
      face: av(x[0], d),
      label: nameOf(x[0], d) + (todo.length > 1 ? '' : x[1].received ? 'さんと友だちになる' : 'さんに送る'),
      go: () => fo([x])
    }))
  ]);
}
// リアクションの種類。並びに出す5つは名前で、「＋」から選んだ物は絵文字そのもので残す（2026-12-25 ユーザー「全種類選びたい」）
const RX = { heart: '❤️', good: '👍', laugh: '😂', wow: '😮', sad: '😢' };
const rxE = k => RX[k] || (/^[\w]*$/.test(k || '') ? '' : k);
// 絵文字の並び。手紙とノートとみんなの日記で同じ物を使う（2026-12-25 ユーザー「手紙と同じ感じに」）。more＝6つめに「＋」か、自分が「＋」から選んだ絵文字を出す
const rxRow = (list, more, inner = '') => {
  const mine = list.find(r => r.user_id === me)?.kind;
  const own = more && mine && !RX[mine];
  return `<div class="ltr" role="group" aria-label="リアクション">${[...Object.keys(RX), ...(own ? [mine] : [])]
    .map(k => {
      const c = list.filter(r => r.kind === k).length,
        on = mine === k;
      return `<button data-rk="${esc(k)}" aria-pressed="${on}" class="${on ? 'on' : ''}"${on ? inner : ''}>${esc(rxE(k))}${c ? `<i>${c}</i>` : ''}</button>`;
    })
    .join('')}${more && !own ? `<button data-rp aria-label="ほかの絵文字">${IC.plus}</button>` : ''}</div>`;
};
// 「＋」：えらんだ絵文字を「＋」の場所に置いてから、いつもと同じように押す。row＝いま出ている並び（選んでいるあいだに描き直されることがある）
const rxPick = (row, tap) =>
  pickEmoji(e => {
    const k = Object.keys(RX).find(x => RX[x] === e) || e,
      r = row();
    if (!r) return;
    let b = [...r.querySelectorAll('[data-rk]')].find(x => x.dataset.rk === k);
    if (b?.getAttribute('aria-pressed') === 'true') return;
    if (!b) {
      b = r.lastElementChild;
      b.dataset.rk = k;
      b.setAttribute('aria-pressed', 'false');
      b.className = '';
      b.textContent = e;
    }
    tap(b);
  });
// 紙に押すハンコ。絵文字をハンコの跡にした絵（hankoPic）を使う。押す動きは js/letterfx.js
function rkMark(kind) {
  const m = LFX.mark(kind, '');
  m.style.backgroundImage = `url(${hankoPic(rxE(kind)).url})`;
  return m;
}
// 自分のハンコを、いまの kind に合わせる。手紙は絵文字の字のまま押すので、mark で作り方を渡す（ノートの絵は大きさがちがい、手紙では端が切れる）
function rkSync(pl, kind, mark = rkMark) {
  const mk = [...pl.querySelectorAll('.rkm')].pop();
  if (kind === mk?.dataset.k) return;
  if (mk) RM ? mk.remove() : LFX.lift(mk);
  if (!kind) return;
  const m = mark(kind);
  pl.append(m);
  if (!RM) fade(m, 0, 0.93);
}
// t＝p（ノートの日記）か l（みんなの日記）。みんなの日記は、だれが付けたかを出さない
function rxIn(t, list, canAdd, d) {
  if (t === 'l') {
    if (canAdd) return rxRow(list, false, ' data-w="me"');
    const c = Object.entries(RX)
      .map(([k, v]) => [v, list.filter(r => r.kind === k).length])
      .filter(x => x[1]);
    return c.length ? `<div class="rxs">${c.map(([v, n]) => `<span>${v} ${n}</span>`).join('')}</div>` : '';
  }
  // 自分のハンコは rkh に出すので、ここには同じ絵文字を出さない。多い順に、自分の分と合わせて3つまで
  const own = canAdd && list.find(r => r.user_id === me)?.kind,
    n = {},
    who = rxWho(list);
  who.forEach(r => (n[r.photo || r.kind] = (n[r.photo || r.kind] || 0) + 1));
  const top = Object.keys(n)
    .filter(k => k !== own)
    .sort((a, b) => n[b] - n[a])
    .slice(0, own ? 2 : 3)
    .map(k => {
      if (who.some(r => r.photo === k))
        return src(k) ? `<img class="av" data-w="${esc(k)}" src="${esc(src(k))}" alt="">` : '';
      const e = rxE(k);
      return `<i class="hk" data-w="${esc(k)}" data-e="${esc(e)}" style="background-image:url(${hankoPic(e).url})"></i>`;
    });
  const nm = who.map(r => rxName(r, d));
  return `${who.length ? `<button class="rxv" aria-label="リアクションした人：${esc(nm.join('、'))}">${top.join('')}<span class="rxn" data-n="${esc(JSON.stringify(nm))}">${esc(nm.join('、'))}</span></button>` : ''}${canAdd ? `<button class="rxo" data-ro aria-expanded="false" aria-label="はんこを押す">${IC.plus}</button>${rxRow(list, true)}` : ''}`;
}
// リアクションした人。自分が先頭
const rxWho = list => list.filter(r => r.kind || r.photo).sort((a, b) => (b.user_id === me) - (a.user_id === me));
const rxName = (r, d) => (r.user_id === me ? 'あなた' : nameOf(r.user_id, d));
// 名前は途中で切らない。1行に入る人数まで出し、残りは「ほか○人」にまとめる。1人も入らないときは2行にする（2026-12-28 ユーザー「名前が切れてる」）
// less＝自分のハンコが入る・なくなることで、このあと狭くなる幅
function rxFit(root, less = 0) {
  root.querySelectorAll('.rxn').forEach(e => {
    const L = JSON.parse(e.dataset.n);
    if (less) e.style.cssText = `flex:none;width:${e.clientWidth - less}px`;
    rxCut(e, L);
    e.style.cssText = '';
  });
}
function rxCut(e, L) {
  for (const two of [false, true]) {
    e.classList.toggle('two', two);
    for (let n = L.length; n; n--) {
      e.textContent = L.slice(0, n).join('、') + (n < L.length ? `、ほか${L.length - n}人` : '');
      if (e.scrollWidth <= e.clientWidth && e.scrollHeight <= (two ? 36 : 18)) return;
    }
  }
  e.textContent = `${L.length}人`;
}
// 押すボタンの左（ほかの人のハンコと名前）を、L の中身で描き直す
function rxFill(rx, L, d) {
  const h = rx.querySelector('.rkh'),
    was = h.offsetWidth + parseFloat(getComputedStyle(h).marginRight);
  rx.querySelector('.rxr').innerHTML = rxIn('p', L, true, d);
  rxFit(rx, (L.some(r => r.user_id === me && r.kind) ? 26 : 0) - was);
}
function rxHtml(t, id, list = [], canAdd, d) {
  const h = rxIn(t, list, canAdd, d),
    mine = t === 'p' && canAdd && list.find(r => r.user_id === me)?.kind;
  if (!h || (t === 'p' && !canAdd && !list.some(r => r.kind || r.photo))) return '';
  // ノートは、自分のハンコ（.rkh）、ほかの人のハンコ、名前、押すボタンの順に1行。絵文字の並びは、押すボタンを押したときだけ、この行の上に出る
  return `<div class="rx" data-rx="${t}|${esc(id)}">${t === 'p' ? `<div class="rkh">${mine ? rkMark(mine).outerHTML : ''}</div><div class="rxr">${h}</div>` : h}</div>`;
}
let rxOn = false;
function rxTap(b, reload) {
  const rx = b.closest('.rx'),
    [t, id] = rx.dataset.rx.split('|'),
    note = t === 'p',
    c = cur,
    k = b.getAttribute('aria-pressed') === 'true' ? null : b.dataset.rk;
  guard(async () => {
    if (rxOn) return;
    rxOn = true;
    if (!note) {
      try {
        if (lmFree(lmShelf?.l)) await lmPass(lmShelf.l); // 30分より長くひらいたままでも押せるように
        await rpc('react_lm', { p_note: id, p_kind: k });
        await reload();
      } finally {
        rxOn = false;
      }
      return;
    }
    // ハンコが動いているあいだは、画面を描き直さない（load が待つ）
    c.hold = (c.hold || 0) + 1;
    let s = null;
    try {
      if (k && !RM) {
        const L = c.pages.find(x => String(x.id) === id)?.reacts || [];
        s = LFX.stamp(rx.querySelector('.rkh'), b, k, rxE(k), b.closest('.nb,.fbody'), rkMark(k));
        // ハンコが飛んでいるあいだに、となりが場所をあける
        rxFill(rx, [...L.filter(r => r.user_id !== me), { user_id: me, kind: k }], c.d);
      }
      rxOpen(rx, false);
      await Promise.all([rpc('react_page', { p_page: +id, p_kind: k }), s?.hit]);
      const p = c.pages.find(x => String(x.id) === id);
      p.reacts = (p.reacts || []).filter(r => r.user_id !== me);
      if (k) p.reacts.push({ page_id: p.id, user_id: me, kind: k, photo: null, at: new Date().toISOString() });
      rxDraw(p, c.d, reload);
    } catch (e) {
      s?.undo();
      const p = c.pages.find(x => String(x.id) === id);
      if (p) rxDraw(p, c.d, reload);
      throw e;
    } finally {
      rxOn = false;
      Promise.resolve(s?.end).then(() => {
        if (--c.hold || !c.late) return;
        c.late = false;
        if (cur === c && view === 'diary') c.reload();
      });
    }
  });
}
// 出ている同じ日記の、リアクションだけを描き直す
function rxDraw(p, d, reload) {
  const L = p.reacts || [];
  document.querySelectorAll(`.rx[data-rx="p|${p.id}"]`).forEach(x => {
    rxFill(x, L, d);
    rxOpen(x, false);
    rkSync(x.querySelector('.rkh'), L.find(r => r.user_id === me)?.kind);
    bindRx(x, reload);
  });
}
// 絵文字の並びを出す・しまう。ほかの所を押してもしまう
function rxOpen(rx, on) {
  rx.classList.toggle('op', on);
  rx.querySelector('[data-ro]')?.setAttribute('aria-expanded', on);
}
document.addEventListener('pointerdown', e => {
  const at = e.target.closest('.rx.op,#emo');
  if (at?.id !== 'emo') document.querySelectorAll('.rx.op').forEach(x => x !== at && rxOpen(x, false));
});
function bindRx(root, reload) {
  root.querySelectorAll('.rx [data-ro]').forEach(b => (b.onclick = () => rxOpen(b.closest('.rx'), true)));
  root.querySelectorAll('.rx [data-rk]').forEach(b => (b.onclick = () => rxTap(b, reload)));
  root.querySelectorAll('.rx [data-rp]').forEach(b => {
    const key = b.closest('.rx').dataset.rx;
    b.onclick = () =>
      rxPick(
        () => [...document.querySelectorAll(`.rx[data-rx="${key}"] .ltr`)].pop(),
        x => rxTap(x, reload)
      );
  });
  // だれが何を押したか。1人ならその人を、2人からは一覧をひらく
  root.querySelectorAll('.rx .rxv,.rx .rkh').forEach(
    b =>
      (b.onclick = () => {
        const id = b.closest('.rx').dataset.rx.split('|')[1],
          L = rxWho(cur.pages.find(x => String(x.id) === id)?.reacts || []),
          open = r => {
            if (r.user_id !== me && !(r.photo && src(r.photo))) {
              openPerson(r.user_id, { d: cur.d });
              return;
            }
            ltView({ ...r, name: nameOf(r.user_id, cur.d), photo_av: prof[r.user_id]?.photo }, async () => {
              await rpc('react_page', { p_page: +id, p_kind: null });
              await reload();
            });
          };
        if (L.length === 1) open(L[0]);
        else if (L.length)
          sheet(L.map(r => ({ label: `${rxE(r.kind)} ${rxName(r, cur.d)}`.trim(), go: () => open(r) })));
      })
  );
}
// 1つの日記（2026-12-24）：手紙と同じで、名前は左上、日付と時刻は右上。iPhoneの標準アプリと同じ、小さい丸い写真と太めの字（2026-12-28 ユーザー「スタンプ感がダサい」「アイフォンのデザインを参考に」）
const mdw = s => {
  const [y, m, d] = s.split('-').map(Number);
  return `${y === new Date().getFullYear() ? '' : `${y}/`}${m}/${d} ${WD[new Date(y, m - 1, d).getDay()]}`;
};
const nameTag = (id, d) => `<span class="pn">${av(id, d)}<b>${esc(nameOf(id, d))}</b>${admB(id)}</span>`;
// 写真は、ページのうしろにはさむ。上のはしがのぞき、押すと引き出されて大きくなる（2026-12-25 ユーザー決定「はさむ」）
const tucked = L =>
  `<div class="tk${L.length > 2 ? ' tk3' : ''}" style="--n:${L.length}">${L.map((h, i) =>
    h
      .replace('class="duo"', `class="duo" style="--i:${L.length - 1 - i}"`)
      // 動きの途中で出てくるので、出る前に読みこみ、出たそのコマから写真が見えるようにする
      .replaceAll('loading="lazy"', 'decoding="sync"')
  ).join('')}</div>`;
// 紙のうしろからのぞく、大きな日付。手紙の画面の「開封まで」と同じ太い数字（2026-12-25 ユーザー決定「大きな日付だけ」）
const bigDay = s => {
  const [y, m, d] = s.split('-').map(Number);
  return `<div class="dn" data-d="${s}">${d}<small>${y === new Date().getFullYear() ? `${m}月` : `${y}/${m}`}<i>${WD[new Date(y, m - 1, d).getDay()]}曜日</i></small></div>`;
};
// 紙のうしろの物（日付・写真）の入れかえ：前の物（was）を紙のうしろに沈め、今の物（now）を下から出す
function slip(nb, was, now, delay = 0) {
  if (RM || !nb) return;
  const down = { transform: 'translateY(92px)' },
    up = { transform: 'none' },
    had = was && was.childNodes.length;
  if (had) {
    const c = was.cloneNode(true),
      rm = () => c.remove();
    c.classList.add('go');
    nb.append(c);
    c.animate([up, down], { duration: 220, easing: 'ease-in', fill: 'forwards' }).finished.then(rm, rm);
  }
  if (now && now.childNodes.length)
    now.animate([down, up], { duration: 380, delay: delay + (had ? 200 : 0), easing: EASE, fill: 'backwards' });
}
// ページが変わったとき。old＝前の .nb。同じ日なら、日付は動かさない
function tuck(nb, old, delay = 0) {
  if (!nb) return;
  const of = (e, c) => e && e.querySelector(`:scope > ${c}:not(.go)`),
    a = of(old, '.dn'),
    b = of(nb, '.dn');
  slip(nb, of(old, '.tk'), of(nb, '.tk'), delay);
  if (!a || !b || a.dataset.d !== b.dataset.d) slip(nb, a, b, delay);
}
// day＝紙のうしろに大きく出ている日。その日に書いた日記は、時刻だけにする
// part＝長い日記を分けた1枚分 {text, last}。リアクションは最後の紙に付ける
function entryHtml(p, d, day, part) {
  const mine = p.author === me,
    hid = p.hidden && !cur.admin,
    note = p.hidden && cur.admin ? '非表示中・管理人にだけ見えています' : p.ai ? 'AIと書いた日記' : '';
  let when = '';
  if (p.at) {
    const bt = baseTz(d),
      bd = ymdIn(bt, p.at),
      ad = p.tz ? ymdIn(p.tz, p.at) : bd;
    // 書いた人の国の日付が違うときだけ、旗をつけて、その国の日付と時刻で出す
    const far = ad !== bd,
      lo = far ? `<span class="lo">${esc(flag(p.cc))} ${+ad.slice(5, 7)}/${+ad.slice(8, 10)}</span>` : '';
    const w = Object.hasOwn(WX, p.weather || '') && WX[p.weather]; // 書いた日の天気
    when = `${lo}${w ? `<span class="wxi" role="img" aria-label="${w[0]}">${w[1]}</span>` : ''}<span class="pt">${far || bd === day ? '' : mdw(bd) + ' '}${esc(tzTime(p.at, far ? p.tz : bt))}</span>`;
  }
  return `<div class="ent${mine ? ' me' : ''}" data-en="${p.n}">
   <div class="ph" data-pu="${esc(p.author)}">${nameTag(p.author, d)}${when}</div>
   ${hid ? '<div class="ptx sys">管理人が、この日記を非表示にしました。</div>' : `<div class="ptx"${part ? ` data-k="${TXT.length - 1}"` : ''}>${esc(part ? part.text : p.text)}</div>`}
   ${note && (!part || part.last) ? `<p class="pnote">${note}</p>` : ''}
   ${p.id && !hid && (!part || part.last) ? rxHtml('p', p.id, p.reacts, !mine && !cur.admin && !p.hidden, d) : ''}</div>`;
}
// 字の大きさ：短い文ほど大きく。[文字の大きさ, 行の高さ, 太さ]
const TXT = [
  [44, 60, 600],
  [37, 53, 600],
  [30, 45, 600],
  [25, 39, 600],
  [21, 34, 500],
  [18, 31, 500],
  [16, 28, 500]
];
const setText = (el, k, wide = Infinity) => {
  const [f, l, w] = TXT[k],
    z = Math.min(f, wide);
  el.style.fontSize = z + 'px';
  el.style.lineHeight = Math.round((l * z) / f) + 'px';
  el.style.setProperty('--lh', el.style.lineHeight); // 罫線の間隔も字に合わせる
  el.style.fontWeight = w;
  el._k = k;
};
// はじめの大きさと、いちばん長い言葉が1行に入る大きさ。言葉が途中で切れない所まで下げる
function textStep(text, w, down = 0, typing = false) {
  const n = [...text].length;
  let k = [12, 24, 48, 90, 150, Infinity].findIndex(x => n <= x) + down,
    long = 0;
  if (window.phraseSplit && n <= 90)
    for (const line of text.split('\n'))
      // 書いているあいだは文節で折り返せないので、短い1行はまるごと1行に入れる
      for (const s of typing && [...line].length < 9 ? [line] : phraseSplit(line)) {
        long = Math.max(
          long,
          [...s].reduce((a, c) => a + (c < '\x7f' ? 0.62 : 1), 0)
        );
      }
  const wide = long ? Math.floor(w / long) : Infinity;
  while (k < TXT.length - 1 && wide < TXT[k ? k : 1][0]) k++;
  return [Math.min(k, TXT.length - 1), Math.max(wide, TXT[TXT.length - 1][0])];
}
// 1枚の紙におさめる：あふれるあいだ、字を1段ずつ小さくする。長い日記の一部（data-k）は、決めた大きさのまま
function fitPaper(pp, H) {
  phrase(pp);
  rxFit(pp);
  pp.querySelectorAll('.pn b').forEach(b => b.classList.toggle('two', b.scrollWidth > b.clientWidth));
  const x = pp.querySelector('.ent[data-en] .ptx:not(.sys)');
  if (!x) return true;
  if (x.dataset.k) setText(x, +x.dataset.k);
  else setText(x, ...textStep(x.textContent.replace(/\u200b/g, ''), x.clientWidth));
  const over = () => pp.offsetHeight - H > 1;
  while (over() && x._k < TXT.length - 1) setText(x, x._k + 1);
  return !over();
}
/* 日記は1人1枚。いちばん小さい字でも入らない長い文は、次の紙へ続ける（2026-12-27 ユーザー決定。前は同じ日の全員を1枚に並べ、長い文は「続きを読む」だった）
   返すのは、紙ごとの文。1枚に入るときは [null]。more＝同じ日にほかの紙もある（右下のかどとページ数の分、下をあけておく） */
const cuts = new Map();
function cutEntry(e, d, day, W, H, more) {
  if (!e || (e.hidden && !cur.admin)) return [null];
  const key = [d.id, e.n, W, H, more, !!e.reacts?.length, !!e.hidden, e.text].join('|');
  if (cuts.has(key)) return cuts.get(key);
  const box = document.createElement('div');
  box.className = 'flh';
  box.style.width = W + 'px';
  document.body.append(box);
  const fits = (part, many) => {
    box.innerHTML = `<div class="pgv" style="height:${H}px">${paperHtml(entryHtml(e, d, day, part), many)}</div>`;
    return fitPaper(box.querySelector('.paper'), H);
  };
  let out = [null];
  if (!fits(null, more)) {
    out = [];
    let rest = chars(e.text);
    const part = (n, last) => ({ text: rest.slice(0, n).join('').trim(), last });
    while (!fits(part(rest.length, true), true) && rest.length > 1) {
      // 入るいちばん長い所をさがし、文の切れ目まで戻る
      let a = 1,
        b = rest.length;
      while (b - a > 1) {
        const m = (a + b) >> 1;
        if (fits(part(m, false), true)) a = m;
        else b = m;
      }
      const cutAt = re => {
        for (let i = a; i > Math.max(1, a * 0.6); i--) if (re.test(rest[i - 1])) return i;
        return 0;
      };
      const n = cutAt(/[\n。！？!?]/) || cutAt(/[、,\s]/) || a;
      out.push(part(n, false));
      rest = rest.slice(n);
      while (rest.length && /^\s$/.test(rest[0])) rest.shift();
      if (!rest.length) break;
    }
    if (rest.length) out.push(part(rest.length, true));
  }
  box.remove();
  if (cuts.size > 200) cuts.clear();
  cuts.set(key, out);
  return out;
}
const paperHtml = (inner, many) => `<article class="page paper${many ? ' mny' : ''}">${inner}</article>`;
/* ページめくり（2026-12-23）：左の背を軸に、紙が1枚めくれる。指で横に動かすと、紙が指についてくる。途中で離せば元に戻る
   写真は、はさんである紙といっしょにめくれる。下のページの写真と日付も、紙の開き具合だけで位置が決まる（2026-12-25 別々の時計で動かすと、紙と合わずに飛んで見えたため） */
const ramp = (k, a, b) => {
  const u = Math.min(1, Math.max(0, (k - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
// めくる動きは transform と透明度だけにして、画面の合成にまかせる（2026-12-23 iPhoneでカクついたため）。1コマごとに計算すると、少し忙しいだけでコマが落ちる
// o＝めくる本。root の中身を draw() で描き直す。2人のノートのほか、みんなの日記の本（js/map.js）でも使う
const NOTE = {
  root: app,
  get pi() {
    return cur?.pi;
  },
  set pi(v) {
    if (v !== cur.pi) cur.pj = null; // ほかの日へ移ったら、その日のはじめの紙から
    cur.pi = v;
  },
  // その日の何枚目か
  get pj() {
    return cur?.pj;
  },
  set pj(v) {
    cur.pj = v;
    cur.leaves = cur.book.leaves(cur.pi);
    cur.pe = cur.leaves[v]?.e?.n;
  },
  get len() {
    return cur.len;
  },
  draw: () => drawDiary(),
  move: v => WHEEL.show(v),
  rest: v => WHEEL.to(v),
  swap: () => WHEEL.sync()
};
// 同じ日の中で、続きの紙をめくる。日付と写真は動かない
const SAMEDAY = {
  root: app,
  same: true,
  get pi() {
    return cur?.pj;
  },
  set pi(v) {
    cur.pj = v;
    cur.pe = cur.leaves[v]?.e?.n;
  },
  draw: () => drawDiary()
};
// 紙を、今見えているとおりに写す
function pageCopy(v, h) {
  const c = v.cloneNode(true);
  c.removeAttribute('id');
  c.className = 'pgv';
  c.style.cssText = `height:${h}px`;
  c.querySelectorAll('.rkf').forEach(e => e.remove());
  c.querySelectorAll('img').forEach(i => (i.loading = 'eager'));
  const a = v.querySelectorAll('canvas');
  c.querySelectorAll('canvas').forEach((e, i) => a[i].width && e.getContext('2d').drawImage(a[i], 0, 0));
  return c;
}
function turnPage(n, drag, o = NOTE) {
  const vw = $('#vw');
  if (!vw || RM) {
    o.pi = n;
    o.draw();
    return null;
  }
  $('.pgt')?.remove();
  const from = o.pi,
    fwd = n > from,
    r = vw.getBoundingClientRect(),
    st = vw.scrollTop;
  // 紙のうしろの物（.dn か .tk）だけを写した、紙と同じ大きさの台
  const behind = (v, c, cls) => {
    const b = document.createElement('div');
    b.className = 'nb bh ' + cls;
    b.style.height = v.parentElement.offsetHeight + 'px';
    const x = v.parentElement.querySelector(`:scope > ${c}:not(.go)`);
    if (x) b.append(x.cloneNode(true));
    return b;
  };
  const parts = v => [behind(v, '.dn', 'day'), behind(v, '.tk', 'pic'), behind(v, '.tk', 'pic')];
  const pj = o.pj,
    old = pageCopy(vw, r.height),
    oldB = parts(vw),
    was = [...o.root.childNodes];
  o.pi = n;
  o.draw();
  phrase(app);
  const v2 = $('#vw');
  if (!v2) return null;
  const pj2 = o.pj,
    neu = pageCopy(v2, v2.getBoundingClientRect().height),
    neuB = parts(v2);
  // 指でめくるあいだは前のページの画面に戻しておき、決まったら次のページの画面を出す（作り直さず、同じ部品を入れかえる）
  let next = null;
  if (drag) {
    next = [...o.root.childNodes];
    o.pi = from;
    if (pj != null) o.pj = pj;
    o.root.replaceChildren(...was);
    vw.scrollTop = st;
    o.swap?.();
  }
  const L = document.createElement('div');
  L.className = 'pgt' + (o.stay ? ' stay' : ' nt') + (o.same ? ' same' : '') + (fwd ? ' fw' : '');
  L.setAttribute('aria-hidden', 'true');
  Object.assign(L.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  L.innerHTML =
    '<b class="ed"></b><div class="un"><i></i></div><div class="ov"><div class="fr"><i></i></div><div class="bk"></div></div>';
  const un = L.querySelector('.un'),
    ov = L.querySelector('.ov'),
    fr = L.querySelector('.fr'),
    bk = L.querySelector('.bk'),
    us = un.querySelector('i'),
    fs = fr.querySelector('i'),
    ed = L.querySelector('.ed');
  un.prepend(fwd ? neu : old);
  fr.prepend(fwd ? old : neu);
  // up＝めくれる紙の物、dn＝下のページの物。めくれる紙の写真は、表から見える写真と、裏から見える台紙の2枚
  const [upDay, upPic, upBack] = fwd ? oldB : neuB,
    [dnDay, dnPic] = fwd ? neuB : oldB;
  upBack.classList.add('rev');
  upBack.querySelectorAll('img').forEach(i => i.remove());
  L.prepend(dnPic, upDay, dnDay);
  ov.prepend(upBack, upPic);
  document.body.append(L);
  old.scrollTop = st;
  const short = !fwd && parseFloat(neu.style.height) < r.height - 1; // 前のページのほうが背が低いとき、下に残る紙のふちを、閉じぎわに消す
  // k＝紙の開き具合（0で右、1で左にめくり終わり）。透明度は裏の面だけに付ける（めくれる紙全体に付けると、立体がつぶれて表の面が透ける）
  const look = v => {
    const k = fwd ? v : 1 - v,
      low = h => ({ transform: `translateY(${76 * h}px)` });
    return [
      ...(o.same
        ? []
        : [
            [upDay, low(ramp(k, 0, 0.5))],
            [dnDay, low(1 - ramp(k, 0.38, 1))],
            [dnPic, low(1 - ramp(k, 0.15, 0.9))]
          ]),
      [upBack, { opacity: !o.stay && k > 0.86 ? Math.max(0, (1 - k) / 0.14) : 1 }],
      [ed, { opacity: Math.min(1, k * 3) }],
      [ov, { transform: `rotateY(${-180 * k}deg)` }],
      [bk, { opacity: !o.stay && k > 0.86 ? Math.max(0, (1 - k) / 0.14) : 1 }],
      [fs, { opacity: 0.34 * Math.min(1, k * 2) }],
      [us, { opacity: 0.42 * (1 - k) * (k > 0 ? 1 : 0) + 0.12 * Math.sin(Math.PI * k) }],
      ...(short ? [[un, { opacity: Math.min(1, k / 0.2) }]] : [])
    ];
  };
  let p = 0;
  const set = v => {
    p = v;
    look(v).forEach(([e, s]) => Object.assign(e.style, s));
    o.move?.(from + (n - from) * v);
  };
  const run = (to, ms, ease) => {
    o.rest?.(to ? n : from);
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
  let goal = 0,
    raf = 0;
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  // 指の動きがまとめて届いても、紙は飛ばずに追いつく
  const chase = () => {
    set(Math.abs(goal - p) < 0.002 ? goal : p + (goal - p) * 0.5);
    raf = p === goal || !L.isConnected ? 0 : requestAnimationFrame(chase);
  };
  const commit = async (ms, ease) => {
    const done = run(1, ms, ease);
    if (drag) {
      o.pi = n;
      if (pj2 != null) o.pj = pj2;
      // 紙が動きだしてから、下の画面を入れかえる（先に入れかえると、その重さのぶん出だしのコマが飛ぶ）
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (o.pi === n && o.root.firstChild === was[0]) {
        o.root.replaceChildren(...next);
        o.swap?.();
      }
    }
    if (await done) o.stay ? (fade(L, 1, 0, { duration: 120, fill: 'both' }).onfinish = () => L.remove()) : L.remove();
  };
  set(0);
  if (!drag) {
    commit(620, u => u * u * u * (10 - 15 * u + 6 * u * u));
  }
  // 指の速さ v（1ミリ秒に進む割合）のまま動きだし、ゆっくり止まる
  const glide = (left, ms, v) => {
    const s = Math.min(3, Math.max(0.4, left > 0 ? (v * ms) / left : 0));
    return u => s * (u - 2 * u * u + u * u * u) + u * u * (3 - 2 * u);
  };
  return {
    set: v => {
      goal = v;
      if (!raf) raf = requestAnimationFrame(chase);
    },
    commit: v => {
      stop();
      const ms = 300 + 260 * (1 - p);
      commit(ms, glide(1 - p, ms, v));
    },
    cancel: async () => {
      stop();
      const ms = 200 + 200 * p;
      if (await run(0, ms, glide(p, ms, 0))) L.remove();
    }
  };
}
function turnTouch(vw, pi, len, o = NOTE) {
  let x0,
    y0,
    t0,
    st = null,
    T = null,
    d = 0;
  const start = (t, no) => {
      st = no || $('.pgt') ? 'no' : null;
      x0 = t.clientX;
      y0 = t.clientY;
      t0 = performance.now();
      T = null;
      d = 0;
    },
    move = (e, t) => {
      if (st === 'no') return;
      const dx = t.clientX - x0,
        dy = t.clientY - y0;
      if (!st) {
        // 横へ動きそうなら、画面が縦にゆれはじめる前に止める（ゆれると、めくれる紙と下の画面がずれる）
        if (Math.abs(dx) > Math.abs(dy) && e.cancelable) e.preventDefault();
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        const n = pi + (dx < 0 ? 1 : -1);
        if (Math.abs(dx) < Math.abs(dy) * 1.2 || n < 0 || n >= len || o.pi !== pi || $('.pgt')) {
          st = 'no';
          return;
        }
        st = 'on';
        d = dx < 0 ? -1 : 1;
        x0 = t.clientX;
        t0 = performance.now();
        if (RM) {
          turnPage(n, false, o);
          st = 'no';
          return;
        }
        T = turnPage(n, true, o);
        if (!T) st = 'no';
        return;
      }
      if (e.cancelable) e.preventDefault();
      const now = performance.now();
      T.set(Math.min(0.98, Math.max(0, (dx * d) / (innerWidth * 0.8))));
      T.sp = 0.5 * (T.sp || 0) + (0.5 * (dx * d - (T.v || 0))) / (innerWidth * 0.8) / Math.max(4, now - (T.at || t0));
      T.at = now;
      T.v = dx * d;
    };
  const end = ok => () => {
    if (st !== 'on' || !T) return;
    const v = T.v || 0;
    ok && (v > innerWidth * 0.28 || (v > 16 && v / (performance.now() - t0) > 0.35)) ? T.commit(T.sp || 0) : T.cancel();
    T = null;
    st = 'no';
  };
  vw.addEventListener('touchstart', e => start(e.touches[0], e.touches.length > 1 || e.touches[0].clientX < 24), {
    passive: true
  });
  vw.addEventListener('touchmove', e => move(e, e.touches[0]), { passive: false });
  vw.addEventListener('touchend', end(true));
  vw.addEventListener('touchcancel', end(false));
  // パソコンのマウスでも、横に引くとめくれる
  vw.addEventListener('mousedown', e => {
    if (e.button) return;
    start(e);
    const drag = m => {
        move(m, m);
        if (T) getSelection().removeAllRanges();
      },
      up = () => {
        removeEventListener('mousemove', drag);
        removeEventListener('mouseup', up);
        if (!T) return;
        end(true)();
        // 離した所にある写真やボタンを、押したことにしない
        const no = c => {
          c.stopPropagation();
          c.preventDefault();
        };
        addEventListener('click', no, { capture: true, once: true });
        setTimeout(() => removeEventListener('click', no, true));
      };
    addEventListener('mousemove', drag);
    addEventListener('mouseup', up);
  });
  vw.addEventListener('dragstart', e => e.preventDefault());
}
// パソコンでは、左右の矢印キーでもめくれる
addEventListener('keydown', e => {
  const o = view === 'diary' ? NOTE : view === 'lm' && lmBk ? lmTurn : null,
    n = o?.pi + { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!(n >= 0 && n < o.len) || cur?.writing || LAYERS.length || $('.pgt,#sheet.on,#dlg.on')) return;
  if (!e.target.closest?.('input,textarea,select')) turnPage(n, false, o);
});
// 交代までの時間と次の人。分まで出すので、30秒ごとに書き直し、交代の時刻が来たら画面を組み直す
const turnText = t => {
  const ms = t.at - Date.now(),
    who = t.who === me ? 'あなた' : `${nameOf(t.who, cur.d)}さん`;
  return `${ms < 864e5 ? `あと${left(Math.max(ms, 6e4))}で` : `${byWhen(t.at)}に`}、${who}の番になります`;
};
function turnHtml(d, last) {
  const t = turnNext(d, last);
  if (!t || !t.who) return '';
  clearInterval(window._tnI);
  window._tnI = setInterval(() => {
    const p = $('.dn[data-turn]');
    if (view !== 'diary' || !p || cur?.d?.id !== d.id) return clearInterval(window._tnI);
    if (Date.now() < t.at) p.textContent = turnText(t);
    else if (!cur.writing && !LAYERS.length) {
      clearInterval(window._tnI);
      drawDiary();
    }
  }, 3e4);
  return `<p class="dn" data-turn>${esc(turnText(t))}</p>`;
}
// 通知を送る：相手の番のとき、1日1回。送ったあとは、同じボタンの字が「通知を送りました」に変わって、その日はそのまま残る
const nudgeHtml = (d, last) => {
  const v = ls.get('nudged-' + d.id, null);
  if (!v || v.day !== bymd(d))
    return `<button class="btn sub nud" id="dk" data-a="nudge"><span class="nl"><b>通知を送</b><i>る</i></span></button>`;
  return `<p class="btn sub nud done"><span class="nl">${v.n === last.n ? '<b>通知を送</b><i>りました</i>' : '今日はもう送りました'}</span></p>`;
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
    // 「通知を送」はそのまま横へずれ、「る」が引いて「りました」が続く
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
  const title = grp ? gName(d) : pid ? nameOf(pid, d) : d.mode === 'random' ? '知らない誰か' : '新しいノート';
  const st = cur.admin ? { k: 'admin' } : state(d, pages);
  const opened = ls.get('opened-' + code, {});
  const now = Date.now();
  const last = pages[pages.length - 1];
  const vis = pages.filter(p => p.full && (cur.admin || p.author === me || (p.deliverAt || 0) <= now));
  const unread = p => !cur.admin && p.author !== me && !opened[p.n];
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
    const [y, m, dd] = (stt || bymd(d)).split('-').map(Number);
    const t = new Date(Date.UTC(y, m - 1, dd + g - 1));
    return (
      t.getUTCFullYear() +
      '-' +
      String(t.getUTCMonth() + 1).padStart(2, '0') +
      '-' +
      String(t.getUTCDate()).padStart(2, '0')
    );
  };
  // 相手を待っていた白紙のノート（-1）は、相手が来て紙ができたら選び直す
  if (!(cur.pi >= 0) || cur.piLen !== vis.length) {
    const was = cur.pi >= 0 ? cur.pi : null;
    cur.piLen = vis.length;
    cur.pi = fu >= 0 ? fu : sheets.length - 1;
    // 読んでいる日に続きが届いたときは、今の紙のまま、かどがなびきだす
    if (cur.pj !== -1 && (was !== cur.pi || !sheets[was]?.es.length)) cur.pj = null;
    // 届いたページまでめくりはじめる所：ノートをひらいたときは12枚前まで（白いページからは始めない）、読んでいるときに届いたら今のページ
    cur.from = was ?? Math.max(0, cur.pi - 12);
    if (was == null) while (cur.from < cur.pi - 1 && !sheets[cur.from].es.length) cur.from++;
    if (!cur.pi) cur.from = -1; // はじめのページには、何も書いていない紙を1枚めくって着く
  }
  const pi = Math.max(0, Math.min(cur.pi, sheets.length - 1));
  cur.len = sheets.length;
  const cs = sheets[pi];
  // 紙の大きさは画面を組むまで決まらないので、日記を紙に分けるのはあと（leaves）
  // いま見せる日記：まだ読んでいない日記があればそこから。なければ、その日のはじめの日記（書いたあとは、書いた日記）
  const first = s => s.es.find(unread) || s.es[0],
    at = !cs
      ? null
      : cur.pj == null
        ? first(cs)
        : cur.pj < 0
          ? cs.es[cs.es.length - 1]
          : cs.es.find(e => e.n === cur.pe) || first(cs),
    cu = at && unread(at) ? at : null; // この日記が出たら、読んだことにする
  const later = p => unread(p) && p !== at; // ほかの、まだ読んでいない日記
  const flip = cu && !RM && cur.from != null && cur.from < pi;
  const head = {
    mine: 'あなたの番',
    tomorrow: '今日はもう書きました',
    theirs: `${nameOf(st.holder, d)}さんの番`,
    transit: st.mine ? '配達中' : 'ノートが向かっています',
    wait: d.mode === 'random' ? 'つながる相手を探しています' : grp ? '仲間を待っています' : '相手を待っています',
    full: `${monthOf(d, pages)}月のノートを書き終えました`,
    closed: 'この交換日記は終わりました',
    admin: '管理人として閲覧中'
  }[st.k];

  let dock = '';
  // めくれているあいだも、ボタンは見えないまま置いておく（紙の大きさを変えないため）
  const fj = vis.some(later) ? sheets.findIndex(sh => sh.es.some(later)) : -1;
  if (fj >= 0) dock = `<button class="btn" id="dk" data-a="jump">届いたページを読む</button>`;
  else if (st.k === 'mine' || (st.k === 'wait' && st.canFirst))
    dock = `<button class="btn${st.k === 'wait' && d.mode !== 'random' ? ' sub' : ''}" id="dk" data-a="write">今日の日記を書く</button>`;
  else if (st.k === 'theirs' && !cur.admin && last) dock = nudgeHtml(d, last);
  else if (st.k === 'full' && !cur.admin)
    dock = d.next
      ? `<a class="btn" href="#d-${esc(d.next)}">次の月のノートをひらく</a>`
      : `<button class="btn" id="dk" data-a="next">次の月のノートへ</button>`;
  // いつ、だれの番に代わるか（自分の番でも、人の番でも。2026-12-27 ユーザー「何時間で誰の番に交代するかはわかるように」）
  if ((st.k === 'mine' || (st.k === 'theirs' && !cur.admin)) && fj < 0) dock += turnHtml(d, last);
  if (fuE) cur.autoNext = true; // 読んでいないページがあれば、先に読めるように次の月へ進まない（2026-12-24 総点検106）
  if (st.k === 'full' && !cur.admin && !d.next && !cur.autoNext && !(TEST && TOFF && !d.test)) {
    cur.autoNext = true;
    setTimeout(() => {
      if (view === 'diary' && cur.code === code) nextVolume().catch(() => {});
    }, 50);
  }
  // だれも書かなかった日は、罫線だけの紙（無地だと、読みこめていないように見える）
  const total = totalOf(d, pages),
    leavesOf = s => {
      const vw = $('#vw'),
        day = dateOfDay(s.g);
      if (!s.es.length) return [{ e: null }];
      return s.es.flatMap(e =>
        cutEntry(e, d, day, vw.clientWidth, vw.clientHeight, s.es.length > 1).map(part => ({ e, part }))
      );
    };
  const blank = '<div class="ent bl" role="img" aria-label="この日は誰も書いていません"></div>',
    // j枚目の紙。同じ日に続きがあるときは、何枚目かと、前へ・次への押す所も付ける
    leafOf = (s, L, j) => {
      const { e, part } = L[j],
        many = L.length > 1;
      return (
        paperHtml(e ? entryHtml(e, d, dateOfDay(s.g), part) : blank, many) +
        (many ? `<span class="pgn">${j + 1} / ${L.length}</span>` : '') +
        (j ? `<button class="cnr pv" aria-label="この日の前のページ">${IC.back}</button>` : '') +
        (j < L.length - 1
          ? '<i class="nxp"></i><canvas class="crl" width="450" height="450"></canvas><button class="cnr nx" aria-label="この日の次のページ"></button>'
          : '')
      );
    },
    // その日へ移ったときに、はじめに見える紙
    pageOf = s => {
      if (!s) return paperHtml(blank);
      const L = leavesOf(s);
      return leafOf(
        s,
        L,
        Math.max(
          0,
          L.findIndex(x => x.e === first(s))
        )
      );
    },
    backOf = s =>
      bigDay(dateOfDay(s.g)) +
      tucked(s.es.filter(e => e.photo && (!e.hidden || cur.admin)).map(e => duo(e.photo, src, e.author !== me)));
  const book = cs && {
    code,
    len: sheets.length,
    days: Array.from({ length: total }, (_, i) => +dateOfDay(i + 1).slice(8)),
    fresh: new Set(sheets.flatMap((s, i) => (s.es.some(unread) ? [i] : []))),
    label: `${jd(dateOfDay(cs.g))}・${cs.g}/${total}`,
    from: flip ? Math.max(0, cur.from) : null,
    page: i => pageOf(sheets[i]),
    back: i => backOf(sheets[i]),
    leaves: i => leavesOf(sheets[i]),
    sheet: j => leafOf(cs, cur.leaves, j)
  };
  cur.book = book;
  app.innerHTML = `<div class="nav"><a class="nbtn l" href="${cur.admin ? '#admin' : '#shelf'}" aria-label="戻る">${IC.back}</a><span class="t"${d.mode !== 'group' && (d.members || []).find(v => v !== me) ? ` data-pu="${esc((d.members || []).find(v => v !== me))}" role="button"` : ''}>${esc(title)}<small>${esc(
    [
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
  )}</small></span>${cur.admin ? '<span class="nbtn"></span>' : `<button class="nbtn r" id="more" aria-label="その他の操作">${IC.more}</button>`}</div>
   ${st.k === 'wait' && d.mode !== 'random' ? `<div class="card"><h3>合言葉</h3><div class="code">${esc(code)}</div><button class="btn" id="sh">リンクを送る</button><p>リンクをひらくだけで参加できます。${d.max > 2 ? `${d.max}人まで。` : ''}</p></div>` : ''}
   ${d.mode === 'random' && !cur.admin && pages.length < 3 ? '<div class="warn">本名や連絡先は書かないでください。</div>' : ''}
   ${
     cs
       ? `<div class="nb">${backOf(cs)}<div id="vw"></div></div>
    ${WHEEL.html(book)}${dock ? `<div class="dock"${flip ? ' style="visibility:hidden"' : ''}>${dock}</div>` : ''}`
       : `${st.k === 'wait' && d.mode !== 'random' ? '' : '<div class="card" style="text-align:center"><p>まだ白紙のノートです。</p></div>'}${dock ? `<div class="dock">${dock}</div>` : ''}`
   }
   ${st.k === 'transit' && !st.mine && last ? `<p class="empty">あと${esc(left(last.deliverAt - now))}で届きます。</p>` : ''}`;
  app.classList.remove('sent');
  app.classList.toggle('fit', !!cs);
  if (cs) {
    const L = (cur.leaves = leavesOf(cs));
    if (!(cur.pj >= 0))
      cur.pj = Math.max(
        0,
        L.findIndex(x => x.e === at)
      );
    cur.pj = Math.min(cur.pj, L.length - 1);
    cur.pe = L[cur.pj].e?.n;
    $('#vw').innerHTML = leafOf(cs, L, cur.pj);
  }
  const goP = i => {
    const n = Math.max(0, Math.min(i, sheets.length - 1));
    if (n !== cur.pi) WHEEL.go(n);
    else {
      const j = cur.leaves.findIndex(x => x.e && later(x.e));
      if (j >= 0) goL(j);
    }
  };
  const goL = j => !$('.pgt') && !cur.hold && turnPage(j, false, SAMEDAY);
  const seen = () => {
    const o = ls.get('opened-' + code, {});
    o[cu.n] = opened[cu.n] = 1;
    ls.set('opened-' + code, o);
    markRead([code + ':' + cu.n]);
    if (info[code] && !vis.some(unread)) info[code].unread = false;
    if (!cs.es.some(unread)) WHEEL.read(pi);
  };
  const vw = $('#vw');
  if (vw) {
    turnTouch(vw, pi, sheets.length);
  }
  $('#sh') && ($('#sh').onclick = () => sendLink(code, $('#sh')));
  $('#dk') &&
    ($('#dk').onclick = e => {
      const a = e.currentTarget.dataset.a;
      if (a === 'jump') goP(fj);
      else if (a === 'write') startWriting();
      else if (a === 'nudge') nudge(e.currentTarget, d, last);
      else if (a === 'next') guard(nextVolume, e.currentTarget);
    });
  bindRx(app, () => cur.reload());
  app.querySelectorAll('.tk .duo').forEach(f => (f.onclick = () => viewPhoto(f)));
  app.querySelectorAll('#vw .ph[data-pu],.nav .t[data-pu]').forEach(
    x =>
      (x.onclick = e => {
        e.stopPropagation();
        openPerson(x.dataset.pu, { d, from: x.querySelector('.av') });
      })
  );
  // となりのページの写真は、めくる前に読んでおく
  cur.near = [pi - 1, pi + 1].flatMap(i =>
    (sheets[i]?.es || [])
      .filter(e => e.photo && (!e.hidden || cur.admin) && src(e.photo.back))
      .map(e => {
        const im = new Image();
        im.src = src(e.photo.back);
        im.decode?.().catch(() => {});
        return im;
      })
  );
  const pp = vw && vw.querySelector('.paper');
  if (pp) {
    fitPaper(pp, vw.clientHeight);
    WHEEL.mount(book);
    HOLD.mount(vw, d => goL(cur.pj + d));
    CORNER();
    // 起動してすぐは、文節で分ける部品がまだ届いていない。届いたら字の大きさを決め直す
    if (!window.phraseSplit)
      addEventListener('DOMContentLoaded', () => view === 'diary' && drawDiary(), { once: true });
  }
  if (flip) {
    const L = sheets.slice(Math.max(0, cur.from), pi).map(s => ({ html: pageOf(s), back: backOf(s), i: s.g - 1 }));
    if (L.length > 12) L.splice(1, L.length - 12); // めくるのは12枚まで。今のページのあとは、届いたページの近くへ飛ぶ
    if (cur.from < 0) L.unshift({ html: pageOf(), back: '', i: 0 });
    flipPages(vw, L, () => {
      cur.from = null;
      seen();
      const k = $('.dock');
      if (!k) return;
      k.style.visibility = '';
      k.animate(
        [
          { opacity: 0, transform: 'translateY(26px)' },
          { opacity: 1, transform: 'none' }
        ],
        { duration: 420, easing: SMOOTH }
      );
    });
  } else {
    // 見ているページに届いたときは、その場で字があらわれる
    if (cu && cur.from === pi)
      vw.querySelectorAll(`[data-en="${cu.n}"] > *`).forEach(x => fade(x, 0, 1, { duration: 700 }));
    cur.from = null;
    // 指でめくっているあいだは待ち、このページに決まってから読んだことにする
    if (cu)
      (async () => {
        const c = cur;
        do await wait(100);
        while ($('.pgt'));
        if (vw.isConnected && cur === c && view === 'diary') seen();
      })();
  }
  $('#more') &&
    ($('#more').onclick = () =>
      // 通報は、いま見えている日記から選ぶ
      moreMenu(
        st,
        at && at.author !== me ? at : cs ? cs.es.filter(e => !unread(e) && e.author !== me).slice(-1)[0] : null
      ));
  clearTimeout(tick);
  const nt = pages
    .map(p => p.deliverAt || 0)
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
// ノートに入れるリンクを送る。白紙のノートと「このノートに招待」で使う
async function sendLink(code, el) {
  const link = `${APP_URL}#d-${code}`;
  const t = `Duariで交換日記しよう！\n${link}\nひらいて「参加する」を押してね。\niPhoneは、Safariの共有ボタンから「ホーム画面に追加」すると、通知も届くよ。そのときは、ノートの「＋」でこの合言葉を入れてね：${code}`;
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
    tell('コピーしました。LINEなどに貼れます', { el });
  } catch (e) {
    explain(esc(t).replace(/\n/g, '<br>'));
  }
}
/* ノートのメニューの項目。ノートの「…」と、一覧の行を長く押したとき（shelf.js の rowMenu）で同じ物を使う */
// 一番上に固定する・外す
function pinTog(code) {
  const pins = ls.get('pins', []),
    on = !pins.includes(code);
  ls.set('pins', on ? [...pins, code] : pins.filter(x => x !== code));
  return on;
}
const pinWord = code => (ls.get('pins', []).includes(code) ? '固定を外す' : '一番上に固定');
// ノートの設定。c＝{ d, code, reload }
function noteSet({ d, code, reload }, pin = true) {
  const L = [];
  if (d.mode === 'group')
    L.push({ label: 'グループの名前と写真', go: () => setTimeout(() => groupSettings(d, reload), 260) });
  L.push({
    label: '日付を合わせる国',
    sub: `${flag(baseCc(d))} ${tzName(baseTz(d))}`,
    go: () => tzPicker(d, reload)
  });
  if (pin) L.push({ label: pinWord(code), go: () => tell(pinTog(code) ? '一番上に固定しました' : '固定を外しました') });
  if (d.prev)
    L.push({ label: `前のノート（${(d.vol || 2) - 1}冊目）を読む`, go: () => (location.hash = 'd-' + d.prev) });
  return L;
}
const noteWho = d =>
  (d.members || [])
    .filter(v => v !== me)
    .map(v => ({ label: `${nameOf(v, d)}`, face: av(v, d), go: () => setTimeout(() => openPerson(v, { d }), 260) }));
function moreMenu(st, cp) {
  const { d } = cur;
  const grp = d.mode === 'group';
  const pid = (d.members || []).find(v => v !== me);
  const items = [];
  const sub = xs => () => setTimeout(() => sheet(xs), 260);
  items.push({ label: 'ノートの設定', go: sub(noteSet(cur)) });
  if ((d.mode === 'pair' || d.mode === 'group') && !d.closed && (d.members || []).length < (d.max || 2))
    items.push({ label: 'このノートに招待', go: () => setTimeout(() => inviteSheet(d), 260) });
  const others = noteWho(d);
  if (others.length) items.push({ label: 'メンバー', go: sub(others) });
  const help = [];
  if (cp && cp.author !== me) help.push({ label: '通報', go: () => report(cp.n) });
  if (d.mode === 'random' && pid && !d.closed)
    help.push({ label: `${nameOf(pid, d)}さんをブロック`, red: true, go: () => blockPartner(pid) });
  if (!d.closed && st.k !== 'full' && (d.members || []).length > 1)
    help.push({ label: grp ? 'このノートから抜ける' : 'この交換日記を終わりにする', red: true, go: endDiary });
  if (!d.closed && (d.members || []).length < 2) help.push({ label: 'このノートを消す', red: true, go: endDiary });
  if (help.length) items.push({ label: '困ったとき', go: sub(help) });
  if (d.closed && d.closedBy === me && !grp && d.closedReason !== 'block' && others.length)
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
    if (!(await ask('<b>このノートから抜けますか？</b>ノートは、残ったメンバーで続きます。', '抜ける', { red: true })))
      return;
    return guard(async () => {
      await rpc('leave_diary', { p_diary: d.id });
      location.hash = 'shelf';
    });
  }
  if (
    !(await ask(
      alone
        ? '<b>このノートを消しますか？</b>一覧から消えて、元には戻せません。'
        : '<b>この交換日記を終わりにしますか？</b>今までの日記は、あとからも読めます。',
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
    !(await ask(`<b>${esc(nameOf(pid, d))}さんをブロックしますか？</b>この人とは、もうつながりません。`, 'ブロック', {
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
// reload＝変えたあとに、いまの画面を描き直す
async function groupSettings(d, reload) {
  const has = !!gPh[d.id],
    redraw = () => (view === 'diary' ? drawDiary() : drawShelf());
  sheet([
    {
      label: '名前を変える',
      sub: gName(d),
      go: () =>
        askPage('グループの名前', {
          opts: `<input type="text" id="gsn" maxlength="16" enterkeyhint="done" value="${esc(d.gname === 'グループ' ? '' : d.gname || '')}" placeholder="グループの名前" aria-label="グループの名前">`,
          save: async () => {
            await rpc('set_group', {
              p_diary: d.id,
              p_gname: $('#gsn').value.trim() || 'グループ',
              p_gcolor: /^#[0-9a-fA-F]{6}$/.test(d.gcolor || '') ? d.gcolor : null
            });
            hush('名前を変えました');
            reload();
          }
        })
    },
    {
      label: has ? '写真を変える' : '写真を選ぶ',
      go: () =>
        guardLite(async () => {
          const f = await pickFile();
          if (!f) return;
          tell('写真を読み込んでいます', { wait: 1 });
          const b = await cropPhoto(f, 480, () =>
            [...document.querySelectorAll(`#app [data-gid="${d.id}"]`)].find(e => e.offsetWidth)
          );
          if (!b) return;
          tell('写真を送っています', { wait: 1 });
          try {
            await upload(`pages/${d.id}/${me}`, b, 'gicon');
          } catch (e) {
            redraw();
            throw e;
          }
          await loadGPhoto(d, true);
          tell('グループの写真を変えました');
          redraw();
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
                redraw();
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
  const { d, pages } = cur;
  if (TEST && TOFF && !d.test && dayOf(d, pages, ymdIn(baseTz(d), _realNow())) <= totalOf(d, pages))
    throw 'テスト中は、本物のノートは進めません';
  const at = stayed(),
    r = await rpc('next_volume', { p_diary: d.id, p_offset: TEST && d.test ? TOFF : 0 });
  if (at()) go(r.code);
}

/* ---------- 書く ---------- */
// 書く画面の見出し。「○ページ目」は月の何日目で、ページの数とまぎらわしいので日付にする（2026-12-27 点検81）
const dayHead = s => `${+s.slice(5, 7)}/${+s.slice(8, 10)}`;
function startWriting() {
  loadFxNote().catch(() => {});
  swap('paper', drawWriting);
}
function drawWriting() {
  const c = cur,
    { code, pages, d } = cur;
  cur.writing = true;
  app.classList.remove('fit');
  let day = bymd(d);
  let today = dayOf(d, pages, bymd(d));
  const key = 'draft-' + code;
  let wx = ls.get('wx-' + code + '-' + ymd(), '');
  app.innerHTML = `<div class="nav"><button class="nbtn l" id="wc" aria-label="閉じる">${IC.close}</button><span class="t">${dayHead(day)}の日記</span><button class="send" id="ws">届ける</button></div>
   <div class="nb">${bigDay(bymd(d))}<div class="tk"></div><div class="page paper wpaper"><div class="ent me">
    <div class="ph">${nameTag(me, d)}<span class="pt" id="cnt"></span></div>
    ${TEST && d.test ? `<div class="tsel">テスト<select id="asw">${(d.members || []).map(id => `<option value="${esc(id)}" ${id === (holderOf(d, pages[pages.length - 1]) || me) ? 'selected' : ''}>${esc(nameOf(id, d))}${id === me ? '（あなた）' : ''}として書く</option>`).join('')}</select></div>` : ''}<textarea class="ta" id="ta" maxlength="${LIMIT * 2}" placeholder="今日のことを${innerWidth < 340 ? '&#10;' : ''}書いてください" aria-label="今日のページ"></textarea></div></div></div>
   <div class="phb" id="phb"><button type="button" class="wbc" id="ph1" aria-label="写真をつける">${IC.cam}</button><span class="wx" role="group" aria-label="今日の天気">${Object.entries(
     WX
   )
     .map(
       ([k, v]) =>
         `<button type="button" data-wx="${k}" aria-pressed="${wx === k}" aria-label="${v[0]}">${v[1]}</button>`
     )
     .join(
       ''
     )}</span><button type="button" class="wbk" id="kbX" aria-label="キーボードをしまう">${IC.kbd}</button></div>`;
  const ta = $('#ta');
  ta.value = ls.get(key, '');
  cur.ph = cur.ph && cur.ph.code === code ? cur.ph : { code, back: null };
  // 写真と天気は、紙の外の1本の帯に置く（紙の上は字だけ）。打っているあいだは、帯がキーボードのすぐ上に来る（2026-12-28 ユーザー決定）。つけた写真は紙のうしろにはさむ
  let noPh = false,
    first = true,
    under = 0; // 帯とキーボードにかくれる、紙の下のほうの高さ
  // 書いている字も、届いたときと同じ大きさにする
  const fitTa = () => {
    ta.style.marginBottom = ''; // 帯にかくれる分をのぞいた広さではなく、紙ぜんたいの広さで決める
    // 入力らんは iPhone で左右に3pxずつ勝手な余白がつくので、そのぶん狭く見る
    let [k, wide] = textStep(ta.value || ta.placeholder, ta.clientWidth - 8, 0, true);
    if (!ta.value) k = Math.max(k, 4);
    setText(ta, k, wide);
    while (k < TXT.length - 1 && ta.scrollHeight > ta.clientHeight + 2) setText(ta, ++k);
    if (under) {
      // 見えている行が、半分で切れないように、行の高さでそろえる
      const lh = parseFloat(getComputedStyle(ta).lineHeight) || 34,
        h = ta.clientHeight;
      ta.style.marginBottom = h - Math.max(1, Math.floor((h - under) / lh)) * lh + 'px';
    }
    // 途中を直しているときは動かさない
    if (under && ta.selectionEnd === ta.value.length) ta.scrollTop = ta.scrollHeight;
  };
  const drawPh = () => {
    const x = $('.nb > .tk'),
      b = $('#ph1');
    if (!x || !b) return;
    const ph = cur.ph,
      old = x.cloneNode(true);
    if (d.mode === 'random' || noPh) {
      cur.ph.back = null;
      x.innerHTML = '';
      if (!first) slip(x.parentElement, old, x);
      b.hidden = true;
      return;
    }
    x.innerHTML = ph.back ? duo({ back: ph.back }, b => URL.createObjectURL(b)) : '';
    x.querySelectorAll('.duo').forEach(f => (f.onclick = () => viewPhoto(f)));
    if (!first) slip(x.parentElement, old, x);
    first = false;
    b.classList.toggle('on', !!ph.back);
    b.setAttribute('aria-label', ph.back ? '写真を変える' : '写真をつける');
  };
  const take = async () => {
    try {
      const f = await pickFile(true);
      if (!f) return;
      cur.ph.back = await shrink(f);
      drawPh();
    } catch (e) {
      tell(String(e));
    }
  };
  $('#ph1').onclick = () => {
    if (!cur.ph.back) return take();
    const open = () =>
      sheet([
        { label: '写真を撮り直す', go: take },
        {
          label: '写真を外す',
          go: () => {
            cur.ph = { code, back: null };
            drawPh();
          }
        }
      ]);
    if (!under) return open();
    ta.blur();
    setTimeout(open, 320); // キーボードと帯が下がってから、ボタンのそばにひらく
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
  // 紙は読む画面と同じ形。画面が低いときだけ、写真のボタンまで入る高さに縮める
  {
    const c = $('.nb'),
      q = c.getBoundingClientRect(),
      safe = parseFloat(getComputedStyle(app).paddingBottom) || 0,
      room = innerHeight - q.top - scrollY - $('#phb').offsetHeight - 20 - safe;
    c.style.height = Math.max(300, Math.min(q.width * 1.5, room)) + 'px';
  }
  const upd = () => {
    cap(ta, LIMIT);
    $('#cnt').textContent = `${[...ta.value].length}/${LIMIT}`;
    ls.set(key, ta.value);
    fitTa();
  };
  upd();
  ta.addEventListener('input', upd);
  {
    // キーボードが出たら、帯をそのすぐ上まで持ち上げる。紙の大きさは変えない
    const bar = $('#phb'),
      vv = window.visualViewport;
    const lift = () => {
      if (!bar.isConnected) {
        vv.removeEventListener('resize', lift);
        vv.removeEventListener('scroll', lift);
        return;
      }
      const up = innerHeight - vv.height > 120 && document.activeElement === ta,
        end = app.getBoundingClientRect().top + bar.offsetTop + bar.offsetHeight,
        y = up ? Math.max(0, end - (vv.offsetTop + vv.height - 8)) : 0,
        q = ta.getBoundingClientRect(),
        full = q.bottom + (parseFloat(ta.style.marginBottom) || 0);
      bar.style.transform = y ? `translateY(${-y}px)` : '';
      bar.classList.toggle('up', up);
      under = up ? Math.max(0, Math.min(full - q.top - 60, full - (end - y - bar.offsetHeight - 6))) : 0;
      fitTa();
    };
    if (vv) {
      vv.addEventListener('resize', lift);
      vv.addEventListener('scroll', lift);
    }
    $('#kbX').onclick = () => ta.blur();
  }
  ta.focus();
  app.querySelectorAll('[data-wx]').forEach(
    b =>
      (b.onclick = () => {
        wx = wx === b.dataset.wx ? '' : b.dataset.wx;
        ls.set('wx-' + code + '-' + ymd(), wx);
        app.querySelectorAll('[data-wx]').forEach(x => x.setAttribute('aria-pressed', x.dataset.wx === wx));
      })
  );
  const shut = () => {
    cur.writing = false;
    swap('paper', drawDiary);
  };
  $('#wc').onclick = shut;
  // 紙を上か下に引いても閉じる。書きかけの文・天気・写真は、×で閉じたときと同じように残る
  const nb = $('.nb');
  nb.classList.add('tug');
  tug(nb, {
    can: e =>
      !cur.writing || e.touches[0].clientX <= 24 || document.documentElement.scrollHeight > innerHeight + 1
        ? null
        : tugRoom(e, nb),
    hold: (y, tr) => {
      nb.classList.toggle('held', !tr);
      nb.style.translate = y ? `0 ${y}px` : '';
      // 紙のほかは薄くして、上を紙が通れるようにする
      [...app.children].forEach(x => {
        if (x === nb) return;
        x.style.transition = tr ? 'opacity .3s' : 'none';
        x.style.opacity = y ? Math.max(0, 1 - Math.abs(y) / 140) : '';
      });
    },
    close: shut
  });
  // 書いている途中で0時をすぎたら、紙の日づけ・何ページ目かを今に合わせる（2026-12-24 総点検76）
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
    const old = $('.nb > .dn');
    old.insertAdjacentHTML('afterend', bigDay(n));
    old.remove();
    slip($('.nb'), old, $('.nb > .dn'));
    app.querySelector('.nav .t').textContent = dayHead(n) + 'の日記';
  };
  clearInterval(window._wrI);
  window._wrI = setInterval(() => {
    if (view === 'diary' && cur === c && c.writing) sync();
    else clearInterval(window._wrI);
  }, 2000);
  const send = async e => {
    const btn = e?.currentTarget; // 確認の小窓を待つと currentTarget は消えるので、先に取っておく
    if (over()) {
      guard(move, btn);
      return;
    }
    sync();
    const text = ta.value.trim();
    if (!text) return tell('何か書いてから届けてください');
    if (
      !(await ask(
        `<b>この日記を届けますか？</b>${d.mode === 'random' ? '相手' : 'このノートのメンバー'}にだけ${d.delivery === 'slow' ? '、8時間後に' : '、すぐに'}届きます。届けた日記は書き直せません。`,
        '届ける'
      ))
    )
      return;
    const deliver = async () => {
      // 送っている途中で別のノートへ移っても、書いたノートに届ける（2026-12-24 総点検74）
      const T = TEST && d.test,
        as = T ? $('#asw')?.value || null : null,
        body = [...text].slice(0, LIMIT).join('').trim();
      let photo = null;
      if (c.ph && c.ph.back) {
        tell('写真を送っています', { wait: 1 });
        photo = await upload(`pages/${d.id}/${me}`, c.ph.back);
      }
      tell('届けています', { wait: 1 });
      await sure(
        'pg:' + d.id,
        () =>
          say('write_page', {
            p_diary: d.id,
            p_body: body,
            p_weather: wx || null,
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
      // 次の番の人はサーバーに聞く。届けたあと、ノートの一覧とホームも新しくする（2026-12-27 点検80・86）
      const mine = {
        n: (pages.length ? pages[pages.length - 1].n : 0) + 1,
        day: today,
        author: as || me,
        text: body,
        date: day,
        at: Date.now(),
        deliverAt: Date.now() + (d.delivery === 'slow' && !d.test ? 288e5 : 0),
        weather: wx || null,
        tz: myTz || null,
        cc: myCc || null,
        photo: photo ? { back: photo } : null,
        full: true
      };
      wroteInfo(d, mine);
      const holder = await within(rpc('note_holder', { p_diary: d.id }), 3e3).catch(() => null);
      waited();
      refreshInfo().catch(() => {});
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
      $('#cnt').textContent = tzTime(Date.now(), baseTz(d));
      // 演出の幕がかかっているあいだに、下の画面を新しいページにしておく（幕が上がったとき、書く画面に戻って見えないように）
      let under = null;
      const next = () =>
        under ||
        ((cur.writing = false),
        (cur.pi = null),
        (cur.pj = -1),
        (under = within(cur.reload(), 8e3)
          .catch(() => false)
          .then(ok => {
            // 届いたあとの読み直しだけが失敗したとき、書く画面に残ると届いていないように見える。いま届けたページを足して見せる
            if (ok !== false || cur !== c || view !== 'diary' || !$('.wpaper')) return;
            if (!cur.pages.some(p => p.n >= mine.n)) cur.pages = [...cur.pages, mine];
            drawDiary();
          })));
      await noteFx(text, { d: cur.d, writer: as || me, holder, pages: cur.pages, under: next });
      await next();
    };
    guard(async () => {
      ta.readOnly = true;
      try {
        await deliver();
      } catch (x) {
        console.error(x);
        waited();
        const why = String(x).replace(/。$/, ''),
          turn = /ほかの人の番|まだ日記が届いていません/.test(x);
        // 届かなかったことは、押して閉じるまで残す（見出しの字は数秒で消えて見のがす）
        await explain(
          `<b>届けられませんでした</b>${x === NETERR || typeof x !== 'string' ? '' : `${esc(why)}。`}書いた日記は残っています。${x === NETERR || typeof x !== 'string' ? 'もう一度「届ける」を押してください。' : ''}`
        );
        if (turn && cur === c && c.writing && view === 'diary') {
          shut();
          cur.reload();
        }
      } finally {
        ta.readOnly = false;
      }
    }, btn);
  };
  $('#ws').onclick = send;
}
