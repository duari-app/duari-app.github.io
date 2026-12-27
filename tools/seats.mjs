// テスト係の入口（duari-test1〜duari-test7・duari-zagros.pages.dev）を Cloudflare Pages に置く。中身は worker/seat.js
// main を公開するとき、wrangler.jsonc の build から動く。ほかの枝や手元では何もしない。失敗しても、本番の公開は止めない
// 公開に使う Cloudflare の API トークンに「Cloudflare Pages：編集」の権限が要る
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const code = readFileSync(new URL('../worker/seat.js', import.meta.url));
const conf = { compatibility_date: '2026-12-01', pages_build_output_dir: './out', services: [{ binding: 'APP', service: 'app' }] };
const ver = createHash('sha256').update(code).update(JSON.stringify(conf)).digest('hex').slice(0, 12);

// app の公開用に決められた名前と札は、入口には使わない
const { WRANGLER_CI_OVERRIDE_NAME, WRANGLER_CI_MATCH_TAG, ...env } = process.env;
const wrangler = (cwd, ...args) =>
  new Promise((ok, ng) => {
    const p = spawn('npx', ['--yes', 'wrangler', ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    for (const s of [p.stdout, p.stderr]) s.on('data', d => (out += d));
    p.on('error', ng);
    p.on('close', c => (c ? ng(new Error(out.slice(-1500))) : ok()));
  });

// 置く物を、1つの入口ごとに別の場所へ用意する
export function pack(name) {
  const dir = mkdtempSync(join(tmpdir(), name + '-'));
  mkdirSync(join(dir, 'out'));
  writeFileSync(join(dir, 'out/_worker.js'), code);
  writeFileSync(join(dir, 'wrangler.json'), JSON.stringify({ name, ...conf, vars: { VER: ver } }));
  return dir;
}

async function seat(name) {
  const r = await fetch(`https://${name}.pages.dev/`, { redirect: 'manual', signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (r?.headers.get('x-duari-seat') === ver) return 'そのまま';
  const dir = pack(name);
  await wrangler(dir, 'pages', 'project', 'create', name, '--production-branch', 'main').catch(e => {
    if (!/already exists/i.test(e.message)) throw e;
  });
  await wrangler(dir, 'pages', 'deploy', '--project-name', name, '--branch', 'main', '--commit-dirty=true');
  return '置いた';
}

if (process.env.WORKERS_CI_BRANCH === 'main')
  for (const n of ['test1', 'test2', 'test3', 'test4', 'test5', 'test6', 'test7', 'zagros'])
    try {
      console.log(`${n}: ` + (await seat('duari-' + n)));
    } catch (e) {
      console.error(`${n}: 置けませんでした。残りもやめます。`, e.message);
      break; // 権限がないときなどは、ほかも同じ理由で置けない
    }
