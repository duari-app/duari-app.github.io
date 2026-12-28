-- N14：通知を送る合図を、定期の仕事の命令文から Vault に移す（記録に合図が出ないようにする）
select vault.create_secret((regexp_match(command, '"x-push-secret":"([^"]+)"'))[1], 'duari_push_secret', 'push の Edge Function を呼ぶ合図')
from cron.job where jobid = 1 and command like '%"x-push-secret":"%';
select cron.alter_job(1, command := $c$select public._push_enqueue(); select net.http_post(url:='https://jmuwpmlrmclhitkivaer.supabase.co/functions/v1/push', headers:=jsonb_build_object('Content-Type','application/json','x-push-secret',(select decrypted_secret from vault.decrypted_secrets where name = 'duari_push_secret')), body:='{}'::jsonb, timeout_milliseconds := 60000)$c$);
