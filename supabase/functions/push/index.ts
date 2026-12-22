// Duari の通知サーバー：5分ごとに呼ばれ、送る通知をデータベースから集めてスマホへ届ける
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

Deno.serve(async (req) => {
  if (req.headers.get("x-push-secret") !== Deno.env.get("PUSH_SECRET")) {
    return new Response("forbidden", { status: 403 });
  }
  webpush.setVapidDetails(
    "https://duari-app.github.io/",
    Deno.env.get("VAPID_PUBLIC")!,
    Deno.env.get("VAPID_PRIVATE")!,
  );
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { data, error } = await sb.rpc("_push_collect");
  if (error) return new Response("collect error: " + error.message, { status: 500 });
  let sent = 0, gone = 0, failed = 0;
  await Promise.all((data ?? []).map(async (m: Record<string, string>) => {
    try {
      await webpush.sendNotification(
        { endpoint: m.endpoint, keys: { p256dh: m.p256dh, auth: m.auth } },
        JSON.stringify({ title: m.title, body: m.body, url: m.url, tag: m.tag }),
        { TTL: 60 * 60 * 12 },
      );
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) {
        gone++;
        await sb.from("push_subs").delete().eq("endpoint", m.endpoint);
      } else failed++;
    }
  }));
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
