// Duari：地図の駅・名所の印を Wikidata から取って返す。結果は7日間とっておく。
// （OpenStreetMap の Overpass は共用サーバーの混雑・利用制限で使えないため）
const SB = Deno.env.get('SUPABASE_URL')!;
const KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'access-control-allow-methods': 'GET, OPTIONS',
};
const json = (b: unknown, s = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'content-type': 'application/json', ...extra } });

// 駅・地下鉄駅・名所・博物館・公園・庭園・スタジアム・大学・城・塔・高層ビル・展望台・寺・神社・教会堂・動物園・水族館・遊園地
const CLASSES = 'Q55488 Q928830 Q570116 Q33506 Q22698 Q1107656 Q483110 Q3918 Q23413 Q12518 Q11303 Q1440300 Q44539 Q845945 Q2977 Q43501 Q2281788 Q194195 Q207694 Q4989906'
  .split(' ').map((c) => 'wd:' + c).join(' ');

function sparql(s: number, w: number, n: number, e: number) {
  return `SELECT ?item ?ja ?en ?loc ?cls WHERE {
 SERVICE wikibase:box { ?item wdt:P625 ?loc .
  bd:serviceParam wikibase:cornerSouthWest "Point(${w} ${s})"^^geo:wktLiteral .
  bd:serviceParam wikibase:cornerNorthEast "Point(${e} ${n})"^^geo:wktLiteral . }
 ?item wdt:P31 ?cls . VALUES ?cls { ${CLASSES} }
 FILTER NOT EXISTS { ?item wdt:P576 ?end }
 OPTIONAL { ?item rdfs:label ?ja FILTER(lang(?ja)="ja") }
 OPTIONAL { ?item rdfs:label ?en FILTER(lang(?en)="en") }
} LIMIT 3000`;
}

async function cacheGet(k: string, days = 7) {
  const r = await fetch(`${SB}/rest/v1/poi_cache?key=eq.${encodeURIComponent(k)}&at=gt.${new Date(Date.now() - days * 864e5).toISOString()}&select=data`,
    { headers: { apikey: KEY, authorization: `Bearer ${KEY}` } });
  if (!r.ok) return null;
  const a = await r.json();
  return a.length ? a[0].data : null;
}
async function cachePut(k: string, data: unknown) {
  await fetch(`${SB}/rest/v1/poi_cache`, {
    method: 'POST',
    headers: { apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json', prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ key: k, data, at: new Date().toISOString() }),
  });
}

// 遠くから見るとき用：1度ごとのます目の中を、0.1度ごとに数えて返す
async function agg(a: number, o: number) {
  const k = `wa:${a},${o}`;
  const hit = await cacheGet(k, 30);
  if (hit) return json({ cells: hit }, 200, { 'cache-control': 'public, max-age=86400' });
  const q = `SELECT ?loc WHERE {
 SERVICE wikibase:box { ?item wdt:P625 ?loc .
  bd:serviceParam wikibase:cornerSouthWest "Point(${o} ${a})"^^geo:wktLiteral .
  bd:serviceParam wikibase:cornerNorthEast "Point(${o + 1} ${a + 1})"^^geo:wktLiteral . }
 ?item wdt:P31 ?cls . VALUES ?cls { ${CLASSES} }
 FILTER NOT EXISTS { ?item wdt:P576 ?end }
} LIMIT 50000`;
  const ctl = new AbortController();
  const tm = setTimeout(() => ctl.abort(), 55000);
  try {
    const r = await fetch('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), {
      headers: { 'user-agent': 'Duari/1.0 (https://duari-app.github.io/)', accept: 'application/sparql-results+json' }, signal: ctl.signal,
    });
    clearTimeout(tm);
    if (!r.ok) return json({ error: 'busy', status: r.status }, 503);
    const d = await r.json();
    const m = new Map<string, { lat: number; lng: number; n: number }>();
    for (const b of d.results.bindings) {
      const p = /Point\(([-\d.eE]+) ([-\d.eE]+)\)/.exec(b.loc.value);
      if (!p) continue;
      const lng = +p[1], lat = +p[2];
      const key = `${Math.floor(lat * 10)},${Math.floor(lng * 10)}`;
      const c = m.get(key) || { lat: 0, lng: 0, n: 0 };
      c.lat += lat; c.lng += lng; c.n++; m.set(key, c);
    }
    const cells = [...m.entries()].map(([key, c]) => ({ key, lat: +(c.lat / c.n).toFixed(4), lng: +(c.lng / c.n).toFixed(4), n: c.n }));
    await cachePut(k, cells);
    return json({ cells }, 200, { 'cache-control': 'public, max-age=86400' });
  } catch (err) {
    return json({ error: 'busy', detail: String(err) }, 503);
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const u = new URL(req.url);
  const ag = (u.searchParams.get('agg') || '').split(',').map(Number);
  if (u.searchParams.get('agg')) {
    if (ag.length !== 2 || !ag.every(Number.isInteger) || Math.abs(ag[0]) > 90 || Math.abs(ag[1]) > 180) return json({ error: 'bad agg' }, 400);
    return agg(ag[0], ag[1]);
  }
  // 0.1度ごとのます目（例 tile=492,-1232 → 北緯49.2〜49.3、西経123.2〜123.1）
  const t = (u.searchParams.get('tile') || '').split(',').map(Number);
  if (t.length !== 2 || !t.every(Number.isInteger) || Math.abs(t[0]) > 900 || Math.abs(t[1]) > 1800) return json({ error: 'bad tile' }, 400);
  const k = `wd:${t[0]},${t[1]}`;
  const hit = await cacheGet(k);
  if (hit) return json({ elements: hit }, 200, { 'cache-control': 'public, max-age=86400' });
  const s = t[0] / 10, w = t[1] / 10, n = (t[0] + 1) / 10, e = (t[1] + 1) / 10;
  try {
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), 40000);
    const r = await fetch('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(sparql(s, w, n, e)), {
      headers: { 'user-agent': 'Duari/1.0 (https://duari-app.github.io/)', accept: 'application/sparql-results+json' },
      signal: ctl.signal,
    });
    clearTimeout(tm);
    if (!r.ok) return json({ error: 'busy', status: r.status }, 503);
    const d = await r.json();
    const seen = new Set<string>();
    const els: unknown[] = [];
    for (const b of d.results.bindings) {
      const id = b.item.value.split('/').pop();
      if (seen.has(id)) continue;
      const m = /Point\(([-\d.eE]+) ([-\d.eE]+)\)/.exec(b.loc.value);
      const name = b.ja?.value || b.en?.value;
      if (!m || !name || /^Q\d+$/.test(name)) continue;
      seen.add(id);
      const cls = b.cls.value.split('/').pop();
      els.push({ type: 'wd', id, lat: +m[2], lon: +m[1], tags: { name, 'name:ja': b.ja?.value, railway: (cls === 'Q55488' || cls === 'Q928830') ? 'station' : undefined } });
    }
    await cachePut(k, els);
    return json({ elements: els }, 200, { 'cache-control': 'public, max-age=86400' });
  } catch (err) {
    return json({ error: 'busy', detail: String(err) }, 503);
  }
});
