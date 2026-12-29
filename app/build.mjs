// アプリに入れる画面を www に集める。ウェブ版と同じファイルを使い、アプリだけの違いは config.js に足す
import { cpSync, rmSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..'), www = join(here, 'www');
const SKIP = new Set(['app', 'supabase', 'tools', 'worker', 'node_modules', 'README.md', 'CLAUDE.md', 'wrangler.jsonc', 'sw.js', 'manifest.webmanifest']);
rmSync(www, { recursive: true, force: true });
mkdirSync(www);
for (const f of readdirSync(root)) if (!f.startsWith('.') && !SKIP.has(f)) cpSync(join(root, f), join(www, f), { recursive: true });

// 友だちに送るリンクと写真は、アプリの中からでもウェブのアドレスを使う
const HOME = 'https://app.duari.workers.dev/';
const cfg = readFileSync(join(www, 'config.js'), 'utf8');
if (!cfg.includes("appUrl: ''")) throw new Error('config.js の appUrl が見つかりません');
writeFileSync(join(www, 'config.js'), cfg.replace("appUrl: ''", `appUrl: '${HOME}'`));

// 組み立ての確かめのときだけ、調べる印を入れる
if (process.env.PROBE) {
  cpSync(join(here, 'probe.js'), join(www, 'probe.js'));
  const h = join(www, 'index.html');
  const s = readFileSync(h, 'utf8'), t = s.replace(/<script src="js\/base\.js[^>]*><\/script>/, '$&\n<script src="probe.js"></script>');
  if (t === s) throw new Error('index.html の js/base.js が見つかりません');
  writeFileSync(h, t);
}
