-- ===== 手紙の「1日の断片」 3/4 =====
-- 前からある関数に、断片の分を足す（同じ名前・同じ引数のまま。呼べる人も変わらない）
do $do$
declare r record; o oid; d text;
begin
  for r in select * from (values
    ('public.post_today', $q$  if b = '' then raise$q$, $q$  -- ためた断片があれば、それを1通にする
  if exists(select 1 from daily_bits where author = me and day = d0) then
    if b <> '' or p_photo is not null then perform put_bit(b, p_photo, p_tz); end if;
    if exists(select 1 from daily_posts where author = me and day = d0) then raise exception 'デイリーレターは、もう書きました'; end if;
    perform _seal_bits(me, d0); return;
  end if;
  if b = '' then raise$q$),
    ('public.tonight', $q$  d0 := lt::date;$q$, $q$  d0 := lt::date;
  perform _seal_due(array(select me union select f.followee from follows f where f.follower = me)); -- 20時をすぎた断片を、先に手紙にする$q$),
    ('public._push_enqueue', $q$begin
$q$, $q$begin
  perform _seal_due();
$q$),
    ('public._push_collect', $q$       and not exists(select 1 from daily_posts x where x.author = r.user_id and x.day = lt::date)
$q$, $q$       and not exists(select 1 from daily_posts x where x.author = r.user_id and x.day = lt::date)
       and not exists(select 1 from daily_bits x where x.author = r.user_id and x.day = lt::date)
$q$),
    ('public.photo_drop', $q$not exists(select 1 from public.daily_posts d where d.photo = p_path)$q$, $q$not exists(select 1 from public.daily_posts d where d.photo = p_path) and not exists(select 1 from public.daily_bits d where d.photo = p_path)$q$),
    ('public.admin_can_photo', $q$duari_in.rep_photo(r) = p_name$q$, $q$(duari_in.rep_photo(r) = p_name or p_name = any(duari_in.rep_photos(r)))$q$),
    ('public.admin_report_state', $q$duari_in.rep_photo(r) end))$q$, $q$duari_in.rep_photo(r) end, 'photos', case when not r.handled then duari_in.rep_photos(r) end))$q$),
    ('public.delete_my_account', $q$  delete from daily_posts where author = me;$q$, $q$  delete from daily_posts where author = me;
  delete from daily_bits where author = me;$q$),
    ('public._merge_letters', $q$x.author = b and x.day = p.day);$q$, $q$x.author = b and x.day = p.day);
    update daily_bits p set author = b where author = a and not exists(select 1 from daily_posts x where x.author = a and x.day = p.day) and not exists(select 1 from daily_bits x where x.author = b and x.day = p.day);$q$),
    ('public._clear_test_extra', $q$  delete from daily_posts where is_test or author in (select id from profiles where is_test);$q$, $q$  delete from daily_posts where is_test or author in (select id from profiles where is_test);
  delete from daily_bits where is_test or author in (select id from profiles where is_test);$q$),
    ('public.admin_test_end', $q$  delete from daily_posts where author = me and is_test;$q$, $q$  delete from daily_posts where author = me and is_test;
  delete from daily_bits where author = me and is_test;$q$),
    ('public.say', $q$        when 'daily_comment' then$q$, $q$        when 'put_bit' then perform put_bit(a->>'p_body', a->>'p_photo', a->>'p_tz');
        when 'daily_comment' then$q$)
  ) v(f, a, b) loop
    select p.oid into strict o from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname || '.' || p.proname = r.f;
    d := pg_get_functiondef(o);
    if position(r.b in d) > 0 then continue; end if;
    if position(r.a in d) = 0 then raise exception '合わない所があります: %', r.f; end if;
    d := replace(d, r.a, r.b);
    if r.f = 'public.tonight' then d := replace(d, ' STABLE ', ' VOLATILE '); end if;
    execute d;
  end loop;
end $do$;
select '3つ目が入りました' as "結果";
