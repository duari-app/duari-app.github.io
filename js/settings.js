// 設定の画面：通知、プライバシー、データ、アカウント

async function askDelete() {
  return (
    (await ask(
      '<b>アカウントを消しますか？</b>デイリーレター、みんなの日記、友だち、写真、ひとこと紹介、ペンネームは消えます。ノートに書いた日記は、写真を外して「退会した人」の名前で残ります。グループからは抜け、ふたりや知らない人とのノートは終わります。通報に関わる記録は1年残ります。',
      '次へ',
      { red: true }
    )) &&
    (await ask(
      '<b>本当に消しますか？</b>元には戻せません。同じメールアドレスで、新しく登録し直すことはできます。',
      '消す',
      { red: true }
    ))
  );
}
async function doDelete() {
  await rpc('delete_my_account');
  await Promise.race([pushOff(), wait(4000)]);
  await explain('<b>アカウントを消しました</b>今までありがとうございました。');
  try {
    Object.keys(localStorage)
      .filter(k => k.startsWith('duari:'))
      .forEach(k => localStorage.removeItem(k));
    // 物語と使い方は、もう見た人なので、消したあとに流さない（2027-01-01 ユーザー「アカウント消したのに物語来るのもおかしい」）。登録の画面へもどる
    ls.set('stSeen', 1);
    ls.set('tourSeen', 1);
  } catch (e) {}
  await forgetPhotos();
  try {
    await sb.auth.signOut();
  } catch (e) {}
  location.replace(location.pathname);
}
// 文字の並びではなく、大きいアイコンのタイルで見せる（2026-12-22 ユーザー「文字が多い。アイコンを出せ」）
const SI = (d, n = 34) =>
  `<svg viewBox="0 0 24 24" width="${n}" height="${n}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const SD = {
  book: '<path d="M4 4.5h6a2 2 0 0 1 2 2V20a1.6 1.6 0 0 0-1.6-1.6H4z"/><path d="M20 4.5h-6a2 2 0 0 0-2 2V20a1.6 1.6 0 0 1 1.6-1.6H20z"/>',
  shield: '<path d="M12 2.8 4.5 5.6v5.6c0 4.6 3.1 8.4 7.5 10 4.4-1.6 7.5-5.4 7.5-10V5.6z"/>',
  out: '<path d="M10 3.5H5v17h5M15.5 7.5 20 12l-4.5 4.5M20 12H9.5"/>',
  pen: '<path d="M15.2 4.3a2.6 2.6 0 0 1 3.7 0l.8.8a2.6 2.6 0 0 1 0 3.7L9.2 19.3 4 20.5l1.2-5.2z"/>',
  mail: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/>'
};
// 設定は1行1項目。見出しで分けて、押したら動くものだけを置く（2026-12-24 ユーザー「設定の項目があまりにも少なすぎる」）
Object.assign(SD, {
  ring: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.500l1.500 1.700h-15z"/><path d="M10 20.800a2.200 2.200 0 0 0 4 0"/>',
  lock: '<rect x="5" y="10.500" width="14" height="10" rx="2.500"/><path d="M8 10.500V8a4 4 0 0 1 8 0v2.500"/>',
  snd: '<path d="M4 9.500h3.500L12 5.500v13l-4.500-4H4z"/><path d="M15.500 9.200a4 4 0 0 1 0 5.600M18 6.700a7.500 7.500 0 0 1 0 10.600"/>',
  box: '<path d="M4 8h16v10.500a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 8l2-4.500h12L20 8M12 11.500v5.500M9.500 14.700 12 17.200l2.500-2.500"/>',
  say: '<path d="M5.500 4.500h13a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H12l-4.500 4v-4h-2a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z"/>',
  info: '<circle cx="12" cy="12" r="8.800"/><path d="M12 11v5.500M12 7.500v.1"/>',
  mag: '<circle cx="10.500" cy="10.500" r="6.500"/><path d="m15.500 15.500 5 5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1"/>',
  ppl: '<circle cx="9" cy="8.500" r="3.200"/><path d="M3 19c.6-3.500 3-5.300 6-5.300s5.400 1.800 6 5.300M15.500 5.600a3.200 3.200 0 0 1 0 5.800M17.500 14.300c1.900.7 3.100 2.300 3.500 4.700"/>',
  chk: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  key: '<circle cx="8" cy="15.500" r="4"/><path d="m11 12.500 8.500-8.500M16 7.500l2.800 2.800"/>'
});
const sRow = (ic, t, o = {}) => {
  const i = `${ic ? SI(ic, 24) : ''}<b>${t}</b>`,
    at = `${o.id ? ` id="${o.id}"` : ''}${o.k ? ` data-k="${o.k}"` : ''}`;
  if ('on' in o)
    return `<button class="srw" role="switch" aria-checked="${!!o.on}"${at}>${i}<i class="tgl"></i></button>`;
  const e = `<span class="sv">${o.v || ''}</span>${IC.chev}`;
  return o.href
    ? `<a class="srw" href="${o.href}"${at}>${i}${e}</a>`
    : `<button class="srw${o.red ? ' red' : ''}"${at}>${i}${o.red || o.bare ? '' : e}</button>`;
};
const sNav = (t, back) =>
  `<div class="nav"><a class="nbtn l" href="${back}" aria-label="戻る">${IC.back}</a><span class="t">${t}</span><span class="nbtn"></span></div>`;
const MAILTO = 'duari.app@gmail.com';
// 意見のメール。Duariからの案内文と空欄を先に入れておき、【 】の下をうめるだけで送れるようにする
const sayMail = () => {
  const dev = IS_IOS ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android' : 'パソコン',
    how = NATIVE ? 'アプリ' : STANDALONE ? 'ホーム画面から' : 'ブラウザから';
  const body = [
    'いつもDuariを使っていただき、ありがとうございます。',
    'このメールで、Duariへのご意見を送れます。',
    '',
    '【 】の下に書いて、このまま送ってください。',
    'わかる所だけでかまいません。',
    '',
    '【どの画面についてですか】',
    '',
    '',
    '【ご意見の内容】',
    '',
    '',
    '【ご要望】',
    '',
    '',
    '【お名前（ペンネーム）】',
    myProf().name || '',
    '',
    '【ご利用の端末】',
    `${dev}（${how}）`,
    '',
    'いただいたご意見は、',
    'これからのDuariづくりに役立てます。',
    '',
    'Duari 運営'
  ].join('\r\n');
  return `mailto:${MAILTO}?subject=${encodeURIComponent('Duariへのご意見')}&body=${encodeURIComponent(body)}`;
};
const sndOn = () => !!ls.get('snd', 1);
function openSettings() {
  view = 'settings';
  stopSubs();
  app.innerHTML = `${sNav('設定', '#me')}
   <div class="grp"><a class="srw me" href="#account" aria-label="アカウント">${av(me, null, '')}<span class="nm"><b>${esc(myProf().name || '')}</b><small id="sId">${(ids[me] ?? myOld().id) ? '@' + esc(ids[me] ?? myOld().id) : ''}</small></span>${IC.chev}</a></div>
   <div class="sec">設定</div><div class="grp">${sRow(SD.ring, '通知', { href: '#set-push', v: pushIsOn() ? 'オン' : 'オフ' })}${sRow(SD.lock, 'プライバシー', { href: '#set-privacy' })}${sRow(SD.snd, '音', { id: 'sSnd', on: sndOn() })}${sRow(SD.box, 'データ', { href: '#set-data' })}</div>
   <div class="sec">Duariについて</div><div class="grp">${sRow(SD.book, '説明書', { href: 'guide.html' })}${sRow(SD.say, '意見を送る', { id: 'sSay' })}${sRow(SD.info, 'このアプリについて', { href: '#set-about' })}${isOwner ? sRow(SD.shield, '管理人', { href: '#admin' }) : ''}</div>`;
  // メールのアプリを使っていない人もいるので、アドレスをコピーする道も出す（2026-12-27 点検83）
  $('#sSay').onclick = () =>
    sheet([
      { hint: `ご意見は ${MAILTO} へのメールで受け付けています` },
      { label: 'メールで送る', go: () => (location.href = sayMail()) },
      {
        label: 'アドレスをコピー',
        go: async () => {
          try {
            await navigator.clipboard.writeText(MAILTO);
            tell('アドレスをコピーしました');
          } catch (e) {
            tell(MAILTO);
          }
        }
      }
    ]);
  $('#sSnd').onclick = e => {
    const v = !sndOn();
    ls.set('snd', v ? 1 : 0);
    e.currentTarget.setAttribute('aria-checked', v);
    if (v) sfxPatan();
  };
  if (!(me in ids))
    getIds([me]).then(() => {
      const e = $('#sId');
      if (e && ids[me]) e.textContent = '@' + ids[me];
    });
  tabs('me');
}
// 通知：全体のスイッチと、種類ごとのスイッチ。切った種類だけをサーバーに覚える
const PUSH_KINDS = [
  [
    'デイリーレター',
    [
      ['remind', '書き忘れ（20時）'],
      ['open', '開封（21時）'],
      ['comment', 'コメント']
    ]
  ],
  [
    'その他',
    [
      ['note', 'ノート'],
      ['friend', '友だち'],
      ['news', 'お知らせ']
    ]
  ]
];
function openSetPush() {
  view = 'set-push';
  stopSubs();
  let off = null;
  const no = PUSH_OK ? '' : IS_IOS && !STANDALONE ? 'ホーム画面のDuariからオンにできます' : 'この端末では使えません';
  app.innerHTML = `${sNav('通知', '#settings')}<div class="grp">${sRow(SD.ring, '通知', { id: 'bPush2', on: pushIsOn() })}</div><div id="pk"></div>`;
  tabs('me');
  const draw = () => {
    const o = $('#pk');
    if (!o || view !== 'set-push' || !off) return;
    o.innerHTML = PUSH_KINDS.map(
      ([t, L]) =>
        `<div class="sec">${t}</div><div class="grp">${L.map(([k, n]) => sRow('', n, { k, on: !off.includes(k) })).join('')}</div>`
    ).join('');
    dim();
    o.querySelectorAll('[data-k]').forEach(
      b =>
        (b.onclick = () => {
          const k = b.dataset.k,
            was = off.includes(k);
          const set = x => {
            off = x ? [...off.filter(y => y !== k), k] : off.filter(y => y !== k);
            b.setAttribute('aria-checked', !x);
          };
          set(!was);
          guardLite(async () => {
            try {
              await rpc('save_push_prefs', { p_off: off });
            } catch (e) {
              set(was);
              throw e;
            }
          }, b);
        })
    );
  };
  const dim = () => {
    const on = pushIsOn(),
      o = $('#pk');
    if (!o) return;
    o.classList.toggle('dim', !on);
    o.inert = !on;
  };
  $('#bPush2').onclick = e => {
    const b = e.currentTarget;
    if (no) {
      tell(no);
      return;
    }
    const was = pushIsOn(),
      set = v => b.setAttribute('aria-checked', v);
    set(!was);
    guardLite(async () => {
      if (was) await pushOff();
      else await pushSave(true);
    }, b).then(() => {
      set(pushIsOn());
      dim();
    });
  };
  const ld = () =>
    rpc('my_push_prefs')
      .then(x => {
        off = x || [];
        draw();
      })
      .catch(() => {
        const o = $('#pk');
        if (o && view === 'set-push') {
          o.innerHTML = RETRY;
          retry(o, ld);
        }
      });
  ld();
}
// プライバシー：制限した人・ブロックした人を見て、ここで戻せる
async function openSetPrivacy() {
  view = 'set-privacy';
  stopSubs();
  app.innerHTML = `${sNav('プライバシー', '#settings')}<div id="pv">${LOAD}</div>`;
  tabs('me');
  let L = null,
    to = null; // アカウントが公開か。can は公開を選べるか（18歳から）
  try {
    [L, to] = await Promise.all([rpc('my_privacy'), rpc('my_letter_to').catch(() => null)]);
    L = L || [];
  } catch (e) {}
  const opt = (v, n) =>
    `<button class="srw" role="radio" aria-checked="${to.open === v}" data-to="${v ? 1 : ''}"><b>${n}${keyB(!v)}</b>${SI('<path d="m5 12.500 4.500 4.500L19 7.500"/>', 22)}</button>`;
  const toNote = () =>
    to.open
      ? 'プロフィールと手紙の文を、友だちの友だち（18歳以上）も見られます。手紙を読めるのは、その日に書いた人だけです。手紙の写真とコメントは、友だちだけが見られます。公開のあいだの手紙は、次の日からもプロフィールの本に残ります。'
      : '手紙は、友だちだけが見られます。アイコンの写真は友だちの友だちと同じノートの人も、ひとこと紹介は同じノートの人も見られます。';
  const draw = () => {
    const o = $('#pv');
    if (!o || view !== 'set-privacy') return;
    if (!L) {
      o.innerHTML = RETRY;
      retry(o, openSetPrivacy);
      return;
    }
    const sec = (t, k, l, none) => {
      const R = L.filter(x => x.kind === k);
      return `<div class="sec">${t}</div><div class="grp">${R.length ? R.map(x => `<div class="srw ppl"><span class="av" style="--c:${COLORS[hue(x.id) % COLORS.length]}">${esc(ch1(x.name))}</span><b>${esc(x.name)}</b><button class="btn sml sub" data-un="${k}" data-u="${esc(x.id)}" aria-label="${esc(x.name)}さんの${l}">${l}</button></div>`).join('') : `<p class="snone">${none}</p>`}</div>`;
    };
    o.innerHTML =
      (to?.can && !NATIVE
        ? `<div class="sec">アカウント</div><div class="grp pvo" role="radiogroup" aria-label="アカウント">${opt(false, '非公開')}${opt(true, '公開')}</div><p class="snote" id="pvN">${toNote()}</p>`
        : '') +
      sec('手紙を見せない人', 'restrict', '制限をやめる', 'いません') +
      sec('ブロックした人', 'block', '解除する', 'いません') +
      `<div class="sec">招待リンク</div><div class="grp">${sRow('', 'リンクを作り直す', { id: 'pvL', bare: 1 })}</div>`;
    o.querySelectorAll('[data-to]').forEach(
      b =>
        (b.onclick = async () => {
          const v = !!b.dataset.to;
          if (v === to.open) return;
          if (
            v &&
            !(await ask(
              '<b>アカウントを公開にしますか？</b>プロフィールと、これから書く手紙の文を、友だちの友だち（18歳以上）も見られるようになります。手紙の写真とコメントは、友だちだけが見られます。手紙は、次の日からもプロフィールの本に残ります。',
              '公開にする'
            ))
          )
            return;
          guardLite(async () => {
            await rpc('set_letter_to', { p_open: v });
            to.open = v;
            homeC = null;
            o.querySelectorAll('[data-to]').forEach(x => x.setAttribute('aria-checked', !!x.dataset.to === v));
            $('#pvN').textContent = toNote();
          }, b);
        })
    );
    $('#pvL').onclick = async () => {
      if (
        !(await ask(
          '<b>リンクを作り直しますか？</b>前に送ったリンクは、使えなくなります。友だちはそのままです。',
          '作り直す'
        ))
      )
        return;
      guardLite(async () => {
        await loadLink(true);
        tell('作り直しました');
      });
    };
    o.querySelectorAll('[data-un]').forEach(
      b =>
        (b.onclick = async () => {
          const u = b.dataset.u,
            x = L.find(y => y.id === u),
            bl = b.dataset.un === 'block';
          if (
            !(await ask(
              bl
                ? `<b>${esc(x.name)}さんのブロックを解除しますか？</b>友だちに戻るには、もう一度リクエストを送ってください。`
                : `<b>${esc(x.name)}さんに手紙を見せますか？</b>相手には伝わりません。`,
              bl ? '解除する' : '見せる'
            ))
          )
            return;
          guardLite(async () => {
            if (bl) {
              await rpc('unblock_person', { p_user: u });
              blocks = blocks.filter(y => y !== u);
            } else await rpc('restrict_user', { p_user: u, p_on: false });
            homeC = null;
            L = L.filter(y => y !== x);
            hush(bl ? '解除しました' : '制限をやめました');
            draw();
          }, b);
        })
    );
  };
  draw();
}
// データ：自分の手紙を文字のファイルで取っておく／端末にためた写真（sw.js）を消す
async function openSetData() {
  view = 'set-data';
  stopSubs();
  app.innerHTML = `${sNav('データ', '#settings')}<div class="grp">${sRow(SD.mail, '手紙を書き出す', { id: 'dOut' })}${sRow(SD.box, '写真のキャッシュを消す', { id: 'dClr' })}</div>`;
  tabs('me');
  const val = (id, t) => {
    const e = $(id + ' .sv');
    if (e) e.textContent = t;
  };
  const cnt = async () => {
    let n = 0;
    try {
      if (await caches.has('duari-photos')) n = (await (await caches.open('duari-photos')).keys()).length;
    } catch (e) {}
    val('#dClr', n + '枚');
    return n;
  };
  // 共有の画面は押した直後でないと開けないので、先に読んでおく
  let P = null;
  const load = async () => {
    P = await myLetters();
    val('#dOut', P.length + '通');
  };
  $('#dOut').onclick = e => {
    const b = e.currentTarget;
    guardLite(async () => {
      if (!P) await load();
      if (!P.length) throw 'まだ手紙がありません';
      const t = [...P]
        .sort((x, y) => (String(x.day) < String(y.day) ? -1 : 1))
        .map(
          x =>
            `${String(x.day).replace(/-/g, '/')}\n${x.bits ? x.bits.map(b => `${b.at} ${b.t}${b.p ? '（写真あり）' : ''}`).join('\n') : (x.body || '') + (x.photo ? '\n（写真あり）' : '')}`
        )
        .join('\n\n');
      const f = new File(['\ufeff' + t + '\n'], `duari-${ymd()}.txt`, { type: 'text/plain' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        try {
          await navigator.share({ files: [f] });
          return;
        } catch (x) {
          if (x && x.name === 'AbortError') return;
        }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(f);
      a.download = f.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
    }, b);
  };
  $('#dClr').onclick = async () => {
    if (!(await cnt())) {
      tell('キャッシュはありません');
      return;
    }
    if (
      !(await ask(
        '<b>写真のキャッシュを消しますか？</b>この端末の空き容量が増えます。写真そのものは消えません。',
        '消す'
      ))
    )
      return;
    await forgetPhotos();
    await cnt();
    hush('消しました');
  };
  cnt();
  load().catch(() => {});
}
function openSetAbout() {
  view = 'set-about';
  stopSubs();
  const v = +(document.querySelector('script[src*="app.js?v="]')?.src.split('v=')[1] || 0),
    d = v ? new Date(v * 1000) : null;
  const c = (n, w, u) =>
    `<a class="srw" href="${u}" target="_blank" rel="noopener"><b>${n}</b><span class="sv">${w}</span>${IC.chev}</a>`;
  app.innerHTML = `${sNav('このアプリについて', '#settings')}<div class="abt"><img src="${LOGO_IMG}" alt=""><b>Duari</b>${d ? `<small>${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 更新</small>` : ''}</div>
   <div class="sec">使っている地図と技術</div><div class="grp">${c('OpenStreetMap', '地図', 'https://www.openstreetmap.org/copyright')}${c('Wikidata', '駅と名所', 'https://www.wikidata.org/')}${c('OpenFreeMap', '地図の絵', 'https://openfreemap.org/')}${c('Terrain Tiles', '山の高さ', 'https://registry.opendata.aws/terrain-tiles/')}${c('Leaflet', '地図の表示', 'https://leafletjs.com/')}${c('three.js', '3Dの動き', 'https://threejs.org/')}${c('BudouX', '文章の改行', 'https://github.com/google/budoux')}</div><div class="sec">誰が読めるか</div><div class="card abtx"><p>ノートの日記は、そのノートのメンバーが読めます。デイリーレターは、その日に自分も書いた友だちが21時から読めます。${NATIVE ? '' : 'アカウントを公開にした人の手紙の文は、友だちの友だち（18歳以上）も、その日に自分も書いていれば読めます。'}みんなの日記は、Duariを使っている人みんなが、どこからでも読めます。</p><p>管理人が読めるのは、通報されたもの、みんなの日記、プロフィールです。ノートのページが通報されると、前後4ページずつの文も読めます。通報がなくても、ノートの名前とメンバー、書いた日時などの記録は見られます。</p><p>故障を直すとき、法律で必要なとき、命や体に関わる急ぎのときは、ほかの文や写真も見ることがあります。</p></div><div class="sec">規約</div><div class="grp">${sRow('', '利用規約', { href: 'terms.html' })}${sRow('', 'プライバシーポリシー', { href: 'privacy.html' })}</div>`;
  tabs('me');
}
function openAccount() {
  view = 'account';
  stopSubs();
  const draw = () => {
    if (view !== 'account') return;
    const p = myProf(),
      mail = user?.email || '',
      has = !!(p.photo && src(p.photo));
    app.innerHTML = `<div class="nav"><a class="nbtn l" href="#settings" aria-label="戻る">${IC.back}</a><span class="t">アカウント</span><span class="nbtn"></span></div>
    <div class="prof"><button class="wrap" id="pick" aria-label="${has ? '写真を変える' : '写真を選ぶ'}" style="border:0;background:none;padding:0">${av(me, null, 'xl')}<span class="cam">${IC.cam}</span></button></div>
    <div class="grp">${sRow('', 'ペンネーム', { id: 'aNm', v: esc(p.name || '') })}${sRow('', 'ユーザーID', { id: 'aId', v: ids[me] ? '@' + esc(ids[me]) : me in ids ? '決める' : '' })}${sRow('', 'ひとこと紹介', { id: 'aBio', v: bios[me] ? esc(bios[me]) : me in bios ? '書く' : '' })}</div>
    <div class="grp">${mail ? sRow('', 'メール', { id: 'bEm', v: esc(mail) }) : ''}${sRow('', 'パスワードを変更', { id: 'bPw' })}${isOwner ? '' : sRow('', noAdminYet ? '管理人になる' : '管理人の招待を受けた人', { id: 'bAdm' })}</div>
    <div class="grp">${sRow('', 'ログアウト', { id: 'bOut', bare: 1 })}${isOwner ? '' : sRow('', 'アカウントを消す', { id: 'bDel', red: 1 })}</div>`;
    const pick = () =>
      guardLite(async () => {
        try {
          const x = await pickAvatar();
          if (!x) return;
          await saveMe({ photo: x });
          hush('写真を変えました');
          draw();
        } catch (e) {
          draw();
          throw e;
        }
      });
    $('#pick').onclick = () =>
      has
        ? sheet([
            { label: '写真を変える', go: pick },
            {
              label: '写真を外す',
              red: true,
              go: () =>
                guardLite(async () => {
                  await saveMe({ photo: null });
                  hush('写真を外しました');
                  draw();
                })
            }
          ])
        : pick();
    $('#aNm').onclick = () =>
      askPage('ペンネーム', {
        foot: 'ノートの相手と、みんなの日記で見えます。',
        opts: `<input type="text" id="pnE" maxlength="16" autocomplete="off" autocorrect="off" enterkeyhint="done" placeholder="例：そら" aria-label="ペンネーム" value="${esc(myProf().name || '')}">`,
        save: async () => {
          const v = $('#pnE').value.trim().slice(0, 16),
            w = v ? badName(v) : 'ペンネームを入力してください';
          if (w) throw w;
          await saveMe({ name: v });
          hush('ペンネームを変えました');
          draw();
        }
      });
    $('#aId').onclick = () => editId(draw);
    $('#aBio').onclick = () => editBio(draw);
    $('#bEm') &&
      ($('#bEm').onclick = () =>
        guardLite(async () => {
          if (await newMail()) draw();
        }));
    $('#bPw').onclick = () =>
      guardLite(async () => {
        if (await changePw()) tell('パスワードを変更しました');
      });
    $('#bOut').onclick = async () => {
      if (
        !(await ask(
          `<b>ログアウトしますか？</b>${hasDraft() ? '書きかけの文は消えます。' : '別のアカウントでログインすることもできます。'}`,
          'ログアウト',
          { red: true }
        ))
      )
        return;
      ls.set('hadAcct', 1);
      await Promise.race([leaveDev(), wait(4000)]);
      await forgetPhotos();
      try {
        await sb.auth.signOut({ scope: 'local' }); // この端末だけ。何も書かないと、同じ人のほかの端末までログアウトする
      } catch (e) {}
      location.replace(location.pathname);
    };
    // 自分でアカウントを消す（2026-12-22 ユーザー「1 日記は残す」）：ノートの日記は「退会した人」の名前で残り、ほかは消える
    $('#bDel') &&
      ($('#bDel').onclick = async () => {
        if (await askDelete()) guardLite(doDelete);
      });
    $('#bAdm') &&
      ($('#bAdm').onclick = async () => {
        const L = noAdminYet ? '管理人の合言葉' : '管理人の招待の合言葉';
        let v = '';
        if (
          !(await ask(
            `<b>${L}</b>管理人になると、通報されたページを読んだり、利用を止めたりできるようになります。`,
            '管理人になる',
            {
              opts: `<input type="text" id="adS" autocomplete="off" autocapitalize="characters" placeholder="${L}" aria-label="${L}">`,
              check: () => {
                v = $('#adS').value.trim();
                if (!v) tell('合言葉を入力してください');
                return !!v;
              }
            }
          ))
        )
          return;
        guardLite(async () => {
          await rpc('claim_admin', { p_secret: v });
          isOwner = true;
          approved = true;
          noAdminYet = false;
          try {
            await loadAdmins();
          } catch (_) {}
          hush('管理人になりました');
          location.hash = 'admin';
        });
      });
  };
  draw();
  tabs('me');
  Promise.all([getIds([me], true), getBio(me, true)]).then(draw);
}
