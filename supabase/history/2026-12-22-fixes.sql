-- ===== 点検の20〜39番のうちサーバー側（2026-12-22）=====
-- 22 ノートへの招待の知らせは種類を「invite」に（見出しが「あなたの番です」にならないように）
-- 23 知らない人とのノートには写真をつけられない
-- 28 日付の基準を変えたら、ほかのメンバーに知らせる（種類「info」）
-- 31 友だちとのノートは1日10冊まで。グループ名は作るときも16字まで
-- 32 国・都市（タイムゾーン）は、正しいものだけ保存する
-- 33 20時の「友だち○人のデイリーレターがひらきました」にテストの手紙を数えない
-- 39 ペンネームを変えたら、みんなの日記の名前も新しいペンネームに

create or replace function public._valid_tz(p text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or p = '' or length(p) > 64 then return null; end if;
  perform now() at time zone p;
  return p;
exception when others then return null;
end $$;
revoke execute on function public._valid_tz(text) from public, anon, authenticated;

create or replace function public.touch_profile(p_tz text, p_cc text) returns void
language sql security definer set search_path = public as $$
  update profiles set tz = coalesce(_valid_tz(p_tz), tz), cc = left(p_cc, 2), updated_at = now()
  where id = auth.uid() and (tz is distinct from coalesce(_valid_tz(p_tz), tz) or cc is distinct from left(p_cc, 2))
$$;

create or replace function public.save_profile(p_name text, p_photo text, p_tz text, p_cc text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); n text := left(trim(coalesce(p_name, '')), 16); v_tz text := _valid_tz(p_tz);
begin
  if n = '' then raise exception 'ペンネームを書いてください'; end if;
  if p_photo is not null and p_photo not like 'avatars/' || me || '/%' then raise exception '写真の場所が正しくありません'; end if;
  insert into profiles(id, name, photo, tz, cc) values (me, n, p_photo, v_tz, left(p_cc, 2))
  on conflict (id) do update set name = excluded.name, photo = excluded.photo,
    tz = coalesce(excluded.tz, profiles.tz), cc = excluded.cc, updated_at = now();
  update diary_members set nick = n where user_id = me;
  update landmark_notes set author_name = n where author = me and author_name is distinct from n;
end $$;

create or replace function public._new_diary(p_mode text, p_by uuid, p_nick text, p_max integer, p_delivery text, p_tz text, p_cc text, p_gname text, p_gcolor text, p_test boolean)
returns diaries language plpgsql security definer set search_path = public as $$
declare d diaries;
begin
  insert into diaries(code, mode, max_members, delivery, created_by, tz, cc, gname, gcolor, is_test)
  values (_gen_code(), p_mode, case when p_mode = 'solo' then 1 else greatest(2, least(6, coalesce(p_max, 2))) end,
          case when p_mode = 'random' then 'slow' else coalesce(p_delivery, 'now') end,
          p_by, _valid_tz(p_tz), case when _valid_tz(p_tz) is null then null else left(p_cc, 2) end,
          case when p_mode = 'group' then coalesce(nullif(left(trim(p_gname), 16), ''), 'グループ') end,
          case when p_mode = 'group' then case when p_gcolor ~ '^#[0-9a-fA-F]{6}$' then p_gcolor else '#2f2f2f' end end,
          coalesce(p_test, false))
  returning * into d;
  insert into diary_members(diary_id, user_id, nick, pos) values (d.id, p_by, p_nick, 0);
  return d;
end $$;

create or replace function public.create_diary(p_mode text, p_delivery text default 'now', p_max integer default 2, p_gname text default null, p_gcolor text default null, p_tz text default null, p_cc text default null)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); d diaries;
begin
  perform _need_approved();
  if p_mode not in ('pair', 'group') then raise exception 'モードが正しくありません'; end if;
  if not is_admin() and (select count(*) from diaries where created_by = me and mode in ('pair','group') and vol = 1
      and created_at > now() - interval '1 day') >= 10 then
    raise exception '今日はたくさんノートをつくりました。また明日どうぞ'; end if;
  d := _new_diary(p_mode, me, nick, case when p_mode = 'pair' then 2 else p_max end, p_delivery, p_tz, p_cc, p_gname, p_gcolor, false);
  return json_build_object('id', d.id, 'code', d.code);
end $$;

create or replace function public.set_diary_tz(p_diary uuid, p_tz text, p_cc text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); d diaries; nm text;
begin
  if not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  if p_tz is not null and _valid_tz(p_tz) is null then raise exception 'その国・都市は選べません'; end if;
  select * into d from diaries where id = p_diary for update;
  update diaries set tz = p_tz, cc = p_cc where id = p_diary;
  perform _redate_pages(p_diary);
  if not d.is_test and d.tz is distinct from p_tz then
    nm := coalesce((select name from profiles where id = me), 'だれか');
    insert into notices(user_id, kind, body)
      select m.user_id, 'info',
        nm || ' さんが、' || case when d.mode = 'group' then 'グループ「' || coalesce(d.gname, 'グループ') || '」' else 'ノート' end
        || 'の日付の基準を変えました。ページの日付が変わることがあります。'
      from diary_members m where m.diary_id = p_diary and m.user_id <> me;
  end if;
end $$;

create or replace function public.invite_to_diary(p_diary uuid, p_user uuid) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); d diaries; cnt int; gn text;
begin
  perform _need_approved();
  select * into d from diaries where id = p_diary;
  if not found or not exists(select 1 from diary_members where diary_id = d.id and user_id = me) then raise exception 'このノートは見つかりませんでした'; end if;
  if d.mode not in ('pair', 'group') then raise exception 'このノートには招待できません'; end if;
  if d.closed then raise exception 'このノートは終わっています'; end if;
  select count(*) into cnt from diary_members where diary_id = d.id;
  if cnt + (select count(*) from diary_invites where diary_id = d.id and status = 'wait') >= d.max_members then raise exception 'このノートはもう席がいっぱいです'; end if;
  if exists(select 1 from diary_members where diary_id = d.id and user_id = p_user) then raise exception 'この人はもうこのノートにいます'; end if;
  if not (exists(select 1 from follows where follower = me and followee = p_user) and exists(select 1 from follows where follower = p_user and followee = me)) then
    raise exception 'おたがいにフォローしている友だちだけ招待できます'; end if;
  if exists(select 1 from blocks b where (b.blocker = me and b.blocked = p_user) or (b.blocker = p_user and b.blocked = me)) or is_banned(p_user) then
    raise exception 'この人は招待できません'; end if;
  if exists(select 1 from diary_invites where diary_id = d.id and to_user = p_user and status = 'wait') then raise exception 'もう招待しています'; end if;
  if (select count(*) from diary_invites where from_user = me and at > now() - interval '1 day') >= 20 then raise exception '今日はたくさん招待しました。また明日どうぞ'; end if;
  insert into diary_invites(diary_id, from_user, to_user) values (d.id, me, p_user);
  gn := case when d.mode = 'group' then '「' || coalesce(d.gname, 'グループ') || '」の' else '' end;
  if not d.is_test then
    insert into notices(user_id, kind, body) values (p_user, 'invite', nick || 'さんから、' || gn || '交換日記ノートに招待が届きました');
  end if;
  return json_build_object('ok', true);
end $$;

-- 23 知らない人とのノートには写真をつけられない（write_page の写真の確かめに1行足す）
create or replace function public.write_page(p_diary uuid, p_body text, p_weather text default null, p_topic text default null, p_photo text default null, p_tz text default null, p_cc text default null, p_as uuid default null, p_offset integer default 0)
returns integer language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); d diaries; adm boolean := is_admin(); tst boolean; v_author uuid;
  off int := 0; today date; st date; dayn int; last pages; holder uuid; cnt int; num int;
  b text := left(trim(coalesce(p_body, '')), 400);
begin
  perform _need_profile();
  select * into d from diaries where id = p_diary for update;
  if not found or not exists(select 1 from diary_members where diary_id = d.id and user_id = me) then
    raise exception 'このノートのメンバーではありません'; end if;
  if d.closed then raise exception 'このノートは終わっています'; end if;
  if b = '' then raise exception 'なにか書いてから届けましょう'; end if;
  if not place_ok(d.id) and not adm then raise exception 'このノートは、決めた場所の近くでだけ書けます'; end if;
  tst := d.is_test and adm;
  if adm then off := coalesce(p_offset, 0); end if;
  if off <> 0 and not d.is_test then raise exception 'テストモードで日付を進めているあいだは、本物のノートには書けません'; end if;
  v_author := me;
  if tst and p_as is not null and exists(select 1 from diary_members where diary_id = d.id and user_id = p_as) then v_author := p_as; end if;
  today := _today(d, off);
  st := coalesce(d.start_date, today);
  dayn := today - st + 1;
  if dayn < 1 then raise exception 'まだこのノートの日付になっていません'; end if;
  if dayn > _month_end(st) - st + 1 then
    raise exception 'このノートは%月の分を書き終わりました。次の月のノートへどうぞ', extract(month from st); end if;
  select count(*) into cnt from diary_members where diary_id = d.id;
  select * into last from pages where diary_id = d.id order by n desc limit 1;
  if cnt < 2 and d.mode <> 'solo' and (last.id is not null or d.mode = 'random') then raise exception 'まだ相手がいません'; end if;
  if not tst then
    if last.id is not null then
      if last.deliver_at > now() then raise exception 'まだ日記が届いていません'; end if;
      holder := _holder(d, last, today);
      if holder is not null and holder <> me then raise exception '今はほかの人の番です'; end if;
    end if;
    if d.mode not in ('pair','group') and exists(select 1 from pages pg where pg.diary_id = d.id and pg.author = me and pg.date = today) then
      raise exception '今日はもう書きました'; end if;
  end if;
  if p_photo is not null and d.mode = 'random' then raise exception '知らない人とのノートには、写真はつけられません'; end if;
  if p_photo is not null and p_photo not like 'pages/' || d.id || '/' || me || '/%' then
    raise exception '写真の場所が正しくありません'; end if;
  if d.start_date is null then update diaries set start_date = st where id = d.id; end if;
  num := coalesce(last.n, 0) + 1;
  insert into pages(diary_id, n, day, author, body, date, deliver_at, topic, weather, tz, cc, photo)
  values (d.id, num, dayn, v_author, b, today,
          case when d.delivery = 'slow' and not d.is_test then now() + interval '8 hours' else now() end,
          left(p_topic, 60), case when p_weather in ('sun','cloud','rain','snow') then p_weather end,
          case when v_author = me then _valid_tz(p_tz) else (select pr.tz from profiles pr where pr.id = v_author) end,
          case when v_author = me then left(p_cc, 2) else (select pr.cc from profiles pr where pr.id = v_author) end,
          p_photo);
  return num;
end $$;

-- 22・28 招待とノートのお知らせも本文を通知に。33 開封の人数にテストの手紙を数えない
create or replace function public._push_collect()
returns table(endpoint text, p256dh text, auth text, title text, body text, url text, tag text)
language plpgsql security definer set search_path = public as $$
declare r record; pg pages; d diaries; h uuid; lt timestamp; n_open int; app text := 'https://duari-app.github.io/';
begin
  create temp table if not exists _msg(user_id uuid, title text, body text, url text, tag text) on commit drop;
  -- 日記が届いた（あなたの番）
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
  -- デイリーレターにコメントが来た（書いた人へ）（2026-12-20）
  with u as (update daily_comments set pushed = true where pushed = false returning daily_comments.post_id, daily_comments.user_id)
  insert into _msg select x.author, 'Duari', coalesce(p.name, 'だれか') || 'さんが、あなたのデイリーレターにコメントしました', app || '#home', 'dc-' || x.id
    from u join daily_posts x on x.id = u.post_id left join profiles p on p.id = u.user_id where x.author <> u.user_id;
  -- そっと知らせる・管理人から
  with u as (update notices set pushed = true where pushed = false returning notices.user_id, notices.kind, notices.body)
  insert into _msg select u.user_id, 'Duari', case when u.kind in ('nudge','invite','info') then u.body else '管理人からお知らせがあります' end, app, 'n-' || u.kind from u;
  -- お知らせ（全員へ）
  with u as (update announcements set pushed = true where pushed = false returning announcements.title)
  insert into _msg select distinct ps.user_id, 'Duariのお知らせ', u.title, app || '#news', 'news' from u cross join push_subs ps;
  -- 毎日20時（その人の国の時刻）：自分の番でまだ書いていない人へ
  for r in select distinct s.user_id, coalesce(p.tz, 'Asia/Tokyo') as tz from push_subs s left join profiles p on p.id = s.user_id loop
    begin lt := now() at time zone r.tz; exception when others then lt := now() at time zone 'Asia/Tokyo'; end;
    -- 19時：デイリーレターをまだ書いていない人へ（友だちがいる人だけ）（2026-12-20）
    if extract(hour from lt) = 19
       and not exists(select 1 from push_daily_k k where k.user_id = r.user_id and k.day = lt::date and k.kind = 'remind')
       and not exists(select 1 from daily_posts x where x.author = r.user_id and x.day = lt::date)
       and exists(select 1 from follows a join follows b on b.follower = a.followee and b.followee = a.follower where a.follower = r.user_id) then
      insert into push_daily_k values (r.user_id, lt::date, 'remind') on conflict do nothing;
      insert into _msg values (r.user_id, 'Duari', 'あと1時間で開封です。デイリーレターを書いて、封をしましょう', app || '#home', 'remind');
    end if;
    if extract(hour from lt) <> 20 then continue; end if;
    -- 20時：書いた人へ「ひらきました」（2026-12-20）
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
end $$;

-- 36 使われなくなった写真（7日より前に置かれ、どの日記・手紙・リアクション・アイコンにも使われていないもの）を通知サーバーが少しずつ片づける
create or replace function public._orphan_photos(p_limit int default 50) returns setof text
language sql stable security definer set search_path = public as $$
  select o.name from storage.objects o
  where o.bucket_id = 'photos' and o.created_at < now() - interval '7 days'
    and split_part(o.name, '/', 4) not like 'gicon-%'
    and not exists(select 1 from pages p where p.photo = o.name)
    and not exists(select 1 from hidden_pages h where h.photo = o.name)
    and not exists(select 1 from page_reactions r where r.photo = o.name)
    and not exists(select 1 from daily_posts x where x.photo = o.name)
    and not exists(select 1 from profiles f where f.photo = o.name)
  order by o.created_at limit greatest(1, least(coalesce(p_limit, 50), 200))
$$;
revoke execute on function public._orphan_photos(int) from public, anon, authenticated;
grant execute on function public._orphan_photos(int) to service_role;
