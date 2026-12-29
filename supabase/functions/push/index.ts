// Duari の通知サーバー：5分ごとに呼ばれ、順番待ちの列（push_queue）から取り出してスマホへ届ける
// 送る通知を集めて列に入れるのは、データベースの中の _push_enqueue（2026-12-22）
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";
import { p256 } from "npm:@noble/curves@2.2.0/nist.js";

const BATCH = 200; // 1回に取り出す数
const ROUNDS = 3; // 1回の呼び出しで取り出す回数（計算時間の上限2秒に収める）
const MAX_HOPS = 40; // 続きを自分に頼む回数の上限

// iPhoneアプリの通知（APNs）。合い鍵は Supabase の Secrets に入れる：APNS_KEY（.p8 の中身）・APNS_KEY_ID・APNS_TEAM_ID
const APN_TO = "https://api.push.apple.com/3/device/", APN_APP = "app.duari.duari";
const b64u = (x: Uint8Array | string) =>
  btoa(typeof x === "string" ? x : String.fromCharCode(...x)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
// Apple は、証明書を20分に1回より多く作り直すと断る。この関数は毎回新しく動き出すので、
// 40分ごとの時刻と、同じ中身なら同じ形になる署名を使って、いつ作っても同じ証明書にする
async function apnToken() {
  const der = Uint8Array.from(atob(Deno.env.get("APNS_KEY")!.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
  const d = (await crypto.subtle.exportKey("jwk", key)).d!;
  const secret = Uint8Array.from(atob(d.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const iat = Math.floor(Date.now() / 2400000) * 2400;
  const head = b64u(JSON.stringify({ alg: "ES256", kid: Deno.env.get("APNS_KEY_ID") })) + "." +
    b64u(JSON.stringify({ iss: Deno.env.get("APNS_TEAM_ID"), iat }));
  return head + "." + b64u(p256.sign(new TextEncoder().encode(head), secret));
}
let apnT: Promise<string> | null = null;
async function sendApn(m: Record<string, string>) {
  const r = await fetch(m.endpoint, {
    method: "POST",
    headers: {
      authorization: "bearer " + await (apnT ??= apnToken()),
      "apns-topic": APN_APP,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "apns-expiration": String(Math.floor(Date.now() / 1000) + 60 * 60 * 12),
      // 同じ件の通知は、前のものと入れかえる。Apple の上限は64文字
      ...(m.tag && m.tag.length <= 64 ? { "apns-collapse-id": m.tag } : {}),
    },
    body: JSON.stringify({ aps: { alert: { title: m.title, body: m.body }, sound: "default" }, url: m.url }),
    signal: AbortSignal.timeout(10000),
  });
  const why = r.ok ? (await r.body?.cancel(), "") : (await r.json().catch(() => ({}))).reason;
  if (r.ok) return;
  console.warn("apns", r.status, why);
  // 使えなくなった届け先は 410 にそろえて消す。証明書のまちがい（403）は、直したあとに送り直せるよう列に残す
  const gone = r.status === 410 || why === "BadDeviceToken" || why === "DeviceTokenNotForTopic";
  throw { statusCode: gone ? 410 : r.status === 403 ? 503 : r.status };
}

Deno.serve(async (req) => {
  if (req.headers.get("x-push-secret") !== Deno.env.get("PUSH_SECRET")) {
    return new Response("forbidden", { status: 403 });
  }
  const hop = Number(req.headers.get("x-push-hop")) || 0;
  webpush.setVapidDetails(
    "https://app.duari.workers.dev/",
    Deno.env.get("VAPID_PUBLIC")!,
    Deno.env.get("VAPID_PRIVATE")!,
  );
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  let sent = 0, gone = 0, failed = 0, more = false, queued = true;
  for (let i = 0; i < ROUNDS; i++) {
    const { data, error } = await sb.rpc("_push_take", { p_limit: BATCH });
    let rows = data;
    if (error) {
      // 列の仕組み（2026-12-22-scale.sql）がまだデータベースに無いときは、前の集め方で送る
      if (error.code !== "PGRST202") return new Response("take error: " + error.message, { status: 500 });
      const old = await sb.rpc("_push_collect");
      if (old.error) return new Response("collect error: " + old.error.message, { status: 500 });
      rows = old.data;
      queued = false;
    }
    const list = (rows ?? []) as Record<string, string>[];
    const done: string[] = [];
    await Promise.all(list.map(async (m) => {
      try {
        if (m.endpoint.startsWith(APN_TO)) await sendApn(m);
        else await webpush.sendNotification(
          { endpoint: m.endpoint, keys: { p256dh: m.p256dh, auth: m.auth } },
          JSON.stringify({ title: m.title, body: m.body, url: m.url, tag: m.tag }),
          { TTL: 60 * 60 * 12, timeout: 10000 },
        );
        sent++;
        done.push(m.id);
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode ?? 0;
        if (code === 404 || code === 410) {
          gone++;
          done.push(m.id);
          await sb.from("push_subs").delete().eq("endpoint", m.endpoint);
        } else {
          failed++;
          // 混みあい・つながらないときは列に残し、次の回にもう一度送る。それ以外は送り直しても同じなので消す
          if (code >= 400 && code < 500 && code !== 429) done.push(m.id);
        }
      }
    }));
    if (!queued) break;
    if (done.length) await sb.rpc("_push_done", { p_ids: done });
    more = list.length === BATCH;
    if (!more) break;
  }
  // まだ残っていれば、続きを新しい呼び出しに頼む
  if (more && hop < MAX_HOPS) {
    const next = fetch(Deno.env.get("SUPABASE_URL")! + "/functions/v1/push", {
      method: "POST",
      headers: { "x-push-secret": Deno.env.get("PUSH_SECRET")!, "x-push-hop": String(hop + 1) },
    }).then((r) => r.body?.cancel()).catch(() => {});
    // deno-lint-ignore no-explicit-any
    (globalThis as any).EdgeRuntime?.waitUntil?.(next);
    return Response.json({ sent, gone, failed, hop, more });
  }
  // 使われなくなった写真を少しずつ片づける（2026-12-22）
  let cleaned = 0;
  try {
    const { data: names } = await sb.rpc("_orphan_photos", { p_limit: 50 });
    const list = ((names ?? []) as unknown[]).map((x) => (typeof x === "string" ? x : (x as Record<string, string>)._orphan_photos)).filter(Boolean);
    if (list.length) {
      const { data: rm } = await sb.storage.from("photos").remove(list as string[]);
      cleaned = rm?.length ?? 0;
    }
  } catch (_) { /* 片づけに失敗しても通知は送れているので、次の回にまた試す */ }
  return Response.json({ sent, gone, failed, cleaned });
});
