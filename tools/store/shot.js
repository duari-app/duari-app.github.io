// 立体の街は重いので、dpr を下げて長く待つ
// 5枚に使う画面を撮る： node shot.js 名前[,名前]（名前がなければ全部）。できた絵は /tmp/g/shots
const {chromium}=require('playwright'),fs=require('fs');process.env.PT=8300+Math.floor(Math.random()*600);const E=require('./env.js');(async()=>{const s=await E.serve(),b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const D='2026-12-28T',Z='+09:00',O='/tmp/g/shots/';fs.mkdirSync(O,{recursive:true});
const bits=[['8:10','息が白い。'],['12:30','学食のカレー、今日は大盛り。'],['16:40','バスを1本のがしたら、夕焼けがきれいだった。']].map(([tm,body],i)=>({id:'b'+i,day:'2026-12-28',tm,body,photo:null}));
const rd={ltRead:['p-u-mio','p-u-sora','p-u-yu'],ltPlay:['p-u-mio','p-u-sora','p-u-yu']},op={'opened-K7Q2MP':{1:1,2:1}};
const J={h1:[{wrote:1},'home',D+'20:59:00'+Z,{ls:rd}],'op-a':[{home:'open'},'home',D+'21:00:30'+Z,{}],letter:[{home:'open'},'home',D+'21:04:00'+Z,{ls:rd}],today:[{bits},'today',D+'18:42:00'+Z,{}],
 noteA:[{duo:1,me:'u-mio'},'d-K7Q2MP','2026-12-27T19:42:00'+Z,{ls:op}],noteB:[{duo:2},'d-K7Q2MP',D+'18:42:00'+Z,{ls:op}],lm:[{oka:1,here:1},'lm-11111111-1111-4111-8111-111111111111',D+'15:10:00'+Z,{stub:'stub-place.js',wait:20000,dpr:3}]};
for(const k of process.argv[2]?process.argv[2].split(','):Object.keys(J)){const [S,hash,time,x]=J[k];const {c,p}=await E.open(b,{...S,noreq:1},{nat:1,w:440,h:894,dpr:4,wait:7000,hash,time,...x});
if(k==='letter'){await p.click('[data-lt="p-u-mio"]');await p.waitForTimeout(5000)}
if(k==='lm'){p.on('console',m=>console.log('街',m.text().slice(0,200)));await p.waitForSelector('.lmc i img',{state:'attached',timeout:3e5});await p.waitForTimeout(3000)} // 街が描けるまで待つ
await p.screenshot({path:O+k+'.png',timeout:3e5});console.log(k,(await p.evaluate(()=>document.body.innerText)).replace(/\s+/g,' ').slice(0,90));await c.close()}
await b.close();process.exit()})()
