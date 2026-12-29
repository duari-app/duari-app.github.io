// app/www（app/build.mjs で作った物）に、撮影用のデータを入れる
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
const at = f => new URL(f, import.meta.url), www = f => at('../../app/www/' + f);
for (const f of ['data.js', 'ios-boot.js', 'stub-place.js', 'stub.js', 'city.webp']) cpSync(at(f), www(f));
const s = readFileSync(www('index.html'), 'utf8'), t = s.replace(/<script src="vendor\/supabase-js[^>]*><\/script>/, '<script src="data.js"></script>\n<script src="ios-boot.js"></script>');
if (t === s) throw new Error('index.html の supabase-js が見つかりません');
writeFileSync(www('index.html'), t);
