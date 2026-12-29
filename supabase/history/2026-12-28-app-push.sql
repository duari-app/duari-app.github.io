-- 2026-12-28 iPhoneアプリの通知：届け先に、Appleのアプリ用のアドレスも入れられるようにする
-- アプリ版を出す前に流す（ウェブ版の動きは変わらない）
do $$
declare d text;
  a text := $q$'^https://(web\.push\.apple\.com|fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/'$q$;
  b text := $q$'^https://((web\.push\.apple\.com|fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/|api\.push\.apple\.com/3/device/[0-9a-f]{64,200}$)'$q$;
begin
  select pg_get_functiondef('public.save_push_sub'::regproc) into d;
  if position(a in d) = 0 then raise exception 'save_push_sub が見つかった形と違います'; end if;
  execute replace(d, a, b);
end $$;
