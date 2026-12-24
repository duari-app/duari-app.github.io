/* Duari（交換日記）— Supabase 版
   画面は Claude の試作品（artifact 版）を引き継ぎ、保存とログインを Supabase に置き換えたもの。 */
{
const $=s=>document.querySelector(s);
const app=$('#app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ls={get(k,v){try{const x=localStorage.getItem('duari:'+k);return x==null?v:JSON.parse(x)}catch(e){return v}},set(k,v){try{localStorage.setItem('duari:'+k,JSON.stringify(v))}catch(e){}}};
const ymd=(d=new Date())=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const WD='日月火水木金土';
// 名前の1文字目。絵文字は2つ分の文字でできているので、切らずに取る（2026-12-24 総点検81）
const ch1=n=>{n=String(n||'');try{for(const x of new Intl.Segmenter('ja').segment(n))return x.segment}catch(e){}return [...n][0]||''};
const jd=s=>{const[y,m,d]=String(s).split('-').map(Number);return `${m}月${d}日（${WD[new Date(y,m-1,d).getDay()]}）`};
const LIMIT=400;
let TEST=false,TOFF=0,banned=new Set(),amBanned=false,banUntil=null;const _realNow=Date.now.bind(Date);
const per=d=>Math.max(2,(d&&d.max)||2);
const dnum=ymdS=>{const [y,m,dd]=String(ymdS).split('-').map(Number);return Math.round(Date.UTC(y,m-1,dd)/864e5)};
const startOf=(d,pages)=>d.start||(pages&&pages[0]&&pages[0].date)||null;
const dayOf=(d,pages,date)=>{const st=startOf(d,pages);return st?dnum(date)-dnum(st)+1:1};
// 日記がどのページ（何日目）に入るか：書いた時刻を、いまのノートの日付の基準の日付にして決める（基準を変えたら並べ直る。2026-12-20）
const pDay=(p,d,pages)=>{if(p.at&&isFinite(p.at)&&startOf(d,pages)){const x=dayOf(d,pages,ymdIn(baseTz(d),p.at));return Math.max(1,Math.min(totalOf(d,pages),x))}return p.day||dayOf(d,pages,p.date)};
const ymdIn=(tz,t=Date.now())=>{try{const pr=new Intl.DateTimeFormat('en-CA',{timeZone:tz||undefined,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(t));const g=k=>pr.find(x=>x.type===k).value;return `${g('year')}-${g('month')}-${g('day')}`}catch(e){return ymd(new Date(t))}};
const baseTz=d=>(d&&d.tz)||(d&&prof[(d.members||[])[0]]?.tz)||myTz;
const baseCc=d=>(d&&d.cc)||(d&&prof[(d.members||[])[0]]?.cc)||TZC[baseTz(d)]||'';
const bymd=d=>ymdIn(baseTz(d));
const totalOf=(d,pages)=>{const st=startOf(d,pages)||bymd(d);const [y,m,dd]=st.split('-').map(Number);return new Date(Date.UTC(y,m,0)).getUTCDate()-dd+1};
const monthOf=(d,pages)=>{const st=startOf(d,pages)||bymd(d);return +st.split('-')[1]};
const TOPICS=['今日いちばん長く見ていたもの','最近ちょっと笑ったこと','子どものころ好きだった味','いま窓の外に見えるもの','最近買ってよかったもの','行ってみたい場所とその理由','今週がんばったこと','眠る前によく考えること','好きな季節の匂い','最近聴いている音楽','ひとつだけ魔法が使えたら','今日の天気と気分','最近覚えた言葉','もらってうれしかった言葉','休みの日の理想の過ごし方','いまの自分に点数をつけるなら','最近気になっているもの','昔の自分に言いたいこと','好きな道や景色','明日楽しみにしていること'];
const topicFor=(code,n)=>{let h=0;for(const c of code+n)h=(h*31+c.charCodeAt(0))>>>0;return TOPICS[h%TOPICS.length]};
const WX={sun:['晴れ','☀️'],cloud:['くもり','☁️'],rain:['雨','☔️'],snow:['雪','❄️']};
const COLORS=['#9a4a4f','#a07c45','#4f7a68','#4c6488','#75618c','#a0687a','#4f7f8a','#77736c'];
const GCOLORS=['#2f2f2f','#6b5a48','#27395c','#8e2430','#3f7d6e','#8a5cb0'];
const MODE={pair:'2人',group:'グループ',random:'知らない人',solo:'1人'};
// 通報の理由（2026-12-24 ユーザー「7つとも直す」で足した）。「命が心配」「18歳未満が心配」は、管理人へのメールが【急ぎ】になる（SQL の _report_mail と同じ言葉）
const WHY=['いやがらせ・脅し','性的な内容','18歳未満が心配','命が心配','個人情報を聞かれた・書かれた','闇バイト・薬物などのさそい','その他'];
// 通報の理由を聞いて送る。通報の入口は、どれもこれを使う
async function askWhy(what,more,send){let why='';if(!send){send=more;more=''}
  if(!await ask(`<b>${what}を通報</b>相手には伝わりません。${more}`,'通報',{opts:WHY.map((w,i)=>`<label><input type="radio" name="why" value="${i}">${w}</label>`).join(''),check:()=>{const e=document.querySelector('input[name=why]:checked');if(!e){tell('理由を選んでください');return false}why=WHY[+e.value];return true}}))return;
  guardLite(async()=>{await send(why);if(why==='命が心配')explain('<b>通報しました</b>いま命があぶないときは、待たずに警察（110）か救急（119）へ。日本の外では、その国の番号へ電話してください。');else tell('通報しました')})}
// つらい気持ちが書かれたとき、止めずに、話せるところをそっと出す。端末の中だけで見て、記録もだれかに知らせることもしない
const CARE=/死にたい(?!(くらい|ぐらい|ほど))|しにたい(?!(くらい|ぐらい|ほど))|消えてしまいたい|消えたい|いなくなりたい|自殺したい|リストカット|リスカ|自分を傷つけ/;
function care(ta){const b=document.createElement('button');b.type='button';b.className='linkbtn care';b.textContent='話を聞いてくれるところ';b.hidden=true;
  b.onclick=()=>explain('<b>話を聞いてくれるところ</b>電話は無料です。<span class="tels"><a href="tel:0120061338">#いのちSOS<i>0120-061-338</i></a><a href="tel:0120279338">よりそいホットライン<i>0120-279-338</i></a><a href="tel:0120997777">チャイルドライン（18歳まで）<i>0120-99-7777</i></a><a href="https://findahelpline.com/" target="_blank" rel="noopener">日本の外にいるとき<i>findahelpline.com</i></a></span>');
  const f=()=>{b.hidden=!CARE.test(ta.value)};ta.addEventListener('input',f);f();return b}
const hue=id=>{let h=0;for(const c of String(id))h=(h*31+c.charCodeAt(0))>>>0;return h};
const left=ms=>{const h=Math.floor(ms/36e5),m=Math.ceil(ms%36e5/6e4);return h?`${h}時間${m}分`:`${m}分`};
const when=t=>{if(!t)return '';const d=new Date(t),n=new Date();if(ymd(d)===ymd(n))return d.getHours()+':'+String(d.getMinutes()).padStart(2,'0');const y=new Date(n);y.setDate(n.getDate()-1);if(ymd(d)===ymd(y))return '昨日';return `${d.getMonth()+1}/${d.getDate()}`};
const IC={
 letter:'<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 7.6V18a1.6 1.6 0 0 0 1.6 1.6h14.8A1.6 1.6 0 0 0 21 18V7.6l-9 6.3z" fill="currentColor"/><path d="M3.3 5.5a1.6 1.6 0 0 1 1.3-.7h14.8a1.6 1.6 0 0 1 1.3.7L12 11.6z" fill="currentColor"/></svg>',
 pen:'<svg viewBox="0 0 24 24" width="26" height="26"><path d="M15.2 4.3a2.6 2.6 0 0 1 3.7 0l.8.8a2.6 2.6 0 0 1 0 3.7L9.2 19.3 4 20.5l1.2-5.2z" fill="currentColor"/><path d="M13.6 5.9l4.5 4.5" stroke="#fff" stroke-width="1.6"/></svg>',
 home:'<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3.5 10.6 12 3.5l8.5 7.1V20a1 1 0 0 1-1 1h-5v-6h-5v6h-5a1 1 0 0 1-1-1z" fill="currentColor"/></svg>',
 moon:'<svg viewBox="0 0 24 24" width="26" height="26"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" fill="currentColor"/></svg>',
 note:'<svg viewBox="0 0 24 24" width="26" height="26"><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" fill="currentColor"/><path d="M5 17a3 3 0 0 1 3-3h11" stroke="var(--bg)" stroke-width="1.6" fill="none"/></svg>',
 pin:'<svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 22s-7-6.6-7-12a7 7 0 0 1 14 0c0 5.4-7 12-7 12z" fill="currentColor"/><circle cx="12" cy="10" r="2.6" fill="var(--bg)"/></svg>',
 user:'<svg viewBox="0 0 24 24" width="26" height="26"><circle cx="12" cy="8" r="4" fill="currentColor"/><path d="M4 21a8 8 0 0 1 16 0z" fill="currentColor"/></svg>',
 add:'<svg viewBox="0 0 24 24"><path d="M12 4v16M4 12h16" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
 dmark:'<img class="mk" src="mark.png" alt="">',
 back:'<svg class="i" viewBox="0 0 12 20" width="12" height="20"><path d="M10.5 1.5 2 10l8.5 8.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 more:'<svg class="i" viewBox="0 0 24 24" width="26" height="26"><circle cx="12" cy="12" r="10.2" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="7.3" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="16.7" cy="12" r="1.5" fill="currentColor"/></svg>',
 help:'<svg class="i" viewBox="0 0 24 24" width="26" height="26"><circle cx="12" cy="12" r="10.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M9.2 9.3a2.9 2.9 0 0 1 5.6 1.1c0 1.9-2.8 2.3-2.8 4.1" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="17.6" r="1.1" fill="currentColor"/></svg>',
 close:'<svg class="i" viewBox="0 0 16 16" width="16" height="16"><path d="M2 2l12 12M14 2 2 14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
 home:'<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 10.6 12 3.5l9 7.1V20a1 1 0 0 1-1 1h-5.2v-6.2H9.2V21H4a1 1 0 0 1-1-1z" fill="currentColor"/></svg>', shelf:'<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3.5 4h4v16h-4zM9.5 4h4v16h-4z" fill="currentColor"/><path d="m15.3 5.3 3.7-1 3.7 14.8-3.7 1z" fill="currentColor"/></svg>',
 search:'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.4 15.4 20.5 20.5"/></svg>',
 place:'<svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 21.5s-7-6.2-7-11.6a7 7 0 0 1 14 0c0 5.4-7 11.6-7 11.6z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="12" cy="9.8" r="2.6" fill="currentColor"/></svg>',
 plus:'<svg viewBox="0 0 24 24" width="26" height="26"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M12 7v10M7 12h10" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
 shield:'<svg viewBox="0 0 24 24" width="26" height="26"><path d="m12 2.5 8 3.2v6c0 4.9-3.4 8.8-8 10.1-4.6-1.3-8-5.2-8-10.1v-6z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>',
 bell:'<svg viewBox="0 0 24 24" width="24" height="24"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.7h-15z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 20.2a2.2 2.2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
 talk:'<svg viewBox="0 0 24 24" width="17" height="17"><path d="M4 5h16v11.5h-8.5L7 20.2v-3.7H4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
 opened:'<svg viewBox="0 0 24 24" width="13" height="13"><path d="M3.5 10 12 3.8l8.5 6.2v10h-17zM3.8 10.4 12 15.6l8.2-5.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
 rxface:'<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="10" r="1.2" fill="currentColor"/><circle cx="15" cy="10" r="1.2" fill="currentColor"/><path d="M8.3 14.2c1 1.4 2.2 2 3.7 2s2.7-.6 3.7-2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
 cam:'<svg viewBox="0 0 24 24" width="17" height="17"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z" fill="none" stroke="#fff" stroke-width="1.9" stroke-linejoin="round"/><circle cx="12" cy="13" r="3.2" fill="none" stroke="#fff" stroke-width="1.9"/></svg>',
 env:'<svg viewBox="0 0 48 36" width="56" height="42"><rect x="2" y="2" width="44" height="32" rx="4" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="m3 4 21 16L45 4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/></svg>',
 pin:'<svg viewBox="0 0 16 16" width="13" height="13"><path d="M5 1.5h6l-1 4 2.5 2.5h-9L6 5.5zM8 8v6.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>',
 star:'<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6-4.5-4.2 6.1-.8z"/></svg>',
 starOn:'<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6-4.5-4.2 6.1-.8z"/></svg>',
 chev:'<svg viewBox="0 0 8 14" width="8" height="14"><path d="m1 1 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
const hideSplash=()=>window.hideSplash&&window.hideSplash(); // 起動画面の動きは index.html の #splash のすぐ下
const logo=`<span class="logo"><img class="lgm" src="mark.png" alt=""><span class="lgt">Duari</span></span>`;

const CFG=window.DUARI_CONFIG||{};
const APP_URL=CFG.appUrl||(location.origin+location.pathname);
const NOSETUP='まだ準備ができていません（config.js に Supabase の情報が入っていません）。';
const NOCONN='つながりませんでした。ひらき直してください。';
let sb=null,ready=false,failMsg='',user=null,me='',isOwner=false,noAdminYet=false,approved=false;
let view='',unsub=[],tick=null,cur={},myList=[],info={},prof={},blocks=[],query='';
const myProf=()=>prof[me]||{};
const IS_IOS=/iPhone|iPad|iPod/.test(navigator.userAgent),STANDALONE=!!navigator.standalone||matchMedia('(display-mode: standalone)').matches;
const PUSH_OK='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window&&!!CFG.vapid;
let swReg=null;if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').then(r=>swReg=r).catch(e=>console.warn(e));
const b64u=x=>{const b=atob((x+'='.repeat((4-x.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(b,c=>c.charCodeAt(0))};
const pushIsOn=()=>PUSH_OK&&Notification.permission==='granted'&&!!ls.get('push',0);
async function pushSave(ask){
  if(!PUSH_OK)throw IS_IOS&&!STANDALONE?'ホーム画面のDuariからオンにできます':'このスマホのブラウザは通知に対応していません';
  if(ask){const r=await Notification.requestPermission();if(r!=='granted')throw 'スマホの設定アプリで、Duariの通知を許可してください'}
  const reg=swReg||await navigator.serviceWorker.ready;let sub=await reg.pushManager.getSubscription();
  if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64u(CFG.vapid)});
  const j=sub.toJSON();await rpc('save_push_sub',{p_endpoint:j.endpoint,p_p256dh:j.keys.p256dh,p_auth:j.keys.auth});ls.set('push',1);
}
async function pushOff(){ls.set('push',0);try{const reg=swReg||await navigator.serviceWorker.ready;const sub=await reg.pushManager.getSubscription();if(sub){await rpc('delete_push_sub',{p_endpoint:sub.endpoint}).catch(()=>{});await sub.unsubscribe()}}catch(e){console.warn(e)}}
// ログアウト：書きかけを端末に残さない。通知も止める。同じ人がまたログインしたら、通知は元にもどす（2026-12-24 総点検86）
const DRAFT=/^duari:(tdraft|draft|wx|lmd)-/,lsKeys=re=>{try{return Object.keys(localStorage).filter(k=>re.test(k))}catch(e){return []}};
const hasDraft=()=>lsKeys(/^duari:(tdraft|draft|lmd)-/).some(k=>ls.get(k.slice(6),''));
async function leaveDev(){
  lsKeys(DRAFT).forEach(k=>localStorage.removeItem(k));if(readsOK)lsKeys(/^duari:(opened-|ltRead$)/).forEach(k=>localStorage.removeItem(k));
  if(!pushIsOn())return;ls.set('pushWas',me);ls.set('push',0);
  try{const sub=await (swReg||await navigator.serviceWorker.ready).pushManager.getSubscription();if(sub)await rpc('delete_push_sub',{p_endpoint:sub.endpoint}).catch(()=>sub.unsubscribe())}catch(e){console.warn(e)}}
// 読んだ印をサーバーにも残し、スマホを変えても未読に戻らないようにする（2026-12-24 総点検87）。サーバーが古いあいだは、端末の印だけで動く
let readsOK=false;
const markRead=keys=>{if(readsOK&&keys.length)rpc('mark_read',{p_keys:keys}).catch(()=>{})};
function mergeReads(r){
  if(!r)return;readsOK=true;const up=[],sn=r.n||{},sl=r.l||[];
  lsKeys(/^duari:opened-/).forEach(k=>{const c=k.slice(13);Object.keys(ls.get(k.slice(6),{})).forEach(n=>{if(!(sn[c]||[]).includes(+n))up.push(c+':'+n)})});
  const L=ls.get('ltRead',[]);L.forEach(i=>{if(!sl.includes(i))up.push(i)});
  for(const c in sn){const o=ls.get('opened-'+c,{});sn[c].forEach(n=>{o[n]=1});ls.set('opened-'+c,o)}
  ls.set('ltRead',[...new Set([...L,...sl])].slice(-200));
  for(let i=0;i<up.length;i+=300)markRead(up.slice(i,i+300))}
const PUSH_WHAT='あなたの番や、日記が届いたときに知らせます。';
const IOS_BROWSER=/iPhone|iPad|iPod/.test(navigator.userAgent)&&!navigator.standalone&&!matchMedia('(display-mode: standalone)').matches;

/* ---------- Supabase とのやりとり ---------- */
const NETERR='うまくいきませんでした。もう一度どうぞ';
async function rpc(fn,args={}){const {data,error}=await sb.rpc(fn,args);if(error){console.error(fn,error);throw error.code==='P0001'?error.message:NETERR}if(data&&typeof data==='object'&&data.error)throw data.error;return data}
// 何通あっても全部読む（サーバーは1回に1,000行までしか返さない）
// 書いて送るときの入口。サーバーが、止めた文の回数を数える（2026-12-24 ユーザー決定「注視＋通報で前後も読む」）。SQL を入れる前は、そのまま送る
async function say(fn,args){const {data,error}=await sb.rpc('say',{p_fn:fn,p_args:args});if(error?.code==='PGRST202')return rpc(fn,args);if(error){console.error(fn,error);throw error.code==='P0001'?error.message:NETERR}if(data.error)throw data.error;return data.ok}
async function rpcAll(fn,args={}){const R=[];for(;;){const {data,error}=await sb.rpc(fn,args).range(R.length,R.length+999);if(error){console.error(fn,error);throw error.code==='P0001'?error.message:NETERR}R.push(...(data||[]));if((data||[]).length<1000)return R}}
// 返事だけが切れて「失敗」に見えたとき、届いていたかを確かめてから決める。同じ物が2つできないように（2026-12-24 総点検85）
const unsure={};
async function sure(key,fn,chk){
  if(unsure[key]){const r=await chk();delete unsure[key];if(r)return r}
  try{return await fn()}catch(e){if(e!==NETERR)throw e;unsure[key]=1;await wait(600);let r=null;try{r=await chk();delete unsure[key]}catch(_){throw e}if(r)return r;throw e}}
const RETRY='<button class="tnn tnr" data-re>もう一度読みこむ</button>';
const retry=(o,fn)=>{const b=o&&o.querySelector('[data-re]');if(b)b.onclick=()=>{b.disabled=true;fn()}};
async function q(p){const {data,error}=await p;if(error){console.error(error);throw NETERR}return data}
const urls={},urlAt={};
async function sign(paths){
  // 合い鍵は6時間で切れるので、ひらいたまま日をまたいだときは取り直す
  const now=Date.now(),need=[...new Set(paths.filter(p=>p&&(!(urlAt[p]>now-5*36e5))))];if(!need.length)return;
  need.forEach(p=>{if(!(p in urls))urls[p]=null});
  // 写真の置き場所は2つ。名前が .c1.jpg のように終わるものは Cloudflare（worker/index.js）、ほかは Supabase
  const cf=need.filter(onCf),sp=need.filter(p=>!onCf(p)),jobs=[];
  if(sp.length)jobs.push((async()=>{const {data,error}=await sb.storage.from('photos').createSignedUrls(sp,3600*6);if(error)throw error; // 読めなかった写真は、次にまた取りに行く（2026-12-24 総点検79）
    sp.forEach(p=>{urlAt[p]=now});(data||[]).forEach(x=>{if(x.signedUrl)urls[x.path]=x.signedUrl})})());
  for(let i=0;i<cf.length;i+=200){const part=cf.slice(i,i+200);jobs.push((async()=>{const l=await rpc('photo_links',{p_paths:part});part.forEach(p=>{urlAt[p]=now;if(l[p])urls[p]=CFP+p+l[p]})})())}
  (await Promise.allSettled(jobs)).forEach(r=>{if(r.status==='rejected')console.warn(r.reason)});
}
const CFP='/p/',onCf=p=>/\.c\d+\.(jpg|png)$/.test(p||'');
// 写真を置いて、その名前を返す。サーバーが Cloudflare に置くと決めたときは印をもらって送り、そうでなければ Supabase に置く
async function putPhoto(dir,blob,kind=''){
  let t=null;const {data,error}=await sb.rpc('photo_put',{p_dir:dir,p_size:blob.size,p_kind:kind||null});
  if(error&&error.code!=='PGRST202')throw error;t=data;
  if(t){for(let k=0;;k++){let r=null;try{r=await fetch(CFP+t.path+t.q,{method:'PUT',body:blob})}catch(e){}
      if(r&&(r.ok||r.status===409))return t.path; // 409 は、返事が届く前に置けていたとき
      if(k||(r&&r.status<500)){if(kind)await sb.rpc('photo_drop',{p_path:t.path});throw Error('photo '+(r?r.status:'net'))}await wait(800)}}
  const path=`${dir}/${kind?kind+'-':''}${Date.now()}${kind?'':'-'+Math.random().toString(36).slice(2,8)}.${kind==='gicon-off'?'png':'jpg'}`;
  const r=await sb.storage.from('photos').upload(path,blob,{contentType:blob.type||'image/jpeg',upsert:false});if(r.error)throw r.error;return path}
const src=p=>urls[p]||'';
// 端末に残した写真（sw.js）を消す。ログアウトのとき
const forgetPhotos=async()=>{try{await caches.delete('duari-photos')}catch(e){}};
async function upload(dir,blob,kind){let path;try{path=await putPhoto(dir,blob,kind)}catch(e){console.error(e);throw '写真を送れませんでした'}urls[path]=URL.createObjectURL(blob);return path}
function mapD(r){
  const ms=[...(r.diary_members||[])].sort((a,b)=>a.pos-b.pos);
  const nick={};(Array.isArray(r.left_members)?r.left_members:[]).forEach(l=>{if(l&&l.id)nick[l.id]=l.nick});ms.forEach(m=>nick[m.user_id]=m.nick);
  return {id:r.id,code:r.code,mode:r.mode,max:r.max_members,delivery:r.delivery,vol:r.vol,prevId:r.prev_id,nextId:r.next_id,members:ms.map(m=>m.user_id),pos:Object.fromEntries(ms.map(m=>[m.user_id,m.pos])),left:Array.isArray(r.left_members)?r.left_members:[],skipDays:r.skip_days==null?0:r.skip_days,nick,created:Date.parse(r.created_at),closed:r.closed,closedBy:r.closed_by_admin?'admin':r.closed_by,closedReason:r.closed_reason,tz:r.tz,cc:r.cc,gname:r.gname,gcolor:r.gcolor,start:r.start_date,test:r.is_test};
}
function mapP(r){return {id:r.id,n:r.n,day:r.day,author:r.author,text:r.body??null,date:r.date,at:Date.parse(r.at),deliverAt:Date.parse(r.deliver_at),topic:r.topic||null,weather:r.weather||null,tz:r.tz||null,cc:r.cc||null,photo:r.photo?{back:r.photo}:null,hidden:!!r.hidden,ai:!!r.ai,full:r.body!==undefined}}
const DSEL='*,diary_members(user_id,nick,pos)';
function live(specs,cb){
  let t=null;const fire=()=>{clearTimeout(t);t=setTimeout(cb,250)};
  const ch=sb.channel('l'+Math.random().toString(36).slice(2));
  specs.forEach(([table,filter])=>ch.on('postgres_changes',{event:'*',schema:'public',table,...(filter?{filter}:{})},fire));
  ch.subscribe();return ()=>{clearTimeout(t);sb.removeChannel(ch)};
}

/* ---------- 動き（2026-12-23）----------
   決まり：形・大きさ・画面を急に切りかえない。前の画面と次の画面を、同じ物の動きとしてつなぐ。動かすのは位置・傾き・透けかただけ（軽くて、かくつかない） */
const RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE='cubic-bezier(.32,.72,0,1)';
// 文節の改行（budoux.js）は次のコマで入るので、動かす前に済ませる。動きはじめてから行が変わると、紙の高さがとび、描き直しも増える
const phrase=e=>{try{window.phraseNow&&phraseNow(e)}catch(_){}};
// iPhoneの「左端からスワイプで戻る」は、画面の動きをiPhoneがつけてくれる。こちらの動きを重ねると2回動いて見えるので、そのときだけ止める
let edgeT=0,swiped=false;
addEventListener('touchstart',e=>{const x=e.touches[0].clientX;edgeT=x<28||x>innerWidth-28?Date.now():0},{passive:true,capture:true});
addEventListener('click',()=>{edgeT=0},true);
addEventListener('popstate',e=>{swiped=!!e.hasUAVisualTransition||Date.now()-edgeT<1500;edgeT=0;if(swiped)setTimeout(()=>{swiped=false},120)},true);
// 重ねた画面を、動きをつけて片づける（.bye の動きは index.html）
function bye(el,ms=260){if(!el||el._bye)return;el._bye=1;if(swiped||RM){el.remove();return}el.classList.add('bye');setTimeout(()=>el.remove(),ms)}
const fade=(el,a,b,o={})=>el.animate([{opacity:a},{opacity:b}],{duration:220,easing:'ease-out',fill:'backwards',...o});
// 読みこみが終わって出てくる中身は、ふわっと出す
const arrive=els=>{if(!RM)[...els].forEach(e=>{if(e.nodeType===1&&!e.matches('.nav,.cdn,h1,.ld,#pmap'))fade(e,0,1,{duration:260})})};
let swapping=false;
new MutationObserver(ms=>{if(swapping)return;ms.forEach(m=>{if([...m.removedNodes].some(n=>n.nodeType===1&&(n.matches('.ld')||n.querySelector('.ld'))))arrive(m.addedNodes)})}).observe(app,{childList:true,subtree:true});
// 高さを変えながら出す・しまう
function grow(el){if(RM)return;const c=getComputedStyle(el),h=el.offsetHeight;el.animate([{height:0,opacity:0,paddingTop:0,paddingBottom:0,marginBottom:0,overflow:'hidden'},{height:h+'px',opacity:1,paddingTop:c.paddingTop,paddingBottom:c.paddingBottom,marginBottom:c.marginBottom,overflow:'hidden'}],{duration:320,easing:EASE})}
function shrinkOut(el,done){const end=()=>done?done():el.remove();if(RM||!el.offsetHeight)return end();const c=getComputedStyle(el);el.style.pointerEvents='none';
  el.animate([{height:el.offsetHeight+'px',minHeight:0,opacity:1,paddingTop:c.paddingTop,paddingBottom:c.paddingBottom,marginBottom:c.marginBottom,overflow:'hidden'},{height:0,minHeight:0,opacity:0,paddingTop:0,paddingBottom:0,marginBottom:0,overflow:'hidden'}],{duration:280,easing:EASE,fill:'forwards'}).finished.then(()=>{el.getAnimations().forEach(x=>x.cancel());el.style.pointerEvents='';end()},end)}
// 下から出る画面は、指についてくる。60px以上おろすか、すばやく払うと閉じる
function pull(root,sel,close){let y0=null,box=null,dy=0,t0=0;
  root.addEventListener('touchstart',e=>{box=e.target.closest(sel);y0=box&&box.scrollTop<=0&&e.touches.length===1?e.touches[0].clientY:null;dy=0;t0=performance.now()},{passive:true});
  root.addEventListener('touchmove',e=>{if(y0==null)return;dy=e.touches[0].clientY-y0;if(dy<=0){if(box.style.transform)box.style.transform='';return}if(e.cancelable)e.preventDefault();box.style.transition='none';box.style.transform=`translateY(${dy}px)`},{passive:false});
  const end=()=>{if(y0==null)return;y0=null;if(dy<=0)return;box.style.transition='';if(dy>60||dy/(performance.now()-t0)>.5){close();if(box.closest('.dim'))box.style.transform=''}else{box.style.transition=`transform .3s ${EASE}`;box.style.transform='';const b=box;setTimeout(()=>{b.style.transition=''},320)}};
  root.addEventListener('touchend',end);root.addEventListener('touchcancel',end)}
/* 画面の移動。draw() が中身を入れかえたあと、前の中身を1枚の紙として残し、2枚をいっしょに動かす
   push=右から重なる／pop=右へどいて戻る／up・down=書く画面が下から出る・しまう／paper=ノートの紙がそのまま形を変える／fade=同じ階の移動 */
let swapEnd=null;
function swap(kind,draw){
  if(swapEnd)swapEnd();$('.pgt')?.remove();
  const kids=[...app.childNodes],cls=app.className,y=scrollY,vw=$('#vw'),vs=vw?vw.scrollTop:0,pa=kind==='paper'&&app.querySelector('.paper'),A=pa&&pa.getBoundingClientRect();
  swapping=true;let r;try{r=draw()}finally{queueMicrotask(()=>{swapping=false})}
  if(!kind||RM||swiped||!kids.length||app.contains(kids[0])||document.hidden)return r;
  phrase(app);
  const g=document.createElement('div'),m=document.createElement('main'),bar=$('#tabbar');g.className='gho';g.inert=true;g.setAttribute('aria-hidden','true');
  m.className=cls;m.append(...kids);g.append(m);g.style.paddingTop=app.offsetTop+'px';document.body.append(g);g.scrollTop=y;if(vw)vw.scrollTop=vs;
  const an=[],go=(e,k,o)=>an.push(e.animate(k,{duration:400,easing:EASE,fill:'both',...o}));
  const pb=pa&&app.querySelector('.paper');if(kind==='paper'&&!pb)kind='fade';
  if(kind==='push'){app.classList.add('mv');go(app,[{transform:'translateX(100%)'},{transform:'none'}]);go(g,[{transform:'none',opacity:1},{transform:'translateX(-28%)',opacity:.35}])}
  else if(kind==='pop'){g.classList.add('top');go(g,[{transform:'none'},{transform:'translateX(100%)'}]);go(app,[{transform:'translateX(-28%)',opacity:.35},{transform:'none',opacity:1}])}
  else if(kind==='up'){app.classList.add('mv');go(app,[{transform:'translateY(100%)'},{transform:'none'}],{duration:460});go(g,[{opacity:1},{opacity:.35}],{duration:460})}
  else if(kind==='down'){g.classList.add('top');go(g,[{transform:'none'},{transform:'translateY(100%)'}],{duration:400});go(app,[{opacity:.35},{opacity:1}])}
  else if(kind==='paper'){g.classList.add('top','clr');const B=pb.getBoundingClientRect(),d=A.height-B.height,dy=A.top-B.top,ins=v=>`inset(-24px -24px ${v}px -24px)`,o={duration:420};
    // 読む紙と書く紙は同じ1枚。位置と高さをつなぎ、上に書いてあるものだけを入れかえる
    go(pb,[{transform:`translateY(${dy}px)`,clipPath:ins(d<0?-d:-40)},{transform:'none',clipPath:ins(-40)}],o);
    go(pa,[{transform:'none',clipPath:ins(-40)},{transform:`translateY(${-dy}px)`,clipPath:ins(d>0?d:-40)}],o);go(pa,[{opacity:1},{opacity:0}],{duration:120,delay:150,easing:'linear'});[...pa.children].forEach(e=>go(e,[{opacity:1},{opacity:0}],{duration:150,easing:'ease-out'}));[...pb.children].forEach(e=>go(e,[{opacity:0},{opacity:1}],{duration:240,delay:200,easing:'ease-out'}));
    const rest=(root,p)=>{const L=[];for(let e=p;e&&e!==root;e=e.parentElement)L.push(...[...e.parentElement.children].filter(x=>x!==e));return L};
    rest(m,pa).forEach(e=>go(e,[{opacity:1},{opacity:0}],{duration:160,easing:'ease-out'}));rest(app,pb).forEach(e=>go(e,[{opacity:0},{opacity:1}],{duration:260,delay:120,easing:'ease-out'}))}
  else{g.classList.add('top','clr');go(g,[{opacity:1},{opacity:0}],{duration:130,easing:'ease-out'});go(app,[{opacity:0},{opacity:1}],{duration:240,delay:70,easing:'ease-out'})}
  const end=()=>{if(swapEnd!==end)return;swapEnd=null;an.forEach(x=>x.cancel());app.classList.remove('mv');g.remove()};
  swapEnd=end;Promise.all(an.map(x=>x.finished)).then(end,end);setTimeout(end,900);return r}

/* ---------- small ui ---------- */
// 知らせ方（2026-12-23 ユーザー決定：画面の下に浮く吹き出しは使わない）
//  見れば分かること … 何も出さない（hush で読み上げだけ）
//  それ以外 … tell。確認の小窓が開いていればその中、押したボタンに入る長さならボタンの字、ほかは画面の見出しの字が、しばらく入れかわる
const plain=t=>String(t).replace(/<[^>]+>/g,' ').trim();
const hush=t=>{const e=$('#live');e.textContent='';setTimeout(()=>{e.textContent=plain(t)},60)};
let said=null,actBtn=null;
function tell(t,o={}){
  t=plain(t);if(!t)return;hush(t);const el=o.el||(actBtn&&actBtn.isConnected?actBtn:null),hold=o.wait?0:Math.max(2400,1200+110*t.length);
  if($('#dlg').classList.contains('on')&&!$('#dlgSay').hidden){unsay(true);const e=$('#dlgSay');e.textContent=t;if(!RM)e.animate([{opacity:0,transform:'translateY(-4px)'},{opacity:1,transform:'none'}],{duration:220,easing:EASE});return}
  if(said&&said.at&&said.at===el&&inPlace(el,t))said.t=t;
  else{unsay(true);if(el&&inPlace(el,t))said={t,at:el};else{said={t};headline(t,true)}}
  said.wait=!!o.wait;clearTimeout(tell.tm);if(hold){said.end=Date.now()+hold;tell.tm=setTimeout(()=>unsay(),hold)}
}
// 待っているあいだの一言は、仕事が終わったら引っこめる
const waited=()=>{if(said&&said.wait)unsay()};
function unsay(now){
  if(!said)return;const x=said;said=null;clearTimeout(tell.tm);const quick=now||RM;
  if(x.at){backPlace(x.at,quick);return}
  const e=x.line,hs=x.hid;if(!e)return;if(quick||!e.isConnected){e.remove();hs.forEach(h=>h.getAnimations().forEach(a=>a.id==='say'&&a.cancel()));return}
  e.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(6px)'}],{duration:150,easing:'ease-in',fill:'forwards'}).finished.then(()=>e.remove(),()=>{});
  hs.forEach(h=>h.getAnimations().filter(a=>a.id==='say').forEach(a=>{a.cancel();h.animate([{opacity:0,transform:'translateY(-6px)'},{opacity:1,transform:'none'}],{duration:280,delay:140,easing:EASE,fill:'backwards'})}))
}
// 押したものの字を、その場で入れかえる。入りきらない・画面の外なら false
function inPlace(el,t){
  const q=el.getBoundingClientRect();if(!q.width||q.top<0||q.bottom>(window.visualViewport?.height||innerHeight)||el.classList.contains('nud'))return false;
  if(!el.matches('.btn,.suid,.swt'))return false;
  let a=el._swa,b;const had=!!a;
  if(!had){a=document.createElement('span');a.className='swa';a.append(...el.childNodes);b=document.createElement('span');b.className='swb nobx';b.append(document.createElement('span'));el.append(a,b);el.classList.add('swp');el._swa=a;el._swb=b}
  b=el._swb;const c=b.firstChild,was=c.textContent;c.textContent=t;b.getAnimations().forEach(x=>x.cancel());
  if(c.offsetWidth>Math.max(el.clientWidth-(el.matches('.btn')?20:0),el.matches('.swt')?(el.closest('.cap,.pa')||el.parentNode).getBoundingClientRect().right-q.left:el.matches('.suid')?200:0)){if(had)c.textContent=was;else unwrap(el);return false}
  if(!RM){if(!had)a.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(-7px)'}],{duration:150,easing:'ease-in'});b.animate([{opacity:0,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:280,delay:had?0:140,easing:EASE,fill:'backwards'})}
  return true}
function unwrap(el){const a=el._swa;if(!a)return;el._swa=null;if(a.isConnected)a.replaceWith(...a.childNodes);el._swb.remove();el.classList.remove('swp')}
function backPlace(el,quick){
  const a=el._swa,b=el._swb;if(!a)return;if(quick||!el.isConnected){unwrap(el);return}
  b.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(7px)'}],{duration:150,easing:'ease-in',fill:'forwards'});
  a.animate([{opacity:0,transform:'translateY(-7px)'},{opacity:1,transform:'none'}],{duration:280,delay:140,easing:EASE,fill:'both'}).finished.then(()=>{if(el._swa===a)unwrap(el)},()=>{})}
// 見出しの字を入れかえる。プロフィールは名前の所、見出しのない画面はいちばん上の余白に、字だけ出す
function headline(t,anim){
  const e=document.createElement('div');e.className='sayl nobx';const me1=view==='me'&&$('.shero .snm'),g=$('#gate .gl')||me1;
  const top=n=>{const q=n.getBoundingClientRect(),c=q.width&&document.elementFromPoint(innerWidth/2,q.top+q.height/2);return c&&n.contains(c)};
  const nav=!g&&[...document.querySelectorAll('.nav')].filter(n=>!n.closest('.gho')).reverse().find(top);let h=null;
  const s=document.createElement('span');s.textContent=t;e.append(s);
  if(g){h=g;e.classList.add('g');g.parentNode.insertBefore(e,g);e.style.top=g.offsetTop+'px';const u=me1===g&&$('#myId'),z=u&&u.offsetHeight?u:g;e.style.minHeight=z.offsetTop+z.offsetHeight-g.offsetTop+'px';if(z!==g)h=[g,z]}
  else if(nav){h=nav.querySelector('.t')||nav.querySelector('.logo');const r=nav.getBoundingClientRect(),q=h&&h.getBoundingClientRect();
    if(h&&h.matches('.logo')){const z=nav.querySelector('.bell');e.classList.add('l');e.style.left=q.left-r.left+'px';e.style.right=r.right-(z?z.getBoundingClientRect().left:r.right-16)+'px'}
    else if(h){e.style.left=q.left-r.left+'px';e.style.right=r.right-q.right+'px'}
    nav.append(e)}
  else{e.classList.add('free');document.body.append(e)}
  said.line=e;said.hid=h=h?[].concat(h):[];said.nav=nav||g||null;
  h.forEach(n=>{const a=n.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(-6px)'}],{duration:anim&&!RM?150:1,easing:'ease-in',fill:'forwards'});a.id='say'})
  if(anim&&!RM)s.animate([{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:280,delay:140,easing:EASE,fill:'backwards'})}
// 知らせている途中で画面が描き直されたら、新しい見出しに引きつぐ
new MutationObserver(()=>{const x=said;if(!x||x.wait||(x.at?app.contains(x.at)||!x.at.closest||x.at.isConnected&&!x.at.closest('.gho'):!x.nav||x.nav.isConnected&&!x.nav.closest('.gho')))return;
  if(x.at)unwrap(x.at);else x.line.remove();said={t:x.t,end:x.end};headline(x.t,false)}).observe($('#app'),{childList:true});
function ask(html,yes='はい',o={}){return new Promise(r=>{$('#dlgMsg').innerHTML=html;$('#dlgOpts').innerHTML=o.opts||'';$('#dlgYes').textContent=yes;$('#dlgYes').className=o.red?'red':'';$('#dlgNo').hidden=!!o.single;$('#dlgNo').textContent=o.no||'やめる';$('#dlgSay').hidden=!o.check;$('#dlgSay').textContent=o.say||'';$('#dlg').classList.add('on');$('#dlgYes').focus();layer($('#dlg'),()=>done(o.single?true:false),()=>$('#dlg').classList.contains('on'));
  const done=v=>{$('#dlg').classList.remove('on');r(v)};$('#dlgYes').onclick=()=>{if(o.check&&!o.check())return;done(true)};$('#dlgNo').onclick=()=>done(false)})}
const explain=html=>ask(html,'わかった',{single:true});
function sheet(items){
  $('#sheetBox').innerHTML=`<div class="grp">${items.map((x,i)=>x.html?`<div class="shd">${x.html}</div>`:x.hint?`<div class="hint">${esc(x.hint)}</div>`:`<button data-i="${i}" class="${x.red?'red':''}">${esc(x.label)}</button>`).join('')}</div><button id="shNo">とじる</button>`;
  $('#sheet').classList.add('on');
  const close=()=>$('#sheet').classList.remove('on');layer($('#sheet'),close,()=>$('#sheet').classList.contains('on'));
  $('#shNo').onclick=close;$('#sheet').onclick=e=>{if(e.target.id==='sheet')close()};
  $('#sheetBox').querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>{close();items[+b.dataset.i].go()});
}
// 重ねて開く画面（2026-12-21）：iPhoneの「左端から右へスワイプ」（戻る）で、アプリ全体を戻さずにその画面だけを閉じる。
// 開くときに同じURLの履歴を1つ足し、戻る操作が来たら画面を閉じる。ボタンなどで閉じたときは、足した履歴を戻しておく。
const LAYERS=[];let layerSelfBack=0,layerSeq=0;
// 下からのメニュー（#sheet）と確認の小窓（#dlg）は、消さずに .on を付け外しする画面なので、on() で開いているかを見る（2026-12-21）
function layer(el,close,on){
  if(!on)on=()=>{if(el._bye)return false;if(el.isConnected)return el._in=true;return !el._in};
  const old=el.id&&LAYERS.find(x=>x.el.id===el.id);
  if(old){old.el=el;old.close=close;old.on=on;return}
  const id='L'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),seq=++layerSeq;
  LAYERS.push({id,seq,el,close,on});
  if(on&&!el._lo){el._lo=1;new MutationObserver(layerGone).observe(el,{attributes:true,attributeFilter:['class']})}
  try{history.pushState({layer:id,seq},'',location.href)}catch(e){}
}
function layerGone(){for(let i=LAYERS.length-1;i>=0;i--){const L=LAYERS[i];if(L.on?L.on():L.el.isConnected)continue;LAYERS.splice(i,1);if(history.state&&history.state.layer===L.id){layerSelfBack++;history.back()}}}
new MutationObserver(layerGone).observe(document.body,{childList:true});
window.addEventListener('popstate',e=>{
  if(layerSelfBack){layerSelfBack--;return}
  const st=e.state||{},seq=st.seq||0;
  for(let i=LAYERS.length-1;i>=0;i--){const L=LAYERS[i];if(L.seq<=seq)continue;LAYERS.splice(i,1);if(L.on?L.on():L.el.isConnected)L.close()}
  // 閉じたあとに残った古い履歴（もう開いていない画面のもの）に戻ったときは、もう1つ戻して空振りをなくす
  if(st.layer&&!LAYERS.some(L=>L.id===st.layer)){layerSelfBack++;history.back()}
});
function stopSubs(){clearTimeout(tick);if(typeof lmap!=="undefined"&&lmap){const m=lmap;lmap=null;clus=null;setTimeout(()=>{try{m.remove()}catch(e){}},950)}unsub.forEach(f=>{try{f()}catch(e){}});unsub=[]}
// 1つ目のタブは「手紙」（旧ホーム）。真ん中の「書く」はなくし、手紙は手紙の画面の自分の便せんから書く（2026-12-23 ユーザー決定）。行き先の名前は #home のまま
const TN='手紙';
function tabs(on){
  const t=[['home',TN,IC.letter],['shelf','ノート',IC.note],['places','みんなの日記','<svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 22s-7-6.6-7-12a7 7 0 0 1 14 0c0 5.4-7 12-7 12z" fill="currentColor"/><circle cx="12" cy="10" r="2.6" fill="var(--bg)"/></svg>'],['me','プロフィール',IC.user]];
  const turn=Object.values(info).some(i=>i&&i.go&&!i.d.place),pturn=Object.values(info).some(i=>i&&i.go&&i.d.place);
  const bar=$('#tabbar'),dot=k=>(k==='shelf'&&turn&&on!=='shelf')||(k==='places'&&pturn&&on!=='places');
  bar.classList.toggle('off',!on);
  if(bar.children.length){[...bar.children].forEach((e,i)=>{const k=t[i][0],h=e.querySelector('.bd');if(on){e.classList.toggle('on',k===on);if(k===on)e.setAttribute('aria-current','page');else e.removeAttribute('aria-current')}if(dot(k)){if(!h)e.insertAdjacentHTML('beforeend','<span class="bd"></span>')}else h&&h.remove()});return}
  bar.innerHTML=t.map(([k,l,ic])=>`<a href="#${k}" class="${k===on?'on':''}" ${k===on?'aria-current="page"':''}>${ic}${l}${dot(k)?'<span class="bd"></span>':''}</a>`).join('');
}
/* 上の帯：ロゴ・ベル・日数 */
let myDays=null;
async function loadDays(){if(!me)return;try{const r=await rpcAll('my_days',{p_tz:myTz||null});myDays=new Set(r.map(x=>typeof x==='string'?x:x.my_days))}catch(e){}}
function ymdOf(d){const t=new Date(d);return t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0')}
function streakN(){if(!myDays)return 0;let d=new Date(),n=0;if(!myDays.has(ymdOf(d)))d.setDate(d.getDate()-1);while(myDays.has(ymdOf(d))){n++;d.setDate(d.getDate()-1)}return n}
// 手紙を届けたら、右上の「連続○日目」の数字がくるっと1つ進む
let stkWas=null;
function rollStreak(){const e=$('#stkN'),a=stkWas,b=streakN();stkWas=null;if(!e)return;if(!myDays){e.textContent=stkT();return}hush('連続'+b+'日目');if(a==null||a===b||RM){e.textContent=b;return}
  const lab=e.previousElementSibling,x0=lab.getBoundingClientRect().left,B=String(b),A=String(a).padStart(B.length,' ').slice(-B.length);
  e.innerHTML=[...B].map((c,i)=>c===A[i]?`<span>${c}</span>`:`<span class="rl"><i>${c}</i><i aria-hidden="true">${A[i].trim()}</i></span>`).join('');
  const T={duration:760,delay:260,easing:'cubic-bezier(.5,0,.15,1)',fill:'both'};
  const dx=x0-lab.getBoundingClientRect().left;if(dx)lab.animate([{transform:`translateX(${dx}px)`},{transform:'none'}],T);
  const an=[...e.querySelectorAll('.rl')].flatMap(r=>[r.children[0].animate([{transform:'translateY(110%)'},{transform:'none'}],T),r.children[1].animate([{transform:'none'},{transform:'translateY(-110%)'}],T)]);
  Promise.all(an.map(x=>x.finished)).then(()=>{e.querySelectorAll('.rl').forEach(r=>{const c=document.createElement('span');c.className='rd';c.textContent=r.firstChild.textContent;r.replaceWith(c)})},()=>{})}
function topNav(){const bd=asksN||frN||unseenNews().length;return `<div class="nav">${logo}<span class="sp"></span><a class="nbtn r bell" href="#news" aria-label="お知らせ">${IC.bell}${bd?'<span class="bd"></span>':''}</a><span class="stk" aria-label="つづけた日数"><small>連続</small><b id="stkN">${stkWas??stkT()}</b><small>日目</small></span></div>`}
const stkT=()=>myDays?streakN():'–'; // 読めていないときに「0」とは言わない
function refreshTop(){const e=$('#stkN');if(e&&stkWas==null)e.textContent=stkT()}

/* ---------- people ---------- */
let ADMINS=new Set();
const admB=id=>ADMINS.has(id)?'<svg class="admb" viewBox="0 0 24 24" role="img" aria-label="管理人"><title>管理人</title><path d="m12 2 8.5 3.4v6.3c0 5.1-3.6 9.2-8.5 10.6-4.9-1.4-8.5-5.5-8.5-10.6V5.4z" fill="var(--wine)"/><path d="m8.2 12.2 2.6 2.6 5-5.4" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>':'';
function nameOf(id,d){return prof[id]?.name||d?.nick?.[id]||(id===me?'あなた':'だれか')}
function av(id,d,size=''){
  const n=nameOf(id,d);const p=prof[id]?.photo;const hidePhoto=d?.mode==='random'&&id!==me;
  if(p&&!hidePhoto&&src(p))return `<img class="av ${size}" src="${esc(src(p))}" alt="${esc(n)}">`;
  return `<span class="av ${size}" style="--c:${COLORS[hue(id)%COLORS.length]}" aria-label="${esc(n)}">${esc(ch1(n))}</span>`;
}
function gIcon(d,size=''){const n=d.gname||'グループ';const c=/^#[0-9a-fA-F]{6}$/.test(d.gcolor||'')?d.gcolor:GCOLORS[0];const u=d.id&&gPh[d.id];if(d.id)setTimeout(()=>loadGPhoto(d),0);return `<span class="av gi ${size}${u?' ph':''}" style="--c:${c}" aria-label="${esc(n)}" data-gid="${esc(d.id||'')}">${u?`<img src="${esc(u)}" alt="">`:esc(ch1(n))}</span>`}
// グループの写真（2026-12-20）：メンバーだけが見られる pages/{ノート}/{メンバー}/ に gicon-{時刻}.jpg を置き、いちばん新しいものを使う。gicon-off-{時刻}.png は「写真なし」の印
const gPh={},gPhAsk={};
async function loadGPhoto(d,force){if(!d||!d.id||d.mode!=='group'||(gPhAsk[d.id]&&!force))return;gPhAsk[d.id]=1;
  // 次の月のノートにまだ写真がなければ、前の月のノートの写真を使う（2026-12-24 総点検108）。写真を決めた人がぬけても残す（総点検113）
  const find=async id=>{const o=id===d.id?d:Object.values(info).find(i=>i.d.id===id)?.d||d;const L=await Promise.all([...new Set([...(d.members||[]),...(o.members||[]),...(o.left||[]).map(x=>x.id)])].map(u=>sb.storage.from('photos').list(`pages/${id}/${u}`,{search:'gicon-',limit:100}).then(r=>{if(r.error)throw r.error;return (r.data||[]).filter(f=>/^gicon-/.test(f.name)).map(f=>`pages/${id}/${u}/${f.name}`)})).concat(sb.rpc('photo_gicons',{p_diary:id}).then(r=>{if(r.error&&r.error.code!=='PGRST202')throw r.error;return r.data||[]})));
    return L.flat().map(path=>{const n=path.split('/').pop();return {path,t:+((n.match(/^gicon-(?:off-)?(\d+)/)||[])[1]||0),off:/^gicon-off-/.test(n)}}).sort((x,y)=>y.t-x.t)[0]};
  try{let top=null;for(let id=d.id,p=d.prevId,k=0;id&&k<24&&!(top=await find(id));k++){id=p;p=Object.values(info).find(i=>i.d.id===id)?.d.prevId}
    if(!top||top.off)gPh[d.id]=null;else{await sign([top.path]);gPh[d.id]=src(top.path)||null;if(!gPh[d.id])gPhAsk[d.id]=0}
    document.querySelectorAll(`[data-gid="${d.id}"]`).forEach(x=>{const u=gPh[d.id];if(u){x.innerHTML=`<img src="${esc(u)}" alt="">`;x.classList.add('ph')}else{x.textContent=ch1(d.gname||'グループ');x.classList.remove('ph')}})}catch(e){gPhAsk[d.id]=0;console.warn(e)}}
async function loadProfiles(ids,force){
  const need=[...new Set(ids)].filter(id=>id&&(force||!(id in prof)));
  if(!need.length)return true;
  need.forEach(id=>{if(!(id in prof))prof[id]=null});
  try{const rows=await rpc('get_profiles',{p_ids:need});(rows||[]).forEach(r=>prof[r.id]={name:r.name,photo:r.photo,tz:r.tz,cc:r.cc});await sign((rows||[]).map(r=>r.photo));return true}catch(e){need.forEach(id=>{if(prof[id]===null)delete prof[id]});return false}
}

/* ---------- 時差・国旗 ---------- */
const TZC={'Asia/Tokyo':'JP','Asia/Seoul':'KR','Asia/Shanghai':'CN','Asia/Hong_Kong':'HK','Asia/Taipei':'TW','Asia/Singapore':'SG','Asia/Bangkok':'TH','Asia/Manila':'PH','Asia/Jakarta':'ID','Asia/Ho_Chi_Minh':'VN','Asia/Saigon':'VN','Asia/Kuala_Lumpur':'MY','Asia/Kolkata':'IN','Asia/Calcutta':'IN','Asia/Dubai':'AE','Australia/Sydney':'AU','Australia/Melbourne':'AU','Australia/Brisbane':'AU','Australia/Perth':'AU','Australia/Adelaide':'AU','Pacific/Auckland':'NZ','Pacific/Honolulu':'US','Europe/London':'GB','Europe/Dublin':'IE','Europe/Paris':'FR','Europe/Berlin':'DE','Europe/Madrid':'ES','Europe/Rome':'IT','Europe/Amsterdam':'NL','Europe/Brussels':'BE','Europe/Zurich':'CH','Europe/Vienna':'AT','Europe/Stockholm':'SE','Europe/Oslo':'NO','Europe/Copenhagen':'DK','Europe/Helsinki':'FI','Europe/Warsaw':'PL','Europe/Prague':'CZ','Europe/Lisbon':'PT','Europe/Athens':'GR','Europe/Istanbul':'TR','Europe/Moscow':'RU','America/New_York':'US','America/Chicago':'US','America/Denver':'US','America/Phoenix':'US','America/Los_Angeles':'US','America/Anchorage':'US','America/Detroit':'US','America/Boise':'US','America/Toronto':'CA','America/Vancouver':'CA','America/Edmonton':'CA','America/Winnipeg':'CA','America/Halifax':'CA','America/St_Johns':'CA','America/Regina':'CA','America/Cambridge_Bay':'CA','America/Yellowknife':'CA','America/Whitehorse':'CA','America/Iqaluit':'CA','America/Mexico_City':'MX','America/Sao_Paulo':'BR','America/Argentina/Buenos_Aires':'AR','America/Santiago':'CL','America/Lima':'PE','America/Bogota':'CO','Africa/Cairo':'EG','Africa/Johannesburg':'ZA','Africa/Lagos':'NG','Africa/Nairobi':'KE'};
const tzNow=()=>{try{return Intl.DateTimeFormat().resolvedOptions().timeZone||''}catch(e){return ''}};
const ccNow=tz=>/^(UTC|Etc\/|GMT)/.test(tz||'')?'':TZC[tz]||((navigator.language||'').split('-')[1]||'').toUpperCase().slice(0,2)||'';
let myTz=tzNow(),myCc=ccNow(myTz);
// ひらいたまま国を移ったときも、戻ってきたら今の国の時刻に合わせる（2026-12-24 総点検78）
async function syncTz(){const t=tzNow();if(t&&t!==myTz){myTz=t;myCc=ccNow(t);homeC=null}
  const p=myProf();if(!p.name||(p.tz===(myTz||null)&&p.cc===(myCc||null)))return;
  try{await rpc('touch_profile',{p_tz:myTz||null,p_cc:myCc||null});prof[me]={...prof[me],tz:myTz||null,cc:myCc||null}}catch(e){}}
const flag=cc=>/^[A-Z]{2}$/.test(cc||'')?String.fromCodePoint(...[...cc].map(c=>0x1F1E6+c.charCodeAt(0)-65)):'';
const tzTime=(t,tz,withDate)=>{try{const o={hour:'2-digit',minute:'2-digit',hour12:false,timeZone:tz||undefined};if(withDate){o.month='numeric';o.day='numeric'}const parts=new Intl.DateTimeFormat('en-US',o).formatToParts(new Date(t));const g=k=>parts.find(x=>x.type===k)?.value||'';const hm=`${g('hour')==='24'?'00':g('hour')}:${g('minute')}`;return withDate?`${g('month')}/${g('day')} ${hm}`:hm}catch(e){return ''}};

/* ---------- guard ---------- */
function notReady(){explain(failMsg?esc(failMsg):'まだ準備中です。少し待ってからもう一度押してください。')}
async function guard(fn,btn){
  if(!ready||!me){notReady();return}
  if(amBanned&&!isOwner){explain(`管理人によって利用が止められています（${banUntil?dt(banUntil)+' まで':'期限なし'}）。いまは日記を書けません。`);return}
  if(!myProf().name){location.hash='me';return}
  if(btn)btn.disabled=true;actBtn=btn||null;
  try{await fn()}catch(e){console.error(e);tell(typeof e==='string'?e:NETERR,{el:btn})}
  waited();if(actBtn===btn)actBtn=null;if(btn)btn.disabled=false;
}
const stopped=()=>{if(!amBanned||isOwner)return false;explain(`管理人によって利用が止められています（${banUntil?dt(banUntil)+' まで':'期限なし'}）。いまは書けません。`);return true};
async function guardLite(fn,btn){if(!ready||!me){notReady();return}if(btn)btn.disabled=true;actBtn=btn||null;try{await fn()}catch(e){console.error(e);tell(typeof e==='string'?e:NETERR,{el:btn})}waited();if(actBtn===btn)actBtn=null;if(btn)btn.disabled=false}

/* ---------- 場所に置く日記 ---------- */
const distTxt=m=>m<1000?`${Math.round(m)}m`:m<100000?`${(m/1000).toFixed(1)}km`:`${Math.round(m/1000).toLocaleString()}km`;
function whereAmI(){return new Promise((ok,ng)=>{if(!navigator.geolocation)return ng('この端末では場所を使えません');navigator.geolocation.getCurrentPosition(p=>ok(p.coords),e=>ng(e.code===1?'位置情報を許可してください':'場所がわかりませんでした。もう一度どうぞ'),{enableHighAccuracy:true,timeout:15000,maximumAge:20000})})}
const isHere=d=>!d.place||cur.admin||(d.hereUntil||0)>_realNow();
async function enterPlace(btn){guard(async()=>{tell('いまの場所を確かめています',{wait:1});const c=await whereAmI();const r=await rpc('enter_place',{p_diary:cur.d.id,p_lat:c.latitude,p_lng:c.longitude});
  if(r.ok){hush('ひらきました（30分）');await cur.reload()}else explain(`<b>まだ遠いようです</b>「${esc(cur.d.place.name)}」まで あと約${distTxt(r.dist)}。${cur.d.place.radius}m以内に近づくとひらけます。`)},btn)}
async function setPlace(){
  const {d}=cur;
  const ok=await ask(`<b>${d.place?'場所を変える':'このノートを場所に置く'}</b>`,'さがす',{opts:`<input type="text" id="plN" maxlength="30" value="${esc(d.place?.name||'')}" placeholder="場所の名前（例：渋谷駅）" aria-label="場所の名前">`,check:()=>{if(!($('#plN')?.value||'').trim()){tell('場所の名前を入れてください');return false}return true}});
  if(!ok)return;const name=($('#plN')?.value||'').trim();
  guard(async()=>{if(!name)throw '場所の名前を入れてください';let c=await choosePlace(name,true);if(!c)return;let here=c==='here';if(here){tell('いまの場所を確かめています',{wait:1});const g=await whereAmI();c={lat:g.latitude,lng:g.longitude}}await rpc('set_place',{p_diary:d.id,p_name:name,p_lat:c.lat,p_lng:c.lng,p_here:here});hush('場所を決めました');await cur.reload()});
}
async function clearPlace(){
  if(!await ask('<b>場所をはずしますか？</b>どこにいても読み書きできるノートに戻ります。','はずす',{red:true}))return;
  guard(async()=>{await rpc('clear_place',{p_diary:cur.d.id});hush('場所をはずしました');await cur.reload()});
}

/* ---------- data ops ---------- */
function holderOf(d,last){const m=d.members||[];if(!last||!m.length)return null;const pos=d.pos||{};
  let lp=pos[last.author];if(lp==null){const l=(d.left||[]).filter(x=>x.id===last.author).pop();lp=l?l.pos:null}
  let base=0;if(lp!=null){const i=m.findIndex(id=>pos[id]>lp);base=i<0?0:i}
  const steps=d.skipDays>0&&last.date?Math.max(0,Math.floor((dnum(bymd(d))-dnum(last.date)-1)/d.skipDays)):0;
  return m[(base+steps)%m.length]}
function state(d,pages){
  const ms=d.members||[];
  if(d.closed)return{k:'closed'};
  if(ms.length<2&&d.mode!=='solo')return{k:'wait',canFirst:!pages.length&&d.mode!=='random'};
  if(TEST&&d.test){const t=dayOf(d,pages,bymd(d));if(startOf(d,pages)&&t>totalOf(d,pages))return{k:'full'};return{k:'mine',today:t,as:holderOf(d,pages[pages.length-1])||me}}
  const today=dayOf(d,pages,bymd(d));
  if(startOf(d,pages)&&today>totalOf(d,pages))return{k:'full'};
  const last=pages[pages.length-1];
  if(last&&(last.deliverAt||0)>Date.now())return{k:'transit',mine:last.author===me,to:holderOf(d,last),today};
  const h=holderOf(d,last);
  if(h&&h!==me)return{k:'theirs',holder:h,today};
  if(d.mode!=='pair'&&d.mode!=='group'&&pages.some(p=>p.author===me&&p.date===bymd(d)))return{k:'tomorrow',today};
  return{k:'mine',today};
}
const go=code=>{if(location.hash==='#d-'+code)route();else location.hash='d-'+code};
function joinByCode(v,btn){guard(async()=>{const c=String(v||'').replace(/\s/g,'').toUpperCase();if(!/^[A-Z0-9]{6}$/.test(c))throw '6文字の合言葉を入れてください';const r=await rpc('join_diary',{p_code:c});approved=true;
  if(r.invite){tell('ようこそ。ノートをはじめられるようになりました');location.hash='start';return}go(r.code)},btn)}
// 招待制はやめた（2026-12-24 ユーザー決定）。これが出るのは、管理人が新しい登録を止めているときと、上限の人数に届いたときだけ
const INVITE_ONLY='<b>いまは新しい登録を止めています</b>友だちからノートのリンクか合言葉が届いた人は、使えます。';
// 年齢の確認（2026-12-22 ユーザー「18歳以上だけにする」「アカウントごと」）：知らない人とつながる前に生まれた年と月を一度だけ聞き、18歳未満は使えない。答えはアカウントに残り、あとから変えられない
const TERMS_A='<a href="terms.html">利用規約</a>と<a href="privacy.html">プライバシーポリシー</a>';
// 書いた文を機械で確かめることへの同意。規約とは別に、自分でチェックを入れてもらう（2026-12-24 ユーザー決定「2つとも直す」）
const WORDS_C='<label class="gck"><input type="checkbox" id="gCk"><span>使えない言葉がないか、書いた文を機械で確かめ、闇バイト・薬物などの文を止めた回数を記録することに同意します</span></label>';
// 18歳未満の年と月をえらんだときだけ、保護者の同意のらんを出す（2026-12-24）
const PAR_C='<label class="gck" id="gParL" hidden><input type="checkbox" id="gPar"><span>保護者の同意をもらっています</span></label>';
const ageOf=(y,m)=>{const t=new Date(Date.now()+9*36e5);return t.getUTCFullYear()-y-(t.getUTCMonth()+1<m?1:0)};
document.addEventListener('change',e=>{if(e.target.id!=='byY'&&e.target.id!=='byM')return;const l=$('#gParL');if(l)l.hidden=!($('#byY').value&&$('#byM').value&&ageOf(+$('#byY').value,+$('#byM').value)<18)});
const agreeW=async()=>{const r=await sb.rpc('agree_watch');return r.error?.code==='PGRST202'?sb.rpc('agree_words'):r}; // SQL を入れる前は、前の同意だけ
function wordsVal(){if(!$('#gCk').checked)throw '同意のらんに、チェックを入れてください'}
const birthSel=()=>{const now=new Date().getFullYear();return `<div class="bys"><select id="byY" aria-label="生まれた年"><option value="">生まれた年</option>${Array.from({length:91},(_,i)=>now-5-i).map(y=>`<option value="${y}">${y}年</option>`).join('')}</select><select id="byM" aria-label="生まれた月"><option value="">月</option>${Array.from({length:12},(_,i)=>`<option value="${i+1}">${i+1}月</option>`).join('')}</select></div>`};
// 13歳から使える。日本の今の年と月で数える（サーバーの agree_terms と同じ）
function birthVal(){const y=+($('#byY')?.value||0),m=+($('#byM')?.value||0);if(!y||!m)throw '生まれた年と月をえらんでください';
 const a=ageOf(y,m);if(a<13)throw 'Duariは13歳から使えます';if(a<18&&!$('#gPar')?.checked)throw '保護者の同意のらんに、チェックを入れてください';return {p_y:y,p_m:m}}
async function askDelete(){return await ask('<b>アカウントを消しますか？</b>ノートに書いた日記は「退会した人」の名前で残ります（写真は外れます）。グループからはぬけ、2人や知らない人とのノートは終わりになります。デイリーレター、みんなの日記、友だち、写真、紹介、ペンネームは消えます。通報に関わる記録は1年残ります。','つぎへ',{red:true})
 &&await ask('<b>本当に消しますか？</b>元には戻せません。同じメールアドレスで、あとから新しくアカウントをつくることはできます。','アカウントを消す',{red:true})}
async function doDelete(){await rpc('delete_my_account');await Promise.race([pushOff(),wait(4000)]);await explain('<b>アカウントを消しました</b>今までありがとうございました。');try{Object.keys(localStorage).filter(k=>k.startsWith('duari:')).forEach(k=>localStorage.removeItem(k))}catch(e){}await forgetPhotos();try{await sb.auth.signOut()}catch(e){}location.replace(location.pathname)}
// 前の置き場所（GitHub Pages）からひらいた人を、新しいアドレスへ案内する（2026-12-24 ユーザー「引越ししよう」）
// ホーム画面のアイコンからひらいた人は、アイコンも通知も前のアドレスのままなので、画面で知らせる。ブラウザの人はそのまま送る
const MOVED=CFG.movedTo&&location.hostname==='duari-app.github.io'?CFG.movedTo:'';
function movedGate(){
 const el=document.createElement('div');el.id='gate';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','ひっこしました');
 el.innerHTML=`<div class="gw"><img class="gm" src="mark.png" alt=""><h1>ひっこしました</h1><p class="gl">新しいDuariをひらいて、${IS_IOS?'共有ボタン':'メニュー'}から「ホーム画面に追加」。同じメールアドレスでログインすると、続きから使えます。</p><a class="btn" id="mGo" href="${MOVED+location.hash}" target="_blank" rel="noopener">新しいDuariをひらく</a><p class="gh gt">前のアイコンは、消してだいじょうぶです。</p></div>`;
 document.body.appendChild(el);requestAnimationFrame(()=>el.classList.add('on'));
 // 新しいほうで通知をオンにしたとき、二重に届かないように、前のほうは止める
 $('#mGo').addEventListener('click',async()=>{await pushOff()},{once:true});
}
// 前からの人にも、きまりへの同意と年齢を一度だけ聞く（2026-12-24 ユーザー「全部。管理人は通報分だけ読む」）
function termsGate(hasBirth){return new Promise(res=>{
 const el=document.createElement('div');el.id='gate';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','利用規約');
 el.innerHTML=`<div class="gw"><img class="gm" src="mark.png" alt=""><h1>Duari</h1><p class="gl">通報されたときに管理人が読めるのは、そのページと、前後4ページずつの文です。</p>${hasBirth?'':birthSel()+PAR_C}<p class="gh gt">${TERMS_A}に同意して使います。</p>${WORDS_C}<button class="btn" id="tGo">同意してつづける</button>${isOwner?'':'<button type="button" class="linkbtn gsw" id="tDel">アカウントを消す</button>'}</div>`;
 document.body.appendChild(el);requestAnimationFrame(()=>el.classList.add('on'));
 const busy=async(b,fn)=>{b.disabled=true;try{await fn()}catch(e){console.error(e);tell(typeof e==='string'?e:NETERR,{el:b})}b.disabled=false};
 $('#tGo').onclick=e=>busy(e.currentTarget,async()=>{const bv=hasBirth?{}:birthVal();wordsVal();await rpc('agree_terms',bv);
  // サーバーの直しがまだのときは、入ったあとにもう一度聞く
  const {error}=await agreeW();if(error&&error.code!=='PGRST202')throw NETERR;el.classList.remove('on');setTimeout(()=>el.remove(),350);res()});
 $('#tDel')&&($('#tDel').onclick=e=>{const b=e.currentTarget;busy(b,async()=>{if(await askDelete())await doDelete()})});
})}
async function ageGate(){let ok=await rpc('my_age_ok');
 if(ok===null||ok===undefined){let b=ls.get('birth',null);
  if(!b||!b.y){const opts=birthSel();
   if(!await ask('<b>知らない人とつながる前に</b>生まれた年と月をえらんでください。知らない人とのノートは18歳からです。相手には見えません。あとから変えられないので、正しく選んでください。','つぎへ',{opts}))return false;
   b={y:+($('#byY')?.value||0),m:+($('#byM')?.value||0)};if(!b.y||!b.m){await explain('生まれた年と月をえらんでください。');return false}}
  ok=await rpc('set_birth',{p_y:b.y,p_m:b.m});try{localStorage.removeItem('duari:birth')}catch(e){}}
 if(!ok){await explain('<b>知らない人とのノートは、18歳からです</b>友だちとのノートとデイリーレターは、今までどおり使えます。');return false}
 return true}
// 知らない人とつながる前に、一度だけ出す注意（2026-12-24 ユーザー「はいお願いします」）
async function yamiNote(){if(ls.get('yami',0))return true;
 if(!await ask('<b>仕事のさそいは、禁止です</b>「かんたんに稼げる」は、闇バイトかもしれません。ほかのアプリへのさそいにも答えないで、通報してください。もう関わってしまったら、警察の #9110 へ。','わかった'))return false;
 ls.set('yami',1);return true}
async function randomMatch(){if(!await ageGate()||!await yamiNote())return;if(!approved){explain(INVITE_ONLY);return}const r=await rpc('random_match',{p_test:TEST,p_tz:myTz||null,p_cc:myCc||null});go(r.code)}

/* ---------- shelf ---------- */
// いちばん新しいページの見出しだけを読む（2026-12-22）。サーバーにまだ無いときは、前の読み方にもどす
const lastPages=ids=>rpc('page_last',{p_ids:ids}).catch(()=>rpc('page_heads',{p_ids:ids}));
async function refreshInfo(){
  const mine=await q(sb.from('diary_members').select('diary_id').eq('user_id',me));
  const ids=mine.map(x=>x.diary_id);
  const next={};
  if(ids.length){
    const [ds,heads]=await Promise.all([q(sb.from('diaries').select(DSEL).in('id',ids)),lastPages(ids)]);
    const lastBy={};(heads||[]).forEach(h=>{const p=mapP(h);if(!lastBy[h.diary_id]||lastBy[h.diary_id].n<p.n)lastBy[h.diary_id]=p});
    let pls=[];try{pls=await q(sb.from('diary_places').select('diary_id,name,lat,lng,radius_m').in('diary_id',ids))}catch(e){}
    for(const r of ds){const d=mapD(r);const pl=pls.find(x=>x.diary_id===d.id);if(pl)d.place={name:pl.name,lat:pl.lat,lng:pl.lng,radius:pl.radius_m};const last=lastBy[d.id]||null;next[d.code]={d,last,st:state(d,last?[last]:[])}}
  }
  // 一番上への固定は、次の月のノートへ1回だけ引きつぐ（2026-12-24 総点検108）
  {const mv=ls.get('pinmv',{});let pins=ls.get('pins',[]),ch=false;for(const c of [...pins]){const n=next[c]&&Object.keys(next).find(k=>next[k].d.id===next[c].d.nextId);if(!n||mv[c])continue;mv[c]=1;ch=true;pins=[...new Set(pins.map(x=>x===c?n:x))]}if(ch){ls.set('pins',pins);ls.set('pinmv',mv)}}
  info=next;myList=Object.values(info).map(i=>({id:i.d.id,code:i.d.code}));
  await loadProfiles(Object.values(info).flatMap(i=>i.d.members||[]));
  for(const [c,i] of Object.entries(info)){const op=ls.get('opened-'+c,{});const l=i.last;const unread=l&&l.author!==me&&(l.deliverAt||0)<=Date.now()&&!op[l.n];i.unread=unread;i.go=i.st.k==='mine'||!!unread}
}
function rowOf(code){
  const i=info[code];if(!i)return '';const d=i.d,st=i.st,l=i.last;const ms=d.members||[];const others=ms.filter(v=>v!==me);
  const grp=d.mode==='group';
  const solo=d.mode==='solo';const name=solo?'わたしの日記':grp?(d.gname||'グループ'):others.length?nameOf(others[0],d):(d.mode==='random'?'相手をさがしています':'相手を待っています');
  const icon=solo?av(me,d):grp?gIcon(d):others.length?av(others[0],d):`<span class="av" style="--c:#c7c7cc">？</span>`;
  // 名前の下は、だれの番かだけ（2026-12-23 ユーザー決定）。届いたページは右の赤い点で分かる
  const msg=i.unread&&!['mine','theirs'].includes(st.k)?'ページが届きました':{mine:'あなたの番',tomorrow:'今日はもう書きました',theirs:`${nameOf(st.holder,d)} さんの番`,transit:!l?'':st.mine?`配達中・あと${left(l.deliverAt-Date.now())}で届きます`:`届くまで あと${left(l.deliverAt-Date.now())}`,wait:d.mode==='random'?'つながるのを待っています':`合言葉 ${code}`,full:'書き終えました',closed:'終わった日記'}[st.k];
  const done=st.k==='full'||st.k==='closed';
  const pinned=(ls.get('pins',[])).includes(code);
  return `<a class="nr ${st.k==='mine'?'go':''} ${done?'done':''}" href="#d-${esc(code)}">${icon}<div class="nm"><div><b>${esc(name)}</b>${d.test||d.vol>1||d.mode==='random'?`<span class="md">${[d.test?'テスト':'',d.mode==='random'?MODE.random:'',d.vol>1?`${d.vol}冊目`:''].filter(Boolean).join('・')}</span>`:''}</div><p>${esc(msg||'')}</p></div><span class="rt">${pinned?`<span class="pin">${IC.pin}</span>`:''}<small>${esc(when(l?.at||d.created))}</small>${i.go?'<span class="dot"></span>':''}</span></a>`;
}
function drawShelf(){
  if(view!=='shelf')return;
  const pins=ls.get('pins',[]);
  // まだ相手がいないノートは一覧に並べず、下に1行でまとめる（2026-12-21 ユーザー「邪魔」）
  const waitC=Object.keys(info).filter(c=>{const d=info[c].d;return !d.place&&!d.closed&&d.mode!=='solo'&&(d.members||[]).length<2});
  let codes=Object.keys(info).filter(c=>!info[c].d.place&&!waitC.includes(c));
  if(query){const qq=query.toLowerCase();codes=codes.filter(c=>{const d=info[c].d;return [d.gname,...(d.members||[]).map(id=>nameOf(id,d))].some(s=>String(s||'').toLowerCase().includes(qq))})}
  const t=c=>info[c].last?.at||info[c].d.created||0;
  // 上がふたり（知らない人も）、下がグループ（2026-12-24 ユーザー決定）。それぞれの中は、固定・自分の番・新しい順、終わったノートは最後
  const end=c=>['full','closed'].includes(info[c].st.k),my=c=>info[c].st.k==='mine';
  codes.sort((a,b)=>(end(a)-end(b))||(pins.includes(b)-pins.includes(a))||(my(b)-my(a))||(t(b)-t(a)));
  const all=Object.keys(info).filter(c=>!info[c].d.place&&!waitC.includes(c)).length;
  const grp=(h,list)=>list.length?`<div class="sec">${h}</div><div class="grp">${list.map(rowOf).join('')}</div>`:'';
  $('#list').innerHTML=!all?`<div class="card" style="text-align:center;align-items:center;padding:28px 16px"><img class="dmk2" src="mark.png" alt="" width="64" height="64" style="margin:0 auto 12px"><h3>まだノートがありません</h3><p>合言葉をもらった人も、ここから。</p><a class="btn" href="#start" style="max-width:260px">ノートをはじめる</a></div>`
   :(grp('ふたり',codes.filter(c=>info[c].d.mode!=='group'))+grp('グループ',codes.filter(c=>info[c].d.mode==='group'))||'<p class="empty">見つかりませんでした</p>')
   +(waitC.length?`<button class="hmore" id="bWait" style="display:block;width:100%;margin-top:14px;border:0;background:none;color:var(--sub);font:inherit;text-align:center">相手を待っているノート ${waitC.length}冊</button>`:'');
  $('#bWait')&&($('#bWait').onclick=()=>sheet([{hint:'まだ相手が参加していないノートです。合言葉を相手に送ると参加できます'},...waitC.map(c=>{const d=info[c].d;return {label:d.mode==='random'?'知らない人：相手をさがしています':`${d.mode==='group'?'グループ「'+(d.gname||'グループ')+'」':'ふたり'}・合言葉 ${d.code||c}`,go:()=>location.hash='d-'+c}})]));
  tabs('shelf');
}
let noFr=false;// 友だちがまだ1人もいない。手紙の画面から、さそえるようにする
let asksN=0,frN=0;// frN＝届いているフレンドリクエストの数（2026-12-23）
let invs=[];
const asksWord=()=>invs.length&&asksN===invs.length?'ノートへの招待':invs.length?'申しこみと招待':'交換日記の申しこみ';
let asksBad=false;
async function loadAsks(){if(!approved||!me)return [];let bad=false;const no=v=>()=>{bad=true;return v};const [a,v,f]=await Promise.all([rpc('my_asks').catch(no(null)),rpc('my_diary_invites').catch(no(null)),rpc('friend_asks').catch(no(null))]);
  asksBad=bad;if(v)invs=v;else if(!bad)invs=[];if(f!=null)frN=f;if(a)asksN0=a.length;asksN=asksN0+invs.length;return a||[]}
let asksN0=0;
// 手紙の画面と便せんの行き来：同じ1枚の紙が、大きくなって手前に来る・元の場所に戻る（2026-12-23）
let paperGo=null,paperOn=null;
const paperMini=v=>`<b>${new Date().getMonth()+1}月${new Date().getDate()}日</b><p class="${v?'':'nt'}">${v?esc(v):'今日あったことを、ひとこと。'}</p>${IC.pen}`;
// いまの画面をそのまま上に重ねておく（下で次の画面に描きかえて、重ねた分をうすくして消す）
function paperKeep(){
  const a=app.getBoundingClientRect(),l=document.createElement('div'),m=document.createElement('main');l.className='pfl';l.setAttribute('aria-hidden','true');
  Object.assign(m.style,{position:'absolute',boxSizing:'border-box',margin:0,left:a.left+'px',top:a.top+'px',width:a.width+'px',maxWidth:'none'});
  const old=[...app.childNodes];l.appendChild(m);m.append(...old);
  l.inert=true;document.body.appendChild(l);return l;
}
// S=小さい便せんの場所、L=書く画面の便せんの場所。grow=大きくなる向き。to=着いた先の本物の紙（動いている間はかくす）
function paperFly(l,S,L,grow,to,text){
  const k=S.width/L.width,H=S.height/k,D=grow?460:400,F=document.createElement('div');F.className='pfly';
  Object.assign(F.style,{width:L.width+'px',height:L.height+'px'});
  F.innerHTML=`<div class="tnw" style="width:${S.width}px;height:${S.height}px;transform:scale(${1/k})">${paperMini(text)}</div><div class="tdcard"><div class="tdd">${new Date().getMonth()+1}月${new Date().getDate()}日</div><textarea tabindex="-1" readonly placeholder="今日あったことを、ひとこと。"></textarea><span class="tdn">${[...text].length} / 200</span></div>`;
  F.querySelector('textarea').value=text;F.inert=true;F.setAttribute('aria-hidden','true');document.body.appendChild(F);to.style.visibility='hidden';const src0=l.querySelector(grow?'#tnW':'#tdCard');if(src0)src0.style.visibility='hidden';
  const n=30,mj=u=>u*u*u*(10-15*u+6*u*u),ks=[],o={duration:D,fill:'both',easing:'linear'};
  for(let i=0;i<=n;i++){const e=mj(i/n),q=grow?e:1-e,z=k+(1-k)*q;ks.push({transform:`translate(${S.left+(L.left-S.left)*q}px,${S.top+(L.top-S.top)*q}px) scale(${z})`,clipPath:`inset(0 0 ${(L.height-H)*(1-q)}px 0 round ${6/z}px)`})}
  const big=F.querySelector('.tdcard'),small=F.querySelector('.tnw');
  big.animate(grow?[{opacity:0},{opacity:0,offset:.25},{opacity:1,offset:.8},{opacity:1}]:[{opacity:1},{opacity:0,offset:.6},{opacity:0}],o);
  small.animate(grow?[{opacity:1},{opacity:0,offset:.45},{opacity:0}]:[{opacity:0},{opacity:0,offset:.4},{opacity:1}],o);
  l.animate([{opacity:1},{opacity:0}],{duration:D*.7,fill:'both',easing:'ease-out'});
  const p=paperOn=Promise.race([F.animate(ks,o).finished.catch(()=>{}),wait(D+400)]).then(()=>{to.style.visibility='';F.remove();l.remove();if(paperOn===p)paperOn=null});
  return p;
}
const cdNow=()=>{const n=new Date(),t=new Date(n);t.setHours(20,0,0,0);if(t<=n)t.setDate(t.getDate()+1);const x=Math.min(86399,Math.ceil((t-n)/1000));return [x/3600|0,(x%3600)/60|0,x%60].map(v=>String(v).padStart(2,'0')).join(':')}; // 次の20時まで。切り上げ：0になるのが、ちょうど20時
const homeKey=()=>ymd()+(new Date().getHours()>=20); // 日づけか20時をまたぐと変わる
const AHEAD='時差のぶん、あとでひらきます'; // 国を移った日は、前の国の20時まで待つ（2026-12-24 総点検62）
let homeC=null,homeAt=0; // 前に見た手紙の画面の中身。戻ってきたときに、読みこみを待たずに出す
async function openHome(){
  const back=view==='today'&&!RM&&!swiped&&$('#tdCard')&&!$('.tdw.sealing')?{r:$('#tdCard').getBoundingClientRect(),v:$('#tdB').value,l:paperKeep()}:null;
  view='home';stopSubs();
  app.innerHTML=`${topNav()}
   <h1 class="big">${TN}</h1>
   ${!ready?`<div class="warn">${failMsg?esc(failMsg):'読み込んでいます…'}</div>`:''}
   <div id="pa"></div><div id="hm"></div>`;
  // iPhoneのSafariで使っている人に、通知はホーム画面から、と一度だけ伝える（2026-12-24 点検17）
  if(ready&&me&&approved&&IS_IOS&&!STANDALONE&&!ls.get('iosHomeTip',0)){$('#pa').innerHTML=`<div class="card pa"><div class="row" style="flex-wrap:nowrap"><div style="flex:1"><h3>通知を受けとるには</h3><p>Safariの共有ボタンから「ホーム画面に追加」して、そちらからひらくと、番が来たときなどに通知が届きます。</p></div><button class="nbtn" id="iosN" aria-label="とじる" style="color:var(--sub)">${IC.close}</button></div></div>`;$('#iosN').onclick=()=>{ls.set('iosHomeTip',1);$('#pa').innerHTML=''}}
  if(ready&&me&&approved&&PUSH_OK&&Notification.permission==='default'&&!ls.get('pushAsk',0)&&(STANDALONE||!IS_IOS)){
    $('#pa').innerHTML=`<div class="card pa"><div class="row" style="flex-wrap:nowrap"><div style="flex:1"><h3>通知をオンにしますか？</h3><p>${PUSH_WHAT}</p></div><button class="btn sml" id="paY">オン</button><button class="nbtn" id="paN" aria-label="あとで" style="color:var(--sub)">${IC.close}</button></div></div>`;
    $('#paY').onclick=e=>guardLite(async()=>{ls.set('pushAsk',1);await pushSave(true);paBye('通知をオンにしました')},e.currentTarget);
    $('#paN').onclick=()=>{ls.set('pushAsk',1);paBye('プロフィールの設定で、オンにできます')};
    const paBye=t=>{const c=$('#pa').firstElementChild,h=c.querySelector('h3');hush(t);c.style.pointerEvents='none';c.querySelectorAll('p,button').forEach(e=>e.animate([{opacity:1},{opacity:0}],{duration:RM?1:200,fill:'forwards'}));h.classList.add('swt');inPlace(h,t);setTimeout(()=>shrinkOut(c),1900)};
  }
  tabs('home');
  if(!ready||!me){back?.l.remove();return}
  // 前に読んだ分があれば先に見せる（ホームに戻るたびに、手紙が消えて出なおすのを防ぐ）
  let hk=homeKey();const hc=homeC&&homeC.k===hk&&homeC.me===me?homeC:null;let tn=hc?hc.tn:[],ln=hc?hc.ln:[],got=!!hc,bad=false,show=false,late1=false,zero=false,gone=null,fl=null,tickOn=null;const hm0=$('#hm'),here=()=>view==='home'&&$('#hm')===hm0; // show：20時の動きの最中（描き直しは終わってから）。zero：数字を0で止めておく。
  // bad：通信できず、今日の手紙が読めていない（書いていないとは言わない。2026-12-24 総点検68）
  // ひらける手紙は、自分で押すまで封のまま。読んだら「開封済み」（2026-12-22）
  // 封をひらいただけでは手紙の画面に進まない。その場で開封済みのカードになり、もう一度押すと手紙の画面（2026-12-22 ユーザー決定）
  const sealed=x=>x.opened&&!x.mine&&!!x.id&&!ltRead(x.id);
  // まだ読んでいない手紙は、封をして送り出すときと同じ封筒で見せる（2026-12-22 ユーザー決定）。go=いま押してひらける
  const envCard=(x,go)=>`<div class="tne${go?' go':''}" data-id="${esc(x.id||'')}"${go?` data-lt="${esc(x.id)}" role="button" tabindex="0"`:''} aria-label="${esc(x.name)}の手紙、${go?'未開封。押すとひらきます':'まだひらけません'}"><div class="evp" aria-hidden="true"><img class="eb" src="env-back.webp" alt=""><img class="ef" src="env-front.webp" alt=""><img class="fs" src="env-flap.webp" alt=""><span class="fp"><img class="fo" src="env-flap.webp" alt=""><img class="fi" src="env-flapin.webp" alt=""><img class="wx" src="wax-a.webp" alt=""><img class="wx r" src="wax-a.webp" alt=""></span></div><div class="cap">${ltAv(x.author,x.name,x.photo_av)}<div><b>${esc(x.name)}</b>${go?'':'<small>まだひらけません</small>'}</div></div></div>`;
  // ひらいた手紙と自分の手紙は、封筒から出した便せんそのもの。並び（だれ・写真・文）は、押して大きくしたときの紙と同じ（2026-12-23 見本）
  const tcard=x=>{if(!x.mine&&(!x.opened||sealed(x)))return envCard(x,x.opened);const ph=x.photo&&src(x.photo),op=x.opened&&!x.mine,rx=x.rx||x.cm;
    return `<div class="tnc ltpaper${ph?' wp':''}${op||rx?' ft':''}"${x.id?` data-lt="${esc(x.id)}" role="button" tabindex="0"`:''}>${letterIn(x,ph)}${op||rx?`<div class="lpf">${op?`<span class="opd">${IC.opened}開封済み</span>`:''}<span class="tcm">${x.rx?`♡ ${x.rx}`:''}${x.rx&&x.cm?'　':''}${x.cm?`💬 ${x.cm}`:''}</span></div>`:''}</div>`};
  const more={}; // 「ほか○人」を押して、残りも出したか
  let late0=false; // 封をひらいている最中の描き直しは、動きが終わってから
  const draw=force=>{if(!here())return;if(show&&!force){late1=true;return}if(document.querySelector('.tne.op')){late0=true;return}if(paperOn){paperOn.then(()=>draw());return}const tw=tn.some(x=>x.mine);const codes=Object.keys(info).filter(c=>!info[c].d.place);const gos=codes.filter(c=>info[c].go);
    const cd=()=>zero?'00:00:00':cdNow();
    const late=new Date().getHours()>=20;
    // 今日まだ書いていなければ、自分の便せんがいちばん前。押すとそのまま書く画面になる
    const wr=got&&!tw,ns=wr?3:4;
    // 4枚までは1画面に。残りは「ほか○人」を押すと、その下に出る（2026-12-24 総点検56）
    const rest=(L,n,k)=>L.length<=n?'':more[k]?`<div class="tng tnm${L[0].opened?' op':''}">${L.slice(n).map(tcard).join('')}</div>`:`<button class="tnn tnr" data-more="${k}">ほか${L.length-n}人${IC.chev}</button>`;
    $('#hm').innerHTML=`<div class="cdn"><div class="k${late&&!tw?' now':''}">${late&&tw?'次の開封まで':late?'開封の時間です':'開封まで'}</div>${late&&!tw?'':`<div class="t" id="cdT">${cd()}</div>`}${late&&!bad?`<div class="d" id="cdD">${late&&tw?(tn.some(sealed)?'開封の時間です':tn.some(x=>!x.mine&&!x.opened)?AHEAD:'今日の封はひらきました'):'書いて封をすると、すぐに読めます'}</div>`:''}</div>
      ${frN?`<a class="hmore" href="#follows" style="display:block;margin:0 0 12px">フレンドリクエストが${frN}件あります</a>`:''}
      ${asksN?`<a class="hmore" href="#asks" style="display:block;margin:0 0 12px">${asksWord()}が${asksN}件あります</a>`:''}
      <div class="sec">Today${tn.length?`<span style="float:right;font-weight:600">${tn.length}人が書きました</span>`:''}</div>
      ${tn.length||wr?`<div class="tng${tn[0]?.opened?' op':''}" id="tnToday">${wr?`<div class="tnw" id="tnW" role="button" tabindex="0" aria-label="今日のデイリーレターを書く">${paperMini(ls.get('tdraft-'+ymd(),''))}</div>`:''}${tn.slice(0,ns).map(tcard).join('')}</div>`:''}
      ${tn.length?`${rest(tn,ns,'t')}${tn[0].opened||!tw?`<p class="tnn" id="tnF">${tn[0].opened?(tn.some(sealed)?'ひらけるのは、次の日の20:00まで':'今日の封は、ぜんぶひらきました'):'友だちの今日は、あなたも書くと読めます'}</p>`:''}`:got?'<p class="empty">まだ誰も書いていません</p>':bad?'<button class="tnn tnr" id="hmR">もう一度読みこむ</button>':'<p class="empty ld">読みこんでいます…</p>'}
      ${noFr&&!frN?'<a class="hmore" href="#follows" style="display:block;margin-top:14px">友だちをさそう</a>':''}
      ${ln.length?`<div class="sec">Yesterday<span style="float:right;font-weight:600">次の20:00まで</span></div><div class="tng${ln[0].opened?' op':''}">${ln.slice(0,4).map(tcard).join('')}</div>${rest(ln,4,'y')}${ln[0].opened?'':`<p class="tnn">${ln[0].wrote?AHEAD:'昨日は書かなかったので、封のままです'}</p>`}`:''}
      ${gos.length?`<a class="hmore" href="#write" style="display:block;margin-top:10px">あなたの番のノートが${gos.length}冊あります</a>`:''}`;
    const bind=el=>{const x=[...tn,...ln].find(y=>y.id===el.dataset.lt);if(!x)return;
      const go=async()=>{if(!sealed(x)){openLetter(x,()=>{if(view==='home')route()},el);return}if(el._op)return;el._op=1;
        ltRead(x.id,true);const html=tcard(x);await letterOut(el,html);if(!el.isConnected)return;
        const w=document.createElement('div');w.innerHTML=html;const n=w.firstElementChild;await Promise.race([Promise.all([...n.querySelectorAll('img')].map(i=>i.decode().catch(()=>{}))),wait(800)]);// 1px未満のずれも見えないよう、重ねてから入れかえる
        if(el.classList.contains('op')){n.classList.add('ov');el.appendChild(n);await n.animate([{opacity:0},{opacity:1}],{duration:160,fill:'both'}).finished.catch(()=>{});if(!el.isConnected)return;n.getAnimations().forEach(a=>a.cancel());n.classList.remove('ov')}
        el.replaceWith(n);bind(n);
        if(!document.querySelector('.tne.op')){if(late0){late0=false;draw()}else if(!tn.some(sealed)){const d=$('#cdD'),f=$('#tnF');if(d&&tn.some(y=>y.mine)&&new Date().getHours()>=20)d.textContent='今日の封はひらきました';if(f&&tn[0]?.opened)f.textContent='今日の封は、ぜんぶひらきました'}}};
      el.onclick=go;el.onkeydown=e=>{if(e.key==='Enter')go()}};
    $('#hm').querySelectorAll('[data-lt]').forEach(bind);
    const shut=root=>root.querySelectorAll('.tne:not(.go)').forEach(shutTap);
    $('#hm').querySelectorAll('[data-more]').forEach(b=>b.onclick=()=>{const k=b.dataset.more,w=document.createElement('div');more[k]=1;w.innerHTML=k==='t'?rest(tn,ns,k):rest(ln,4,k);const m=w.firstElementChild;b.after(m);m.querySelectorAll('[data-lt]').forEach(bind);shut(m);phrase(m);grow(m);shrinkOut(b)});
    $('#hmR')&&($('#hmR').onclick=()=>openHome());
    const pw=$('#tnW');if(pw)pw.onkeydown=e=>{if(e.key==='Enter')pw.click()};if(pw)pw.onclick=()=>{if(paperOn)return;if(swapEnd)swapEnd();if(approved&&!RM)paperGo={r:pw.getBoundingClientRect(),v:ls.get('tdraft-'+ymd(),''),l:paperKeep()};location.hash='today'};
    const shutTap=e=>e.onclick=()=>{const c=e.querySelector('.cap small');c.classList.add('swt');const o=[...tn,...ln].filter(x=>!x.mine),x=o.find(y=>y.id===e.dataset.id)||{},td=tn.includes(x);tell(td&&!tw?'あなたも書くと読めます':td&&!late?'20:00にひらきます':x.wrote?AHEAD:'書かなかった日の分です',{el:c});if(!RM)e.querySelector('.evp').animate([0,-1.6,1.3,-.8,.4,0].map(a=>({transform:`rotate(${a}deg)`})),{duration:420,easing:'ease-out'})};
    shut($('#hm'));
    // 1秒ごとの数字。残り10秒からは紙のようにめくれ、0になったら open20（2026-12-24）
    const fx=!RM&&window.LFX,tick=()=>{const e=$('#cdT');if(!e||!here()||zero)return;const v=cd(),n=/^00:00:(\d\d)$/.test(v)?+v.slice(6):99,big=fx&&!late&&!document.hidden;
      if(homeKey()!==hk){if(big&&got&&new Date().getHours()===20&&fl&&fl.el===e){open20(tw);return}
        setTimeout(()=>{if(here())route()},1000+Math.random()*2500);return}/* 全員が同じ瞬間に読みに行かないよう、少しずらす（2026-12-22） */
      if(big&&n<=10&&n>0&&got&&!$('.tne.op')){if(!fl||fl.el!==e){fl?.end();e.textContent=v;fl=LFX.flip(e)}else fl.to(v);if(tw&&!gone&&!busy()){show=true;gone=LFX.away(leave())}}else{if(fl){fl.end();fl=null}e.textContent=v}
      next()},next=()=>{clearTimeout(window._cdI);window._cdI=setTimeout(tick,1000-Date.now()%1000+12)};
    clearTimeout(window._cdI);tickOn=next;if(!zero)next();
    [...tn,...ln].filter(x=>sealed(x)&&x.photo&&src(x.photo)).slice(0,8).forEach(x=>{new Image().src=src(x.photo)});
    tabs('home')};
  const busy=()=>!!(paperOn||document.querySelector('#lt,#pf,#sheet.on,#dlg.on,.fxbook,.tne.op'));
  // さがっていくもの：友だちの封筒と、その下ぜんぶ。自分の手紙だけが残る
  const leave=()=>{const t=$('#tnToday');if(!t)return [];const L=[...t.querySelectorAll('.tne')];for(let e=t.nextElementSibling;e;e=e.nextElementSibling)L.push(...(e.matches('.tng')?e.children:[e]));return L};
  // 友だちの手紙は、画面に出る3通だけ新しいものを届いた順に（新しい封筒がいつも最後に並ぶ）。残りは「ほか○人」
  const order=L=>{const f=L.filter(x=>!x.mine).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));return [...L.filter(x=>x.mine),...f.slice(0,3).reverse(),...f.slice(3)]};
  const dated=()=>[[tn,0],[ln,1]].forEach(([L,b])=>L.forEach(x=>{x.day=hk.slice(0,10);if(b){const d=new Date(x.day+'T12:00');d.setDate(d.getDate()-1);x.day=ymd(d)}}));
  const tonight=async()=>{const L=order(await rpc('tonight',{p_tz:myTz||null})||[]);await sign(L.flatMap(x=>[x.photo,x.photo_av]));return L};
  // 20時ちょうど（2026-12-24）：数字を0で止め、手紙を読みに行き、封筒を1通ずつすべりこませる。並んだら、次の開封までの数字へめくれる。封は今までどおり自分で押してひらく
  const open20=async tw=>{show=zero=true;const t0=Date.now(),f0=fl.to('00:00:00'),out=()=>{zero=show=false;fl?.end();fl=null};
    try{
      if(!tw){await wait(1000+Math.random()*1500);out();if(here())route();return}
      gone=gone||LFX.away(leave(),{D:600});await wait(Math.random()*900); // 全員が同じ瞬間に読みに行かないように
      // 端末の時計が少し進んでいると、サーバーではまだ20時前のことがある。そのときは少し待ってもう一度
      let L=null;for(let i=0;i<3&&here();i++){if(i)await wait(1300);L=await tonight().catch(()=>null);if(L&&(L.every(x=>x.mine)||L.some(x=>!x.mine&&x.opened)))break}
      await Promise.all([f0,gone]);if(!here()){return}if(!L){out();route();return}
      if(paperOn)await paperOn;
      const y0=$('#tnToday')?.getBoundingClientRect().top,k0=$('.cdn .k')?.textContent,nx=$('#hm');
      tn=L;ln=[];hk=homeKey();dated();homeC={k:hk,me,tn,ln};homeAt=Date.now();draw(true);phrase(nx);
      fl.end();fl=LFX.flip($('#cdT'));fl.hold();
      const g=$('#tnToday'),dy=g&&y0!=null?y0-g.getBoundingClientRect().top:0,k=$('.cdn .k'),k1=k.textContent;if(k0&&k0!==k1){k.textContent=k0;LFX.swap(k,k1)}
      fade($('#cdD'),0,1,{duration:400,delay:300});for(let e=$('.cdn').nextElementSibling;e;e=e.nextElementSibling){LFX.shift(e,0,dy);if(g&&g.compareDocumentPosition(e)&4)fade(e,0,1,{duration:500,delay:1900})}
      const R=[-9,8,-6],X=[-26,22,-14];await Promise.all([...(g?g.querySelectorAll('.tne'):[])].map((e,i)=>LFX.slideIn(e,{rot:R[i%3],x:X[i%3],delay:120+i*210})));
      await wait(Math.max(0,t0+3000-Date.now()));if(!here())return;
      await fl.to(cdNow(),{stag:48});out();if(late1){late1=false;draw()}else tickOn();
    }catch(e){console.error(e);out();if(here())route()}};
  // 開いているあいだに、友だちの手紙が届いたかを見る（2026-12-24）
  const peek=async()=>{if(document.hidden||!here()||show||!got||busy()||homeKey()!==hk)return;const L=await tonight().catch(()=>null);
    if(!L||!here()||show||busy()||homeKey()!==hk)return;homeAt=Date.now();const sig=A=>JSON.stringify(A.map(x=>[x.id,x.opened,x.rx,x.cm,x.name,x.photo_av]));if(sig(L)===sig(tn))return;
    const fresh=new Set(L.filter(x=>!x.mine&&!tn.some(y=>y.id===x.id)).map(x=>x.id)),g0=$('#tnToday'),id=e=>e.id||e.dataset.id||e.dataset.lt,was=new Map(),box=e=>e.getBoundingClientRect();
    if(g0)for(const e of g0.children)was.set(id(e),[box(e),e]);const sec=()=>[...document.querySelectorAll('#hm>*')].filter(e=>$('#tnToday')&&$('#tnToday').compareDocumentPosition(e)&4),s0=sec().find(e=>e.matches('.sec')),y0=s0&&box(s0).top,c0=$('#hm .sec span')?.textContent||'';
    tn=L;dated();homeC={k:hk,me,tn,ln};draw();const g=$('#tnToday');if(!fresh.size||RM||!window.LFX||!g)return;phrase($('#hm'));
    hush(`${L.filter(x=>fresh.has(x.id)).map(x=>x.name).join('、')}の手紙が届きました`);
    const s1=sec().find(e=>e.matches('.sec'));if(s1&&y0!=null){const d=y0-box(s1).top;sec().forEach(e=>LFX.shift(e,0,d))}
    let i=0;const now=new Set();for(const e of [...g.children]){const k=id(e),b=box(e),o=was.get(k);now.add(k);
      if(o){LFX.shift(e,o[0].left-b.left,o[0].top-b.top);continue}
      if(!fresh.has(k)||!e.matches('.tne'))continue;const go=e.matches('.go'),sm=e.querySelector('.cap small'),lt=go?null:LFX.lit(e);if(sm)sm.textContent='いま届きました';
      LFX.slideIn(e,{rot:-8,x:-20,delay:120+210*i++}).then(async()=>{lt?.land();await wait(1450);if(sm?.isConnected)LFX.swap(sm,'まだひらけません');lt?.off()})}
    // 並びきらなくなった手紙は、下へさがって「ほか○人」に入る
    for(const [k,[b,e]] of was)if(!now.has(k)&&e.matches('.tne')){e.classList.add('pst');Object.assign(e.style,{left:b.left+'px',top:b.top+'px',width:b.width+'px',height:b.height+'px'});document.body.append(e);LFX.away([e],{D:800}).then(()=>e.remove())}
    const c=$('#hm .sec span'),m0=c0.match(/^\d+/),m1=c?.textContent.match(/^\d+/);if(m0&&m1&&m0[0]!==m1[0]&&m0[0].length===m1[0].length){const n=document.createElement('span'),rest=c.textContent.slice(m1[0].length);n.className='cnt';n.textContent=m0[0];c.textContent=rest;c.prepend(n);const f=LFX.flip(n);wait(1150).then(()=>f.to(m1[0])).then(()=>f.end())}};
  draw();
  if(back){const w=$('#tnW');if(w)paperFly(back.l,w.getBoundingClientRect(),back.r,false,w,back.v);else fade(back.l,1,0,{fill:'both'}).finished.then(()=>back.l.remove(),()=>back.l.remove())}
  let ok0=false,ok1=false;
  try{await Promise.all([refreshInfo().catch(()=>{}),loadAsks(),loadDays(),favSet.size?null:loadFavs(),tonight().then(L=>{tn=L;ok0=true}).catch(()=>{}),rpc('last_night',{p_tz:myTz||null}).then(async r=>{ln=r||[];ok1=true;await sign(ln.flatMap(x=>[x.photo,x.photo_av]))}).catch(()=>{})])}catch(e){}
  if(ok0&&!ls.get('hasFr',0)&&!noFr)rpc('my_friends').then(L=>{if((L||[]).some(x=>x.friend)){ls.set('hasFr',1);return}noFr=true;if(view==='home')draw()}).catch(()=>{});
  got=ok0||!!hc;bad=!got;homeAt=ok0&&ok1?Date.now():0;dated();if((ok0&&ok1)||hc)homeC={k:hk,me,tn,ln};draw();refreshTop();const bl=document.querySelector('.nav .bell');if(bl&&(asksN||frN)&&!bl.querySelector('.bd'))bl.insertAdjacentHTML('beforeend','<span class="bd"></span>');
  if(here()){const pk=setInterval(peek,3e4);unsub.push(()=>clearInterval(pk))}
  unsub.push(live([['diary_members','user_id=eq.'+me],['pages'],['diaries']],async()=>{if(view!=='home')return;try{await refreshInfo();draw()}catch(e){}}));
}
async function openAsks(){
  view='asks';stopSubs();
  app.innerHTML=`<div class="nav"><a class="nbtn l" href="#home" aria-label="もどる">${IC.back}</a><span class="t">申しこみ</span><span class="nbtn"></span></div><div id="al"><p class="empty ld">読みこんでいます…</p></div>`;
  tabs('home');
  const [a,ab]=await Promise.all([loadAsks(),rpc('ask_bios').catch(()=>[])]);const box=$('#al');if(!box||view!=='asks')return;
  const bm={};(ab||[]).forEach(x=>{if(x&&x.bio)bm[x.id]=x.bio});
  if(invs.length)app.querySelector('.nav .t').textContent=a.length?'申しこみと招待':'ノートへの招待';
  const iv=invs.length?`${a.length?'<div class="sec">ノートへの招待</div>':''}<div class="grp">${invs.map(x=>`<div class="ai ask"><div class="h"><b>${esc(x.from_name)}さんから</b><span style="color:var(--sub)">${dt(Date.parse(x.at))}</span></div><span class="sub1">${x.mode==='group'?`グループ「${esc(x.gname||'グループ')}」`:'2人の交換日記'}・${esc((x.members||[]).join('、'))}</span><div class="row"><button class="btn sml" data-iy="${esc(x.id)}">参加する</button><button class="btn sml sub" data-in="${esc(x.id)}">ことわる</button></div></div>`).join('')}</div>`:'';
  box.innerHTML=iv+(a.length&&invs.length?'<div class="sec">交換日記の申しこみ</div>':'')+(a.length?`<div class="grp">${a.map(x=>`<div class="ai ask"><div class="h"><b>${esc(x.from_name)}</b><span style="color:var(--sub)">${dt(Date.parse(x.at))}</span></div>${bm[x.id]?`<p class="abio">${esc(bm[x.id])}</p>`:''}${x.my_note?`<span class="sub1">あなたの日記「${esc(x.my_note)}${x.my_note.length>=40?'…':''}」を読んで</span>`:''}<div class="row"><button class="btn sml" data-ay="${esc(x.id)}">はじめる</button><button class="btn sml sub" data-an="${esc(x.id)}">ことわる</button></div></div>`).join('')}</div>`:invs.length||asksBad?'':'<p class="empty">いまは申しこみはありません</p>')+(asksBad?RETRY:'');
  box.querySelectorAll('[data-re]').forEach(b=>b.onclick=openAsks);
  box.querySelectorAll('[data-iy]').forEach(b=>b.onclick=e=>guardLite(async()=>{const r=await rpc('answer_diary_invite',{p_id:b.dataset.iy,p_ok:true});await refreshInfo().catch(()=>{});location.hash='d-'+r.code},e.currentTarget));
  box.querySelectorAll('[data-in]').forEach(b=>b.onclick=async()=>{if(!await ask('<b>ことわりますか？</b>相手には伝わりません。','ことわる'))return;guardLite(async()=>{await rpc('answer_diary_invite',{p_id:b.dataset.in,p_ok:false});openAsks()},b)});
  box.querySelectorAll('[data-ay]').forEach(b=>b.onclick=e=>guardLite(async()=>{if(!await ageGate()||!await yamiNote())return;const r=await rpc('answer_ask',{p_id:b.dataset.ay,p_ok:true,p_tz:myTz||null,p_cc:myCc||null});location.hash='d-'+r.code},e.currentTarget));
  box.querySelectorAll('[data-an]').forEach(b=>b.onclick=async()=>{if(!await ask('<b>ことわりますか？</b>相手には伝わりません。','ことわる'))return;guardLite(async()=>{await rpc('answer_ask',{p_id:b.dataset.an,p_ok:false});openAsks()},b)});
}
async function openShelf(){
  view='shelf';stopSubs();
  app.innerHTML=`${topNav()}
   <div class="hd2"><h1 class="big">ノート</h1><a class="plusb" href="#start" aria-label="ノートをつくる">${IC.add}</a></div>
   ${!ready?`<div class="warn">${failMsg?esc(failMsg):'読み込んでいます…'}</div>`:''}
   ${Object.keys(info).length>5?'<input type="text" class="search" id="q" placeholder="名前でさがす" aria-label="名前でさがす">':''}
   <div id="list">${ready?'<p class="empty ld">ノートを集めています…</p>':''}</div>`;
  const qi=$('#q');if(qi){qi.value=query;qi.oninput=()=>{query=qi.value.trim();drawShelf()}}
  tabs('shelf');
  if(!ready||!me)return;
  if(Object.keys(info).length)drawShelf();
  try{await refreshInfo()}catch(e){if(!Object.keys(info).length){if(view!=='shelf')return;$('#list').innerHTML=RETRY;retry($('#list'),openShelf);return}}
  drawShelf();
  unsub.push(live([['diary_members','user_id=eq.'+me],['pages'],['diaries']],async()=>{if(view!=='shelf')return;try{await refreshInfo();drawShelf()}catch(e){}}));
}

/* ---------- places ---------- */
let here=null,lmap=null,lastGeo=0,placesAsked=false;
async function searchPlace(name){
  const wait=1100-(Date.now()-lastGeo);if(wait>0)await new Promise(r=>setTimeout(r,wait));lastGeo=Date.now();
  let r;try{r=await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=40&accept-language=ja&q='+encodeURIComponent(name))}catch(e){throw '場所をさがせませんでした。少し待ってもう一度どうぞ'}
  if(!r.ok)throw '場所をさがせませんでした。少し待ってもう一度どうぞ';
  const js=await r.json();if(!js.length)throw `「${name}」が見つかりませんでした`;
  const SKIP=/^(subway_entrance|entrance|platform|stop_position|stop|gate|ticket|turnstile|exit|elevator|escalator|parking|parking_entrance|taxi|bicycle_parking|toilets|atm|vending_machine)$/;
  const items=js.filter(x=>!SKIP.test(x.type||'')&&x.category!=='boundary'&&!(x.category==='place'&&/^(country|state|province|region|county|city|town|municipality|district|quarter|suburb|city_block|neighbourhood)$/.test(x.type||''))&&!/(改札|出口|入口|口$|ホーム|番線|乗り場|のりば)/.test(x.name||'')).map(x=>({lat:+x.lat,lng:+x.lon,key:x.osm_type&&x.osm_id?`${x.osm_type}/${x.osm_id}`:null,
    name:String(x.name||x.display_name||'').split(',')[0].trim(),label:String(x.display_name||'').split(',').map(t=>t.trim()).filter(Boolean).slice(0,4).join('、'),
    rank:(/station/.test(x.type||'')?2:0)+(+x.importance||0)}));
  const nz=t=>String(t||'').replace(/[\s　]/g,'').replace(/^(JR|ＪＲ)/,'').replace(/駅$/,'');
  items.forEach(it=>{if(it.rank>=2&&/[ぁ-んァ-ヶ一-龠]$/.test(it.name)&&!/駅$/.test(it.name))it.name+='駅'});
  items.forEach(it=>{const rest=it.label.split('、').slice(1,3).join('、');it.label=it.name+(rest?`（${rest}）`:'')});
  const out=[];for(const it of items.sort((a,b)=>b.rank-a.rank)){const k=nz(it.name);if(out.some(o=>{const m=nz(o.name);return m===k&&distM(o,it)<1500}))continue;out.push(it)}
  if(!out.length)throw `「${name}」が見つかりませんでした`;
  return out.slice(0,10);
}
function localLm(name){const q=normLm(name).toLowerCase();if(!q)return [];const hit=t=>normLm(t).toLowerCase().includes(q);
  const a=(lms||[]).filter(l=>hit(l.name)).map(l=>({lat:l.lat,lng:l.lng,name:l.name,lmid:l.id,label:`${l.name}（日記 ${l.n}件）`}));
  const b=(poiList||[]).filter(x=>hit(x.name)).map(x=>({lat:x.lat,lng:x.lng,name:x.name,key:x.key,label:x.name}));
  return [...a,...b].sort((x,y)=>(normLm(x.name)===q?0:1)-(normLm(y.name)===q?0:1)||x.name.length-y.name.length).slice(0,8)}
function choosePlace(name,withHere){return new Promise(async(ok,ng)=>{let list;const loc=withHere==='lm'?localLm(name):[];tell('さがしています',{wait:1});try{list=await searchPlace(name)}catch(e){if(!loc.length)return ng(e);list=[]}
  if(loc.length)list=[...loc,...list.filter(c=>!loc.some(o=>normLm(o.name)===normLm(c.name)&&distM(o,c)<1500))].slice(0,10);
  sheet([{hint:withHere==='lm'?'どの場所の日記を見ますか？':'どこに置きますか？'},...list.map(c=>({label:c.label,go:()=>ok(c)})),...(withHere===true?[{label:'いまいる場所にする',go:()=>ok('here')}]:[])]);
  const done=()=>{if(!$('#sheet').classList.contains('on'))ok(null);else setTimeout(done,300)};setTimeout(done,300)})}
const LEAF='vendor/leaflet-1.9.4/';
let leafP=null;
function loadLeaflet(){if(window.L&&L.markerClusterGroup)return Promise.resolve();if(leafP)return leafP;
  leafP=new Promise((ok,ng)=>{const c=document.createElement('link');c.rel='stylesheet';c.href=LEAF+'leaflet.css';document.head.appendChild(c);
    const MC='vendor/leaflet.markercluster-1.5.3/';const c2=document.createElement('link');c2.rel='stylesheet';c2.href=MC+'MarkerCluster.css';document.head.appendChild(c2);
    const j=document.createElement('script');j.src=LEAF+'leaflet.js';j.onload=()=>{const k=document.createElement('script');k.src=MC+'leaflet.markercluster.js';k.onload=ok;k.onerror=()=>{leafP=null;ng('地図を読みこめませんでした')};document.head.appendChild(k)};j.onerror=()=>{leafP=null;ng('地図を読みこめませんでした')};document.head.appendChild(j)});return leafP}
const normLm=t=>String(t||'').replace(/[\s　]/g,'').replace(/^(JR|ＪＲ)/,'').replace(/駅$/,'');
let poiEls=null,poiT=null,clus=null,poiBusy=false;
const mapHint=t=>{const h=$('#pmh');if(h)h.textContent=t};
function schedulePois(){clearTimeout(poiT);poiT=setTimeout(loadPois,300)}
// 日本の主要な駅・名所（約2,300か所）を一度だけまとめて読みこむ
async function loadPois(){
  if(!lmap)return;
  if(poiEls){drawPois();return}
  if(poiBusy)return;poiBusy=true;mapHint('読みこみ中…');
  try{const old=ls.get('poi',null);let rows=old&&old.t>_realNow()-3*864e5&&old.t<=_realNow()?old.rows:null;if(!rows){rows=await rpc('poi_all',{});if(rows&&rows.length)ls.set('poi',{t:_realNow(),rows})}poiEls=(rows||[]).map(r=>({type:'wd',id:r[0],lat:+r[2],lon:+r[3],tags:{name:r[1]}}))}
  catch(e){poiBusy=false;const h=$('#pmh');if(h){h.innerHTML='駅や名所の印を読みこめませんでした。 <a href="#" id="pmRetry" style="color:var(--acc)">もう一度読みこむ</a>';$('#pmRetry').onclick=ev=>{ev.preventDefault();loadPois()}}return}
  poiBusy=false;if(lmap)drawPois();
}
function pinIcon(kind,n){
  return L.divIcon({className:'pinic '+kind,html:`<span>${IC.place}${n?`<i>${n}</i>`:''}</span>`,iconSize:[38,38],iconAnchor:[19,36]})}
let hiM=null,hidUnder=[];
function flyToLm(c){
  if(!lmap){if(c.lmid)location.hash='lm-'+c.lmid;else openPoi(c.key,c.name,c.lat,c.lng);return}
  if(hiM)lmap.removeLayer(hiM);
  hidUnder.forEach(m=>m.setOpacity(1));hidUnder=[];
  const near=(m)=>{const p=m.getLatLng?.();return p&&Math.abs(p.lat-c.lat)<2e-4&&Math.abs(p.lng-c.lng)<2e-4};
  try{clus&&clus.eachLayer(m=>{if(near(m)){m.setOpacity(0);hidUnder.push(m)}});lmap.eachLayer(m=>{if(m instanceof L.Marker&&m!==hiM&&near(m)&&!hidUnder.includes(m)){m.setOpacity(0);hidUnder.push(m)}})}catch(e){}
  hiM=L.marker([c.lat,c.lng],{zIndexOffset:1000,icon:L.divIcon({className:'hipin',html:`<span>${IC.place}</span><b>${esc(c.name)}</b>`,iconSize:[44,44],iconAnchor:[22,42]})}).addTo(lmap).on('click',()=>guard(async()=>{if(c.lmid){location.hash='lm-'+c.lmid;return}const id=await rpc('open_landmark',{p_key:c.key,p_name:c.name,p_lat:c.lat,p_lng:c.lng});location.hash='lm-'+id}));
  lmap.flyTo([c.lat,c.lng],16,{duration:.8});mapHint('');$('#pmap').scrollIntoView({block:'nearest'});
}
let poiList=[];
let poiDrawn=null;
function drawPois(){
  if(!lmap||!clus||!poiEls)return;
  if(poiDrawn!==clus){poiDrawn=clus;
    const seen=[],add=[];
    poiEls.forEach(e=>{const lat=e.lat,lng=e.lon,name=e.tags.name;if(lat==null||!name)return;
      const nz=normLm(name),pt={lat,lng};
      if(lms.some(l=>normLm(l.name)===nz&&distM(l,pt)<1500))return;
      const it={n:nz,lat,lng,name,key:`${e.type}/${e.id}`};seen.push(it);
      add.push(L.marker([lat,lng],{icon:pinIcon('emp'),title:name,poi:true}).on('click',()=>openPoi(it.key,name,lat,lng)))});
    if(clus.addLayers)clus.addLayers(add);else add.forEach(m=>clus.addLayer(m));poiList=seen;
    mapHint('');
  }
  drawNear();
}
function drawNear(){
  const box=$('#pnear');if(!box||!lmap)return;
  const inView=here&&lmap.getBounds().contains([here.lat,here.lng]);
  const base=inView?here:{lat:lmap.getCenter().lat,lng:lmap.getCenter().lng};
  const near=[...lms.map(l=>({...l,lm:1})),...poiList].sort((a,b)=>distM(base,a)-distM(base,b)).slice(0,3);
  box.innerHTML=near.length?`<div class="grp">${near.map((x,i)=>`<button class="nr" data-poi="${i}" style="width:100%;border:0;background:none;text-align:left"><span class="av pav" style="--c:${x.lm?'#00734a':'var(--fill)'}">${IC.place}</span><div class="nm"><div><b>${esc(x.name)}</b>${x.lm?`<span class="md">日記 ${x.n}件</span>`:''}</div><p>${here?(distM(here,x)<=200?'いまここでひらけます':'約'+distTxt(distM(here,x))):''}</p></div></button>`).join('')}</div>`:'';
  box.querySelectorAll('[data-poi]').forEach(b=>b.onclick=()=>{const x=near[+b.dataset.poi];flyToLm(x.lm?{lat:x.lat,lng:x.lng,name:x.name,lmid:x.id}:{lat:x.lat,lng:x.lng,name:x.name,key:x.key})});
}
async function openPoi(key,name,lat,lng){
  const d=here?distM(here,{lat,lng}):null;
  const why=d==null?'':d<=200?'いまここでひらけます。':`あと約${distTxt(d)}。200m以内でひらけます。`;
  if(!await ask(`<b>${esc(name)}</b>まだ何も書かれていない「みんなの日記」です。${why}`,'ひらく'))return;
  guard(async()=>{if(!approved)throw INVITE_ONLY;const id=await rpc('open_landmark',{p_key:key,p_name:name,p_lat:lat,p_lng:lng});location.hash='lm-'+id});
}
function drawMap(codes,lmList){
  const el=$('#pmap');if(!el)return;
  loadLeaflet().then(()=>{
    if(!$('#pmap'))return;if(lmap){lmap.remove();lmap=null}
    lmap=L.map('pmap',{zoomControl:true,attributionControl:true});
    lmap.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(lmap);
    clus=!L.markerClusterGroup?L.layerGroup():L.markerClusterGroup({showCoverageOnHover:false,maxClusterRadius:56,spiderfyOnMaxZoom:true,chunkedLoading:true,
      iconCreateFunction:c=>{const n=c.getAllChildMarkers().reduce((t,m)=>t+(m.options.w||1),0);const sz=n<10?28:n<100?32:n<1000?36:42;return L.divIcon({className:'clu',html:`<span style="width:${sz}px;height:${sz}px">${n}</span>`,iconSize:[sz,sz]})}});
    lmap.addLayer(clus);
    const pts=[];
    codes.forEach(c=>{const d=info[c].d,pl=d.place;if(pl.lat==null)return;
      L.circle([pl.lat,pl.lng],{radius:pl.radius||200,color:'#1a1819',weight:1,fillOpacity:.06}).addTo(lmap);
      clus.addLayer(L.marker([pl.lat,pl.lng],{icon:pinIcon('mine'),title:d.place.name}).on('click',()=>{location.hash='d-'+c}));pts.push([pl.lat,pl.lng])});
    (lmList||[]).forEach(l=>{clus.addLayer(L.marker([l.lat,l.lng],{icon:pinIcon('lm',l.n),title:l.name}).on('click',()=>{location.hash='lm-'+l.id}));pts.push([l.lat,l.lng])});
    if(here){L.circleMarker([here.lat,here.lng],{radius:8,color:'#fff',weight:3,fillColor:'#0a84ff',fillOpacity:1}).addTo(lmap)}
    const inJp=p=>p.lat>20&&p.lat<46&&p.lng>122&&p.lng<154;
    if(here&&inJp(here))lmap.setView([here.lat,here.lng],14);else if(here)lmap.setView([36.2,138.2],5);else if(pts.length>1)lmap.fitBounds(pts,{padding:[40,40],maxZoom:15});else if(pts.length)lmap.setView(pts[0],14);else lmap.setView([36.2,138.2],4);
    lmap.on('moveend',schedulePois);drawPois();schedulePois();
  }).catch(e=>{el.innerHTML=`<p class="empty">${esc(String(e))}</p>`});
}
const distM=(a,b)=>{const R=6371000,r=x=>x*Math.PI/180;const dl=r(b.lat-a.lat),dg=r(b.lng-a.lng);const h=Math.sin(dl/2)**2+Math.cos(r(a.lat))*Math.cos(r(b.lat))*Math.sin(dg/2)**2;return 2*R*Math.asin(Math.sqrt(h))};
let lms=[],favLms=[],favSet=new Set();
async function loadFavs(){try{const r=await q(sb.from('lm_favs').select('landmark_id,at').eq('user_id',me).order('at',{ascending:false}));favSet=new Set(r.map(x=>x.landmark_id));const ls2=r.length?await q(sb.from('landmarks').select('id,name,lat,lng').in('id',r.map(x=>x.landmark_id))):[];const by=Object.fromEntries(ls2.map(x=>[x.id,x]));favLms=r.map(x=>by[x.landmark_id]).filter(Boolean)}catch(e){console.warn(e)}}
async function loadLandmarks(){try{const [ls2,cs]=await Promise.all([q(sb.from('landmarks').select('id,name,lat,lng,radius_m')),rpc('landmark_counts')]);
  const cn={};(cs||[]).forEach(c=>cn[c.landmark_id]=c);lms=(ls2||[]).map(l=>({...l,n:cn[l.id]?.n||0,last:cn[l.id]?Date.parse(cn[l.id].last_at):0})).filter(l=>l.n>0)}catch(e){console.warn(e)}}
async function openPlaces(){
  view='places';stopSubs();
  const favH=()=>favLms.length?`<div class="grp" aria-label="お気に入り">${[...favLms].sort((a,b)=>here?distM(here,a)-distM(here,b):0).map(l=>`<a class="nr" href="#lm-${esc(l.id)}" data-fav="${esc(l.id)}"><span class="av pav" style="--c:#f2a900">${IC.starOn}</span><div class="nm"><div><b>${esc(l.name)}</b></div><p>${here?(distM(here,l)<=200?'いまここでひらけます':'約'+distTxt(distM(here,l))):''}</p></div></a>`).join('')}</div>`:'';
  const favB=()=>app.querySelectorAll('[data-fav]').forEach(x=>x.onclick=ev=>{const l=favLms.find(f=>f.id===x.dataset.fav);if(!l||!lmap)return;ev.preventDefault();flyToLm({lat:l.lat,lng:l.lng,name:l.name,lmid:l.id})});
  const draw=()=>{
    // さがす言葉を打っている途中なら、入力らんは作り直さず、お気に入りと地図だけ新しくする（2026-12-24 総点検83）
    if($('#lmQ')&&$('#pmap')&&(document.activeElement===$('#lmQ')||$('#lmQ').value)){$('#pfav').innerHTML=favH();favB();drawMap(Object.keys(info).filter(c=>info[c].d.place),lms);return}
    const keepQ=$('#lmQ')?.value||'',keepN=$('#pN')?.value||'',keepM=document.querySelector('input[name=pm]:checked')?.value||'2';
    const codes=Object.keys(info).filter(c=>info[c].d.place);
    const dist=c=>here?distM(here,info[c].d.place):null;
    codes.sort((a,b)=>here?dist(a)-dist(b):((info[b].last?.at||info[b].d.created||0)-(info[a].last?.at||info[a].d.created||0)));
    const row=c=>{const i=info[c],d=i.d,ms=(d.members||[]).filter(v=>v!==me);const m=dist(c);
      const near=m!=null&&m<=d.place.radius;
      const sub=i.unread?'ページが届きました':i.st.k==='mine'?'あなたの番です':i.st.k==='theirs'?`${nameOf(i.st.holder,d)} さんの番`:i.st.k==='wait'?(d.mode==='group'?'仲間を待っています':'相手を待っています'):i.st.k==='closed'?'終わりました':'';
      return `<a class="nr ${i.go?'go':''}" href="#d-${esc(c)}"><span class="av pav" style="--c:${d.mode==='group'?(d.gcolor||'#2f2f2f'):'#8e2430'}">${IC.place}</span><div class="nm"><div><b>${esc(d.place.name)}</b><span class="md">${d.mode==='group'?esc(d.gname||'グループ'):ms.length?esc(nameOf(ms[0],d))+' さんと':'2人'}</span></div><p>${m==null?esc(sub):near?'いまここでひらけます'+(sub?'・'+esc(sub):''):'あと約'+distTxt(m)+(sub?'・'+esc(sub):'')}</p></div>${i.unread||i.st.k==='mine'?'<span class="dot"></span>':''}</a>`};
    app.innerHTML=`${topNav()}
     <h1 class="big">みんなの日記</h1>
     <div class="joinrow" style="margin-bottom:12px"><input type="text" id="lmQ" maxlength="40" enterkeyhint="search" placeholder="駅・名所" aria-label="さがす場所の名前"><button class="btn sub icb" id="lmS" aria-label="さがす">${IC.search}</button></div>
     <div id="pfav">${favH()}</div>
     <div id="pmap" class="pmap" role="img" aria-label="場所のノートの地図"></div><p id="pmh" style="margin:-4px 20px 10px;font-size:13px;color:var(--sub)"></p><div id="pnear"></div>
`;
    $('#pNear')&&($('#pNear').onclick=e=>guardLite(async()=>{tell('いまの場所を確かめています',{wait:1});const c=await whereAmI();here={lat:c.latitude,lng:c.longitude};draw()},e.currentTarget));
    const mk=async(remote)=>{if(!approved)throw INVITE_ONLY;const name=$('#pN').value.trim();if(!name)throw '場所の名前を入れてください';
      const n=+document.querySelector('input[name=pm]:checked').value;let c;
      if(remote){c=await choosePlace(name);if(!c)return}else{tell('いまの場所を確かめています',{wait:1});const g=await whereAmI();c={lat:g.latitude,lng:g.longitude}}
      const r=await rpc('create_diary',n===1?{p_mode:'solo',p_delivery:'now',p_max:1,p_tz:myTz||null,p_cc:myCc||null}:n===2?{p_mode:'pair',p_delivery:'now',p_max:2,p_tz:myTz||null,p_cc:myCc||null}:{p_mode:'group',p_delivery:'now',p_max:n,p_gname:name,p_gcolor:GCOLORS[hue(Date.now())%GCOLORS.length],p_tz:myTz||null,p_cc:myCc||null});
      await rpc('set_place',{p_diary:r.id,p_name:name,p_lat:c.lat,p_lng:c.lng,p_here:!remote});go(r.code)};
    $('#lmQ').value=keepQ;
    favB();
    $('#lmQ').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('#lmS').click()}};
    $('#lmS').onclick=e=>guard(async()=>{if(!approved)throw INVITE_ONLY;const name=$('#lmQ').value.trim();if(!name)throw '場所の名前を入れてください';const c=await choosePlace(name,'lm');if(!c)return;if(!c.key&&!c.lmid)throw 'ここには置けません';$('#lmQ').blur();flyToLm({...c,name:c.name||name})},e.currentTarget);const rm=document.querySelector(`input[name=pm][value="${keepM}"]`);if(rm)rm.checked=true;
    tabs('places');
    drawMap(codes,lms);
  };
  draw();
  if(!ready||!me)return;
  try{await Promise.all([refreshInfo(),loadLandmarks(),loadFavs()])}catch(e){}
  if(view==='places')draw();
  if(!here&&!placesAsked){placesAsked=true;try{const c=await whereAmI();here={lat:c.latitude,lng:c.longitude};if(view==='places')draw()}catch(e){if(view==='places')mapHint('いまの場所がわかりません。')}}
}

/* ---------- landmark memo ---------- */
let lmId='';
async function openLandmark(id){
  view='lm';lmId=id;stopSubs();const gone=()=>view!=='lm'||lmId!==id,lk='lmd-'+id; // gone：読んでいるあいだに別の場所をひらいた（2026-12-24 総点検84）
  app.innerHTML=`<div class="nav"><a class="nbtn l" href="#places" aria-label="もどる">${IC.back}</a><span class="t"></span><span class="nbtn"></span></div><p class="empty ld">ひらいています…</p>`;tabs('');
  const load=async()=>{
    let l,pr,ns=[];try{[l,pr]=await Promise.all([q(sb.from('landmarks').select('id,name,lat,lng,radius_m').eq('id',id).maybeSingle()),q(sb.from('landmark_presence').select('until').eq('landmark_id',id).eq('user_id',me).maybeSingle())]);
      if(l){ns=await q(sb.from('landmark_notes').select('*').eq('landmark_id',id).order('at',{ascending:false}).limit(100));if(ns.length){const rs=await q(sb.from('lm_reactions').select('note_id,user_id,kind,at').in('note_id',ns.map(n=>n.id)));ns.forEach(n=>n.reacts=rs.filter(r=>r.note_id===n.id))}}}catch(e){if(gone())return;app.innerHTML=`<div class="nav"><a class="nbtn l" href="#places">${IC.back}</a></div>${RETRY}`;retry(app,()=>openLandmark(id));return}
    if(gone())return;
    if(!l){app.innerHTML=`<div class="nav"><a class="nbtn l" href="#places">${IC.back}</a></div><p class="empty">この場所は見つかりませんでした</p>`;return}
    if(!favLms.length&&!favSet.size){await loadFavs();if(gone())return}
    const until=pr?Date.parse(pr.until):0,open=until>Date.now()||isOwner;
    const hm=t=>{const x=new Date(t);return `${x.getHours()}:${String(x.getMinutes()).padStart(2,'0')}`};
    const mine=ns.filter(n=>n.author===me);
    const fav=favSet.has(id);
    app.innerHTML=`<div class="nav"><a class="nbtn l" href="#places" aria-label="もどる">${IC.back}</a><span class="t">${esc(l.name)}</span><button class="nbtn r fav${fav?' on':''}" id="bFav" aria-pressed="${fav}" aria-label="${fav?'お気に入りから外す':'お気に入りに入れる'}">${fav?IC.starOn:IC.star}</button></div>
     ${!open?`<div class="card" style="align-items:center;text-align:center"><h3>${l.radius_m}m以内でひらけます</h3>${here?`<p>いまは 約${distTxt(distM(here,{lat:l.lat,lng:l.lng}))}</p>`:''}<button class="btn" id="lmIn">いまの場所でひらく</button></div>${mine.length?`<div class="sec">あなたが書いた場所の日記</div><div class="grp">${mine.map(n=>`<div class="ai"><div class="h"><b>${esc(n.author_name)}</b><span style="color:var(--sub)">${dt(Date.parse(n.at))}</span><button class="nbtn lmo" data-lo="${esc(n.id)}" aria-label="この日記のそのほかの操作">${IC.more}</button></div><span>${esc(n.body)}</span></div>`).join('')}</div>`:''}`:`
     ${until<=Date.now()?`<div class="card"><p>管理人なので読めます。書くにはここに来てください。</p><button class="btn sub" id="lmIn">いまの場所でひらく</button></div>`:mine.some(n=>n.day===ymd())?'':`<div class="card"><textarea class="ta" id="lmT" maxlength="200" placeholder="ここに来た人みんなに見える、ひとこと" aria-label="日記" style="min-height:96px"></textarea><button class="btn" id="lmW">ここに置く</button><p>本名や連絡先は書かないでください。</p></div>`}
     ${ns.length||until>Date.now()?`<div class="sec">${ns.length?ns.length+'件':'日記'}${until>Date.now()?`<span style="float:right;font-weight:600">${hm(until)}まで</span>`:''}</div>`:''}
     ${ns.length?`<div class="grp">${ns.map(n=>`<div class="ai"><div class="h">${n.author!==me&&approved&&!n.hidden?`<button class="exn" data-ex="${esc(n.id)}" data-exn="${esc(n.author_name)}">${esc(n.author_name)}${admB(n.author)}</button>`:`<b>${esc(n.author_name)}${admB(n.author)}${n.author===me?'（あなた）':''}</b>`}<span style="color:var(--sub)">${isOwner?dt(Date.parse(n.at)):n.author===me?dday(Date.parse(n.at)):dago(Date.parse(n.at))}${n.hidden?'・非表示':''}</span><button class="nbtn lmo" data-lo="${esc(n.id)}" aria-label="${esc(n.author_name)}さんの日記のそのほかの操作">${IC.more}</button></div><span style="white-space:pre-wrap">${esc(n.body)}</span>${rxHtml('l',n.id,n.reacts,n.author!==me&&!n.hidden&&until>Date.now(),uid=>uid===me?'あなた':'だれか')}</div>`).join('')}</div>`:'<p class="empty">まだ日記はありません。</p>'}`}`;
    bindRx(app,load);
    // 書きかけの文は、リアクションや画面の移動で消えないように残す（2026-12-24 総点検77）
    {const t=$('#lmT');if(t){t.value=ls.get(lk,'');t.oninput=()=>ls.set(lk,t.value);t.after(care(t))}}
     $('#bFav').onclick=e=>guardLite(async()=>{if(!approved)throw INVITE_ONLY;const on=await rpc('toggle_lm_fav',{p_lm:id});const b=$('#bFav');if(!b)return;if(on){favSet.add(id);favLms.unshift({id,name:l.name,lat:l.lat,lng:l.lng})}else{favSet.delete(id);favLms=favLms.filter(x=>x.id!==id)}b.classList.toggle('on',on);b.innerHTML=on?IC.starOn:IC.star;b.setAttribute('aria-pressed',on);b.setAttribute('aria-label',on?'お気に入りから外す':'お気に入りに入れる');hush(on?'お気に入りに入れました':'お気に入りから外しました')},e.currentTarget);
    $('#lmIn')&&($('#lmIn').onclick=e=>guard(async()=>{tell('いまの場所を確かめています',{wait:1});const c=await whereAmI();const r=await rpc('enter_landmark',{p_id:id,p_lat:c.latitude,p_lng:c.longitude});
      if(r.ok){hush('ひらきました（30分）');await load()}else explain(`<b>まだ遠いようです</b>「${esc(l.name)}」まで あと約${distTxt(r.dist)}。${l.radius_m}m以内に近づくとひらけます。`)},e.currentTarget));
    $('#lmW')&&($('#lmW').onclick=e=>guard(async()=>{const t=$('#lmT').value.trim();if(!t)throw 'なにか書いてから置きましょう';await sure('lm:'+id,()=>say('write_landmark_note',{p_id:id,p_body:t}),async()=>(await q(sb.from('landmark_notes').select('author,body,at').eq('landmark_id',id).eq('author',me))).some(x=>x.body===t&&Date.parse(x.at)>_realNow()-6e5));ls.set(lk,'');if(gone())return;hush('日記を書きました');await load()},e.currentTarget));
    const reportNote=nid=>askWhy('この日記',w=>rpc('report_landmark_note',{p_note:nid,p_reason:w}));
    app.querySelectorAll('[data-ex]').forEach(b=>b.onclick=async()=>{const nm=b.dataset.exn;const n=ns.find(x=>x.id===b.dataset.ex);if(!n)return;
      const ex=[{label:`${nm}さんに交換日記を申しこむ`,go:async()=>{if(!await ageGate()||!await yamiNote())return;if(!await ask(`<b>${esc(nm)}さんに交換日記を申しこみますか？</b>OKされたら、ふたりのノートが始まります。居場所は伝わりません。`,'申しこむ'))return;guardLite(async()=>{await rpc('ask_exchange',{p_note:b.dataset.ex});tell('申しこみました')})}}];
      // 友だちならプロフィール。友だちでない人は、見せられるものがないので今までどおり
      const f=await friendApi.state(n.author).catch(()=>null);if(view==='lm')f&&f.friend?openPerson(n.author,{name:nm,extra:ex}):followSheet(n.author,nm,ex)});
    const block=async uid=>{if(!await ask('<b>この人をブロックしますか？</b>この人の日記が見えなくなります。相手には伝わりません。','ブロック',{red:true}))return;guard(async()=>{await rpc('block_person',{p_user:uid});tell('ブロックしました');await load()})};
    app.querySelectorAll('[data-lo]').forEach(b=>b.onclick=()=>{const n=ns.find(x=>x.id===b.dataset.lo);if(!n)return;
      if(n.author===me){sheet([{label:'消す',red:true,go:async()=>{if(!await ask('<b>この日記を消しますか？</b>もとにはもどせません。','消す',{red:true}))return;guardLite(async()=>{await rpc('delete_my_lm_note',{p_note:n.id});hush('日記を消しました');await load()})}}]);return}
      sheet([{label:'通報',go:()=>reportNote(n.id)},isOwner?{label:n.hidden?'表示にもどす':'非表示にする',go:()=>guard(async()=>{await rpc('admin_toggle_lm_note',{p_note:n.id});await load()})}:{label:'この人をブロック',red:true,go:()=>block(n.author)}])});
  };
  load();
}

/* ---------- お知らせ ---------- */
let news=[],newsBad=false;
const newsSeen=()=>ls.get('newsSeen',0);
const unseenNews=()=>news.filter(n=>Date.parse(n.at)>newsSeen());
async function loadNews(){newsBad=false;try{news=await q(sb.from('announcements').select('*').gte('at',new Date(Date.now()-7*864e5).toISOString()).order('at',{ascending:false}).limit(100)) /* 1週間より前のお知らせは、今の画面と言葉がちがうので出さない（2026-12-24 点検46） */}catch(e){newsBad=true;console.warn(e)}}
async function showNews(){
  if(tourDone)await tourDone;
  if(introOn()||intro.ring)return;
  await loadNews();if(!newsSeen()&&myProf().name){ls.set('newsSeen',Date.now());return} /* はじめての人に、前のお知らせをまとめて出さない（2026-12-24 点検46） */const un=unseenNews();if(!un.length||!myProf().name)return;
  const top=un.slice(0,3);
  await explain(`<b>お知らせ${un.length>1?`（${un.length}件）`:''}</b>`+top.map(n=>`<div style="text-align:left;margin-top:10px"><b style="font-size:15px">${esc(n.title)}</b><span style="display:block;font-size:14px;line-height:1.55">${esc(n.body)}</span></div>`).join('')+(un.length>3?`<div style="margin-top:10px;font-size:14px"></div>`:''));
  ls.set('newsSeen',Date.parse(news[0].at));if(view==='shelf')openShelf();
}
async function openNews(){
  view='news';stopSubs();
  app.innerHTML=`<div class="nav"><a class="nbtn l" href="#home" aria-label="もどる">${IC.back}</a><span class="t">お知らせ</span><span class="nbtn"></span></div><p class="empty ld">読みこんでいます…</p>`;tabs('');
  await Promise.all([loadNews(),loadAsks()]);if(view!=='news')return;const seen=newsSeen();
  app.innerHTML=`<div class="nav"><a class="nbtn l" href="#home" aria-label="もどる">${IC.back}</a><span class="t">お知らせ</span><span class="nbtn"></span></div>
   ${frN?`<div class="grp" style="margin-bottom:12px"><a class="nr go" href="#follows"><div class="nm"><div><b>フレンドリクエスト</b></div><div class="sub">${frN}件</div></div></a></div>`:''}
   ${asksN?`<div class="grp" style="margin-bottom:12px"><a class="nr go" href="#asks"><div class="nm"><div><b>${asksWord()}</b></div><div class="sub">${asksN}件</div></div></a></div>`:''}
   ${news.length?`<div class="grp">${news.map(n=>`<div class="ai"><div class="h"><b>${esc(n.title)}</b>${Date.parse(n.at)>seen?'<span class="pill open">新着</span>':''}</div><span style="color:var(--sub)">${dt(Date.parse(n.at))}</span><span style="white-space:pre-wrap">${esc(n.body)}</span>${isOwner?`<div class="row"><button data-nd="${esc(n.id)}" style="color:#d70015">消す</button></div>`:''}</div>`).join('')}</div>`:newsBad||asksBad?'':'<p class="empty">まだお知らせはありません</p>'}${newsBad||asksBad?RETRY:''}`;
  app.querySelectorAll('[data-re]').forEach(b=>b.onclick=openNews);
  if(news.length)ls.set('newsSeen',Date.parse(news[0].at));
  app.querySelectorAll('[data-nd]').forEach(b=>b.onclick=async()=>{if(!await ask('<b>このお知らせを消しますか？</b>','消す',{red:true}))return;guard(async()=>{await rpc('admin_delete_announcement',{p_id:b.dataset.nd});openNews()})});
}

/* ---------- start ---------- */
function openStart(){
  view='start';stopSubs();
  if(ready&&!approved){app.innerHTML=`<div class="nav"><span class="t">はじめる</span></div>
   <div class="warn">${INVITE_ONLY}</div>
   <div class="card"><h3>合言葉をもらった人</h3><p>届いた6文字の合言葉を入れてください。</p>
     <input type="text" id="jc" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="例：K7Q2MP" aria-label="合言葉" style="font-family:ui-monospace,monospace;letter-spacing:.2em;text-transform:uppercase">
     <button class="btn" id="bJoin">参加する</button></div>`;tabs('shelf');$('#bJoin').onclick=e=>joinByCode($('#jc').value,e.currentTarget);return}
  const SIC={'solo':'<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5h10.5a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H6z"/><path d="M6 3.5v17M9.5 8h5M9.5 11.5h5"/></svg>','pair': '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="8.5" cy="9" r="3.2"/><circle cx="15.5" cy="9" r="3.2"/><path d="M3 19c.8-3 2.9-4.6 5.5-4.6S13.2 16 14 19M10 19c.8-3 2.9-4.6 5.5-4.6S20.2 16 21 19"/></svg>', 'grp': '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="7.5" r="2.8"/><circle cx="5.5" cy="10" r="2.3"/><circle cx="18.5" cy="10" r="2.3"/><path d="M7.5 19c.6-3 2.3-4.6 4.5-4.6s3.9 1.6 4.5 4.6M2 18.5c.4-2.2 1.7-3.5 3.5-3.5M22 18.5c-.4-2.2-1.7-3.5-3.5-3.5"/></svg>', 'lm': '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21.5s-7-6.2-7-11.6a7 7 0 0 1 14 0c0 5.4-7 11.6-7 11.6z"/><circle cx="12" cy="9.8" r="2.6"/></svg>', 'str': '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/></svg>'};
  app.innerHTML=`<div class="nav"><a class="nbtn l" href="#shelf" aria-label="もどる">${IC.back}</a><span class="t">はじめる</span><span class="nbtn"></span></div>
   <div class="stiles">
    <button class="tile2" data-k="fr">${SIC.pair}<b>友だちと</b><span>2〜6人で</span></button>
    <a class="tile2" href="#stranger">${SIC.str}<b>知らない誰かと</b><span>ペンネームで文通</span></a>
   </div>
   <div class="card" id="cfg" hidden></div>
   <div class="sec">合言葉をもらった人</div>
   <div class="joinrow"><input type="text" id="jc" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="6文字の合言葉" aria-label="合言葉" style="font-family:ui-monospace,monospace;letter-spacing:.2em;text-transform:uppercase"><button class="btn sub" id="bJoin">参加</button></div>`;
  tabs('shelf');
  const cfg=$('#cfg');
  document.querySelectorAll('.tile2[data-k]').forEach(t=>t.onclick=()=>{const k=t.dataset.k,on=t.classList.contains('on');document.querySelectorAll('.tile2').forEach(x=>x.classList.remove('on'));if(on){shrinkOut(cfg,()=>{cfg.hidden=true});return}t.classList.add('on');cfg.hidden=false;
   if(k==='solo'){cfg.innerHTML=`<button class="btn" id="bSolo">わたしの日記をつくる</button>`;$('#bSolo').onclick=e=>guard(async()=>{const r=await rpc('create_diary',{p_mode:'solo',p_delivery:'now',p_max:1,p_tz:myTz||null,p_cc:myCc||null});go(r.code)},e.currentTarget);return}
   cfg.innerHTML=`<div class="seg" role="radiogroup" aria-label="人数">${[2,3,4,5,6].map(n=>`<label><input type="radio" name="gm" value="${n}" ${n===2?'checked':''}>${n}人</label>`).join('')}</div><input type="text" id="gn" maxlength="16" placeholder="グループの名前" aria-label="グループの名前" hidden><div class="seg" id="dlw" role="radiogroup" aria-label="届くまで"><label><input type="radio" name="dl" value="now" checked>すぐ届く</label><label><input type="radio" name="dl" value="slow">ひと晩おいて届く</label></div><button class="btn" id="bMk">ノートをつくる</button>`;grow(cfg);
    cfg.querySelectorAll('input[name=gm]').forEach(r=>r.onchange=()=>{const g=$('#gn'),h=+r.value<3;if(h===g.hidden)return;if(h)shrinkOut(g,()=>{g.hidden=true});else{g.hidden=false;grow(g)}});
    $('#bMk').onclick=e=>guard(async()=>{const n=+document.querySelector('input[name=gm]:checked').value,dl=document.querySelector('input[name=dl]:checked')?.value||'now';
     if(!Object.keys(info).length)await refreshInfo().catch(()=>{});const had=unsure.had||(unsure.had=new Set(Object.keys(info)));
     const r=await sure('mk',()=>rpc('create_diary',n===1?{p_mode:'solo',p_delivery:'now',p_max:1,p_tz:myTz||null,p_cc:myCc||null}:n===2?{p_mode:'pair',p_delivery:dl,p_max:2,p_tz:myTz||null,p_cc:myCc||null}:{p_mode:'group',p_delivery:dl,p_max:n,p_gname:$('#gn').value.trim()||'グループ',p_gcolor:GCOLORS[hue(Date.now())%GCOLORS.length],p_tz:myTz||null,p_cc:myCc||null}),
      async()=>{await refreshInfo();const c=Object.keys(info).find(c=>{const x=info[c].d;return !had.has(c)&&x.mode===(n===2?'pair':'group')&&x.created>_realNow()-6e5&&(x.members||[]).length===1});return c&&{code:c}});unsure.had=null;go(r.code)},e.currentTarget)});
  $('#bJoin').onclick=e=>joinByCode($('#jc').value,e.currentTarget);
}
function openStranger(){
  view='stranger';stopSubs();
  app.innerHTML=`<div class="nav"><a class="nbtn l" href="#start" aria-label="もどる">${IC.back}</a><span class="t">知らない誰かと</span><span class="nbtn"></span></div>
   <div class="card"><p>日記は、8時間後に届きます。18歳から。</p></div>
   <div class="card"><h3>ひとこと紹介</h3><p>ペンネーム・国旗と時刻も、相手に見えます。</p>${bioField('bioS',bios[me]||'',false)}</div>
   <div class="warn">本名・連絡先・住所は書かないでください。</div>
   <button class="btn" id="bRand">誰かとつながる</button>`;
  tabs('shelf');
  let touched=false;bindBio('bioS',()=>{});$('#bioS').addEventListener('input',()=>{touched=true});
  getBio(me).then(v=>{const t=$('#bioS');if(!t||touched)return;t.value=v;bindBio('bioS')});
  $('#bRand').onclick=e=>guard(async()=>{const t=$('#bioS');if(t&&(touched||me in bios)&&t.value.trim()!==(bios[me]||'').trim())await saveBio(t.value);await randomMatch()},e.currentTarget);
}

/* ---------- profile ---------- */
function shrinkSquare(file,size=320){return new Promise((ok,ng)=>{const u=URL.createObjectURL(file);const im=new Image();im.onload=()=>{const s=Math.min(im.width,im.height);const c=document.createElement('canvas');c.width=c.height=size;c.getContext('2d').drawImage(im,(im.width-s)/2,(im.height-s)/2,s,s,0,0,size,size);URL.revokeObjectURL(u);c.toBlob(b=>b?ok(b):ng('写真を読みこめませんでした'),'image/jpeg',.85)};im.onerror=()=>{URL.revokeObjectURL(u);ng('写真を読みこめませんでした')};im.src=u})}
// 写真は長い辺800まで。1枚の大きさが半分くらいになり、0円で使える人数が増える（2026-12-24 ユーザー「お願いします」）
function shrink(file,max=800){return new Promise((ok,ng)=>{const u=URL.createObjectURL(file);const im=new Image();im.onload=()=>{const k=Math.min(1,max/Math.max(im.width,im.height));const c=document.createElement('canvas');c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);c.getContext('2d').drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);c.toBlob(b=>b?ok(b):ng('写真を読みこめませんでした'),'image/jpeg',.75)};im.onerror=()=>{URL.revokeObjectURL(u);ng('写真を読みこめませんでした')};im.src=u})}
function shoot(face){return new Promise(ok=>{const i=document.createElement('input');i.type='file';i.accept='image/*';i.setAttribute('capture',face);i.style.display='none';document.body.appendChild(i);i.onchange=()=>{ok(i.files?.[0]||null);i.remove()};i.click()})}
const duo=(ph,s=src,ns=false)=>ph&&ph.back&&s(ph.back)?`<figure class="duo"><img class="bk${ns?' ns':''}" src="${esc(s(ph.back))}" alt="写真" loading="lazy">${ph.front&&s(ph.front)?`<img class="fr" src="${esc(s(ph.front))}" alt="内カメラの写真" loading="lazy">`:''}</figure>`:'';
function pickFile(){return new Promise(ok=>{const i=document.createElement('input');i.type='file';i.accept='image/*';i.style.display='none';document.body.appendChild(i);i.onchange=()=>{ok(i.files?.[0]||null);i.remove()};i.click()})}
/* 写真を丸に合わせる画面（2026-12-24 ユーザー「アイコンにする時にズームしたりできないのが残念」）
   1本の指で動かす・2本の指で大きさ・2回たたくと寄る／もどる。丸の外は暗くするだけで、線は付けない。
   「この写真にする」を押すと、丸の中がそのまま縮んで、アイコンの場所（at が返す要素）におさまる。やめたら null */
const CROP_MAX=4;
async function cropPhoto(file,size,at){
  const u=URL.createObjectURL(file),im=new Image();
  try{im.src=u;await im.decode()}catch(e){URL.revokeObjectURL(u);throw '写真を読みこめませんでした'}
  const iw=im.naturalWidth,ih=im.naturalHeight,pv=document.createElement('canvas'),z=Math.min(1,2000/Math.max(iw,ih));
  pv.width=Math.max(1,Math.round(iw*z));pv.height=Math.max(1,Math.round(ih*z));pv.getContext('2d').drawImage(im,0,0,pv.width,pv.height);
  waited();
  return new Promise(ok=>{
    const o=document.createElement('div');o.id='crp';o.setAttribute('role','dialog');o.setAttribute('aria-label','写真を合わせる');
    o.innerHTML=`<div class="crs"><i class="crm"></i></div><button class="nbtn" id="crx" aria-label="やめる">${IC.close}</button><p>2本の指で大きさを変える</p><button class="btn" id="cro">この写真にする</button>`;
    const st=o.querySelector('.crs'),mk=o.querySelector('.crm');st.prepend(pv);
    let D=0,cx=0,cy=0,W=0,H=0,k=1,x=0,y=0;// D=丸の直径、W・H=等倍のときの写真の大きさ、k・x・y=いま見えている大きさと位置
    const lim=q=>[Math.max(0,(W*q-D)/2),Math.max(0,(H*q-D)/2)],clamp=(v,m)=>Math.max(-m,Math.min(m,v));
    // 端より先は重くなる（指をはなすと戻る）。un はその逆
    const soft=(v,m)=>{const c=clamp(v,m);return c+(v-c)*.4},un=(v,m)=>{const c=clamp(v,m);return c+(v-c)/.4};
    const softK=q=>q<1?1-(1-q)*.4:q>CROP_MAX?CROP_MAX+(q-CROP_MAX)*.25:q,unK=q=>q<1?1-(1-q)/.4:q>CROP_MAX?CROP_MAX+(q-CROP_MAX)/.25:q;
    const put=t=>{pv.style.transition=t||'none';pv.style.transform=`translate(${x}px,${y}px) scale(${k})`};
    const fit=()=>{const w=st.clientWidth,h=st.clientHeight,d=Math.max(120,Math.min(w-32,h-250,460)),r=D?d/D:1;D=d;x*=r;y*=r;cx=w/2;cy=h/2-24;const s=D/Math.min(iw,ih);W=iw*s;H=ih*s;
      pv.style.width=W+'px';pv.style.height=H+'px';pv.style.left=cx-W/2+'px';pv.style.top=cy-H/2+'px';mk.style.width=mk.style.height=D+'px';mk.style.left=cx-D/2+'px';mk.style.top=cy-D/2+'px';put()};
    const P=new Map();let g=null,tr=[],tap=null,moved=0;
    const now=()=>performance.now(),pts=()=>{const a=[...P.values()],n=a.length;return {mx:a.reduce((s,p)=>s+p.x,0)/n-cx,my:a.reduce((s,p)=>s+p.y,0)/n-cy,d:n>1?Math.max(20,Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y)):0}};
    // 指の数が変わるたびに、いまの見た目を出発点にし直す（とばないように）
    const base=()=>{const M=new DOMMatrix(getComputedStyle(pv).transform);k=M.a;x=M.e;y=M.f;put();tr=[];if(!P.size){g=null;return}const [a,b]=lim(k);g={...pts(),k,rk:unK(k),x:un(x,a),y:un(y,b)}};
    const settle=(t,ms=420,e=EASE)=>{k=t.k;const [a,b]=lim(k);x=clamp(t.x,a);y=clamp(t.y,b);put(RM?'none':`transform ${ms}ms ${e}`)};
    const zoomAt=(q,mx,my)=>settle({k:q,x:mx-(mx-x)*q/k,y:my-(my-y)*q/k});
    st.addEventListener('touchstart',e=>{if(e.cancelable&&(e.touches.length>1||e.touches[0].clientX>=28))e.preventDefault()},{passive:false});
    st.addEventListener('pointerdown',e=>{if(P.size>1||e.button>0)return;try{st.setPointerCapture(e.pointerId)}catch(_){}if(!P.size)moved=0;else moved=99;P.set(e.pointerId,{x:e.clientX,y:e.clientY});base();g.t=now();g.ox=e.clientX;g.oy=e.clientY});
    st.addEventListener('pointermove',e=>{if(!P.has(e.pointerId)||!g)return;P.set(e.pointerId,{x:e.clientX,y:e.clientY});const q=pts();
      if(q.d)k=softK(g.rk*q.d/g.d);const [a,b]=lim(k);x=soft(q.mx-(g.mx-g.x)*k/g.k,a);y=soft(q.my-(g.my-g.y)*k/g.k,b);put();
      if(g.ox!=null)moved=Math.max(moved,Math.hypot(e.clientX-g.ox,e.clientY-g.oy));const t=now();tr.push([t,q.mx,q.my]);while(tr.length>2&&t-tr[0][0]>90)tr.shift()});
    const up=e=>{if(!P.has(e.pointerId))return;const one=P.size===1,t=now(),T=tr,g0=g;P.delete(e.pointerId);base();if(P.size)return;
      if(one&&e.type==='pointerup'&&moved<8&&t-(g0.t||0)<260){const c={t,x:e.clientX,y:e.clientY};if(tap&&t-tap.t<320&&Math.hypot(tap.x-c.x,tap.y-c.y)<40){tap=null;zoomAt(k>1.05?1:2.5,c.x-cx,c.y-cy);return}tap=c}else tap=null;
      if(k<1||k>CROP_MAX){const q=k<1?1:CROP_MAX;settle({k:q,x:x*q/k,y:y*q/k});return}
      // 払ったときは、その速さのまま少しすべって止まる
      const a=T[0],z=T[T.length-1],dt=z&&z[0]-a[0];if(one&&dt>8&&t-z[0]<60)settle({k,x:x+(z[1]-a[1])/dt*171,y:y+(z[2]-a[2])/dt*171},600,'cubic-bezier(.2,.7,.2,1)');else settle({k,x,y})};
    st.addEventListener('pointerup',up);st.addEventListener('pointercancel',up);
    st.addEventListener('wheel',e=>{e.preventDefault();base();const q=Math.max(1,Math.min(CROP_MAX,k*Math.exp(-e.deltaY*.002)));const mx=e.clientX-cx,my=e.clientY-cy,[a,b]=lim(q);x=clamp(mx-(mx-x)*q/k,a);y=clamp(my-(my-y)*q/k,b);k=q;put()},{passive:false});
    const end=v=>{removeEventListener('resize',fit);URL.revokeObjectURL(u);ok(v)};
    const close=()=>{if(o._bye)return;bye(o,340);end(null)};
    o.querySelector('#crx').onclick=close;
    o.querySelector('#cro').onclick=async()=>{if(o._ok)return;o._ok=1;P.clear();base();
      {const [a,b]=lim(k=Math.max(1,Math.min(CROP_MAX,k)));x=clamp(x,a);y=clamp(y,b);put()}// すべっている途中でも、いま見えている所で切りぬく
      const s=Math.min(iw,ih)/k,c=document.createElement('canvas'),r=iw/W/k;c.width=c.height=size;const cc=c.getContext('2d');cc.imageSmoothingQuality='high';
      cc.drawImage(im,Math.max(0,Math.min(iw-s,iw/2-s/2-x*r)),Math.max(0,Math.min(ih-s,ih/2-s/2-y*r)),s,s,0,0,size,size);
      const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.88));if(o._bye)return;if(!b){o._ok=0;tell('写真を読みこめませんでした');return}
      await cropLand(o,c,{left:cx-D/2,top:cy-D/2,width:D},b,at&&at());end(b)};
    document.body.appendChild(o);layer(o,close);fit();addEventListener('resize',fit);
  })}
// 切りぬいた丸が、アイコンの場所まで縮んでいく。場所が画面に見えていなければ、画面ごと下にしまう
async function cropLand(o,c,A,b,to){
  const q=to&&to.isConnected&&to.getBoundingClientRect(),see=q&&q.width&&q.bottom>0&&q.top<innerHeight;
  if(!see){bye(o,340);return}
  const im=new Image();im.alt='';im.src=URL.createObjectURL(b);await im.decode().catch(()=>{});
  const land=()=>{if(!to.isConnected)return;if(to.matches('.gi')){to.replaceChildren(im);to.classList.add('ph')}else{im.className=to.className;to.replaceWith(im)}};
  if(RM||swiped){land();o._bye=1;o.remove();return}
  c.className='crf';c.style.cssText=`left:${A.left}px;top:${A.top}px;width:${A.width}px;height:${A.width}px`;document.body.append(c);
  const cam=to.parentElement.querySelector('.cam'),s=q.width/A.width;o.classList.add('ok');bye(o,300);
  await c.animate([{transform:'none'},{transform:`translate(${q.left-A.left}px,${q.top-A.top}px) scale(${s})`}],{duration:480,easing:EASE,fill:'forwards'}).finished.catch(()=>{});
  land();c.remove();if(cam)cam.animate([{opacity:0,transform:'scale(.6)'},{opacity:1,transform:'none'}],{duration:220,easing:EASE})}
// 読んだ手紙の印（この端末に、新しい200通ぶんだけ残す）（2026-12-22）
function ltRead(id,set){const L=ls.get('ltRead',[]);if(set&&!L.includes(id)){ls.set('ltRead',[...L,id].slice(-200));markRead([id])}return L.includes(id)}
// 封をひらく動き（2026-12-22 ユーザー方針「現実に起こりうる動き・滑らかさ。急に切りかえない」）
// 封ろうがふたに付いたまま持ち上がる→三つ折りの手紙を引き出す→手前に持ってきて広げる→広げた紙の内側が、そのまま開封済みのカード。
// 紙の内側は本物のカード（html）を3つに切って貼ったものなので、最後に入れかえても見た目は変わらない。封筒は fx3d.js と同じ3Dを部品ごとに撮った絵
async function letterOut(c,html){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const ev=c.querySelector('.evp'),fp=c.querySelector('.fp');if(!ev||!fp.animate)return;
  const cr=c.getBoundingClientRect(),er=ev.getBoundingClientRect(),S=cr.width,H=cr.height,h=H/3,eh=er.height,top=er.top-cr.top;
  const sh=document.createElement('div');sh.className='sheet';Object.assign(sh.style,{top:-top+'px',width:S+'px',height:H+'px'});
  sh.innerHTML=[1,2,0].map(i=>`<div class="pn p${i}" style="top:${i*h}px;height:${h}px"><div class="in"><div class="cv" style="top:${-i*h}px;width:${S}px;height:${H}px">${html}</div><i class="dk"></i></div>${i===1?'':'<i class="ou"></i>'}</div>`).join('')+`<div class="fl">${html}</div>`;
  sh.querySelectorAll('[data-lt]').forEach(e=>{e.removeAttribute('data-lt');e.removeAttribute('tabindex');e.removeAttribute('role')});
  await Promise.race([Promise.all([...sh.querySelectorAll('img')].map(i=>i.decode().catch(()=>{}))),wait(1500)]);
  if(!c.isConnected)return;
  c.classList.add('op');ev.appendChild(sh);
  // なめらかに動き出して、なめらかに止まる（手の動きに近い最小躍度の曲線）。動きどうしを重ねて、途中で止まらないようにする
  const D=2850,mj=(t,a,b)=>{const u=Math.min(1,Math.max(0,(t-a)/(b-a)));return u*u*u*(10-15*u+6*u*u)},hump=(t,a,m,b)=>mj(t,a,m)*(1-mj(t,m,b));
  const run=(e,f)=>{const n=95,k=[];for(let i=0;i<=n;i++)k.push(f(D*i/n));return e.animate(k,{duration:D,fill:'both',easing:'linear'}).finished};
  const flap=t=>.04*mj(t,0,260)+.96*mj(t,160,900);
  const y0=top+eh*.53-H/2,up=eh*.5+h*.45+12,down=Math.max(0,eh*.63-top+8);
  const a0=t=>.94*mj(t,1650,2330)+.06*mj(t,2000,D),a2=t=>.94*mj(t,1850,2520)+.06*mj(t,2150,D);
  const q=k=>sh.querySelector(k),dk=(a)=>({opacity:.5*Math.sin(Math.PI*a)**.8*(1-a)+.28*(1-a)});
  await Promise.all([
    run(fp,t=>({transform:`translateY(${down*mj(t,1150,2050)}px) translateZ(${-5-8*flap(t)}px) rotateX(${180*flap(t)}deg)`})),
    ...['.eb','.ef'].map((k,i)=>run(ev.querySelector(k),t=>({transform:`translateY(${down*mj(t,1150,2050)}px) translateZ(${i?-6:-14}px)`}))),
    run(ev.querySelector('.fs'),t=>({opacity:.5*(1-mj(t,160,620)),transform:`translateY(${2+14*mj(t,160,620)}px) translateZ(-5.6px)`})),
    run(sh,t=>{const u=mj(t,700,1480),v=mj(t,1240,2080);return {transform:`translateY(${(y0-up*u)*(1-v)}px) translateZ(${-11*(1-mj(t,1300,1500))+58*hump(t,1300,1800,2700)}px) rotateZ(${-2.4*hump(t,760,1450,2200)}deg) rotateX(${-9*hump(t,1250,1750,2500)}deg) scale(${.9+.1*mj(t,1300,2200)})`}}),
    run(q('.p0'),t=>({transform:`translateZ(${1.2*(1-a0(t))}px) rotateX(${-180*(1-a0(t))}deg)`})),
    run(q('.p2'),t=>({transform:`translateZ(${.6*(1-a2(t))}px) rotateX(${180*(1-a2(t))}deg)`})),
    run(q('.fl'),t=>({opacity:mj(t,2520,2800)})), // 折り目が消えて、1枚のカードになる
    run(q('.p0 .dk'),t=>dk(a0(t))),run(q('.p2 .dk'),t=>dk(a2(t))),run(q('.p1 .dk'),t=>({opacity:.3*(1-.5*a0(t)-.5*a2(t))})),
  ].map(p=>p.catch(()=>{})));
}
// デイリーレターをひらいた画面：リアクション（絵文字）とコメント（2026-12-20）。自撮りは2026-12-24にやめた（送るボタンだけ外し、前に送られた写真は見える）
const ltAv=(id,name,ph,c='')=>`<span class="ltca ${c}" style="background:${COLORS[hue(id)%COLORS.length]}">${ph&&src(ph)?`<img src="${esc(src(ph))}" alt="">`:esc(ch1(name||'?'))}</span>`;
// 便せんの中身。小さいカードと大きい紙で同じものを使う
const letterIn=(x,ph)=>`<i class="lpc"></i><div class="lph">${ltAv(x.author,x.name,x.photo_av)}<b>${x.mine?'あなた':esc(x.name)}</b><small>${when(Date.parse(x.at))}</small></div>${ph?`<img class="lpp" src="${esc(ph)}" alt="">`:''}<div class="lpt"><i class="lpr"></i><p>${esc(x.body||'')}</p></div>`;
// 手紙・コメントを管理人に知らせる／自分の手紙を消す（2026-12-24 総点検63）
async function reportLetter(post,comment){
  let reason='';
  askWhy(comment?'このコメント':'この手紙',w=>rpc('report_letter',{p_post:post,p_comment:comment||null,p_reason:w}));
}
async function deleteLetter(x,after){
  if(!await ask('<b>この手紙を消しますか？</b>コメントとリアクションも消えて、もとにはもどせません。','消す',{red:true}))return;
  // 先に手紙を消す。消せなかったのに、写真だけがなくなることがないように（2026-12-24 総点検75）
  guardLite(async()=>{await rpc('delete_my_letter',{p_day:x.day});if(x.photo)(onCf(x.photo)?sb.rpc('photo_drop',{p_path:x.photo}):sb.storage.from('photos').remove([x.photo])).then(()=>{},()=>{});homeC=memC=null;hush('手紙を消しました');after()});
}
async function openLetter(x,onClose,card){
  document.getElementById('lt')?.remove();
  const el=document.createElement('div');el.id='lt';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','デイリーレター');
  let rkOn=false,th={reactions:[],comments:[]},changed=false,loaded=false,first=true,thBad=false;
  // iPhoneでキーボードが出たら、見えている範囲に画面を合わせて、下のコメント欄が隠れないようにする（2026-12-21）
  const vv=window.visualViewport;const fit=()=>{if(!vv)return;el.style.top=vv.offsetTop+'px';el.style.bottom=Math.max(0,innerHeight-vv.height-vv.offsetTop)+'px'};
  if(vv){vv.addEventListener('resize',fit);vv.addEventListener('scroll',fit)}
  const close=()=>{if(vv){vv.removeEventListener('resize',fit);vv.removeEventListener('scroll',fit)}if(el._bye)return;if(changed&&onClose)onClose();const c=[...document.querySelectorAll('#hm [data-lt]')].find(e=>e.dataset.lt===x.id);if(!RM&&!swiped&&c&&el._open){el._bye=1;el.classList.add('bye');letterMorph(el,c,false).then(()=>el.remove())}else bye(el)};
  layer(el,close);document.body.appendChild(el);
  const draw=()=>{const mine=th.reactions.find(r=>r.user_id===me);const cnt={};th.reactions.forEach(r=>{if(r.kind)cnt[r.kind]=(cnt[r.kind]||0)+1});
    const old=el.querySelector('.ltw'),st=el.querySelector('.ltb')?.scrollTop||0;
    const html=`<div class="ltw"><div class="nav"><button class="nbtn l" id="ltX" aria-label="とじる">${IC.close}</button><span class="t">デイリーレター</span><button class="nbtn r" id="ltM" aria-label="そのほかの操作">${IC.more}</button></div>
    <div class="ltb"><div class="ltl ltpaper">${letterIn(x,x.photo&&src(x.photo))}</div>
    <div class="ltr" role="group" aria-label="リアクション">${Object.entries(RX).map(([k,v])=>`<button data-rk="${k}" aria-pressed="${mine?.kind===k}" class="${mine?.kind===k?'on':''}">${v}${cnt[k]?`<i>${cnt[k]}</i>`:''}</button>`).join('')}</div>
    ${th.reactions.length?`<div class="ltx">${th.reactions.map((r,i)=>`<button data-rv="${i}"><span class="ltxi${r.photo&&src(r.photo)?' ph':''}">${r.photo&&src(r.photo)?`<img src="${esc(src(r.photo))}" alt="自撮り">`:ltAv(r.user_id,r.name,r.photo_av)+`<i>${r.kind?RX[r.kind]||'':''}</i>`}</span><small>${esc(r.user_id===me?'あなた':r.name)}</small></button>`).join('')}</div>`:''}
    ${!loaded?'':thBad?RETRY:`<div class="sec lts">${IC.talk}コメント${th.comments.length?` ${th.comments.length}`:''}</div>
    ${th.comments.length?th.comments.map(c=>`<div class="ltc">${ltAv(c.user_id,c.name,c.photo_av)}<div><b>${esc(c.user_id===me?'あなた':c.name)}</b><small>${when(Date.parse(c.at))}</small><p>${esc(c.body)}</p></div>${c.user_id===me?`<button class="linkbtn ltd" data-cd="${esc(c.id)}">消す</button>`:`<button class="nbtn lmo" data-cm="${esc(c.id)}" aria-label="${esc(c.name)}さんのコメントのそのほかの操作">${IC.more}</button>`}</div>`).join(''):'<p class="empty" style="padding:8px 0">まだコメントはありません</p>'}`}
    </div><div class="ltf">${ltAv(me,myProf().name,myProf().photo)}<input id="ltIn" maxlength="200" placeholder="コメントを書く" aria-label="コメント" enterkeyhint="send"><button class="btn" id="ltS">送る</button></div></div>`;
    // 描き直すのは、紙より下のリアクションとコメントだけ。入力らんは作り直さない（打っている途中で切れないように。2026-12-24 総点検83）
    if(!old)el.insertAdjacentHTML('beforeend',html);else{const t=document.createElement('template');t.innerHTML=html;const nb=t.content.querySelector('.ltb'),ob=old.querySelector('.ltb');[...ob.children].forEach(e=>e.classList.contains('ltl')||e.remove());[...nb.children].forEach(e=>e.classList.contains('ltl')||ob.append(e));ob.scrollTop=st;old.querySelector('.ltf .ltca').replaceWith(t.content.querySelector('.ltf .ltca'))}
    const inp=el.querySelector('#ltIn');
    el.querySelectorAll('[data-re]').forEach(b=>b.onclick=()=>{b.disabled=true;load()});
    el.querySelector('#ltX').onclick=close;
    // 名前やアイコンを押すと、その人のプロフィール
    const who=(b,uid,o)=>{if(!b||uid===me)return;b.classList.add('who');b.setAttribute('role','button');b.tabIndex=0;b.onclick=()=>openPerson(uid,{...o,from:b.querySelector('.ltca')||b});b.onkeydown=e=>{if(e.key==='Enter')b.onclick()}};
    who(el.querySelector('.ltl .lph'),x.author,{name:x.name,photo:x.photo_av});
    el.querySelectorAll('.ltc').forEach((r,i)=>{const c=th.comments[i],o={name:c.name,photo:c.photo_av};who(r.querySelector('.ltca'),c.user_id,o);const n=r.querySelector('b');who(n,c.user_id,o);if(c.user_id!==me)n.onclick=()=>r.querySelector('.ltca').onclick()});
    el.querySelectorAll('[data-rk]').forEach(b=>b.onclick=()=>!(mine?.kind!==b.dataset.rk&&stopped())&&guardLite(async()=>{if(rkOn)return;rkOn=true;const k=b.dataset.rk,on=mine?.kind!==k;let s=null;
      try{if(on&&!RM&&window.LFX)s=LFX.stamp(el.querySelector('.ltl'),b,k,RX[k]);await Promise.all([rpc('daily_react',{p_post:x.id,p_kind:on?k:null}),s?.hit]);changed=true;await load()}catch(e){s?.undo();throw e}finally{rkOn=false}}));
    // 自分のリアクションは、便せんにハンコとして残る（2026-12-24）
    const pl=el.querySelector('.ltl'),mk=[...pl.querySelectorAll('.rkm')].pop();if(mine?.kind!==mk?.dataset.k&&window.LFX){if(mk)RM?mk.remove():LFX.lift(mk);if(mine?.kind){const m=LFX.mark(mine.kind,RX[mine.kind]);pl.append(m);if(!RM)fade(m,0,.93)}}
    el.querySelectorAll('[data-rv]').forEach(b=>b.onclick=()=>{const r=th.reactions[+b.dataset.rv];if(r.user_id!==me&&!(r.photo&&src(r.photo))){openPerson(r.user_id,{name:r.name,photo:r.photo_av,from:b.querySelector('.ltca')});return}ltView(th.reactions[+b.dataset.rv],async()=>{await rpc('daily_react',{p_post:x.id,p_kind:null});changed=true;await load()})});
    const del=id=>guardLite(async()=>{if(!await ask('このコメントを消しますか？','消す'))return;await rpc('daily_comment_delete',{p_id:id});changed=true;await load()});
    el.querySelectorAll('[data-cd]').forEach(b=>b.onclick=()=>del(b.dataset.cd));
    el.querySelectorAll('[data-cm]').forEach(b=>b.onclick=()=>sheet([{label:'通報',go:()=>reportLetter(x.id,b.dataset.cm)},...(x.mine?[{label:'消す',red:true,go:()=>del(b.dataset.cm)}]:[])]));
    el.querySelector('#ltM').onclick=()=>sheet([x.mine?{label:'消す',red:true,go:()=>deleteLetter(x,()=>{changed=false;el._open=0;close();if(view==='home')openHome()})}:{label:'通報',go:()=>reportLetter(x.id)}]);
    const send=()=>!stopped()&&guardLite(async()=>{const v=inp.value.trim();if(!v)return;const same=c=>c.filter(k=>k.user_id===me&&k.body===v).length,n0=same(th.comments);await sure('dc:'+x.id+v,()=>say('daily_comment',{p_post:x.id,p_body:v}),async()=>same((await rpc('daily_thread',{p_post:x.id})).comments||[])>n0);inp.value='';changed=true;await load();const b=el.querySelector('.ltb');b&&(b.scrollTop=b.scrollHeight)},el.querySelector('#ltS'));
    el.querySelector('#ltS').onclick=send;inp.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();send()}};
  };
  let got=false;const tx=e=>e.textContent.replace(/\u200b/g,'');/* 文節の改行で入る見えない字は、くらべるときに外す */const load=async()=>{try{th=await rpc('daily_thread',{p_post:x.id})||th;await sign([...th.comments,...th.reactions].flatMap(c=>[c.photo_av,c.photo]).concat(x.photo_av,myProf().photo));got=true;thBad=false}catch(e){if(got)tell(e);else thBad=true}await opened;if(el._bye)return;const f0=first;loaded=true;const had=new Set([...el.querySelectorAll('.ltc,.ltx>button')].map(tx)),k0=el.querySelector('.ltr .on')?.dataset.rk;draw();
    arrive([...el.querySelectorAll('.ltc,.ltx>button')].filter(e=>!had.has(tx(e))));const on=el.querySelector('.ltr .on');if(f0){first=false;arrive(el.querySelectorAll('.lts,.ltb>.empty'))}else if(on&&on.dataset.rk!==k0&&!RM&&!window.LFX)on.animate([{transform:'scale(1)'},{transform:'scale(1.16)',offset:.4},{transform:'scale(1)'}],{duration:320,easing:'ease-out'})};
  draw();
  // 押したカードが、そのまま手紙の紙に広がる。閉じるときは同じカードに戻る（2026-12-23）
  const opened=(!RM&&card&&card.isConnected?letterMorph(el,card,true):fade(el,0,1).finished.catch(()=>{})).then(()=>{el._open=1});await load();
}
// 手紙を開く・閉じる：カードがそのまま広がって紙になる。形（場所・大きさ・角の丸み）は外側の1枚だけで決め、中身はその中で入れかわる（2026-12-23）
async function letterMorph(el,card,open){
  phrase(el);const p=el.querySelector('.ltl');if(open)el.querySelector('.ltb').scrollTop=0;
  const px=devicePixelRatio||1,sn=e=>{const r=e.getBoundingClientRect(),f=v=>Math.round(v*px)/px;return {left:f(r.left),top:f(r.top),width:r.width,height:r.height,bottom:r.bottom}}; // 止まっているときの場所は画面の点にそろうので、動きの両はしもそろえる
  const A=sn(card),B=sn(p),D=open?600:520,N=36,mj=u=>u*u*u*(10-15*u+6*u*u),mix=(a,b,q)=>a+(b-a)*q;
  const w=document.createElement('div'),F=document.createElement('div');w.className='tng cgw';w.inert=true;w.setAttribute('aria-hidden','true');F.className='lfly ltpaper';w.append(F);
  const FH=Math.max(B.height,A.height);Object.assign(F.style,{width:B.width+'px',height:FH+'px'});
  const back=p.cloneNode(true),c=card.cloneNode(true);c.removeAttribute('data-lt');c.removeAttribute('tabindex');c.classList.add('cg');back.style.height=B.height+'px';Object.assign(c.style,{width:A.width+'px',height:A.height+'px'});F.append(back,c);
  el.append(w);
  const L=[],go=(e,f)=>e&&L.push(e.animate(Array.from({length:N+1},(_,i)=>f(open?i/N:1-i/N)),{duration:D,fill:'both',easing:'linear'})),seg=(u,a,b)=>Math.min(1,Math.max(0,(u-a)/(b-a))),fd=(a,b,x,y)=>u=>({opacity:x+(y-x)*seg(u,a,b)});
  // 紙は引きのばさず、ふちだけが広がる。だから角の丸みも文字も、途中でゆがまない
  go(F,u=>{const q=mj(u);return {transform:`translate(${mix(A.left,B.left,q)}px,${mix(A.top,B.top,q)}px)`,clipPath:`inset(0px ${(B.width-A.width)*(1-q)}px ${FH-mix(A.height,B.height,q)}px 0px round 6px)`}});
  // 紙が長い・スクロールしてあるとき、題名や入力らんの上に急にかぶさらないように、見えている枠もいっしょに広げる・せばめる
  const V=el.querySelector('.ltb').getBoundingClientRect();if(B.top<V.top||B.bottom>V.bottom)go(w,u=>({clipPath:`inset(${V.top*mj(u)}px 0px ${(innerHeight-V.bottom)*mj(u)}px 0px)`}));
  const f0=F.getBoundingClientRect(),at=e=>{const r=e.getBoundingClientRect();return {x:r.left-f0.left,y:r.top-f0.top,w:r.width,h:r.height}},q1=k=>[c.querySelector(k),back.querySelector(k)];
  const move=(e,a,b,kx,ky=kx)=>go(e,u=>{const q=mj(u);return {transform:`translate(${(a.x-b.x)*(1-q)}px,${(a.y-b.y)*(1-q)}px) scale(${mix(kx,1,q)},${mix(ky,1,q)})`}});
  // アイコン・名前・時刻・罫線・折り目は、それぞれ同じ1つの物として、カードの場所から紙の場所へ動く
  for(const k of ['.ltca','.lph b','.lph small']){const [m,n]=q1(k),a=at(m),b=at(n);move(n,a,b,a.h/b.h);
    if(k==='.lph b'&&m.scrollWidth>m.clientWidth+1){go(n,fd(.3,.6,0,1));go(m,fd(0,.4,1,0))}else m.style.visibility='hidden'}
  for(const k of ['.lpr','.lpc']){const [m,n]=q1(k),a=at(m),b=at(n);move(n,a,b,a.w/b.w,k==='.lpr'?parseFloat(getComputedStyle(m).backgroundSize.split(' ')[1])/parseFloat(getComputedStyle(n).backgroundSize.split(' ')[1]):a.h/b.h);m.style.visibility='hidden'}
  const [i0,i1]=q1('.lpp');if(i0&&i1){const a=at(i0),b=at(i1),z0=a.w/b.w;i0.style.visibility='hidden';go(i1,u=>{const q=mj(u),z=mix(z0,1,q),cut=Math.max(0,(b.h-mix(a.h,b.h,q)/z)/2);return {transform:`translate(${(a.x-b.x)*(1-q)}px,${mix(a.y,b.y,q)-b.y-cut*z}px) scale(${z})`,clipPath:`inset(${cut}px 0px round ${3/z}px)`}})}
  // 文は、1行目の頭がずっと同じ場所にいるまま、行が長くなる。2行目からは、消えてから書きなおされる
  const [t0,t1]=q1('.lpt p'),fc=e=>{const t=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);let n;while((n=t.nextNode()))if(n.data.trim()){const i=n.data.search(/\S/),r=document.createRange();r.setStart(n,i);r.setEnd(n,i+1);return at(r)}};
  const a=fc(t0),b=fc(t1);if(a&&b){const fs=e=>parseFloat(getComputedStyle(e).fontSize),k=fs(t0)/fs(t1),o0=at(t0),o1=at(t1),rest=t0.cloneNode(true),row=parseFloat(getComputedStyle(t0).lineHeight);Object.assign(rest.style,{position:'absolute',left:0,top:0,width:'100%'});t0.after(rest);const one=o0.h<row*1.5&&t0.scrollHeight>o0.h+4;t0.style.clipPath=`inset(0px 0px ${Math.max(0,o0.h-row)}px 0px)`;rest.style.clipPath=`inset(${row}px 0px 0px 0px)`;
    if(one){t0.style.display='block';t0.style.height=row+'px';let x=0;const t=document.createTreeWalker(t0,NodeFilter.SHOW_TEXT),g=document.createRange();let n;while((n=t.nextNode()))for(let i=0;i<n.data.length;i++){g.setStart(n,i);g.setEnd(n,i+1);const z=at(g);if(z.y<a.y+row/2)x=Math.max(x,z.x+z.w)}rest.style.clipPath=`inset(0px 0px 0px ${Math.max(0,x-o0.x)}px)`} // 1行だけのときは「…」だけを先に消す

    const tr=(o,z,s)=>{const x=(z===a?a:b).x-o.x,y=(z===a?a:b).y-o.y;return u=>{const q=mj(u),e=s(q);return `translate(${mix(a.x,b.x,q)-o.x-x*e}px,${mix(a.y,b.y,q)-o.y-y*e}px) scale(${e})`}};
    const m0=tr(o0,a,q=>mix(1,1/k,q)),m1=tr(o1,b,q=>mix(k,1,q));
    go(t0,u=>({transform:m0(u),opacity:1-seg(u,.84,.9)}));go(rest,u=>({transform:m0(u),opacity:1-seg(u,.02,.3)}));go(t1,u=>({transform:m1(u),opacity:seg(u,.5,.84),clipPath:`inset(0px ${(B.width-A.width)*(1-mj(u))}px 0px 0px)`}))}
  go(c.querySelector('.lpf'),fd(0,.28,1,0));go(back.querySelector('.rkm'),fd(.5,.9,0,.93));
  const k=document.createElement('i');k.className='lfk';el.prepend(k);el.style.background='none';go(k,fd(0,.6,0,1));
  el.querySelectorAll('.ltw>.nav,.ltf,.ltb>:not(.ltl)').forEach(e=>go(e,fd(.55,1,0,1)));
  card.style.visibility=p.style.visibility='hidden';
  await Promise.race([Promise.all(L.map(x=>x.finished)).catch(()=>{}),wait(D+400)]);L.forEach(x=>{try{x.finish()}catch(e){}});card.style.visibility='';if(open){p.style.visibility='';el.style.background=''}
  // 1px未満のずれも見えないよう、本物の紙に重ねたまま消す
  await Promise.race([w.animate([{opacity:1},{opacity:0}],{duration:120,fill:'both'}).finished.catch(()=>{}),wait(300)]);if(open){L.forEach(x=>x.cancel());w.remove();k.remove()}
}
// リアクションを大きく見る。自分の分はここで取り消せる（2026-12-22）
function ltView(r,del){
  $('#rxs')?.remove();const o=document.createElement('div');o.id='rxs';o.className='top';const my=r.user_id===me,u=r.photo&&src(r.photo);
  o.innerHTML=`<div class="sh" role="dialog" aria-label="リアクション"><i class="grab"></i><div class="bigc${u?' ph':''}">${u?`<img src="${esc(u)}" alt="自撮り" draggable="false">`:`<span class="em">${RX[r.kind]||''}</span>`}</div>${my?'<b class="nm">あなた</b>':`<button class="nm who">${esc(r.name)}</button>`}<span class="tm">${r.at?esc(dt(Date.parse(r.at))):''}</span>${my?'<button class="linkb" style="color:var(--red)">取り消す</button>':''}</div>`;
  const close=()=>bye(o);layer(o,close);document.body.appendChild(o);o.onclick=close;pull(o,'.sh',close);o.querySelector('.sh').onclick=e=>e.stopPropagation();
  const w=o.querySelector('.who');if(w)w.onclick=()=>{close();openPerson(r.user_id,{name:r.name,photo:r.photo_av})};
  const b=o.querySelector('.linkb');if(b)b.onclick=()=>guardLite(async()=>{await del();close()},b);
}
if(location.hostname==='localhost')window.__dbg={openLetter,openPerson,setRpc:f=>{rpc=f}};
async function openToday(){if(!approved){location.replace('#start');tell('先に、合言葉でノートに参加してください');return}loadFx3d().catch(()=>{});
  const go=paperGo;paperGo=null;view='today';
  // もう書いてあれば手紙の画面へ。便せんを押して来たときは待たずに出し、確かめるのは後ろで
  const wrote=async()=>{try{const L=await rpc('tonight',{p_tz:myTz||null})||[];if(view!=='today'||$('.tdw.sealing'))return true;if(L.some(x=>x.mine)){homeC=null;location.replace('#home');tell(new Date().getHours()>=20?'今日のデイリーレターは、もうひらいています':'今日のデイリーレターは書きました。20:00にひらきます');return true}}catch(e){}return view!=='today'};
  if(!go&&await wrote())return;stopSubs();let photo=null,blob=null;
  const dlOf=()=>{const n=new Date();return `${n.getMonth()+1}月${n.getDate()}日`},noteOf=()=>`友だち全員への手紙です。${new Date().getHours()>=20?'今日はもう20時をすぎたので、封をするとすぐにひらきます。':'20時に、いっせいにひらきます。'}`;
  let dl=dlOf(),dk='tdraft-'+ymd();
  // 書いているあいだに0時や20時をまたいだら、紙の日づけ・下書き・下の一言を今に合わせる（届くのは封をした日の手紙。2026-12-24 総点検70）
  const today=()=>{const c=$('#tdCard');if(view!=='today'||!c||$('.tdw.sealing'))return;const k='tdraft-'+ymd();if(k!==dk){ls.set(k,$('#tdB').value);ls.set(dk,'');dk=k;dl=dlOf();c.querySelector('.tdd').textContent=dl}const p=$('.tdnote'),t=noteOf();if(p.dataset.t!==t){p.dataset.t=t;p.textContent=t;phrase(p)}};
  clearInterval(window._tdI);window._tdI=setInterval(()=>view==='today'?today():clearInterval(window._tdI),2000);
  const draw=()=>{const v=$('#tdB')?.value||ls.get(dk,'');
   const LW=Math.round(Math.min(innerWidth-48,(innerHeight-290)/1.32,340)),LH=Math.round(LW*1.32);
   app.innerHTML=`<div class="tdw"><div class="nav"><a class="nbtn l" href="#home" aria-label="もどる">${IC.back}</a><span class="t">デイリーレター</span><span class="nbtn"></span></div>
   <div class="tdm"><div class="tdcard" id="tdCard" style="width:${LW}px;height:${LH}px"><div class="tdd">${dl}</div><textarea id="tdB" maxlength="400" placeholder="今日あったことを、ひとこと。" aria-label="デイリーレター"></textarea><span class="tdn" id="tdC">0 / 200</span></div></div>
   <div class="tdf">${blob?`<div class="tdph"><img src="${URL.createObjectURL(blob)}" alt=""><button class="linkbtn" id="tdR">写真を外す</button></div>`:''}
   <div class="tdbs">${blob?'':`<button class="btn sub" id="tdP">写真をつける</button>`}<button class="btn" id="tdS">封をする</button></div>
   <p class="tdnote" data-t="${noteOf()}">${noteOf()}</p></div></div>`;
   const t=$('#tdB');t.value=v;$('#tdC').textContent=[...t.value].length+' / 200';t.oninput=()=>{const cp=[...t.value];if(cp.length>200)t.value=cp.slice(0,200).join('');$('#tdC').textContent=Math.min(cp.length,200)+' / 200';ls.set(dk,t.value)};
   $('.tdf').prepend(care(t));
   $('#tdP')&&($('#tdP').onclick=()=>guardLite(async()=>{const f=await pickFile();if(!f)return;blob=await shrink(f);photo=null;draw()}));
   $('#tdR')&&($('#tdR').onclick=()=>{blob=photo=null;draw()}); // 送りかけた写真も忘れる（2026-12-24 総点検69）
   $('#tdS').onclick=e=>guardLite(async()=>{today();const b=$('#tdB').value.trim();if(!b)throw 'なにか書いてから封をしましょう';const card=$('#tdCard');if(blob&&!photo)photo=await upload('daily/'+me,blob);
     await sure('td:'+dk,()=>say('post_today',{p_body:b,p_photo:photo,p_tz:myTz||null}),async()=>(await rpc('tonight',{p_tz:myTz||null})||[]).some(x=>x.mine));ls.set(dk,'');homeC=null;
     // 送っている途中で画面を離れていたら、動きは見せずに終える（2026-12-24 総点検73）
     if(view!=='today'||!card.isConnected){await loadDays();refreshTop();if(view==='home')openHome();else if(view==='today')location.replace('#home');return}
     const kb=document.activeElement===$('#tdB');$('#tdB').blur();$('.tdw').classList.add('sealing');await wait(kb?450:320);
     stkWas=myDays?streakN():null;await loadDays();let moved=false;const under=()=>{if(!moved){moved=true;location.hash='home'}};await sealFx(b,{card:$('#tdCard'),date:dl,under});under();await wait(60);rollStreak()},e.currentTarget);
  };
  if(go){
    // 便せんを押して来た：同じ紙が大きくなる動きだけにして、画面全体の動きは重ねない
    draw();shown='today';tabs('');const c=$('#tdCard'),L=c.getBoundingClientRect();wrote();await paperFly(go.l,go.r,L,true,c,go.v);return;
  }
  if(shown==='today')draw();else swap(shown==null?null:'up',draw);shown='today';tabs('');
}
// あなたの番のノートへ：1冊ならそのノート、2冊以上ならノートのタブ（「あなたの番」がいちばん上に並ぶ）
async function openWrite(){
  view='write';stopSubs();
  app.innerHTML='<p class="empty ld">読みこんでいます…</p>';tabs('');
  try{await refreshInfo()}catch(e){}
  if(view!=='write')return;
  const gos=Object.keys(info).filter(c=>info[c].go&&!info[c].d.place);
  location.replace(gos.length===1?'#d-'+gos[0]:'#shelf');
}
function heroHtml(){const p=myProf().photo,u=p&&src(p),n=myProf().name||'';const nb=Object.values(info).filter(i=>i&&i.d&&!i.d.closed).length;
  return `<div class="shero"><a class="pic r" href="#settings" aria-label="設定"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/></svg></a>
  <div class="mav">${u?`<img src="${esc(u)}" alt="">`:`<span style="--c:${COLORS[hue(me)%COLORS.length]}">${esc(ch1(n))}</span>`}</div>
  <b class="snm">${esc(n)}</b><button class="suid" id="myId"${ids[me]?'':' hidden'}>${ids[me]?'@'+esc(ids[me]):''}</button><button class="sed" id="bId"${ids[me]===''?'':' hidden'}>＋ ユーザーIDを決める</button>
  <p class="sbio" id="myBio"${bios[me]?'':' hidden'}>${esc(bios[me]||'')}</p><button class="sed" id="bBioH"${me in bios&&!bios[me]?'':' hidden'}>＋ ひとこと紹介を書く</button>
  <div class="sct"><span><b>${stkT()}</b>日連続</span><a href="#follows"><b id="mutN">–</b>友だち</a><span><b id="nbN">${nb}</b>ノート</span></div></div>`}
let memC=null;
async function loadMems(){if(memC&&memC.me===me)drawMems(memC.L);let L=[];try{L=await rpcAll('my_posts');await sign(L.slice(0,60).map(x=>x.photo).filter(Boolean))}catch(e){if(memC&&memC.me===me)return;const b=$('#mems');if(b&&view==='me'){b.innerHTML='<button class="tnn tnr">もう一度読みこむ</button>';b.firstChild.onclick=()=>{b.innerHTML='<p class="empty ld">読みこんでいます…</p>';loadMems()}}return}
  const same=memC&&memC.me===me&&JSON.stringify(memC.L)===JSON.stringify(L)&&$('#mems .book');memC={me,L};if(!same)drawMems(L)}
function drawMems(L){
  const box=$('#mems');if(!box||view!=='me')return;
  if(!L.length){box.innerHTML='<p class="empty">デイリーレターを書くと、月ごとに1冊の日記帳になっていきます。</p>';return}
  drawBooks(box,L);}
// 手紙を月ごとの本にして並べる。自分の思い出と、友だちのプロフィールで同じものを使う
function drawBooks(box,L,fin){
  const md=d=>{const [y,m,dd]=String(d).split('-');return `${+m}月${+dd}日`};
  const M={};L.forEach(x=>{const k=String(x.day).slice(0,7);(M[k]=M[k]||[]).push(x)});
  box.className='books';
  box.innerHTML=Object.keys(M).sort().reverse().map(k=>{const [y,m]=k.split('-');return `<button class="book" data-k="${k}"><img src="bookb-${+m}.webp" alt="${+m}月"><span class="bkc">${y}年${+m}月・${M[k].length}ページ</span></button>`}).join('');
  box.querySelectorAll('.book').forEach(b=>b.onclick=()=>{const k=b.dataset.k,[y,m]=k.split('-');openBook(b,M[k],`${y}年${+m}月`,md,fin)});}
function calHtml(){const W='日月火水木金土',n=new Date();let c='',k7=0;for(let o=6;o>=0;o--){const d=new Date(n);d.setDate(n.getDate()-o);const k=ymdOf(d),y=myDays&&myDays.has(k);if(y)k7++;c+=`<span class="wd${y?' y':''}${o===0?' t':''}"><small>${W[d.getDay()]}</small><i></i></span>`}
  const ym=ymdOf(n).slice(0,7);const km=myDays?[...myDays].filter(x=>String(x).startsWith(ym)).length:0;
  return `<div class="wk"><div class="wn"><b>${streakN()}</b><small>日目</small></div><div class="ws">${c}</div></div><p class="wkm">今月は${km}日書きました</p>`}
/* ---------- プロフィール・設定・アカウント（2026-12-22 作り直し：「きまり」はなくして説明書に1つにまとめ、項目は1行ずつ、押したらその場で変えられる） ---------- */
function openMe(){
  if(!myProf().name)return openFirst();
  view='me';stopSubs();
  const draw=()=>{
    app.innerHTML=`${heroHtml()}<div class="sec">思い出</div><div id="mems" class="books"><p class="empty ld">読みこんでいます…</p></div>`;
    const fill=v=>{const e=$('#myBio'),h=$('#bBioH');if(e){e.textContent=v;e.hidden=!v}if(h)h.hidden=!!v};getBio(me,true).then(fill);
    const fid=()=>{const e=$('#myId'),h=$('#bId');if(e){e.textContent=ids[me]?'@'+ids[me]:'';e.hidden=!ids[me]}if(h)h.hidden=ids[me]!==''};getIds([me],true).then(fid);
    $('#bId').onclick=()=>editId(fid);$('#myId').onclick=async()=>{try{await navigator.clipboard.writeText(ids[me]);tell('コピーしました',{el:$('#myId')})}catch(e){}};
    $('#bBioH').onclick=()=>editBio(fill);
    rpc('my_friends').then(L=>{const e=$('#mutN');if(!e)return;e.textContent=(L||[]).filter(x=>x.friend).length;const n=(L||[]).filter(x=>x.received).length;if(n&&!e.nextElementSibling)e.insertAdjacentHTML('afterend',`<i class="frd" role="img" aria-label="リクエスト${n}件"></i>`)}).catch(()=>{});
    loadMems();(Object.keys(info).length?Promise.resolve():refreshInfo()).then(()=>{const e=$('#nbN');if(e)e.textContent=Object.values(info).filter(i=>i&&i.d&&!i.d.closed).length}).catch(()=>{});
  };
  draw();tabs('me');if(!myDays)loadDays().then(()=>{const e=$('.sct b');if(view==='me'&&e)e.textContent=stkT()});
}
// はじめての人：ペンネームとIDを決める
function openFirst(){
  view='first';stopSubs();let photo=null,idV=null;
  const draw=()=>{
    const n0=$('#pn')?.value||'';
    app.innerHTML=`<div class="nav"></div><h1 class="big">ようこそ</h1><p class="lead">はじめに、ペンネームとIDを決めよう。</p>${IOS_BROWSER&&!guest&&!FL.test(ls.get('after',''))?'<div class="warn"><b>先にホーム画面に追加するのがおすすめです</b>共有ボタン →「ホーム画面に追加」で置いて、そちらから始めてください。</div>':''}
     <div class="prof">${approved?`<button class="wrap" id="pick" aria-label="${photo?'写真を変える':'写真を選ぶ'}" style="border:0;background:none;padding:0">`:'<div class="wrap">'}${photo&&src(photo)?`<img class="av xl" src="${esc(src(photo))}" alt="">`:`<span class="av xl" style="--c:${COLORS[hue(me)%COLORS.length]}">${esc(ch1(n0)||'？')}</span>`}${approved?`<span class="cam">${IC.cam}</span></button>`:'</div>'}</div>
     <div class="card"><h3>ペンネーム</h3><input type="text" id="pn" maxlength="16" placeholder="例：なべ" aria-label="ペンネーム" value="${esc(n0)}"><p>本名でなくて大丈夫。</p></div>
     <div class="card"><h3>ユーザーID</h3>${idField('uidA',idV??ids[me]??'')}<p>友だちが、このIDであなたをさがせます。</p></div>
     <button class="btn" id="save">はじめる</button>`;
    $('#uidA').addEventListener('input',()=>{idV=$('#uidA').value});
    $('#pn').oninput=()=>{const v=document.querySelector('.prof span.av.xl');if(v)v.textContent=ch1($('#pn').value.trim())||'？'};
    const pick=()=>guardLite(async()=>{try{const p=await pickAvatar();if(p){photo=p;draw()}}catch(e){draw();throw e}});
    // 招待される前の人は、まだ写真を置けない。選べないボタンは出さない（2026-12-24 総点検90）
    if(approved)$('#pick').onclick=()=>photo?sheet([{label:'写真を変える',go:pick},{label:'写真を外す',red:true,go:()=>{photo=null;draw()}}]):pick();
    $('#save').onclick=e=>guardLite(async()=>{const name=$('#pn').value.trim().slice(0,16);if(!name)throw 'ペンネームを書いてください';const nid=normId($('#uidA').value);const w=badId(nid);if(w)throw w;
      await saveMe({name,photo});await saveId(nid);
      if(!ls.get('tourSeen',0)){ls.set('intro',1);ls.set('myname',name);if(FL.test(ls.get('after',''))){const a=ls.get('after','');ls.set('after','');location.hash=a;return}startStory();return}
      hush('保存しました');const back=ls.get('after','');ls.set('after','');location.hash=back||'shelf'},e.currentTarget);
  };
  draw();tabs('');if(!(me in ids))getIds([me]).then(()=>{const t=$('#uidA');if(t&&idV==null)t.value=ids[me]||''});
}
async function pickAvatar(){if(!approved)throw '写真は、ノートに参加してから選べます';const f=await pickFile();if(!f)return null;tell('写真を読みこんでいます',{wait:1});const b=await cropPhoto(f,720,()=>$('#pick .av'));if(!b)return null;tell('写真を送っています',{wait:1});return upload('avatars/'+me,b)}
async function saveMe(o){const p={name:myProf().name,photo:myProf().photo||null,...o};await rpc('save_profile',{p_name:p.name,p_photo:p.photo||null,p_tz:myTz||null,p_cc:myCc||null});prof[me]={...prof[me],...p,tz:myTz,cc:myCc}}
// 文字の並びではなく、大きいアイコンのタイルで見せる（2026-12-22 ユーザー「文字が多い。アイコンを出せ」）
const SI=(d,n=34)=>`<svg viewBox="0 0 24 24" width="${n}" height="${n}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const SD={book:'<path d="M4 4.5h6a2 2 0 0 1 2 2V20a1.6 1.6 0 0 0-1.6-1.6H4z"/><path d="M20 4.5h-6a2 2 0 0 0-2 2V20a1.6 1.6 0 0 1 1.6-1.6H20z"/>',
 shield:'<path d="M12 2.8 4.5 5.6v5.6c0 4.6 3.1 8.4 7.5 10 4.4-1.6 7.5-5.4 7.5-10V5.6z"/>',
 out:'<path d="M10 3.5H5v17h5M15.5 7.5 20 12l-4.5 4.5M20 12H9.5"/>',pen:'<path d="M15.2 4.3a2.6 2.6 0 0 1 3.7 0l.8.8a2.6 2.6 0 0 1 0 3.7L9.2 19.3 4 20.5l1.2-5.2z"/>',mail:'<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/>'};
// 設定は1行1項目。見出しで分けて、押したら動くものだけを置く（2026-12-24 ユーザー「設定の項目があまりにも少なすぎる」）
Object.assign(SD,{ring:'<path d="M6 16.5V11a6 6 0 0 1 12 0v5.500l1.500 1.700h-15z"/><path d="M10 20.800a2.200 2.200 0 0 0 4 0"/>',lock:'<rect x="5" y="10.500" width="14" height="10" rx="2.500"/><path d="M8 10.500V8a4 4 0 0 1 8 0v2.500"/>',
 snd:'<path d="M4 9.500h3.500L12 5.500v13l-4.500-4H4z"/><path d="M15.500 9.200a4 4 0 0 1 0 5.600M18 6.700a7.500 7.500 0 0 1 0 10.600"/>',box:'<path d="M4 8h16v10.500a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 8l2-4.500h12L20 8M12 11.500v5.500M9.500 14.700 12 17.200l2.500-2.500"/>',
 say:'<path d="M5.500 4.500h13a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H12l-4.500 4v-4h-2a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z"/>',info:'<circle cx="12" cy="12" r="8.800"/><path d="M12 11v5.500M12 7.500v.1"/>',key:'<circle cx="8" cy="15.500" r="4"/><path d="m11 12.500 8.500-8.500M16 7.500l2.800 2.800"/>'});
const sRow=(ic,t,o={})=>{const i=`${ic?SI(ic,24):''}<b>${t}</b>`,at=`${o.id?` id="${o.id}"`:''}${o.k?` data-k="${o.k}"`:''}`;
  if('on' in o)return `<button class="srw" role="switch" aria-checked="${!!o.on}"${at}>${i}<i class="tgl"></i></button>`;
  const e=`<span class="sv">${o.v||''}</span>${IC.chev}`;return o.href?`<a class="srw" href="${o.href}"${at}>${i}${e}</a>`:`<button class="srw${o.red?' red':''}"${at}>${i}${o.red||o.bare?'':e}</button>`};
const sNav=(t,back)=>`<div class="nav"><a class="nbtn l" href="${back}" aria-label="もどる">${IC.back}</a><span class="t">${t}</span><span class="nbtn"></span></div>`;
const MAILTO='duari.app@gmail.com';
const sndOn=()=>!!ls.get('snd',1);
function openSettings(){
  view='settings';stopSubs();
  app.innerHTML=`${sNav('設定','#me')}
   <div class="grp"><a class="srw me" href="#account" aria-label="アカウント">${av(me,null,'')}<span class="nm"><b>${esc(myProf().name||'')}</b><small id="sId">${ids[me]?'@'+esc(ids[me]):''}</small></span>${IC.chev}</a></div>
   <div class="sec">設定</div><div class="grp">${sRow(SD.ring,'通知',{href:'#set-push',v:pushIsOn()?'オン':'オフ'})}${sRow(SD.lock,'プライバシー',{href:'#set-privacy'})}${sRow(SD.snd,'音',{id:'sSnd',on:sndOn()})}${sRow(SD.box,'データ',{href:'#set-data'})}</div>
   <div class="sec">Duariについて</div><div class="grp">${sRow(SD.book,'説明書',{href:'guide.html'})}${sRow(SD.say,'意見を送る',{href:`mailto:${MAILTO}?subject=${encodeURIComponent('Duariへの意見')}`})}${sRow(SD.info,'このアプリについて',{href:'#set-about'})}${isOwner?sRow(SD.shield,'管理人',{href:'#admin'}):''}</div>`;
  $('#sSnd').onclick=e=>{const v=!sndOn();ls.set('snd',v?1:0);e.currentTarget.setAttribute('aria-checked',v);if(v)sfxPatan()};
  if(!(me in ids))getIds([me]).then(()=>{const e=$('#sId');if(e&&ids[me])e.textContent='@'+ids[me]});
  tabs('me');
}
// 通知：全体のスイッチと、種類ごとのスイッチ。切った種類だけをサーバーに覚える
const PUSH_KINDS=[['手紙',[['remind','19時の書き忘れ'],['open','20時の開封'],['comment','コメント']]],['そのほか',[['note','ノート'],['friend','友だち'],['news','お知らせ']]]];
function openSetPush(){
  view='set-push';stopSubs();let off=null;
  const no=PUSH_OK?'':IS_IOS&&!STANDALONE?'ホーム画面のDuariでオンにできます':'この端末では使えません';
  app.innerHTML=`${sNav('通知','#settings')}<div class="grp">${sRow(SD.ring,'通知',{id:'bPush2',on:pushIsOn()})}</div><div id="pk"></div>`;tabs('me');
  const draw=()=>{const o=$('#pk');if(!o||view!=='set-push'||!off)return;
    o.innerHTML=PUSH_KINDS.map(([t,L])=>`<div class="sec">${t}</div><div class="grp">${L.map(([k,n])=>sRow('',n,{k,on:!off.includes(k)})).join('')}</div>`).join('');dim();
    o.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{const k=b.dataset.k,was=off.includes(k);const set=x=>{off=x?[...off.filter(y=>y!==k),k]:off.filter(y=>y!==k);b.setAttribute('aria-checked',!x)};set(!was);
      guardLite(async()=>{try{await rpc('save_push_prefs',{p_off:off})}catch(e){set(was);throw e}},b)})};
  const dim=()=>{const on=pushIsOn(),o=$('#pk');if(!o)return;o.classList.toggle('dim',!on);o.inert=!on};
  $('#bPush2').onclick=e=>{const b=e.currentTarget;if(no){tell(no);return}const was=pushIsOn(),set=v=>b.setAttribute('aria-checked',v);set(!was);guardLite(async()=>{if(was)await pushOff();else await pushSave(true)},b).then(()=>{set(pushIsOn());dim()})};
  const ld=()=>rpc('my_push_prefs').then(x=>{off=x||[];draw()}).catch(()=>{const o=$('#pk');if(o&&view==='set-push'){o.innerHTML=RETRY;o.firstChild.onclick=ld}});ld();
}
// プライバシー：制限した人・ブロックした人を見て、ここで戻せる
async function openSetPrivacy(){
  view='set-privacy';stopSubs();
  app.innerHTML=`${sNav('プライバシー','#settings')}<div id="pv"><p class="empty ld">読みこんでいます…</p></div>`;tabs('me');
  let L=null;try{L=await rpc('my_privacy')||[]}catch(e){}
  const draw=()=>{const o=$('#pv');if(!o||view!=='set-privacy')return;if(!L){o.innerHTML=RETRY;retry(o,openSetPrivacy);return}
    const sec=(t,k,l,none)=>{const R=L.filter(x=>x.kind===k);return `<div class="sec">${t}</div><div class="grp">${R.length?R.map(x=>`<div class="srw"><span class="av" style="--c:${COLORS[hue(x.id)%COLORS.length]}">${esc(ch1(x.name))}</span><b>${esc(x.name)}</b><button class="btn sml sub" data-un="${k}" data-u="${esc(x.id)}" aria-label="${esc(x.name)}さんの${l}">${l}</button></div>`).join(''):`<p class="snone">${none}</p>`}</div>`};
    o.innerHTML=sec('手紙を見せない人','restrict','制限をやめる','いません')+sec('ブロックした人','block','解除する','いません')+`<div class="sec">さそうリンク</div><div class="grp">${sRow('','リンクを作り直す',{id:'pvL',bare:1})}</div>`;
    $('#pvL').onclick=async()=>{if(!await ask('<b>リンクを作り直しますか？</b>前に送ったリンクは、使えなくなります。友だちはそのままです。','作り直す'))return;guardLite(async()=>{await loadLink(true);tell('作り直しました')})};
    o.querySelectorAll('[data-un]').forEach(b=>b.onclick=async()=>{const u=b.dataset.u,x=L.find(y=>y.id===u),bl=b.dataset.un==='block';
      if(!await ask(bl?`<b>${esc(x.name)}さんのブロックを解除しますか？</b>友だちには、自動でもどりません。`:`<b>${esc(x.name)}さんに手紙を見せますか？</b>相手には伝わりません。`,bl?'解除する':'見せる'))return;
      guardLite(async()=>{if(bl){await rpc('unblock_person',{p_user:u});blocks=blocks.filter(y=>y!==u)}else await rpc('restrict_user',{p_user:u,p_on:false});homeC=null;L=L.filter(y=>y!==x);hush(bl?'解除しました':'制限をやめました');draw()},b)})};
  draw();
}
// データ：自分の手紙を文字のファイルで取っておく／端末にためた写真（sw.js）を消す
async function openSetData(){
  view='set-data';stopSubs();
  app.innerHTML=`${sNav('データ','#settings')}<div class="grp">${sRow(SD.mail,'手紙を書き出す',{id:'dOut'})}${sRow(SD.box,'ためた写真を消す',{id:'dClr'})}</div>`;tabs('me');
  const val=(id,t)=>{const e=$(id+' .sv');if(e)e.textContent=t};
  const cnt=async()=>{let n=0;try{if(await caches.has('duari-photos'))n=(await(await caches.open('duari-photos')).keys()).length}catch(e){}val('#dClr',n+'枚');return n};
  // 共有の画面は押した直後でないと開けないので、先に読んでおく
  let P=null;const load=async()=>{P=await rpcAll('my_posts');val('#dOut',P.length+'通')};
  $('#dOut').onclick=e=>{const b=e.currentTarget;guardLite(async()=>{if(!P)await load();if(!P.length)throw 'まだ手紙がありません';
    const t=[...P].sort((x,y)=>String(x.day)<String(y.day)?-1:1).map(x=>`${String(x.day).replace(/-/g,'/')}\n${x.body||''}${x.photo?'\n（写真あり）':''}`).join('\n\n');
    const f=new File(['\ufeff'+t+'\n'],`duari-${ymd()}.txt`,{type:'text/plain'});
    if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]});return}catch(x){if(x&&x.name==='AbortError')return}}
    const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)},b)};
  $('#dClr').onclick=async()=>{if(!await cnt()){tell('ためた写真はありません');return}if(!await ask('<b>ためた写真を消しますか？</b>この端末の空きが増えます。写真そのものは消えず、見るときにまた読みこみます。','消す'))return;await forgetPhotos();await cnt();hush('消しました')};
  cnt();load().catch(()=>{});
}
function openSetAbout(){
  view='set-about';stopSubs();
  const v=+(document.querySelector('script[src*="app.js?v="]')?.src.split('v=')[1]||0),d=v?new Date(v*1000):null;
  const c=(n,w,u)=>`<a class="srw" href="${u}" target="_blank" rel="noopener"><b>${n}</b><span class="sv">${w}</span>${IC.chev}</a>`;
  app.innerHTML=`${sNav('このアプリについて','#settings')}<div class="abt"><img src="mark.png" alt=""><b>Duari</b><span>書くまで、ひらかない。</span>${d?`<small>${d.getFullYear()}年${d.getMonth()+1}月${d.getDate()}日の版</small>`:''}</div>
   <div class="sec">使わせてもらっているもの</div><div class="grp">${c('OpenStreetMap','地図','https://www.openstreetmap.org/copyright')}${c('Wikidata','駅と名所','https://www.wikidata.org/')}${c('Leaflet','地図の表示','https://leafletjs.com/')}${c('three.js','立体の動き','https://threejs.org/')}${c('BudouX','文の改行','https://github.com/google/budoux')}</div><div class="sec">だれが読めるか</div><div class="card abtx"><p>ノートの日記は、そのノートのメンバーが読めます。デイリーレターは、その日に自分も書いた友だちが20時から読めます。みんなの日記は、その名所に来た人みんなが読めます。</p><p>管理人が読める文は、通報されたもの、みんなの日記、プロフィールです。</p></div><div class="sec">きまり</div><div class="grp">${sRow('','利用規約',{href:'terms.html'})}${sRow('','プライバシーポリシー',{href:'privacy.html'})}</div>`;tabs('me');
}
function openAccount(){
  view='account';stopSubs();const mail=user?.email||'';
  const ed=(id,l,v,c)=>`<button class="aed ${c}" id="${id}" aria-label="${l}を変える"><span>${v}</span>${SI(SD.pen,17)}</button>`;
  const draw=()=>{if(view!=='account')return;const p=myProf(),has=!!(p.photo&&src(p.photo));
    app.innerHTML=`<div class="nav"><a class="nbtn l" href="#settings" aria-label="もどる">${IC.back}</a><span class="t">アカウント</span><span class="nbtn"></span></div>
    <div class="prof"><button class="wrap" id="pick" aria-label="${has?'写真を変える':'写真を選ぶ'}" style="border:0;background:none;padding:0">${av(me,null,'xl')}<span class="cam">${IC.cam}</span></button>
     ${ed('aNm','ペンネーム',esc(p.name||''),'n')}${ed('aId','ユーザーID',ids[me]?'@'+esc(ids[me]):'@','i')}${ed('aBio','ひとこと紹介',bios[me]?esc(bios[me]):me in bios?'ひとこと':'','')}</div>
    <div class="grp">${sRow(SD.key,'パスワードを変える',{id:'bPw',bare:1})}${sRow(SD.out,'ログアウト',{id:'bOut',bare:1})}</div>
    <p class="aml">${SI(SD.mail,18)}<span>${esc(mail)}</span></p>${isOwner?'':`<button class="adl" id="bAdm">${noAdminYet?'管理人になる':'管理人の招待を受けた人'}</button><button class="adl" id="bDel" style="color:#c0392b">アカウントを消す</button>`}`;
    const pick=()=>guardLite(async()=>{try{const x=await pickAvatar();if(!x)return;await saveMe({photo:x});hush('写真を変えました');draw()}catch(e){draw();throw e}});
    $('#pick').onclick=()=>has?sheet([{label:'写真を変える',go:pick},{label:'写真を外す',red:true,go:()=>guardLite(async()=>{await saveMe({photo:null});hush('写真を外しました');draw()})}]):pick();
    $('#aNm').onclick=async()=>{let v='';if(!await ask('<b>ペンネーム</b>ノートの相手と、みんなの日記で見えます。','保存する',{opts:`<input type="text" id="pnE" maxlength="16" autocomplete="off" placeholder="例：なべ" aria-label="ペンネーム" value="${esc(myProf().name||'')}">`,check:()=>{v=$('#pnE').value.trim().slice(0,16);if(!v)tell('ペンネームを書いてください');return !!v}}))return;guardLite(async()=>{await saveMe({name:v});hush('ペンネームを変えました');draw()})};
    $('#aId').onclick=()=>editId(draw);$('#aBio').onclick=()=>editBio(draw);
    $('#bPw').onclick=()=>guardLite(async()=>{if(await newPassword())tell('パスワードを変えました')});
    $('#bOut').onclick=async()=>{if(!await ask(`<b>ログアウトしますか？</b>${hasDraft()?'書きかけの文は消えます。':'別のアカウントにも、ここから切りかえられます。'}`,'ログアウト',{red:true}))return;ls.set('hadAcct',1);await Promise.race([leaveDev(),wait(4000)]);await forgetPhotos();try{await sb.auth.signOut()}catch(e){}location.replace(location.pathname)};
    // 自分でアカウントを消す（2026-12-22 ユーザー「1 日記は残す」）：ノートの日記は「退会した人」の名前で残り、ほかは消える
    $('#bDel')&&($('#bDel').onclick=async()=>{if(await askDelete())guardLite(doDelete)});
    $('#bAdm')&&($('#bAdm').onclick=async()=>{const L=noAdminYet?'管理人の合言葉':'管理人の招待の合言葉';let v='';if(!await ask(`<b>${L}</b>管理人になると、通報されたページを読んだり、利用を止めたりできるようになります。`,'管理人になる',{opts:`<input type="text" id="adS" autocomplete="off" autocapitalize="characters" placeholder="${L}" aria-label="${L}">`,check:()=>{v=$('#adS').value.trim();if(!v)tell('合言葉を入れてください');return !!v}}))return;guardLite(async()=>{await rpc('claim_admin',{p_secret:v});isOwner=true;approved=true;noAdminYet=false;try{ADMINS=new Set((await rpc('admin_ids'))||[])}catch(_){}hush('管理人になりました');location.hash='admin'})});
  };
  draw();tabs('me');Promise.all([getIds([me],true),getBio(me,true)]).then(draw);
}
const EM_RE=/^\S+@\S+\.\S+$/;
// 数字をまちがえても、メールを送り直さずに入れ直せる。check は、合っていれば何も返さず、ちがえばエラーを返す（2026-12-24 総点検88）
async function askCode(em,check){
  for(let say='';;){
    const ok=await ask(`<b>メールを送りました</b>${esc(em)} に届いた6けたの数字を入れてください。迷惑メールにも入っていないか見てください。`,'たしかめる',{say,check:()=>{const n=$('#otp').value.replace(/\D/g,'').length;if(n<6)tell('6けたの数字を入れてください');return n>=6},opts:'<input type="text" inputmode="numeric" autocomplete="one-time-code" id="otp" maxlength="10" placeholder="6けたの数字" aria-label="数字" style="width:100%;box-sizing:border-box;text-align:center;letter-spacing:.2em">'});
    if(!ok)return false;
    const e=await check($('#otp').value.replace(/\D/g,''));if(!e)return true;
    console.error(e);say=/fetch|network|load failed/i.test(e.message||'')?'つながりませんでした。もう一度どうぞ':/rate|seconds|security purposes/i.test(e.message||'')?'少し待ってからもう一度どうぞ':'数字がちがうか、時間が切れました';
  }
}
function pwWeak(pw){
  if(pw.length<10)return 'パスワードは10文字以上にしてください';
  if(!/[a-z]/.test(pw)||!/[A-Z]/.test(pw)||!/\d/.test(pw)||!/[^A-Za-z0-9]/.test(pw))return 'パスワードは英小文字・英大文字・数字・記号（!や#など）をすべて入れてください';
  return '';
}
async function newPassword(){
  for(let say='';;){const ok=await ask('<b>新しいパスワード</b>英小文字・英大文字・数字・記号をまぜて10文字以上。','決める',{say,check:()=>{const w=pwWeak($('#npw').value);if(w)tell(w);return !w},opts:'<input type="password" autocomplete="new-password" id="npw" placeholder="新しいパスワード" aria-label="新しいパスワード" style="width:100%;box-sizing:border-box">'});
    if(!ok)return false;const pw=$('#npw')?.value||'';
    let {error}=await sb.auth.updateUser({password:pw});
    // しばらくログインし直していないときは、メールの数字で本人か確かめる
    if(error&&error.code==='reauthentication_needed'){const m=await sb.auth.reauthenticate();if(m.error){error=m.error}else{if(!await askCode(user?.email||'メール',async nonce=>{({error}=await sb.auth.updateUser({password:pw,nonce}));return error&&/nonce|reauth|otp/i.test(error.code+' '+error.message)?error:null}))return false}}
    if(error){console.error(error);say=error.code==='same_password'?'前と同じパスワードです':'決められませんでした。もう一度どうぞ';continue}
    return true}
}
/* ---------- アカウントをつくるまで使えない（2026-12-20 ユーザー決定） ---------- */
let acctOK=false;
// さそうリンク（2026-12-24）：#f-〜 をひらいた人に、だれからかを見せる。guest＝さそった人
const FL=/^f-[a-z0-9]{16}$/;let guest=null;
async function guestPeek(){const h=location.hash.slice(1),c=FL.test(h)?h:ls.get('after','');if(!FL.test(c))return;try{const x=await Promise.race([rpc('friend_link_peek',{p_code:c.slice(2)}),wait(4000)]);if(x&&x.name)guest=x}catch(e){console.warn(e)}}
function authGate(sess){
  return new Promise(res=>{
    const had=!!sess,by=!had&&guest;let mode=!had&&ls.get('hadAcct',0)?'in':'new',em0='',okEm='';
    const el=document.createElement('div');el.id='gate';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','アカウント');
    const done=async()=>{const {data:{session:s}}=await sb.auth.getSession();if(!s||s.user?.is_anonymous)return false;el.classList.remove('on');setTimeout(()=>el.remove(),350);res(s);return true};
    const err=(e,fb)=>{console.error(e);const m=String(e?.message||e||'');return /rate|seconds|security purposes/i.test(m)?'少し待ってからもう一度どうぞ':fb};
    const draw=()=>{
      el.innerHTML=`<div class="gw"><img class="gm" src="mark.png" alt=""><h1>${by?`${esc(by.name)}さんから`:'Duari'}</h1>
       <p class="gl">${by?(mode==='new'?'Duariで、毎晩20時に手紙をひらきあおう。':'おかえりなさい。'):!had?(mode==='new'?'はじめに、アカウントをつくります。':'おかえりなさい。'):mode==='new'?'いまの記録は、そのまま引き継がれます。':'ログインすると、そのアカウントの記録に切りかわります。'}</p>
       <input type="text" inputmode="email" autocomplete="${mode==='new'?'email':'username'}" id="gEm" placeholder="メールアドレス" aria-label="メールアドレス" value="${esc(em0)}">
       <input type="password" autocomplete="${mode==='new'?'new-password':'current-password'}" id="gPw" placeholder="パスワード" aria-label="パスワード">
       ${mode==='new'?'<p class="gh">英大文字・小文字・数字・記号で10文字以上</p>'+birthSel()+PAR_C+'<p class="gh gt">つくると、'+TERMS_A+'に同意したことになります。</p>'+WORDS_C+'<button class="btn" id="gGo">アカウントをつくる</button><button type="button" class="linkbtn gsw" data-m="in">アカウントがある人は、ログイン</button>':'<button class="btn" id="gGo">ログイン</button><div class="glk"><button type="button" class="linkbtn" id="gCode">メールのコードで</button><button type="button" class="linkbtn" id="gReset">パスワードを忘れた</button></div><button type="button" class="linkbtn gsw" data-m="new">はじめての人はこちら</button>'}
       ${IOS_BROWSER&&!by?'<p class="gn">先にホーム画面に追加して、そちらで始めるのがおすすめです（Safariとホーム画面は、ログインが別々です）。</p>':''}</div>`;
      el.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>{em0=$('#gEm').value.trim();mode=b.dataset.m;draw()});
      const busy=async(btn,fn)=>{btn.disabled=true;actBtn=btn;try{await fn()}catch(e){tell(typeof e==='string'?e:'うまくいきませんでした。少し待ってもう一度どうぞ',{el:btn})}actBtn=null;btn.disabled=false};
      $('#gGo').onclick=e=>busy(e.currentTarget,async()=>{
        const em=$('#gEm').value.trim(),pw=$('#gPw').value;em0=em;
        if(!EM_RE.test(em))throw 'メールアドレスを確かめてください';
        if(mode==='in'){if(!pw)throw 'パスワードを入れてください';
          const {error}=await sb.auth.signInWithPassword({email:em,password:pw});
          if(error)throw /invalid/i.test(error.message)?'メールかパスワードがちがいます':/confirm/i.test(error.message)?'メールの確認が終わっていません':err(error,'ログインできませんでした。少し待ってもう一度どうぞ');
          if(!await done())throw 'ログインできませんでした。もう一度どうぞ';return}
        const w=pwWeak(pw);if(w)throw w;const bv=birthVal();wordsVal();
        let {data:{session:s}}=await sb.auth.getSession();
        if(!s){const r=await sb.auth.signInAnonymously();if(r.error)throw err(r.error,'つくれませんでした。少し待ってもう一度どうぞ')}
        // メールの確認まで終わっていて、パスワードだけ失敗したときは、もうメールを送らない（来ないメールを待たせない。2026-12-24 総点検89）
        if(okEm!==em&&!(s&&s.user&&!s.user.is_anonymous&&(s.user.email||'').toLowerCase()===em.toLowerCase())){
        const {error}=await sb.auth.updateUser({email:em});
        if(error){if(/already|registered|exists/i.test(error.message)){mode='in';draw();throw 'そのメールはもう使われています。ログインしてください'}throw err(error,'メールを送れませんでした。少し待ってもう一度どうぞ')}
        if(!await askCode(em,async code=>(await sb.auth.verifyOtp({email:em,token:code,type:'email_change'})).error))return;okEm=em}
        const {error:e3}=await sb.auth.updateUser({password:pw});if(e3)throw err(e3,'パスワードを決められませんでした。もう一度どうぞ');
        await sb.auth.refreshSession();
        // ここで失敗しても、ひらいたあとにもう一度聞く
        try{const {error}=await sb.rpc('agree_terms',bv);if(!error)await agreeW()}catch(e){console.warn(e)}
        if(!await done())throw 'もう一度どうぞ';hush('アカウントをつくりました')});
      const viaMail=(btn,reset)=>busy(btn,async()=>{
        const em=$('#gEm').value.trim();em0=em;if(!EM_RE.test(em))throw 'メールアドレスを入れてから押してください';
        const {error}=reset?await sb.auth.resetPasswordForEmail(em):await sb.auth.signInWithOtp({email:em,options:{shouldCreateUser:false}});
        if(error)throw /not found|signups not allowed/i.test(error.message)?'そのメールは登録されていません':err(error,'送れませんでした。少し待ってもう一度どうぞ');
        if(!await askCode(em,async code=>(await sb.auth.verifyOtp({email:em,token:code,type:reset?'recovery':'email'})).error))return;
        window._pwEm=em;if(reset&&!await newPassword())return;
        if(!await done())throw 'ログインできませんでした。もう一度どうぞ'});
      $('#gCode')&&($('#gCode').onclick=e=>viaMail(e.currentTarget,false));
      $('#gReset')&&($('#gReset').onclick=e=>viaMail(e.currentTarget,true));
    };
    document.body.appendChild(el);draw();requestAnimationFrame(()=>el.classList.add('on'));
  });
}

/* ---------- notebook ---------- */
async function loadDiary(code){
  const row=await q(sb.from('diaries').select(DSEL).eq('code',code).maybeSingle());
  if(!row)return null;
  const d=mapD(row);
  const [full,heads]=await Promise.all([q(sb.from('pages').select('*').eq('diary_id',d.id).order('n')),rpc('page_heads',{p_ids:[d.id]})]);
  const byN={};(full||[]).forEach(r=>byN[r.n]=r);
  const pages=(heads||[]).map(h=>mapP(byN[h.n]||h)).sort((a,b)=>a.n-b.n);
  const link=[d.prevId,d.nextId].filter(Boolean);
  if(link.length){try{const ls2=await q(sb.from('diaries').select('id,code').in('id',link));ls2.forEach(x=>{if(x.id===d.prevId)d.prev=x.code;if(x.id===d.nextId)d.next=x.code})}catch(e){}}
  try{const [pl,pr]=await Promise.all([q(sb.from('diary_places').select('*').eq('diary_id',d.id).maybeSingle()),q(sb.from('place_presence').select('until').eq('diary_id',d.id).eq('user_id',me).maybeSingle())]);
    if(pl){d.place={name:pl.name,lat:pl.lat,lng:pl.lng,radius:pl.radius_m};d.hereUntil=pr?Date.parse(pr.until):0}}catch(e){}
  await loadProfiles(d.members||[]);
  if(isOwner){const hid=pages.filter(p=>p.hidden&&p.id);if(hid.length){try{const hs=await q(sb.from('hidden_pages').select('page_id,body,photo').in('page_id',hid.map(p=>p.id)));hs.forEach(h=>{const p=pages.find(x=>x.id===h.page_id);if(p){p.text=h.body;p.photo=h.photo?{back:h.photo}:null}})}catch(e){}}}
  const pids=pages.filter(p=>p.id).map(p=>p.id);
  if(pids.length){try{const rs=await q(sb.from('page_reactions').select('page_id,user_id,kind,photo,at').in('page_id',pids).order('at'));pages.forEach(p=>p.reacts=rs.filter(r=>r.page_id===p.id))}catch(e){console.warn(e)}}
  await sign([...pages.map(p=>p.photo?.back),...pages.flatMap(p=>(p.reacts||[]).map(r=>r.photo))]);
  return {d,pages};
}
let carry=null; // 書いている途中で月がかわったときに、写真ごと次の月の紙へ移る
function openDiary(code){
  view='diary';stopSubs();cur={code,d:null,pages:[],writing:false,pi:null};
  app.innerHTML=`<div class="nav"><a class="nbtn l" href="#shelf" aria-label="ノートへ">${IC.back}</a><span class="t"></span><span class="nbtn"></span></div><p class="empty ld">ノートをひらいています…</p>`;
  tabs('');
  const load=async(first)=>{
    let r;try{r=await loadDiary(code)}catch(e){if(first&&view==='diary'&&cur.code===code){app.innerHTML=`<div class="nav"><a class="nbtn l" href="#shelf">${IC.back}</a></div>${RETRY}`;retry(app,()=>openDiary(code))}return}
    if(view!=='diary'||cur.code!==code)return;
    if(!r){
      // メンバーでない：合言葉（リンク）から来た人には参加をすすめる
      app.innerHTML=`<div class="nav"><a class="nbtn l" href="#shelf">${IC.back}</a></div><div class="card" style="margin-top:20px;align-items:center;text-align:center"><h3>このノートに参加しますか？</h3><p>合言葉 <b style="font-family:ui-monospace,monospace;letter-spacing:.15em">${esc(code)}</b></p><button class="btn" id="bj">参加する</button></div>`;
      $('#bj').onclick=e=>joinByCode(code,e.currentTarget);return}
    // 前の月のノートに残った書きかけは、次の月のノートへ移す（2026-12-24 総点検105）
    if(r.d.prev){const o='draft-'+r.d.prev,v=ls.get(o,'');if(v&&!ls.get('draft-'+code,'')){ls.set('draft-'+code,v);ls.set(o,'')}}
    const fresh=!cur.d;cur.d=r.d;cur.pages=r.pages;cur.admin=!(r.d.members||[]).includes(me)&&isOwner;
    if(fresh&&!cur.admin){unsub.push(live([['pages','diary_id=eq.'+r.d.id],['diaries','id=eq.'+r.d.id],['diary_members','diary_id=eq.'+r.d.id],['page_reactions']],()=>{if(view==='diary'&&cur.code===code)load()}))}
    if(fresh&&carry&&carry.code===code){const x=carry;carry=null;if(state(r.d,r.pages).k==='mine'){cur.ph={code,back:x.back};startWriting();return}}
    drawDiary();
    if(fresh&&!cur.admin)askFollow(r.d);
  };
  cur.reload=()=>load();
  load(true);
}
// ノートの相手がまだ友だちでなければ、フレンドリクエストを1回だけ聞く（2026-12-20、2026-12-23 リクエストに変更）
async function askFollow(d){
  if(d.mode==='random'||d.mode==='solo'||d.is_test)return;
  const others=(d.members||[]).filter(x=>x!==me);if(!others.length)return;
  const key='askF:'+d.id+':'+others.length;if(ls.get(key,0))return;
  const st=(await Promise.all(others.map(u=>rpc('friend_state',{p_user:u}).then(f=>[u,f]).catch(()=>null)))).filter(Boolean);
  if(view!=='diary'||cur.d?.id!==d.id)return;
  ls.set(key,1);
  const todo=st.filter(([u,f])=>!f.friend&&!f.sent);if(!todo.length)return;
  const fo=list=>guardLite(async()=>{let r;for(const [u] of list)r=await rpc('friend_request',{p_user:u});tell(list.length===1&&r.friend?'友だちになりました':'リクエストを送りました')});
  sheet([{hint:'友だちになると、毎晩20時に手紙がとどきます'},
    ...(todo.length>1?[{label:'全員にフレンドリクエストを送る',go:()=>fo(todo)}]:[]),
    ...todo.map(x=>({label:nameOf(x[0],d)+(x[1].received?'さんと友だちになる':'さんにリクエストを送る'),go:()=>fo([x])}))]);
}
const RX={heart:'❤️',good:'👍',laugh:'😂',wow:'😮',sad:'😢'};
function rxHtml(t,id,list,canAdd,nameFn){
  const mine=(list||[]).find(r=>r.user_id===me);
  const items=(list||[]).map(r=>{const nm=isMeName(r.user_id,nameFn);const isMe=r.user_id===me;
    const inner=r.photo&&src(r.photo)?`<img class="${isMe?'':'ns'}" src="${esc(src(r.photo))}" alt="" draggable="false">`:r.kind?(RX[r.kind]||''):'';if(!inner)return '';
    return `<button class="rxw" data-rxinfo="${t}|${esc(id)}|${esc(r.user_id)}|${esc(nm)}|${esc(r.at||'')}|${r.kind&&!r.photo?esc(r.kind):''}" data-rxsrc="${r.photo?esc(src(r.photo)):''}"><span class="rxi ${r.photo?'':'e'}">${inner}</span><span class="rxn">${esc([...nm].slice(0,5).join(''))}</span></button>`}).join('');
  const add=canAdd&&!mine?`<button class="rxw" data-rxadd="${t}|${esc(id)}" aria-label="リアクション"><span class="rxa">${IC.rxface}</span><span class="rxn">リアクション</span></button>`:'';
  return items||add?`<div class="rx">${items}${add}</div>`:'';
}
const isMeName=(uid,nameFn)=>uid===me?'あなた':nameFn(uid);
async function rxAdd(t,id,reload){
  sheet(Object.entries(RX).map(([k,e])=>({label:e,go:()=>guard(async()=>{await rpc(t==='p'?'react_page':'react_lm',t==='p'?{p_page:+id,p_kind:k}:{p_note:id,p_kind:k});await reload()})})));
}
async function rxDel(t,id,reload){
  if(!await ask('<b>リアクションを取り消しますか？</b>','取り消す',{red:true}))return;
  guard(async()=>{await rpc(t==='p'?'react_page':'react_lm',t==='p'?{p_page:+id,p_kind:null}:{p_note:id,p_kind:null});await reload()});
}
function rxSheet(b,reload){
  const all=[...b.closest('.rx').querySelectorAll('[data-rxinfo]')];let k=all.indexOf(b);
  $('#rxs')?.remove();const o=document.createElement('div');o.id='rxs';
  const show=()=>{const x=all[k];const [t,id,uid,nm,at,kd]=x.dataset.rxinfo.split('|');const u=x.dataset.rxsrc;const isMe=uid===me;
   const big=u?`<img class="${isMe?'':'ns'}" src="${esc(u)}" alt="" draggable="false">`:`<span class="em">${kd?(RX[kd]||''):''}</span>`;
   o.innerHTML=`<div class="sh" role="dialog" aria-label="リアクション"><i class="grab"></i>
    <div class="bigc">${big}${u&&kd&&RX[kd]?`<span class="bdge">${RX[kd]}</span>`:''}</div>
    ${isMe||t!=='p'?`<b class="nm">${isMe?'あなた':esc(nm)}</b>`:`<button class="nm who">${esc(nm)}</button>`}<span class="tm">${at?esc(dt(Date.parse(at))):''}</span>
    ${isMe?'<button class="linkb" id="rxDel" style="color:var(--red)">取り消す</button>':''}
    ${all.length>1?`<div class="row2">${all.map((y,i)=>`<button data-i="${i}" class="${i===k?'on':''}" aria-label="${esc(y.dataset.rxinfo.split('|')[3])}">${y.querySelector('.rxi').outerHTML}</button>`).join('')}</div>`:''}</div>`;
   o.querySelectorAll('[data-i]').forEach(y=>y.onclick=ev=>{ev.stopPropagation();if(k===+y.dataset.i)return;k=+y.dataset.i;o.classList.add('still');show();arrive(o.querySelectorAll('.bigc,.nm,.tm'))});
   o.querySelector('.sh').onclick=ev=>ev.stopPropagation();
   const w=o.querySelector('.who');if(w)w.onclick=()=>{close();openPerson(uid,{d:cur.d})};
   $('#rxDel')&&($('#rxDel').onclick=()=>guard(async()=>{bye(o);await rpc(t==='p'?'react_page':'react_lm',t==='p'?{p_page:+id,p_kind:null}:{p_note:id,p_kind:null});await reload()}));};
  const close=()=>bye(o);show();layer(o,close);document.body.appendChild(o);o.onclick=close;pull(o,'.sh',close);
}
function bindRx(root,reload){
  root.querySelectorAll('[data-rxadd]').forEach(b=>b.onclick=()=>{const [t,id]=b.dataset.rxadd.split('|');rxAdd(t,id,reload)});
  root.querySelectorAll('[data-rxinfo]').forEach(b=>b.onclick=()=>rxSheet(b,reload));
}
function entryHtml(p,d){
  const w=WX[p.weather];const mine=p.author===me;
  return `<div class="ent${mine?' me':''}" data-en="${p.n}"><div class="ph" data-pu="${esc(p.author)}">${av(p.author,d,'xs')}<span>${esc(nameOf(p.author,d))}${admB(p.author)}</span><span class="pt">${p.at?(()=>{const bt=baseTz(d);const bd=ymdIn(bt,p.at);const ad=p.tz?ymdIn(p.tz,p.at):bd;const lo=ad!==bd?`<span class="lo">${esc(flag(p.cc))} ${+ad.slice(5,7)}/${+ad.slice(8,10)}</span>`:'';return lo+esc(tzTime(p.at,bt))})():''}</span></div>
   ${p.photo&&!(p.hidden&&!cur.admin)?duo(p.photo,src,!mine):''}
   ${p.hidden&&!cur.admin?'<div class="ptx" style="color:var(--ps)">この日記は管理人によって非表示になりました。</div>':`<div class="ptx">${esc(p.text)}</div>${p.hidden?'<p style="color:#d70015;font-size:13px">（非表示中・管理人にだけ見えています）</p>':''}`}
   ${p.id&&!(p.hidden&&!cur.admin)?rxHtml('p',p.id,p.reacts,!mine&&!cur.admin&&!p.hidden,id=>nameOf(id,d)):''}
   ${p.ai?`<div class="pf"><span>AIと書いた日記</span></div>`:''}</div>`;
}
// 紙のノート（2026-12-20）：罫線を端末の文字の下端に合わせ、紙の中の日記の高さを罫線の間隔（28px）の倍数にそろえる
let RB=null;
function snapPaper(root){
  root.querySelectorAll('.paper').forEach(pp=>{
    const g=parseFloat(getComputedStyle(pp).getPropertyValue('--g'))||28;
    if(RB==null){const t=document.createElement('div');t.className='ptx';t.style.cssText='position:absolute;visibility:hidden;left:0;top:0;white-space:nowrap';t.innerHTML='日記あ<span style="display:inline-block;width:0;height:0"></span>';pp.appendChild(t);const b=t.lastChild.offsetTop;t.remove();if(b>0)RB=Math.max(16,Math.min(g-2,Math.round(b+3)))}
    if(RB!=null)pp.style.setProperty('--rb',RB+'px');
    const es=[...pp.children].filter(x=>x.classList.contains('ent'));
    es.forEach((x,i)=>{x.style.marginBottom='';const h=x.offsetHeight;const add=(g-h%g)%g;const base=i===es.length-1?0:g;if(add)x.style.marginBottom=(base+add)+'px'});
  });
}
function viewPhoto(f){
  const im=f.querySelector('img.bk');if(!im)return;$('#pview')?.remove();
  const v=document.createElement('div');v.id='pview';v.innerHTML=`<i class="pvb"></i><span class="pvo"><span class="pvw"><img class="${im.classList.contains('ns')?'ns':''}" src="${esc(im.src)}" alt="写真" draggable="false"></span></span><button class="nbtn" id="pvx" aria-label="とじる">${IC.close}</button>`;
  // 貼ってある写真が、そのまま手前に大きくなる。閉じると元の場所に戻る（2026-12-23）
  const b=v.querySelector('img'),pw=b.parentElement,po=pw.parentElement,mv=open=>{const q=im.getBoundingClientRect(),A={left:q.left+q.width/2-im.offsetWidth/2,top:q.top+q.height/2-im.offsetHeight/2,bottom:q.bottom,width:im.offsetWidth,height:im.offsetHeight},B=b.getBoundingClientRect(),M=new DOMMatrix(getComputedStyle(f).transform),rot=Math.atan2(M.b,M.a)*180/Math.PI;if(!B.width||!A.width||A.bottom<0||A.top>innerHeight)return fade(v,open?0:1,open?1:0,{fill:'both'}).finished;
    const s=Math.max(A.width/B.width,A.height/B.height),ix=(B.width-A.width/s)/2,iy=(B.height-A.height/s)/2,o={duration:open?400:340,easing:EASE,fill:'both',direction:open?'normal':'reverse'};im.style.visibility='hidden';
    fade(v.querySelector('#pvx'),0,1,o);fade(v.querySelector('.pvb'),0,1,o);
    // 切り抜きは、外の枠を縮めて中の写真を同じだけ広げて作る（clip-path は1コマごとに描き直しになる）
    const x0=1-2*ix/B.width,y0=1-2*iy/B.height,ko=[],kw=[],kb=[],n=24,dx=A.left+A.width/2-B.left-B.width/2,dy=A.top+A.height/2-B.top-B.height/2;
    for(let i=0;i<=n;i++){const e=i/n,u=1-e,x=x0+(1-x0)*e,y=y0+(1-y0)*e;ko.push({transform:`translate(${dx*u}px,${dy*u}px) rotate(${rot*u}deg) scale(${s+(1-s)*e})`});kw.push({transform:`scale(${x},${y})`});kb.push({transform:`scale(${1/x},${1/y})`})}
    pw.animate(kw,o);b.animate(kb,o);return po.animate(ko,o).finished};
  const close=()=>{if(v._bye)return;if(RM||swiped||!im.isConnected){im.style.visibility='';bye(v);return}v._bye=1;v.classList.add('bye');v.getAnimations({subtree:true}).forEach(x=>x.cancel());mv(false).catch(()=>{}).then(()=>{im.style.visibility='';v.remove()})};
  layer(v,close);document.body.appendChild(v);v.onclick=close;if(!RM){v.style.opacity=0;Promise.race([b.decode().catch(()=>{}),wait(400)]).then(()=>{v.style.opacity='';if(!v._bye)mv(true).catch(()=>{})})}
}
function openFull(e,d){
  $('#full')?.remove();const o=document.createElement('div');o.id='full';
  o.innerHTML=`<div class="fnav"><button class="nbtn l" id="fx" aria-label="とじる">${IC.back}</button><span class="t">${esc(nameOf(e.author,d))}</span><span class="nbtn"></span></div><div class="fbody paper">${entryHtml(e,d)}</div>`;
  const close=()=>{if(o._bye)return;bye(o,340);if(view==='diary'&&cur.d)drawDiary()};layer(o,close);document.body.appendChild(o);
  $('#fx').onclick=close;bindRx(o,()=>{bye(o,340);cur.reload()});snapPaper(o);o.querySelectorAll('.duo').forEach(f=>f.onclick=()=>viewPhoto(f));
  o.querySelectorAll('.ph[data-pu]').forEach(x=>x.onclick=ev=>{ev.stopPropagation();openPerson(x.dataset.pu,{d,from:x.querySelector('.av')})});
}
/* ページめくり（2026-12-23）：左の背を軸に、紙が1枚めくれる。指で横に動かすと、紙が指についてくる。途中で離せば元に戻る */
// めくる動きは transform と透明度だけにして、画面の合成にまかせる（2026-12-23 iPhoneでカクついたため）。1コマごとに計算すると、少し忙しいだけでコマが落ちる
function turnPage(n,drag){
  const vw=$('#vw');if(!vw||RM){cur.pi=n;drawDiary();return null}
  $('.pgt')?.remove();const from=cur.pi,fwd=n>from,r=vw.getBoundingClientRect(),st=vw.scrollTop;
  const copy=(v,h)=>{const c=v.cloneNode(true);c.removeAttribute('id');c.className='pgv';c.style.cssText=`height:${h}px`;return c};
  const old=copy(vw,r.height),was=[...app.childNodes];cur.pi=n;drawDiary();phrase(app);const v2=$('#vw');if(!v2)return null;const neu=copy(v2,v2.getBoundingClientRect().height);
  // 指でめくるあいだは前のページの画面に戻しておき、決まったら次のページの画面を出す（作り直さず、同じ部品を入れかえる）
  let next=null;if(drag){next=[...app.childNodes];cur.pi=from;app.replaceChildren(...was);vw.scrollTop=st}
  const L=document.createElement('div');L.className='pgt';L.setAttribute('aria-hidden','true');Object.assign(L.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
  L.innerHTML='<div class="un"><i></i></div><div class="ov"><div class="fr"><i></i></div><div class="bk"></div></div>';
  const un=L.querySelector('.un'),ov=L.querySelector('.ov'),fr=L.querySelector('.fr'),bk=L.querySelector('.bk'),us=un.querySelector('i'),fs=fr.querySelector('i');
  un.prepend(fwd?neu:old);fr.prepend(fwd?old:neu);document.body.append(L);old.scrollTop=st;
  const short=!fwd&&parseFloat(neu.style.height)<r.height-1; // 前のページのほうが背が低いとき、下に残る紙のふちを、閉じぎわに消す
  // k＝紙の開き具合（0で右、1で左にめくり終わり）。透明度は裏の面だけに付ける（めくれる紙全体に付けると、立体がつぶれて表の面が透ける）
  const look=v=>{const k=fwd?v:1-v;return [[ov,{transform:`rotateY(${-180*k}deg)`}],[bk,{opacity:k>.86?Math.max(0,(1-k)/.14):1}],[fs,{opacity:.34*Math.min(1,k*2)}],[us,{opacity:.42*(1-k)*(k>0?1:0)+.12*Math.sin(Math.PI*k)}],...(short?[[un,{opacity:Math.min(1,k/.2)}]]:[])]};
  let p=0;const set=v=>{p=v;look(v).forEach(([e,s])=>Object.assign(e.style,s))};
  const run=(to,ms,ease)=>{const a=p,N=Math.max(12,Math.round(ms/16)),K=Array.from({length:N+1},(_,i)=>look(a+(to-a)*ease(i/N)));
    return Promise.all(K[0].map(([e],i)=>e.animate(K.map(f=>f[i][1]),{duration:ms,fill:'both'}).finished)).then(()=>L.isConnected,()=>false)};
  const commit=async(ms,ease)=>{if(drag){cur.pi=n;if(app.firstChild===was[0])app.replaceChildren(...next);else drawDiary()}if(await run(1,ms,ease))L.remove()};
  set(0);
  if(!drag){commit(620,u=>u*u*u*(10-15*u+6*u*u))}
  const out=u=>1-Math.pow(1-u,3);
  return {set,commit:()=>commit(220+300*(1-p),out),cancel:async()=>{if(await run(0,160+200*p,out))L.remove()}};
}
function turnTouch(vw,pi,len){
  let x0,y0,t0,st=null,T=null,d=0;
  vw.addEventListener('touchstart',e=>{const t=e.touches[0];st=e.touches.length>1||t.clientX<24||$('.pgt')?'no':null;x0=t.clientX;y0=t.clientY;t0=performance.now();T=null;d=0},{passive:true});
  vw.addEventListener('touchmove',e=>{if(st==='no')return;const t=e.touches[0],dx=t.clientX-x0,dy=t.clientY-y0;
    if(!st){if(Math.abs(dx)<8&&Math.abs(dy)<8)return;const n=pi+(dx<0?1:-1);if(Math.abs(dx)<Math.abs(dy)*1.2||n<0||n>=len||cur.pi!==pi){st='no';return}
      st='on';d=dx<0?-1:1;x0=t.clientX;t0=performance.now();if(RM){turnPage(n);st='no';return}T=turnPage(n,true);if(!T)st='no';return}
    if(e.cancelable)e.preventDefault();T.set(Math.min(.98,Math.max(0,dx*d/(innerWidth*.8))));T.v=dx*d},{passive:false});
  const end=ok=>()=>{if(st!=='on'||!T)return;const v=T.v||0;ok&&(v>innerWidth*.28||v>16&&v/(performance.now()-t0)>.35)?T.commit():T.cancel();T=null;st='no'};
  vw.addEventListener('touchend',end(true));vw.addEventListener('touchcancel',end(false));
}
// そっと知らせる：1日1回。知らせたあとは、同じボタンの字が「知らせました」に変わって、その日はそのまま残る
const nudgeHtml=(d,last)=>{const v=ls.get('nudged-'+d.id,null);
  if(!v||v.day!==bymd(d))return `<button class="btn sub nud" id="dk" data-a="nudge"><span class="nl"><i>そっと</i><b>知らせ</b><i>る</i></span></button>`;
  return `<p class="btn sub nud done"><span class="nl">${v.n===last.n?'<b>知らせ</b><i>ました</i>':'今日はもう知らせました'}</span></p>`};
function nudge(b,d,last){
  if(b._busy)return;b._busy=true;
  guard(async()=>{let n=last.n;
    try{await rpc('nudge',{p_diary:d.id})}catch(e){if(!String(e).startsWith('今日はもう知らせました'))throw e;n=0}
    ls.set('nudged-'+d.id,{day:bymd(d),n});if(!b.isConnected)return;
    const t=document.createElement('template');t.innerHTML=nudgeHtml(d,last);const p=t.content.firstChild;p.setAttribute('role','status');
    const old=b.querySelector('.nl'),key=old.querySelector('b'),x0=key.getBoundingClientRect().left,o=old.getBoundingClientRect(),q=b.getBoundingClientRect();
    b.replaceWith(p);const to=p.querySelector('b');if(RM)return;
    // 「知らせ」の3文字はそのまま横へずれ、「そっと」「る」が引いて「ました」が続く
    const go=(e,k,o)=>e.animate(k,{easing:'cubic-bezier(.32,.72,0,1)',fill:'backwards',...o});
    const g=document.createElement('span');g.className='nl was';g.setAttribute('aria-hidden','true');g.append(...old.childNodes);Object.assign(g.style,{left:o.left-q.left+'px',top:o.top-q.top+'px'});p.append(g);
    const gone=[...g.querySelectorAll('i')],nl=p.querySelector('.nl');p.classList.remove('done');p.offsetWidth;p.classList.add('done');
    if(to){const dx=x0-to.getBoundingClientRect().left;g.querySelector('b').style.visibility='hidden';
      go(to,[{transform:`translateX(${dx}px)`},{transform:'none'}],{duration:520,delay:60});gone.forEach((e,i)=>go(e,[{opacity:1,transform:'none'},{opacity:0,transform:i?'none':`translateX(${-dx*.5}px)`}],{duration:220,fill:'both'}));
      const m=p.querySelector('i');m.innerHTML=[...m.textContent].map(c=>`<u>${c}</u>`).join('');[...m.children].forEach((e,i)=>go(e,[{opacity:0,transform:`translateX(${Math.sign(dx)*10}px)`},{opacity:1,transform:'none'}],{duration:380,delay:220+i*70}))}
    else{go(g,[{opacity:1},{opacity:0}],{duration:200,fill:'both'});go(nl,[{opacity:0},{opacity:1}],{duration:320,delay:160})}
    setTimeout(()=>g.remove(),700)}).finally(()=>{b._busy=false})}
function drawDiary(){
  if(cur.writing||view!=='diary'||!cur.d)return;
  const {d,pages,code}=cur;const ms=d.members||[];const grp=d.mode==='group';const others=ms.filter(v=>v!==me);
  const pid=others[0];
  const title=d.mode==='solo'?'わたしの日記':grp?(d.gname||'グループ'):pid?nameOf(pid,d):(d.mode==='random'?'知らない誰か':'新しいノート');
  const st=cur.admin?{k:'admin'}:state(d,pages);
  const opened=ls.get('opened-'+code,{});const now=Date.now();const last=pages[pages.length-1];
  const vis=pages.filter(p=>p.full&&(cur.admin||p.author===me||(p.deliverAt||0)<=now));
  const unread=p=>!cur.admin&&p.author!==me&&!opened[p.n];
  const P=per(d);const sheets=[];const lastDay=Math.min(totalOf(d,pages),Math.max(st.today||0,...vis.map(p=>pDay(p,d,pages)),pages.length?1:0));
  for(let g=1;g<=lastDay;g++)sheets.push({g,es:vis.filter(p=>pDay(p,d,pages)===g)});
  const fuE=vis.find(unread);const fu=fuE?sheets.findIndex(sh=>sh.es.includes(fuE)):-1;const stt=startOf(d,pages);const dateOfDay=g=>{if(!stt)return bymd(d);const [y,m,dd]=stt.split('-').map(Number);const t=new Date(Date.UTC(y,m-1,dd+g-1));return t.getUTCFullYear()+'-'+String(t.getUTCMonth()+1).padStart(2,'0')+'-'+String(t.getUTCDate()).padStart(2,'0')};
  if(cur.pi==null||cur.piLen!==vis.length){cur.piLen=vis.length;cur.pi=fu>=0?fu:sheets.length-1}
  const pi=Math.max(0,Math.min(cur.pi,sheets.length-1));const cs=sheets[pi];const cu=cs?cs.es.find(unread):null;
  const head={mine:d.mode==='solo'?'今日の日記':'あなたの番',tomorrow:'今日はもう書きました',theirs:`${nameOf(st.holder,d)} さんの番`,transit:st.mine?'配達中':'ノートが向かっています',wait:d.mode==='random'?'つながる相手をさがしています':grp?'仲間を待っています':'相手を待っています',full:`${monthOf(d,pages)}月のノートを書き終えました`,closed:'この交換日記は終わりました',admin:'管理人として閲覧中'}[st.k];
  const sub=fuE?`${nameOf(fuE.author,d)} さんから新しいページが届いています`:{mine:'今日のページに、あなたの日記を書きましょう',tomorrow:'相手が書いたら、明日のページに書けます',theirs:(grp?'ノートは順番に回ります':'返ってくるまで、次のページは書けません')+(d.skipDays>0?`。${d.skipDays===1?'明日いっぱい':d.skipDays+'日'}書かないと、${grp?'次の人':'あなた'}に番が回ります`:''),transit:last?`あと${left(last.deliverAt-now)}で届きます`:'',wait:d.mode==='random'?'つながるまで待ちます。とじても大丈夫です':grp?`リンクを仲間に送ってください（${ms.length}/${d.max}人）`:'このリンクを相手に送ってください',full:'この1冊は本棚にしまわれました',closed:d.closedBy==='admin'?'管理人によってとじられました':'',admin:'参加者には、あなたが読んだことは表示されません'}[st.k]||'';
  let dock='';
  if(cu)dock=`<button class="btn" id="dk" data-a="open">ひらいて読む</button>`;
  else if(fu>=0)dock=`<button class="btn" id="dk" data-a="jump">届いたページを読む</button>`;
  else if(st.k==='mine'||st.k==='wait'&&st.canFirst)dock=`<button class="btn${st.k==='wait'&&d.mode!=='random'?' sub':''}" id="dk" data-a="write">今日の日記を書く</button>`;
  else if(st.k==='theirs'&&!cur.admin&&last)dock=nudgeHtml(d,last);
  else if(st.k==='full'&&!cur.admin)dock=d.next?`<a class="btn" href="#d-${esc(d.next)}">次の月のノートをひらく</a>`:`<button class="btn" id="dk" data-a="next">次の月のノートへ</button>`;
  // いつまでに書けば番が回らないか（holderOf と同じ数え方）
  if(st.k==='mine'&&!cu&&fu<0&&last&&!d.test&&d.skipDays>0&&ms.length>1){const e=dnum(bymd(d))-dnum(last.date),n=e<1?d.skipDays:d.skipDays-1-((e-1)%d.skipDays);dock+=`<p class="dn">${n?n===1?'明日中':n+'日後まで':'今日中'}に書かないと、${grp?'次の人':'相手'}の番</p>`}
  if(fuE)cur.autoNext=true; // 読んでいないページがあれば、先に読めるように次の月へ進まない（2026-12-24 総点検106）
  if(st.k==='full'&&!cur.admin&&!d.next&&!cur.autoNext&&!(TEST&&TOFF&&!d.test)){cur.autoNext=true;setTimeout(()=>{if(view==='diary'&&cur.code===code)nextVolume().catch(()=>{})},50)}
  const dots=Array.from({length:totalOf(d,pages)},(_,i)=>{const si=i;const sh=sheets[si];if(!sh)return '<i class="b"></i>';const whoW=new Set(sh.es.map(e=>e.author));return `<i class="${whoW.size>=Math.min(P,(d.members||[]).length)?'me':''}${sh.es.some(unread)?' new':''}${si===pi?' on':''}" data-go="${si}"></i>`}).join('');
  const isToday=cs&&cs.g===(st.today||0);
  const missing=cs?(d.members||[]).filter(id=>!cs.es.some(e=>e.author===id)):[];
  const isHold=id=>(isToday&&(st.k==='mine'?id===me:st.k==='theirs'&&id===st.holder));
  const blank='';
  const tp=cs?cs.es.find(e=>e.topic):null;
  const locked=!isHere(d);
  const placeLine=d.place?`<div class="lt">場所：${esc(d.place.name)}${cur.admin?'':locked?`（${d.place.radius}m以内でひらけます）`:`の近くにいます（${new Date(d.hereUntil).getHours()}:${String(new Date(d.hereUntil).getMinutes()).padStart(2,'0')}まで）`}</div>`:'';
  const ymd=cs?dateOfDay(cs.g).split('-').map(Number):null;const wd=ymd?['SUN','MON','TUE','WED','THU','FRI','SAT'][new Date(Date.UTC(ymd[0],ymd[1]-1,ymd[2])).getUTCDay()]:'';
  const page=locked?'':cs?`<article class="page paper">${tp?`<div class="ptopic">お題：${esc(tp.topic)}</div>`:''}${cs.es.map(e=>unread(e)?`<div class="ent env2">${IC.env}<b>${esc(nameOf(e.author,d))} さんから届いています</b></div>`:entryHtml(e,d)).join('')}${blank}</article>`:'';
  app.innerHTML=`<div class="nav"><a class="nbtn l" href="${cur.admin?'#admin':'#shelf'}" aria-label="もどる">${IC.back}</a><span class="t"${d.mode!=='group'&&(d.members||[]).find(v=>v!==me)?` data-pu="${esc((d.members||[]).find(v=>v!==me))}" role="button"`:''}>${esc(title)}<small>${esc([cs&&ymd?`${flag(baseCc(d))} ${ymd[1]}/${ymd[2]}（${'日月火水木金土'[new Date(Date.UTC(ymd[0],ymd[1]-1,ymd[2])).getUTCDay()]}）`:'',head,...(()=>{const zs=[];(d.members||[]).filter(id=>id!==me&&prof[id]?.tz&&prof[id].tz!==myTz).forEach(id=>{const z=prof[id].tz;if(!zs.some(x=>x.z===z))zs.push({z,cc:prof[id].cc})});return zs.length?[zs.map(x=>`${flag(x.cc)} ${tzTime(Date.now(),x.z)}`).join(' ')]:[]})()].filter(Boolean).join('・'))}</small></span>${cur.admin?'<span class="nbtn"></span>':`<button class="nbtn r" id="more" aria-label="そのほかの操作">${IC.more}</button>`}</div>
   ${placeLine?`<div class="turn">${placeLine}</div>`:''}
   ${st.k==='wait'&&d.mode!=='random'?`<div class="card"><h3>合言葉</h3><div class="code">${esc(code)}</div><button class="btn" id="sh">リンクを送る</button><p>リンクをひらくだけで参加できます。</p></div>`:''}
   ${d.mode==='random'&&!cur.admin&&pages.length<3?'<div class="warn">本名や連絡先は書かないでください。</div>':''}
   ${locked?`<div class="env"><svg viewBox="0 0 24 24" width="44" height="44" aria-hidden="true"><path d="M12 21.5s-7-6.6-7-12a7 7 0 0 1 14 0c0 5.4-7 12-7 12z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="9.5" r="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg><b>「${esc(d.place.name)}」に置いてある日記です</b><p>${d.place.radius}m以内に来ると、読んだり書いたりできます。</p><button class="btn" id="bHere" style="max-width:280px">いまの場所でひらく</button></div>`
   :page?`<div id="vw">${page}</div>${dock?`<div class="dock">${dock}</div>`:''}
    <div class="flip"><div class="dots" aria-label="${esc(jd(dateOfDay(cs.g)))}・${cs.g}/${totalOf(d,pages)}">${dots}</div></div>`
   :`${st.k==='wait'&&d.mode!=='random'?'':'<div class="card" style="text-align:center"><p>まだ白紙のノートです。</p></div>'}${dock?`<div class="dock">${dock}</div>`:''}`}
   ${st.k==='transit'&&!st.mine&&last?`<p class="empty">あと${esc(left(last.deliverAt-now))}で届きます。</p>`:''}`;
  app.classList.remove('sent');app.classList.toggle('fit',!!page);
  const goP=i=>{const n=Math.max(0,Math.min(i,sheets.length-1));if(n!==cur.pi)turnPage(n)};
  const openP=n=>{const o=ls.get('opened-'+code,{});o[n]=1;ls.set('opened-'+code,o);markRead([code+':'+n]);if(info[code])info[code].unread=false;const fromE=cu,v0=$('#vw');let hold=null;
    if(!RM&&v0){const q=v0.getBoundingClientRect();hold=v0.cloneNode(true);hold.removeAttribute('id');hold.className='pgv hold';Object.assign(hold.style,{left:q.left+'px',top:q.top+'px',width:q.width+'px',height:q.height+'px'});document.body.append(hold)}
    drawDiary();const rel=()=>{if(hold){hold.remove();hold=null}};openNoteFx(n,fromE?fromE.author:null,d,rel).catch(()=>{const c=$('#vw .paper');if(c)c.style.visibility=''}).finally(rel)};
  $('#pv')&&($('#pv').onclick=()=>goP(pi-1));$('#nx')&&($('#nx').onclick=()=>goP(pi+1));
  app.querySelectorAll('[data-go]').forEach(x=>x.onclick=()=>goP(+x.dataset.go));
  const vw=$('#vw');if(vw)turnTouch(vw,pi,sheets.length);
  const link=`${APP_URL}#d-${code}`;
  $('#sh')&&($('#sh').onclick=async()=>{const t=`Duariで交換日記しよう！\n${link}\n（ひらいて「参加する」を押してね。はじめての人は「アカウントをつくる」から。iPhoneは、Safariの共有ボタンから「ホーム画面に追加」してひらくと通知も届くよ。そのときは「はじめる」でこの合言葉を入れてね：${code}）`;try{if(navigator.share){await navigator.share({text:t});return}}catch(e){if(e?.name==='AbortError')return}try{await navigator.clipboard.writeText(t);tell('コピーしました。LINEなどに貼れます',{el:$('#sh')})}catch(e){explain(esc(t).replace(/\n/g,'<br>'))}});
  $('#bHere')&&($('#bHere').onclick=e=>enterPlace(e.currentTarget));
  $('#dk')&&($('#dk').onclick=e=>{const a=e.currentTarget.dataset.a;if(a==='open')openP(cu.n);else if(a==='jump')goP(fu);else if(a==='write')startWriting();else if(a==='nudge')nudge(e.currentTarget,d,last);else if(a==='next')guard(nextVolume,e.currentTarget)});
  app.querySelectorAll('[data-rep]').forEach(b=>b.onclick=()=>report(+b.dataset.rep));
  bindRx(app,()=>cur.reload());
  app.querySelectorAll('#vw .duo').forEach(f=>f.onclick=()=>viewPhoto(f));
  app.querySelectorAll('#vw .ph[data-pu],.nav .t[data-pu]').forEach(x=>x.onclick=e=>{e.stopPropagation();openPerson(x.dataset.pu,{d,from:x.querySelector('.av')})});
  const clampN=cs&&cs.es.length>2?2:4;
  app.querySelectorAll('#vw .ent[data-en] .ptx').forEach(x=>{x.style.setProperty('--cl',clampN);x.classList.add('clamp');if(x.scrollHeight>x.clientHeight+4){x.classList.add('more');x.onclick=()=>{const e=cs.es.find(v=>String(v.n)===x.closest('.ent').dataset.en);if(e)openFull(e,d)}}else x.classList.remove('clamp')});
  snapPaper(app);
  if(cu)loadFxNote().catch(()=>{});
  $('#more')&&($('#more').onclick=()=>moreMenu(st,cs?cs.es.filter(e=>!unread(e)&&e.author!==me).slice(-1)[0]:null));
  clearTimeout(tick);
  const nt=[...pages.map(p=>p.deliverAt||0),d.place&&!cur.admin?(d.hereUntil||0):0].filter(t=>t>now).sort((a,b)=>a-b)[0];
  if(nt)tick=setTimeout(()=>{if(view==='diary'&&cur.code===code)cur.reload()},Math.min(nt-now+1500,60000));
}
// 日付の基準にできる国と都市（2026-12-20：メンバーに関係なく、いろいろな国から選べるように）
const TZL=[['日本','JP','Asia/Tokyo'],['韓国','KR','Asia/Seoul'],['中国','CN','Asia/Shanghai'],['台湾','TW','Asia/Taipei'],['香港','HK','Asia/Hong_Kong'],['モンゴル','MN','Asia/Ulaanbaatar'],['フィリピン','PH','Asia/Manila'],['ベトナム','VN','Asia/Ho_Chi_Minh'],['タイ','TH','Asia/Bangkok'],['カンボジア','KH','Asia/Phnom_Penh'],['マレーシア','MY','Asia/Kuala_Lumpur'],['シンガポール','SG','Asia/Singapore'],['インドネシア（ジャカルタ）','ID','Asia/Jakarta'],['インドネシア（バリ）','ID','Asia/Makassar'],['インド','IN','Asia/Kolkata'],['ネパール','NP','Asia/Kathmandu'],['スリランカ','LK','Asia/Colombo'],['バングラデシュ','BD','Asia/Dhaka'],['パキスタン','PK','Asia/Karachi'],['アラブ首長国連邦（ドバイ）','AE','Asia/Dubai'],['サウジアラビア','SA','Asia/Riyadh'],['カタール','QA','Asia/Qatar'],['イスラエル','IL','Asia/Jerusalem'],['トルコ','TR','Europe/Istanbul'],['エジプト','EG','Africa/Cairo'],['モロッコ','MA','Africa/Casablanca'],['ケニア','KE','Africa/Nairobi'],['ナイジェリア','NG','Africa/Lagos'],['南アフリカ','ZA','Africa/Johannesburg'],['イギリス','GB','Europe/London'],['アイルランド','IE','Europe/Dublin'],['フランス','FR','Europe/Paris'],['ドイツ','DE','Europe/Berlin'],['イタリア','IT','Europe/Rome'],['スペイン','ES','Europe/Madrid'],['ポルトガル','PT','Europe/Lisbon'],['オランダ','NL','Europe/Amsterdam'],['ベルギー','BE','Europe/Brussels'],['スイス','CH','Europe/Zurich'],['オーストリア','AT','Europe/Vienna'],['デンマーク','DK','Europe/Copenhagen'],['スウェーデン','SE','Europe/Stockholm'],['ノルウェー','NO','Europe/Oslo'],['フィンランド','FI','Europe/Helsinki'],['アイスランド','IS','Atlantic/Reykjavik'],['ポーランド','PL','Europe/Warsaw'],['チェコ','CZ','Europe/Prague'],['ハンガリー','HU','Europe/Budapest'],['ギリシャ','GR','Europe/Athens'],['ウクライナ','UA','Europe/Kiev'],['ロシア（モスクワ）','RU','Europe/Moscow'],['アメリカ（ニューヨーク）','US','America/New_York'],['アメリカ（シカゴ）','US','America/Chicago'],['アメリカ（デンバー）','US','America/Denver'],['アメリカ（ロサンゼルス）','US','America/Los_Angeles'],['アメリカ（アラスカ）','US','America/Anchorage'],['アメリカ（ハワイ）','US','Pacific/Honolulu'],['カナダ（トロント）','CA','America/Toronto'],['カナダ（バンクーバー）','CA','America/Vancouver'],['カナダ（カルガリー）','CA','America/Edmonton'],['カナダ（レジャイナ）','CA','America/Regina'],['カナダ（ウィニペグ）','CA','America/Winnipeg'],['カナダ（ハリファックス）','CA','America/Halifax'],['メキシコ','MX','America/Mexico_City'],['ブラジル（サンパウロ）','BR','America/Sao_Paulo'],['アルゼンチン','AR','America/Argentina/Buenos_Aires'],['チリ','CL','America/Santiago'],['ペルー','PE','America/Lima'],['コロンビア','CO','America/Bogota'],['オーストラリア（シドニー）','AU','Australia/Sydney'],['オーストラリア（メルボルン）','AU','Australia/Melbourne'],['オーストラリア（ブリスベン）','AU','Australia/Brisbane'],['オーストラリア（アデレード）','AU','Australia/Adelaide'],['オーストラリア（パース）','AU','Australia/Perth'],['ニュージーランド','NZ','Pacific/Auckland'],['グアム','GU','Pacific/Guam'],['フィジー','FJ','Pacific/Fiji']];
const tzName=tz=>{const l=TZL.find(x=>x[2]===tz);if(l)return l[0];const c=TZC[tz];const n={JP:'日本',KR:'韓国',CN:'中国',TW:'台湾',HK:'香港',US:'アメリカ',CA:'カナダ',GB:'イギリス',FR:'フランス',DE:'ドイツ',AU:'オーストラリア',NZ:'ニュージーランド',SG:'シンガポール',TH:'タイ',PH:'フィリピン',VN:'ベトナム',ID:'インドネシア',MY:'マレーシア',IN:'インド',BR:'ブラジル',MX:'メキシコ',IT:'イタリア',ES:'スペイン'}[c];const city=String(tz||'').split('/').pop().replace(/_/g,' ');return n?`${n}（${city}）`:city||'この端末'};
const tzOff=tz=>{try{return new Intl.DateTimeFormat('en-US',{timeZone:tz,timeZoneName:'shortOffset'}).formatToParts(new Date()).find(x=>x.type==='timeZoneName').value.replace('GMT','UTC')}catch(e){return ''}};
function tzPicker(){
  const {d}=cur;const now=baseTz(d);$('#tzp')?.remove();
  const ok=tz=>{try{new Intl.DateTimeFormat('en-US',{timeZone:tz});return true}catch(e){return false}};
  const top=[];const seen=new Set();
  const add=(tz,cc,who)=>{if(!tz||seen.has(tz)||!ok(tz))return;seen.add(tz);top.push({tz,cc:cc||TZL.find(x=>x[2]===tz)?.[1]||TZC[tz]||'',name:tzName(tz),who})};
  (d.members||[]).forEach(id=>add(prof[id]?.tz,prof[id]?.cc,id===me?'あなた':nameOf(id,d)+' さん'));
  add(myTz,myCc,'この端末');
  const all=TZL.filter(x=>ok(x[2])).map(([name,cc,tz])=>({tz,cc,name}));
  const row=x=>`<button class="tzr${x.tz===now?' on':''}" data-tz="${esc(x.tz)}" data-cc="${esc(x.cc||'')}"><span class="fl">${esc(flag(x.cc))||'🌐'}</span><span class="nm"><b>${esc(x.name)}</b>${x.who?`<small>${esc(x.who)}</small>`:''}</span><span class="tm">${esc(tzTime(Date.now(),x.tz))}<small>${esc(tzOff(x.tz))}</small></span>${x.tz===now?'<span class="ck">✓</span>':''}</button>`;
  const o=document.createElement('div');o.id='tzp';
  o.innerHTML=`<div class="fnav"><button class="nbtn l" id="tzx" aria-label="とじる">${IC.back}</button><span class="t">日付の基準</span><span class="nbtn"></span></div>
   <input type="search" id="tzq" placeholder="国や都市の名前でさがす" aria-label="国や都市の名前でさがす" autocomplete="off">
   <div class="tzl" id="tzl"></div>`;
  const close=()=>bye(o,340);layer(o,close);document.body.appendChild(o);
  const draw=()=>{const q=($('#tzq').value||'').trim().toLowerCase();
    const hit=x=>!q||x.name.toLowerCase().includes(q)||x.tz.toLowerCase().replace(/_/g,' ').includes(q);
    const t=top.filter(hit),r=all.filter(x=>hit(x)&&!seen.has(x.tz));
    $('#tzl').innerHTML=(t.length?`<div class="sec">メンバーとこの端末</div><div class="grp">${t.map(row).join('')}</div>`:'')+(r.length?`<div class="sec">国と都市</div><div class="grp">${r.map(row).join('')}</div>`:'')+(!t.length&&!r.length?'<p class="empty">見つかりませんでした</p>':'');
    $('#tzl').querySelectorAll('[data-tz]').forEach(b=>b.onclick=()=>{const tz=b.dataset.tz,cc=b.dataset.cc||null;if(tz===now){close();return}
      guard(async()=>{await rpc('set_diary_tz',{p_diary:d.id,p_tz:tz,p_cc:cc});close();tell(`日付の基準を ${flag(cc)} ${tzName(tz)} にしました`);cur.reload()})});};
  $('#tzq').oninput=draw;$('#tzx').onclick=close;draw();
}
async function followSheet(uid,name,extra=[]){
  let f;try{f=await rpc('friend_state',{p_user:uid})}catch(e){tell(e);return}
  const items=[],re=()=>{if(view==='follows')openFollows()};
  const off=(t,q,y)=>async()=>{if(!await ask(q,y,{red:true,no:'もどる'}))return;guardLite(async()=>{await rpc('friend_remove',{p_user:uid});if(view==='follows'){hush(t);re()}else tell(t)})};
  if(f.friend){
    items.push({label:f.restricted?'制限をやめる':'制限する（デイリーレターを見せない）',go:()=>guardLite(async()=>{await rpc('restrict_user',{p_user:uid,p_on:!f.restricted});tell(f.restricted?'制限をやめました':'制限しました');re()})});
    items.push({label:'友だちをやめる',red:true,go:off('友だちをやめました',`<b>${esc(name)}さんと友だちをやめますか？</b>相手には伝わりません。`,'友だちをやめる')});
  }else if(f.sent)items.push({hint:'リクエストを送りました'},{label:'リクエストを取り消す',red:true,go:off('取り消しました',`<b>リクエストを取り消しますか？</b>相手には伝わりません。`,'取り消す')});
  else items.push({label:f.received?'友だちになる':'フレンドリクエストを送る',go:()=>guardLite(async()=>{if(f.received&&!await friendOk(name))return;const r=await rpc('friend_request',{p_user:uid});const t=r.friend?'友だちになりました':'リクエストを送りました';if(view==='follows'){hush(t);re()}else tell(t)})});
  sheet([...items,...extra,{label:'通報',go:()=>setTimeout(()=>reportPerson(uid),260)}]);
}
// 友だち：届いたリクエスト・おすすめ・友だち・送ったリクエスト（2026-12-23 フォローをやめて、リクエストに）
async function openFollows(){
  view='follows';stopSubs();
  app.innerHTML=`<div class="nav"><a class="nbtn l" href="#me" aria-label="もどる">${IC.back}</a><span class="t">友だち</span><span class="nbtn"></span></div>
   <form class="uidq" id="idF">${idField('idQ','')}<button class="btn sub" type="submit">さがす</button></form><div id="idR"></div><button class="btn" id="fInv">友だちをさそう</button><div id="fl"><p class="empty ld">読みこんでいます…</p></div>`;tabs('me');
  const pics={};const face=x=>(pics[x.id]=x.photo)&&src(x.photo)?`<img class="av" src="${esc(src(x.photo))}" alt="">`:`<span class="av" style="--c:${COLORS[hue(x.id)%COLORS.length]}">${esc(ch1(x.name))}</span>`;
  const row=(x,sub,act='')=>`<div class="nr" data-row="${esc(x.id)}"><button class="fwho" data-fu="${esc(x.id)}" data-fn="${esc(x.name)}">${face(x)}<span class="nm"><b>${esc(x.name)}</b>${sub?`<span class="sub">${sub}</span>`:''}</span></button>${act}</div>`;
  const askB=(x,t='リクエスト')=>`<button class="btn sml sub" data-ask="${esc(x.id)}" aria-label="${esc(x.name)}さんにフレンドリクエストを送る">${t}</button>`;
  const okB=x=>`<button class="btn sml" data-ok="${esc(x.id)}">友だちになる</button>`;
  const noB=(x,k,l)=>`<button class="nbtn frx" data-${k}="${esc(x.id)}" aria-label="${l}">${IC.close}</button>`;
  const at=x=>ids[x.id]?'@'+esc(ids[x.id]):'';
  const sec=(t,h,r='')=>h?`<section><div class="sec">${t}${r?`<span style="float:right;font-weight:400;color:var(--sub)">${r}</span>`:''}</div><div class="grp">${h}</div></section>`:'';
  // 終わった行は、その場でたたんで消す。最後の1行なら見出しごと
  const drop=b=>{const r=b.closest('.nr'),s=r.closest('section');shrinkOut(s&&s.querySelectorAll('.nr').length===1?s:r)};
  // 押したボタンの字だけが変わって残る
  const done=(b,t)=>{b.disabled=true;b.classList.add('fdone');b.textContent=t;if(!RM)b.animate([{opacity:0},{opacity:1}],{duration:280,easing:EASE})};
  const bind=o=>{
    o.querySelectorAll('[data-fu]').forEach(b=>b.onclick=()=>{if(b.disabled)return;openPerson(b.dataset.fu,{name:b.dataset.fn,photo:pics[b.dataset.fu],from:b.querySelector('.av')})});
    o.querySelectorAll('[data-ask],[data-ok]').forEach(b=>b.onclick=()=>guardLite(async()=>{if(b.dataset.ok&&!await friendOk(b.closest('.nr')?.querySelector('.nm b')?.textContent))return;const r=await rpc('friend_request',{p_user:b.dataset.ask||b.dataset.ok});
      const x=b.closest('.nr').querySelector(".frx");if(x)x.remove();hush(r.friend?'友だちになりました':'リクエストを送りました');setTimeout(()=>done(b,r.friend?'友だち':'送りました'),0);loadAsks()},b));
    o.querySelectorAll('[data-no]').forEach(b=>b.onclick=async()=>{if(!await ask('<b>ことわりますか？</b>相手には伝わりません。','ことわる'))return;guardLite(async()=>{await rpc('friend_remove',{p_user:b.dataset.no});drop(b);loadAsks()},b)});
    o.querySelectorAll('[data-cx]').forEach(b=>b.onclick=async()=>{if(!await ask('<b>リクエストを取り消しますか？</b>相手には伝わりません。','取り消す',{no:'もどる'}))return;guardLite(async()=>{await rpc('friend_remove',{p_user:b.dataset.cx});drop(b)},b)});
    o.querySelectorAll('[data-sx]').forEach(b=>b.onclick=()=>guardLite(async()=>{await rpc('hide_suggestion',{p_user:b.dataset.sx});drop(b)},b));
  };
  bindInvite($('#fInv'));
  // IDでさがす（2026-12-22）：ぴったり同じIDの人だけ
  $('#idQ').placeholder='友だちのユーザーID';$('#idQ').setAttribute('enterkeyhint','search');
  $('#idF').onsubmit=e=>{e.preventDefault();const b=e.submitter||e.target.querySelector('button');guardLite(async()=>{const v=normId($('#idQ').value),w=v?badId(v):'IDを入れてください';if(w)throw w;$('#idQ').blur();
    const x=(await rpc('find_handle',{p_handle:v})||[])[0],o=$('#idR');if(!o)return;
    if(!x){o.innerHTML='<p class="empty">見つかりませんでした。<br>1文字でもちがうと出ません。</p>';return}
    const fr=x.i_follow&&x.follows_me;
    o.innerHTML=`<div class="grp">${row(x,`@${esc(x.handle)}${x.is_me?'・あなたです':fr?'・友だち':x.i_follow?'・リクエスト中':''}`,x.is_me||x.i_follow?'':x.follows_me?okB(x):askB(x))}</div>`;bind(o);if(x.is_me)o.querySelector('.fwho').disabled=true},b)};
  let L=[],S=[],bad=false;
  try{[L,S]=await Promise.all([rpc('my_friends'),rpc('friend_suggestions').catch(()=>[]),Object.keys(info).length?null:refreshInfo().catch(()=>{})]);L=L||[];S=S||[]}catch(e){bad=true}
  if(bad){const o=$('#fl');if(o&&view==='follows'){o.innerHTML=RETRY;retry(o,openFollows)}return}
  await Promise.all([sign(L.map(x=>x.photo)),getIds(L.map(x=>x.id),true)]);const box=$('#fl');if(!box||view!=='follows')return;
  // ノートがいっしょの人で、まだ何もしていない人。知らない人とのノートの相手は出さない
  const have=new Set([...L,...S].map(x=>x.id));const mates=[...new Set(Object.values(info).flatMap(i=>(i&&i.d&&!i.d.closed&&i.d.mode!=='random'?(i.d.members||[]):[])).filter(v=>v!==me&&!have.has(v)&&!blocks.includes(v)))].map(v=>({id:v,name:nameOf(v),photo:prof[v]?.photo||null}));
  const via=x=>x.via&&x.via.length?esc(x.via.join('、'))+(x.mutual>x.via.length?` ほか${x.mutual-x.via.length}人`:'')+'さんの友だち':'';
  box.innerHTML=(sec('フレンドリクエスト',L.filter(x=>x.received).map(x=>row(x,at(x),okB(x)+noB(x,'no','ことわる'))).join(''))
    +sec('おすすめ',mates.map(x=>row(x,'ノートの仲間',askB(x))).join('')+S.map(x=>row(x,via(x),askB(x)+noB(x,'sx','おすすめから消す'))).join(''))
    +sec('友だち',L.filter(x=>x.friend).map(x=>row(x,at(x)+(x.restricted?(at(x)?'・':'')+'制限中':''))).join(''))
    +sec('送ったリクエスト',L.filter(x=>x.sent).map(x=>row(x,at(x),noB(x,'cx','リクエストを取り消す'))).join('')))
    ||'<p class="empty">まだ誰もいません。友だちのIDを聞いて、上からさがしてみてください。</p>';
  // 色のついたボタンは1つだけ。リクエストが届いていれば、そちらを先に
  if(L.some(x=>x.received))$('#fInv')?.classList.add('sub');
  bind(box);
}
// リンクを送る。共有の画面は押した直後でないと開けないので、先に読んでおく
let myLink='';
const loadLink=async n=>(myLink=APP_URL+'#f-'+await rpc('my_friend_link',{p_new:!!n}));
function bindInvite(b){if(!b)return;loadLink().catch(()=>{});
  b.onclick=()=>guardLite(async()=>{if(!myLink)await loadLink();const t=`Duariで、毎晩20時に手紙をひらきあおう。\n${myLink}`;
    if(navigator.share){try{await navigator.share({text:t});return}catch(e){if(e?.name==='AbortError')return}}
    try{await navigator.clipboard.writeText(t);tell('コピーしました。LINEなどに貼れます',{el:b})}catch(e){explain(esc(t).replace(/\n/g,'<br>'))}},b)}
async function openGuest(code){
  view='guest';stopSubs();app.innerHTML='<div class="nav"></div><p class="empty ld">読みこんでいます…</p>';tabs('');
  const next=()=>{ls.set('after','');guest=null;if(introOn()){startStory();return}location.replace('#home')};
  let x;try{x=await rpc('friend_link_peek',{p_code:code})}catch(e){if(view==='guest'){app.innerHTML=RETRY;retry(app,()=>openGuest(code))}return}
  if(view!=='guest')return;
  if(x&&x.friend&&!introOn()){next();return}
  const ok=x&&!x.me&&!x.friend;
  app.innerHTML=`<div class="nav"></div><div class="gst">${x?`<span class="av xl" style="--c:${COLORS[hue(code)%COLORS.length]}">${esc(ch1(x.name))}</span>`:''}
   <h1 class="big">${!x?'このリンクは、もう使えません':x.me?'あなたのリンクです':x.friend?`${esc(x.name)}さんとは、もう友だちです`:`${esc(x.name)}さんと<br>友だちになりますか？`}</h1>
   ${ok?'<p class="lead">おたがいの手紙が、毎晩20時に読めるようになります。</p>':!x?'<p class="lead">友だちに、新しいリンクをもらってください。</p>':''}
   <button class="btn" id="gY">${ok?'友だちになる':'つぎへ'}</button>${ok?'<button class="linkbtn" id="gN">今はしない</button>':''}</div>`;
  $('#gN')&&($('#gN').onclick=next);
  $('#gY').onclick=e=>{if(!ok){next();return}guardLite(async()=>{if(!approved)throw INVITE_ONLY;await rpc('friend_link_accept',{p_code:code});homeC=null;noFr=false;hush('友だちになりました');next()},e.currentTarget)};
}
// 「…」メニュー（2026-12-20 短く）：そっと知らせる／ノートの設定／メンバー／困ったとき。まれな項目は中にまとめた
// 友だちをノートに招待（2026-12-21）：友だちを、空きのあるノートに誘う
async function inviteSheet(d){
  let L=[];try{L=await rpc('invitable_friends',{p_diary:d.id})||[]}catch(e){tell(e);return}
  if(!L.length){sheet([{hint:'招待できる友だちがいません'}]);return}
  const left=(d.max||2)-(d.members||[]).length;
  sheet([{hint:`友だちを招待できます（あと${left}人）`},...L.map(x=>x.invited?{label:`${x.name}さんの招待を取り消す`,go:()=>guardLite(async()=>{await rpc('cancel_diary_invite',{p_diary:d.id,p_user:x.id});tell('取り消しました')})}:{label:`${x.name}さんを招待する`,go:()=>guardLite(async()=>{await rpc('invite_to_diary',{p_diary:d.id,p_user:x.id});tell(`${x.name}さんに招待を送りました`)})})]);
}
function moreMenu(st,cp){
  const {d,code,pages}=cur;const grp=d.mode==='group';const pid=(d.members||[]).find(v=>v!==me);const items=[];
  const sub=xs=>()=>setTimeout(()=>sheet(xs),260);
  const pins=ls.get('pins',[]);const pinned=pins.includes(code);const set=[];
  if(grp)set.push({label:'グループの名前と写真',go:()=>setTimeout(groupSettings,260)});
  set.push({label:`日付の基準（${flag(baseCc(d))} ${tzName(baseTz(d))}）`,go:tzPicker});
  set.push({label:pinned?'固定をやめる':'一番上に固定',go:()=>{ls.set('pins',pinned?pins.filter(x=>x!==code):[...pins,code]);tell(pinned?'固定をやめました':'一番上に固定しました')}});
  if(d.place&&!d.closed)set.push({label:`場所を変える（いま ${d.place.name}）`,go:setPlace});
  if(d.prev)set.push({label:`${(d.vol||2)-1}冊目を読む`,go:()=>location.hash='d-'+d.prev});
  items.push({label:'ノートの設定',go:sub(set)});
  if((d.mode==='pair'||d.mode==='group')&&!d.closed&&(d.members||[]).length<(d.max||2))items.push({label:'友だちをこのノートに招待',go:()=>setTimeout(()=>inviteSheet(d),260)});
  const others=(d.members||[]).filter(v=>v!==me);
  if(others.length)items.push({label:'メンバー',go:sub(others.map(v=>({label:`${nameOf(v,d)}`,go:()=>setTimeout(()=>openPerson(v,{d}),260)})))});
  const help=[];
  if(cp&&cp.author!==me)help.push({label:'通報',go:()=>report(cp.n)});
  if(d.mode==='random'&&pid&&!d.closed)help.push({label:`${nameOf(pid,d)} さんをブロック`,red:true,go:()=>blockPartner(pid)});
  if(!d.closed&&st.k!=='full'&&(d.members||[]).length>1)help.push({label:grp?'このノートからぬける':'この交換日記を終わりにする',red:true,go:endDiary});
  if(!d.closed&&d.mode==='solo'&&pages.length)help.push({label:'この日記を終わりにする',red:true,go:endDiary});
  else if(!d.closed&&(d.members||[]).length<2)help.push({label:'このノートを消す',red:true,go:endDiary});
  if(help.length)items.push({label:'困ったとき',go:sub(help)});
  if(d.closed&&d.closedBy===me&&!grp&&d.closedReason!=='block')items.push({label:'交換日記を再開する',go:()=>guard(async()=>{await rpc('reopen_diary',{p_diary:d.id});cur.reload()})});
  sheet(items);
}
async function endDiary(){
  const {d,pages}=cur;const grp=d.mode==='group';const solo=(d.members||[]).length<2&&!(d.mode==='solo'&&pages.length);
  if(grp&&!solo){if(!await ask('<b>このノートからぬけますか？</b>ノートはほかの仲間で回り続けます。','ぬける',{red:true}))return;
    return guard(async()=>{await rpc('leave_diary',{p_diary:d.id});location.hash='shelf'})}
  if(!await ask(solo?'<b>このノートを消しますか？</b>まだ誰も参加していないので、ノートの一覧から消えます。':'<b>この交換日記を終わりにしますか？</b>読み返しはできます。',solo?'消す':'終わりにする',{red:true}))return;
  guard(async()=>{const r=await rpc('close_diary',{p_diary:d.id});if(r==='deleted')location.hash='shelf';else cur.reload()});
}
async function blockPartner(pid){
  const {d}=cur;
  if(!await ask(`<b>${esc(nameOf(pid,d))} さんをブロックしますか？</b>この人とは二度とつながりません。`,'ブロック',{red:true}))return;
  guard(async()=>{await rpc('block_user',{p_diary:d.id,p_user:pid});blocks=[...new Set([...blocks,pid])];tell('ブロックしました');cur.reload()});
}
async function groupSettings(){
  const {d}=cur;const has=!!gPh[d.id];
  sheet([{label:`名前を変える（いま ${d.gname||'グループ'}）`,go:async()=>{await wait(250);const ok=await ask('<b>グループの名前</b>','保存',{opts:`<input type="text" id="gsn" maxlength="16" value="${esc(d.gname||'')}" placeholder="グループの名前" aria-label="グループの名前">`});if(!ok)return;
      const name=($('#gsn')?.value||'').trim()||'グループ';guard(async()=>{await rpc('set_group',{p_diary:d.id,p_gname:name,p_gcolor:/^#[0-9a-fA-F]{6}$/.test(d.gcolor||'')?d.gcolor:null});hush('名前を変えました');cur.reload()})}},
    {label:has?'写真を変える':'写真を選ぶ',go:()=>guardLite(async()=>{const f=await pickFile();if(!f)return;tell('写真を読みこんでいます',{wait:1});const b=await cropPhoto(f,480,()=>[...document.querySelectorAll(`#app [data-gid="${d.id}"]`)].find(e=>e.offsetWidth));if(!b)return;tell('写真を送っています',{wait:1});
      try{await upload(`pages/${d.id}/${me}`,b,'gicon')}catch(e){drawDiary();throw e}
      await loadGPhoto(d,true);tell('グループの写真を変えました');drawDiary()})},
    ...(has?[{label:'写真を外す',red:true,go:()=>guardLite(async()=>{const c=document.createElement('canvas');c.width=c.height=1;const b=await new Promise(r=>c.toBlob(r,'image/png'));
      try{await upload(`pages/${d.id}/${me}`,b,'gicon-off')}catch(e){throw '外せませんでした'}
      await loadGPhoto(d,true);tell('写真を外しました');drawDiary()})}]:[])]);
}
document.addEventListener('click',e=>{const b=e.target.closest('#dlgOpts [data-c]');if(!b)return;document.querySelectorAll('#dlgOpts [data-c]').forEach(x=>x.setAttribute('aria-pressed',x===b))});
// テストモードで日付を進めていても、本物のノートは本当の日付で判定する（テストノートだけ日付を進める。2026-12-24）
async function nextVolume(){const r=await rpc('next_volume',{p_diary:cur.d.id,p_offset:TEST&&cur.d.test?TOFF:0});go(r.code)}

/* ---------- write ---------- */
function startWriting(){if(!isHere(cur.d)){enterPlace();return}loadFxNote().catch(()=>{});swap('paper',drawWriting)}
function drawWriting(){
  const c=cur,{code,pages,d}=cur;cur.writing=true;app.classList.remove('fit');
  let day=bymd(d),tday;let today=dayOf(d,pages,bymd(d));tday=today;const key='draft-'+code;let wx=ls.get('wx-'+code+'-'+ymd(),'');
  app.innerHTML=`<div class="nav"><button class="nbtn l" id="wc" aria-label="とじる">${IC.close}</button><span class="t">${today}ページ目</span><button class="send" id="ws">届ける</button></div>
   <div class="page paper wpaper"><div class="ph"><span class="pd">${esc(jd(bymd(d)))}</span><span class="wx" role="group" aria-label="今日の天気">${Object.entries(WX).map(([k,v])=>`<button type="button" data-wx="${k}" aria-pressed="${wx===k}" aria-label="${v[0]}">${v[1]}</button>`).join('')}</span><span class="sp"></span><span id="cnt" style="font-weight:400;color:var(--sub)"></span></div>
    <label class="ptopic"><input type="checkbox" id="ut" ${d.mode==='random'&&today===1?'checked':''}><span class="tp">お題：${esc(topicFor(code,today))}</span></label>
    ${TEST&&d.test?`<div class="tsel">テスト<select id="asw">${(d.members||[]).map(id=>`<option value="${esc(id)}" ${id===(holderOf(d,pages[pages.length-1])||me)?'selected':''}>${esc(nameOf(id,d))}${id===me?'（あなた）':''}として書く</option>`).join('')}</select></div>`:''}<textarea class="ta" id="ta" maxlength="${LIMIT*2}" placeholder="今日のことを書いてください" aria-label="今日のページ"></textarea><div class="phx" id="phx"></div></div>
   <div class="phb" id="phb"></div>`;
  snapPaper(app);  const ta=$('#ta');ta.value=ls.get(key,'');
  cur.ph=cur.ph&&cur.ph.code===code?cur.ph:{code,back:null};
  // 写真のボタンは紙の外に置く（紙の上だと罫線と重なって読みにくい）。つけた写真だけ紙の上に見せる
  let noPh=false;const drawPh=()=>{const x=$('#phx'),y=$('#phb');if(!x||!y)return;const ph=cur.ph;
    if(d.mode==='random'||noPh){cur.ph.back=null;x.innerHTML='';y.innerHTML=`<p class="empty">${noPh?'このノート':'知らない人とのノート'}には、写真はつけられません。</p>`;return}
    x.innerHTML=ph.back?duo({back:ph.back},b=>URL.createObjectURL(b)):'';
    y.innerHTML=ph.back?'<button type="button" class="btn sub" id="ph1">撮り直す</button><button type="button" class="btn sub" id="ph0">写真を外す</button>':`<button type="button" class="btn sub" id="ph1">${IC.cam}写真をつける</button>`;
    $('#ph1').onclick=async()=>{try{const f=await shoot('environment');if(!f)return;cur.ph.back=await shrink(f);drawPh()}catch(e){tell(String(e))}};
    $('#ph0')&&($('#ph0').onclick=()=>{cur.ph={code,back:null};drawPh()});};
  drawPh();if(d.mode!=='random')rpc('photo_ok',{p_diary:d.id}).then(ok=>{if(ok===false&&cur.d===d){noPh=true;drawPh()}},()=>{});
  $('#phb').after(care(ta));
  // 1画面に収まる行数にする（6〜15行）
  {const c=$('.wpaper'),y=$('#phb'),g=28,safe=parseFloat(getComputedStyle(app).paddingBottom)||0;const over=c.getBoundingClientRect().bottom+scrollY+y.offsetHeight+24+safe-innerHeight;const n=Math.max(6,Math.min(15,Math.floor((ta.offsetHeight-over)/g)));ta.style.minHeight=ta.style.height=n*g+'px'}
  const upd=()=>{const cp=[...ta.value];if(cp.length>LIMIT)ta.value=cp.slice(0,LIMIT).join('');$('#cnt').textContent=`${Math.min(cp.length,LIMIT)}/${LIMIT}`;ls.set(key,ta.value)};upd();ta.addEventListener('input',upd);ta.focus();
  app.querySelectorAll('[data-wx]').forEach(b=>b.onclick=()=>{wx=wx===b.dataset.wx?'':b.dataset.wx;ls.set('wx-'+code+'-'+ymd(),wx);app.querySelectorAll('[data-wx]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.wx===wx))});
  $('#wc').onclick=()=>{cur.writing=false;swap('paper',drawDiary)};
  // 書いている途中で0時をすぎたら、紙の日づけ・何ページ目か・お題を今に合わせる。使うと決めたお題は変えない（2026-12-24 総点検76）
  const over=()=>!(TEST&&d.test)&&!!startOf(d,pages)&&dayOf(d,pages,bymd(d))>totalOf(d,pages);let mv=null;
  const move=()=>mv||(mv=(async()=>{const r=await rpc('next_volume',{p_diary:d.id,p_offset:0});if(cur!==c||!c.writing||view!=='diary')return;ls.set(key,ta.value);carry={code:r.code,back:c.ph&&c.ph.back};c.writing=false;go(r.code)})().finally(()=>{mv=null}));
  let tried=false;const sync=()=>{if(over()){if(!tried){tried=true;move().catch(()=>{})}return}const n=bymd(d);if(n===day||!$('.wpaper'))return;day=n;today=dayOf(d,pages,n);$('.wpaper .pd').textContent=jd(n);app.querySelector('.nav .t').textContent=today+'ページ目';if(!$('#ut').checked){tday=today;$('.wpaper .tp').textContent='お題：'+topicFor(code,today)}};
  clearInterval(window._wrI);window._wrI=setInterval(()=>{if(view==='diary'&&cur===c&&c.writing)sync();else clearInterval(window._wrI)},2000);
  const send=async e=>{
    if(over()){guard(move,e?.currentTarget);return}
    sync();const text=ta.value.trim();if(!text)return tell('なにか書いてから届けましょう');
    if(!await ask(`<b>この日記を届けますか？</b>${d.mode==='random'?'相手':'このノートの人'}にだけ${d.delivery==='slow'?'、8時間後に':'、すぐに'}届きます。届けた日記は書き直せません。`,'届ける'))return;
    guard(async()=>{
      // 送っている途中で別のノートへ移っても、書いたノートに届ける（2026-12-24 総点検74）
      const T=TEST&&d.test,as=T?($('#asw')?.value||null):null,tp=$('#ut')?.checked?topicFor(code,tday):null,body=[...text].slice(0,LIMIT).join('').trim();
      let photo=null;if(c.ph&&c.ph.back){tell('写真を送っています',{wait:1});photo=await upload(`pages/${d.id}/${me}`,c.ph.back)}
      await sure('pg:'+d.id,()=>say('write_page',{p_diary:d.id,p_body:body,p_weather:wx||null,p_topic:tp,p_photo:photo,p_tz:myTz||null,p_cc:myCc||null,p_as:as,p_offset:TEST?TOFF:0}),
        async()=>{const r=await loadDiary(code),l=r&&r.pages[r.pages.length-1];return !!l&&l.author===(as||me)&&l.n>(pages.length?pages[pages.length-1].n:0)&&l.text===body});
      if(cur!==c||!c.writing||view!=='diary'){ls.set(key,'');c.ph=null;if(view==='diary'&&cur.reload&&cur.code===code)cur.reload();else if(view==='shelf')refreshInfo().then(drawShelf).catch(()=>{});return}
      ls.set(key,'');cur.ph=null;app.classList.add('sent');
      // 演出の幕がかかっているあいだに、下の画面を新しいページにしておく（幕が上がったとき、書く画面に戻って見えないように）
      let under=null;const next=()=>under||(cur.writing=false,cur.pi=null,under=cur.reload());
      await noteFx(text,{d:cur.d,writer:as||me,pages:cur.pages,under:next});await next();
    },e?.currentTarget);
  };
  $('#ws').onclick=send;
}


/* ---------- 演出 ---------- */
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function fxLayer(html,cls){const d=document.createElement('div');d.className='fx '+cls;d.innerHTML=html;document.body.appendChild(d);return d}
let fx3d=null;const loadFx3d=()=>fx3d||(fx3d=import('./fx3d.js?v=1798096674').catch(e=>{fx3d=null;throw e}));
async function sealFx(text,o={}){if(RM)return;
  try{const M=await Promise.race([loadFx3d(),wait(2500).then(()=>{throw 'slow'})]);return await sealFx3d(M,text,o)}catch(e){console.warn('fx3d',e)}
  if(o.card)o.card.style.visibility='hidden';
  return sealFxCss(text)}
// 画面の便せんの書体と改行位置を、そのまま3Dの紙に写す
function letterFonts(card){if(!card)return null;const ta=card.querySelector('textarea'),dt=card.querySelector('.tdd');if(!ta)return null;
  const f=e=>{const c=getComputedStyle(e);return {font:`${c.fontStyle} ${c.fontWeight} ${c.fontSize} ${c.fontFamily}`,ls:c.letterSpacing==='normal'?'0px':c.letterSpacing}};
  const c=getComputedStyle(ta),m=document.createElement('div');
  Object.assign(m.style,{position:'fixed',left:'-9999px',top:'0',width:ta.clientWidth+'px',font:c.font,letterSpacing:c.letterSpacing,lineHeight:c.lineHeight,whiteSpace:'pre-wrap',wordBreak:c.wordBreak,overflowWrap:c.overflowWrap,lineBreak:c.lineBreak,fontFeatureSettings:c.fontFeatureSettings,textAlign:'left',padding:'0',border:'0'});
  const chs=[...ta.value];m.innerHTML=chs.map(ch=>ch==='\n'?'<br>':`<span>${esc(ch)}</span>`).join('');document.body.appendChild(m);
  const lines=[];let cur='',top=null;let k=0;
  for(const ch of chs){if(ch==='\n'){lines.push(cur);cur='';top=null;continue}const sp=m.querySelectorAll('span')[k++];const t=sp.offsetTop;if(top!==null&&t>top+2){lines.push(cur);cur=''}top=t;cur+=ch}
  lines.push(cur);m.remove();return {date:dt?f(dt):null,body:f(ta),lines}}
async function sealFx3d(M,text,o={}){
  // 2026-12-21 ユーザー決定: 封筒は赤をやめクリーム色の紙。閉じ口に先にロウを垂らしておき、長押しでスタンプを押して封をして送る
  const W=innerWidth,H=innerHeight,n=new Date(),rc=o.card&&o.card.getBoundingClientRect();const LW=rc?rc.width:Math.min(W*.68,280);
  const d=fxLayer(`<div class="lmv"><div class="stg3"></div><div class="wxb3"><img class="wxm" src="mark.png" alt=""><img class="wx2" src="wax-a.webp" alt=""><div class="stp2"><img src="stamp-g2.webp" alt=""></div><div class="wnd"><b></b>${Array.from({length:14},(_,k)=>`<i style="--a:${k*360/14+(k%2)*9}deg;--l:${22+(k%3)*12}px"></i>`).join('')}</div><div class="stm">${Array.from({length:9},(_,k)=>`<i style="--a:${k*40+12}deg;--dl:${(k%3)*.35+k*.05}s"></i>`).join('')}</div></div></div>
   <p class="lhint">手紙は届けました。長押しで、スタンプを押す</p>
   <p class="fxt"><b>封をしました</b><span>20時に、いっせいにひらきます</span></p>`,'fxseal fx3'+(rc?' inpl':''));
  const stg=d.querySelector('.stg3'),mv=d.querySelector('.lmv'),hint=d.querySelector('.lhint');let S;
  try{S=M.makeLetterScene(stg,{w:W,h:H,LW,LH:rc?rc.height:0,cx:rc?rc.left+rc.width/2-W/2:0,cy:rc?rc.top+rc.height/2-H/2:0,inplace:!!rc,fonts:rc?letterFonts(o.card):null,text:text.slice(0,200),dateLabel:o.date||`${n.getMonth()+1}月${n.getDate()}日`})}catch(e){d.remove();throw e}
  const wb=d.querySelector('.wxb3');wb.style.left=(W/2+S.tip.x)+'px';wb.style.top=(H/2+S.tip.y)+'px';
  const sp=d.querySelector('.stp2'),f=k=>{sp.style.setProperty('--fx',k%6);sp.style.setProperty('--fy',(k/6)|0)};f(0);
  let fr=0,gen=0;const play=(b,ms)=>new Promise(r=>{const a=fr,t0=performance.now(),g=++gen;const st=()=>{if(g!==gen)return r();const u=Math.min(1,(performance.now()-t0)/ms);fr=Math.round(a+(b-a)*u);f(fr);u<1?requestAnimationFrame(st):r()};requestAnimationFrame(st)});
  d.classList.add('on');if(rc)requestAnimationFrame(()=>{o.card.style.visibility='hidden'});await S.run();d.classList.add('drip');await wait(380);
  // 長押し：押すとスタンプが下り、ろうに当たったら押している間ぐっと沈む。途中で離すと持ち上がってやり直し
  d.classList.add('stmp','ask');
  await new Promise(res=>{let hold=false,hit=false,raf=0,t1=0,done=false;const HOLD=900;
    const sink=now=>{if(!hold||done)return;const p=Math.min(1,(now-t1)/HOLD);d.style.setProperty('--p',p);
      if(p>=1){fin();return}raf=requestAnimationFrame(sink)};
    const down=async e=>{if(done||hold)return;e.preventDefault();hold=true;hint.classList.add('off');d.style.setProperty('--p',0);
      await play(29,Math.max(140,(29-fr)*14));if(!hold||done)return;
      hit=true;d.classList.add('hit');try{hap(2)}catch(_){}sfxPatan();t1=performance.now();raf=requestAnimationFrame(sink)};
    const up=async()=>{if(done||!hold)return;hold=false;cancelAnimationFrame(raf);d.style.setProperty('--p',0);
      if(hit){hit=false;d.classList.remove('hit')}hint.classList.remove('off');await play(0,260)};
    d.onpointerdown=down;d.onpointerup=up;d.onpointercancel=up;d.onpointerleave=up;d.oncontextmenu=e=>e.preventDefault();
    // 長押しができない人のために（2026-12-24 点検43）：キーボードのEnter・スペース、または少しあとに出る「スタンプを押す」ボタンでも進める
    const fin=()=>{if(done)return;done=true;cancelAnimationFrame(raf);d.style.setProperty('--p',1);sk.remove();removeEventListener('keydown',kd);res()};
    const kd=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();fin()}};addEventListener('keydown',kd);
    const sk=document.createElement('button');sk.type='button';sk.textContent='スタンプを押す';sk.setAttribute('style','position:fixed;left:50%;bottom:calc(28px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:9999;background:rgba(255,255,255,.14);color:#fff;border:0;border-radius:999px;padding:10px 18px;font-size:15px;opacity:0;transition:opacity .4s');
    sk.onclick=fin;d.appendChild(sk);setTimeout(()=>{if(!done)sk.style.opacity='1'},3500)});
  d.onpointerdown=d.onpointerup=d.onpointercancel=d.onpointerleave=null;
  try{hap(3)}catch(_){}d.classList.remove('ask');d.classList.add('sealed');await play(0,380);d.classList.add('lift');await wait(380);
  // 封をした手紙を、上へ送り出す
  d.classList.add('send');await wait(620);d.classList.add('done');await wait(1300);d.classList.add('out');await wait(260);o.under&&o.under();await wait(260);S.dispose();d.remove()}
async function sealFxCss(text){
  const LW=Math.min(innerWidth*.7,260),LH=Math.round(LW*1.32),h=LH/3,t=esc(text.slice(0,200));
  const tx=o=>`<div class="tx" style="top:${-o}px;height:${LH}px"><span class="dt">${new Date().getMonth()+1}月${new Date().getDate()}日</span><p>${t}</p></div>`;
  const d=fxLayer(`<div class="stg" style="--w:${LW}px;--h:${LH}px;--ph:${h}px">
   <div class="ev"><div class="eb"></div><div class="lt"><div class="pn p2"><div class="fa">${tx(h)}</div></div><div class="pn p3"><div class="fa">${tx(2*h)}</div><i class="bf"></i></div><div class="pn p1"><div class="fa">${tx(0)}</div><i class="bf"></i></div></div><div class="ef"></div><div class="fl"><i></i></div>
    <div class="wxb"><img class="wx2" src="wax-a.webp" alt=""><div class="stp2"><img src="stamp-g2.webp" alt=""></div><i class="fxs"></i><i class="fxs"></i><i class="fxs"></i></div></div></div>
   <p class="fxt"><b>封をしました</b><span>20時に、いっせいにひらきます</span></p>`,'fxseal');
  const sp=d.querySelector('.stp2'),f=k=>{sp.style.setProperty('--fx',k%6);sp.style.setProperty('--fy',(k/6)|0)};f(0);
  const play=(a,b,ms)=>new Promise(r=>{const t0=performance.now();const st=()=>{const u=Math.min(1,(performance.now()-t0)/ms);f(Math.round(a+(b-a)*u));u<1?requestAnimationFrame(st):r()};requestAnimationFrame(st)});
  await wait(30);d.classList.add('on');await wait(600);d.classList.add('f3');await wait(480);d.classList.add('f1');await wait(520);
  d.classList.add('env');await wait(560);d.classList.add('ins');await wait(450);d.classList.add('cls');await wait(560);
  d.classList.add('stmp');await play(0,29,420);d.classList.add('hit');try{hap(2)}catch(e){}await wait(420);
  await play(29,0,380);d.classList.add('done');await wait(1300);d.classList.add('out');await wait(520);d.remove()}
async function sendFx(text){if(RM)return;
  const d=fxLayer(`<div class="fxc"><div class="fxp"><p>${esc(text.slice(0,120))}</p><i class="ink"></i></div></div><p class="fxt"><b>届けました</b><span>次の人の番です</span></p>`,'fxsend');
  await wait(30);d.classList.add('on');await wait(2350);d.classList.add('out');await wait(480);d.remove()}
// ノートを書き終えたとき：書く画面の紙がそのままノートになり、しおりを挟んで閉じ、輪の印を押して次の人へ（2026-12-21 ユーザー決定 C）
// 小さな効果音（iPhoneは最初のタップで音を使えるようにしておく）
let FXA=null;const fxAudio=()=>{try{if(!FXA){FXA=new (window.AudioContext||window.webkitAudioContext)();const b=FXA.createBuffer(1,1,22050),s=FXA.createBufferSource();s.buffer=b;s.connect(FXA.destination);s.start(0)}if(FXA.state==='suspended')FXA.resume();}catch(e){}return FXA};
addEventListener('pointerdown',()=>{if(!FXA)fxAudio()},{once:true,capture:true});
function sfxPatan(){if(!sndOn())return;const A=fxAudio();if(!A||A.state!=='running')return;const t=A.currentTime;
  const o=A.createOscillator(),g=A.createGain();o.type='sine';o.frequency.setValueAtTime(140,t);o.frequency.exponentialRampToValueAtTime(55,t+.12);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.5,t+.006);g.gain.exponentialRampToValueAtTime(.0001,t+.18);o.connect(g).connect(A.destination);o.start(t);o.stop(t+.2);
  const n=A.createBuffer(1,A.sampleRate*.09,A.sampleRate),d=n.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/d.length,3);const s=A.createBufferSource();s.buffer=n;const lp=A.createBiquadFilter();lp.type='lowpass';lp.frequency.value=1400;const g2=A.createGain();g2.gain.value=.32;s.connect(lp).connect(g2).connect(A.destination);s.start(t)}
let fxn=null;const loadFxNote=()=>fxn||(fxn=import('./fxnote.js?v=1798096674').catch(e=>{fxn=null;throw e}));
async function noteFx(text,o={}){if(RM)return;const card=$('.wpaper');
  try{if(!card)throw 'nocard';const M=await Promise.race([loadFxNote(),wait(2500).then(()=>{throw 'slow'})]);return await noteFx3d(M,card,text,o)}catch(e){console.warn('fxnote',e)}
  return sendFx(text)}
// 3Dの紙に貼る絵の細かさ（2026-12-24）：3倍の画面では3倍で描く
const TXS=Math.min(3,Math.max(2,devicePixelRatio||1));
function notePageCanvas(M,card,{gutter='left',head=null,lines=null,font=null}={}){
  const r=card.getBoundingClientRect(),S=TXS,c=document.createElement('canvas');c.width=Math.round(r.width*S);c.height=Math.round(r.height*S);const x=c.getContext('2d');
  const cs=getComputedStyle(card),g=parseFloat(cs.getPropertyValue('--g'))||28,rb=parseFloat(card.style.getPropertyValue('--rb'))||RB||24;
  M.drawPaper(c,x,{g,rb,rt:g*3,scale:S,gutter});x.save();x.scale(S,S);
  const pl=gutter==='left'?42:14,fam=getComputedStyle(document.body).fontFamily;
  const hd=card.querySelector('.ph');const hy=hd?hd.offsetTop+hd.offsetHeight:g*3;
  x.fillStyle='#2a2238';x.fillRect(pl,hy-2,r.width-pl-14,2);
  x.textBaseline='alphabetic';
  if(head){x.fillStyle='#7d1e2b';x.font=`700 14px ${fam}`;x.fillText(head,pl,hy-g/2+2)}
  const tp=card.querySelector('.ptopic .tp');
  if(!head&&hd){const pd=card.querySelector('.pd');if(pd){const q=pd.getBoundingClientRect();x.fillStyle='#7d1e2b';x.font=`700 14px ${fam}`;x.fillText(pd.textContent,q.left-r.left,q.top-r.top+q.height*.72)}
    if(tp){const q=tp.getBoundingClientRect();x.fillStyle='#7a6a58';x.font=`400 13px ${fam}`;x.fillText(tp.textContent,q.left-r.left,q.top-r.top+q.height*.75)}}
  if(lines){const ta=card.querySelector('textarea');const top=ta?ta.getBoundingClientRect().top-r.top:hy+g*(head?0:2);
    x.fillStyle='#2a2238';x.font=font||`500 15px ${fam}`;const max=Math.floor((r.height-top)/g);
    lines.slice(0,max).forEach((l,i)=>x.fillText(l,pl,top+i*g+rb-3));}
  const im=card.querySelector('#phx img');if(im&&im.complete&&imgSafe(im)){const q=im.getBoundingClientRect();try{x.drawImage(im,q.left-r.left,q.top-r.top,q.width,q.height)}catch(e){}}
  x.restore();return c}
// 3D の本は左のページまで写る。画面の紙と入れかわる瞬間は紙の形に切りぬき、本が離れる（近づく）につれて広げる（しぼる）。t は動きの時刻
function pageClip(cv,r,W,H,rad,t){const u=Math.min(1,Math.max(0,(t-30)/260)),k=1-u*u*(3-2*u);cv.style.clipPath=k?`inset(${r.top*k}px ${(W-r.right)*k}px ${(H-r.bottom)*k}px ${r.left*k}px round ${rad*k}px)`:''}
async function noteFx3d(M,card,text,o){
  const W=innerWidth,H=innerHeight,r=card.getBoundingClientRect(),d=o.d;
  const F=letterFonts(card);const lines=F?F.lines:[text];
  const right=notePageCanvas(M,card,{lines,font:F&&F.body?F.body.font:null});
  // 左のページ：前に書いた人の日記（読めるものだけ）
  const op=ls.get('opened-'+(cur&&cur.code),{});const prev=(o.pages||[]).filter(p=>p.author!==o.writer&&!p.hidden&&(p.author===me||op[p.n]||cur.admin)).slice(-1)[0];
  const lc=document.createElement('canvas');lc.width=right.width;lc.height=right.height;const lx=lc.getContext('2d');M.drawPaper(lc,lx,{g:parseFloat(getComputedStyle(card).getPropertyValue('--g'))||28,rb:RB||24,rt:84,scale:TXS,gutter:'right'});
  if(prev){lx.save();lx.scale(TXS,TXS);const fam=getComputedStyle(document.body).fontFamily;lx.fillStyle='#2a2238';lx.fillRect(14,82,r.width-56,2);lx.fillStyle='#7d1e2b';lx.font=`700 14px ${fam}`;lx.fillText(nameOf(prev.author,d),14,66);
    lx.fillStyle='#2a2238';lx.font=(F&&F.body?F.body.font:`500 15px ${fam}`);const mw=r.width-56;const out=[];for(const para of String(prev.text||'').split('\n')){let l='';for(const ch of [...para]){if(lx.measureText(l+ch).width>mw&&l){out.push(l);l=ch}else l+=ch}out.push(l)}
    out.slice(0,Math.floor((r.height-84)/28)).forEach((l,i)=>lx.fillText(l,14,84+i*28+(RB||24)-3));lx.restore()}
  const next=holderOf(d,{author:o.writer})||o.writer;const mem=(d.members||[]).slice(0,6);
  const f=fxLayer(`<div class="stg3"></div><div class="nfa">${mem.map(id=>`<span class="nfv${id===o.writer?' on':''}" data-id="${esc(id)}">${av(id,d)}<small>${esc(id===me?'あなた':nameOf(id,d))}</small></span>`).join('')}</div>
    <p class="fxt"><b>${esc(next===me?'あなた':nameOf(next,d)+'さん')}に渡しました</b><span>次は、${esc(next===me?'あなた':nameOf(next,d)+'さん')}の番です</span></p>`,'fxnote fx3');
  const tv=f.querySelector(`.nfv[data-id="${CSS.escape(next)}"]`);let target=null;if(tv){const q=tv.getBoundingClientRect();target={x:q.left+q.width/2,y:q.top+q.height/2-8}}
  let S;try{S=M.makeNoteScene(f.querySelector('.stg3'),{w:W,h:H,rect:r,right,left:lc,target})}catch(e){f.remove();throw e}
  const wv=f.querySelector(`.nfv[data-id="${CSS.escape(o.writer)}"]`);let hit=false;
  await Promise.race([S.ready,wait(500)]);S.stateAt(0);card.style.visibility='hidden';
  f.classList.add('on');const rad=parseFloat(getComputedStyle(card).borderTopRightRadius)||0;pageClip(S.canvas,r,W,H,rad,0);await wait(40); // 3Dの1枚目が画面に出てから動きはじめる
  await S.run(t=>{pageClip(S.canvas,r,W,H,rad,t);{const A=Math.min(1,Math.max(0,t/300));f.style.background=`radial-gradient(120% 70% at 50% 40%,rgba(52,38,30,${A}),rgba(10,9,9,${A}) 62%)`}f.style.setProperty('--ua',Math.min(1,Math.max(0,(t-700)/400)));if(t>740&&!hit){hit=true;try{sfxPatan()}catch(e){}}});
  // 閉じた本がそのまま、光の筋を引いて次の人のアイコンへ一気に飛ぶ
  const bx=S.bookBox(),cv=S.canvas;
  if(target){const cx=bx.x+bx.w/2,cy=bx.y+bx.h/2,dx=target.x-cx,dy=target.y-cy,L=Math.hypot(dx,dy);
    const st=document.createElement('i');st.className='streak';Object.assign(st.style,{left:cx+'px',top:cy+'px',width:L+'px',transform:`rotate(${Math.atan2(dy,dx)}rad)`});f.appendChild(st);
    cv.style.transformOrigin=`${cx}px ${cy}px`;cv.classList.add('fly');await wait(20);st.classList.add('go');
    cv.style.transition='transform .52s cubic-bezier(.7,0,.25,1),opacity .16s .4s';cv.style.transform=`translate(${dx}px,${dy}px) scale(.1) rotate(10deg)`;cv.style.opacity='0'}
  await wait(500);if(tv){wv&&wv.classList.remove('on');tv.classList.add('on','got')}f.classList.add('done');
  if(o.under)await Promise.all([wait(850),Promise.race([o.under(),wait(4000)])]);else await wait(850);f.classList.add('out');await wait(380);S.dispose();f.remove();card.style.visibility=''}
// 届いたノートをひらく（2026-12-21）：書き終えたときの逆。黒い本が届いて、横たわり、ひらいて、しおりが上がり、ページに近づく
// よその場所の写真をそのまま描くと、canvas が「汚れて」3D のページが真っ黒になる（iPhoneで確認）。描いてよい写真か先に確かめる
function imgSafe(im){try{const c=document.createElement('canvas');c.width=c.height=1;const x=c.getContext('2d');x.drawImage(im,0,0,1,1);x.getImageData(0,0,1,1);return true}catch(e){return false}}
// 写真は crossOrigin で読み直して描く（Supabase の写真は CORS で読める）。読めなければ灰色の丸
const corsImg=src=>new Promise(res=>{const i=new Image();i.crossOrigin='anonymous';i.onload=()=>res(i);i.onerror=()=>res(null);i.src=src;setTimeout(()=>res(null),1200)});
async function paintCard(M,card,gutter){
  const alt=new Map();await Promise.all([...card.querySelectorAll('img.av')].filter(a=>a.complete&&!imgSafe(a)).map(async a=>{const i=await corsImg(a.currentSrc||a.src);if(i&&imgSafe(i))alt.set(a,i)}));
  // 長いページは3倍だとiPhoneの絵の大きさの上限に近づくので、1200万画素までに収める
  const r=card.getBoundingClientRect(),S=Math.max(1,Math.min(TXS,Math.sqrt(12e6/Math.max(1,r.width*r.height)))),c=document.createElement('canvas');c.width=Math.round(r.width*S);c.height=Math.round(r.height*S);c._s=S;const x=c.getContext('2d');
  const cs=getComputedStyle(card),g=parseFloat(cs.getPropertyValue('--g'))||28,rt=parseFloat(cs.getPropertyValue('--rt'))||10;
  M.drawPaper(c,x,{g,rb:RB||24,rt,scale:S,gutter});x.save();x.scale(S,S);
  card.querySelectorAll('.av').forEach(a=>{const q=a.getBoundingClientRect(),cx=q.left-r.left+q.width/2,cy=q.top-r.top+q.height/2,rr=q.width/2;x.save();x.beginPath();x.arc(cx,cy,rr,0,7);x.clip();
    if(a.tagName==='IMG'&&a.complete){const im=alt.get(a)||(imgSafe(a)?a:null);if(im)try{x.drawImage(im,cx-rr,cy-rr,rr*2,rr*2)}catch(e){}else{x.fillStyle='#5a5560';x.fillRect(cx-rr,cy-rr,rr*2,rr*2)}}else{const st=getComputedStyle(a);x.fillStyle=st.backgroundColor;x.fillRect(cx-rr,cy-rr,rr*2,rr*2);x.fillStyle=st.color;x.font=`${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;x.textAlign='center';x.textBaseline='middle';x.fillText(a.textContent||'',cx,cy+1)}x.restore()});
  x.textAlign='left';x.textBaseline='middle';
  const tw=document.createTreeWalker(card,NodeFilter.SHOW_TEXT);const rg=document.createRange();let nd;
  while(nd=tw.nextNode()){const pe=nd.parentElement;if(!pe||pe.closest('.av')||!nd.nodeValue.trim())continue;const st=getComputedStyle(pe);if(st.visibility==='hidden'||st.display==='none')continue;
    const clip=pe.closest('.ptx')?.getBoundingClientRect();x.font=`${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;x.fillStyle=st.color;const v=nd.nodeValue;
    for(let i=0;i<v.length;i++){if(v[i]===' '||v[i]==='\n')continue;rg.setStart(nd,i);rg.setEnd(nd,i+1);const q=rg.getClientRects()[0];if(!q||!q.width)continue;if(clip&&q.bottom>clip.bottom+1)continue;x.fillText(v[i],q.left-r.left,q.top-r.top+q.height/2+.5)}}
  x.restore();return c}
async function openNoteFx(n,from,d,covered){
  const card=$('#vw .paper');if(RM||!card)return;
  let M;try{M=await Promise.race([loadFxNote(),wait(2500).then(()=>{throw 0})])}catch(e){return}
  const W=innerWidth,H=innerHeight;let r=card.getBoundingClientRect();
  // 本の形は思い出の本と同じ縦横（約1:1.48）。読む画面が縦に長いときは、上の部分だけを本のページにする
  // ページは上から書かれて見えるように：新しい日記まで紙の上の部分に入るなら一番上へ、入らなければ新しい日記が上に来るようにスクロールしてから、見えている部分を本のページにする
  const vw=$('#vw'),en=card.querySelector(`.ent[data-en="${n}"]`);
  if(vw){const c0=card.getBoundingClientRect(),v0=vw.getBoundingClientRect(),cap=Math.min(v0.height,c0.width*1.6);
    if(!en||en.getBoundingClientRect().bottom-c0.top<=cap)vw.scrollTop=0;else vw.scrollTop+=en.getBoundingClientRect().top-v0.top-12}
  r=card.getBoundingClientRect();
  const vb=(vw||card).getBoundingClientRect(),vt=Math.max(r.top,vb.top),vbt=Math.min(r.bottom,vb.bottom);
  const full=await paintCard(M,card,'left'),rh=Math.max(40,Math.min(vbt-vt,r.width*1.6)),rr={left:r.left,top:vt,width:r.width,height:rh,right:r.right,bottom:vt+rh};
  const right=document.createElement('canvas');right.width=full.width;right.height=Math.round(rh*full._s);right.getContext('2d').drawImage(full,0,-Math.round((vt-r.top)*full._s));
  const lc=document.createElement('canvas');lc.width=right.width;lc.height=right.height;M.drawPaper(lc,lc.getContext('2d'),{g:28,rb:RB||24,rt:10,scale:full._s,gutter:'right'});
  const nm=from?(from===me?'あなた':nameOf(from,d)+'さん'):'';
  const f=fxLayer(`<div class="stg3"></div><p class="fxt fxtop">${nm?`<b>${esc(nm)}から届きました</b>`:''}</p>`,'fxnote fxopen');
  let S;try{S=M.makeNoteScene(f.querySelector('.stg3'),{w:W,h:H,rect:rr,right,left:lc,shine:false})}catch(e){f.remove();return}
  f.style.background='radial-gradient(120% 70% at 50% 40%,#34261e,#0a0909 62%)';S.canvas.style.opacity='0';fade(f,0,1,{duration:320}).finished.catch(()=>{}).then(()=>{card.style.visibility='hidden';covered&&covered()});
  S.stateAt(S.END);const bx=S.bookBox(),cv=S.canvas;cv.style.transformOrigin=`${bx.x+bx.w/2}px ${bx.y+bx.h/2}px`;
  cv.style.transition='none';cv.style.transform=`translate(0,${-(bx.y+bx.h)}px) scale(.25) rotate(-12deg)`;
  await Promise.race([S.ready,wait(600)]);S.stateAt(S.END); // 表紙の輪が読みこまれてから見せる
  // 本が手前にそっと置かれる（下からすべりこんで止まる。はねたり光ったりはしない）
  cv.style.transition='none';cv.style.transform=`translate(0,${H-bx.y+20}px)`;
  await wait(30);f.classList.add('done');cv.style.transition='transform .6s cubic-bezier(.2,.7,.25,1),opacity .2s';cv.style.opacity='1';cv.style.transform='none';
  await wait(560);try{sfxPatan()}catch(e){}
  await wait(220);cv.style.transition='none';
  // 書き終えたときの動きを逆に再生：本がひらき、相手のページへだんだん近づいて、そのまま読む画面に戻る
  const T0=performance.now(),END=S.END,P1=END-380,DV=900,rad=parseFloat(getComputedStyle(vw||card).borderTopRightRadius)||0;
  await new Promise(res=>{const tick=()=>{const t=performance.now()-T0;let tt;
    if(t<P1)tt=END-t;else{const u=Math.min(1,(t-P1)/DV);tt=380*(1-(u<.5?2*u*u:1-Math.pow(-2*u+2,2)/2))}
    S.stateAt(tt);pageClip(cv,rr,W,H,rad,tt);
    if(tt<300)f.classList.remove('done');
    if(tt<260){const A=Math.max(0,tt-10)/250;f.style.background=`radial-gradient(120% 70% at 50% 40%,rgba(52,38,30,${A}),rgba(10,9,9,${A}) 62%)`}
    tt>0?requestAnimationFrame(tick):res()};requestAnimationFrame(tick)});
  card.style.visibility='';f.style.transition='opacity .35s';f.style.opacity='0';await wait(360);f.remove();S.dispose();
}
window.DuariFx={sealFx:(t,o)=>sealFx(t,o),sendFx:t=>sendFx(t)};
async function openBook(btn,items,label,md,fin){
  if(btn._op)return;btn._op=1;await sign(items.map(x=>x.photo).filter(Boolean));btn._op=0;if(!btn.isConnected)return; // 写真は、ひらく本の分だけ用意する
  const img=btn.querySelector('img'),r=img.getBoundingClientRect(),m=+btn.dataset.k.split('-')[1];
  const L=[...items].sort((a,b)=>String(a.day)<String(b.day)?-1:1);const n=L.length;
  let W=Math.min(innerWidth*.76,380),H=W/.744;if(H>innerHeight-210){H=innerHeight-210;W=H*.744}
  const X0=(innerWidth-W)/2,X=Math.min(innerWidth-W-14,X0+W*.42),Y=Math.max(70,(innerHeight-H)/2-24);
  const wd='日月火水木金土';const dl=x=>{const [yy,mm,dd]=String(x.day).split('-');const t=new Date(+yy,+mm-1,+dd);return `${+mm}月${+dd}日<small>（${wd[t.getDay()]}）</small>`};
  const leaves=[`<div class="lf cv" style="z-index:${n+2}"><div class="fr"><img src="bookf-${m}.webp" alt=""></div><div class="bk2"></div></div>`]
    .concat(L.map((x,k)=>`<div class="lf" style="z-index:${n+1-k}"><div class="fr pgx"><div class="ph">${dl(x)}</div>${x.photo&&src(x.photo)?`<img class="pi" src="${esc(src(x.photo))}" alt="">`:''}<p>${esc(x.body)}</p><span class="pn">${k+1}</span></div><div class="bk2 pb"></div></div>`)).join('');
  const T0=`translate(${r.left-X0}px,${r.top-Y}px) scale(${r.width/W},${r.height/H})`;
  const d=fxLayer(`<div class="fly" style="left:${X0}px;top:${Y}px;width:${W}px;height:${H}px;transform:${T0}"><img class="fa" src="${esc(img.getAttribute('src'))}" alt=""><img class="fb" src="bookf-${m}.webp" alt=""></div>
    <div class="rd" style="left:${X0}px;top:${Y}px;width:${W}px;height:${H}px"><div class="lf end"><div class="fr pgx"><div class="ph">${esc(label)}</div><p class="fin">おしまい。<br>${n}${fin||'ページ書きました。'}</p></div></div>${leaves}</div>
    <div class="rdi" style="top:${Y+H+18}px"><b id="rdN"></b><span>左右にめくる</span></div><button class="bkx bkm" aria-label="このページのそのほかの操作" hidden>${IC.more}</button><button class="bkx" id="bkX" aria-label="閉じる">${IC.close}</button>`,'fxbook');
  img.style.visibility='hidden';const fly=d.querySelector('.fly'),rd=d.querySelector('.rd'),lf=[...rd.querySelectorAll('.lf:not(.end)')];
  let at=0,closing=false;const lab=()=>{d.querySelector('.bkm').hidden=at===0||at>n;const e=d.querySelector('#rdN');if(e)e.innerHTML=at===0?esc(label):at>n?'おしまい':`${at} / ${n}`};
  const turn=k=>{const e=lf[k];clearTimeout(e._t);e.style.zIndex=200+k;e.style.setProperty('--o',k);e.classList.add('turned')};
  const back=k=>{const e=lf[k];e.style.zIndex=400+k;e.classList.remove('turned');e._t=setTimeout(()=>{e.style.zIndex=n+2-k},720)};
  const next=()=>{if(at>n||closing)return;turn(at);at++;lab();try{hap(1)}catch(e){}};
  const prev=()=>{if(at<=0||closing)return;at--;back(at);lab();try{hap(1)}catch(e){}};
  const ap=$('#app');ap&&ap.classList.add('recede');await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));d.classList.add('dim','go');fly.style.transform='none';
  await wait(RM?0:560);d.classList.add('flat');rd.classList.add('slide');rd.style.transform=`translateX(${X-X0}px)`;lab();next();
  let sx=null;rd.onpointerdown=e=>{sx=e.clientX};rd.onpointercancel=()=>{sx=null}; /* 長い手紙を上下に動かしたとき */rd.onpointerup=e=>{if(sx==null)return;const dx=e.clientX-sx;sx=null;if(dx<-30)next();else if(dx>30)prev();else (e.clientX-X>W*.25?next:prev)()};
  const close=async()=>{if(closing)return;closing=true;d.classList.add('shut');if(at>0&&!RM){lf.forEach(e=>{clearTimeout(e._t);e.classList.remove('turned')});rd.style.transform='';await wait(330);lf.forEach((e,k)=>{e.style.zIndex=n+2-k});await wait(400)}lf.forEach((e,k)=>{e.classList.add('nt');e.classList.remove('turned');e.style.zIndex=n+2-k});rd.classList.remove('slide');rd.style.transform='';at=0;
    await wait(RM?0:60);d.classList.remove('flat');await wait(RM?0:120);const r2=img.getBoundingClientRect();d.classList.remove('go');fly.style.transform=`translate(${r2.left-X0}px,${r2.top-Y}px) scale(${r2.width/W},${r2.height/H})`;d.classList.remove('dim');ap&&ap.classList.remove('recede');await wait(RM?0:560);img.style.visibility='';d.remove()};
  // いま開いているページの手紙を、消す（自分）・管理人に知らせる（友だち）
  d.querySelector('.bkm').onclick=()=>{const x=L[at-1];if(x)sheet([fin?{label:'通報',go:()=>reportLetter(x.id)}:{label:'消す',red:true,go:()=>deleteLetter(x,async()=>{await close();if(view==='me')loadMems()})}])};
  d.querySelector('#bkX').onclick=close;d.onclick=e=>{if(e.target===d)close()};layer(d,close);
}
/* ---------- report ---------- */
const report=n=>askWhy('このページ','前後4ページずつの文も、管理人に届きます。',w=>rpc('report_page',{p_diary:cur.d.id,p_n:n,p_reason:w}));

/* ---------- ひとこと紹介（Bio）（2026-12-20）：知らない人とのノートで、相手がどんな人か分かるように ---------- */
const BIO_MAX=100;const bios={};
async function getBio(id,fresh){if(!id)return '';if(!fresh&&id in bios)return bios[id];try{bios[id]=(await rpc('get_bio',{p_user:id}))||''}catch(e){if(!(id in bios))bios[id]=''}return bios[id]}
function bioField(id,v,note=true){return `<textarea id="${id}" class="bio" maxlength="${BIO_MAX}" rows="3" placeholder="例：大学2年。朝の散歩と、古い映画が好きです。" aria-label="ひとこと紹介">${esc(v||'')}</textarea><div class="bioc"><span>${note?'本名・連絡先・住所は書かないでください。':''}</span><span id="${id}N">${[...(v||'')].length}/${BIO_MAX}</span></div>`}
function bindBio(id,on){const t=$('#'+id);if(!t)return;const n=$('#'+id+'N');const up=()=>{const L=t.value.split('\n');if(L.length>3)t.value=L.slice(0,3).join('\n')+' '+L.slice(3).join(' ');if(n)n.textContent=[...t.value].length+'/'+BIO_MAX};t.oninput=()=>{up();on&&on(t.value)};up()}
async function saveBio(v){const r=await say('save_bio',{p_bio:v||''});bios[me]=r||'';return bios[me]}
async function editBio(after){
  const v0=await getBio(me);let v=v0;
  const p=ask('<b>ひとこと紹介</b>友だちと、ノートの相手（知らない人とのノートも）に見えます。','保存する',{opts:bioField('bioE',v0),check:()=>{v=$('#bioE').value;return true}});bindBio('bioE');
  if(!await p)return;guardLite(async()=>{const r=await saveBio(v);hush(r?'ひとこと紹介を保存しました':'ひとこと紹介を消しました');after&&after(r)});
}
/* ---------- ユーザーID（2026-12-22）：ペンネームとは別の、重ならないID。友だちはこれでさがせる ---------- */
const ids={};
const normId=v=>String(v||'').trim().normalize('NFKC').replace(/^@/,'').toLowerCase();
function badId(v){if(!v)return 'ユーザーIDを決めてください';if(/[^a-z0-9_.]/.test(v))return 'IDに使えるのは、半角の英字・数字・_ と . です';if(v.length<4||v.length>20)return 'IDは4〜20文字にしてください';if(/^\.|\.$|\.\./.test(v))return 'IDの . は、はじめと終わりや、2つ続けては使えません';return ''}
async function getIds(list,fresh){const q=list.filter(x=>fresh||!(x in ids));if(!q.length)return;try{const L=await rpc('get_handles',{p_ids:q})||[];q.forEach(x=>ids[x]='');L.forEach(x=>ids[x.id]=x.handle)}catch(e){}}
async function saveId(v){v=normId(v);const w=badId(v);if(w)throw w;if(v!==ids[me])ids[me]=await rpc('save_handle',{p_handle:v});return ids[me]}
function idField(id,v){return `<label class="uid"><span>@</span><input type="text" id="${id}" maxlength="21" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="例：nabe_1222" aria-label="ユーザーID" value="${esc(v||'')}" oninput="if(/^[@＠]/.test(this.value))this.value=this.value.slice(1)"></label>`}
async function editId(after){
  let v='';const p=ask('<b>ユーザーIDを決める</b>友だちが、このIDであなたをさがせます。','決める',{opts:idField('uidE',ids[me]),check:()=>{v=normId($('#uidE').value);const w=badId(v);if(w){tell(w);return false}return true}});
  if(!await p)return;guardLite(async()=>{const r=await saveId(v);hush('@'+r+' に決めました');after&&after(r)});
}
// 人そのものの通報（名前・アイコン・紹介。ノートからなら、グループの名前も）
const reportPerson=(uid,d)=>askWhy('この人',w=>rpc('report_person',{p_user:uid,p_reason:w,p_diary:d?.id||null}));
// ノートで自分の名前を押したとき：自分の紹介を書きかえる
async function mySheet(d){
  const b=await getBio(me,true);
  sheet([{html:`<div class="psh">${av(me,d,'l')}<b>${esc(nameOf(me,d))}${admB(me)}</b><p class="${b?'':'nob'}">${b?esc(b):'ひとこと紹介はまだありません'}</p></div>`},
    {label:b?'ひとこと紹介を書きかえる':'ひとこと紹介を書く',go:()=>setTimeout(()=>editBio(()=>{if(view==='diary'&&cur.reload)cur.reload()}),260)}]);
}
/* ---------- 友だちのプロフィール（2026-12-23 ユーザー要望「アイコンとかタップしたらその人となりを見たい。ブロックとか制限はちっちゃい三点リーダーでいい」） ---------- */
// 友だちの関係を読む・変える所は、ここだけ
// 友だちのリクエストを受ける前の一言（2026-12-24 点検42）：IDだけで知らない人とつながり、2人のノートに招待できてしまうので
const friendOk=name=>ask(`<b>${esc(name||'この人')}さんと友だちになりますか？</b>友だちになると、おたがいの手紙が読めて、ノートにも招待できるようになります。会ったことのない人なら、ことわって大丈夫です（相手には伝わりません）。知らない人とのノートは18歳からです。`,'友だちになる');
const friendApi={
  state:u=>rpc('friend_state',{p_user:u}),
  request:u=>rpc('friend_request',{p_user:u}),
  accept:u=>rpc('friend_request',{p_user:u}),
  remove:u=>rpc('friend_remove',{p_user:u})};
// o: name・photo=分かっている名前と写真／from=押したアイコン（そこから大きくなる）／d=ノート（知らない人の写真を隠すため）／extra=「…」に足す項目
async function openPerson(uid,o={}){
  if(!uid)return;if(uid===me)return mySheet(o.d);
  if($('#pf'))return;
  const d=o.d,rnd=d?.mode==='random',adm=view==='diary'&&!!cur.admin,name=o.name||nameOf(uid,d),pr=prof[uid]||{},u=!rnd&&src(o.photo||pr.photo);
  const el=document.createElement('div');el.id='pf';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label',name+'のプロフィール');
  el.innerHTML=`<i class="pfb"></i><div class="pfc"><div class="nav"><button class="nbtn l" id="pfX" aria-label="もどる">${IC.back}</button><span class="t"></span>${adm?'<span class="nbtn"></span>':`<button class="nbtn r" id="pfM" aria-label="そのほかの操作">${IC.more}</button>`}</div>
   <div class="shero"><div class="mav">${u?`<img src="${esc(u)}" alt="">`:`<span style="--c:${COLORS[hue(uid)%COLORS.length]}">${esc(ch1(name)||'?')}</span>`}</div>
    <b class="snm">${esc(name)}${admB(uid)}</b><span class="suid" id="pfI" hidden></span>
    ${pr.cc&&pr.tz&&pr.tz!==myTz?`<small class="pft">${esc(flag(pr.cc))} ${esc(tzTime(Date.now(),pr.tz))}</small>`:''}
    <p class="sbio" id="pfBio" hidden></p><div id="pfA"></div></div>
   <div id="pfL"></div></div>`;
  const av0=el.querySelector('.mav'),from=o.from&&o.from.isConnected?o.from:null,rest=()=>[...el.querySelectorAll('.pfc>.nav,.pfc>#pfL,.shero>:not(.mav)')];
  let f=null,bio='',changed=false;
  // 押したアイコンが、そのまま大きくなって上に来る。もどると元の場所に帰る
  const fly=open=>{const q=from.getBoundingClientRect(),B=av0.getBoundingClientRect(),opt={duration:open?420:340,easing:EASE,fill:'both',direction:open?'normal':'reverse'};
    from.style.visibility='hidden';const t=`translate(${q.left+q.width/2-B.left-B.width/2}px,${q.top+q.height/2-B.top-B.height/2}px) scale(${q.width/B.width})`;
    fade(el.querySelector('.pfb'),0,1,{...opt,duration:open?300:340});rest().forEach(e=>fade(e,0,1,{...opt,duration:open?300:200,delay:open?120:0}));
    return av0.animate([{transform:t},{transform:'none'}],opt).finished};
  const near=()=>{if(!from||!from.isConnected)return false;const q=from.getBoundingClientRect();return q.width>0&&q.bottom>0&&q.top<innerHeight};
  const done=()=>{if(from)from.style.visibility='';if(changed&&view==='follows')openFollows()};
  const close=()=>{if(el._bye)return;if(RM||swiped||!near()||el.scrollTop>40){done();bye(el,340);return}
    el._bye=1;el.style.pointerEvents='none';el.getAnimations({subtree:true}).forEach(a=>a.cancel());fly(false).catch(()=>{}).then(()=>{el.remove();done()})};
  layer(el,close);document.body.append(el);
  el.querySelector('#pfX').onclick=close;
  if(!RM){if(near())fly(true).then(()=>{if(!el._bye)from.style.visibility=''},()=>{});else el.classList.add('in')}
  // 友だちでないときだけ、主役のボタンが1つ出る
  const act=()=>{const b=el.querySelector('#pfA');if(adm||!f)return;b.innerHTML=f.friend?'':f.sent?'<p class="pfn">リクエストを送りました</p>':`<button class="btn" id="pfF">${f.received?'友だちになる':'フレンドリクエストを送る'}</button>`;
    const g=b.querySelector('#pfF');if(g){arrive([g]);g.onclick=()=>guardLite(async()=>{if(f.received&&!await friendOk(name))return;await friendApi[f.received?'accept':'request'](uid);changed=true;homeC=null;hush(f.received?'友だちになりました':'リクエストを送りました');await load()},g)}};
  const books=async()=>{const b=el.querySelector('#pfL');if(adm||!f||!f.friend){b.innerHTML='';return}
    let L;try{L=await rpcAll('friend_letters',{p_user:uid})}catch(e){return}if(!L||el._bye)return;
    // 昨日と今日の分で、まだ封をひらいていない手紙は出さない（中身が先に見えてしまうため）
    const y=ymd(new Date(Date.now()-864e5));L=L.filter(x=>String(x.day)<y||ltRead(x.id));if(el._bye)return;
    b.innerHTML=`<div class="sec">思い出</div><div class="books">${L.length?'':'<p class="empty">ふたりとも書いた日の手紙が、月ごとの本になります。</p>'}</div>`;if(L.length)drawBooks(b.lastChild,L,'ページ、あなたも書いた日の手紙です。');arrive(b.children)};
  const load=async()=>{
    const [s,b]=await Promise.all([friendApi.state(uid).catch(()=>null),getBio(uid,true),getIds([uid],true)]);if(el._bye)return;f=s;bio=b;
    const i=el.querySelector('#pfI'),p=el.querySelector('#pfBio');if(ids[uid]&&i.hidden){i.textContent='@'+ids[uid];i.hidden=false;arrive([i])}if(bio&&p.hidden){p.textContent=bio;p.hidden=false;phrase(p);arrive([p])}
    act();await books()};
  const block=async()=>{
    if(!Object.keys(info).length)await refreshInfo().catch(()=>{});
    const two=Object.values(info).map(x=>x&&x.d).filter(x=>x&&!x.closed&&(x.mode==='pair'||x.mode==='random')&&(x.members||[]).includes(uid));
    if(!await ask(`<b>${esc(name)}さんをブロックしますか？</b>おたがいの手紙が見えなくなります。${two.length?'ふたりのノートも終わります。':''}設定の「プライバシー」から解除できます。`,'ブロック',{red:true}))return;
    guard(async()=>{for(const x of two)await rpc('block_user',{p_diary:x.id,p_user:uid});await rpc('block_person',{p_user:uid});blocks=[...new Set([...blocks,uid])];homeC=null;hush('ブロックしました');changed=true;
      close();document.querySelector('#lt #ltX')?.click();if(view==='home')openHome();else if(view==='diary'&&cur.reload)cur.reload()})};
  const m=el.querySelector('#pfM');if(m)m.onclick=()=>{if(!f){load();return}const later=fn=>()=>setTimeout(fn,260);
    sheet([...(o.extra||[]),
      ...(f.friend?[{label:f.restricted?'制限をやめる':'制限する（あなたの手紙を見せない）',go:()=>guardLite(async()=>{const on=!f.restricted;await rpc('restrict_user',{p_user:uid,p_on:on});f.restricted=on;changed=true;tell(on?'手紙を見せないようにしました':'制限をやめました')})}]:[]),
      {label:'通報',go:later(()=>reportPerson(uid,d))},
      ...(f.friend||f.sent?[{label:f.friend?'友だちをやめる':'リクエストを取り消す',red:f.friend,go:later(async()=>{if(f.friend&&!await ask(`<b>${esc(name)}さんと友だちをやめますか？</b>おたがいの手紙が見えなくなります。相手には伝わりません。`,'友だちをやめる',{red:true,no:'とじる'}))return;guardLite(async()=>{await friendApi.remove(uid);changed=true;homeC=null;await load()})})}]:[]),
      {label:'ブロックする',red:true,go:later(block)}])};
  await load();
}

/* ---------- admin ---------- */
let adm={};
// 知らない人には、いつそこにいたかを細かく見せない（2026-12-24）
const dago=t=>{const n=(Date.now()-t)/864e5;return n<7?'1週間以内':n<31?'1か月以内':'前'};
const dday=t=>{if(!t)return '—';const d=new Date(t);return `${d.getMonth()+1}/${d.getDate()}`};
const dt=t=>{if(!t)return '—';const d=new Date(t);return `${d.getMonth()+1}/${d.getDate()} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`};
function askText(msg,def){return ask(msg,'送る',{opts:`<textarea id="askT" class="ta" style="min-height:90px;background:var(--fill);border-radius:10px;padding:8px">${esc(def)}</textarea>`}).then(ok=>ok?($('#askT')?.value||'').trim()||null:null)}
function testCard(){
  const on=TEST;
  return `<div class="sec">テストモード</div><div class="card"><p>${on?'<b>オン</b>：テストノートは制限なしで書けます。':'オフ'}</p>
   <button class="btn ${on?'sub':''}" id="tOn">${on?'テストモードをオフにする':'テストモードをオンにする'}</button>
   ${on?`<div class="sec" style="margin:8px 0 0">テスト用のデータ</div>
   <button class="btn sub" id="tPair">2人のテストノートを作る</button>
   <button class="btn sub" id="tGrp">3人のテストノートを作る</button>
   <button class="btn sub" id="tWait">知らない人の待ちを作る（テスト相手）</button>
   <div class="sec" style="margin:8px 0 0">なんでも作る</div><div class="tdos"><button class="tdo" data-td="friends" data-n="3"><b>テスト友だちを3人作る</b><span>友だち一覧と手紙</span></button><button class="tdo" data-td="follower" data-n="1"><b>フレンドリクエストが届く</b><span>友だちの画面</span></button><button class="tdo" data-td="today" data-n="1"><b>友だちがデイリーレターを書く</b><span>ホームの封</span></button><button class="tdo" data-td="yesterday" data-n="1"><b>友だちが昨日のデイリーレターを書く</b><span>昨夜ひらいた分</span></button><button class="tdo" data-td="mine_today" data-n="1"><b>自分のデイリーレターを書く</b><span>開封のテスト</span></button><button class="tdo" data-td="mine" data-n="14"><b>自分のデイリーレターを過去14日分</b><span>連続日数・思い出の本</span></button><button class="tdo" data-td="ask" data-n="1"><b>交換日記の申しこみが届く</b><span>ベルとホーム</span></button><button class="tdo" data-td="react" data-n="3"><b>リアクションが届く</b><span>自分の日記に</span></button><button class="tdo" data-td="lmnotes" data-n="3"><b>みんなの日記に3件置く</b><span>最後に書いた場所</span></button></div>
   <div class="sec" style="margin:8px 0 0">日付（あなたの画面だけ）：${TOFF?TOFF+'日後':'今日'}</div>
   <div class="row" style="gap:8px"><button class="btn sub" id="tP1" style="flex:1">1日進める</button><button class="btn sub" id="tP7" style="flex:1">7日進める</button><button class="btn sub" id="tP0" style="flex:1" ${TOFF?'':'disabled'}>もとに戻す</button></div>
   <button class="btn sub red" id="tClr" style="color:#d70015">テスト用のデータを全部消す</button>`:''}</div>`;
}
function bindTest(act){
  const setOff=async n=>{try{await rpc('admin_test_off',{p_off:n})}catch(e){};ls.set('testoff',n);location.hash='admin-test';location.reload()};
  $('#tOn')&&($('#tOn').onclick=async()=>{
    if(!TEST){try{await rpc('admin_test_start')}catch(e){tell(typeof e==='string'?e:NETERR);return}ls.set('testmode',true);location.hash='admin-test';location.reload();return}
    if(!await ask('<b>テストモードをオフにしますか？</b>テスト中のデータを全部消します。本物のノートは残ります。','オフにして消す',{red:true}))return;
    try{const r=await rpc('admin_test_end');ls.set('testmode',false);ls.set('testoff',0);ls.set('clrMsg',`テストのデータを消しました（ノート${r.diaries}冊・日記${r.pages}件・場所の日記${r.memos}件・リアクション${r.reactions}件）`);location.hash='admin-test';location.reload()}catch(e){tell(typeof e==='string'?e:NETERR)}});
  $('#tPair')&&($('#tPair').onclick=()=>act(async()=>{const r=await rpc('admin_make_test',{p_n:2,p_tz:myTz||null,p_cc:myCc||null});go(r.code)},'2人のテストノートを作りました'));
  $('#tGrp')&&($('#tGrp').onclick=()=>act(async()=>{const r=await rpc('admin_make_test',{p_n:3,p_tz:myTz||null,p_cc:myCc||null});go(r.code)},'3人のテストノートを作りました'));
  $('#tWait')&&($('#tWait').onclick=()=>act(()=>rpc('admin_make_wait'),'テスト相手が待っています'));
  document.querySelectorAll('[data-td]').forEach(x=>x.onclick=()=>act(async()=>{const m=await rpc('admin_test_do',{p_what:x.dataset.td,p_n:+x.dataset.n,p_tz:myTz||null});tell(m);await loadDays().catch(()=>{})},''));
  $('#tP1')&&($('#tP1').onclick=()=>setOff(TOFF+1));$('#tP7')&&($('#tP7').onclick=()=>setOff(TOFF+7));$('#tP0')&&($('#tP0').onclick=()=>setOff(0));
  $('#tClr')&&($('#tClr').onclick=async()=>{if(await ask('<b>テスト用のデータを全部消しますか？</b>テストノートとテスト相手が消えます。本物のノートは消えません。','消す',{red:true}))act(async()=>{const n=await rpc('admin_clear_test');tell(n+'冊のテストノートとテスト相手を消しました')},'消しました')});
}
const ADM_MENU=[
 ['reports','通報','通報'],['lm','みんなの日記の見回り','日記の見回り'],['log','対応の記録','対応の記録'],
 ['users','利用者','利用者'],['invites','新しい登録','新しい登録'],['admins','管理人','管理人'],['news','お知らせを出す','お知らせ'],
 ['pois','地図の名所','地図の名所'],['maint','メンテナンス中の表示','メンテナンス'],['test','テストモード','テストモード'],['export','データの書き出し','書き出し'],
 ['stats','数字','数字']];
const ADM_GROUPS=[['見守る',['reports','lm','log']],['人とお知らせ',['users','invites','admins','news']],['アプリ',['pois','maint','test','export']]];
const AIC=(()=>{const w=d=>`<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;return{
 reports:w('<path d="M5 21V4"/><path d="M5 4.5h11.5l-2 4 2 4H5"/>'),
 lm:w('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>'),
 log:w('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.8h6V4"/><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4"/>'),
 users:w('<circle cx="9" cy="8.5" r="3.3"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M15.5 5.6a3.3 3.3 0 0 1 0 5.8"/><path d="M17.5 14.6A6 6 0 0 1 21 20"/>'),
 invites:w('<circle cx="8" cy="15" r="4.5"/><path d="m11.3 11.7 8.2-8.2"/><path d="m16.5 6.5 2.5 2.5M14.3 8.7l2 2"/>'),
 admins:w('<path d="m12 2.8 7.5 3v5.8c0 4.6-3.2 8.2-7.5 9.6-4.3-1.4-7.5-5-7.5-9.6V5.8z"/><path d="m8.8 12 2.3 2.3 4.2-4.3"/>'),
 news:w('<path d="M3.5 10v4h3.5l7.5 4.5v-13L7 10z"/><path d="M17.5 9a4 4 0 0 1 0 6"/><path d="M7 14l1.2 5.5h2.3"/>'),
 pois:w('<path d="M12 21.5s-7-6.2-7-11.6a7 7 0 0 1 14 0c0 5.4-7 11.6-7 11.6z"/><circle cx="12" cy="9.8" r="2.6"/>'),
 maint:w('<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>'),
 test:w('<path d="M9.5 3h5M10 3v6.2L4.8 18.5A1.7 1.7 0 0 0 6.3 21h11.4a1.7 1.7 0 0 0 1.5-2.5L14 9.2V3"/><path d="M7.4 14.5h9.2"/>'),
 export:w('<path d="M12 3.5v11"/><path d="m7.5 10 4.5 4.5 4.5-4.5"/><path d="M4 16.5V20h16v-3.5"/>'),
 tour:w('<circle cx="12" cy="12" r="9"/><path d="m10 8.5 5.5 3.5-5.5 3.5z"/>')}})();
const ACT_L={close:'ノートをとじた',reopen:'ノートを再開',hide:'日記を非表示',show:'日記を表示にもどした',warn:'注意を送った',notify:'知らせを送った',ban:'利用を止めた',unban:'利用を再開',out:'退会させた',report_done:'通報を対応済みに',lm_toggle:'みんなの日記の表示を切り替え',invite:'招待の合言葉をつくった',revoke_invite:'招待の合言葉を取り消し',merge:'二重アカウントをまとめた',maint_on:'メンテナンス中にした',maint_off:'メンテナンスを終えた',export:'データを書き出した',poi_add:'名所を足した',poi_del:'名所を消した',announce:'お知らせを出した',admin_invite:'管理人の招待の合言葉をつくった',admin_invite_revoke:'管理人の招待を取り消し',admin_add:'管理人が増えた',admin_remove:'管理人から外した',bio_clear:'ひとこと紹介を消した',unwatch:'注視をやめた',letter_act:'手紙・コメントの表示を変えた'};
let admSec='';
function admShell(title,inner){
  app.innerHTML=`<div class="nav">${admSec?`<a class="nbtn l" href="#admin" aria-label="もどる">${IC.back}</a>`:''}<span class="t">${esc(title)}</span>${admSec?'<span class="nbtn"></span>':''}</div><div id="adm">${inner||'<p class="empty ld">読みこんでいます…</p>'}</div>`;
}
const admAct=async(fn,msg)=>{try{await fn();if(msg)tell(msg);if(view==='admin')openAdmin(admSec)}catch(e){console.error(e);tell(typeof e==='string'?e:'できませんでした')}};
async function openAdmin(sec){
  view='admin';stopSubs();tabs('me');admSec=sec||'';
  {const m=ls.get('clrMsg','');if(m){ls.set('clrMsg','');setTimeout(()=>tell(m),400)}}
  const title=admSec?(ADM_MENU.find(x=>x[0]===admSec)||['','管理人'])[1]:'管理人';
  admShell(title);
  try{
    const f={reports:admReports,users:admUsers,invites:admInvites,admins:admAdmins,lm:admLm,stats:admStats,log:admLog,news:admNews,pois:admPois,maint:admMaint,test:admTest,export:admExport}[admSec]||admMenu;
    await f();
  }catch(e){console.error(e);if($('#adm'))$('#adm').innerHTML='<p class="empty">読みこめませんでした。</p>'}
}
async function admMenu(){
  const [st,rr,du,mt]=await Promise.all([rpc('admin_stats'),q(sb.from('reports').select('id').eq('handled',false)),rpc('admin_dupes'),sb.from('app_settings').select('value').eq('key','maintenance').maybeSingle()]);
  const mOn=!!mt.data?.value?.on;
  const badge={reports:[rr.length||'',1],users:[(du||[]).length||'',0],maint:[mOn?'オン':'',1],test:[TEST?'オン':'',0]};
  if(view!=='admin'||admSec)return;
  const lab=k=>(ADM_MENU.find(x=>x[0]===k)||[])[2]||k;
  const stat=(n,l)=>`<span class="ast"><b>${n}</b><span>${l}</span></span>`;
  const tile=k=>{const [t,red]=badge[k]||[];return `<a class="atile" href="#admin-${k}">${AIC[k]}<span>${esc(lab(k))}</span>${t?`<em class="${red?'r':''}">${esc(t)}</em>`:''}</a>`};
  $('#adm').innerHTML=`<a class="astats" href="#admin-stats" aria-label="数字を見る">${stat(st.users,'利用者')}${stat(st.today,'今日書いた人')}${stat(st.week,'7日で書いた')}</a>
   ${ADM_GROUPS.map(([g,ks])=>`<div class="asec">${g}</div><div class="agrid">${ks.map(tile).join('')}</div>`).join('')}
   <button class="atour" id="aTour">${AIC.tour}<span>最初の流れを見る</span></button>`;
  $('#aTour').onclick=startStory;
}
async function admReports(){
  const rr=await q(sb.from('reports').select('*').order('at',{ascending:false}).limit(300));
  const nq=await q(sb.from('bans').select('*'));banned=new Set(nq.filter(x=>!x.until||Date.parse(x.until)>Date.now()).map(x=>x.user_id));
  const reps=rr.map(x=>({id:x.id,lmNote:x.lm_note,kind:x.kind,by:x.reporter,diaryId:x.diary_id,n:x.page_n,author:x.author,reason:x.reason,excerpt:x.excerpt,ctx:x.context||[],ref:x.ref,handled:x.handled,at:Date.parse(x.at)}));
  if(reps.length){const st=await rpc('admin_report_state');reps.forEach(x=>Object.assign(x,st.find(v=>v.id===x.id)||{}));await sign(reps.filter(x=>!x.handled).map(x=>x.photo))}
  await loadProfiles([...new Set(reps.flatMap(x=>[x.by,x.author,...x.ctx.map(c=>c.author)]).filter(Boolean))]);
  if(view!=='admin'||admSec!=='reports')return;
  const show=reps.filter(x=>!x.handled).concat(reps.filter(x=>x.handled).slice(0,30));
  $('#adm').innerHTML=`<div class="grp">${show.length?show.map(x=>`<div class="ai"><div class="h"><b>${esc(x.reason)}</b><span class="pill ${x.handled?'':'open'}">${x.handled?'対応済み':'未対応'}</span></div><span style="color:var(--sub)">${x.kind==='letter'?'デイリーレター':x.kind==='comment'?'手紙へのコメント':x.kind==='bio'?'ひとこと紹介':x.kind==='person'?'人の通報':x.kind==='watch'?'機械からの知らせ':x.lmNote?'みんなの日記':`ノートの${esc(x.n||'')}番目`}・${dt(x.at)}</span>${x.excerpt?`<q style="white-space:pre-line">${esc(x.excerpt)}</q>`:''}${x.ctx.length&&!x.handled?`<details class="rctx"><summary>前後のページ</summary>${x.ctx.map(c=>`<p><b>${esc(c.n)}・${esc(nameOf(c.author))}</b>${esc(c.body)}</p>`).join('')}</details>`:''}${x.photo&&!x.handled?duo({back:x.photo},src,true):''}<span>${x.kind==='person'?'通報された人':x.kind==='watch'?'本人':'書いた人'}：${esc(nameOf(x.author))}${banned.has(x.author)?'（停止中）':''}${x.kind==='watch'?'':`・知らせた人：${esc(nameOf(x.by))}`}</span><div class="row">${x.kind==='bio'&&x.author?`<button data-bioclr="${esc(x.author)}">紹介を消す</button>`:''}${x.kind==='watch'&&!x.handled?`<button data-unw="${esc(x.author)}">制限をやめる</button>`:''}${x.kind==='person'&&x.author?`<button data-perclr="${esc(x.author)}">名前・写真・紹介を消す</button>`:''}${x.kind==='letter'||x.kind==='comment'?`<button data-lta="${esc(x.id)}">${x.kind==='letter'?'表示を切り替える':'コメントを消す'}</button>`:''}${x.lmNote?`<button data-lh2="${esc(x.lmNote)}">表示を切り替える</button>`:''}${x.n&&x.diaryId?`<button data-hide="${esc(x.diaryId)}|${esc(x.n)}">${x.hidden?'表示にもどす':'非表示にする'}</button>`:''}${x.author?userBtns(x.author):''}${x.diaryId?(x.closed?`<button data-reopen="${esc(x.diaryId)}">ノートを再開する</button>`:`<button data-close="${esc(x.diaryId)}">ノートをとじる</button>`):''}${x.handled?'':`<button data-done="${esc(x.id)}">対応済みにする</button>`}</div></div>`).join(''):'<p class="empty">知らせはありません。</p>'}</div>`;
  $('#adm').querySelectorAll('.duo').forEach(f=>f.onclick=()=>viewPhoto(f));
  bindAdmBtns();
}
function userBtns(id){return `<button data-warn="${esc(id)}">注意する</button>${banned.has(id)?`<button data-unban="${esc(id)}">利用を再開</button>`:`<button data-ban="${esc(id)}" style="color:#d70015">利用を止める</button>`}<button data-out="${esc(id)}" style="color:#d70015">退会させる</button>`}
function bindAdmBtns(){
  const act=admAct;
  app.querySelectorAll('[data-close]').forEach(b=>b.onclick=async()=>{if(await ask('<b>このノートをとじますか？</b>','とじる',{red:true}))act(()=>rpc('admin_set_closed',{p_diary:b.dataset.close,p_closed:true}),'ノートをとじました')});
  app.querySelectorAll('[data-reopen]').forEach(b=>b.onclick=()=>act(()=>rpc('admin_set_closed',{p_diary:b.dataset.reopen,p_closed:false}),'ノートを再開しました'));
  app.querySelectorAll('[data-hide]').forEach(b=>b.onclick=()=>act(()=>{const [c,n]=b.dataset.hide.split('|');return rpc('admin_toggle_hidden',{p_diary:c,p_n:+n})},'表示を切り替えました'));
  app.querySelectorAll('[data-warn]').forEach(b=>b.onclick=async()=>{const t=await askText('<b>注意を送る</b>本人にだけ表示されます。','相手を傷つける書き込みはやめてください。くり返すと利用を止めることがあります。');if(t)act(()=>rpc('admin_notify',{p_user:b.dataset.warn,p_kind:'warn',p_body:t}),'注意を送りました')});
  const DUR=[[3,'3日'],[7,'7日'],[30,'30日'],[0,'期限なし']];
  app.querySelectorAll('[data-ban]').forEach(b=>b.onclick=async()=>{if(await ask('<b>この人の利用を止めますか？</b>','止める',{red:true,opts:DUR.map(([d,l],i)=>`<label><input type="radio" name="dur" value="${d}" ${i===1?'checked':''}>${l}</label>`).join('')})){const days=+(document.querySelector('input[name=dur]:checked')?.value||7);act(()=>rpc('admin_ban',{p_user:b.dataset.ban,p_days:days}),'利用を止めました')}});
  app.querySelectorAll('[data-out]').forEach(b=>b.onclick=async()=>{if(await ask('<b>この人を退会させますか？</b>ノートをすべてとじ、利用を止めます。','退会させる',{red:true}))act(()=>rpc('admin_out',{p_user:b.dataset.out}),'退会させました')});
  app.querySelectorAll('[data-unban]').forEach(b=>b.onclick=()=>act(()=>rpc('admin_unban',{p_user:b.dataset.unban}),'利用を再開しました'));
  app.querySelectorAll('[data-lh2]').forEach(b=>b.onclick=()=>act(()=>rpc('admin_toggle_lm_note',{p_note:b.dataset.lh2}),'表示を切り替えました'));
  app.querySelectorAll('[data-lta]').forEach(b=>b.onclick=async()=>{const c=b.textContent==='コメントを消す';if(c&&!await ask('このコメントを消しますか？','消す',{red:true}))return;act(()=>rpc('admin_letter_act',{p_report:b.dataset.lta}),c?'コメントを消しました':'表示を切り替えました')});
  app.querySelectorAll('[data-bioclr]').forEach(b=>b.onclick=async()=>{if(await ask('<b>この人のひとこと紹介を消しますか？</b>本人はあとで書き直せます。','消す',{red:true}))act(()=>rpc('admin_clear_bio',{p_user:b.dataset.bioclr}),'ひとこと紹介を消しました')});
  app.querySelectorAll('[data-unw]').forEach(b=>b.onclick=()=>act(()=>rpc('admin_unwatch',{p_user:b.dataset.unw}),'知らない人とつながれるようにもどしました'));
  app.querySelectorAll('[data-perclr]').forEach(b=>b.onclick=async()=>{if(await ask('<b>この人の名前・写真・紹介を消しますか？</b>名前は「名前なし」になります。本人はあとで書き直せます。','消す',{red:true}))act(()=>rpc('admin_clear_person',{p_user:b.dataset.perclr}),'名前・写真・紹介を消しました')});
  app.querySelectorAll('[data-done]').forEach(b=>b.onclick=()=>act(()=>rpc('admin_report_done',{p_report:b.dataset.done}),'対応済みにしました'));
}
async function admUsers(){
  const [us,du]=await Promise.all([rpc('admin_users'),rpc('admin_dupes')]);
  banned=new Set(us.filter(u=>u.banned).map(u=>u.id));
  if(view!=='admin'||admSec!=='users')return;
  let qy='';
  const draw=()=>{const L=us.filter(u=>!qy||(u.name||'').toLowerCase().includes(qy));
    $('#uL').innerHTML=L.slice(0,80).map(u=>`<div class="ai"><div class="h"><b>${esc(u.name||'（名前なし）')}${u.admin?' <span class="pill">管理人</span>':''}</b>${u.banned?`<span class="pill open">${u.out?'退会':'停止中'}</span>`:''}</div><span style="color:var(--sub)">ノート${u.notes}・日記${u.pages}・最後 ${dt(u.last?Date.parse(u.last):null)}・はじめ ${dt(Date.parse(u.since))}${u.via?`・${esc(u.via.replace('invite:','招待 ').replace('diary:','ノート ').replace('admin','管理人'))}`:''}</span>${u.admin?'':`<div class="row">${userBtns(u.id)}</div>`}</div>`).join('')||'<p class="empty">いません。</p>';bindAdmBtns()};
  $('#adm').innerHTML=`${du.length?`<div class="sec">二重アカウントかもしれない人</div><div class="grp">${du.map((x,i)=>`<div class="ai"><div class="h"><b>${esc(x.name)}</b><span class="pill open">2人分</span></div><span style="color:var(--sub)">${esc(x.gname||x.diary)}・A：日記${x.a_pages}（${dt(Date.parse(x.a_at))}に参加）・B：日記${x.b_pages}（${dt(Date.parse(x.b_at))}に参加）</span><div class="row"><button data-mg="${i}|b|a">Aにまとめる</button><button data-mg="${i}|a|b">Bにまとめる</button></div></div>`).join('')}</div>`:''}
   <div class="sec">利用者 ${us.length}人</div><input type="search" id="uQ" placeholder="名前でさがす" aria-label="名前でさがす" style="margin-bottom:8px"><div class="grp" id="uL"></div>`;
  $('#uQ').oninput=e=>{qy=e.target.value.trim().toLowerCase();draw()};draw();
  app.querySelectorAll('[data-mg]').forEach(b=>b.onclick=async()=>{const [i,from,to]=b.dataset.mg.split('|');const x=du[+i];
    if(await ask(`<b>${esc(x.name)}さんを${to.toUpperCase()}にまとめますか？</b>${from.toUpperCase()}の日記・手紙・友だち・リアクション・お気に入りを移して、${from.toUpperCase()}はノートから外します。`,'まとめる'))admAct(()=>rpc('admin_merge_users',{p_from:x[from],p_to:x[to]}),'まとめました')});
}
async function admInvites(){
  const [iv,sg,mc]=await Promise.all([rpc('admin_invites'),sb.from('app_settings').select('value').eq('key','signup').maybeSingle(),sb.from('app_members').select('user_id',{count:'exact',head:true})]);
  const sv=sg.data?.value,sn=mc.count||0,full=!!sv&&sn>=sv.max,sOn=!!sv&&sv.open&&!full;
  if(view!=='admin'||admSec!=='invites')return;
  $('#adm').innerHTML=`${sv?`<div class="card"><h3>${sOn?'だれでも登録できます':full?'上限の人数になり、止まっています':'新しい登録を止めています'}</h3><p>${sn}人 / ${sv.max}人</p><button class="btn${sOn?' sub':''}" id="bSg">${sOn?'新しい登録を止める':full?'あと300人まで受けつける':'受けつける'}</button></div>`:''}<div class="card"><div class="seg" id="ivN" role="radiogroup">${[1,5,20].map((n,i)=>`<button data-n="${n}" class="${i?'':'on'}">${n}人用</button>`).join('')}</div><button class="btn${sv?' sub':''}" id="bInv">招待の合言葉をつくる</button></div>
   <div class="sec">これまでの合言葉</div><div class="grp">${iv.map(x=>`<div class="ai"><div class="h"><b style="letter-spacing:.08em">${esc(x.code)}</b><span class="pill ${x.left>0?'open':''}">${x.left>0?'あと'+x.left+'人':'使えません'}</span></div><span style="color:var(--sub)">${dt(Date.parse(x.at))}・${x.used.length?'入った人：'+x.used.map(u=>esc(u.name||'名前なし')).join('、'):'まだだれも使っていません'}</span>${x.left>0?`<div class="row"><button data-rv="${esc(x.code)}" style="color:#d70015">取り消す</button></div>`:''}</div>`).join('')||'<p class="empty">まだありません。</p>'}</div>`;
  $('#bSg')&&($('#bSg').onclick=async()=>{if(sOn&&!await ask('<b>新しい登録を止めますか？</b>いま使っている人はそのままです。リンクや合言葉をもらった人は入れます。','止める',{red:true}))return;admAct(()=>rpc('admin_set_signup',{p_open:!sOn}),sOn?'止めました':'受けつけました')});
  let n=1;app.querySelectorAll('#ivN button').forEach(b=>b.onclick=()=>{n=+b.dataset.n;app.querySelectorAll('#ivN button').forEach(x=>x.classList.toggle('on',x===b))});
  $('#bInv').onclick=e=>guardLite(async()=>{const c=await rpc('admin_make_invite',{p_uses:n});const t=`Duariに招待します。\n${APP_URL}\niPhoneの人は、Safariでひらいて共有ボタンから「ホーム画面に追加」し、そのアイコンからひらいてください（通知も届きます）。\n「アカウントをつくる」でメールアドレスを登録したら、「はじめる」でこの合言葉を入れてください：${c}`;
    let cp='';try{await navigator.clipboard.writeText(t);cp='案内文をコピーしました。'}catch(_){}await explain(`<b>招待の合言葉：${esc(c)}</b>${cp}${n}人まで使えます。<br><br>${esc(t).replace(/\n/g,'<br>')}`);openAdmin('invites')},e.currentTarget);
  app.querySelectorAll('[data-rv]').forEach(b=>b.onclick=async()=>{if(await ask(`<b>${esc(b.dataset.rv)} を取り消しますか？</b>これからは使えなくなります。すでに入った人はそのままです。`,'取り消す',{red:true}))admAct(()=>rpc('admin_revoke_invite',{p_code:b.dataset.rv}),'取り消しました')});
}
async function admAdmins(){
  const r=await rpc('admin_admins');
  if(view!=='admin'||admSec!=='admins')return;
  const ex=t=>{const m=Math.max(0,Math.round((Date.parse(t)-Date.now())/6e4));return m>=60?'あと'+Math.floor(m/60)+'時間':'あと'+m+'分'};
  $('#adm').innerHTML=`<div class="card"><p>管理人の招待の合言葉をつくって友だちに渡すと、その人も管理人になれます。権限はあなたと同じで、通報されたページを読んだり、利用を止めたりできます。合言葉は1回だけ、24時間使えます。</p><button class="btn" id="bAInv">管理人の招待の合言葉をつくる</button></div>
   <div class="sec">いまの管理人</div><div class="grp">${r.admins.map(x=>`<div class="ai"><div class="h"><b>${esc(x.name||'名前なし')}${x.me?'（あなた）':''}</b>${x.owner?'<span class="pill">最初の管理人</span>':''}</div><span style="color:var(--sub)">${dt(Date.parse(x.at))}から${x.by?'・招待した人：'+esc(x.by):''}</span>${x.owner?'':`<div class="row"><button data-arm="${esc(x.id)}" data-me="${x.me?1:''}" data-nm="${esc(x.name||'名前なし')}" style="color:#d70015">${x.me?'管理人をやめる':'管理人から外す'}</button></div>`}</div>`).join('')}</div>
   ${r.invites.length?`<div class="sec">まだ使われていない招待</div><div class="grp">${r.invites.map(x=>`<div class="ai"><div class="h"><b>${esc(x.by||'')}さんがつくった招待</b><span class="pill open">${ex(x.expires)}</span></div><span style="color:var(--sub)">${dt(Date.parse(x.at))}</span><div class="row"><button data-arv="${esc(x.id)}" style="color:#d70015">取り消す</button></div></div>`).join('')}</div>`:''}`;
  $('#bAInv').onclick=e=>guardLite(async()=>{if(!await ask('<b>管理人の招待の合言葉をつくりますか？</b>この合言葉を入れた人は、あなたと同じ権限の管理人になります。信頼できる人にだけ渡してください。','つくる'))return;
    const c=(await rpc('admin_make_admin_invite')).code;const t=`Duariの管理人に招待します。\n${APP_URL}\nアカウントでログインしてから、プロフィール右上の歯車→「アカウント」の下のほうにある「管理人の招待を受けた人」を押して、この合言葉を入れてください：${c}\n（24時間以内・1回だけ使えます）`;
    let cp='';try{await navigator.clipboard.writeText(t);cp='案内文をコピーしました。'}catch(_){}await explain(`<b>管理人の招待の合言葉：${esc(c)}</b>${cp}この画面をとじると、もう表示されません。24時間以内に1回だけ使えます。<br><br>${esc(t).replace(/\n/g,'<br>')}`);openAdmin('admins')},e.currentTarget);
  app.querySelectorAll('[data-arv]').forEach(b=>b.onclick=async()=>{if(await ask('<b>この招待を取り消しますか？</b>合言葉はもう使えなくなります。','取り消す',{red:true}))admAct(()=>rpc('admin_revoke_admin_invite',{p_id:+b.dataset.arv}),'取り消しました')});
  app.querySelectorAll('[data-arm]').forEach(b=>b.onclick=async()=>{const mine=!!b.dataset.me;
    if(!await ask(mine?'<b>管理人をやめますか？</b>もう一度なるには、ほかの管理人から招待してもらう必要があります。':`<b>${esc(b.dataset.nm)}さんを管理人から外しますか？</b>ふつうの利用者にもどります。日記やノートはそのままです。`,mine?'やめる':'外す',{red:true}))return;
    try{await rpc('admin_remove',{p_user:b.dataset.arm});try{ADMINS=new Set((await rpc('admin_ids'))||[])}catch(_){}
      if(mine){isOwner=false;tell('管理人をやめました');location.hash='me'}else{tell('管理人から外しました');openAdmin('admins')}}catch(e){console.error(e);tell(typeof e==='string'?e:'できませんでした')}});
}
async function admLm(){
  const [ns,nq]=await Promise.all([rpc('admin_lm_recent',{p_limit:150}),q(sb.from('bans').select('*'))]);
  banned=new Set(nq.filter(x=>!x.until||Date.parse(x.until)>Date.now()).map(x=>x.user_id));
  if(view!=='admin'||admSec!=='lm')return;
  $('#adm').innerHTML=`<div class="grp">${ns.map(x=>`<div class="ai" style="${x.hidden?'opacity:.55':''}"><div class="h"><b>${esc(x.lm)}</b>${x.hidden?'<span class="pill">非表示</span>':''}</div><span>${esc(x.body)}</span><span style="color:var(--sub)">${esc(x.name)}・${dt(Date.parse(x.at))}</span><div class="row"><button data-lh2="${esc(x.id)}">${x.hidden?'表示にもどす':'隠す'}</button>${userBtns(x.author)}</div></div>`).join('')||'<p class="empty">まだ書かれていません。</p>'}</div>`;
  bindAdmBtns();
}
async function admStats(){
  const s=await rpc('admin_stats');
  if(view!=='admin'||admSec!=='stats')return;
  const t=(n,l)=>`<div class="tile"><b>${n}</b><span>${l}</span></div>`;const m=s.modes||{};
  $('#adm').innerHTML=`<div class="tiles">${t(s.users,'利用者')+t(s.new7,'この7日で増えた')+t(s.today,'24時間で書いた人')+t(s.week,'7日で書いた人')+t(s.streak7,'7日続けて書いた人')+t(s.best+'日','いちばん多く書いた日数')+t(s.pages,'ノートの日記')+(s.letters!=null?t(s.letters,'手紙'):'')+t(s.lmnotes,'みんなの日記')+t(s.reactions,'リアクション')+t((m.solo||0)+' / '+((m.pair||0)+(m.group||0))+' / '+(m.random||0),'使用中のノート（1人 / 友だち / 知らない人）')}</div>`;
}
async function admLog(){
  const L=await rpc('admin_log_list',{p_limit:200});
  if(view!=='admin'||admSec!=='log')return;
  $('#adm').innerHTML=`<div class="grp">${L.map(x=>`<div class="ai"><div class="h"><b>${esc(ACT_L[x.action]||x.action)}</b><span style="color:var(--sub);font-size:13px">${x.by?esc(x.by)+'・':''}${dt(Date.parse(x.at))}</span></div>${x.user||x.diary||x.detail?`<span style="color:var(--sub)">${[x.user&&esc(x.user)+'さん',x.diary&&'ノート '+esc(x.diary),x.detail&&esc(x.detail)].filter(Boolean).join('・')}</span>`:''}</div>`).join('')||'<p class="empty">まだ記録はありません。</p>'}</div>`;
}
async function admNews(){
  $('#adm').innerHTML=`<div class="card"><input type="text" id="anT" maxlength="60" placeholder="見出し" aria-label="見出し"><textarea class="ta" id="anB" maxlength="1000" placeholder="くわしく" aria-label="本文" style="min-height:120px"></textarea><button class="btn" id="anP">お知らせを出す</button><a class="linkbtn" href="#news" style="align-self:flex-start">これまでのお知らせ</a></div>`;
  $('#anP').onclick=e=>guardLite(async()=>{const t=$('#anT').value.trim(),b=$('#anB').value.trim();if(!t||!b)throw '見出しと本文を書いてください';if(!await ask('<b>お知らせを出しますか？</b>みんなに表示されます。','出す'))return;await rpc('admin_announce',{p_title:t,p_body:b});$('#anT').value='';$('#anB').value='';tell('お知らせを出しました')},e.currentTarget);
}
async function admPois(){
  $('#adm').innerHTML=`<div class="card"><div class="joinrow"><input type="search" id="poQ" placeholder="名前" aria-label="名前"><button class="btn sml" id="poS">さがす</button></div><div class="row" style="gap:8px"><button class="btn sub" id="poAdd" style="flex:1">地図に足す</button></div></div><div class="grp" id="poL"></div>`;
  const find=async()=>{const t=$('#poQ').value.trim();if(!t)return;const r=await rpc('admin_poi_find',{p_q:t});$('#poL').innerHTML=r.map(x=>`<div class="ai"><div class="h"><b>${esc(x.name)}</b><span class="pill">${{station:'駅',univ:'大学',spot:'名所'}[x.kind]||esc(x.kind)}</span></div><div class="row"><button data-pd="${esc(x.id)}" data-pn="${esc(x.name)}" style="color:#d70015">地図から消す</button></div></div>`).join('')||'<p class="empty">地図にはありません。「地図に足す」で足せます。</p>';
    app.querySelectorAll('[data-pd]').forEach(b=>b.onclick=async()=>{if(await ask(`<b>${esc(b.dataset.pn)} を地図から消しますか？</b>書かれた日記は消えません。`,'消す',{red:true})){try{await rpc('admin_poi_del',{p_id:b.dataset.pd});poiEls=null;ls.set('poi',null);tell('消しました');find()}catch(e){tell(typeof e==='string'?e:'できませんでした')}}})};
  $('#poS').onclick=e=>guardLite(find,e.currentTarget);
  $('#poAdd').onclick=e=>guardLite(async()=>{const t=$('#poQ').value.trim();if(!t)throw '名前を入れてください';const c=await choosePlace(t);if(!c)return;
    const kind=/駅$/.test(t)?'station':/大学/.test(t)?'univ':'spot';
    if(!await ask(`<b>「${esc(t)}」を地図に足しますか？</b>選んだ場所に印が出ます。`,'足す'))return;
    await rpc('admin_poi_add',{p_name:t,p_lat:c.lat,p_lng:c.lng,p_kind:kind});poiEls=null;ls.set('poi',null);tell('地図に足しました');find()},e.currentTarget);
}
async function admMaint(){
  const r=await sb.from('app_settings').select('value').eq('key','maintenance').maybeSingle();const v=r.data?.value||{};
  if(view!=='admin'||admSec!=='maint')return;
  $('#adm').innerHTML=`<div class="card"><p>${v.on?'<b>いまメンテナンス中です。</b>管理人以外は使えません。':'オンにすると、管理人以外の画面に下の文が出て使えなくなります。'}</p><textarea class="ta" id="mtM" maxlength="200" style="min-height:80px" aria-label="表示する文">${esc(v.msg||'ただいま調整中です。しばらくしてからひらいてください。')}</textarea><button class="btn ${v.on?'sub':''}" id="mtB">${v.on?'メンテナンスを終える':'メンテナンス中にする'}</button></div>`;
  $('#mtB').onclick=async()=>{if(!v.on&&!await ask('<b>メンテナンス中にしますか？</b>管理人以外は使えなくなります。','する',{red:true}))return;admAct(()=>rpc('admin_set_maintenance',{p_on:!v.on,p_msg:$('#mtM').value.trim()}),v.on?'メンテナンスを終えました':'メンテナンス中にしました')};
}
async function admTest(){$('#adm').innerHTML=testCard().replace('<div class="sec">テストモード</div>','');bindTest(admAct)}
async function admExport(){
  $('#adm').innerHTML=`<div class="card"><p>利用者・ノート・通報などの記録を1つのファイルにします。手紙とノートの本文、写真は入りません。</p><button class="btn" id="exB">書き出す</button></div>`;
  $('#exB').onclick=e=>guardLite(async()=>{const d=await rpc('admin_export');const name=`duari-${new Date().toISOString().slice(0,10)}.json`;
    const file=new File([JSON.stringify(d,null,1)],name,{type:'application/json'});
    if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],title:name});return}catch(err){if(err&&err.name==='AbortError')return}}
    const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;document.body.appendChild(a);a.click();a.remove();tell('書き出しました')},e.currentTarget);
}

/* ---------- routing ---------- */
// いま画面に出ているものと、次に出すものの深さで、動く向きを決める（2026-12-23）
let shown=null;
const depth=h=>/^(account|stranger|admin-.+|set-.+)$/.test(h)?2:/^(d-|lm-|news|asks|start|settings|follows|admin|today)/.test(h)?1:0;
function route(){
  const h=location.hash.slice(1),a=shown,b=h||'home';
  if(swapEnd)swapEnd();
  // 手紙を書く画面は、読みこんでから自分で画面を出す（openToday）。もどるときは、紙が元の場所に戻る動きを openHome がつける
  if(b==='today'&&ready&&me){route0();return}
  const kind=a==null||a===b?null:a==='today'?($('.tdw.sealing')?'fade':b==='home'&&!RM&&!swiped?null:'down'):depth(b)>depth(a)?'push':depth(b)<depth(a)?'pop':'fade';
  shown=b;swap(kind,()=>{app.classList.remove('fit','sent');$('#full')?.remove();route0(a===b)});
}
function route0(same){
  const h=location.hash.slice(1);const m=h.match(/^d-([A-Za-z0-9]{6})$/);
  if(/access_token=|error_description=/.test(h))return;
  if(!same)window.scrollTo(0,0);
  if(ready&&me&&!myProf().name&&h!=='me'){if(m||FL.test(h))ls.set('after',h);location.hash='me';return}
  if(m&&ready&&me)return openDiary(m[1].toUpperCase());
  if(FL.test(h)&&ready&&me)return openGuest(h.slice(2));
  const lm=h.match(/^lm-([0-9a-f-]{36})$/);if(lm&&ready&&me)return openLandmark(lm[1]);
  if(h==='news'&&ready&&me)return openNews();
  if(h==='places')return openPlaces();
  if(h==='shelf')return openShelf();
  if(h==='asks'&&ready&&me)return openAsks();
  if(h==='start')return openStart();
  if(h==='write'&&ready&&me)return openWrite();
  if(h==='today'&&ready&&me)return openToday();
  if(h==='follows'&&ready&&me)return openFollows();
  if(h==='stranger')return openStranger();
  if(h==='me'&&ready&&me)return openMe();
  if(h==='about'){location.replace('#settings');return}
  if(h==='settings'&&ready&&me)return openSettings();
  if(h==='account'&&ready&&me)return openAccount();
  const st={'set-push':openSetPush,'set-privacy':openSetPrivacy,'set-data':openSetData,'set-about':openSetAbout}[h];if(st&&ready&&me)return st();
  if(/^admin(-[a-z]+)?$/.test(h)&&isOwner)return openAdmin(h.slice(6));
  openHome();
}
window.addEventListener('hashchange',route);
['contextmenu','dragstart','selectstart'].forEach(ev=>document.addEventListener(ev,e=>{if(e.target&&e.target.classList&&e.target.classList.contains('ns'))e.preventDefault()}));
pull($('#sheet'),'.sheet',()=>$('#sheet').classList.remove('on'));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){$('#sheet').classList.remove('on')}});
// 電波がもどったら、読めなかった画面だけ読み直す
addEventListener('online',()=>{if(!ready)return;if(view==='home'&&($('#hmR')||Object.values(urls).includes(null)))openHome();else if(view==='me')$('#mems .tnr')?.click();document.querySelectorAll('[data-re]').forEach(b=>b.click())});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible'||!ready)return;syncTz().then(wake)});
function wake(){if(view==='shelf')refreshInfo().then(drawShelf).catch(()=>{});else if(view==='home'&&(!homeC||homeC.k!==homeKey()||Date.now()-homeAt>6e4)&&!paperOn&&!document.querySelector('.tne.op'))openHome();else if(view==='diary'&&!cur.writing&&cur.reload)cur.reload()}
openHome();

// ===== はじめての人向けの使い方案内（1画面ずつ「次へ」で進む）=====
const TOUR_WORD=`<svg class="dmw" viewBox="0 -1460 4745.0 1500" width="250" aria-hidden="true"><g transform="translate(40,-1400) scale(25.0) translate(-27,-22)"><rect class="dma-b" x="27" y="22" width="13" height="56" rx="2.5" fill="#8e2430"/><path class="dma-f" d="M46 22h6a28 28 0 0 1 0 56h-6V65h6a15 15 0 0 0 0-30h-6z" fill="#27395c"/><path class="dma-s" d="M46 22h6a28 28 0 0 1 0 56h-6V65h6a15 15 0 0 0 0-30h-6z" fill="none" stroke="#27395c" stroke-width="2" stroke-linejoin="round"/></g><g transform="translate(1510.0,0)"><path class="wl" style="animation-delay:1.9s" fill="#8e2430" d="M685 -29V-160V-166V-782Q685 -788 682 -792Q679 -795 671 -795H606Q602 -795 600 -797Q597 -799 597 -802Q597 -806 600 -807Q602 -809 606 -810L892 -890Q901 -892 905 -893Q909 -894 913 -894Q918 -894 921 -890Q923 -887 923 -882V-55Q923 -42 929 -34Q935 -26 947 -24L1002 -14Q1008 -14 1010 -11Q1013 -9 1013 -6Q1013 -4 1010 -2Q1008 0 1004 0H711Q698 0 691 -7Q685 -15 685 -29ZM118 -234V-782Q118 -788 115 -792Q112 -795 104 -795H39Q34 -795 32 -797Q30 -799 30 -802Q30 -806 32 -807Q35 -809 38 -810L326 -890Q335 -892 338 -893Q342 -894 346 -894Q351 -894 354 -890Q357 -887 357 -882V-258Q357 -170 396 -129Q436 -88 503 -88Q545 -88 588 -106Q631 -124 674 -163L709 -194L719 -184L683 -151Q579 -59 497 -21Q414 17 343 17Q245 17 182 -44Q118 -104 118 -234Z"/></g><g transform="translate(2547.0,0)"><path class="wd" style="animation-delay:2.10s,3.60s" fill="none" stroke="#27395c" stroke-width="34" stroke-linecap="round" stroke-dasharray="0 74" d="M559 -93V-102L548 -92V-736Q548 -808 518 -846Q488 -884 432 -884Q370 -884 339 -853Q308 -822 308 -782V-701Q308 -651 273 -617Q238 -583 182 -583Q143 -583 118 -607Q92 -630 92 -678Q92 -731 134 -781Q176 -832 258 -865Q341 -898 461 -898Q625 -898 706 -830Q788 -761 788 -635V-116Q788 -81 800 -66Q812 -50 830 -50Q848 -50 862 -61Q876 -72 880 -98Q880 -101 882 -103Q883 -104 885 -104Q887 -104 888 -103Q890 -101 890 -98Q890 -79 872 -52Q855 -25 816 -3Q777 18 712 18Q632 18 595 -13Q559 -44 559 -93ZM42 -194Q42 -303 132 -369Q222 -436 418 -436Q479 -436 519 -423Q558 -411 592 -393L584 -386Q550 -402 515 -411Q480 -420 436 -420Q361 -420 321 -370Q280 -320 280 -229Q280 -141 319 -95Q358 -50 420 -50Q462 -50 502 -69Q543 -89 570 -126L581 -120Q537 -53 461 -17Q384 18 296 18Q183 18 113 -41Q42 -101 42 -194Z"/><path class="wk" style="animation-delay:3.40s" fill="#27395c" d="M559 -93V-102L548 -92V-736Q548 -808 518 -846Q488 -884 432 -884Q370 -884 339 -853Q308 -822 308 -782V-701Q308 -651 273 -617Q238 -583 182 -583Q143 -583 118 -607Q92 -630 92 -678Q92 -731 134 -781Q176 -832 258 -865Q341 -898 461 -898Q625 -898 706 -830Q788 -761 788 -635V-116Q788 -81 800 -66Q812 -50 830 -50Q848 -50 862 -61Q876 -72 880 -98Q880 -101 882 -103Q883 -104 885 -104Q887 -104 888 -103Q890 -101 890 -98Q890 -79 872 -52Q855 -25 816 -3Q777 18 712 18Q632 18 595 -13Q559 -44 559 -93ZM42 -194Q42 -303 132 -369Q222 -436 418 -436Q479 -436 519 -423Q558 -411 592 -393L584 -386Q550 -402 515 -411Q480 -420 436 -420Q361 -420 321 -370Q280 -320 280 -229Q280 -141 319 -95Q358 -50 420 -50Q462 -50 502 -69Q543 -89 570 -126L581 -120Q537 -53 461 -17Q384 18 296 18Q183 18 113 -41Q42 -101 42 -194Z"/></g><g transform="translate(3457.0,0)"><path class="wd" style="animation-delay:2.22s,3.75s" fill="none" stroke="#27395c" stroke-width="34" stroke-linecap="round" stroke-dasharray="0 74" d="M352 -499Q352 -631 390 -719Q428 -808 488 -853Q547 -898 612 -898Q686 -898 726 -851Q766 -805 766 -719Q766 -644 731 -608Q696 -572 644 -572Q596 -572 572 -599Q548 -626 546 -679L544 -711Q544 -742 532 -758Q520 -774 490 -774Q459 -774 430 -743Q401 -712 382 -650Q364 -587 364 -493ZM364 -877V-545V-61Q364 -50 371 -41Q377 -32 389 -30L488 -14Q494 -13 495 -11Q497 -9 497 -6Q497 -4 495 -2Q492 0 488 0H44Q40 0 37 -2Q34 -5 34 -7Q34 -9 38 -12Q41 -14 47 -15L101 -24Q114 -26 120 -33Q125 -41 125 -51V-788Q125 -795 123 -799Q120 -804 112 -804H44Q42 -804 39 -806Q37 -808 37 -810Q37 -813 39 -815Q42 -817 46 -818L334 -887Q341 -889 345 -889Q349 -890 353 -890Q359 -890 362 -886Q364 -882 364 -877Z"/><path class="wk" style="animation-delay:3.55s" fill="#27395c" d="M352 -499Q352 -631 390 -719Q428 -808 488 -853Q547 -898 612 -898Q686 -898 726 -851Q766 -805 766 -719Q766 -644 731 -608Q696 -572 644 -572Q596 -572 572 -599Q548 -626 546 -679L544 -711Q544 -742 532 -758Q520 -774 490 -774Q459 -774 430 -743Q401 -712 382 -650Q364 -587 364 -493ZM364 -877V-545V-61Q364 -50 371 -41Q377 -32 389 -30L488 -14Q494 -13 495 -11Q497 -9 497 -6Q497 -4 495 -2Q492 0 488 0H44Q40 0 37 -2Q34 -5 34 -7Q34 -9 38 -12Q41 -14 47 -15L101 -24Q114 -26 120 -33Q125 -41 125 -51V-788Q125 -795 123 -799Q120 -804 112 -804H44Q42 -804 39 -806Q37 -808 37 -810Q37 -813 39 -815Q42 -817 46 -818L334 -887Q341 -889 345 -889Q349 -890 353 -890Q359 -890 362 -886Q364 -882 364 -877Z"/></g><g transform="translate(4236.0,0)"><path class="wd" style="animation-delay:2.34s,3.90s" fill="none" stroke="#27395c" stroke-width="34" stroke-linecap="round" stroke-dasharray="0 74" d="M367 -884V-55Q367 -42 372 -34Q378 -26 391 -24L446 -14Q452 -14 454 -11Q456 -9 456 -6Q456 -4 454 -2Q452 0 448 0H45Q42 0 40 -2Q37 -4 37 -6Q37 -9 39 -10Q41 -12 47 -13L104 -24Q117 -26 123 -34Q128 -42 128 -54V-785Q128 -791 125 -794Q122 -798 115 -798H50Q45 -798 43 -800Q41 -802 41 -805Q41 -808 43 -810Q46 -811 49 -812L336 -892Q345 -895 348 -895Q352 -896 356 -896Q361 -896 364 -893Q367 -889 367 -884ZM243 -1022Q180 -1022 140 -1064Q101 -1106 101 -1166Q101 -1227 141 -1269Q180 -1311 243 -1311Q306 -1311 347 -1269Q387 -1227 387 -1166Q387 -1106 346 -1064Q306 -1022 243 -1022Z"/><path class="wk" style="animation-delay:3.70s" fill="#27395c" d="M367 -884V-55Q367 -42 372 -34Q378 -26 391 -24L446 -14Q452 -14 454 -11Q456 -9 456 -6Q456 -4 454 -2Q452 0 448 0H45Q42 0 40 -2Q37 -4 37 -6Q37 -9 39 -10Q41 -12 47 -13L104 -24Q117 -26 123 -34Q128 -42 128 -54V-785Q128 -791 125 -794Q122 -798 115 -798H50Q45 -798 43 -800Q41 -802 41 -805Q41 -808 43 -810Q46 -811 49 -812L336 -892Q345 -895 348 -895Q352 -896 356 -896Q361 -896 364 -893Q367 -889 367 -884ZM243 -1022Q180 -1022 140 -1064Q101 -1106 101 -1166Q101 -1227 141 -1269Q180 -1311 243 -1311Q306 -1311 347 -1269Q387 -1227 387 -1166Q387 -1106 346 -1064Q306 -1022 243 -1022Z"/></g></svg>`;
const TOUR_IC={
 hello:'',
 home:'<svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 9.5H6.5v11h11v-11h-2"/><path d="M12 14V2.8M8.8 6 12 2.8 15.2 6"/></svg>',
 pen:'<svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8.5" r="4"/><path d="M4.5 20.5c1.2-3.8 4-5.7 7.5-5.7s6.3 1.9 7.5 5.7"/></svg>',
 shelf:'<svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4.5v15M8.5 4.5v15M13 5.2l4.6 14.3"/><path d="M2.5 20.5h19"/></svg>',
 start:'<svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v9M7.5 12h9"/></svg>',
 write:'<svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3.5h10l4 4v13H5z"/><path d="M15 3.5v4h4M8 11.5h8M8 15h8M8 18.5h5"/></svg>',
 react:'<svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5a2 2 0 0 1 2-2h2.2l1.5-2h5.6l1.5 2h2.2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.8" r="3.6"/></svg>',
 place:'<svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21.5s-6.5-6.2-6.5-11.5a6.5 6.5 0 0 1 13 0c0 5.3-6.5 11.5-6.5 11.5z"/><circle cx="12" cy="10" r="2.4"/></svg>',
 bell:'<svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/></svg>',
 safe:'<svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.8l7.5 3v5.7c0 4.6-3.1 8.2-7.5 9.7-4.4-1.5-7.5-5.1-7.5-9.7V5.8z"/><path d="M8.8 12.2l2.3 2.3 4.2-4.6"/></svg>'
};
// 最初の流れ（2026-12-22 ユーザー決定）：アカウント → ペンネーム →「1日を見てみよう」（物語の1枚目）→ 物語 → 輪を長押し →「使い方を説明するね！」→ 説明書の基本編
const intro={ring:false};
const introOn=()=>!!ls.get('intro',0)&&!ls.get('tourSeen',0);
function startStory(){location.href='story.html?first=1&v='+Date.now()}
function showRing(){
  // 最初のようこそ案内と同じ、封ろうにスタンプを押しこむ動き（見た目は #tour .seal の決まりをそのまま使う。2026-12-22 ユーザー決定）
  intro.ring=true;const el=document.createElement('div');el.id='wel';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','はじめる');
  el.innerHTML=`<h1 class="w1">ここからは、<br>あなたの番。</h1><div id="tour" class="inw"><div class="seal" role="button" tabindex="0" aria-label="長押しして、はじめる"><div class="core"><img class="rk" src="mark.png" alt=""><img class="wx" src="wax-a.webp" alt=""><div class="stp"><img src="stamp-g2.webp" alt=""></div><div class="wnd"><b></b>${Array.from({length:14},(_,k)=>`<i style="--a:${k*360/14+(k%2)*9}deg;--l:${22+(k%3)*12}px"></i>`).join('')}</div><div class="stm">${Array.from({length:9},(_,k)=>`<i style="--a:${k*40+12}deg;--dl:${(k%3)*.35+k*.05}s"></i>`).join('')}</div></div></div></div><p class="wh">長押し</p><p class="w2" role="status"></p>`;
  document.body.appendChild(el);requestAnimationFrame(()=>requestAnimationFrame(()=>el.classList.add('on')));
  const seal=el.querySelector('.seal'),DROP=420,DUR=1150;let t0=0,raf=0,hit=false,done=false,held=false,lastTick=0;
  const setF=f=>{seal.style.setProperty('--fx',f%6);seal.style.setProperty('--fy',(f/6)|0)};
  const tick=now=>{if(!hit)setF(Math.max(0,Math.min(29,Math.floor((now-t0)/DROP*30))));if(!hit&&now-t0>=DROP){hit=true;hap(2);seal.classList.add('hit')}
    const p=Math.max(0,Math.min(1,(now-t0-DROP)/DUR));seal.style.setProperty('--p',p);
    if(navigator.vibrate&&hit&&now-lastTick>150-110*p){lastTick=now;navigator.vibrate(8)}
    if(p>=1){fin();return}raf=requestAnimationFrame(tick)};
  const down=e=>{if(done||held)return;if(e.cancelable)e.preventDefault();held=true;hit=false;setF(0);seal.classList.remove('hit');seal.classList.add('hold');el.classList.add('hold');t0=performance.now();raf=requestAnimationFrame(tick)};
  const up=()=>{if(done||!held)return;held=false;cancelAnimationFrame(raf);hit=false;seal.classList.remove('hold','hit');el.classList.remove('hold');seal.style.setProperty('--p',0)};
  const fin=()=>{done=true;hap(3);ls.set('tourSeen',1);ls.set('intro',0);el.classList.remove('hold');el.classList.add('go');
    const t1=performance.now()+80,lift=n=>{const u=Math.max(0,(n-t1)/380);setF(Math.max(0,29-Math.floor(u*u*30)));if(u<1)requestAnimationFrame(lift)};requestAnimationFrame(lift);
    seal.classList.add('pop');
    setTimeout(()=>{el.querySelector('.w2').textContent='使い方を説明するね！';el.classList.add('say')},RM?0:640);
    setTimeout(()=>el.classList.add('bye'),2500);setTimeout(()=>{location.href='guide.html?first=1'},2850)};
  el.addEventListener('touchstart',down,{passive:false});el.addEventListener('touchend',up);el.addEventListener('touchcancel',up);
  el.addEventListener('mousedown',e=>{if(!('ontouchstart' in window))down(e)});addEventListener('mouseup',()=>{if(!('ontouchstart' in window))up()});
  el.addEventListener('contextmenu',e=>e.preventDefault());
  seal.onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&!done){e.preventDefault();cancelAnimationFrame(raf);seal.classList.add('hit');fin()}};
}
function tourPages(){
  // 使い方は物語（story.html）に移した。ここは「ホーム画面に追加」の案内だけ（2026-12-20）
  const ios=/iPhone|iPad|iPod/.test(navigator.userAgent);
  return [['home','まず、ホーム画面へ',ios?'Safariの共有ボタン →<br>「ホーム画面に追加」':'メニュー →「ホーム画面に追加」']];
}
// 震え（Androidのみ。iPhoneのブラウザは震わせられない）
function hap(n=1){if(navigator.vibrate)navigator.vibrate(n>1?[18,40,30]:10)}

// 案内のイラスト（実際の画面を小さく描き、押す所に指の印）
const FG=(x,y)=>`<g class="fg" transform="translate(${x} ${y})"><circle class="fgp" r="16"/><circle r="8" fill="#8e2430" stroke="#fff" stroke-width="2.5"/></g>`;
const ILL_BG=(inner)=>`<svg class="illsvg" viewBox="0 0 220 260" width="220" height="260" aria-hidden="true"><rect x="1" y="1" width="218" height="258" rx="26" fill="#f5f3ef"/><g font-family="-apple-system,'Hiragino Sans',sans-serif" font-weight="700">${inner}</g></svg>`;
const TAB=(on)=>{const L=['ホーム','本棚','みんなの日記','はじめる'];return `<rect x="1" y="214" width="218" height="45" rx="0" fill="#fff"/><path d="M1 214h218" stroke="#e5e1da"/>${L.map((l,k)=>`<rect x="${18+k*52}" y="222" width="16" height="16" rx="4" fill="${k===on?'#8e2430':'#b9b4ac'}"/><text x="${26+k*52}" y="251" font-size="8.5" text-anchor="middle" fill="${k===on?'#8e2430':'#8a857d'}">${l}</text>`).join('')}`};
const ROW=(y,name,sub,hot)=>`<rect x="14" y="${y}" width="192" height="40" rx="10" fill="#fff"/><circle cx="34" cy="${y+20}" r="11" fill="${hot?'#8e2430':'#c9c3ba'}"/><text x="52" y="${y+17}" font-size="11" fill="#1c1c1e">${name}</text><text x="52" y="${y+31}" font-size="9" fill="${hot?'#8e2430':'#8a857d'}">${sub}</text>`;
const SHOT=(k,x,y)=>`<div class="shot"><img src="tour/${k}.webp" alt="" draggable="false"><span class="fgd" style="left:${x}%;top:${y}%"></span></div>`;
const ILL={
 home:ILL_BG(`<rect x="14" y="20" width="192" height="120" rx="12" fill="#fff"/><text x="110" y="86" font-size="13" text-anchor="middle" fill="#8a857d">${location.host}</text><rect x="1" y="160" width="218" height="99" rx="0" fill="#fff"/><path d="M1 160h218" stroke="#e5e1da"/><rect x="24" y="176" width="172" height="34" rx="9" fill="#f2efe9"/><text x="70" y="198" font-size="11" fill="#1c1c1e">ホーム画面に追加</text><rect x="44" y="185" width="16" height="16" rx="4" fill="none" stroke="#1c1c1e" stroke-width="1.6"/><path d="M52 189v8M48 193h8" stroke="#1c1c1e" stroke-width="1.6"/><g transform="translate(101 222)" fill="none" stroke="#2f6fd6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8v13h12V8"/><path d="M9 1v13M5 5l4-4 4 4"/></g>${FG(178,201)}`),
 tonight:SHOT('tonight',26.4,56.1),
 start:SHOT('start',90.8,11.1),
 write:SHOT('write',50,96.3),
 shelf:SHOT('shelf',50,88.9),
 place:SHOT('place',48.5,50.7),
 safe:SHOT('safe',50,78.2),
};
let tourDone=null;
function showTour(){
  // 物語は1枚の画面として開く（iPhoneでは枠の中だと長押しが届かないため）
  if(!tourDone)tourDone=new Promise(()=>{});
  location.href='story.html?v='+Date.now();
  return tourDone;
}
function showTourOld(only){
  if(document.getElementById('tour'))return tourDone;
  let pages=tourPages();if(only)pages=pages.filter(p=>only.includes(p[0]));let i=0,fin;tourDone=new Promise(r=>fin=r);
  const el=document.createElement('div');el.id='tour';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');document.body.appendChild(el);
  const close=()=>{ls.set('tourSeen',1);el.classList.add('out');setTimeout(()=>{el.remove();fin()},380)};
  const R=78,C=2*Math.PI*R;
  const draw=()=>{const [ic,t,b]=pages[i],last=i===pages.length-1;
    el.innerHTML=`<div class="tbar"><span class="tnum">${pages.length>1?`${i+1} / ${pages.length}`:""}</span>${last?'':'<button class="tskip" id="tSkip">スキップ</button>'}</div>
     <div class="tbody sl-n">
      ${ILL[ic]?`<div class="seal ill" role="button" tabindex="0" aria-label="次へ">${ILL[ic]}<div class="hbar"><i></i></div><div class="sparks">${Array.from({length:14},(_,k)=>`<i style="--a:${k*360/14}deg;--d:${110+(k%3)*24}px"></i>`).join('')}</div></div>`:`<div class="seal" role="button" tabindex="0" aria-label="${last?'はじめる':'次へ'}">
       <svg class="ring" viewBox="0 0 200 200"><circle cx="100" cy="100" r="${R}" class="rbg"/><circle cx="100" cy="100" r="${R}" class="rfg" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg>
       <div class="core"><img class="rk" src="mark.png" alt=""><img class="wx" src="wax-a.webp" alt=""><div class="stp"><img src="stamp-g2.webp" alt=""></div><div class="wnd"><b></b>${Array.from({length:14},(_,k)=>`<i style="--a:${k*360/14+(k%2)*9}deg;--l:${22+(k%3)*12}px"></i>`).join('')}</div><div class="stm">${Array.from({length:9},(_,k)=>`<i style="--a:${k*40+12}deg;--dl:${(k%3)*.35+k*.05}s"></i>`).join('')}</div></div>
       <div class="sparks">${Array.from({length:14},(_,k)=>`<i style="--a:${k*360/14}deg;--d:${70+(k%3)*22}px"></i>`).join('')}</div>
      </div>`}
      <h1>${t}</h1><p>${b}</p></div>
     <div class="thint">${last?'どこでも長押しで、はじめる':'どこでも長押しで、次へ'}</div>`;
    const seal=el.querySelector('.seal'),rg=el.querySelector('.rfg'),hint=el.querySelector('.thint');let t0=0,raf=0,lastTick=0,done=false,ready=false;
    const DROP=ILL[ic]?0:420,DUR=ILL[ic]?1100:1150;let hit=false;
    const setF=f=>{seal.style.setProperty('--fx',f%6);seal.style.setProperty('--fy',(f/6)|0)};
    const tick=now=>{if(DROP&&!hit)setF(Math.min(29,Math.floor((now-t0)/DROP*30)));if(DROP&&!hit&&now-t0>=DROP){hit=true;hap(2);seal.classList.add('hit')}const p=Math.max(0,Math.min(1,(now-t0-DROP)/DUR));if(rg)rg.style.strokeDashoffset=C*(1-p);seal.style.setProperty('--p',p);
      const gap=150-110*p;if(navigator.vibrate&&(hit||!DROP)&&now-lastTick>gap){lastTick=now;navigator.vibrate(8)}
      if(p>=1){pop();return}
      raf=requestAnimationFrame(tick)};
    const pop=()=>{done=true;hap(3);if(DROP){const t1=performance.now()+80;const up=n=>{const u=Math.max(0,(n-t1)/380);setF(Math.max(0,29-Math.floor(u*u*30)));if(u<1)requestAnimationFrame(up)};requestAnimationFrame(up)}seal.classList.remove('ready');seal.classList.add('pop');setTimeout(()=>{if(last)close();else{i++;draw()}},seal.classList.contains('ill')?520:1320)};
    const down=e=>{if(done)return;e.preventDefault();hit=false;setF(0);seal.classList.remove('hit');seal.classList.add('hold');t0=performance.now();lastTick=0;ready=false;raf=requestAnimationFrame(tick)};
    const up=e=>{if(done)return;cancelAnimationFrame(raf);if(ready&&e&&e.type==='pointerup'){pop();return}ready=false;seal.classList.remove('ready');hint.textContent=last?'どこでも長押しで、はじめる':'どこでも長押しで、次へ';seal.classList.remove('hold','hit');hit=false;seal.style.setProperty('--p',0);if(rg){rg.style.transition='stroke-dashoffset .3s';rg.style.strokeDashoffset=C;setTimeout(()=>rg.style.transition='',300)}};
    el.onpointerdown=e=>{if(e.target.closest('.tskip'))return;down(e)};el.onpointerup=up;el.onpointercancel=up;
    el.oncontextmenu=e=>e.preventDefault();
    seal.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(last)close();else{i++;draw()}}});
    el.querySelector('#tSkip')&&(el.querySelector('#tSkip').onclick=close);
  };
  draw();return tourDone;
}
if((/^#d-[A-Za-z0-9]{6}$/.test(location.hash)||FL.test(location.hash.slice(1)))&&!ls.get('tourSeen',0))ls.set('after',location.hash.slice(1));
if(location.hash==='#storydone'){history.replaceState(null,'',location.pathname+location.search);showRing()}
else if(location.hash==='#guidedone')history.replaceState(null,'',location.pathname+location.search);

(async()=>{
  if(!CFG.url||!CFG.key||!window.supabase){failMsg=window.supabase?NOSETUP:NOCONN;route();return}
  sb=window.supabase.createClient(CFG.url,CFG.key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  try{
    let {data:{session}}=await sb.auth.getSession();
    // 前のアドレス：まだメールのない人は、ここで先にアカウントをつくる（記録がこの端末のログインにしか結びついていないため）。それから新しいほうへ
    if(MOVED){const anon=!!session?.user?.is_anonymous;if(anon){hideSplash();await authGate(session)}
      if(anon||STANDALONE){hideSplash();movedGate()}else location.replace(MOVED+location.hash);return}
    if(!session||session.user?.is_anonymous){if(!session)await guestPeek();hideSplash();session=await authGate(session)}
    user=session.user;me=user.id;acctOK=true;
  }catch(e){console.error(e);failMsg=NOCONN+'（ログインできませんでした）';route();hideSplash();return}
  sb.auth.onAuthStateChange((ev,s)=>{if(s?.user){user=s.user;if(s.user.id!==me)location.reload()}else if(ev==='SIGNED_OUT'&&me){forgetPhotos().finally(()=>location.replace(location.pathname))}});
  if(/access_token=|error_description=/.test(location.hash))history.replaceState(null,'',location.pathname+location.search);
  let needTerms=false,hasBirth=false;
  // 電波が弱くて読めないときに、はじめての人とまちがえない。読めるまで先に進まない（2026-12-24 総点検72）
  for(let n=0;;n++){
    try{
      const [stt,bn,ok,rd]=await Promise.all([rpc('my_status'),sb.from('bans').select('*').eq('user_id',me).maybeSingle(),loadProfiles([me],true),rpc('my_reads').catch(()=>null)]);
      if(!stt||bn.error||!ok)throw NETERR;
      isOwner=!!stt.admin;noAdminYet=!stt.has_admin;approved=!!stt.approved;needTerms=stt.terms===false||stt.words===false;hasBirth=!!stt.birth;mergeReads(rd);
      if(bn.data){amBanned=!bn.data.until||Date.parse(bn.data.until)>Date.now();banUntil=bn.data.until?Date.parse(bn.data.until):null}
      break}catch(e){console.warn(e);if(n<2){await wait(700*(n+1));continue}
      hideSplash();await new Promise(r=>{const o=document.createElement('div');o.id='maint';o.innerHTML='<b>つながりませんでした</b><button class="btn" style="width:auto;padding:0 24px;margin-top:8px">もう一度読みこむ</button>';document.body.append(o);const go=()=>{removeEventListener('online',go);o.remove();r()};o.querySelector('button').onclick=go;addEventListener('online',go)});n=0}}
  if(needTerms){hideSplash();await termsGate(hasBirth)}
  // だれでも使える：同意まで済んだ人をその場で入れる。サーバーの直しがまだのときは、今までどおり合言葉が要る
  if(!approved){try{approved=!!(await rpc('join_open'))}catch(e){console.warn(e)}}
  try{ADMINS=new Set((await rpc('admin_ids'))||[])}catch(e){}loadDays().then(refreshTop);
  if(!isOwner){try{const mt=await sb.from('app_settings').select('value').eq('key','maintenance').maybeSingle();const v=mt.data?.value;if(v&&v.on){document.body.insertAdjacentHTML('beforeend',`<div id="maint"><b>ただいまメンテナンス中です</b><p>${esc(v.msg||'しばらくしてからひらいてください。')}</p></div>`)}}catch(e){}}
  if(isOwner&&ls.get('testmode',false)){TEST=true;TOFF=+ls.get('testoff',0)||0;try{await rpc('admin_test_off',{p_off:TOFF})}catch(e){}if(TOFF)Date.now=()=>_realNow()+TOFF*864e5;document.body.insertAdjacentHTML('afterbegin',`<div class="testbar">テストモード中${TOFF?`・${TOFF}日後の世界`:''}</div>`)}
  syncTz();
  if(pushIsOn()||(ls.get('pushWas','')===me&&PUSH_OK&&Notification.permission==='granted'))pushSave(false).catch(e=>console.warn(e));ls.set('pushWas','');
  try{const bl=await q(sb.from('blocks').select('blocked').eq('blocker',me));blocks=bl.map(x=>x.blocked)}catch(e){}
  try{const ns=await q(sb.from('notices').select('*').eq('user_id',me).eq('seen',false).order('at'));
    if(ns.length){setTimeout(async()=>{rpc('mark_notices_seen',{p_ids:ns.map(x=>x.id)}).catch(()=>{});await explain(ns.map(x=>'<b>'+esc({nudge:'あなたの番です',invite:'ノートへの招待',info:'ノートのお知らせ',warn:'管理人からの注意',result:'お知らせへの対応',ban:'利用の停止',unban:'利用の再開'}[x.kind]||'管理人から')+'</b>'+esc(x.body)).join('<br><br>'));showNews()},600)}else setTimeout(showNews,600)}catch(e){setTimeout(showNews,600)}
  if(myProf().name&&!ls.get('intro',0))ls.set('tourSeen',1);
  ready=true;
  if(!introOn()){const af=ls.get('after','');if(af&&myProf().name){ls.set('after','');if(!/^[df]-/.test(location.hash.slice(1)))history.replaceState(null,'','#'+af)}}
  route();hideSplash();if(introOn()&&!intro.ring&&myProf().name&&!FL.test(location.hash.slice(1)))startStory();
})();
// 書いている途中・写真を選んでいる途中・動きの途中は、新しい版に読みこみ直さない（下の check が見る。2026-12-24 総点検71）
window.__busy=()=>{const a=document.activeElement;return (view==='diary'&&!!cur.writing)||view==='today'||view==='first'||!!document.querySelector('#lt,#crp,#wel,#dlg.on,#sheet.on,.fx')||[...document.querySelectorAll('#gate input')].some(e=>e.value)||!!actBtn||!!(a&&/^(INPUT|TEXTAREA)$/.test(a.tagName)&&a.value)};
}

// 新しい版が出ていたら自動で読みこみ直す（ホーム画面のアプリに古い版が残らないように）
(function(){const mine=(document.querySelector('script[src^="app.js"]')||{}).getAttribute?.('src')||'';let busy=false;
  async function check(){if(busy||!mine.includes('?v='))return;busy=true;try{const t=await (await fetch('./?u='+Date.now(),{cache:'no-store'})).text();const m=t.match(/app\.js\?v=(\d+)/);const mv=+((mine.match(/v=(\d+)/)||[])[1]||0);if(m&&+m[1]>mv&&!sessionStorage.getItem('upd:'+m[0])){if(writing()){pending=true}else{pending=false;sessionStorage.setItem('upd:'+m[0],'1');location.replace(location.pathname+'?r='+Date.now()+location.hash)}}}catch(e){}busy=false}
  // 書いている途中（日記・デイリーレター・コメント・小窓）は読みこみ直さず、画面を移ったときにもう一度見る（2026-12-22）
  let pending=false;const writing=()=>!window.__busy||window.__busy();
  addEventListener('hashchange',()=>{if(pending)setTimeout(check,600)});
  setTimeout(check,1500);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')check()});})();

