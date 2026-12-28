-- ===== 12/28 点検128：通知の届け先は、Apple・Google・Mozilla・Microsoft の通知のアドレスだけ（ユーザー「全部」「入れる」）=====
do $$
declare d text;
  a text := $q$if p_endpoint !~ '^https://' or$q$;
  b text := $q$if p_endpoint !~ '^https://(web\.push\.apple\.com|fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/' or$q$;
begin
  select pg_get_functiondef('public.save_push_sub'::regproc) into d;
  if position(a in d) = 0 then raise exception 'save_push_sub が見つかった形と違います'; end if;
  execute replace(d, a, b);
end $$;
