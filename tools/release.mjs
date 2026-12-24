// 公開する前に、読みこむファイルの ?v= をまとめて上げる
//   node tools/release.mjs
// 開いたままの端末は、js/app.js の ?v= が今より大きくなったときだけ読み直す。
// だから、数は必ず前より大きくする。かけ離れて大きくすると次が届かないので、今の時刻（秒）を使う。
import { readFileSync, writeFileSync } from 'node:fs';

const at = f => new URL('../' + f, import.meta.url);
const PAGES = ['index.html', 'story.html'];
const OURS = /((?:src|href)="(?:config\.js|(?:js|css)\/[\w.-]+)\?v=)(\d+)/g;

const html = Object.fromEntries(PAGES.map(f => [f, readFileSync(at(f), 'utf8')]));
const last = Math.max(...PAGES.flatMap(f => [...html[f].matchAll(OURS)].map(m => +m[2])));
const v = Math.max(Math.floor(Date.now() / 1000), last + 1);

for (const f of PAGES) writeFileSync(at(f), html[f].replace(OURS, `$1${v}`));
console.log('?v=' + v);
