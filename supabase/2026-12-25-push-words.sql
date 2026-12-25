-- ===== 通知の文（2026-12-25）=====
-- 題はだれから、文はなにがあったかを一言にする。先に 2026-12-25-more.sql（手紙のつづき）を流しておく。
do $go$
begin
  if to_regprocedure('public.add_more(uuid,text,text)') is null then raise exception '先に、手紙のつづきのSQLを流してください'; end if;
  if to_regprocedure('public._push_letters(uuid,date)') is not null then raise exception 'もう入っています'; end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and (proname, md5(regexp_replace(regexp_replace(prosrc, '^\s*--[^\n]*$', '', 'gn'), '\s', '', 'g'))) in (('_push_collect', '55ceb7e16100fbfd841a2053e3483e03'), ('_push_friends', 'ac1fcb564671c71bc78df4db6bfac67b'))) <> 2 then
    raise exception '本番の形が変わっています'; end if;
end $go$;

create or replace function public._push_letters(p_user uuid, p_day date) returns table(n int, who text, pic boolean)
language plpgsql stable security definer set search_path = public as $$
declare l text[]; m text; t text; k int;
begin
  select array_agg(coalesce(p.name, 'だれか') order by x.at desc, x.id), count(*)::int,
      bool_or(x.photo is not null or exists(select 1 from daily_bits b where b.author = x.author and b.day = x.day and b.photo is not null))
    into l, n, pic from daily_posts x left join profiles p on p.id = x.author
    where x.day = p_day and x.author <> p_user and not x.hidden and not x.is_test
      and exists(select 1 from follows a where a.follower = p_user and a.followee = x.author)
      and exists(select 1 from follows b where b.follower = x.author and b.followee = p_user)
      and not exists(select 1 from restricts rs where rs.owner = x.author and rs.target = p_user)
      and not exists(select 1 from blocks bl where (bl.blocker = p_user and bl.blocked = x.author) or (bl.blocker = x.author and bl.blocked = p_user));
  for k in reverse least(n, 3)..1 loop
    m := case when n > k then '、ほか' || (n - k) || '人' else '' end;
    t := array_to_string(l[1:k], '、');
    if octet_length(regexp_replace(t || m, '[^ -~]', 'xx', 'g')) <= 28 then who := t || m; exit; end if;
  end loop;
  if who is null and n > 0 then
    t := l[1];
    while octet_length(regexp_replace(t || '…' || m, '[^ -~]', 'xx', 'g')) > 28 loop t := left(t, -1); end loop;
    who := rtrim(t, U&'\200D\FE0F ') || '…' || m;
  end if;
  return next;
end $$;

create or replace function public._push_friends() returns table(endpoint text, p256dh text, auth text, title text, body text, url text, tag text)
language sql security definer set search_path = public as $$
  with u as (update friend_events set pushed = true where pushed = false returning from_user, to_user, kind)
  select s.endpoint, s.p256dh, s.auth, coalesce(p.name, 'だれか'),
    case when u.kind = 'ok' then '友だちになりました' else 'フレンドリクエストが届きました' end,
    'https://duari-app.github.io/#follows', 'fr-' || u.kind || '-' || u.from_user
  from u join push_subs s on s.user_id = u.to_user left join profiles p on p.id = u.from_user
  where exists(select 1 from follows f where f.follower = u.from_user and f.followee = u.to_user)
    and (u.kind = 'ok') = exists(select 1 from follows f where f.follower = u.to_user and f.followee = u.from_user)
    and not exists(select 1 from friend_declines d where d.owner = u.to_user and d.target = u.from_user)
    and not exists(select 1 from blocks b where (b.blocker = u.from_user and b.blocked = u.to_user) or (b.blocker = u.to_user and b.blocked = u.from_user))
    and not public.is_banned(u.from_user)
$$;

create or replace function public._push_collect() returns table(endpoint text, p256dh text, auth text, title text, body text, url text, tag text)
language plpgsql security definer set search_path = public as $$
declare r record; pg pages; d diaries; h uuid; lt timestamp; app text := 'https://duari-app.github.io/';
begin
  create temp table if not exists _msg(user_id uuid, title text, body text, url text, tag text) on commit drop;
  for pg in update pages set pushed = true where pushed = false and deliver_at <= now() returning * loop
    select * into d from diaries where id = pg.diary_id;
    if not found or d.is_test or (d.closed and coalesce(d.closed_reason, '') = 'block') then continue; end if;
    h := case when pg.n = (select max(n) from pages where diary_id = d.id) and not d.closed and (_today(d, 0) > _month_end(d.start_date)) is not true then _holder(d, pg, _today(d, 0)) end;
    insert into _msg
      select dm.user_id, coalesce(p.name, 'だれか'),
             '日記が届きました' || case when dm.user_id = h then '。次はあなたの番です' else '' end,
             app || '#d-' || d.code, 'd-' || d.code
      from diary_members dm left join profiles p on p.id = pg.author
      where dm.diary_id = d.id and dm.user_id <> pg.author;
  end loop;
  with u as (update daily_comments set pushed = true where pushed = false returning daily_comments.post_id, daily_comments.user_id)
  insert into _msg select x.author, coalesce(p.name, 'だれか'), 'あなたの手紙にコメントしました', app || '#home', 'dc-' || x.id
    from u join daily_posts x on x.id = u.post_id left join profiles p on p.id = u.user_id where x.author <> u.user_id;
  with u as (update notices set pushed = true where pushed = false returning notices.user_id, notices.kind, notices.body, notices.url)
  insert into _msg select u.user_id,
      case u.kind when 'nudge' then coalesce(substring(u.body from 'で、あなたの番です。(.*) さんが日記を待っています'), 'あなたの番')
        when 'invite' then coalesce(substring(u.body from '^(.*?)さんから、'), 'ノートへの招待') when 'info' then 'ノートのお知らせ' else '管理人から' end,
      case u.kind when 'nudge' then 'あなたの日記を待っています' when 'invite' then regexp_replace(u.body, '^.*?さんから、', '')
        when 'info' then u.body else 'お知らせがあります' end,
      app || coalesce(u.url, ''), 'n-' || u.kind from u;
  with u as (update announcements set pushed = true where pushed = false returning announcements.title)
  insert into _msg select distinct ps.user_id, 'お知らせ', u.title, app || '#news', 'news' from u cross join push_subs ps;
  with u as (update reports set pushed = true where pushed = false returning reports.id)
  insert into _msg select a.user_id, '管理人への知らせ', (select count(*) from u) || '件届きました',
    app || '#admin-reports', 'rep' from admins a where exists(select 1 from u);
  for r in select distinct s.user_id, coalesce(p.tz, 'Asia/Tokyo') as tz from push_subs s left join profiles p on p.id = s.user_id loop
    begin lt := now() at time zone r.tz; exception when others then lt := now() at time zone 'Asia/Tokyo'; end;
    if extract(hour from lt) = extract(hour from _open_at(lt::date)) - 1
       and not exists(select 1 from push_daily_k k where k.user_id = r.user_id and k.day = lt::date and k.kind = 'remind')
       and not exists(select 1 from daily_posts x where x.author = r.user_id and x.day = lt::date)
       and not exists(select 1 from daily_bits x where x.author = r.user_id and x.day = lt::date)
       and exists(select 1 from follows a join follows b on b.follower = a.followee and b.followee = a.follower where a.follower = r.user_id) then
      insert into push_daily_k values (r.user_id, lt::date, 'remind') on conflict do nothing;
      insert into _msg select r.user_id, case when extract(minute from lt) < 10 then '開封まで、あと1時間' else '開封まで、あと' || (60 - extract(minute from lt)::int) || '分' end,
        case when w.n = 0 then '今日の手紙は、まだ白紙です' when w.n = 1 then w.who || 'さんの手紙が、封のまま待っています'
          else w.n || '通の手紙が、封のまま待っています' end, app || '#today', 'remind' from _push_letters(r.user_id, lt::date) w;
    end if;
    if extract(hour from lt) <> extract(hour from _open_at(lt::date)) then
      with k as (insert into push_daily_k select r.user_id, x.day, 'open' from daily_posts x join profiles p on p.id = x.author
        where x.author = r.user_id and p.tz_hold_until > now() and x.day between lt::date - 1 and lt::date
          and _opened(r.user_id, x.day) and (x.day + _open_at(x.day)) at time zone p.tz_hold > now() - interval '1 hour'
        on conflict do nothing returning user_id, day)
      insert into _msg select k.user_id, coalesce(w.who, 'あなたの手紙'), case when w.n = 0 then 'ひらきました' when w.pic then '手紙がひらきました。写真もあります' else '手紙がひらきました' end,
        app || '#home', 'open' from k cross join lateral _push_letters(k.user_id, k.day) w;
      continue;
    end if;
    if not exists(select 1 from push_daily_k k where k.user_id = r.user_id and k.day = lt::date and k.kind = 'open')
       and exists(select 1 from daily_posts x where x.author = r.user_id and x.day = lt::date) and _opened(r.user_id, lt::date) then
      insert into push_daily_k values (r.user_id, lt::date, 'open') on conflict do nothing;
      insert into _msg select r.user_id, coalesce(w.who, 'あなたの手紙'), case when w.n = 0 then 'ひらきました' when w.pic then '手紙がひらきました。写真もあります' else '手紙がひらきました' end,
        app || '#home', 'open' from _push_letters(r.user_id, lt::date) w;
    end if;
    -- 開封の通知と同時に鳴らさない。開封を送った日は、番のノートを30分あとにする
    if extract(minute from lt) < 30 and exists(select 1 from push_daily_k k where k.user_id = r.user_id and k.day = lt::date and k.kind = 'open') then continue; end if;
    if exists(select 1 from push_daily pd where pd.user_id = r.user_id and pd.day = lt::date) then continue; end if;
    insert into push_daily values (r.user_id, lt::date);
    if _my_turn(r.user_id) then
      insert into _msg values (r.user_id, 'あなたの番', 'ノートが待っています', app || '#shelf', 'daily');
    end if;
  end loop;
  -- 自分の21時のあとに届いた友だちの手紙（時差、または遅く書いた日）。もうひらけて、まだ画面に出ているものだけ（2026-12-24 ユーザー決定）
  with u as (update daily_posts set pushed = true where pushed = false returning id, author, day, at, hidden, is_test)
  insert into _msg select v.id, coalesce(p.name, 'だれか'), '手紙が届きました。もうひらけます', app || '#home', 'dl-' || u.id
    from u join follows f on f.followee = u.author join follows b on b.follower = u.author and b.followee = f.follower
      join profiles v on v.id = f.follower left join profiles p on p.id = u.author
    where not u.hidden and not u.is_test and _opened(v.id, u.day)
      and u.at >= (u.day + _open_at(u.day)) at time zone coalesce(nullif(v.tz, ''), 'Asia/Tokyo')
      and now() < greatest((u.day + 1 + _open_at(u.day + 1)) at time zone coalesce(nullif(v.tz, ''), 'Asia/Tokyo'), u.at + interval '24 hours')
      and exists(select 1 from daily_posts y where y.author = v.id and y.day = u.day and y.at < u.at)
      and not exists(select 1 from restricts rs where rs.owner = u.author and rs.target = v.id)
      and not exists(select 1 from blocks bl where (bl.blocker = v.id and bl.blocked = u.author) or (bl.blocker = u.author and bl.blocked = v.id))
      and not exists(select 1 from _msg m where m.user_id = v.id and m.tag = 'open');
  -- 手紙のつづき。知らせるのは、リアクションかコメントをくれた友だちだけ。同じ手紙では1回だけ（2026-12-25 ユーザー決定）
  with u as (select b.at, x.id, x.author, x.day from daily_bits b join daily_posts x on x.author = b.author and x.day = b.day
      where b.more and b.at > now() - interval '15 minutes' and not x.is_test),
    v as (select post_id, user_id, at from daily_reactions union all select post_id, user_id, at from daily_comments),
    k as (insert into push_daily_k select distinct v.user_id, u.day, 'more:' || u.id from u join v on v.post_id = u.id
      where v.user_id <> u.author and v.at < u.at and _can_view_post(v.user_id, u.id)
      on conflict do nothing returning user_id, kind)
  insert into _msg select k.user_id, coalesce(p.name, 'だれか'), '手紙のつづきを書きました', app || '#home', 'dl-' || x.id
    from k join daily_posts x on x.id = substr(k.kind, 6)::uuid left join profiles p on p.id = x.author;
  return query select s.endpoint, s.p256dh, s.auth, m.title, m.body, m.url, m.tag from _msg m join push_subs s on s.user_id = m.user_id;
end $$;

revoke execute on function public._push_letters(uuid, date) from public, anon, authenticated;

-- 貼る途中で文字が変わっていたら、ぜんぶ取り消す
do $go$
begin
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and (proname, md5(regexp_replace(regexp_replace(prosrc, '^\s*--[^\n]*$', '', 'gn'), '\s', '', 'g'))) in (('_push_letters', '74096b591d6834ea2704f9e8a30af8cb'), ('_push_friends', 'a9db33d13b6b1d04cdad63ad47280225'), ('_push_collect', '99a7ec6f8ce51bf25259884337f01f57'))) <> 3 then
    raise exception '途中で文字が変わりました'; end if;
end $go$;
select '入りました' as "結果";
