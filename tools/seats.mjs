// テスト係の入口（test1〜test7・zagros.duari.workers.dev）を Cloudflare に置く。中身は worker/seat.js
// main を公開するとき、wrangler.jsonc の build から動く。ほかの枝や手元では何もしない。失敗しても、本番の公開は止めない
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const file = f => new URL('../worker/' + f, import.meta.url);
const ver = createHash('sha256').update(readFileSync(file('seat.js'))).update(readFileSync(file('seat.jsonc'))).digest('hex').slice(0, 12);

// app の公開用に決められた名前と札は、入口には使わない（使うと、入口が app の名前で置かれてしまう）
const { WRANGLER_CI_OVERRIDE_NAME, WRANGLER_CI_MATCH_TAG, ...env } = process.env;

async function seat(name) {
  const r = await fetch(`https://${name}.duari.workers.dev/`, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
  const now = r.headers.get('x-duari-seat');
  if (now === ver) return 'そのまま';
  if (!now && r.status !== 404) throw new Error(`${name} という別のものがあるため、置かない（${r.status}）`);
  const args = ['wrangler', 'deploy', '-c', 'worker/seat.jsonc', '--name', name, '--var', 'VER:' + ver];
  await new Promise((ok, ng) => {
    const p = spawn('npx', ['--yes', ...args], { cwd: new URL('..', import.meta.url), env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    for (const s of [p.stdout, p.stderr]) s.on('data', d => (out += d));
    p.on('error', ng);
    p.on('close', c => (c ? ng(new Error(out.slice(-1500))) : ok()));
  });
  return '置いた';
}

if (process.env.WORKERS_CI_BRANCH === 'main')
  for (const n of ['test1', 'test2', 'test3', 'test4', 'test5', 'test6', 'test7', 'zagros'])
    try {
      console.log(`${n}: ` + (await seat(n)));
    } catch (e) {
      console.error(`${n}: 置けませんでした。`, e.message);
    }
