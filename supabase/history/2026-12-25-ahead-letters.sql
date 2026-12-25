-- ===== 時差のある友だちの手紙（2026-12-24 ユーザー「2つとも直す」）=====
-- 1. 日付が先の国の友だちの手紙を、封のまま見せる  2. 自分の20時のあとに届いた手紙を、通知で知らせる
begin;
do $go$ begin
  if to_regprocedure('public.ahead_letters(text)') is not null then raise exception 'もう入っています'; end if;
end $go$;

-- 今ある手紙は知らせ済みにする（入れた時に、前の手紙の通知が飛ばないように）
alter table public.daily_posts add column pushed boolean not null default true;
alter table public.daily_posts alter column pushed set default false;
create index daily_posts_unpushed_idx on public.daily_posts (at) where (pushed = false);

create or replace function public.ahead_letters(p_tz text default NULL) returns table(author uuid, name text, photo_av text, at timestamptz, id uuid)
language sql stable security definer set search_path = public as $$
  select x.author, coalesce(pr.name, 'だれか'), pr.photo, x.at, x.id
  from follows f join daily_posts x on x.author = f.followee left join profiles pr on pr.id = x.author
  where f.follower = auth.uid() and x.day = _local_day(p_tz) + 1 and not x.hidden and can_see_today(x.author)
    and (not x.is_test or exists(select 1 from admin_test t where t.user_id = auth.uid()))
  order by x.at desc
$$;
revoke all on function public.ahead_letters(text) from public, anon;
grant execute on function public.ahead_letters(text) to authenticated;

create or replace function public._push_kind(p_tag text) returns text
language sql immutable set search_path = public as $$
  select case
    when p_tag in ('remind', 'open', 'news') then p_tag
    when p_tag like 'dl-%' then 'open'
    when p_tag like 'dc-%' then 'comment'
    when p_tag like 'fr-%' then 'friend'
    when p_tag like 'd-%' or p_tag in ('daily', 'n-nudge', 'n-invite') then 'note'
  end
$$;

create or replace function public._push_collect() returns table(endpoint text, p256dh text, auth text, title text, body text, url text, tag text)
language plpgsql security definer set search_path = public as $$
declare r record; pg pages; d diaries; h uuid; lt timestamp; n_open int; app text := 'https://duari-app.github.io/';
begin
  create temp table if not exists _msg(user_id uuid, title text, body text, url text, tag text) on commit drop;
  for pg in update pages set pushed = true where pushed = false and deliver_at <= now() returning * loop
    select * into d from diaries where id = pg.diary_id;
    if not found or d.is_test or (d.closed and coalesce(d.closed_reason, '') = 'block') then continue; end if;
    h := case when pg.n = (select max(n) from pages where diary_id = d.id) and not d.closed and (_today(d, 0) > _month_end(d.start_date)) is not true then _holder(d, pg, _today(d, 0)) end;
    insert into _msg
      select dm.user_id, 'Duari',
             coalesce(p.name, 'だれか') || ' さんの日記が届きました' || case when dm.user_id = h then '。次はあなたの番です' else '' end,
             app || '#d-' || d.code, 'd-' || d.code
      from diary_members dm left join profiles p on p.id = pg.author
      where dm.diary_id = d.id and dm.user_id <> pg.author;
  end loop;
  with u as (update daily_comments set pushed = true where pushed = false returning daily_comments.post_id, daily_comments.user_id)
  insert into _msg select x.author, 'Duari', coalesce(p.name, 'だれか') || 'さんが、あなたのデイリーレターにコメントしました', app || '#home', 'dc-' || x.id
    from u join daily_posts x on x.id = u.post_id left join profiles p on p.id = u.user_id where x.author <> u.user_id;
  with u as (update notices set pushed = true where pushed = false returning notices.user_id, notices.kind, notices.body, notices.url)
  insert into _msg select u.user_id, 'Duari', case when u.kind in ('nudge','invite','info') then u.body else '管理人からお知らせがあります' end, app || coalesce(u.url, ''), 'n-' || u.kind from u;
  with u as (update announcements set pushed = true where pushed = false returning announcements.title)
  insert into _msg select distinct ps.user_id, 'Duariのお知らせ', u.title, app || '#news', 'news' from u cross join push_subs ps;
  with u as (update reports set pushed = true where pushed = false returning reports.id)
  insert into _msg select a.user_id, 'Duari', '管理人への知らせが' || (select count(*) from u) || '件届きました。管理人画面で確かめてください',
    app || '#admin-reports', 'rep' from admins a where exists(select 1 from u);
  for r in select distinct s.user_id, coalesce(p.tz, 'Asia/Tokyo') as tz from push_subs s left join profiles p on p.id = s.user_id loop
    begin lt := now() at time zone r.tz; exception when others then lt := now() at time zone 'Asia/Tokyo'; end;
    if extract(hour from lt) = 19
       and not exists(select 1 from push_daily_k k where k.user_id = r.user_id and k.day = lt::date and k.kind = 'remind')
       and not exists(select 1 from daily_posts x where x.author = r.user_id and x.day = lt::date)
       and exists(select 1 from follows a join follows b on b.follower = a.followee and b.followee = a.follower where a.follower = r.user_id) then
      insert into push_daily_k values (r.user_id, lt::date, 'remind') on conflict do nothing;
      insert into _msg values (r.user_id, 'Duari', 'あと1時間で開封です。デイリーレターを書いて、封をしましょう', app || '#home', 'remind');
    end if;
    if extract(hour from lt) <> 20 then
      with k as (insert into push_daily_k select r.user_id, x.day, 'open' from daily_posts x join profiles p on p.id = x.author
        where x.author = r.user_id and p.tz_hold_until > now() and x.day between lt::date - 1 and lt::date
          and _opened(r.user_id, x.day) and (x.day + time '20:00') at time zone p.tz_hold > now() - interval '1 hour'
        on conflict do nothing returning user_id)
      insert into _msg select k.user_id, 'Duari', '開封の時間です。デイリーレターがひらきました', app || '#home', 'open' from k;
      continue;
    end if;
    if not exists(select 1 from push_daily_k k where k.user_id = r.user_id and k.day = lt::date and k.kind = 'open')
       and exists(select 1 from daily_posts x where x.author = r.user_id and x.day = lt::date) and _opened(r.user_id, lt::date) then
      insert into push_daily_k values (r.user_id, lt::date, 'open') on conflict do nothing;
      select count(*) into n_open from daily_posts x
        where x.day = lt::date and x.author <> r.user_id and not x.hidden and not x.is_test
          and exists(select 1 from follows a where a.follower = r.user_id and a.followee = x.author)
          and exists(select 1 from follows b where b.follower = x.author and b.followee = r.user_id)
          and not exists(select 1 from restricts rs where rs.owner = x.author and rs.target = r.user_id)
          and not exists(select 1 from blocks bl where (bl.blocker = r.user_id and bl.blocked = x.author) or (bl.blocker = x.author and bl.blocked = r.user_id));
      insert into _msg values (r.user_id, 'Duari',
        case when n_open > 0 then '開封の時間です。友だち' || n_open || '人のデイリーレターがひらきました' else '開封の時間です。デイリーレターがひらきました' end,
        app || '#home', 'open');
    end if;
    if exists(select 1 from push_daily pd where pd.user_id = r.user_id and pd.day = lt::date) then continue; end if;
    insert into push_daily values (r.user_id, lt::date);
    if _my_turn(r.user_id) then
      insert into _msg values (r.user_id, 'Duari', 'あなたの番のノートがあります', app || '#shelf', 'daily');
    end if;
  end loop;
  -- 自分の20時のあとに届いた友だちの手紙（時差、または遅く書いた日）。もうひらけて、まだ画面に出ているものだけ（2026-12-24 ユーザー決定）
  with u as (update daily_posts set pushed = true where pushed = false returning id, author, day, at, hidden, is_test)
  insert into _msg select v.id, 'Duari', coalesce(p.name, 'だれか') || 'さんの手紙が届きました。もうひらけます', app || '#home', 'dl-' || u.id
    from u join follows f on f.followee = u.author join follows b on b.follower = u.author and b.followee = f.follower
      join profiles v on v.id = f.follower left join profiles p on p.id = u.author
    where not u.hidden and not u.is_test and _opened(v.id, u.day)
      and u.at >= (u.day + time '20:00') at time zone coalesce(nullif(v.tz, ''), 'Asia/Tokyo')
      and now() < (u.day + 1 + time '20:00') at time zone coalesce(nullif(v.tz, ''), 'Asia/Tokyo')
      and exists(select 1 from daily_posts y where y.author = v.id and y.day = u.day and y.at < u.at)
      and not exists(select 1 from restricts rs where rs.owner = u.author and rs.target = v.id)
      and not exists(select 1 from blocks bl where (bl.blocker = v.id and bl.blocked = u.author) or (bl.blocker = u.author and bl.blocked = v.id))
      and not exists(select 1 from _msg m where m.user_id = v.id and m.tag = 'open');
  return query select s.endpoint, s.p256dh, s.auth, m.title, m.body, m.url, m.tag from _msg m join push_subs s on s.user_id = m.user_id;
end $$;

-- 中だけで使う2つは、アプリの利用者からは呼べない
revoke all on function public._push_collect() from public, anon, authenticated;
revoke all on function public._push_kind(text) from public, anon, authenticated;
grant execute on function public._push_collect() to service_role;
grant execute on function public._push_kind(text) to service_role;

insert into announcements(key, title, body) values ('2026-12-25-ahead-letters', '時差のある友だちの手紙が、分かりやすくなりました',
  '日付が先の国の友だちが書いた手紙は、「Tomorrow」に封のまま出ます。20時のあとに届いた手紙は、通知でお知らせします。');
notify pgrst, 'reload schema';
commit;
select '入りました' as "結果";
