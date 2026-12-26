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

// 画面が呼ぶサーバーの関数が、supabase/schema.sql（本番と同じ内容）にあるかを確かめる（2026-12-26 点検58）
// ない関数があるまま公開すると、本番に SQL が入るまでのあいだ、その画面がエラーになる。SQL を本番に入れてから公開する
import { readdirSync } from 'node:fs';
const schema = readFileSync(at('supabase/schema.sql'), 'utf8');
const called = new Set();
for (const f of readdirSync(at('js'))) {
  if (!f.endsWith('.js')) continue;
  for (const m of readFileSync(at('js/' + f), 'utf8').matchAll(/\b(?:rpc|rpcAll|say)\(\s*'([a-z_][a-z0-9_]*)'/g)) called.add(m[1]);
}
const missing = [...called].filter(fn => !new RegExp(`function\\s+public\\.${fn}\\s*\\(`).test(schema)).sort();
if (missing.length) {
  console.log('\n注意：画面が呼ぶ関数のうち、supabase/schema.sql にないもの：' + missing.join('、'));
  console.log('本番に SQL を入れて schema.sql を直してから、公開してください。');
}

// 別々のファイルに同じ名前の関数がないかを確かめる（2026-12-26 点検）
// js/ のファイルは名前を分け合うので、同じ名前があると、あとに読んだほうが前のほうを消し、前の画面が動かなくなる
const seen = {};
for (const [, f] of html['index.html'].matchAll(/<script src="(js\/[\w.-]+\.js)\?/g))
  for (const m of readFileSync(at(f), 'utf8').matchAll(/^(?:async )?function\*? ([\w$]+)/gm)) (seen[m[1]] ??= []).push(f);
const twice = Object.entries(seen).filter(([, fs]) => fs.length > 1);
if (twice.length) {
  console.log('\n注意：同じ名前の関数が2つあります：' + twice.map(([n, fs]) => `${n}（${fs.join('、')}）`).join('、'));
  console.log('あとに読むほうの名前を変えてから、公開してください。');
  process.exitCode = 1;
}
