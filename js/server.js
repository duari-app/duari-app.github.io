// サーバー（Supabase）とのやりとり：関数を呼ぶ、写真を置く・読む、通知の登録、ノートの番の数え方

// 通知の受け口。アプリ版（app/）は iPhone の通知、ウェブ版は Web Push。サーバーには、どちらも届け先のアドレスで覚えてもらう
const APN = NATIVE ? Capacitor.Plugins.PushNotifications : null,
  APN_TO = 'https://api.push.apple.com/3/device/';
const PUSH_OK = NATIVE
  ? !!APN
  : 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!CFG.vapid;
// 通知の許し（granted・denied・ほか）。アプリ版は聞くのに時間がかかるので、前の答えを覚えておき、ひらくたびに聞き直す
const pushPerm = () => (APN ? ls.get('apnPerm', '') : Notification.permission);
if (APN) {
  const look = () =>
    APN.checkPermissions()
      .then(r => ls.set('apnPerm', r.receive))
      .catch(e => console.warn(e));
  look();
  document.addEventListener('visibilitychange', () => document.hidden || look());
  // 通知を押したら、その画面をひらく（ウェブ版の sw.js の notificationclick と同じ）
  Capacitor.addListener('PushNotifications', 'pushNotificationActionPerformed', e => {
    const h = (e.notification?.data?.url || '').match(/#.*/)?.[0] || '#home';
    if (location.hash === h) route();
    else location.hash = h;
  });
}
// アプリ版：Apple から、この iPhone の届け先をもらう
const apnToken = () =>
  new Promise((ok, no) => {
    const L = [
      Capacitor.addListener('PushNotifications', 'registration', r => end(ok, r.value)),
      Capacitor.addListener('PushNotifications', 'registrationError', e => (console.warn(e), end(no, NG)))
    ];
    const NG = '通知をオンにできませんでした。少し待ってから、もう一度お試しください',
      t = setTimeout(() => end(no, NG), 15000),
      end = (f, v) => {
        clearTimeout(t);
        L.forEach(l => l.remove());
        f(v);
      };
    APN.register().catch(() => end(no, NG));
  });
let swReg = null;
if ('serviceWorker' in navigator)
  navigator.serviceWorker
    .register('sw.js')
    .then(r => (swReg = r))
    .catch(e => console.warn(e));
const b64u = x => {
  const b = atob((x + '='.repeat((4 - (x.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, c => c.charCodeAt(0));
};
const pushIsOn = () => PUSH_OK && pushPerm() === 'granted' && !!ls.get('push', 0);
// いまの届け先（なければ null）
async function pushSub() {
  if (APN) {
    const to = ls.get('apnTo', '');
    return to ? { endpoint: to, unsubscribe: () => (ls.set('apnTo', ''), APN.unregister()) } : null;
  }
  return (swReg || (await navigator.serviceWorker.ready)).pushManager.getSubscription();
}
// アプリ版の通知は、題と文が Apple に対して暗号化されない。はじめてオンにするときに、画面で同意をもらう（ポリシー第6条）
const APN_SAY =
  '通知の題と短い文（相手のペンネームなど）を、Appleに送って届けます。手紙やノートの本文は送りません。<a href="privacy.html">くわしく</a>';
// byHand＝本人がボタンでオンにした。同意しなかったときは false を返す
async function pushSave(byHand) {
  if (!PUSH_OK)
    throw IS_IOS && !STANDALONE ? 'ホーム画面のDuariからオンにできます' : 'このブラウザでは通知を使えません';
  if (APN && ls.get('apnYes', '') !== me) {
    if (!byHand || !(await ask(APN_SAY, '同意する'))) return false;
    ls.set('apnYes', me);
  }
  if (byHand) {
    const r = APN ? (await APN.requestPermissions()).receive : await Notification.requestPermission();
    if (APN) ls.set('apnPerm', r);
    if (r !== 'granted') throw 'スマホの設定アプリで、Duariの通知を許可してください';
  }
  if (APN) {
    const to = APN_TO + (await apnToken()).toLowerCase(),
      old = ls.get('apnTo', '');
    await rpc('save_push_sub', { p_endpoint: to, p_p256dh: '', p_auth: '' });
    if (old && old !== to) rpc('delete_push_sub', { p_endpoint: old }).catch(() => {});
    ls.set('apnTo', to);
    ls.set('push', 1);
    return true;
  }
  const reg = swReg || (await navigator.serviceWorker.ready);
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(CFG.vapid) });
  const j = sub.toJSON();
  await rpc('save_push_sub', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
  ls.set('push', 1);
  return true;
}
async function pushOff() {
  ls.set('push', 0);
  try {
    const sub = await pushSub();
    if (sub) {
      await rpc('delete_push_sub', { p_endpoint: sub.endpoint }).catch(() => {});
      await sub.unsubscribe();
    }
  } catch (e) {
    console.warn(e);
  }
}
// ログアウト：書きかけを端末に残さない。通知も止める。同じ人がまたログインしたら、通知は元にもどす（2026-12-24 総点検86）
const DRAFT = /^duari:((tdraft|draft|wx|lmd|cdraft|psdraft)-|mine$)/, // mine は前に見た自分のプロフィール
  lsKeys = re => {
    try {
      return Object.keys(localStorage).filter(k => re.test(k));
    } catch (e) {
      return [];
    }
  };
const hasDraft = () => lsKeys(/^duari:(tdraft|draft|lmd|cdraft|psdraft)-/).some(k => ls.get(k.slice(6), ''));
async function leaveDev() {
  lsKeys(DRAFT).forEach(k => localStorage.removeItem(k));
  if (readsOK) lsKeys(/^duari:(opened-|ltRead$)/).forEach(k => localStorage.removeItem(k));
  navigator.clearAppBadge?.().catch(() => {});
  caches.delete('duari-badge').catch(() => {});
  if (!pushIsOn()) return;
  ls.set('pushWas', me);
  ls.set('push', 0);
  try {
    const sub = await pushSub();
    if (sub) await rpc('delete_push_sub', { p_endpoint: sub.endpoint }).catch(() => sub.unsubscribe());
  } catch (e) {
    console.warn(e);
  }
}
// 読んだ印をサーバーにも残し、スマホを変えても未読に戻らないようにする（2026-12-24 総点検87）。サーバーが古いあいだは、端末の印だけで動く
let readsOK = false;
const markRead = keys => {
  if (readsOK && keys.length) rpc('mark_read', { p_keys: keys }).catch(() => {});
};
function mergeReads(r) {
  if (!r) return;
  readsOK = true;
  const up = [],
    sn = r.n || {},
    sl = r.l || [];
  lsKeys(/^duari:opened-/).forEach(k => {
    const c = k.slice(13);
    Object.keys(ls.get(k.slice(6), {})).forEach(n => {
      if (!(sn[c] || []).includes(+n)) up.push(c + ':' + n);
    });
  });
  const L = ls.get('ltRead', []);
  L.forEach(i => {
    if (!sl.includes(i)) up.push(i);
  });
  for (const c in sn) {
    const o = ls.get('opened-' + c, {});
    sn[c].forEach(n => {
      o[n] = 1;
    });
    ls.set('opened-' + c, o);
  }
  ls.set('ltRead', [...new Set([...L, ...sl])].slice(-200));
  for (let i = 0; i < up.length; i += 300) markRead(up.slice(i, i + 300));
}
const PUSH_WHAT = 'あなたの番や、日記が届いたときに知らせます。';

// テストモードで日付を進めているあいだの、ログインの置き場所。端末の時計（Date.now）も進むので、期限も同じだけ先に見せる。
// そうしないと、いつも期限切れに見えて呼び出しのたびに取り直し、回数の上限でログアウトされる（2026-12-28）
const TESTSEAT = (() => {
  const until = (v, days) => {
    try {
      const s = JSON.parse(v),
        { exp } = JSON.parse(new TextDecoder().decode(b64u(s.access_token.split('.')[1])));
      return exp ? JSON.stringify({ ...s, expires_at: exp + days * 86400 }) : v;
    } catch (e) {
      return v;
    }
  };
  return {
    getItem: k => until(localStorage.getItem(k), TOFF),
    setItem: (k, v) => localStorage.setItem(k, until(v, 0)), // 置くのは本当の期限
    removeItem: k => localStorage.removeItem(k)
  };
})();

/* ---------- 呼び出しと写真 ---------- */
const NETERR = 'できませんでした。もう一度試してください';
// サーバーの文の言い方を、画面の文にそろえる（2026-12-25）。データベースの関数を次に直すときに、もとの文も直す
const SOFT = [
  [/^この名前は使えません$/, '名前に「管理人」「運営」「公式」「duari」などは使えません'],
  [/^たくさんさがしました。.*/, '検索の回数が多すぎます。1時間ほど待ってから試してください'],
  [/^多すぎます$/, '回数が多すぎます。少し待ってから試してください'],
  [
    /^(写真の場所|リアクション|モード|色|場所|通知の設定)が正しくありません$/,
    'できませんでした。もう一度試してください'
  ],
  [/また明日どうぞ/, '明日また試してください'],
  [/もう一度どうぞ/, 'もう一度試してください'],
  [/1時間ほどおいてからどうぞ/, '1時間ほど待ってから試してください'],
  [/取り消してからどうぞ/, '取り消してください'],
  [/次の月のノートへどうぞ/, '次の月のノートに書いてください'],
  [/^0時をすぎました。.*/, '日付が変わりました。今日の手紙に書いてください'],
  [/^IDの \. は.*/, '「.」は、最初と最後には使えません。2つ続けても使えません'],
  [
    /(て|で)から(届け|封をし|添え|送り|置き)ましょう/,
    (_, a, b) => `${a}から${{ 送り: '送っ' }[b] || (b === '置き' ? '置い' : b)}てください`
  ],
  [/同意が要ります/, '同意が必要です'],
  [/始められません/, 'ノートを始められません'],
  [/とじて/, '閉じて'],
  [/えらんで/, '選んで'],
  [/さがし/, '探し'],
  [/まちがえ/, '間違え'],
  [/まちがい/, '間違い'],
  [/つくり/, '作り'],
  [/つくっ/, '作っ'],
  [/申しこ/, '申し込'],
  [/くり返し/, '繰り返し'],
  [/なにか/, '何か'],
  [/^いま/, '今']
];
const soft = t => SOFT.reduce((s, [a, b]) => s.replace(a, b), String(t));
// サーバーが理由を返したらその文、それ以外は決まった文
const rpcErr = (fn, error) => {
  console.error(fn, error);
  return error.code === 'P0001' ? soft(error.message) : NETERR;
};
async function rpc(fn, args = {}) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw rpcErr(fn, error);
  if (data && typeof data === 'object' && data.error) throw soft(data.error);
  return data;
}
// 何通あっても全部読む（サーバーは1回に1,000行までしか返さない）
// 書いて送るときの入口。サーバーが、止めた文の回数を数える（2026-12-24 ユーザー決定「注視＋通報で前後も読む」）。SQL を入れる前は、そのまま送る
async function say(fn, args) {
  const { data, error } = await sb.rpc('say', { p_fn: fn, p_args: args });
  if (error?.code === 'PGRST202') return rpc(fn, args);
  if (error) throw rpcErr(fn, error);
  if (data.error) throw soft(data.error);
  return data.ok;
}
async function rpcAll(fn, args = {}) {
  const R = [];
  for (;;) {
    const { data, error } = await within(sb.rpc(fn, args).range(R.length, R.length + 999), 2e4);
    if (error) throw rpcErr(fn, error);
    R.push(...(data || []));
    if ((data || []).length < 1000) return R;
  }
}
// 返事だけが切れて「失敗」に見えたとき、届いていたかを確かめてから決める。同じ物が2つできないように（2026-12-24 総点検85）
const unsure = {};
// 返事が来ないまま待ちつづけない。ms をすぎたら、通信の失敗と同じに扱う（2026-12-27 点検87）
const within = (p, ms) => {
  let t;
  return Promise.race([p, new Promise((_, no) => (t = setTimeout(() => no(NETERR), ms)))]).finally(() =>
    clearTimeout(t)
  );
};
async function sure(key, fn, chk) {
  if (unsure[key]) {
    const r = await within(chk(), 15e3);
    delete unsure[key];
    if (r) return r;
  }
  try {
    return await within(fn(), 2e4);
  } catch (e) {
    if (e !== NETERR) throw e;
    unsure[key] = 1;
    await wait(600);
    let r;
    try {
      r = await within(chk(), 15e3);
      delete unsure[key];
    } catch (_) {
      throw e;
    }
    if (r) return r;
    throw e;
  }
}
// 読みこみ中のしるしと、つながらなかったときの案内は、どの画面もこの2つを使う
const LOAD = `<div class="ld" role="status" aria-label="読み込んでいます"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">${[...Array(8)].map((_, i) => `<path d="M12 3.2v4.6" transform="rotate(${i * 45} 12 12)" opacity="${((i + 2) / 9).toFixed(2)}"/>`).join('')}</svg></div>`;
const failBox = t => `<div class="ngb"><b>${t}</b><button class="btn" data-re>もう一度読み込む</button></div>`;
const RETRY = failBox('つながりませんでした');
const retry = (o, fn) => {
  const b = o && o.querySelector('[data-re]');
  if (b)
    b.onclick = () => {
      b.disabled = true;
      fn();
    };
};
// 読むだけの入口。返事が20秒来なければ、やり直しのボタンへ進む（2026-12-28）
async function q(p) {
  const { data, error } = await within(p, 2e4);
  if (error) {
    console.error(error);
    throw NETERR;
  }
  return data;
}
const urls = {},
  urlAt = {};
async function sign(paths) {
  // 合い鍵は1時間で切れるので（2026-12-26 点検74）、45分たったものは取り直す
  const now = Date.now(),
    need = [...new Set(paths.filter(p => p && !(urlAt[p] > now - 27e5)))];
  if (!need.length) return;
  need.forEach(p => {
    if (!(p in urls)) urls[p] = null;
  });
  // 写真の返事だけが来ないとき、手紙やノートの文まで待たせない。8秒で写真なしで進み、次に取り直す（2026-12-28）
  // 写真の置き場所は2つ。名前が .c1.jpg のように終わるものは Cloudflare（worker/index.js）、ほかは Supabase
  const cf = need.filter(onCf),
    sp = need.filter(p => !onCf(p)),
    jobs = [];
  if (sp.length)
    jobs.push(
      (async () => {
        const { data, error } = await within(sb.storage.from('photos').createSignedUrls(sp, 3600 * 6), 8e3);
        if (error) throw error; // 読めなかった写真は、次にまた取りに行く（2026-12-24 総点検79）
        sp.forEach(p => {
          urlAt[p] = now;
        });
        (data || []).forEach(x => {
          if (x.signedUrl) urls[x.path] = x.signedUrl;
        });
      })()
    );
  for (let i = 0; i < cf.length; i += 200) {
    const part = cf.slice(i, i + 200);
    jobs.push(
      (async () => {
        const l = await within(rpc('photo_links', { p_paths: part }), 8e3);
        part.forEach(p => {
          urlAt[p] = now;
          if (l[p]) urls[p] = CFP + p + l[p];
        });
      })()
    );
  }
  (await Promise.allSettled(jobs)).forEach(r => {
    if (r.status === 'rejected') console.warn(r.reason);
  });
}
const CFP = (NATIVE ? CFG.appUrl : '/') + 'p/',
  onCf = p => /\.c\d+\.(jpg|png)$/.test(p || '');
// 写真を置いて、その名前を返す。サーバーが Cloudflare に置くと決めたときは印をもらって送り、そうでなければ Supabase に置く
async function putPhoto(dir, blob, kind = '') {
  const { data: t, error } = await sb.rpc('photo_put', { p_dir: dir, p_size: blob.size, p_kind: kind || null });
  if (error && error.code !== 'PGRST202') throw error;
  if (t) {
    for (let k = 0; ; k++) {
      let r = null;
      try {
        r = await fetch(CFP + t.path + t.q, { method: 'PUT', body: blob });
      } catch (e) {}
      if (r && (r.ok || r.status === 409)) return t.path; // 409 は、返事が届く前に置けていたとき
      if (k || (r && r.status < 500)) {
        await sb.rpc('photo_fail', { p_path: t.path }); // 送れなかった写真は、1日の枚数と使用量から引く（2026-12-26 点検65）
        throw Error('photo ' + (r ? r.status : 'net'));
      }
      await wait(800);
    }
  }
  const path = `${dir}/${kind ? kind + '-' : ''}${Date.now()}${kind ? '' : '-' + Math.random().toString(36).slice(2, 8)}.${kind === 'gicon-off' ? 'png' : 'jpg'}`;
  const r = await sb.storage
    .from('photos')
    .upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
  if (r.error) throw r.error;
  return path;
}
const src = p => urls[p] || '';
// 端末に残した写真（sw.js）と、ひらいた場所の街の絵（map.js）を消す。ログアウトのとき
const forgetPhotos = async () => {
  try {
    await caches.delete('duari-photos');
    await caches.delete('duari-city');
  } catch (e) {}
};
async function upload(dir, blob, kind) {
  let path;
  try {
    path = await putPhoto(dir, blob, kind);
  } catch (e) {
    console.error(e);
    throw '写真を送れませんでした';
  }
  urls[path] = URL.createObjectURL(blob);
  return path;
}
function mapD(r) {
  const ms = [...(r.diary_members || [])].sort((a, b) => a.pos - b.pos);
  const nick = {};
  (Array.isArray(r.left_members) ? r.left_members : []).forEach(l => {
    if (l && l.id) nick[l.id] = l.nick;
  });
  ms.forEach(m => (nick[m.user_id] = m.nick));
  return {
    id: r.id,
    code: r.code,
    mode: r.mode,
    max: r.max_members,
    delivery: r.delivery,
    vol: r.vol,
    prevId: r.prev_id,
    nextId: r.next_id,
    members: ms.map(m => m.user_id),
    pos: Object.fromEntries(ms.map(m => [m.user_id, m.pos])),
    left: Array.isArray(r.left_members) ? r.left_members : [],
    skipDays: r.skip_days == null ? 0 : r.skip_days,
    nick,
    created: Date.parse(r.created_at),
    closed: r.closed,
    closedBy: r.closed_by_admin ? 'admin' : r.closed_by,
    closedReason: r.closed_reason,
    tz: r.tz,
    cc: r.cc,
    gname: r.gname,
    gcolor: r.gcolor,
    start: r.start_date,
    test: r.is_test
  };
}
function mapP(r) {
  return {
    id: r.id,
    n: r.n,
    day: r.day,
    author: r.author,
    text: r.body ?? null,
    date: r.date,
    at: Date.parse(r.at),
    deliverAt: Date.parse(r.deliver_at),
    weather: r.weather || null,
    tz: r.tz || null,
    cc: r.cc || null,
    photo: r.photo ? { back: r.photo } : null,
    hidden: !!r.hidden,
    ai: !!r.ai,
    full: r.body !== undefined
  };
}
const DSEL = '*,diary_members(user_id,nick,pos)';
function live(specs, cb) {
  let t = null,
    off = false;
  const fire = () => {
    clearTimeout(t);
    if (!off) t = setTimeout(cb, 250);
  };
  const ch = sb.channel('l' + Math.random().toString(36).slice(2));
  specs.forEach(([table, filter]) =>
    ch.on('postgres_changes', { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) }, fire)
  );
  // 線が切れてつなぎ直したら、切れていたあいだの変化は届かないので、1回読み直す
  let on = false;
  ch.subscribe(s => {
    if (s !== 'SUBSCRIBED') return;
    if (on) fire();
    on = true;
  });
  return () => {
    off = true;
    clearTimeout(t);
    sb.removeChannel(ch);
  };
}

/* ---------- ノートの番と一覧 ---------- */
// ahead：今日から何日先の番か（0＝今日）
function holderOf(d, last, ahead = 0) {
  const m = d.members || [];
  if (!last || !m.length) return null;
  const pos = d.pos || {};
  let lp = pos[last.author];
  if (lp == null) {
    const l = (d.left || []).filter(x => x.id === last.author).pop();
    lp = l ? l.pos : null;
  }
  let base = 0;
  if (lp != null) {
    const i = m.findIndex(id => pos[id] > lp);
    base = i < 0 ? 0 : i;
  }
  const steps =
    d.skipDays > 0 && last.date
      ? Math.max(0, Math.floor((dnum(bymd(d)) + ahead - dnum(last.date) - 1) / d.skipDays))
      : 0;
  return m[(base + steps) % m.length];
}
// 書かないまま番が次の人へ回るまでの時間（holderOf と同じ数え方）。回らないノートは null
function turnLeft(d, last) {
  if (d.test || !last || !last.date || !(d.skipDays > 0) || (d.members || []).length < 2) return null;
  const e = dnum(bymd(d)) - dnum(last.date),
    n = e < 1 ? d.skipDays : d.skipDays - 1 - ((e - 1) % d.skipDays),
    [h, m] = tzTime(Date.now(), baseTz(d)).split(':').map(Number);
  return (n * 1440 + 1440 - h * 60 - m) * 6e4;
}
// 次の交代：あと何ミリ秒で、だれの番になるか（書かないままのとき）。回らないノートは null
function turnNext(d, last) {
  const ms = turnLeft(d, last);
  // turnLeft は分まで。秒を落として足さないと、交代の時刻が 24:00 にならず、30秒後に 23:59 と出る
  return ms ? { ms, at: Math.floor(Date.now() / 6e4) * 6e4 + ms, who: holderOf(d, last, Math.ceil(ms / 864e5)) } : null;
}
function state(d, pages) {
  const ms = d.members || [];
  if (d.closed) return { k: 'closed' };
  if (ms.length < 2) return { k: 'wait', canFirst: !pages.length && d.mode !== 'random' };
  if (TEST && d.test) {
    const t = dayOf(d, pages, bymd(d));
    if (startOf(d, pages) && t > totalOf(d, pages)) return { k: 'full' };
    return { k: 'mine', today: t, as: holderOf(d, pages[pages.length - 1]) || me };
  }
  const today = dayOf(d, pages, bymd(d));
  if (startOf(d, pages) && today > totalOf(d, pages)) return { k: 'full' };
  const last = pages[pages.length - 1];
  if (last && (last.deliverAt || 0) > Date.now())
    return { k: 'transit', mine: last.author === me, to: holderOf(d, last), today };
  const h = holderOf(d, last);
  if (h && h !== me) return { k: 'theirs', holder: h, today };
  if (d.mode !== 'pair' && d.mode !== 'group' && pages.some(p => p.author === me && p.date === bymd(d)))
    return { k: 'tomorrow', today };
  return { k: 'mine', today };
}
// 自分が届けたページを、サーバーに聞き直す前に一覧とホームへ映す（2026-12-27 点検87）
function wroteInfo(d, p) {
  infoAt = ++infoN;
  if (info[d.code]) info[d.code] = { d, last: p, st: state(d, [p]), unread: false, go: false };
}
const go = code => {
  if (location.hash === '#d-' + code) route();
  else location.hash = 'd-' + code;
};
// 時間のかかる仕事のあとで画面を移すとき：待っているあいだに自分でほかの画面へ移っていたら、連れもどさない
const stayed = () => {
  const h = location.hash;
  return () => location.hash === h;
};
function joinByCode(v, btn) {
  guard(async () => {
    const at = stayed();
    const c = String(v || '')
      .replace(/\s/g, '')
      .toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(c)) throw '6文字の合言葉を入力してください';
    const r = await rpc('join_diary', { p_code: c });
    approved = true;
    if (r.invite) {
      tell('ようこそ。ノートをはじめられるようになりました');
      if (at()) location.hash = 'start';
      return;
    }
    if (at()) go(r.code);
  }, btn);
}
// 招待制はやめた（2026-12-24 ユーザー決定）。これが出るのは、管理人が新しい登録を止めているときと、上限の人数に届いたときだけ
const INVITE_ONLY = '<b>今は新しい登録を受け付けていません</b>友だちからノートのリンクか合言葉をもらった人は使えます。';

// いちばん新しいページの見出しだけを読む（2026-12-22）。サーバーにまだ無いときは、前の読み方にもどす
const lastPages = ids => rpc('page_last', { p_ids: ids }).catch(() => rpc('page_heads', { p_ids: ids }));
let infoN = 0,
  infoAt = 0; // 後から読みはじめたほうを残す。おそい返事で、番を前にもどさない（2026-12-27 点検87）
async function refreshInfo() {
  const no = ++infoN;
  const mine = await q(sb.from('diary_members').select('diary_id').eq('user_id', me));
  const ids = mine.map(x => x.diary_id);
  const next = {};
  if (ids.length) {
    const [ds, heads] = await Promise.all([q(sb.from('diaries').select(DSEL).in('id', ids)), lastPages(ids)]);
    const lastBy = {};
    (heads || []).forEach(h => {
      const p = mapP(h);
      if (!lastBy[h.diary_id] || lastBy[h.diary_id].n < p.n) lastBy[h.diary_id] = p;
    });
    for (const r of ds) {
      const d = mapD(r);
      const last = lastBy[d.id] || null;
      next[d.code] = { d, last, st: state(d, last ? [last] : []) };
    }
  }
  if (no < infoAt) return;
  infoAt = no;
  // 一番上への固定は、次の月のノートへ1回だけ引きつぐ（2026-12-24 総点検108）
  {
    const mv = ls.get('pinmv', {});
    let pins = ls.get('pins', []),
      ch = false;
    for (const c of [...pins]) {
      const n = next[c] && Object.keys(next).find(k => next[k].d.id === next[c].d.nextId);
      if (!n || mv[c]) continue;
      mv[c] = 1;
      ch = true;
      pins = [...new Set(pins.map(x => (x === c ? n : x)))];
    }
    if (ch) {
      ls.set('pins', pins);
      ls.set('pinmv', mv);
    }
  }
  info = next;
  await loadProfiles(Object.values(info).flatMap(i => i.d.members || []));
  for (const [c, i] of Object.entries(info)) {
    const op = ls.get('opened-' + c, {});
    const l = i.last;
    const unread = l && l.author !== me && (l.deliverAt || 0) <= Date.now() && !op[l.n];
    i.unread = unread;
    i.go = i.st.k === 'mine' || !!unread;
  }
  iconN();
  tabDot();
}
