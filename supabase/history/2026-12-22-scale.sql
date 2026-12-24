-- ===== 人が増えても詰まらないようにする（2026-12-22）=====
-- 見える相手・通知の文・きまりは変えない。同じ結果を、少ない仕事で出すための変更。

-- 1) ホームの手紙：今日書いた全員を1人ずつ調べるのをやめ、自分がフォローしている人の手紙だけを調べる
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
  from (select me as u union select f.followee from follows f where f.follower = me) c
    join daily_posts x on x.author = c.u and x.day = d0
    left join profiles pr on pr.id = x.author
  where not x.hidden and can_see_today(x.author)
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
  from (select me as u union select f.followee from follows f where f.follower = me) c
    join daily_posts x on x.author = c.u and x.day = d1
    left join profiles pr on pr.id = x.author
  where not x.hidden and can_see_today(x.author)
    and (not x.is_test or x.author = me or tst)
    and not exists(select 1 from blocks bl where (bl.blocker = me and bl.blocked = x.author) or (bl.blocker = x.author and bl.blocked = me))
  order by (x.author = me) desc, x.at desc;
end $$;

-- 2) ホームとノート一覧：いちばん新しいページの見出しだけを返す（これまでは全ページ分を送っていた）
create or replace function public.page_last(p_ids uuid[])
returns table(diary_id uuid, n int, day int, author uuid, date date, at timestamptz, deliver_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.diary_id, p.n, p.day, p.author, p.date, p.at, p.deliver_at
  from (select distinct u as id from unnest(p_ids) u) i
    cross join lateral (select * from pages x where x.diary_id = i.id order by x.n desc limit 1) p
  where public.is_member(i.id) or public.admin_can(i.id)
$$;
revoke execute on function public.page_last(uuid[]) from public, anon;
grant execute on function public.page_last(uuid[]) to authenticated;

-- 3) まだ送っていない通知を、表を全部読まずに見つける
create index if not exists pages_unpushed_idx on public.pages(deliver_at) where pushed = false;
create index if not exists daily_comments_unpushed_idx on public.daily_comments(post_id) where pushed = false;
create index if not exists notices_unpushed_idx on public.notices(user_id) where pushed = false;
-- 連続日数は、自分が書いた分だけを見て数える（これまでは全員のページを読んでいた）
create index if not exists pages_author_date_idx on public.pages(author, date);
create index if not exists landmark_notes_author_day_idx on public.landmark_notes(author, day);

-- 4) 通知の順番待ちの列。送る分をいったんここに入れ、少しずつ取り出して送る（人数が多くても切れない）
create table if not exists public.push_queue(
  id bigint generated always as identity primary key,
  endpoint text not null, p256dh text not null, auth text not null,
  title text, body text, url text, tag text,
  made_at timestamptz not null default now(),
  taken_at timestamptz, tries int not null default 0
);
alter table public.push_queue enable row level security;
revoke all on public.push_queue from public, anon, authenticated;

-- 今回送る分を列に入れて、待っている数を返す
create or replace function public._push_enqueue() returns int
language plpgsql security definer set search_path = public as $$
begin
  -- 12時間たっても送れないもの、3回試してだめだったものはあきらめる
  delete from push_queue where made_at < now() - interval '12 hours' or (tries >= 3 and taken_at < now() - interval '3 minutes');
  insert into push_queue(endpoint, p256dh, auth, title, body, url, tag)
    select c.endpoint, c.p256dh, c.auth, c.title, c.body, c.url, c.tag from _push_collect() c;
  return (select count(*) from push_queue where taken_at is null or taken_at < now() - interval '3 minutes');
end $$;

-- 列から取り出す。3分たっても送り終わりの知らせがないものは、もう一度出す
create or replace function public._push_take(p_limit int default 200)
returns table(id bigint, endpoint text, p256dh text, auth text, title text, body text, url text, tag text)
language sql volatile security definer set search_path = public as $$
  update push_queue q set taken_at = now(), tries = q.tries + 1
  where q.id in (
    select w.id from push_queue w
    where w.tries < 3 and (w.taken_at is null or w.taken_at < now() - interval '3 minutes')
    order by w.id limit greatest(1, least(coalesce(p_limit, 200), 500)) for update skip locked)
  returning q.id, q.endpoint, q.p256dh, q.auth, q.title, q.body, q.url, q.tag
$$;

create or replace function public._push_done(p_ids bigint[]) returns void
language sql volatile security definer set search_path = public as $$
  delete from push_queue where id = any(p_ids)
$$;

revoke execute on function public._push_enqueue() from public, anon, authenticated;
revoke execute on function public._push_take(int) from public, anon, authenticated;
revoke execute on function public._push_done(bigint[]) from public, anon, authenticated;
grant execute on function public._push_enqueue() to service_role;
grant execute on function public._push_take(int) to service_role;
grant execute on function public._push_done(bigint[]) to service_role;

-- 5) たまり続ける作業の記録を、毎日片づける（日記・手紙・写真には触れない）
create or replace function public._tidy() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from push_daily where day < current_date - 7;
  delete from push_daily_k where day < current_date - 7;
  begin execute 'delete from cron.job_run_details where start_time < now() - interval ''2 days''';
  exception when others then null; end;
end $$;
revoke execute on function public._tidy() from public, anon, authenticated;
do $$ begin
  if exists(select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('duari-tidy', '17 18 * * *', 'select public._tidy()');
    -- 通知を集める仕事は、時間の上限（8秒）がないデータベースの中で先に済ませ、送るのだけを通知サーバーに頼む
    perform cron.alter_job(j.jobid, command := 'select public._push_enqueue(); ' || j.command)
      from cron.job j where j.jobname = 'duari-push' and j.command not like '%_push_enqueue%';
  end if;
end $$;
