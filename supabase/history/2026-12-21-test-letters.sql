-- ===== テストモードで書いたデイリーレターを本物と分ける（2026-12-21）=====
-- 管理人がテストモード中に「書く」から出したデイリーレターに is_test の印をつけ、
-- テストモードを終えたら消す。テスト中の手紙は、テストしている人にしか見えない。

create or replace function public.post_today(p_body text, p_photo text default null, p_tz text default null) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); b text := left(trim(coalesce(p_body, '')), 200); d0 date := _local_day(p_tz);
  tst boolean := exists(select 1 from admin_test t where t.user_id = me);
begin
  perform _need_profile();
  if not is_approved() then raise exception 'ノートに参加してから書けます'; end if;
  if b = '' then raise exception 'なにか書いてから封をしましょう'; end if;
  if p_photo is not null and p_photo not like 'daily/' || me || '/%' then raise exception '写真の場所が正しくありません'; end if;
  if exists(select 1 from daily_posts where author = me and day = d0) then raise exception 'デイリーレターは、もう書きました'; end if;
  insert into daily_posts(author, day, body, photo, is_test) values (me, d0, b, p_photo, tst);
end $$;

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
  select coalesce(nullif(tz, ''), 'Asia/Tokyo') into vtz from profiles where id = p_viewer;
  begin lt := _now() at time zone coalesce(vtz, 'Asia/Tokyo'); exception when others then lt := _now() at time zone 'Asia/Tokyo'; end;
  return x.day < lt::date or lt::time >= time '20:00';
end $$;

create or replace function public.tonight(p_tz text default null)
returns table(author uuid, name text, photo_av text, at timestamptz, body text, photo text, opened boolean, wrote boolean, mine boolean, id uuid, rx int, cm int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare me uuid := auth.uid(); vtz text := coalesce(nullif(p_tz, ''), 'Asia/Tokyo'); lt timestamp; d0 date; op boolean; w boolean;
  tst boolean := exists(select 1 from admin_test t where t.user_id = auth.uid());
begin
  if me is null then return; end if;
  begin lt := _now() at time zone vtz; exception when others then vtz := 'Asia/Tokyo'; lt := _now() at time zone vtz; end;
  d0 := lt::date;
  w := exists(select 1 from daily_posts x where x.author = me and x.day = d0);
  op := w and lt::time >= time '20:00';
  return query
  select x.author, coalesce(pr.name, 'だれか'), pr.photo, x.at,
    case when op or x.author = me then x.body end, case when op or x.author = me then x.photo end, op, w, x.author = me,
    x.id, (select count(*)::int from daily_reactions dr where dr.post_id = x.id), (select count(*)::int from daily_comments dc where dc.post_id = x.id)
  from daily_posts x left join profiles pr on pr.id = x.author
  where x.day = d0 and not x.hidden and can_see_today(x.author)
    and (not x.is_test or x.author = me or tst)
    and not exists(select 1 from blocks bl where (bl.blocker = me and bl.blocked = x.author) or (bl.blocker = x.author and bl.blocked = me))
  order by (x.author = me) desc, x.at desc;
end $$;

create or replace function public.last_night(p_tz text default null)
returns table(author uuid, name text, photo_av text, at timestamptz, body text, photo text, opened boolean, wrote boolean, mine boolean, id uuid, rx int, cm int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare me uuid := auth.uid(); vtz text := coalesce(nullif(p_tz, ''), 'Asia/Tokyo'); lt timestamp; d1 date; w boolean;
  tst boolean := exists(select 1 from admin_test t where t.user_id = auth.uid());
begin
  if me is null then return; end if;
  begin lt := _now() at time zone vtz; exception when others then vtz := 'Asia/Tokyo'; lt := _now() at time zone vtz; end;
  if lt::time >= time '20:00' then return; end if;
  d1 := lt::date - 1;
  w := exists(select 1 from daily_posts x where x.author = me and x.day = d1);
  return query
  select x.author, coalesce(pr.name, 'だれか'), pr.photo, x.at,
    case when w then x.body end, case when w then x.photo end, w, w, x.author = me,
    x.id, (select count(*)::int from daily_reactions dr where dr.post_id = x.id), (select count(*)::int from daily_comments dc where dc.post_id = x.id)
  from daily_posts x left join profiles pr on pr.id = x.author
  where x.day = d1 and not x.hidden and can_see_today(x.author)
    and (not x.is_test or x.author = me or tst)
    and not exists(select 1 from blocks bl where (bl.blocker = me and bl.blocked = x.author) or (bl.blocker = x.author and bl.blocked = me))
  order by (x.author = me) desc, x.at desc;
end $$;

-- テストを終えたら、自分のテスト中のデイリーレターと、テスト中につけたリアクション・コメントも消す
create or replace function public.admin_test_end() returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); st timestamptz; nd int := 0; np int := 0; nm int := 0; nr int := 0;
begin
  perform _need_admin();
  select started_at into st from admin_test where user_id = me;
  if not exists(select 1 from admin_test where user_id <> me) then
    perform _clear_test_extra();
    delete from reports where diary_id in (select id from diaries where is_test)
      or reporter in (select id from profiles where is_test) or author in (select id from profiles where is_test);
    delete from notices where user_id in (select id from profiles where is_test);
    delete from exchange_asks where from_user in (select id from profiles where is_test) or to_user in (select id from profiles where is_test);
    delete from blocks where blocker in (select id from profiles where is_test) or blocked in (select id from profiles where is_test);
    delete from match_waits where by_user in (select id from profiles where is_test);
    with x as (delete from diaries where is_test returning 1) select count(*) into nd from x;
    delete from diary_members where user_id in (select id from profiles where is_test);
    delete from profiles where is_test;
  end if;
  delete from daily_posts where author = me and is_test;
  delete from lm_favs where user_id = me and at >= st;
  if st is not null then
    with x as (delete from pages where author = me and at >= st returning 1) select count(*) into np from x;
    with x as (delete from landmark_notes where author = me and at >= st returning 1) select count(*) into nm from x;
    delete from landmarks l where l.created_by = me and l.created_at >= st
      and not exists(select 1 from landmark_notes n where n.landmark_id = l.id);
    with x as (delete from page_reactions where user_id = me and at >= st returning 1) select count(*) into nr from x;
    with y as (delete from lm_reactions where user_id = me and at >= st returning 1) select nr + count(*) into nr from y;
    delete from daily_reactions where user_id = me and at >= st;
    delete from daily_comments where user_id = me and at >= st;
    delete from nudges where from_user = me and day >= (st at time zone 'UTC')::date - 1;
    delete from reports where reporter = me and at >= st;
    delete from blocks where blocker = me and at >= st;
  end if;
  delete from admin_test where user_id = me;
  return json_build_object('diaries', nd, 'pages', np, 'memos', nm, 'reactions', nr);
end $$;
