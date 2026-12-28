-- ===== 12/28 点検124：毎日の片づけで、古い記録も消す（ユーザー「いれる」、123は「今のまま」）=====
do $$
declare d text;
  a text := '  begin perform public._photo_gc();';
  b text := '  -- 124：古い記録を片づける（2026-12-28）
  delete from notices where at < now() - interval ''90 days'';
  delete from friend_events where kind <> ''ok'' and at < now() - interval ''180 days'';
  delete from join_fails where at < now() - interval ''1 day'';
  delete from handle_finds where at < now() - interval ''1 day'';
  delete from nudges where day < current_date - 30;
  delete from diary_invites where status <> ''wait'' and coalesce(answered_at, at) < now() - interval ''90 days'';
  begin perform public._photo_gc();';
begin
  select pg_get_functiondef('public._tidy'::regproc) into d;
  if position(a in d) = 0 then raise exception '_tidy が見つかった形と違います'; end if;
  execute replace(d, a, b);
end $$;
