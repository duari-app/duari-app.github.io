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
const logo = `<span class="logo"><img class="lgm" src="mark.png" alt=""><span class="lgt">Duari</span></span>`;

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
