-- ===== 18歳未満の人と知らない大人は、どちらからもIDで見つけられず、フレンドリクエストも送れないようにする（2026-12-26）=====
-- 前は大人からだけ止めていた。さそうリンク・ノートの合言葉・同じノートの人どうしは、今までどおり。
-- 画面との順番はない。合わない所があれば何も変えずに止まる。
create or replace function duari_in.apart(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
    select duari_in.mixed(a, b) and not _is_friend(a, b)
      and not exists(select 1 from diary_members x join diary_members y on y.diary_id = x.diary_id where x.user_id = a and y.user_id = b)
  $$;
revoke all on function duari_in.apart(uuid, uuid) from public, anon, authenticated;
do $go$
declare r record; d text;
begin
  if pg_get_functiondef('public.friend_request(uuid)'::regprocedure) like '%duari_in.apart%' then raise exception 'もう入っています'; end if;
  for r in select * from (values
    (1, 'public.find_handle(text)', $q$not (duari_in.mixed(me, p.id) and _adult(me) and not _is_friend(me, p.id) and not exists(select 1 from follows w where w.follower = p.id and w.followee = me))$q$, $q$not duari_in.apart(me, p.id)$q$),
    (2, 'public.friend_request(uuid)', $q$if not back and duari_in.mixed(me, p_user) and _adult(me) and not exists(select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id where a.user_id = me and b.user_id = p_user) then$q$, $q$if duari_in.apart(me, p_user) then$q$)
  ) v(i, f, a, b) order by i loop
    d := pg_get_functiondef(r.f::regprocedure);
    if length(d) - length(replace(d, r.a, '')) <> length(r.a) then raise exception '合わない所があります %', r.i; end if;
    execute replace(d, r.a, r.b);
  end loop;
end $go$;
notify pgrst, 'reload schema';
select '入りました' as "結果";
