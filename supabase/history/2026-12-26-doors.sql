-- ===== 点検の直し：やめた友だち・ブロックした人・抜けた人が、前のリンクや合言葉でもどれないようにする ほか（2026-12-25）=====
-- 画面は変えないので、画面との順番はない。変わる所だけを入れかえ、合わない所があれば何も変えずに止まる。
do $go$
declare r record; d text; blk text := $q$if exists(select 1 from diary_members m join blocks b on (b.blocker = m.user_id and b.blocked = me) or (b.blocker = me and b.blocked = m.user_id) where m.diary_id = d.id) then
    raise exception 'このノートには入れません'; end if;
  $q$;
begin
  if pg_get_functiondef('public.friend_link_accept(text)'::regprocedure) like '%IDで探して%' then raise exception 'もう入っています'; end if;
  for r in select * from (values
    (1, 'public.friend_link_accept(text)', $q$then return json_build_object('name', n); end if;$q$, $q$then return json_build_object('name', n); end if;
  if exists(select 1 from friend_events where kind = 'ok' and ((from_user = me and to_user = o) or (from_user = o and to_user = me)))
     or exists(select 1 from friend_declines where owner = o and target = me) then
    raise exception 'このリンクは使えません。IDで探して、リクエストを送ってください'; end if;$q$),
    (2, 'public.join_diary(text)', 'select count(*) into cnt from', blk || $q$if exists(with recursive v as (select id, prev_id, left_members from diaries where id = d.id
      union all select x.id, x.prev_id, x.left_members from diaries x join v on x.id = v.prev_id)
    select 1 from v, jsonb_array_elements(coalesce(v.left_members, '[]'::jsonb)) l where l->>'id' = me::text) then
    raise exception '前に抜けたノートです。入り直すときは、メンバーに招待してもらってください'; end if;
  select count(*) into cnt from$q$),
    (3, 'public.answer_diary_invite(uuid,boolean)', 'if cnt >= d.max_members then', blk || 'if cnt >= d.max_members then'),
    (4, 'public.close_diary(uuid)', 'update diaries set closed = true', $q$if cnt > 2 and exists(select 1 from diaries where id = p_diary and mode = 'group') then raise exception 'グループは、終わりにできません。抜けることはできます'; end if;
  update diaries set closed = true$q$),
    (5, 'public.block_user(uuid,uuid)', 'update diaries set closed = true', $q$if (select count(*) from diary_members where diary_id = p_diary) > 2 then return; end if;
  update diaries set closed = true$q$)
  ) v(i, f, a, b) order by i loop
    d := pg_get_functiondef(r.f::regprocedure);
    if length(d) - length(replace(d, r.a, '')) <> length(r.a) then raise exception '合わない所があります %', r.i; end if;
    execute replace(d, r.a, r.b);
  end loop;
end $go$;
-- 表に余分に付いていた「書く」許可を外す（今も決まりで止まっている。二重の守り）
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from anon, authenticated;
notify pgrst, 'reload schema';
select '入りました' as "結果";
