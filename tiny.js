/* ---------- 小さな動き（2026-12-24）----------
   ユーザーが送ってくれた見本（Tiny Motions）を手本に、押した・えらんだ・届いたことが指に伝わる小さな動きを足す。
   決まり：動かすのは大きさ・位置・傾き・透けかただけ（iPhoneでも軽い）。「動きを減らす」の設定では何もしない。
   画面の中身はさわらず、外から見て動きだけを重ねる（app.js の描き直しとぶつからないように） */
(()=>{
const RM=matchMedia('(prefers-reduced-motion: reduce)').matches;if(RM)return;
const SPRING='cubic-bezier(.34,1.56,.64,1)',EASE='cubic-bezier(.32,.72,0,1)';
const live=el=>el&&el.isConnected&&!el.closest('.gho');
// ぽんと弾む（えらんだ・入れた）
const pop=(el,s=1.22)=>{if(!live(el))return;el.animate([{transform:'scale(1)'},{transform:`scale(${s})`,offset:.35},{transform:'scale(.96)',offset:.7},{transform:'scale(1)'}],{duration:420,easing:'ease-out'})};
// まわりに小さな光が散る（お気に入りに入れたとき）
function burst(el){if(!live(el))return;const q=el.getBoundingClientRect();if(!q.width)return;
  const w=document.createElement('div');w.className='tnyb';w.setAttribute('aria-hidden','true');w.style.left=q.left+q.width/2+'px';w.style.top=q.top+q.height/2+'px';w.style.color=getComputedStyle(el).color;
  for(let i=0;i<6;i++){const d=document.createElement('i'),a=i/6*Math.PI*2-Math.PI/2,r=20;w.append(d);
    d.animate([{transform:'translate(-50%,-50%) scale(.4)',opacity:1},{transform:`translate(calc(-50% + ${Math.cos(a)*r}px),calc(-50% + ${Math.sin(a)*r}px)) scale(1)`,opacity:1,offset:.6},{transform:`translate(calc(-50% + ${Math.cos(a)*(r+6)}px),calc(-50% + ${Math.sin(a)*(r+6)}px)) scale(.2)`,opacity:0}],{duration:520,easing:'ease-out',fill:'forwards'})}
  document.body.append(w);setTimeout(()=>w.remove(),560)}

/* 1. えらぶ板（2択・人数）：白い板が、前の所から次の所へすべる */
const segOn=s=>[...s.children].find(c=>c.matches('label:has(input:checked),button.on'));
const segWas=new WeakMap();
const segRec=e=>{const s=e.target.closest&&e.target.closest('.seg');if(s&&live(s)){const a=segOn(s);segWas.set(s,a&&{el:a,x:a.offsetLeft,y:a.offsetTop,w:a.offsetWidth,h:a.offsetHeight})}};
addEventListener('pointerdown',segRec,true);addEventListener('keydown',segRec,true);
function segSlide(s){const o=segWas.get(s);segWas.delete(s);const b=segOn(s);if(!o||!b||o.el===b||!live(s))return;
  s.querySelectorAll(':scope>.segp').forEach(x=>x.remove());
  const p=document.createElement('i');p.className='segp';p.setAttribute('aria-hidden','true');Object.assign(p.style,{left:b.offsetLeft+'px',top:b.offsetTop+'px',width:b.offsetWidth+'px',height:b.offsetHeight+'px'});
  s.prepend(p);s.classList.add('sl');
  const a=p.animate([{transform:`translate(${o.x-b.offsetLeft}px,${o.y-b.offsetTop}px)`,width:o.w+'px'},{transform:'none',width:b.offsetWidth+'px'}],{duration:380,easing:SPRING});
  const end=()=>{if(p.isConnected){p.remove();if(!s.querySelector(':scope>.segp'))s.classList.remove('sl')}};a.finished.then(end,end);setTimeout(end,600)}
addEventListener('change',e=>{const s=e.target.closest('.seg');if(s)segSlide(s)},true);
addEventListener('click',e=>{const s=e.target.closest&&e.target.closest('.seg');if(s&&e.target.closest('button'))requestAnimationFrame(()=>segSlide(s))});

/* 2. チェック・まる（お題をつける、えらぶ一覧）：入れたときにぽんと弾む */
addEventListener('change',e=>{const t=e.target;if(t.matches&&t.matches('input[type=checkbox],input[type=radio]')&&t.checked&&!t.closest('.seg'))pop(t,1.25)},true);

/* 3. 押して入れるボタン（お気に入りの星・今日の天気・リアクションの種類など）：入れたときにぽんと弾む。星は光も散る */
new MutationObserver(ms=>ms.forEach(m=>{const b=m.target;if(m.oldValue==='true'||b.getAttribute('aria-pressed')!=='true')return;
  const i=b.querySelector('svg,img')||b;pop(i,1.3);if(b.matches('.fav'))burst(b)}))
  .observe(document.body,{subtree:true,attributes:true,attributeFilter:['aria-pressed'],attributeOldValue:true});

/* 4. 下のタブ：えらんだタブのアイコンが小さく跳ねる。新しく出た赤い点はぽんと出る */
const bar=document.getElementById('tabbar');
if(bar)new MutationObserver(ms=>ms.forEach(m=>{
  if(m.type==='attributes'){const a=m.target;if(a.tagName==='A'&&a.classList.contains('on')&&!/\bon\b/.test(m.oldValue||'')&&!bar.classList.contains('off')){const i=a.querySelector('svg,span');i&&i.animate([{transform:'none'},{transform:'translateY(-4px) scale(1.12)',offset:.35},{transform:'translateY(1px) scale(.97)',offset:.7},{transform:'none'}],{duration:460,easing:'ease-out'})}}
  else m.addedNodes.forEach(n=>{if(n.nodeType===1&&n.matches('.bd'))n.animate([{transform:'scale(0)'},{transform:'scale(1.35)',offset:.6},{transform:'scale(1)'}],{duration:380,easing:'ease-out'})})
})).observe(bar,{subtree:true,childList:true,attributes:true,attributeFilter:['class'],attributeOldValue:true});

/* 5. お知らせのベル：新しい知らせが来たら、ベルが揺れて赤い点がぽんと出る（同じ知らせで何度も揺らさない） */
let bellHad=null;
function bellCheck(){const b=[...document.querySelectorAll('.nav .bell')].find(live);if(!b)return;const has=!!b.querySelector('.bd');
  if(has&&bellHad!==true){const s=b.querySelector('svg'),d=b.querySelector('.bd');
    s&&s.animate([{transform:'rotate(0)'},{transform:'rotate(16deg)',offset:.15},{transform:'rotate(-13deg)',offset:.32},{transform:'rotate(9deg)',offset:.5},{transform:'rotate(-5deg)',offset:.68},{transform:'rotate(2deg)',offset:.84},{transform:'rotate(0)'}],{duration:760,delay:180,easing:'ease-out'});
    d&&d.animate([{transform:'scale(0)'},{transform:'scale(1.35)',offset:.6},{transform:'scale(1)'}],{duration:380,delay:120,easing:'ease-out',fill:'backwards'})}
  bellHad=has}

/* 6. リアクション：新しく付いたリアクションが、ぽんと出る（開いたときにすでにあったものは動かさない） */
const rxSeen=new Map();
function rxCheck(){document.querySelectorAll('.rx').forEach(r=>{if(!live(r))return;const items=[...r.querySelectorAll('[data-rxinfo]')];if(!items.length&&!r.querySelector('[data-rxadd]'))return;
  const key=(items[0]||r.querySelector('[data-rxadd]')).dataset[items[0]?'rxinfo':'rxadd'].split('|').slice(0,2).join('|');
  const was=rxSeen.get(key),now=new Set(items.map(x=>x.dataset.rxinfo));
  if(was)items.forEach(x=>{if(!was.has(x.dataset.rxinfo)){const i=x.querySelector('.rxi');i&&i.animate([{transform:'scale(.3)',opacity:0},{transform:'scale(1.15)',opacity:1,offset:.6},{transform:'scale(1)',opacity:1}],{duration:460,easing:'ease-out',fill:'backwards'})}});
  rxSeen.set(key,now)})}

let tm=0;const look=()=>{tm=0;bellCheck();rxCheck()};
const app=document.getElementById('app');
if(app)new MutationObserver(()=>{if(!tm)tm=requestAnimationFrame(look)}).observe(app,{childList:true,subtree:true});
})();
