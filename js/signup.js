// はじめての人：アカウント、同意、年齢、ペンネームとID、前のアドレスの案内

// 年齢の確認（2026-12-22 ユーザー「18歳以上だけにする」「アカウントごと」）：知らない人とつながる前に生まれた年と月を一度だけ聞き、18歳未満は使えない。答えはアカウントに残り、あとから変えられない
// 規約とポリシーにも、自分でチェックを入れてもらう（2026-12-24 ユーザー「ちゃんとチェックさせた方がいい」）
const TERMS_C =
  '<label class="gck"><input type="checkbox" id="gTm"><span><a href="terms.html">利用規約</a>と<a href="privacy.html">プライバシーポリシー</a>に同意します</span></label>';
// 書いた文を機械で確かめることへの同意。規約とは別に、自分でチェックを入れてもらう（2026-12-24 ユーザー決定「2つとも直す」）
// くわしい中身はポリシー第5条に任せ、画面は短くする。何に同意するか（確かめる・記録する）は、ここに残す
const WORDS_C =
  '<label class="gck"><input type="checkbox" id="gCk"><span>安全のため、送る文章に不適切な言葉がないかを自動で確認し、止めた回数を記録することに同意します（<a href="privacy.html#a5">詳しく</a>）</span></label>';
// 18歳未満の年と月をえらんだときだけ、保護者の同意のらんを出す（2026-12-24）
const PAR_C =
  '<label class="gck" id="gParL" hidden><input type="checkbox" id="gPar"><span>保護者の同意をもらっています</span></label>';
const agreeBox = par => `<div class="grp">${par ? PAR_C : ''}${TERMS_C}${WORDS_C}</div>`;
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
  if (!$('#gTm').checked || !$('#gCk').checked) throw '2つとも、同意のチェックを入れてください';
}
// 生まれた年と月：iPhoneのタイマーと同じ、くるくる回して選ぶ形（2026-12-28 ユーザー決定）。
// 答えは下にかくした select がもつ（読み上げとキーボードでも選べる）。回した所を select に写し、止まったら知らせる。まだ選んでいないときは「年」「月」で止まっている
const birthSel = () => {
  const now = new Date().getFullYear();
  const col = (id, l, u, L) =>
    `<div class="byc"><select id="${id}" aria-label="${l}"><option value="">${u}</option>${L.map(v => `<option value="${v}">${v}${u}</option>`).join('')}</select><div class="nm" aria-hidden="true">${['', ...L].map(v => `<b${v ? '' : ' class="no"'}>${v}${u}</b>`).join('')}</div><div class="sc" tabindex="-1" aria-hidden="true">${'<u></u>'.repeat(L.length + 1)}</div></div>`;
  return `<div class="bys"><i></i>${col(
    'byY',
    '生まれた年',
    '年',
    Array.from({ length: 91 }, (_, i) => now - 5 - i)
  )}${col(
    'byM',
    '生まれた月',
    '月',
    Array.from({ length: 12 }, (_, i) => i + 1)
  )}</div>`;
};
// 画面に出したあとに呼ぶ
function birthSpin() {
  const H = 36, // 1行の高さ（css の .byc u と同じ）
    STEP = Math.PI / 9,
    R = H / STEP;
  document.querySelectorAll('.byc').forEach(c => {
    const s = c.querySelector('select'),
      sc = c.querySelector('.sc'),
      L = [...c.querySelector('.nm').children];
    let raf = 0,
      idle = 0,
      at = s.selectedIndex,
      told = at;
    const paint = () => {
      raf = 0;
      const p = sc.scrollTop / H;
      L.forEach((b, i) => {
        const a = (i - p) * STEP,
          off = Math.abs(a) > 1.45;
        b.style.visibility = off ? 'hidden' : 'visible';
        if (off) return;
        b.style.transform = `perspective(500px) translate3d(0,${R * Math.sin(a)}px,${R * (Math.cos(a) - 1)}px) rotateX(${-a}rad)`;
        b.style.opacity = (Math.abs(i - p) < 0.5 ? 1 : 0.45) * Math.cos(a);
      });
      const n = Math.min(L.length - 1, Math.max(0, Math.round(p)));
      if (n !== at) {
        at = s.selectedIndex = n;
        hap();
      }
    };
    const put = () => {
      if (told === at) return;
      told = at;
      s.dispatchEvent(new Event('change', { bubbles: true }));
    };
    sc.addEventListener(
      'scroll',
      () => {
        raf = raf || requestAnimationFrame(paint);
        clearTimeout(idle);
        idle = setTimeout(put, 90);
      },
      { passive: true }
    );
    // 見えている行を押すと、そこまで回る
    sc.onclick = e => {
      const q = sc.getBoundingClientRect(),
        n = Math.round((e.clientY - q.top - q.height / 2) / H);
      sc.scrollTo({ top: (at + n) * H, behavior: RM ? 'auto' : 'smooth' });
    };
    s.addEventListener('change', () => {
      if (s.selectedIndex !== at) sc.scrollTop = s.selectedIndex * H;
    });
    sc.scrollTop = at * H;
    paint();
  });
}
// 13歳から使える。日本の今の年と月で数える（サーバーの agree_terms と同じ）
function birthVal() {
  const y = +($('#byY')?.value || 0),
    m = +($('#byM')?.value || 0);
  if (!y || !m) throw '生まれた年と月を選んでください';
  const a = ageOf(y, m);
  if (a < 13) throw 'Duariは13歳から使えます';
  if (a < 18 && !$('#gPar')?.checked) throw '保護者の同意に、チェックを入れてください';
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
  el.setAttribute('aria-label', '引っ越しました');
  el.innerHTML = `<div class="gw"><img class="gm" src="${LOGO_IMG}" alt=""><h1>引っ越しました</h1><p class="gl">新しいDuariをひらいて、${IS_IOS ? '共有ボタン' : 'メニュー'}から「ホーム画面に追加」してください。同じメールアドレスでログインすると、続きから使えます。</p><a class="btn" id="mGo" href="${esc(MOVED + location.hash)}" target="_blank" rel="noopener">新しいDuariをひらく</a><p class="gh gt">前のアイコンは、消しても大丈夫です。</p></div>`;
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
    el.innerHTML = `<div class="gw"><img class="gm" src="${LOGO_IMG}" alt=""><h1>Duari</h1><p class="gl">利用規約が新しくなりました。</p>${hasBirth ? '' : birthSel()}${agreeBox(!hasBirth)}<button class="btn" id="tGo">同意して続ける</button>${isOwner ? '' : '<button type="button" class="linkbtn gsw" id="tDel">アカウントを消す</button>'}</div>`;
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
      const p = ask(
        '<b>生まれた年と月を選んでください</b>知らない人とのノートは、18歳から使えます。相手には見えません。あとから変えられません。',
        '次へ',
        {
          opts: birthSel(),
          check: () => {
            const ok = $('#byY').value && $('#byM').value;
            if (!ok) tell('生まれた年と月を選んでください');
            return !!ok;
          }
        }
      );
      birthSpin();
      if (!(await p)) return false;
      b = { y: +$('#byY').value, m: +$('#byM').value };
    }
    ok = await rpc('set_birth', { p_y: b.y, p_m: b.m });
    try {
      localStorage.removeItem('duari:birth');
    } catch (e) {}
  }
  if (!ok) {
    await explain(
      '<b>知らない人とのノートは、18歳から使えます</b>友だちとのノートとデイリーレターは、今までどおり使えます。'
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
      '<b>仕事の誘いは禁止です</b>「簡単に稼げる」は、闇バイトかもしれません。ほかのアプリに誘われても答えず、通報してください。もう関わってしまったときは、警察の #9110 に相談してください。',
      'OK'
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
    app.innerHTML = `<div class="nav"></div><h1 class="big">ようこそ</h1><p class="lead">ペンネームとユーザーIDを入力してください。</p>
     <div class="prof">${approved ? `<button class="wrap" id="pick" aria-label="${photo ? '写真を変える' : '写真を選ぶ'}" style="border:0;background:none;padding:0">` : '<div class="wrap">'}${photo && src(photo) ? `<img class="av xl" src="${esc(src(photo))}" alt="">` : `<span class="av xl" style="--c:${COLORS[hue(me) % COLORS.length]}">${esc(ch1(n0) || '？')}</span>`}${approved ? `<span class="cam">${IC.cam}</span></button>` : '</div>'}</div>
     <div class="grp fld"><label class="srw"><b>ペンネーム</b><input type="text" id="pn" maxlength="16" autocomplete="off" autocorrect="off" enterkeyhint="done" placeholder="本名でなくてOK" aria-label="ペンネーム" value="${esc(n0)}"></label><div class="srw"><b>ユーザーID</b>${idField('uidA', idV ?? ids[me] ?? '')}</div></div>
     <p class="foot bad" id="pnH" aria-live="polite" hidden></p>${idRules('uidA')}
     <p class="foot">友だちは、このIDであなたを探せます。</p>
     <button class="btn" id="save">次へ</button>`;
    $('#uidA').addEventListener('input', () => {
      idV = $('#uidA').value;
    });
    $('#pn').oninput = () => {
      const v = document.querySelector('.prof span.av.xl');
      if (v) v.textContent = ch1($('#pn').value.trim()) || '？';
      nameLive();
    };
    const nameLive = () => {
      const w = badName($('#pn').value);
      $('#pnH').textContent = w;
      $('#pnH').hidden = !w;
    };
    nameLive();
    idLive($('#uidA'));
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
        if (!name) throw 'ペンネームを入力してください';
        const nid = normId($('#uidA').value);
        const w = badName(name) || badId(nid);
        if (w) throw w;
        await saveMe({ name, photo });
        await saveId(nid);
        if (!ls.get('tourSeen', 0)) {
          ls.set('myname', name);
          // 物語はもう見たので、使い方へ。さそうリンクの人は、先に友だちになってから物語へ
          if (ls.get('stSeen', 0) && !FL.test(ls.get('after', ''))) {
            ls.set('tourSeen', 1);
            location.href = 'guide.html?first=1';
            return;
          }
          ls.set('intro', 1);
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
      if (t && idV == null) {
        t.value = ids[me] || '';
        idLive(t);
      }
    });
}
// メールの数字は、iPhoneと同じ6つのますに入れる。らんは1つのままなので、貼りつけもキーボードの上の候補も効く
const codeIn = () =>
  `<div class="otp"><input type="text" inputmode="numeric" autocomplete="one-time-code" id="otp" maxlength="10" aria-label="6桁の数字">${[0, 1, 2, 3, 4, 5].map(i => `<i aria-hidden="true"${i ? '' : ' class="on"'}></i>`).join('')}</div>`;
document.addEventListener('input', e => {
  const o = e.target;
  if (o.id !== 'otp') return;
  const v = o.value.normalize('NFKC').replace(/\D/g, '').slice(0, 6);
  if (o.value !== v) o.value = v;
  const was = o._pv || 0;
  o._pv = v.length;
  o.parentNode.querySelectorAll('i').forEach((c, i) => {
    c.textContent = v[i] || '';
    c.classList.toggle('on', i === v.length);
    // 入れた数字は、ますの中でぽんと出る（貼りつけたときは左から順に。2026-12-28）
    if (!RM && i >= was && i < v.length)
      c.animate(
        [
          { transform: 'scale(.55)', opacity: 0 },
          { transform: 'scale(1.1)', opacity: 1, offset: 0.6 },
          { transform: 'none', opacity: 1 }
        ],
        { duration: 260, delay: (i - was) * 40, easing: 'ease-out', fill: 'backwards' }
      );
  });
  // 6つそろったら、そのまま次へ進む
  if (v.length === 6) o.form?.requestSubmit();
});
const EM_RE = /^\S+@\S+\.\S+$/;
// 数字をまちがえても、メールを送り直さずに入れ直せる。check は、合っていれば何も返さず、ちがえばエラーを返す（2026-12-24 総点検88）
// 数字がちがったときは、iPhoneのロック解除と同じく、6つのますが左右に震える（2026-12-28）
const otpShake = () => {
  const o = $('.otp');
  if (!o || RM) return;
  hap();
  o.animate(
    [0, -12, 11, -9, 7, -4, 2, 0].map(x => ({ transform: `translateX(${x}px)` })),
    { duration: 460, delay: 120, easing: 'ease-out' }
  );
};
async function askCode(em, check) {
  for (let say = '', bad = false; ;) {
    const p = ask(
      `<b>メールを送りました</b>${esc(em)} に届いた6桁の数字を入力してください。届かないときは、迷惑メールも見てください。`,
      '確かめる',
      {
        say,
        check: () => {
          const n = $('#otp').value.replace(/\D/g, '').length;
          if (n < 6) tell('6桁の数字を入力してください');
          return n >= 6;
        },
        opts: codeIn()
      }
    );
    if (bad) otpShake();
    const ok = await p;
    if (!ok) return false;
    const e = await check($('#otp').value.replace(/\D/g, ''));
    if (!e) return true;
    console.error(e);
    bad = !/fetch|network|load failed|rate|seconds|security purposes/i.test(e.message || '');
    say = /fetch|network|load failed/i.test(e.message || '')
      ? 'つながりませんでした。もう一度試してください'
      : /rate|seconds|security purposes/i.test(e.message || '')
        ? '少し待ってから、もう一度試してください'
        : '数字が違うか、期限が切れています';
  }
}
function pwWeak(pw) {
  if (pw.length < 10) return 'パスワードは10文字以上にしてください';
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/\d/.test(pw) || !/[^A-Za-z0-9]/.test(pw))
    return '英小文字・英大文字・数字・記号（!や#など）を、すべて使ってください';
  return '';
}
const PW_FOOT = '10文字以上で、英小文字・英大文字・数字・記号をすべて使ってください。',
  PW_IN = `<input type="password" autocomplete="new-password" enterkeyhint="done" id="npw" placeholder="新しいパスワード" aria-label="新しいパスワード">`;
// パスワードを決める。決めたら true、数字の小窓を閉じたら false、だめなときはわけを投げる。same＝前と同じでもよい
async function setPw(pw, mail, same) {
  const w = pwWeak(pw);
  if (w) throw w;
  let { error } = await sb.auth.updateUser({ password: pw });
  // しばらくログインし直していないときは、メールの数字で本人か確かめる
  if (error && error.code === 'reauthentication_needed') {
    const m = await sb.auth.reauthenticate();
    if (m.error) error = m.error;
    else if (
      !(await askCode(mail || 'メール', async nonce => {
        ({ error } = await sb.auth.updateUser({ password: pw, nonce }));
        return error && /nonce|reauth|otp/i.test(error.code + ' ' + error.message) ? error : null;
      }))
    )
      return false;
  }
  if (!error || (same && error.code === 'same_password')) return true;
  console.error(error);
  throw error.code === 'same_password' ? '前と同じパスワードです' : '決められませんでした。もう一度試してください';
}
// パスワードを変える（2026-12-29 ユーザー決定）：前のパスワードを入れてから、新しいのを決める。らんの名前と「変更する」を、はっきり出す（2026-12-30）。
// 今のを忘れた人と決めていない人は、下の字から、メールの数字で確かめて決める
async function changePw() {
  let forgot = false;
  const em = user.email,
    p = askPage('パスワードを変更', {
      btn: '変更する',
      foot: PW_FOOT,
      opts: `<label for="opw">前のパスワード</label><input type="password" autocomplete="current-password" enterkeyhint="next" id="opw"><label for="npw">新しいパスワード</label><input type="password" autocomplete="new-password" enterkeyhint="done" id="npw">`,
      save: async () => {
        const old = $('#opw').value,
          pw = $('#npw').value;
        if (!old) throw '前のパスワードを入力してください';
        const w = pwWeak(pw);
        if (w) throw w;
        // ここでログインし直すので、しばらく使っていた端末でも、メールの数字は聞かれない
        await pwCheck(sb, em, old, '前のパスワードが違います');
        return setPw(pw, em);
      }
    });
  $('#askp form').insertAdjacentHTML(
    'beforeend',
    '<button type="button" class="linkbtn" id="pwF">前のパスワードを忘れた・決めていない</button>'
  );
  $('#pwF').onclick = () => {
    forgot = true;
    $('#apX').click();
  };
  if (await p) return true;
  if (!forgot) return false;
  const { error } = await sb.auth.signInWithOtp({ email: em, options: { shouldCreateUser: false } });
  if (error) throw mailErr(error, 'メールを送れませんでした。もう一度試してください');
  if (!(await askCode(em, async token => (await sb.auth.verifyOtp({ email: em, token, type: 'email' })).error))) return false;
  return askPage('新しいパスワード', { btn: '決める', foot: PW_FOOT, opts: PW_IN, save: () => setPw($('#npw').value, em, true) });
}
const mailErr = (e, fb) => {
  console.error(e);
  return /rate|seconds|security purposes/i.test(e.message || '') ? '少し待ってから、もう一度試してください' : fb;
};
async function pwCheck(cl, email, password, ng = '今のパスワードが違います') {
  const { error } = await cl.auth.signInWithPassword({ email, password });
  if (error)
    throw /invalid/i.test(error.message) ? ng : mailErr(error, 'つながりませんでした。もう一度試してください');
}
// メールアドレスを変える（2026-12-29）。ひらいたままの端末をほかの人が触っても変えられないように、今のパスワードも聞く。
// 新しいアドレスに届いた数字で決まる。サーバーが今のアドレスでも確かめる設定のときは、つづけてそちらの数字も聞く
const newMail = () =>
  askPage('新しいメールアドレス', {
    yes: '変える',
    foot: '新しいアドレスに、6桁の数字が届きます。今のパスワードを忘れた人は、先に「パスワードを変更」で決め直してください。',
    opts: `<input type="text" inputmode="email" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" id="nEm" placeholder="新しいメールアドレス" aria-label="新しいメールアドレス"><input type="password" autocomplete="current-password" enterkeyhint="done" id="nEmPw" placeholder="今のパスワード" aria-label="今のパスワード">`,
    save: async () => {
      const em = $('#nEm').value.trim(),
        old = user.email,
        password = $('#nEmPw').value;
      if (!EM_RE.test(em)) throw 'メールアドレスの形が正しくありません';
      if (em.toLowerCase() === old.toLowerCase()) throw '今と同じメールアドレスです';
      if (!seatOK(em)) throw SEAT_NG;
      if (!password) throw '今のパスワードを入力してください';
      // 今のログインはそのままにして、パスワードだけ確かめる
      const t = window.supabase.createClient(CFG.url, CFG.key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'duari-pw' }
      });
      await pwCheck(t, old, password);
      t.auth.signOut({ scope: 'local' }).catch(() => {});
      const { error } = await sb.auth.updateUser({ email: em });
      // ほかの人が登録ずみのアドレスでも、そうとは言わない（数字は届かない）
      if (error && !/already|registered|exists/i.test(error.message)) throw mailErr(error, 'メールを送れませんでした。もう一度試してください');
      const code = to =>
        askCode(to, async token => (await sb.auth.verifyOtp({ email: to, token, type: 'email_change' })).error);
      const now = async () => {
        const { data, error: e } = await sb.auth.getUser();
        if (e) throw mailErr(e, 'つながりませんでした。もう一度試してください');
        user = data.user;
        return user.email.toLowerCase() === em.toLowerCase();
      };
      if (!(await code(em))) return false;
      if (!(await now()) && (!(await code(old)) || !(await now()))) return false;
      await sb.auth.refreshSession();
    }
  });
/* ---------- アカウントをつくるまで使えない（2026-12-20 ユーザー決定） ---------- */
// さそうリンク（2026-12-24）：#f-〜 をひらいた人に、だれからかを見せる。guest＝さそった人
const SEAT_NG = `ここは ${SEAT} だけの入口です`;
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
// 登録は1画面に1つずつ：年と同意 → メール → 届いた数字 → パスワード（2026-12-25 ユーザー決定「物語が先、登録はあと」。パスワードは2026-12-29から登録で決める）
// ログインはパスワードだけ（2026-12-29 ユーザー決定）。忘れた人とまだ決めていない人は、メールの数字で確かめて、その場で新しく決める（new）。
// 数字だけでは入れない。決める前に閉じても、次にひらいたときに続きが出る（pwNew）
// 数字を見にメールへ行くあいだにアプリが閉じても続きから入れるように、1時間だけ端末に覚えておく（su）
function authGate(sess) {
  return new Promise(res => {
    const by = !sess && guest,
      su = ls.get('su', null),
      on = su && Date.now() - su.at < 36e5 ? su : null;
    // 年と同意の画面に入れたもの。規約を読みに行って戻ったときと、メールの画面から戻ったときに、そのまま出す（端末には残さない）
    let ag = null;
    try {
      ag = JSON.parse(sessionStorage.getItem('duari:age'));
      sessionStorage.removeItem('duari:age');
    } catch (e) {}
    const AG = ['gTm', 'gCk', 'gPar'],
      keepAge = () => (ag = { y: $('#byY').value, m: $('#byM').value, c: AG.filter(k => $('#' + k).checked) });
    let login = on ? !!on.login : !sess && !ag && (!!SEAT || !!ls.get('hadAcct', 0)),
      step = sess && !sess.user?.is_anonymous ? 'new' : on ? 'code' : login ? 'pw' : 'age',
      em = on?.em || sess?.user?.email || '',
      bv = on?.bv || null,
      type = on?.type || '';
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
      ls.set('su', null);
      ls.set('pwNew', 0);
      sessionStorage.removeItem('duari:age'); // 規約から前の画面のまま戻ったときは、まだ残っている
      el.classList.remove('on');
      setTimeout(() => el.remove(), 350);
      res(s);
      return true;
    };
    const err = (e, fb) => {
      console.error(e);
      return isRate(e) ? '少し待ってから、もう一度試してください' : fb;
    };
    const isRate = e => /rate|seconds|security purposes/i.test(String(e?.message || e || ''));
    const go = s => {
      step = s;
      unsay(true);
      draw();
      // 輪は同じ場所に残し、下だけを入れかえる
      if (!RM)
        el.querySelectorAll('.gw > :not(.gm)').forEach(x =>
          x.animate([{ opacity: 0, transform: 'translateY(8px)' }, {}], { duration: 260, easing: EASE })
        );
    };
    // 登録があるかどうかは、画面では言わない（日記を使っていることを、ほかの人に知らせないため。2026-12-25）。
    // 登録ずみのメールで新しくつくろうとした人には、ログインの数字を送る。どちらも画面は同じ
    const sendCode = async () => {
      let r;
      if (!login) {
        const {
          data: { session: s }
        } = await sb.auth.getSession();
        if (!s) {
          r = await sb.auth.signInAnonymously();
          if (r.error) throw err(r.error, '登録できませんでした。少し待ってから試してください');
        }
        r = await sb.auth.updateUser({ email: em });
        if (!r.error || !/already|registered|exists/i.test(r.error.message)) return ['email_change', r.error];
      }
      r = await sb.auth.signInWithOtp({ email: em, options: { shouldCreateUser: false } });
      return ['email', r.error && /not found|signups not allowed/i.test(r.error.message) ? null : r.error];
    };
    const mailGo = async () => {
      const v = $('#gEm').value.trim();
      if (!EM_RE.test(v)) throw 'メールアドレスの形が正しくありません';
      if (!seatOK(v)) throw SEAT_NG;
      const sent = v === em && type;
      em = v;
      const [t, e] = await sendCode();
      // さっき同じアドレスへ送ったばかりなら、その数字を入れてもらう
      if (e && !(sent && isRate(e))) throw err(e, 'メールを送れませんでした。少し待ってから試してください');
      type = t;
      ls.set('su', { em, bv, type, login, at: Date.now() });
      go('code');
    };
    const codeGo = async () => {
      const token = $('#otp').value.replace(/\D/g, '');
      if (token.length < 6) throw '6桁の数字を入力してください';
      const { error } = await sb.auth.verifyOtp({ email: em, token, type });
      if (error)
        throw /fetch|network|load failed/i.test(error.message || '')
          ? 'つながりませんでした。もう一度試してください'
          : err(error, '数字が違うか、期限が切れています。いちばん新しいメールの数字を入れてください');
      if (type === 'email_change') {
        await sb.auth.refreshSession();
        const {
          data: { session: s }
        } = await sb.auth.getSession();
        // メールを確かめても一時的なログインのままなら、だれも知らないパスワードを付けて本物のアカウントにする
        if (s?.user?.is_anonymous) {
          const r = await sb.auth.updateUser({ password: crypto.randomUUID() + 'A!' });
          if (r.error) throw err(r.error, '登録できませんでした。もう一度試してください');
          await sb.auth.refreshSession();
        }
        // ここで失敗しても、ひらいたあとにもう一度聞く
        try {
          const r = await sb.rpc('agree_terms', bv || {});
          if (!r.error) await agreeW();
        } catch (e) {
          console.warn(e);
        }
      }
      // 登録の人もログインの人も、パスワードを決めてから入る。sign＝はじめて決める人
      ls.set('pwNew', type === 'email' ? 1 : 'sign');
      ls.set('su', null);
      go('new');
    };
    const newGo = async () => {
      if (!(await setPw($('#npw').value, em, true))) return;
      if (!(await done())) throw 'もう一度試してください';
    };
    const pwGo = async () => {
      em = $('#gEm').value.trim();
      const pw = $('#gPw').value;
      if (!EM_RE.test(em)) throw 'メールアドレスの形が正しくありません';
      if (!seatOK(em)) throw SEAT_NG;
      if (!pw) throw 'パスワードを入力してください';
      const { error } = await sb.auth.signInWithPassword({ email: em, password: pw });
      if (error)
        throw /invalid/i.test(error.message)
          ? 'メールアドレスかパスワードが違います'
          : /confirm/i.test(error.message)
            ? 'メールの確認が終わっていません'
            : err(error, 'ログインできませんでした。少し待ってから試してください');
      if (!(await done())) throw 'ログインできませんでした。もう一度試してください';
    };
    const ageGo = async () => {
      bv = birthVal();
      agreeVal();
      keepAge();
      go('mail');
    };
    const emIn = () =>
      `<input type="text" inputmode="email" autocomplete="${login ? 'username' : 'email'}" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="${step === 'pw' ? 'next' : 'go'}" id="gEm" placeholder="メールアドレス" aria-label="メールアドレス" value="${esc(em)}">`;
    const link = (id, t) => `<button type="button" class="linkbtn gsw" id="${id}">${t}</button>`;
    const draw = () => {
      const S = {
        age: [
          by ? `${esc(by.name)}さんから` : '生まれた年と月を選んでください',
          `${by ? '<p class="gl">毎晩21時に、手紙をひらきあうアプリです。</p>' : ''}${birthSel()}${agreeBox(true)}`,
          '次へ',
          link('gIn', 'アカウントがある人はログイン'),
          ageGo
        ],
        mail: [
          login ? '登録したメールアドレスを入力してください' : 'メールアドレスを入力してください',
          emIn(),
          '次へ',
          login ? link('gAddr', 'メールアドレスも忘れたとき') : '',
          mailGo
        ],
        code: [
          '6桁の数字を入力してください',
          `<p class="gl">${esc(em)} に送りました</p>${codeIn()}`,
          '次へ',
          link('gNo', '届かないとき'),
          codeGo
        ],
        pw: [
          SEAT ? `${SEAT} のログイン` : 'ログイン',
          `${emIn()}<input type="password" autocomplete="current-password" enterkeyhint="go" id="gPw" placeholder="パスワード" aria-label="パスワード">`,
          'ログイン',
          link('gMail', 'パスワードを忘れた・決めていない') + (SEAT ? '' : link('gNew', 'はじめての人はこちら')),
          pwGo
        ],
        new: [
          ls.get('pwNew', 0) === 'sign' ? 'パスワードを決めてください' : '新しいパスワードを決めてください',
          `${PW_IN}<input type="text" autocomplete="username" value="${esc(em)}" readonly hidden><p class="gl">${PW_FOOT}</p>`,
          '決める',
          '',
          newGo
        ]
      }[step];
      el.dataset.s = step;
      const back = step === 'code' ? 'mail' : step === 'mail' ? (login ? 'pw' : 'age') : '';
      el.innerHTML = `${back ? `<button type="button" class="gbk" id="gBk" aria-label="戻る">${IC.back}</button>` : ''}<form class="gw" novalidate><img class="gm" src="${LOGO_IMG}" alt=""><h1 tabindex="-1">${S[0]}</h1>${S[1]}<button class="btn" id="gGo">${S[2]}</button>${S[3]}</form>`;
      el.scrollTop = 0;
      if (step === 'age') {
        const a = ag || (bv && { y: bv.p_y, m: bv.p_m, c: [] });
        if (a) {
          $('#byY').value = a.y;
          $('#byM').value = a.m;
          AG.forEach(k => ($('#' + k).checked = a.c.includes(k)));
          $('#gParL').hidden = !(a.y && a.m && ageOf(+a.y, +a.m) < 18);
        }
        birthSpin();
        el.querySelectorAll('.gck a').forEach(
          x =>
            (x.onclick = () => {
              try {
                sessionStorage.setItem('duari:age', JSON.stringify(keepAge()));
              } catch (e) {}
            })
        );
      }
      const on = (id, fn) => $(id) && ($(id).onclick = fn);
      on('#gBk', () => go(back));
      on('#gIn', () => {
        login = true;
        type = '';
        go('pw');
      });
      on('#gNew', () => {
        login = false;
        type = '';
        go('age');
      });
      on('#gAddr', () =>
        explain(
          '<b>メールアドレスを忘れたとき</b>メールアプリで「Duari」を検索してください。6桁の数字のメールが届いているアドレスが、登録したものです。ログインしたままの端末があれば、設定の「アカウント」でも見られます。'
        )
      );
      on('#gMail', () => {
        em = $('#gEm').value.trim();
        go('mail');
      });
      on('#gNo', () =>
        explain(
          `<b>届かないとき</b>迷惑メールに入っていないか見てください。アドレスを間違えたときは、戻って直せます。${login ? '登録していないアドレスには届きません。' : ''}`
        )
      );
      el.querySelector('form').onsubmit = async e => {
        e.preventDefault();
        const b = $('#gGo');
        if (b.disabled) return;
        b.disabled = true;
        actBtn = b;
        try {
          await S[4]();
        } catch (x) {
          tell(errText(x, 'できませんでした。少し待ってから試してください'), { el: b });
        }
        actBtn = null;
        b.disabled = false;
      };
      // 次の欄へ進んだときは、そのまま打てるようにする
      if (el.classList.contains('on')) (step === 'age' ? el.querySelector('h1') : el.querySelector('input')).focus();
    };
    document.body.appendChild(el);
    draw();
    requestAnimationFrame(() => el.classList.add('on'));
  });
}
// iPhoneのSafariでひらいた人：Safariとホーム画面はログインが別々なので、登録の前にホーム画面への置き方を見せる
function addGate() {
  return new Promise(res => {
    const sv = d =>
        `<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`,
      // iOS 26 からは、共有が「…」の中にある
      v26 = +(navigator.userAgent.match(/Version\/(\d+)/)?.[1] || 0) >= 26,
      rows = [
        ...(v26 ? [[sv('<path d="M5.5 12h.1M12 12h.1M18.5 12h.1" stroke-width="3.2"/>'), '右下の「…」']] : []),
        [sv('<path d="M12 15V3M8 6.5 12 2.8l4 3.7M7 10.5H5.5v10h13v-10H17"/>'), '「共有」'],
        [sv('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>'), '「ホーム画面に追加」'],
        ['<img src="icon-180.png" alt="" width="40" height="40">', '次からは、ここからひらく']
      ];
    const el = document.createElement('div');
    el.id = 'gate';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'ホーム画面に追加');
    el.innerHTML = `<div class="gw"><img class="gm" src="${LOGO_IMG}" alt=""><h1>Duari</h1><ol class="gadd">${rows.map(([i, t]) => `<li><span>${i}</span><b>${t}</b></li>`).join('')}</ol><button type="button" class="linkbtn gsw" id="gStay">このまま使う</button></div>`;
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('on'));
    ls.set('addSeen', 1);
    $('#gStay').onclick = res;
  });
}
// 使い方のあと、まだ友だちがいない人に：21時に手紙がひらくのは友だちがいるときだけなので、さそうところまで案内する
function showInvite() {
  const el = document.createElement('div');
  el.id = 'inv';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', '友だちを誘う');
  el.innerHTML = `<div class="ivm"><div class="tne go" aria-hidden="true"><div class="evp"><img class="eb" src="img/env-back.webp" alt=""><img class="ef" src="img/env-front.webp" alt=""><img class="fs" src="img/env-flap.webp" alt=""><span class="fp"><img class="fo" src="img/env-flap.webp" alt=""><img class="wx" src="img/wax-b.webp" alt=""></span></div></div><h1>最初の手紙を、<br>誰とひらく？</h1></div><button class="btn" id="ivY">友だちを誘う</button><button type="button" class="linkbtn" id="ivN">あとで</button>`;
  document.body.appendChild(el);
  let off = false;
  const bye = () => {
    if (off) return;
    off = true;
    el.classList.add('bye');
    setTimeout(() => el.remove(), 360);
  };
  bindInvite($('#ivY'), bye);
  $('#ivN').onclick = bye;
}
