// 管理人の画面とテストモード

function testCard() {
  const on = TEST;
  return `<div class="sec">テストモード</div><div class="card"><p>${on ? '<b>オン</b>：テストノートは制限なしで書けます。' : 'オフ'}</p>
   <button class="btn ${on ? 'sub' : ''}" id="tOn">${on ? 'テストモードをオフにする' : 'テストモードをオンにする'}</button>
   ${
     on
       ? `<div class="sec" style="margin:8px 0 0">テスト用のデータ</div>
   <button class="btn sub" id="tPair">2人のテストノートを作る</button>
   <button class="btn sub" id="tGrp">3人のテストノートを作る</button>
   <button class="btn sub" id="tWait">知らない人の待ちを作る（テスト相手）</button>
   <div class="sec" style="margin:8px 0 0">なんでも作る</div><div class="tdos"><button class="tdo" data-td="friends" data-n="3"><b>テスト友だちを3人作る</b><span>友だち一覧と手紙</span></button><button class="tdo" data-td="follower" data-n="1"><b>フレンドリクエストが届く</b><span>友だちの画面</span></button><button class="tdo" data-td="today" data-n="1"><b>友だちがデイリーレターを書く</b><span>デイリーレターの封</span></button><button class="tdo" data-td="yesterday" data-n="1"><b>友だちが昨日のデイリーレターを書く</b><span>昨日の手紙</span></button><button class="tdo" data-td="mine_today" data-n="1"><b>自分のデイリーレターを書く</b><span>開封のテスト</span></button><button class="tdo" data-td="mine" data-n="14"><b>自分のデイリーレターを過去14日分</b><span>連続日数・思い出の本</span></button><button class="tdo" data-td="ask" data-n="1"><b>交換日記の申し込みが届く</b><span>ベルとデイリーレター</span></button><button class="tdo" data-td="react" data-n="3"><b>リアクションが届く</b><span>自分の日記に</span></button><button class="tdo" data-td="lmnotes" data-n="3"><b>みんなの日記に3件置く</b><span>最後に書いた場所</span></button></div>
   <div class="sec" style="margin:8px 0 0">日付（あなたの画面だけ）：${TOFF ? TOFF + '日後' : '今日'}</div>
   <div class="row" style="gap:8px"><button class="btn sub" id="tP1" style="flex:1">1日進める</button><button class="btn sub" id="tP7" style="flex:1">7日進める</button><button class="btn sub" id="tP0" style="flex:1" ${TOFF ? '' : 'disabled'}>元に戻す</button></div>
   <button class="btn sub red" id="tClr" style="color:var(--act)">テスト用のデータを全部消す</button>`
       : ''
   }</div>`;
}
function bindTest(act) {
  const setOff = async n => {
    try {
      await rpc('admin_test_off', { p_off: n });
    } catch (e) {}
    ls.set('testoff', n);
    location.hash = 'admin-test';
    location.reload();
  };
  $('#tOn') &&
    ($('#tOn').onclick = async () => {
      if (!TEST) {
        try {
          await rpc('admin_test_start');
        } catch (e) {
          tell(errText(e));
          return;
        }
        ls.set('testmode', true);
        location.hash = 'admin-test';
        location.reload();
        return;
      }
      if (
        !(await ask(
          '<b>テストモードをオフにしますか？</b>テスト中のデータを全部消します。本物のノートは残ります。',
          'オフにして消す',
          { red: true }
        ))
      )
        return;
      try {
        const r = await rpc('admin_test_end');
        ls.set('testmode', false);
        ls.set('testoff', 0);
        ls.set(
          'clrMsg',
          `テストのデータを消しました（ノート${r.diaries}冊・日記${r.pages}件・場所の日記${r.memos}件・リアクション${r.reactions}件）`
        );
        location.hash = 'admin-test';
        location.reload();
      } catch (e) {
        tell(errText(e));
      }
    });
  $('#tPair') &&
    ($('#tPair').onclick = () =>
      act(async () => {
        const r = await rpc('admin_make_test', { p_n: 2, p_tz: myTz || null, p_cc: myCc || null });
        go(r.code);
      }, '2人のテストノートを作りました'));
  $('#tGrp') &&
    ($('#tGrp').onclick = () =>
      act(async () => {
        const r = await rpc('admin_make_test', { p_n: 3, p_tz: myTz || null, p_cc: myCc || null });
        go(r.code);
      }, '3人のテストノートを作りました'));
  $('#tWait') && ($('#tWait').onclick = () => act(() => rpc('admin_make_wait'), 'テスト相手が待っています'));
  document.querySelectorAll('[data-td]').forEach(
    x =>
      (x.onclick = () =>
        act(async () => {
          const m = await rpc('admin_test_do', { p_what: x.dataset.td, p_n: +x.dataset.n, p_tz: myTz || null });
          tell(m);
          await loadDays().catch(() => {});
        }, ''))
  );
  $('#tP1') && ($('#tP1').onclick = () => setOff(TOFF + 1));
  $('#tP7') && ($('#tP7').onclick = () => setOff(TOFF + 7));
  $('#tP0') && ($('#tP0').onclick = () => setOff(0));
  $('#tClr') &&
    ($('#tClr').onclick = async () => {
      if (
        await ask(
          '<b>テスト用のデータを全部消しますか？</b>テストノートとテスト相手が消えます。本物のノートは消えません。',
          '消す',
          { red: true }
        )
      )
        act(async () => {
          const n = await rpc('admin_clear_test');
          tell(n + '冊のテストノートとテスト相手を消しました');
        }, '消しました');
    });
}
const ADM_MENU = [
  ['reports', '通報', '通報'],
  ['lm', 'みんなの日記の見回り', '日記の見回り'],
  ['log', '対応の記録', '対応の記録'],
  ['users', '利用者', '利用者'],
  ['invites', '新しい登録', '新しい登録'],
  ['admins', '管理人', '管理人'],
  ['news', 'お知らせを出す', 'お知らせ'],
  ['pois', '地図の名所', '地図の名所'],
  ['maint', 'メンテナンス中の表示', 'メンテナンス'],
  ['test', 'テストモード', 'テストモード'],
  ['export', 'データの書き出し', '書き出し'],
  ['stats', '数字', '数字']
];
const ADM_GROUPS = [
  ['見守る', ['reports', 'lm', 'log']],
  ['人とお知らせ', ['users', 'invites', 'admins', 'news']],
  ['アプリ', ['pois', 'maint', 'test', 'export']]
];
const AIC = (() => {
  const w = d =>
    `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  return {
    reports: w('<path d="M5 21V4"/><path d="M5 4.5h11.5l-2 4 2 4H5"/>'),
    lm: w(
      '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>'
    ),
    log: w(
      '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.8h6V4"/><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4"/>'
    ),
    users: w(
      '<circle cx="9" cy="8.5" r="3.3"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M15.5 5.6a3.3 3.3 0 0 1 0 5.8"/><path d="M17.5 14.6A6 6 0 0 1 21 20"/>'
    ),
    invites: w(
      '<circle cx="8" cy="15" r="4.5"/><path d="m11.3 11.7 8.2-8.2"/><path d="m16.5 6.5 2.5 2.5M14.3 8.7l2 2"/>'
    ),
    admins: w(
      '<path d="m12 2.8 7.5 3v5.8c0 4.6-3.2 8.2-7.5 9.6-4.3-1.4-7.5-5-7.5-9.6V5.8z"/><path d="m8.8 12 2.3 2.3 4.2-4.3"/>'
    ),
    news: w(
      '<path d="M3.5 10v4h3.5l7.5 4.5v-13L7 10z"/><path d="M17.5 9a4 4 0 0 1 0 6"/><path d="M7 14l1.2 5.5h2.3"/>'
    ),
    pois: w('<path d="M12 21.5s-7-6.2-7-11.6a7 7 0 0 1 14 0c0 5.4-7 11.6-7 11.6z"/><circle cx="12" cy="9.8" r="2.6"/>'),
    maint: w(
      '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>'
    ),
    test: w(
      '<path d="M9.5 3h5M10 3v6.2L4.8 18.5A1.7 1.7 0 0 0 6.3 21h11.4a1.7 1.7 0 0 0 1.5-2.5L14 9.2V3"/><path d="M7.4 14.5h9.2"/>'
    ),
    export: w('<path d="M12 3.5v11"/><path d="m7.5 10 4.5 4.5 4.5-4.5"/><path d="M4 16.5V20h16v-3.5"/>'),
    tour: w('<circle cx="12" cy="12" r="9"/><path d="m10 8.5 5.5 3.5-5.5 3.5z"/>')
  };
})();
const ACT_L = {
  close: 'ノートを閉じた',
  reopen: 'ノートを再開',
  hide: '日記を非表示',
  show: '日記を表示に戻した',
  warn: '注意を送った',
  notify: '知らせを送った',
  ban: '利用を止めた',
  unban: '利用を再開',
  out: '退会させた',
  report_done: '通報を対応済みに',
  lm_toggle: 'みんなの日記の表示を切り替え',
  invite: '招待の合言葉を作った',
  revoke_invite: '招待の合言葉を取り消し',
  merge: '二重アカウントをまとめた',
  maint_on: 'メンテナンス中にした',
  maint_off: 'メンテナンスを終えた',
  export: 'データを書き出した',
  poi_add: '名所を足した',
  poi_del: '名所を消した',
  announce: 'お知らせを出した',
  admin_invite: '管理人の招待の合言葉を作った',
  admin_invite_revoke: '管理人の招待を取り消し',
  admin_add: '管理人が増えた',
  admin_remove: '管理人から外した',
  bio_clear: 'ひとこと紹介を消した',
  unwatch: '注視をやめた',
  letter_act: '手紙・コメントの表示を変えた',
  name_refused: 'ペンネームの保存を断った'
};
let admSec = '';
// 一覧を分ける板（対応待ち／対応済み など）。操作のあとに読み直しても、見ていた所のまま。メニューに戻ると最初の所へ
let admTab = {};
let bans = new Map(); // 停止中と退会させた人（期限の切れた停止は入れない）
const isOut = id => !!bans.get(id)?.is_out;
async function loadBans() {
  const L = await q(sb.from('bans').select('*'));
  bans = new Map(L.filter(x => !x.until || Date.parse(x.until) > Date.now()).map(x => [x.user_id, x]));
  banned = new Set(bans.keys());
}
const admSeg = (now, L) =>
  `<div class="seg aseg" role="group" aria-label="分け方">${L.map(([k, l]) => `<button data-k="${k}" class="${k === now ? 'on' : ''}" aria-pressed="${k === now}">${l} <span></span></button>`).join('')}</div>`;
function bindSeg(draw) {
  const L = app.querySelectorAll('.aseg button');
  L.forEach(
    b =>
      (b.onclick = () => {
        const from = [...L].findIndex(x => x.classList.contains('on')),
          to = [...L].indexOf(b);
        admTab[admSec] = b.dataset.k;
        L.forEach(x => {
          x.classList.toggle('on', x === b);
          x.setAttribute('aria-pressed', x === b);
        });
        draw();
        // 板がすべる向きに合わせて、下の一覧も横から入れかわる（板は tiny.js。2026-12-28）
        if (!RM && from !== to)
          for (let n = b.closest('.aseg').nextElementSibling; n; n = n.nextElementSibling)
            if (n.matches('.grp'))
              n.animate(
                [
                  { opacity: 0, transform: `translateX(${(to > from ? 1 : -1) * 16}px)` },
                  { opacity: 1, transform: 'none' }
                ],
                { duration: 280, easing: SMOOTH }
              );
      })
  );
}
const segN = n => {
  for (const k in n) app.querySelector(`.aseg [data-k="${k}"] span`).textContent = n[k];
};
function admShell(title, inner) {
  app.innerHTML = `<div class="nav">${admSec ? `<a class="nbtn l" href="#admin" aria-label="戻る">${IC.back}</a>` : ''}<span class="t">${esc(title)}</span>${admSec ? '<span class="nbtn"></span>' : ''}</div><div id="adm">${inner || LOAD}</div>`;
}
const maintRow = () => sb.from('app_settings').select('value').eq('key', 'maintenance').maybeSingle();
const loadAdmins = async () => {
  ADMINS = new Set((await rpc('admin_ids')) || []);
};
const admAct = async (fn, msg) => {
  try {
    await fn();
    if (msg) tell(msg);
    if (view === 'admin') openAdmin(admSec, true);
  } catch (e) {
    console.error(e);
    tell(errText(e, 'できませんでした'));
  }
};
async function openAdmin(sec, keep) {
  view = 'admin';
  stopSubs();
  tabs('me');
  admSec = sec || '';
  {
    const m = ls.get('clrMsg', '');
    if (m) {
      ls.set('clrMsg', '');
      setTimeout(() => tell(m), 400);
    }
  }
  const title = admSec ? (ADM_MENU.find(x => x[0] === admSec) || ['', '管理人'])[1] : '管理人';
  // 操作のあとの読み直しは、今の画面を残したまま中身だけ入れかえる（一度まっ白になって「読み込んでいます」に戻らない。2026-12-28）
  if (!keep || !$('#adm')) admShell(title);
  try {
    const f =
      {
        reports: admReports,
        users: admUsers,
        invites: admInvites,
        admins: admAdmins,
        lm: admLm,
        stats: admStats,
        log: admLog,
        news: admNews,
        pois: admPois,
        maint: admMaint,
        test: admTest,
        export: admExport
      }[admSec] || admMenu;
    await f();
  } catch (e) {
    console.error(e);
    if ($('#adm')) $('#adm').innerHTML = '<p class="empty">読み込めませんでした。</p>';
  }
}
// 利用者の数。退会させた人は数えない
const userN = us => us.filter(u => !u.out).length;
async function admMenu() {
  admTab = {};
  const [st, us, rr, du, mt] = await Promise.all([
    rpc('admin_stats'),
    rpc('admin_users'),
    q(sb.from('reports').select('id').eq('handled', false)),
    rpc('admin_dupes'),
    maintRow()
  ]);
  const mOn = !!mt.data?.value?.on;
  const badge = {
    reports: [rr.length || '', 1],
    users: [(du || []).length || '', 0],
    maint: [mOn ? 'オン' : '', 1],
    test: [TEST ? 'オン' : '', 0]
  };
  if (view !== 'admin' || admSec) return;
  const lab = k => (ADM_MENU.find(x => x[0] === k) || [])[2] || k;
  const stat = (n, l) => `<span class="ast"><b>${n}</b><span>${l}</span></span>`;
  const tile = k => {
    const [t, red] = badge[k] || [];
    return `<a class="atile" href="#admin-${k}">${AIC[k]}<span>${esc(lab(k))}</span>${t ? `<em class="${red ? 'r' : ''}">${esc(t)}</em>` : ''}</a>`;
  };
  $('#adm').innerHTML =
    `<a class="astats" href="#admin-stats" aria-label="数字を見る">${stat(userN(us), '利用者')}${stat(st.today, '今日書いた人')}${stat(st.week, '7日で書いた')}</a>
   ${ADM_GROUPS.map(([g, ks]) => `<div class="asec">${g}</div><div class="agrid">${ks.map(tile).join('')}</div>`).join('')}
   <button class="atour" id="aTour">${AIC.tour}<span>最初の流れを見る</span></button>`;
  $('#aTour').onclick = startStory;
}
async function admReports() {
  const get = h => q(sb.from('reports').select('*').eq('handled', h).order('at', { ascending: false }).limit(300));
  const [todo, done] = await Promise.all([get(false), get(true), loadBans()]);
  const rr = todo.concat(done);
  const reps = rr.map(x => ({
    id: x.id,
    lmNote: x.lm_note,
    kind: x.kind,
    by: x.reporter,
    diaryId: x.diary_id,
    n: x.page_n,
    author: x.author,
    reason: x.reason,
    excerpt: x.excerpt,
    ctx: x.context || [],
    ref: x.ref,
    handled: x.handled,
    at: Date.parse(x.at)
  }));
  if (reps.length) {
    const st = await rpc('admin_report_state');
    reps.forEach(x => Object.assign(x, st.find(v => v.id === x.id) || {}));
    await sign(reps.filter(x => !x.handled).flatMap(x => x.photos || [x.photo]));
  }
  await loadProfiles([...new Set(reps.flatMap(x => [x.by, x.author, ...x.ctx.map(c => c.author)]).filter(Boolean))]);
  if (view !== 'admin' || admSec !== 'reports') return;
  // 対応済みは、操作のボタンをたたんでおく
  const ops = x =>
    `<div class="row">${x.kind === 'bio' && x.author ? `<button data-bioclr="${esc(x.author)}">紹介を消す</button>` : ''}${x.kind === 'watch' && !x.handled ? `<button data-unw="${esc(x.author)}">制限をやめる</button>` : ''}${x.kind === 'person' && x.author ? `<button data-perclr="${esc(x.author)}">名前・写真・紹介を消す</button>` : ''}${x.kind === 'letter' || x.kind === 'comment' ? `<button data-lta="${esc(x.id)}">${x.kind === 'letter' ? '表示を切り替える' : 'コメントを消す'}</button>` : ''}${x.lmNote ? `<button data-lh2="${esc(x.lmNote)}">表示を切り替える</button>` : ''}${x.kind === 'book' ? `<button data-lbk="${esc(x.ref)}">${x.hidden ? '本を表示に戻す' : '本ごと隠す'}</button>` : ''}${x.n && x.diaryId ? `<button data-hide="${esc(x.diaryId)}|${esc(x.n)}">${x.hidden ? '表示に戻す' : '非表示にする'}</button>` : ''}${x.author ? userBtns(x.author) : ''}${x.diaryId ? (x.closed ? `<button data-reopen="${esc(x.diaryId)}">ノートを再開する</button>` : `<button data-close="${esc(x.diaryId)}">ノートを閉じる</button>`) : ''}${x.handled ? '' : `<button data-done="${esc(x.id)}">対応済みにする</button>`}</div>`;
  const one = x =>
    `<div class="ai"><div class="h"><b>${esc(x.reason)}</b></div><span style="color:var(--sub)">${x.kind === 'letter' ? 'デイリーレター' : x.kind === 'comment' ? '手紙へのコメント' : x.kind === 'bio' ? 'ひとこと紹介' : x.kind === 'person' ? '人の通報' : x.kind === 'book' ? 'みんなの日記の本の題' : x.kind === 'watch' ? '自動の確認からの知らせ' : x.lmNote ? 'みんなの日記' : `ノートの${esc(x.n || '')}番目`}・${dt(x.at)}</span>${x.excerpt ? `<q style="white-space:pre-line">${esc(x.excerpt)}</q>` : ''}${x.ctx.length && !x.handled ? `<details class="rctx"><summary>前後のページ</summary>${x.ctx.map(c => `<p><b>${esc(c.n)}・${esc(nameOf(c.author))}</b>${esc(c.body)}</p>`).join('')}</details>` : ''}${x.handled ? '' : (x.photos || [x.photo]).map(p => (p ? duo({ back: p }, src, true) : '')).join('')}<span>${x.kind === 'person' ? '通報された人' : x.kind === 'watch' ? '本人' : '書いた人'}：${esc(nameOf(x.author))}${banned.has(x.author) ? (isOut(x.author) ? '（退会）' : '（停止中）') : ''}${x.kind === 'watch' ? '' : `・通報した人：${esc(nameOf(x.by))}`}</span>${x.handled ? `<details class="rctx"><summary>操作</summary>${ops(x)}</details>` : ops(x)}</div>`;
  $('#adm').innerHTML =
    admSeg(admTab.reports || 'todo', [
      ['todo', '対応待ち'],
      ['done', '対応済み']
    ]) + '<div class="grp" id="rL"></div>';
  const draw = () => {
    const d = admTab.reports === 'done';
    $('#rL').innerHTML =
      reps
        .filter(x => x.handled === d)
        .map(one)
        .join('') || `<p class="empty">${d ? '対応済みの通報はありません。' : '対応待ちの通報はありません。'}</p>`;
    $('#rL')
      .querySelectorAll('.duo')
      .forEach(f => (f.onclick = () => viewPhoto(f)));
    bindAdmBtns();
  };
  bindSeg(draw);
  segN({ todo: todo.length, done: done.length });
  draw();
}
// 人への操作（通報の画面のボタンと、利用者の「…」のメニューで使う）
const PERSON = {
  warn: async id => {
    const t = await askText(
      '<b>注意を送る</b>本人にだけ表示されます。',
      '相手を傷つける書き込みはやめてください。繰り返すと利用を止めることがあります。'
    );
    if (t) admAct(() => rpc('admin_notify', { p_user: id, p_kind: 'warn', p_body: t }), '注意を送りました');
  },
  ban: async id => {
    const DUR = [
      [3, '3日'],
      [7, '7日'],
      [30, '30日'],
      [0, '期限なし']
    ];
    if (
      await ask('<b>この人の利用を止めますか？</b>', '止める', {
        red: true,
        opts: DUR.map(
          ([d, l], i) => `<label><input type="radio" name="dur" value="${d}" ${i === 1 ? 'checked' : ''}>${l}</label>`
        ).join('')
      })
    ) {
      const days = +(document.querySelector('input[name=dur]:checked')?.value || 7);
      admAct(() => rpc('admin_ban', { p_user: id, p_days: days }), '利用を止めました');
    }
  },
  unban: id => admAct(() => rpc('admin_unban', { p_user: id }), '利用を再開しました'),
  out: async id => {
    if (await ask('<b>この人を退会させますか？</b>ノートをすべて閉じ、利用を止めます。', '退会させる', { red: true }))
      admAct(() => rpc('admin_out', { p_user: id }), '退会させました');
  }
};
function userBtns(id) {
  if (isOut(id)) return `<button data-unban="${esc(id)}">利用を再開</button>`;
  return `<button data-warn="${esc(id)}">注意する</button>${banned.has(id) ? `<button data-unban="${esc(id)}">利用を再開</button>` : `<button data-ban="${esc(id)}" style="color:var(--act)">利用を止める</button>`}<button data-out="${esc(id)}" style="color:var(--act)">退会させる</button>`;
}
function bindAdmBtns() {
  const act = admAct;
  app.querySelectorAll('[data-close]').forEach(
    b =>
      (b.onclick = async () => {
        if (await ask('<b>このノートを閉じますか？</b>', '閉じる', { red: true }))
          act(() => rpc('admin_set_closed', { p_diary: b.dataset.close, p_closed: true }), 'ノートを閉じました');
      })
  );
  app
    .querySelectorAll('[data-reopen]')
    .forEach(
      b =>
        (b.onclick = () =>
          act(() => rpc('admin_set_closed', { p_diary: b.dataset.reopen, p_closed: false }), 'ノートを再開しました'))
    );
  app.querySelectorAll('[data-hide]').forEach(
    b =>
      (b.onclick = () =>
        act(() => {
          const [c, n] = b.dataset.hide.split('|');
          return rpc('admin_toggle_hidden', { p_diary: c, p_n: +n });
        }, '表示を切り替えました'))
  );
  for (const k in PERSON) app.querySelectorAll(`[data-${k}]`).forEach(b => (b.onclick = () => PERSON[k](b.dataset[k])));
  app
    .querySelectorAll('[data-lh2]')
    .forEach(
      b => (b.onclick = () => act(() => rpc('admin_toggle_lm_note', { p_note: b.dataset.lh2 }), '表示を切り替えました'))
    );
  app
    .querySelectorAll('[data-lbk]')
    .forEach(
      b => (b.onclick = () => act(() => rpc('admin_toggle_lm_book', { p_book: b.dataset.lbk }), '表示を切り替えました'))
    );
  app.querySelectorAll('[data-lta]').forEach(
    b =>
      (b.onclick = async () => {
        const c = b.textContent === 'コメントを消す';
        if (c && !(await ask('このコメントを消しますか？', '消す', { red: true }))) return;
        act(
          () => rpc('admin_letter_act', { p_report: b.dataset.lta }),
          c ? 'コメントを消しました' : '表示を切り替えました'
        );
      })
  );
  app.querySelectorAll('[data-bioclr]').forEach(
    b =>
      (b.onclick = async () => {
        if (await ask('<b>この人のひとこと紹介を消しますか？</b>本人はあとで書き直せます。', '消す', { red: true }))
          act(() => rpc('admin_clear_bio', { p_user: b.dataset.bioclr }), 'ひとこと紹介を消しました');
      })
  );
  app
    .querySelectorAll('[data-unw]')
    .forEach(
      b =>
        (b.onclick = () =>
          act(() => rpc('admin_unwatch', { p_user: b.dataset.unw }), '知らない人とつながれるように戻しました'))
    );
  app.querySelectorAll('[data-perclr]').forEach(
    b =>
      (b.onclick = async () => {
        if (
          await ask(
            '<b>この人の名前・写真・紹介を消しますか？</b>名前は「名前なし」になります。本人はあとで書き直せます。',
            '消す',
            { red: true }
          )
        )
          act(() => rpc('admin_clear_person', { p_user: b.dataset.perclr }), '名前・写真・紹介を消しました');
      })
  );
  app
    .querySelectorAll('[data-done]')
    .forEach(
      b => (b.onclick = () => act(() => rpc('admin_report_done', { p_report: b.dataset.done }), '対応済みにしました'))
    );
}
async function admUsers() {
  const [us, du] = await Promise.all([rpc('admin_users'), rpc('admin_dupes'), loadBans()]);
  if (view !== 'admin' || admSec !== 'users') return;
  let qy = '';
  const draw = () => {
    const S = { on: [], stop: [], out: [] };
    us.forEach(u => {
      if (!qy || (u.name || '').toLowerCase().includes(qy)) S[u.out ? 'out' : banned.has(u.id) ? 'stop' : 'on'].push(u);
    });
    segN({ on: S.on.length, stop: S.stop.length, out: S.out.length });
    const L = S[admTab.users || 'on'];
    // いつ止めたか・いつまでか
    const when = u => {
      const b = bans.get(u.id);
      if (!b) return '';
      const at = dt(Date.parse(b.at));
      return `<span>${u.out ? `${at}に退会` : `${at}に停止・${b.until ? dt(Date.parse(b.until)) + 'まで' : '期限なし'}`}</span>`;
    };
    $('#uL').innerHTML =
      L.slice(0, 80)
        .map(
          u =>
            `<div class="ai"><div class="h"><b>${esc(u.name || '（名前なし）')}${u.admin ? ' <span class="pill">管理人</span>' : ''}</b>${u.admin ? '' : `<button class="nbtn lmo" data-um="${esc(u.id)}" aria-label="${esc(u.name || '名前なし')}さんへの操作">${IC.more}</button>`}</div>${when(u)}<span style="color:var(--sub)">ノート${u.notes}・日記${u.pages}・最後 ${dt(u.last ? Date.parse(u.last) : null)}・はじめ ${dt(Date.parse(u.since))}${u.via ? `・${esc(u.via.replace('invite:', '招待 ').replace('diary:', 'ノート ').replace('admin', '管理人'))}` : ''}</span></div>`
        )
        .join('') + (L.length > 80 ? `<p class="empty">ほか${L.length - 80}人は、名前で探せます。</p>` : '') ||
      '<p class="empty">いません。</p>';
    app.querySelectorAll('[data-um]').forEach(
      b =>
        (b.onclick = () => {
          const id = b.dataset.um;
          if (isOut(id)) return sheet([{ label: '利用を再開', go: () => PERSON.unban(id) }]);
          sheet([
            { label: '注意する', go: () => PERSON.warn(id) },
            banned.has(id)
              ? { label: '利用を再開', go: () => PERSON.unban(id) }
              : { label: '利用を止める', red: true, go: () => PERSON.ban(id) },
            { label: '退会させる', red: true, go: () => PERSON.out(id) }
          ]);
        })
    );
  };
  $('#adm').innerHTML =
    `${du.length ? `<div class="sec">二重アカウントかもしれない人</div><div class="grp">${du.map((x, i) => `<div class="ai"><div class="h"><b>${esc(x.name)}</b><span class="pill open">2人分</span></div><span style="color:var(--sub)">${esc(x.gname || x.diary)}・A：日記${x.a_pages}（${dt(Date.parse(x.a_at))}に参加）・B：日記${x.b_pages}（${dt(Date.parse(x.b_at))}に参加）</span><div class="row"><button data-mg="${i}|b|a">Aにまとめる</button><button data-mg="${i}|a|b">Bにまとめる</button></div></div>`).join('')}</div>` : ''}
   ${admSeg(admTab.users || 'on', [
     ['on', '使用中'],
     ['stop', '停止中'],
     ['out', '退会']
   ])}<input type="search" id="uQ" placeholder="名前で探す" aria-label="名前で探す" style="margin-bottom:8px"><div class="grp" id="uL"></div>`;
  bindSeg(draw);
  $('#uQ').oninput = e => {
    qy = e.target.value.trim().toLowerCase();
    draw();
  };
  draw();
  app.querySelectorAll('[data-mg]').forEach(
    b =>
      (b.onclick = async () => {
        const [i, from, to] = b.dataset.mg.split('|');
        const x = du[+i];
        if (
          await ask(
            `<b>${esc(x.name)}さんを${to.toUpperCase()}にまとめますか？</b>${from.toUpperCase()}の日記・手紙・友だち・リアクション・お気に入りを移して、${from.toUpperCase()}はノートから外します。`,
            'まとめる'
          )
        )
          admAct(() => rpc('admin_merge_users', { p_from: x[from], p_to: x[to] }), 'まとめました');
      })
  );
}
async function admInvites() {
  const [iv, sg, mc] = await Promise.all([
    rpc('admin_invites'),
    sb.from('app_settings').select('value').eq('key', 'signup').maybeSingle(),
    sb.from('app_members').select('user_id', { count: 'exact', head: true })
  ]);
  const sv = sg.data?.value,
    sn = mc.count || 0,
    full = !!sv && sn >= sv.max,
    sOn = !!sv && sv.open && !full;
  if (view !== 'admin' || admSec !== 'invites') return;
  const one = x =>
    `<div class="ai"><div class="h"><b style="letter-spacing:.08em">${esc(x.code)}</b><span class="pill ${x.left > 0 ? 'open' : ''}">${x.left > 0 ? 'あと' + x.left + '人' : '使えません'}</span></div><span style="color:var(--sub)">${dt(Date.parse(x.at))}・${x.used.length ? '入った人：' + x.used.map(u => esc(u.name || '名前なし')).join('、') : 'まだ誰も使っていません'}</span>${x.left > 0 ? `<div class="row"><button data-rv="${esc(x.code)}" style="color:var(--act)">取り消す</button></div>` : ''}</div>`;
  $('#adm').innerHTML =
    `${sv ? `<div class="card"><h3>${sOn ? '誰でも登録できます' : full ? '上限の人数になり、止まっています' : '新しい登録を止めています'}</h3><p>${sn}人 / ${sv.max}人</p><button class="btn${sOn ? ' sub' : ''}" id="bSg">${sOn ? '新しい登録を止める' : full ? 'あと300人まで受け付ける' : '受け付ける'}</button></div>` : ''}<div class="card"><div class="seg" id="ivN" role="radiogroup">${[1, 5, 20].map((n, i) => `<button data-n="${n}" class="${i ? '' : 'on'}">${n}人用</button>`).join('')}</div><button class="btn${sv ? ' sub' : ''}" id="bInv">招待の合言葉を作る</button></div>
   <div class="sec">使える合言葉</div><div class="grp">${
     iv
       .filter(x => x.left > 0)
       .map(one)
       .join('') || '<p class="empty">ありません。</p>'
   }</div>${
     iv.some(x => x.left <= 0)
       ? `<div class="sec">使えない合言葉</div><div class="grp">${iv
           .filter(x => x.left <= 0)
           .map(one)
           .join('')}</div>`
       : ''
   }`;
  $('#bSg') &&
    ($('#bSg').onclick = async () => {
      if (
        sOn &&
        !(await ask(
          '<b>新しい登録を止めますか？</b>今使っている人はそのままです。リンクや合言葉をもらった人は入れます。',
          '止める',
          { red: true }
        ))
      )
        return;
      admAct(() => rpc('admin_set_signup', { p_open: !sOn }), sOn ? '止めました' : '受け付けました');
    });
  let n = 1;
  app.querySelectorAll('#ivN button').forEach(
    b =>
      (b.onclick = () => {
        n = +b.dataset.n;
        app.querySelectorAll('#ivN button').forEach(x => x.classList.toggle('on', x === b));
      })
  );
  $('#bInv').onclick = e =>
    guardLite(async () => {
      const c = await rpc('admin_make_invite', { p_uses: n });
      const t = `Duariに招待します。\n${APP_URL}\niPhoneの人は、Safariの共有ボタンから「ホーム画面に追加」して、そのアイコンからひらいてください。通知も届きます。\n登録したら、ノートの「＋」でこの合言葉を入れてください：${c}`;
      let cp = '';
      try {
        await navigator.clipboard.writeText(t);
        cp = '案内文をコピーしました。';
      } catch (_) {}
      await explain(`<b>招待の合言葉：${esc(c)}</b>${cp}${n}人まで使えます。<br><br>${esc(t).replace(/\n/g, '<br>')}`);
      openAdmin('invites', true);
    }, e.currentTarget);
  app.querySelectorAll('[data-rv]').forEach(
    b =>
      (b.onclick = async () => {
        if (
          await ask(
            `<b>${esc(b.dataset.rv)} を取り消しますか？</b>これからは使えなくなります。すでに入った人はそのままです。`,
            '取り消す',
            { red: true }
          )
        )
          admAct(() => rpc('admin_revoke_invite', { p_code: b.dataset.rv }), '取り消しました');
      })
  );
}
async function admAdmins() {
  const r = await rpc('admin_admins');
  if (view !== 'admin' || admSec !== 'admins') return;
  const ex = t => {
    const m = Math.max(0, Math.round((Date.parse(t) - Date.now()) / 6e4));
    return m >= 60 ? 'あと' + Math.floor(m / 60) + '時間' : 'あと' + m + '分';
  };
  $('#adm').innerHTML =
    `<div class="card"><p>管理人の招待の合言葉を作って友だちに渡すと、その人も管理人になれます。権限はあなたと同じで、通報されたページを読んだり、利用を止めたりできます。合言葉は1回だけ、24時間使えます。</p><button class="btn" id="bAInv">管理人の招待の合言葉を作る</button></div>
   <div class="sec">今の管理人</div><div class="grp">${r.admins.map(x => `<div class="ai"><div class="h"><b>${esc(x.name || '名前なし')}${x.me ? '（あなた）' : ''}</b>${x.owner ? '<span class="pill">最初の管理人</span>' : ''}</div><span style="color:var(--sub)">${dt(Date.parse(x.at))}から${x.by ? '・招待した人：' + esc(x.by) : ''}</span>${x.owner ? '' : `<div class="row"><button data-arm="${esc(x.id)}" data-me="${x.me ? 1 : ''}" data-nm="${esc(x.name || '名前なし')}" style="color:var(--act)">${x.me ? '管理人をやめる' : '管理人から外す'}</button></div>`}</div>`).join('')}</div>
   ${r.invites.length ? `<div class="sec">まだ使われていない招待</div><div class="grp">${r.invites.map(x => `<div class="ai"><div class="h"><b>${esc(x.by || '')}さんが作った招待</b><span class="pill open">${ex(x.expires)}</span></div><span style="color:var(--sub)">${dt(Date.parse(x.at))}</span><div class="row"><button data-arv="${esc(x.id)}" style="color:var(--act)">取り消す</button></div></div>`).join('')}</div>` : ''}`;
  $('#bAInv').onclick = e =>
    guardLite(async () => {
      if (
        !(await ask(
          '<b>管理人の招待の合言葉を作りますか？</b>この合言葉を入れた人は、あなたと同じ権限の管理人になります。信頼できる人にだけ渡してください。',
          '作る'
        ))
      )
        return;
      const c = (await rpc('admin_make_admin_invite')).code;
      const t = `Duariの管理人に招待します。\n${APP_URL}\nアカウントでログインしてから、プロフィール右上の歯車→「アカウント」の下のほうにある「管理人の招待を受けた人」を押して、この合言葉を入れてください：${c}\n（24時間以内・1回だけ使えます）`;
      let cp = '';
      try {
        await navigator.clipboard.writeText(t);
        cp = '案内文をコピーしました。';
      } catch (_) {}
      await explain(
        `<b>管理人の招待の合言葉：${esc(c)}</b>${cp}この画面を閉じると、もう表示されません。24時間以内に1回だけ使えます。<br><br>${esc(t).replace(/\n/g, '<br>')}`
      );
      openAdmin('admins', true);
    }, e.currentTarget);
  app.querySelectorAll('[data-arv]').forEach(
    b =>
      (b.onclick = async () => {
        if (await ask('<b>この招待を取り消しますか？</b>合言葉はもう使えなくなります。', '取り消す', { red: true }))
          admAct(() => rpc('admin_revoke_admin_invite', { p_id: +b.dataset.arv }), '取り消しました');
      })
  );
  app.querySelectorAll('[data-arm]').forEach(
    b =>
      (b.onclick = async () => {
        const mine = !!b.dataset.me;
        if (
          !(await ask(
            mine
              ? '<b>管理人をやめますか？</b>もう一度なるには、ほかの管理人から招待してもらう必要があります。'
              : `<b>${esc(b.dataset.nm)}さんを管理人から外しますか？</b>ふつうの利用者に戻ります。日記やノートはそのままです。`,
            mine ? 'やめる' : '外す',
            { red: true }
          ))
        )
          return;
        try {
          await rpc('admin_remove', { p_user: b.dataset.arm });
          try {
            await loadAdmins();
          } catch (_) {}
          if (mine) {
            isOwner = false;
            tell('管理人をやめました');
            location.hash = 'me';
          } else {
            tell('管理人から外しました');
            openAdmin('admins', true);
          }
        } catch (e) {
          console.error(e);
          tell(errText(e, 'できませんでした'));
        }
      })
  );
}
async function admLm() {
  const [ns] = await Promise.all([rpc('admin_lm_recent', { p_limit: 150 }), loadBans()]);
  if (view !== 'admin' || admSec !== 'lm') return;
  const off = x => x.hidden || x.bhidden,
    H = ns.filter(off);
  $('#adm').innerHTML =
    admSeg(admTab.lm || 'on', [
      ['on', '表示中'],
      ['off', '隠したもの']
    ]) + '<div class="grp" id="mL"></div>';
  const draw = () => {
    const h = admTab.lm === 'off';
    $('#mL').innerHTML =
      (h ? H : ns.filter(x => !off(x)))
        .map(
          x =>
            `<div class="ai"><div class="h"><b>${esc(x.lm)}${x.title ? `「${esc(x.title)}」` : ''}</b>${x.hidden || x.bhidden ? `<span class="pill">${x.bhidden ? '本ごと非表示' : '非表示'}</span>` : ''}</div><span>${esc(x.body)}</span><span style="color:var(--sub)">${esc(x.name)}・${dt(Date.parse(x.at))}</span><div class="row"><button data-lh2="${esc(x.id)}">${x.hidden ? '表示に戻す' : '隠す'}</button>${x.book ? `<button data-lbk="${esc(x.book)}">${x.bhidden ? '本を表示に戻す' : '本ごと隠す'}</button>` : ''}${userBtns(x.author)}</div></div>`
        )
        .join('') || `<p class="empty">${h ? '隠したものはありません。' : 'まだ書かれていません。'}</p>`;
    bindAdmBtns();
  };
  bindSeg(draw);
  segN({ on: ns.length - H.length, off: H.length });
  draw();
}
async function admStats() {
  const [s, us] = await Promise.all([rpc('admin_stats'), rpc('admin_users')]);
  if (view !== 'admin' || admSec !== 'stats') return;
  const t = (n, l) => `<div class="tile"><b>${n}</b><span>${l}</span></div>`;
  const m = s.modes || {};
  $('#adm').innerHTML =
    `<div class="tiles">${t(userN(us), '利用者') + t(s.new7, 'この7日で増えた') + t(s.today, '24時間で書いた人') + t(s.week, '7日で書いた人') + t(s.streak7, '7日続けて書いた人') + t(s.best + '日', 'いちばん多く書いた日数') + t(s.pages, 'ノートの日記') + (s.letters != null ? t(s.letters, '手紙') : '') + t(s.lmnotes, 'みんなの日記') + t(s.reactions, 'リアクション') + t((m.pair || 0) + (m.group || 0) + ' / ' + (m.random || 0), '使用中のノート（友だち / 知らない人）')}</div>`;
}
async function admLog() {
  const L = await rpc('admin_log_list', { p_limit: 200 });
  if (view !== 'admin' || admSec !== 'log') return;
  $('#adm').innerHTML =
    `<div class="grp">${L.map(x => `<div class="ai"><div class="h"><b>${esc(ACT_L[x.action] || x.action)}</b><span style="color:var(--sub);font-size:13px">${x.by ? esc(x.by) + '・' : ''}${dt(Date.parse(x.at))}</span></div>${x.user || x.diary || x.detail ? `<span style="color:var(--sub)">${[x.user && esc(x.user) + 'さん', x.diary && 'ノート ' + esc(x.diary), x.detail && esc(x.detail)].filter(Boolean).join('・')}</span>` : ''}</div>`).join('') || '<p class="empty">まだ記録はありません。</p>'}</div>`;
}
async function admNews() {
  $('#adm').innerHTML =
    `<div class="card"><input type="text" id="anT" maxlength="60" placeholder="見出し" aria-label="見出し"><textarea class="ta" id="anB" maxlength="1000" placeholder="詳しく" aria-label="本文" style="min-height:120px"></textarea><button class="btn" id="anP">お知らせを出す</button><a class="linkbtn" href="#news" style="align-self:flex-start">これまでのお知らせ</a></div>`;
  $('#anP').onclick = e =>
    guardLite(async () => {
      const t = $('#anT').value.trim(),
        b = $('#anB').value.trim();
      if (!t || !b) throw '見出しと本文を書いてください';
      if (!(await ask('<b>お知らせを出しますか？</b>みんなに表示されます。', '出す'))) return;
      await rpc('admin_announce', { p_title: t, p_body: b });
      $('#anT').value = '';
      $('#anB').value = '';
      tell('お知らせを出しました');
    }, e.currentTarget);
}
async function admPois() {
  $('#adm').innerHTML =
    `<div class="card"><div class="joinrow"><input type="search" id="poQ" placeholder="名前" aria-label="名前"><button class="btn sml" id="poS">探す</button></div><div class="row" style="gap:8px"><button class="btn sub" id="poAdd" style="flex:1">地図に足す</button></div></div><div class="grp" id="poL"></div>`;
  const find = async () => {
    const t = $('#poQ').value.trim();
    if (!t) return;
    const r = await rpc('admin_poi_find', { p_q: t });
    $('#poL').innerHTML =
      r
        .map(
          x =>
            `<div class="ai"><div class="h"><b>${esc(x.name)}</b><span class="pill">${{ station: '駅', univ: '大学', spot: '名所' }[x.kind] || esc(x.kind)}</span></div><div class="row"><button data-pd="${esc(x.id)}" data-pn="${esc(x.name)}" style="color:var(--act)">地図から消す</button></div></div>`
        )
        .join('') || '<p class="empty">地図にはありません。「地図に足す」で足せます。</p>';
    app.querySelectorAll('[data-pd]').forEach(
      b =>
        (b.onclick = async () => {
          if (
            await ask(`<b>${esc(b.dataset.pn)} を地図から消しますか？</b>書かれた日記は消えません。`, '消す', {
              red: true
            })
          ) {
            try {
              await rpc('admin_poi_del', { p_id: b.dataset.pd });
              poiEls = null;
              ls.set('poi', null);
              tell('消しました');
              find();
            } catch (e) {
              tell(errText(e, 'できませんでした'));
            }
          }
        })
    );
  };
  $('#poS').onclick = e => guardLite(find, e.currentTarget);
  $('#poAdd').onclick = e =>
    guardLite(async () => {
      const t = $('#poQ').value.trim();
      if (!t) throw '名前を入力してください';
      const c = await choosePlace(t);
      if (!c) return;
      const kind = /駅$/.test(t) ? 'station' : /大学/.test(t) ? 'univ' : 'spot';
      if (!(await ask(`<b>「${esc(t)}」を地図に足しますか？</b>選んだ場所に印が出ます。`, '足す'))) return;
      await rpc('admin_poi_add', { p_name: t, p_lat: c.lat, p_lng: c.lng, p_kind: kind });
      poiEls = null;
      ls.set('poi', null);
      tell('地図に足しました');
      find();
    }, e.currentTarget);
}
async function admMaint() {
  const r = await maintRow();
  const v = r.data?.value || {};
  if (view !== 'admin' || admSec !== 'maint') return;
  $('#adm').innerHTML =
    `<div class="card"><p>${v.on ? '<b>今はメンテナンス中です。</b>管理人以外は使えません。' : 'オンにすると、管理人以外の画面に下の文が出て使えなくなります。'}</p><textarea class="ta" id="mtM" maxlength="200" style="min-height:80px" aria-label="表示する文">${esc(v.msg || 'ただいま調整中です。しばらくしてからひらいてください。')}</textarea><button class="btn ${v.on ? 'sub' : ''}" id="mtB">${v.on ? 'メンテナンスを終える' : 'メンテナンス中にする'}</button></div>`;
  $('#mtB').onclick = async () => {
    if (!v.on && !(await ask('<b>メンテナンス中にしますか？</b>管理人以外は使えなくなります。', 'する', { red: true })))
      return;
    admAct(
      () => rpc('admin_set_maintenance', { p_on: !v.on, p_msg: $('#mtM').value.trim() }),
      v.on ? 'メンテナンスを終えました' : 'メンテナンス中にしました'
    );
  };
}
async function admTest() {
  $('#adm').innerHTML = testCard().replace('<div class="sec">テストモード</div>', '');
  bindTest(admAct);
}
async function admExport() {
  $('#adm').innerHTML =
    `<div class="card"><p>利用者・ノート・通報などの記録を1つのファイルにします。手紙とノートの本文、写真は入りません。</p><button class="btn" id="exB">書き出す</button></div>`;
  $('#exB').onclick = e =>
    guardLite(async () => {
      const d = await rpc('admin_export');
      const name = `duari-${new Date().toISOString().slice(0, 10)}.json`;
      const file = new File([JSON.stringify(d, null, 1)], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: name });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      tell('書き出しました');
    }, e.currentTarget);
}
