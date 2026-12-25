-- ===== 友だちの手紙は、その日だけ（次の日の20時まで。おそく届いたら24時間）。一覧に付いた絵文字も出す =====
begin;
create or replace function public._can_view_post(p_viewer uuid, p_post uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare x daily_posts; vtz text; lt timestamp;
begin
  select * into x from daily_posts where id = p_post;
  if not found or x.hidden then return false; end if;
  if x.author = p_viewer then return true; end if;
  if x.is_test and not exists(select 1 from admin_test t where t.user_id = p_viewer) then return false; end if;
  if not exists(select 1 from follows where follower = p_viewer and followee = x.author)
     or not exists(select 1 from follows where follower = x.author and followee = p_viewer)
     or exists(select 1 from restricts where owner = x.author and target = p_viewer)
     or exists(select 1 from blocks b where (b.blocker = p_viewer and b.blocked = x.author) or (b.blocker = x.author and b.blocked = p_viewer)) then return false; end if;
  if not exists(select 1 from daily_posts y where y.author = p_viewer and y.day = x.day) then return false; end if;
  -- 読めるのは、ひらいてから次の日の20時まで（時差でおそく届いた手紙は、届いてから24時間）。そのあとは書いた人だけのもの（2026-12-24 ユーザー決定）
  return _opened(p_viewer, x.day) and (not _opened(p_viewer, x.day + 1) or _now() < x.at + interval '24 hours');
end $$;
-- 中だけで使う関数。外からは呼べない
revoke execute on function public._can_view_post(uuid, uuid) from public, anon, authenticated;

create or replace function public.last_night(p_tz text default NULL) returns table(author uuid, name text, photo_av text, at timestamptz, body text, photo text, opened boolean, wrote boolean, mine boolean, id uuid, rx int, cm int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare me uuid := auth.uid(); vtz text := coalesce(nullif(p_tz, ''), 'Asia/Tokyo'); lt timestamp; d1 date; e boolean;
  tst boolean := exists(select 1 from admin_test t where t.user_id = auth.uid());
begin
  if me is null then return; end if;
  begin lt := _now() at time zone vtz; exception when others then vtz := 'Asia/Tokyo'; lt := _now() at time zone vtz; end;
  d1 := lt::date - 1;
  e := lt::time < time '20:00';
  return query
  select x.author, coalesce(pr.name, 'だれか'), pr.photo, x.at,
    case when o.o or x.author = me then x.body end, case when o.o or x.author = me then x.photo end, o.o, w.w, x.author = me,
    x.id, (select count(*)::int from daily_reactions dr where dr.post_id = x.id), (select count(*)::int from daily_comments dc where dc.post_id = x.id)
  from (select me as u union select f.followee from follows f where f.follower = me) c
    join daily_posts x on x.author = c.u
    left join profiles pr on pr.id = x.author
    cross join lateral (select exists(select 1 from daily_posts y where y.author = me and y.day = x.day) w) w
    cross join lateral (select w.w and _opened(me, x.day) o) o
  -- 20時までは昨日の分。時差でおそく届いた手紙は、20時をすぎても、届いてから24時間は残す
  where ((e and x.day = d1) or (x.day between d1 - 1 and d1 and x.author <> me and o.o and _now() < x.at + interval '24 hours')) and not x.hidden and can_see_today(x.author)
    and (not x.is_test or x.author = me or tst)
    and not exists(select 1 from blocks bl where (bl.blocker = me and bl.blocked = x.author) or (bl.blocker = x.author and bl.blocked = me))
  order by (x.author = me) desc, x.day desc, x.at desc;
end $$;
-- ログインした人だけが、自分の分を読む（auth.uid() で絞る）
revoke execute on function public.last_night(text) from public, anon;
grant execute on function public.last_night(text) to authenticated;

-- おそく届いた手紙の知らせも、同じ期限に合わせる
do $do$
declare d text := pg_get_functiondef('public._push_collect()'::regprocedure); a text := 'now() < (u.day + 1 + time ''20:00'') at time zone coalesce(nullif(v.tz, ''''), ''Asia/Tokyo'')';
  n text := 'now() < greatest((u.day + 1 + time ''20:00'') at time zone coalesce(nullif(v.tz, ''''), ''Asia/Tokyo''), u.at + interval ''24 hours'')';
begin
  if position(n in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception '合わない所があります'; end if;
  execute replace(d, a, n);
end $do$;
revoke execute on function public._push_collect() from public, anon, authenticated;

-- 友だちの過去の手紙をまとめて返していた関数をなくす。呼んでいた画面は、もう公開ずみの版で外してある。ほかの関数からも呼んでいない
drop function if exists public.friend_letters(uuid);

-- 手紙に付いた絵文字の種類（多い順）。見てよい手紙の分だけ返す
create or replace function public.daily_rx(p_ids uuid[]) returns table(post_id uuid, kinds text[])
language sql stable security definer set search_path = public as $$
  select t.id, array_agg(t.kind order by t.c desc, t.kind) from (
    select r.post_id id, r.kind, count(*) c from daily_reactions r
    where r.post_id = any(p_ids[1:200]) and r.kind is not null and _can_view_post(auth.uid(), r.post_id)
      and not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = r.user_id) or (b.blocker = r.user_id and b.blocked = auth.uid()))
    group by 1, 2) t
  group by t.id
$$;
revoke execute on function public.daily_rx(uuid[]) from public, anon;
grant execute on function public.daily_rx(uuid[]) to authenticated;
-- ===== 友だちが誰も書いていない日の、20時の通知の文を直す =====
do $do$
declare d text := pg_get_functiondef('public._push_collect()'::regprocedure); a text := 'else ''開封の時間です。デイリーレターがひらきました'' end';
  n text := 'else ''開封の時間です。あなたの手紙がひらきました'' end';
begin
  if position(n in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception '合わない所があります'; end if;
  execute replace(d, a, n);
end $do$;

notify pgrst, 'reload schema';
commit;
select '入りました' as "結果";
