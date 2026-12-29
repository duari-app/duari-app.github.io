// Apple にアプリの名札（Bundle ID）と「通知を使う」を登録し、チームIDを次の手順へ渡す。もうあれば何もしない
// 合い鍵は GitHub の Secrets：ASC_KEY（.p8 の中身）・ASC_KEY_ID・ASC_ISSUER_ID
import { sign } from 'node:crypto';
import { appendFileSync } from 'node:fs';

const ID = 'app.duari.duari',
  { ASC_KEY, ASC_KEY_ID, ASC_ISSUER_ID, GITHUB_OUTPUT } = process.env;
for (const [k, v] of Object.entries({ ASC_KEY, ASC_KEY_ID, ASC_ISSUER_ID })) if (!v) throw new Error(`Secrets に ${k} がありません`);
const b = x => Buffer.from(JSON.stringify(x)).toString('base64url'),
  now = Math.floor(Date.now() / 1000),
  head = `${b({ alg: 'ES256', kid: ASC_KEY_ID.trim(), typ: 'JWT' })}.${b({ iss: ASC_ISSUER_ID.trim(), iat: now, exp: now + 600, aud: 'appstoreconnect-v1' })}`,
  token = `${head}.${sign('sha256', Buffer.from(head), { key: ASC_KEY, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
async function api(path, data) {
  const r = await fetch('https://api.appstoreconnect.apple.com/v1/' + path, {
    method: data ? 'POST' : 'GET',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: data && JSON.stringify({ data })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Apple の返事 ${r.status}：${(j.errors || []).map(e => `${e.code} ${e.detail}`).join(' / ')}`);
  return j.data;
}
const find = async () => (await api(`bundleIds?filter[identifier]=${ID}&limit=200`)).find(x => x.attributes.identifier === ID);
const app =
  (await find()) || (await api('bundleIds', { type: 'bundleIds', attributes: { identifier: ID, name: 'Duari', platform: 'IOS' } }));
const caps = await api(`bundleIds/${app.id}/bundleIdCapabilities`);
if (!caps.some(c => c.attributes.capabilityType === 'PUSH_NOTIFICATIONS'))
  await api('bundleIdCapabilities', {
    type: 'bundleIdCapabilities',
    attributes: { capabilityType: 'PUSH_NOTIFICATIONS', settings: [] },
    relationships: { bundleId: { data: { type: 'bundleIds', id: app.id } } }
  });
const store = await api(`apps?filter[bundleId]=${ID}`);
console.log(`名札 ${ID}：あり　通知：オン　App Store Connect のアプリ：${store.length ? 'あり' : 'まだ'}`);
if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `TEAM=${app.attributes.seedId}\nSTORE=${store.length ? 1 : ''}\n`);
