// 絵文字の一覧（vendor/emoji-ja.json）を作る。新しい絵文字が増えたときだけ使う
//   npm i emojibase-data して、 node tools/emoji.mjs node_modules/emojibase-data
// 中身：8つの組。1つは「絵文字|版（新しいものだけ）|さがす言葉|肌の色5つ（1なら、きまりどおりに作れる）」
import { readFileSync, writeFileSync } from 'node:fs';

const dir = process.argv[2];
const all = JSON.parse(readFileSync(dir + '/ja/data.json', 'utf8'));
const G = [[0], [1], [3], [4], [5], [6], [7, 8], [9]]; // 2 は肌の色などの部品
// 肌の色のきまり：人や手の字のすぐうしろに色を足し、そこにあった FE0F は外す（js/ui.js の toned と同じ）
const toned = (e, n) =>
  e.replace(/(\p{Emoji_Modifier_Base})\uFE0F?/gu, '$1' + String.fromCodePoint(0x1f3fa + n));

const line = e => {
  const L = [1, 2, 3, 4, 5].map(n => (e.skins || []).find(s => s.tone === n)?.emoji);
  const tone = !L[0] ? '' : L.every((s, i) => s === toned(e.emoji, i + 1)) ? '1' : L.join(' ');
  return [e.emoji, e.version >= 12 ? e.version : '', [e.label, ...(e.tags || [])].join(' '), tone].join('|');
};
const out = G.map(g =>
  all
    .filter(e => g.includes(e.group))
    .sort((a, b) => a.order - b.order)
    .map(line)
);
writeFileSync(new URL('../vendor/emoji-ja.json', import.meta.url), JSON.stringify(out));
console.log(out.map(x => x.length).join(' '), '計', out.flat().length);
