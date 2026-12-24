-- ===== 通報を管理人に知らせる・通報の回数に上限（2026-12-24 総点検48・53、ユーザー「全部お願いします」）=====
alter table public.reports add column if not exists pushed boolean not null default false;
update public.reports set pushed = true where pushed = false;

-- 1人が知らせられるのは、24時間で10件まで
create or replace function public._report_ok(p_me uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if (select count(*) from reports where reporter = p_me and at > now() - interval '24 hours') >= 10 then
    raise exception '管理人への知らせは、1日10件までです。急ぐときは、プロフィールの歯車にある「意見を送る」から連絡してください';
  end if;
end $$;
revoke execute on function public._report_ok(uuid) from public, anon, authenticated;

create or replace function public.report_page(p_diary uuid, p_n integer, p_reason text)
 returns void language plpgsql security definer set search_path to 'public' as $function$
declare me uuid := _me(); pg pages;
begin
  if not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  select * into pg from pages where diary_id = p_diary and n = p_n and deliver_at <= now();
  if not found then raise exception 'その日記は見つかりませんでした'; end if;
  if exists(select 1 from reports where reporter = me and diary_id = p_diary and page_n = p_n and not handled) then return; end if;
  perform _report_ok(me);
  insert into reports(reporter, diary_id, page_n, author, reason, excerpt)
  values (me, p_diary, p_n, pg.author, left(coalesce(p_reason, 'その他'), 60), pg.body);
end $function$;

create or replace function public.report_bio(p_user uuid, p_reason text)
 returns void language plpgsql security definer set search_path to 'public' as $function$
declare me uuid := _me(); b text;
begin
  if p_user = me then raise exception '自分の紹介は知らせられません'; end if;
  if not public.can_see_bio(p_user) then raise exception 'この人の紹介は見られません'; end if;
  select bio into b from profiles where id = p_user;
  if b is null then raise exception 'ひとこと紹介はありません'; end if;
  if exists(select 1 from reports where reporter = me and author = p_user and kind = 'bio' and not handled) then return; end if;
  perform _report_ok(me);
  insert into reports(reporter, author, reason, excerpt, kind)
  values (me, p_user, left(coalesce(p_reason, 'その他'), 60), left(b, 120), 'bio');
end $function$;

create or replace function public.report_landmark_note(p_note uuid, p_reason text)
 returns void language plpgsql security definer set search_path to 'public' as $function$
declare me uuid := _me(); n landmark_notes;
begin
  if not is_approved() then raise exception 'Duariは招待制です。招待された人だけが使えます'; end if;
  select * into n from landmark_notes where id = p_note;
  if not found then raise exception 'その日記が見つかりません'; end if;
  if exists(select 1 from reports where reporter = me and lm_note = p_note and not handled) then return; end if;
  perform _report_ok(me);
  insert into reports(reporter, author, reason, excerpt, lm_note) values (me, n.author, left(coalesce(p_reason, ''), 60), left(n.body, 120), p_note);
end $function$;

-- 通報が届いたら、管理人みんなに通知する（5分ごとの通知でまとめて）
CREATE OR REPLACE FUNCTION public._push_collect()
 RETURNS TABLE(endpoint text, p256dh text, auth text, title text, body text, url text, tag text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record; pg pages; d diaries; h uuid; lt timestamp; n_open int; app text := 'https://duari-app.github.io/';
begin
  create temp table if not exists _msg(user_id uuid, title text, body text, url text, tag text) on commit drop;
  for pg in update pages set pushed = true where pushed = false and deliver_at <= now() returning * loop
    select * into d from diaries where id = pg.diary_id;
    if not found or d.is_test then continue; end if;
    h := case when pg.n = (select max(n) from pages where diary_id = d.id) then _holder(d, pg, _today(d, 0)) end;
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
  with u as (update notices set pushed = true where pushed = false returning notices.user_id, notices.kind, notices.body)
  insert into _msg select u.user_id, 'Duari', case when u.kind in ('nudge','invite','info') then u.body else '管理人からお知らせがあります' end, app, 'n-' || u.kind from u;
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
    if extract(hour from lt) <> 20 then continue; end if;
    if not exists(select 1 from push_daily_k k where k.user_id = r.user_id and k.day = lt::date and k.kind = 'open')
       and exists(select 1 from daily_posts x where x.author = r.user_id and x.day = lt::date) then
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
  return query select s.endpoint, s.p256dh, s.auth, m.title, m.body, m.url, m.tag from _msg m join push_subs s on s.user_id = m.user_id;
end $function$;
