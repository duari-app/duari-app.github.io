// 手元で下見の画面を撮る（Chromium）： node shot.js 名前[,名前]（名前がなければ全部）。できた絵は /tmp/g/shots
// 仕上げは .github/workflows/store.yml が、iPhoneのシミュレーターで撮る
const {chromium}=require('playwright'),fs=require('fs');process.env.PT=8300+Math.floor(Math.random()*600);const E=require('./env.js'),{scenes:J}=require('./data.js');(async()=>{const s=await E.serve(),b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const O='/tmp/g/shots/';fs.mkdirSync(O,{recursive:true});
for(const k of process.argv[2]?process.argv[2].split(','):Object.keys(J)){const [S,hash,time,x]=J[k];const {c,p}=await E.open(b,{...S,noreq:1},{nat:1,w:440,h:894,dpr:4,wait:7000,hash,time,...x});
if(k==='letter'){await p.click('[data-lt="p-u-mio"]');await p.waitForTimeout(5000)}
if(k==='lm'){await p.waitForSelector('.lmc i img',{state:'attached',timeout:3e5});await p.waitForTimeout(3000);
if(process.env.CITY)fs.writeFileSync(__dirname+'/city.webp',Buffer.from(await p.evaluate(async()=>{const im=document.querySelector('.lmc i img'),c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;c.getContext('2d').drawImage(im,0,0);return c.toDataURL('image/webp',.92).split(',')[1]}),'base64'))}
await p.screenshot({path:O+k+'.png',timeout:3e5});console.log(k,(await p.evaluate(()=>document.body.innerText)).replace(/\s+/g,' ').slice(0,90));await c.close()}
await b.close();process.exit()})()
