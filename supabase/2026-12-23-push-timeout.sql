-- ===== 通知サーバーの返事を待つ時間を5秒→60秒にする（2026-12-23）=====
-- 起動がおそいと5秒で時間切れになり、通知が次の回（5分後）まで遅れるため
do $$ begin
  if exists(select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.alter_job(jobid, command := replace(command, '''{}''::jsonb)', '''{}''::jsonb, timeout_milliseconds := 60000)'))
      from cron.job where jobname = 'duari-push' and command not like '%timeout_milliseconds%';
  end if;
end $$;
