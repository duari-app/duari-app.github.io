// はじめての人：アカウント、同意、年齢、ペンネームとID、前のアドレスの案内

// 年齢の確認（2026-12-22 ユーザー「18歳以上だけにする」「アカウントごと」）：知らない人とつながる前に生まれた年と月を一度だけ聞き、18歳未満は使えない。答えはアカウントに残り、あとから変えられない
// 規約とポリシーにも、自分でチェックを入れてもらう（2026-12-24 ユーザー「ちゃんとチェックさせた方がいい」）
const TERMS_C =
  '<label class="gck"><input type="checkbox" id="gTm"><span><a href="terms.html">利用規約</a>と<a href="privacy.html">プライバシーポリシー</a>に同意します</span></label>';
// 書いた文を機械で確かめることへの同意。規約とは別に、自分でチェックを入れてもらう（2026-12-24 ユーザー決定「2つとも直す」）
// くわしい中身はポリシー第5条に任せ、画面は短くする。何に同意するか（確かめる・記録する）は、ここに残す
const WORDS_C =
  '<label class="gck"><input type="checkbox" id="gCk"><span>書いた文を機械で確かめ、危ない文を止めた回数を記録することに同意します（<a href="privacy.html#a5">くわしく</a>）</span></label>';
// 18歳未満の年と月をえらんだときだけ、保護者の同意のらんを出す（2026-12-24）
const PAR_C =
  '<label class="gck" id="gParL" hidden><input type="checkbox" id="gPar"><span>保護者の同意をもらっています</span></label>';
const ageOf = (y, m) => {
  const t = new Date(Date.now() + 9 * 36e5);
  return t.getUTCFullYear() - y - (t.getUTCMonth() + 1 < m ? 1 : 0);
};
document.addEventListener('change', e => {
  if (e.target.id !== 'byY' && e.target.id !== 'byM') return;
  const l = $('#gParL');
  if (l) l.hidden = !($('#byY').value && $('#byM').value && ageOf(+$('#byY').value, +$('#byM').value) < 18);
});
const agreeW = async () => {
  const r = await sb.rpc('agree_watch');
  return r.error?.code === 'PGRST202' ? sb.rpc('agree_words') : r;
}; // SQL を入れる前は、前の同意だけ
function agreeVal() {
  if (!$('#gTm').checked || !$('#gCk').checked) throw '同意のらんに、2つともチェックを入れてください';
}
const birthSel = () => {
  const now = new Date().getFullYear();
  return `<div class="bys"><select id="byY" aria-label="生まれた年"><option value="">生まれた年</option>${Array.from(
    { length: 91 },
    (_, i) => now - 5 - i
  )
    .map(y => `<option value="${y}">${y}年</option>`)
    .join(
      ''
    )}</select><select id="byM" aria-label="生まれた月"><option value="">月</option>${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1}月</option>`).join('')}</select></div>`;
};
// 13歳から使える。日本の今の年と月で数える（サーバーの agree_terms と同じ）
function birthVal() {
  const y = +($('#byY')?.value || 0),
    m = +($('#byM')?.value || 0);
  if (!y || !m) throw '生まれた年と月を選んでください';
  const a = ageOf(y, m);
  if (a < 13) throw 'Duariは13歳から使えます';
  if (a < 18 && !$('#gPar')?.checked) throw '保護者の同意のらんに、チェックを入れてください';
  return { p_y: y, p_m: m };
}
// 前の置き場所（GitHub Pages）からひらいた人を、新しいアドレスへ案内する（2026-12-24 ユーザー「引越ししよう」）
// ホーム画面のアイコンからひらいた人は、アイコンも通知も前のアドレスのままなので、画面で知らせる。ブラウザの人はそのまま送る
const MOVED = CFG.movedTo && location.hostname === 'duari-app.github.io' ? CFG.movedTo : '';
function movedGate() {
  const el = document.createElement('div');
  el.id = 'gate';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'ひっこしました');
  el.innerHTML = `<div class="gw"><img class="gm" src="mark.png" alt=""><h1>ひっこしました</h1><p class="gl">新しいDuariをひらいて、${IS_IOS ? '共有ボタン' : 'メニュー'}から「ホーム画面に追加」。同じメールアドレスでログインすると、続きから使えます。</p><a class="btn" id="mGo" href="${esc(MOVED + location.hash)}" target="_blank" rel="noopener">新しいDuariをひらく</a><p class="gh gt">前のアイコンは、消してだいじょうぶです。</p></div>`;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('on'));
  // 新しいほうで通知をオンにしたとき、二重に届かないように、前のほうは止める
  $('#mGo').addEventListener(
    'click',
    async () => {
      await pushOff();
    },
    { once: true }
  );
}
// 前からの人にも、きまりへの同意と年齢を一度だけ聞く（2026-12-24 ユーザー「全部。管理人は通報分だけ読む」）
function termsGate(hasBirth) {
  return new Promise(res => {
    const el = document.createElement('div');
    el.id = 'gate';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', '利用規約');
    el.innerHTML = `<div class="gw"><img class="gm" src="mark.png" alt=""><h1>Duari</h1><p class="gl">利用規約が新しくなりました。</p>${hasBirth ? '' : birthSel() + PAR_C}${TERMS_C}${WORDS_C}<button class="btn" id="tGo">同意してつづける</button>${isOwner ? '' : '<button type="button" class="linkbtn gsw" id="tDel">アカウントを消す</button>'}</div>`;
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('on'));
    const busy = async (b, fn) => {
      b.disabled = true;
      try {
        await fn();
      } catch (e) {
        console.error(e);
        tell(errText(e), { el: b });
      }
      b.disabled = false;
    };
    $('#tGo').onclick = e =>
      busy(e.currentTarget, async () => {
        const bv = hasBirth ? {} : birthVal();
        agreeVal();
        await rpc('agree_terms', bv);
        // サーバーの直しがまだのときは、入ったあとにもう一度聞く
        const { error } = await agreeW();
        if (error && error.code !== 'PGRST202') throw NETERR;
        el.classList.remove('on');
        setTimeout(() => el.remove(), 350);
        res();
      });
    $('#tDel') &&
      ($('#tDel').onclick = e => {
        const b = e.currentTarget;
        busy(b, async () => {
          if (await askDelete()) await doDelete();
        });
      });
  });
}
async function ageGate() {
  let ok = await rpc('my_age_ok');
  if (ok === null || ok === undefined) {
    let b = ls.get('birth', null);
    if (!b || !b.y) {
      const opts = birthSel();
      if (
        !(await ask(
          '<b>知らない人とつながる前に</b>生まれた年と月を選んでください。知らない人とのノートは18歳からです。相手には見えません。あとから変えられないので、正しく選んでください。',
          'つぎへ',
          { opts }
        ))
      )
        return false;
      b = { y: +($('#byY')?.value || 0), m: +($('#byM')?.value || 0) };
      if (!b.y || !b.m) {
        await explain('生まれた年と月を選んでください。');
        return false;
      }
    }
    ok = await rpc('set_birth', { p_y: b.y, p_m: b.m });
    try {
      localStorage.removeItem('duari:birth');
    } catch (e) {}
  }
  if (!ok) {
    await explain(
      '<b>知らない人とのノートは、18歳からです</b>友だちとのノートとデイリーレターは、今までどおり使えます。'
    );
    return false;
  }
  return true;
}
// 知らない人とつながる前に、一度だけ出す注意（2026-12-24 ユーザー「はいお願いします」）
async function yamiNote() {
  if (ls.get('yami', 0)) return true;
  if (
    !(await ask(
      '<b>仕事のさそいは、禁止です</b>「かんたんに稼げる」は、闇バイトかもしれません。ほかのアプリへのさそいにも答えないで、通報してください。もう関わってしまったら、警察の #9110 へ。',
      'わかった'
    ))
  )
    return false;
  ls.set('yami', 1);
  return true;
}
// はじめての人：ペンネームとIDを決める
function openFirst() {
  view = 'first';
  stopSubs();
  let photo = null,
    idV = null;
  const draw = () => {
    const n0 = $('#pn')?.value || '';
    app.innerHTML = `<div class="nav"></div><h1 class="big">ようこそ</h1><p class="lead">はじめに、ペンネームとIDを決めましょう。</p>${IOS_BROWSER && !guest && !FL.test(ls.get('after', '')) ? '<div class="warn"><b>先にホーム画面に追加するのがおすすめです</b>共有ボタン →「ホーム画面に追加」で置いて、そちらから始めてください。</div>' : ''}
     <div class="prof">${approved ? `<button class="wrap" id="pick" aria-label="${photo ? '写真を変える' : '写真を選ぶ'}" style="border:0;background:none;padding:0">` : '<div class="wrap">'}${photo && src(photo) ? `<img class="av xl" src="${esc(src(photo))}" alt="">` : `<span class="av xl" style="--c:${COLORS[hue(me) % COLORS.length]}">${esc(ch1(n0) || '？')}</span>`}${approved ? `<span class="cam">${IC.cam}</span></button>` : '</div>'}</div>
     <div class="card"><h3>ペンネーム</h3><input type="text" id="pn" maxlength="16" placeholder="例：なべ" aria-label="ペンネーム" value="${esc(n0)}"><p>本名でなくて大丈夫。</p></div>
     <div class="card"><h3>ユーザーID</h3>${idField('uidA', idV ?? ids[me] ?? '')}<p>友だちが、このIDであなたをさがせます。</p></div>
     <button class="btn" id="save">はじめる</button>`;
    $('#uidA').addEventListener('input', () => {
      idV = $('#uidA').value;
    });
    $('#pn').oninput = () => {
      const v = document.querySelector('.prof span.av.xl');
      if (v) v.textContent = ch1($('#pn').value.trim()) || '？';
    };
    const pick = () =>
      guardLite(async () => {
        try {
          const p = await pickAvatar();
          if (p) {
            photo = p;
            draw();
          }
        } catch (e) {
          draw();
          throw e;
        }
      });
    // 招待される前の人は、まだ写真を置けない。選べないボタンは出さない（2026-12-24 総点検90）
    if (approved)
      $('#pick').onclick = () =>
        photo
          ? sheet([
              { label: '写真を変える', go: pick },
              {
                label: '写真を外す',
                red: true,
                go: () => {
                  photo = null;
                  draw();
                }
              }
            ])
          : pick();
    $('#save').onclick = e =>
      guardLite(async () => {
        const name = $('#pn').value.trim().slice(0, 16);
        if (!name) throw 'ペンネームを書いてください';
        const nid = normId($('#uidA').value);
        const w = badId(nid);
        if (w) throw w;
        await saveMe({ name, photo });
        await saveId(nid);
        if (!ls.get('tourSeen', 0)) {
          ls.set('intro', 1);
          ls.set('myname', name);
          if (FL.test(ls.get('after', ''))) {
            const a = ls.get('after', '');
            ls.set('after', '');
            location.hash = a;
            return;
          }
          startStory();
          return;
        }
        hush('保存しました');
        const back = ls.get('after', '');
        ls.set('after', '');
        location.hash = back || 'shelf';
      }, e.currentTarget);
  };
  draw();
  tabs('');
  if (!(me in ids))
    getIds([me]).then(() => {
      const t = $('#uidA');
      if (t && idV == null) t.value = ids[me] || '';
    });
}
const EM_RE = /^\S+@\S+\.\S+$/;
// 数字をまちがえても、メールを送り直さずに入れ直せる。check は、合っていれば何も返さず、ちがえばエラーを返す（2026-12-24 総点検88）
async function askCode(em, check, msg) {
  for (let say = ''; ;) {
    const ok = await ask(
      msg ||
        `<b>メールを送りました</b>${esc(em)} に届いた6けたの数字を入れてください。迷惑メールにも入っていないか見てください。`,
      'たしかめる',
      {
        say,
        check: () => {
          const n = $('#otp').value.replace(/\D/g, '').length;
          if (n < 6) tell('6けたの数字を入れてください');
          return n >= 6;
        },
        opts: '<input type="text" inputmode="numeric" autocomplete="one-time-code" id="otp" maxlength="10" placeholder="6けたの数字" aria-label="数字" style="width:100%;box-sizing:border-box;text-align:center;letter-spacing:.2em">'
      }
    );
    if (!ok) return false;
    const e = await check($('#otp').value.replace(/\D/g, ''));
    if (!e) return true;
    console.error(e);
    say = /fetch|network|load failed/i.test(e.message || '')
      ? 'つながりませんでした。もう一度どうぞ'
      : /rate|seconds|security purposes/i.test(e.message || '')
        ? '少し待ってからもう一度どうぞ'
        : '数字がちがうか、時間が切れました';
  }
}
function pwWeak(pw) {
  if (pw.length < 10) return 'パスワードは10文字以上にしてください';
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/\d/.test(pw) || !/[^A-Za-z0-9]/.test(pw))
    return 'パスワードは英小文字・英大文字・数字・記号（!や#など）をすべて入れてください';
  return '';
}
async function newPassword() {
  for (let say = ''; ;) {
    const ok = await ask('<b>新しいパスワード</b>英小文字・英大文字・数字・記号をまぜて10文字以上。', '決める', {
      say,
      check: () => {
        const w = pwWeak($('#npw').value);
        if (w) tell(w);
        return !w;
      },
      opts: '<input type="password" autocomplete="new-password" id="npw" placeholder="新しいパスワード" aria-label="新しいパスワード" style="width:100%;box-sizing:border-box">'
    });
    if (!ok) return false;
    const pw = $('#npw')?.value || '';
    let { error } = await sb.auth.updateUser({ password: pw });
    // しばらくログインし直していないときは、メールの数字で本人か確かめる
    if (error && error.code === 'reauthentication_needed') {
      const m = await sb.auth.reauthenticate();
      if (m.error) {
        error = m.error;
      } else {
        if (
          !(await askCode(user?.email || 'メール', async nonce => {
            ({ error } = await sb.auth.updateUser({ password: pw, nonce }));
            return error && /nonce|reauth|otp/i.test(error.code + ' ' + error.message) ? error : null;
          }))
        )
          return false;
      }
    }
    if (error) {
      console.error(error);
      say = error.code === 'same_password' ? '前と同じパスワードです' : '決められませんでした。もう一度どうぞ';
      continue;
    }
    return true;
  }
}
/* ---------- アカウントをつくるまで使えない（2026-12-20 ユーザー決定） ---------- */
// さそうリンク（2026-12-24）：#f-〜 をひらいた人に、だれからかを見せる。guest＝さそった人
const FL = /^f-[a-z0-9]{16}$/;
let guest = null;
async function guestPeek() {
  const h = location.hash.slice(1),
    c = FL.test(h) ? h : ls.get('after', '');
  if (!FL.test(c)) return;
  try {
    const x = await Promise.race([rpc('friend_link_peek', { p_code: c.slice(2) }), wait(4000)]);
    if (x && x.name) guest = x;
  } catch (e) {
    console.warn(e);
  }
}
function authGate(sess) {
  return new Promise(res => {
    const had = !!sess,
      by = !had && guest;
    let mode = !had && ls.get('hadAcct', 0) ? 'in' : 'new',
      em0 = '',
      okEm = '';
    const el = document.createElement('div');
    el.id = 'gate';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'アカウント');
    const done = async () => {
      const {
        data: { session: s }
      } = await sb.auth.getSession();
      if (!s || s.user?.is_anonymous) return false;
      el.classList.remove('on');
      setTimeout(() => el.remove(), 350);
      res(s);
      return true;
    };
    const err = (e, fb) => {
      console.error(e);
      const m = String(e?.message || e || '');
      return /rate|seconds|security purposes/i.test(m) ? '少し待ってからもう一度どうぞ' : fb;
    };
    const draw = () => {
      el.innerHTML = `<div class="gw"><img class="gm" src="mark.png" alt=""><h1>${by ? `${esc(by.name)}さんから` : 'Duari'}</h1>
       <p class="gl">${by ? (mode === 'new' ? '毎晩20時に、手紙をひらきあうアプリです。' : 'おかえりなさい。') : !had ? (mode === 'new' ? 'はじめに、アカウントをつくります。' : 'おかえりなさい。') : mode === 'new' ? 'いまの記録は、そのまま引き継がれます。' : 'ログインすると、そのアカウントの記録に切りかわります。'}</p>
       <input type="text" inputmode="email" autocomplete="${mode === 'new' ? 'email' : 'username'}" id="gEm" placeholder="メールアドレス" aria-label="メールアドレス" value="${esc(em0)}">
       <input type="password" autocomplete="${mode === 'new' ? 'new-password' : 'current-password'}" id="gPw" placeholder="パスワード" aria-label="パスワード">
       ${mode === 'new' ? '<p class="gh">英大文字・小文字・数字・記号で10文字以上</p>' + birthSel() + PAR_C + TERMS_C + WORDS_C + '<button class="btn" id="gGo">アカウントをつくる</button><button type="button" class="linkbtn gsw" data-m="in">アカウントがある人は、ログイン</button>' : '<button class="btn" id="gGo">ログイン</button><div class="glk"><button type="button" class="linkbtn" id="gCode">メールのコードでログイン</button><button type="button" class="linkbtn" id="gReset">パスワードを忘れた</button></div><button type="button" class="linkbtn gsw" data-m="new">はじめての人はこちら</button>'}
       ${IOS_BROWSER && !by ? '<p class="gn">先にホーム画面に追加して、そちらで始めるのがおすすめです（Safariとホーム画面は、ログインが別々です）。</p>' : ''}</div>`;
      el.querySelectorAll('[data-m]').forEach(
        b =>
          (b.onclick = () => {
            em0 = $('#gEm').value.trim();
            mode = b.dataset.m;
            draw();
          })
      );
      const busy = async (btn, fn) => {
        btn.disabled = true;
        actBtn = btn;
        try {
          await fn();
        } catch (e) {
          tell(errText(e, 'うまくいきませんでした。少し待ってもう一度どうぞ'), { el: btn });
        }
        actBtn = null;
        btn.disabled = false;
      };
      $('#gGo').onclick = e =>
        busy(e.currentTarget, async () => {
          const em = $('#gEm').value.trim(),
            pw = $('#gPw').value;
          em0 = em;
          if (!EM_RE.test(em)) throw 'メールアドレスを確かめてください';
          if (mode === 'in') {
            if (!pw) throw 'パスワードを入れてください';
            const { error } = await sb.auth.signInWithPassword({ email: em, password: pw });
            if (error)
              throw /invalid/i.test(error.message)
                ? 'メールかパスワードがちがいます'
                : /confirm/i.test(error.message)
                  ? 'メールの確認が終わっていません'
                  : err(error, 'ログインできませんでした。少し待ってもう一度どうぞ');
            if (!(await done())) throw 'ログインできませんでした。もう一度どうぞ';
            return;
          }
          const w = pwWeak(pw);
          if (w) throw w;
          const bv = birthVal();
          agreeVal();
          let {
            data: { session: s }
          } = await sb.auth.getSession();
          if (!s) {
            const r = await sb.auth.signInAnonymously();
            if (r.error) throw err(r.error, 'つくれませんでした。少し待ってもう一度どうぞ');
          }
          // メールの確認まで終わっていて、パスワードだけ失敗したときは、もうメールを送らない（来ないメールを待たせない。2026-12-24 総点検89）
          if (
            okEm !== em &&
            !(s && s.user && !s.user.is_anonymous && (s.user.email || '').toLowerCase() === em.toLowerCase())
          ) {
            const { error } = await sb.auth.updateUser({ email: em });
            // もう使われているメールでも、画面では言わない（下と同じ理由）
            if (error && !/already|registered|exists/i.test(error.message))
              throw err(error, 'メールを送れませんでした。少し待ってもう一度どうぞ');
            if (
              !(await askCode(
                em,
                async code => (await sb.auth.verifyOtp({ email: em, token: code, type: 'email_change' })).error,
                `<b>メールを見てください</b>${esc(em)} に届いた6けたの数字を入れてください。届かないときは、迷惑メールを見てください。前にアカウントをつくった人は、とじてログインしてください。`
              ))
            )
              return;
            okEm = em;
          }
          const { error: e3 } = await sb.auth.updateUser({ password: pw });
          if (e3) throw err(e3, 'パスワードを決められませんでした。もう一度どうぞ');
          await sb.auth.refreshSession();
          // ここで失敗しても、ひらいたあとにもう一度聞く
          try {
            const { error } = await sb.rpc('agree_terms', bv);
            if (!error) await agreeW();
          } catch (e) {
            console.warn(e);
          }
          if (!(await done())) throw 'もう一度どうぞ';
          hush('アカウントをつくりました');
        });
      const viaMail = (btn, reset) =>
        busy(btn, async () => {
          const em = $('#gEm').value.trim();
          em0 = em;
          if (!EM_RE.test(em)) throw 'メールアドレスを入れてから押してください';
          const { error } = reset
            ? await sb.auth.resetPasswordForEmail(em)
            : await sb.auth.signInWithOtp({ email: em, options: { shouldCreateUser: false } });
          // 登録があるかどうかは、画面では言わない（日記を使っていることを、ほかの人に知らせないため。2026-12-25）
          if (error && !/not found|signups not allowed/i.test(error.message))
            throw err(error, '送れませんでした。少し待ってもう一度どうぞ');
          if (
            !(await askCode(
              em,
              async code =>
                (await sb.auth.verifyOtp({ email: em, token: code, type: reset ? 'recovery' : 'email' })).error,
              `<b>登録があれば、メールを送りました</b>${esc(em)} に届いた6けたの数字を入れてください。届かないときは、迷惑メールと、アドレスのまちがいを見てください。`
            ))
          )
            return;
          window._pwEm = em;
          if (reset && !(await newPassword())) return;
          if (!(await done())) throw 'ログインできませんでした。もう一度どうぞ';
        });
      $('#gCode') && ($('#gCode').onclick = e => viaMail(e.currentTarget, false));
      $('#gReset') && ($('#gReset').onclick = e => viaMail(e.currentTarget, true));
    };
    document.body.appendChild(el);
    draw();
    requestAnimationFrame(() => el.classList.add('on'));
  });
}
