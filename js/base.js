// どの画面でも使う道具：日付・文字・アイコンの絵・いまの状態（どの画面か、だれか）

const $ = s => document.querySelector(s);
const app = $('#app');
const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
const ls = {
  get(k, v) {
    try {
      const x = localStorage.getItem('duari:' + k);
      return x == null ? v : JSON.parse(x);
    } catch (e) {
      return v;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('duari:' + k, JSON.stringify(v));
    } catch (e) {}
  }
};
const ymd = (d = new Date()) =>
  d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const WD = '日月火水木金土';
// 名前の1文字目。絵文字は2つ分の文字でできているので、切らずに取る（2026-12-24 総点検81）
const ch1 = n => {
  n = String(n || '');
  try {
    for (const x of new Intl.Segmenter('ja').segment(n)) return x.segment;
  } catch (e) {}
  return [...n][0] || '';
};
const jd = s => {
  const [y, m, d] = String(s).split('-').map(Number);
  return `${m}月${d}日（${WD[new Date(y, m - 1, d).getDay()]}）`;
};
const LIMIT = 400;
// 手紙がひらく時刻。2026-12-25の手紙から21時、その前の日の手紙は20時（サーバーの _open_at と同じ）。ストアの審査のアカウントだけ、待たずに読める（0時）
let OPEN_NOW = false;
const openH = (d = new Date()) => (OPEN_NOW ? 0 : ymd(d) < '2026-12-25' ? 20 : 21);
const nextDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
const isOpen = () => new Date().getHours() >= openH();
let TEST = false,
  TOFF = 0,
  banned = new Set(),
  amBanned = false,
  banUntil = null;
const _realNow = Date.now.bind(Date);
const per = d => Math.max(2, (d && d.max) || 2);
const dnum = ymdS => {
  const [y, m, dd] = String(ymdS).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, dd) / 864e5);
};
const startOf = (d, pages) => d.start || (pages && pages[0] && pages[0].date) || null;
const dayOf = (d, pages, date) => {
  const st = startOf(d, pages);
  return st ? dnum(date) - dnum(st) + 1 : 1;
};
// 日記がどのページ（何日目）に入るか：書いた時刻を、いまのノートの日付の基準の日付にして決める（基準を変えたら並べ直る。2026-12-20）
const pDay = (p, d, pages) => {
  if (p.at && isFinite(p.at) && startOf(d, pages)) {
    const x = dayOf(d, pages, ymdIn(baseTz(d), p.at));
    return Math.max(1, Math.min(totalOf(d, pages), x));
  }
  return p.day || dayOf(d, pages, p.date);
};
const ymdIn = (tz, t = Date.now()) => {
  try {
    const pr = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz || undefined,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date(t));
    const g = k => pr.find(x => x.type === k).value;
    return `${g('year')}-${g('month')}-${g('day')}`;
  } catch (e) {
    return ymd(new Date(t));
  }
};
const baseTz = d => (d && d.tz) || (d && prof[(d.members || [])[0]]?.tz) || myTz;
const baseCc = d => (d && d.cc) || (d && prof[(d.members || [])[0]]?.cc) || TZC[baseTz(d)] || '';
const bymd = d => ymdIn(baseTz(d));
const totalOf = (d, pages) => {
  const st = startOf(d, pages) || bymd(d);
  const [y, m, dd] = st.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate() - dd + 1;
};
const monthOf = (d, pages) => {
  const st = startOf(d, pages) || bymd(d);
  return +st.split('-')[1];
};
const WX = { sun: ['晴れ', '☀️'], cloud: ['くもり', '☁️'], rain: ['雨', '☔️'], snow: ['雪', '❄️'] };
const COLORS = ['#9a4a4f', '#a07c45', '#4f7a68', '#4c6488', '#75618c', '#a0687a', '#4f7f8a', '#77736c'];
const GCOLORS = ['#2f2f2f', '#6b5a48', '#27395c', '#8e2430', '#3f7d6e', '#8a5cb0'];
const MODE = { pair: '2人', group: 'グループ', random: '知らない人' };
// 通報の理由（2026-12-24 ユーザー「7つとも直す」で足した）。「命が心配」「18歳未満が心配」は、管理人へのメールが【急ぎ】になる（SQL の _report_mail と同じ言葉）
const WHY = [
  'いやがらせ・脅し',
  '性的な内容',
  '18歳未満が心配',
  '命が心配',
  '個人情報を聞かれた・書かれた',
  '闇バイト・薬物などの誘い',
  'その他'
];
// 通報の理由を聞いて送る。通報の入口は、どれもこれを使う
async function askWhy(what, send, more = '') {
  let why = '';
  if (
    !(await ask(`<b>${what}を通報しますか？</b>相手には伝わりません。${more}`, '通報', {
      opts:
        WHY.map((w, i) => `<label><input type="radio" name="why" value="${i}">${w}</label>`).join('') +
        '<input type="text" id="whyT" maxlength="50" placeholder="詳しく（書かなくても送れます）" aria-label="詳しく">',
      check: () => {
        const e = document.querySelector('input[name=why]:checked');
        if (!e) {
          tell('理由を選んでください');
          return false;
        }
        // 「その他」だけ、書いた事情を付ける（サーバーは60字まで）
        const t = $('#whyT').value.trim();
        why = WHY[+e.value];
        if (why === 'その他' && t) why += '：' + t;
        return true;
      }
    }))
  )
    return;
  guardLite(async () => {
    await send(why);
    if (why === '命が心配')
      explain(
        '<b>通報しました</b>命の危険があるときは、今すぐ電話してください。海外では、その国の緊急の番号へかけてください。<span class="tels"><a href="tel:110">警察<i>110</i></a><a href="tel:119">救急<i>119</i></a></span>'
      );
    else tell('通報しました');
  });
}
// 受付時間は、厚生労働省の「電話相談」の一覧で確かめた（2026-12-25）
// つらい気持ちが書かれたとき、止めずに、話せるところをそっと出す。端末の中だけで見て、記録もだれかに知らせることもしない
const CARE =
  /死にたい(?!(くらい|ぐらい|ほど))|しにたい(?!(くらい|ぐらい|ほど))|消えてしまいたい|消えたい|いなくなりたい|自殺したい|リストカット|リスカ|自分を傷つけ/;
function care(ta) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'linkbtn care';
  b.textContent = '話を聞いてくれるところ';
  b.hidden = true;
  b.onclick = () =>
    explain(
      '<b>話を聞いてくれるところ</b>電話は無料です。<span class="tels"><a href="tel:0120061338">#いのちSOS<i>0120-061-338・24時間</i></a><a href="tel:0120279338">よりそいホットライン<i>0120-279-338・24時間</i></a><a href="tel:0120997777">チャイルドライン（18歳まで）<i>0120-99-7777・16〜21時（12/29〜1/3は休み）</i></a><a href="https://findahelpline.com/" target="_blank" rel="noopener">海外にいるとき<i>findahelpline.com</i></a></span>'
    );
  const f = () => {
    b.hidden = !CARE.test(ta.value);
  };
  ta.addEventListener('input', f);
  f();
  return b;
}
const hue = id => {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
};
const left = ms => {
  const n = Math.ceil(ms / 6e4),
    h = Math.floor(n / 60);
  return h ? `${h}時間${n % 60 ? `${n % 60}分` : ''}` : `${n}分`;
};
const roughly = ms => (ms < 36e5 ? `${Math.ceil(ms / 6e4)}分` : `${Math.floor(ms / 36e5)}時間`);
// 1日より先の期限は、見ている人の国の日と時刻で言う（「あと31時間」は計算がいるため。時差のある2人でも、それぞれの時刻で正しい。2026-12-25）
const byWhen = ms => {
  const t = new Date(Math.floor(Date.now() / 6e4) * 6e4 + ms),
    mid = !t.getHours() && !t.getMinutes(); // 0:00は、前の日の24:00と言う
  if (mid) t.setDate(t.getDate() - 1);
  const n = dnum(ymd(t)) - dnum(ymd());
  return `${['今日', '明日', 'あさって'][n] || md(t)}の${mid ? '24:00' : hm(t)}`;
};
// 今年でない日づけには、年を付ける
const md = d =>
  `${d.getFullYear() === new Date().getFullYear() ? '' : d.getFullYear() + '/'}${d.getMonth() + 1}/${d.getDate()}`;
const hm = d => d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
const when = t => {
  if (!t) return '';
  const d = new Date(t),
    n = new Date();
  if (ymd(d) === ymd(n)) return hm(d);
  const y = new Date(n);
  y.setDate(n.getDate() - 1);
  if (ymd(d) === ymd(y)) return '昨日';
  return md(d);
};
const IC = {
  letter:
    '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 7.6V18a1.6 1.6 0 0 0 1.6 1.6h14.8A1.6 1.6 0 0 0 21 18V7.6l-9 6.3z" fill="currentColor"/><path d="M3.3 5.5a1.6 1.6 0 0 1 1.3-.7h14.8a1.6 1.6 0 0 1 1.3.7L12 11.6z" fill="currentColor"/></svg>',
  pen: '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M15.2 4.3a2.6 2.6 0 0 1 3.7 0l.8.8a2.6 2.6 0 0 1 0 3.7L9.2 19.3 4 20.5l1.2-5.2z" fill="currentColor"/><path d="M13.6 5.9l4.5 4.5" stroke="#fff" stroke-width="1.6"/></svg>',

  note: '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" fill="currentColor"/><path d="M5 17a3 3 0 0 1 3-3h11" stroke="var(--bg)" stroke-width="1.6" fill="none"/></svg>',

  user: '<svg viewBox="0 0 24 24" width="26" height="26"><circle cx="12" cy="8" r="4" fill="currentColor"/><path d="M4 21a8 8 0 0 1 16 0z" fill="currentColor"/></svg>',
  add: '<svg viewBox="0 0 24 24"><path d="M12 4v16M4 12h16" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',

  back: '<svg class="i" viewBox="0 0 12 20" width="12" height="20"><path d="M10.5 1.5 2 10l8.5 8.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  more: '<svg class="i" viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><circle cx="5.5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="18.5" cy="12" r="1.8"/></svg>',
  up: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 19V5.5M6 11.200l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',

  close:
    '<svg class="i" viewBox="0 0 16 16" width="16" height="16"><path d="M2 2l12 12M14 2 2 14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',

  search:
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.4 15.4 20.5 20.5"/></svg>',
  place:
    '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 21.5s-7-6.2-7-11.6a7 7 0 0 1 14 0c0 5.4-7 11.6-7 11.6z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="12" cy="9.8" r="2.6" fill="currentColor"/></svg>',

  bell: '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.7h-15z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 20.2a2.2 2.2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  talk: '<svg viewBox="0 0 24 24" width="17" height="17"><path d="M4 5h16v11.5h-8.5L7 20.2v-3.7H4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  opened:
    '<svg viewBox="0 0 24 24" width="13" height="13"><path d="M3.5 10 12 3.8l8.5 6.2v10h-17zM3.8 10.4 12 15.6l8.2-5.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  cam: '<svg viewBox="0 0 24 24" width="17" height="17"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z" fill="none" stroke="#fff" stroke-width="1.9" stroke-linejoin="round"/><circle cx="12" cy="13" r="3.2" fill="none" stroke="#fff" stroke-width="1.9"/></svg>',
  pin: '<svg viewBox="0 0 16 16" width="13" height="13"><path d="M5 1.5h6l-1 4 2.5 2.5h-9L6 5.5zM8 8v6.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  star: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6-4.5-4.2 6.1-.8z"/></svg>',
  starOn:
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6-4.5-4.2 6.1-.8z"/></svg>',
  trash:
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.8 12.500h9.400L17.500 7M10.200 10.500v5.500M13.800 10.500v5.500"/></svg>',
  check:
    '<svg viewBox="0 0 24 24" width="24" height="24"><path d="m5.500 12.500 4.500 4.500L18.500 7.500" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  kbd: '<svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="11" rx="2.500"/><path d="M6.500 8h.1M10.200 8h.1M13.900 8h.1M17.500 8h.1M8.500 11.500h7M9.500 18.500l2.500 2 2.500-2"/></svg>',
  loc: '<svg viewBox="0 0 24 24" width="23" height="23"><path d="M20.500 3.500 3.500 10.800l7.200 2.500 2.500 7.200z" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linejoin="round"/></svg>',
  chev: '<svg viewBox="0 0 8 14" width="8" height="14"><path d="m1 1 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
const hideSplash = () => window.hideSplash && window.hideSplash(); // 起動画面の動きは index.html の #splash のすぐ下
// ロゴの輪の絵（mark.png を228pxに縮めた物）。別のファイルにすると、読みこみに失敗したとき絵だけ消えるので、ここに入れておく（2026-12-28）
const LOGO_IMG =
  'data:image/webp;base64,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';
const logo = `<span class="logo"><img class="lgm" src="${LOGO_IMG}" alt=""><span class="lgt">Duari</span></span>`;

const CFG = window.DUARI_CONFIG || {};
// テスト係の入口（duari-test1〜duari-test7・duari-zagros.pages.dev。worker/seat.js）。中身は本番と同じで、その名前のアカウントだけがログインできる
const SEAT = (location.hostname.match(/^(?:duari-)?(test[1-7]|zagros)\.(?:duari\.workers|pages)\.dev$/) || [])[1] || '';
const seatOK = em => !SEAT || String(em || '').includes(`+${SEAT}@`);
// テスト係の入口から送る招待も、本番のアドレスにする
const APP_URL = CFG.appUrl || (SEAT ? 'https://app.duari.workers.dev/' : location.origin + location.pathname);
const NOSETUP = 'まだ準備ができていません（config.js に Supabase の情報が入っていません）。';
const NOCONN = 'つながりませんでした。アプリをひらき直してください。';
let sb = null,
  ready = false,
  failMsg = '',
  user = null,
  me = '',
  isOwner = false,
  noAdminYet = false,
  approved = false;
let view = '',
  unsub = [],
  tick = null,
  cur = {},
  info = {},
  prof = {},
  blocks = [],
  query = '';
const myProf = () => prof[me] || {};
// iPhoneアプリ版（app/）の中で動いているか
const NATIVE = !!window.Capacitor?.isNativePlatform?.();
// 知らない人とのノートと、みんなの日記からの申しこみ。最初のアプリ版には入れない（2026-12-24 ユーザー「一回それで行こう」）
const STRANGERS = !NATIVE;
const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent),
  STANDALONE = NATIVE || !!navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const IOS_BROWSER = IS_IOS && !STANDALONE;
// アドレスの # から後ろを消す（履歴は増やさない）
const dropHash = () => history.replaceState(null, '', location.pathname + location.search);
const wait = ms => new Promise(r => setTimeout(r, ms));
const report = n =>
  askWhy(
    'このページ',
    w => rpc('report_page', { p_diary: cur.d.id, p_n: n, p_reason: w }),
    '前後4ページずつの文も、管理人に届きます。'
  );

// 知らない人には、いつそこにいたかを細かく見せない（2026-12-24）
const dago = t => {
  const n = (Date.now() - t) / 864e5;
  return n < 7 ? '1週間以内' : n < 31 ? '1か月以内' : '1か月以上前';
};
const dday = t => {
  if (!t) return '—';
  const d = new Date(t);
  return md(d);
};
const dt = t => {
  if (!t) return '—';
  const d = new Date(t);
  return `${md(d)} ${hm(d)}`;
};
// 届いた日時。今日は時刻だけ、昨日は「昨日 17:42」
const dtWhen = t => {
  const w = when(t),
    d = new Date(t);
  return w === '昨日' ? `昨日 ${hm(d)}` : ymd(d) === ymd(new Date()) ? w : dt(t);
};
