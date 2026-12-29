-- ===== ストアの審査で使うアカウント（2026-12-25）=====
-- 審査の人は、21時や200m以内を待てない。このアカウントだけ、手紙は書けばすぐ読めて、みんなの日記はどこからでもひらける。
-- ほかの人とは、おたがいに見えない・つながれない。見えるのは、見本の友だちと見本の日記だけ。
-- 2026-12-29 の本番の形に合わせてある（あとで tonight・last_night・enter_landmark を変えたら、ここも作り直す）。
-- 入れただけでは、だれにも何も起きない。アカウントを決めるのは、最後に書いた review_setup を動かしたとき。
do $go$
begin
  if (select md5(regexp_replace(prosrc, '\s*--[^\n]*|\s+', '', 'g')) from pg_proc where oid = 'public._opened(uuid,date)'::regprocedure) <> '04f6bca31781f0c3e4829fdc0eff1442' then raise exception '合わない所があります'; end if;
  if (select md5(regexp_replace(prosrc, '\s*--[^\n]*|\s+', '', 'g')) from pg_proc where oid = 'public.tonight(text)'::regprocedure) <> '165a5c7fb354bb733068bf500ac986e3' then raise exception '合わない所があります'; end if;
  if (select md5(regexp_replace(prosrc, '\s*--[^\n]*|\s+', '', 'g')) from pg_proc where oid = 'public.last_night(text)'::regprocedure) <> 'affb64a865fbe5fd8a963384748da94f' then raise exception '合わない所があります'; end if;
  if (select md5(regexp_replace(prosrc, '\s*--[^\n]*|\s+', '', 'g')) from pg_proc where oid = 'public.enter_landmark(uuid,double precision,double precision)'::regprocedure) <> '8e96a37e355ee1bbd6281f2b77b9c0d3' then raise exception '合わない所があります'; end if;
  if (select md5(regexp_replace(prosrc, '\s*--[^\n]*|\s+', '', 'g')) from pg_proc where oid = 'public.my_status()'::regprocedure) <> '52671561132d1ea28e66bb7eb5b315e0' then raise exception '合わない所があります'; end if;
  if (select md5(regexp_replace(prosrc, '\s*--[^\n]*|\s+', '', 'g')) from pg_proc where oid = 'duari_in.lm_blocked(uuid)'::regprocedure) <> '49b7bf787716aacb988b0044231b7f3a' then raise exception '合わない所があります'; end if;

-- ストアの審査で使うアカウント（owner が空の人）と、その人にだけ見える見本の友だち（owner＝審査用のアカウント）
create table public.review_users(
  user_id uuid primary key,
  owner uuid
);
alter table public.review_users enable row level security;
revoke all on public.review_users from anon, authenticated;

-- 審査用のアカウントか、その見本の友だちか
create or replace function public._is_review(p uuid) returns boolean
language sql stable security definer set search_path = public as $f$
  select exists(select 1 from review_users where user_id = p)
$f$;

create or replace function public._is_reviewer(p uuid) returns boolean
language sql stable security definer set search_path = public as $f$
  select exists(select 1 from review_users where user_id = p and owner is null)
$f$;

-- 手紙がひらく時刻。審査の人は21時を待たない
create or replace function public._open_time(p uuid, p_day date) returns time
language sql stable security definer set search_path = public as $f$
  select case when _is_reviewer(p) then time '00:00' else _open_at(p_day) end
$f$;

-- 見本の友だちの、その日の手紙。審査の日が分からないので、画面をひらいた日に作る
create or replace function public._review_letters(p_user uuid, p_day date) returns void
language sql security definer set search_path = public as $f$
  insert into daily_posts(author, day, body, at, pushed)
  select f.id, p_day, (array[
      '駅前のパン屋さんで、焼きたてのクロワッサンを買えた。朝からいい日。',
      '雨だったので、図書館でずっと本を読んでいた。帰りの道に、大きな水たまりができていた。',
      '部活のあと、みんなでアイスを食べた。明日は筋肉痛だと思う。',
      '夕焼けがすごくて、バス停でしばらく見ていた。写真だと伝わらない。',
      '久しぶりにカレーを作った。二日目のほうがおいしいはず。'])[1 + (p_day - date '2026-01-01' + f.k) % 5], now() - interval '1 minute' * f.k, true
  from (select p.id, (row_number() over (order by p.name))::int k from follows a join follows b on b.follower = a.followee and b.followee = a.follower
        join review_users r on r.user_id = a.followee and r.owner = p_user join profiles p on p.id = a.followee where a.follower = p_user) f
  on conflict (author, day) do nothing
$f$;

-- 審査の人・見本の友だちと、ほかの人とは、友だち・ノート・申しこみのどれでもつながらない。知らない人とのノートも始められない
create or replace function public._review_wall() returns trigger
language plpgsql security definer set search_path = public as $f$
declare j jsonb := to_jsonb(new); bad boolean;
begin
  if not exists(select 1 from review_users) then return new; end if;
  if tg_table_name = 'diary_members' then
    bad := exists(select 1 from diary_members m where m.diary_id = new.diary_id and _is_review(m.user_id) <> _is_review(new.user_id));
    bad := bad or (_is_review(new.user_id) and exists(select 1 from diaries where id = new.diary_id and mode = 'random'));
  else
    bad := _is_review((j->>tg_argv[0])::uuid) <> _is_review((j->>tg_argv[1])::uuid);
  end if;
  if bad then raise exception 'この人とはつながれません'; end if;
  return new;
end $f$;

-- 登録したアカウントを審査用にして、見本の友だち・手紙・ノート・みんなの日記を入れる。何度でもやり直せる
create or replace function public.review_setup(p_email text) returns text
language plpgsql security definer set search_path = public as $f$
declare u uuid; z text; old uuid[]; f uuid[] := '{}'; i int; d diaries; lm uuid; d0 date;
  names text[] := array['あおい', 'はると', 'ゆい', 'そら', 'れん'];
begin
  select a.id, coalesce(p.tz, 'Asia/Tokyo') into u, z from auth.users a join profiles p on p.id = a.id where lower(a.email) = lower(trim(p_email));
  if u is null then raise exception '先にアプリで登録して、名前を決めてください'; end if;
  if exists(select 1 from admins where user_id = u) then raise exception '管理人のアカウントは、審査用にできません'; end if;
  if exists(select 1 from follows where u in (follower, followee) and not _is_review(case when follower = u then followee else follower end))
     or exists(select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id and b.user_id <> u where a.user_id = u and not _is_review(b.user_id)) then
    raise exception 'もう友だちやノートがあるアカウントは、審査用にできません'; end if;
  d0 := (now() at time zone z)::date;

  -- 前の見本を片づける（このアカウントの分と、もういないアカウントの分）
  select coalesce(array_agg(r.user_id), '{}') into old from review_users r where r.owner = u or (r.owner is not null and not exists(select 1 from auth.users a where a.id = r.owner));
  delete from diaries where id in (select diary_id from diary_members where user_id = any(old));
  delete from landmark_notes where author = any(old);
  delete from lm_reactions where user_id = any(old);
  delete from daily_posts where author = any(old);
  delete from follows where follower = any(old) or followee = any(old);
  delete from profiles where id = any(old);
  delete from review_users r where r.user_id = any(old) or (r.owner is null and not exists(select 1 from auth.users a where a.id = r.user_id));

  insert into review_users(user_id) values (u) on conflict do nothing;
  insert into app_members(user_id, via) values (u, 'review') on conflict do nothing;
  for i in 1..5 loop
    f := f || gen_random_uuid();
    insert into review_users(user_id, owner) values (f[i], u);
    insert into profiles(id, name, tz, cc) values (f[i], names[i], z, 'JP');
  end loop;
  -- 1〜3は友だち、4は「友だちの友だち」、5はフレンドリクエストをくれた人
  insert into follows(follower, followee) select u, f[k] from generate_series(1, 3) k union all select f[k], u from generate_series(1, 3) k
    union all values (f[1], f[4]), (f[4], f[1]), (f[5], u);

  -- あおいさんとのノート。次は審査の人の番
  d := _new_diary('pair', f[1], names[1], 2, 'now', z, null, null, null, false);
  insert into diary_members(diary_id, user_id, nick, pos) select d.id, u, name, 1 from profiles where id = u;
  update diaries set start_date = d0 where id = d.id;
  insert into pages(diary_id, n, day, author, body, date, weather, tz, pushed)
    values (d.id, 1, 1, f[1], 'ノート、はじめてみました。今日は電車で席をゆずってもらって、うれしかった。そっちはどんな一日だった？', d0, 'sun', z, true);

  -- 東京駅の「みんなの日記」
  select id into lm from landmarks where name = '東京駅' order by created_at limit 1;
  if lm is null then
    insert into landmarks(okey, name, lat, lng) values ('node/Q283196', '東京駅', 35.68083, 139.76694) on conflict (okey) do update set name = excluded.name returning id into lm;
  end if;
  insert into landmark_notes(landmark_id, author, author_name, body, day, at) values
    (lm, f[4], names[4], '待ち合わせまで30分。丸の内側の空が広くて、ずっと見ていられる。', d0 - 1, now() - interval '20 hours'),
    (lm, f[2], names[2], '新幹線を見送ったあと、ひとりで駅弁を買って帰った。', d0, now() - interval '3 hours');
  insert into lm_favs(user_id, landmark_id) values (u, lm) on conflict do nothing;
  return 'できました';
end $f$;


create or replace function public._opened(p_user uuid, p_day date) returns boolean
language sql stable security definer set search_path = public as $f$
  select coalesce(bool_and(_now() >= (p_day + _open_time(p_user, p_day)) at time zone z), false) from (
    select coalesce(nullif(tz, ''), 'Asia/Tokyo') z from profiles where id = p_user
    union all select tz_hold from profiles where id = p_user and tz_hold_until > now()) s
$f$;

CREATE OR REPLACE FUNCTION public.tonight(p_tz text DEFAULT NULL::text)
 RETURNS TABLE(author uuid, name text, photo_av text, at timestamp with time zone, body text, photo text, opened boolean, wrote boolean, mine boolean, id uuid, rx integer, cm integer)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $f$
#variable_conflict use_column
declare me uuid := auth.uid(); vtz text := coalesce(nullif(p_tz, ''), 'Asia/Tokyo'); lt timestamp; d0 date; op boolean; w boolean;
  tst boolean := exists(select 1 from admin_test t where t.user_id = auth.uid());
begin
  if me is null then return; end if;
  begin lt := _now() at time zone vtz; exception when others then vtz := 'Asia/Tokyo'; lt := _now() at time zone vtz; end;
  d0 := lt::date;
  if _is_reviewer(me) then perform _review_letters(me, d0); end if;
  perform _seal_due(array(select me union select f.followee from follows f where f.follower = me)); -- 20時をすぎた断片を、先に手紙にする
  w := exists(select 1 from daily_posts x where x.author = me and x.day = d0);
  op := w and lt::time >= _open_time(me, d0) and _opened(me, d0);
  return query
  select x.author, coalesce(pr.name, 'だれか'), pr.photo, x.at,
    case when op or x.author = me then x.body end, case when op or x.author = me then x.photo end, op, w, x.author = me,
    x.id, (select count(*)::int from daily_reactions dr where dr.post_id = x.id),
    (select count(*)::int from daily_comments dc where dc.post_id = x.id
      and not exists(select 1 from blocks bb where (bb.blocker = me and bb.blocked = dc.user_id) or (bb.blocker = dc.user_id and bb.blocked = me)))
  from (select me as u union select f.followee from follows f where f.follower = me) c join daily_posts x on x.author = c.u left join profiles pr on pr.id = x.author
  where x.day = d0 and not x.hidden and can_see_today(x.author)
    and (not x.is_test or x.author = me or tst)
    and not exists(select 1 from blocks bl where (bl.blocker = me and bl.blocked = x.author) or (bl.blocker = x.author and bl.blocked = me))
  order by (x.author = me) desc, x.at desc;
end $f$;

CREATE OR REPLACE FUNCTION public.last_night(p_tz text DEFAULT NULL::text)
 RETURNS TABLE(author uuid, name text, photo_av text, at timestamp with time zone, body text, photo text, opened boolean, wrote boolean, mine boolean, id uuid, rx integer, cm integer)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $f$
#variable_conflict use_column
declare me uuid := auth.uid(); vtz text := coalesce(nullif(p_tz, ''), 'Asia/Tokyo'); lt timestamp; d1 date; e boolean;
  tst boolean := exists(select 1 from admin_test t where t.user_id = auth.uid());
begin
  if me is null then return; end if;
  begin lt := _now() at time zone vtz; exception when others then vtz := 'Asia/Tokyo'; lt := _now() at time zone vtz; end;
  d1 := lt::date - 1;
  e := lt::time < _open_time(me, lt::date);
  return query
  select x.author, coalesce(pr.name, 'だれか'), pr.photo, x.at,
    case when o.o or x.author = me then x.body end, case when o.o or x.author = me then x.photo end, o.o, w.w, x.author = me,
    x.id, (select count(*)::int from daily_reactions dr where dr.post_id = x.id),
    (select count(*)::int from daily_comments dc where dc.post_id = x.id
      and not exists(select 1 from blocks bb where (bb.blocker = me and bb.blocked = dc.user_id) or (bb.blocker = dc.user_id and bb.blocked = me)))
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
end $f$;

CREATE OR REPLACE FUNCTION public.enter_landmark(p_id uuid, p_lat double precision, p_lng double precision)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $f$
declare me uuid := _me(); l landmarks; dist double precision;
begin
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
  select * into l from landmarks where id = p_id;
  if not found then raise exception 'その場所は見つかりませんでした'; end if;
  if not is_admin() then
    perform pg_advisory_xact_lock(hashtext('n' || me));
    delete from lm_tries where user_id = me and at < now() - interval '1 hour';
    if (select count(*) from lm_tries where user_id = me) >= 60 then
      raise exception '場所の確かめが多すぎます。少し時間をおいてください'; end if;
    insert into lm_tries(user_id) values (me);
  end if;
  dist := _dist_m(l.lat, l.lng, p_lat, p_lng);
  if dist <= l.radius_m or _is_reviewer(me) or (is_admin() and exists(select 1 from admin_test where user_id = me)) then
    insert into landmark_presence values (p_id, me, now() + interval '30 minutes')
    on conflict (landmark_id, user_id) do update set until = excluded.until;
    return json_build_object('ok', true, 'dist', round(dist));
  end if;
  return json_build_object('ok', false, 'dist', round(dist));
end $f$;

create or replace function public.my_status() returns json
language sql stable security definer set search_path = public as $f$
    select json_build_object('approved', public.is_approved(), 'admin', public.is_admin(), 'has_admin', exists(select 1 from admins),
      'terms', exists(select 1 from agreements where user_id = auth.uid() and ver >= 1),
      'words', exists(select 1 from agreements where user_id = auth.uid() and ver >= 4),
      'birth', exists(select 1 from birthdays where user_id = auth.uid()),
      'review', _is_reviewer(auth.uid()))
  $f$;

create or replace function duari_in.lm_blocked(p_author uuid) returns boolean
language sql stable security definer set search_path = public as $f$
    select exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = p_author) or (b.blocker = p_author and b.blocked = auth.uid()))
      or _is_review(auth.uid()) <> _is_review(p_author)
  $f$;

create trigger wall before insert on public.follows for each row execute function public._review_wall('follower', 'followee');
create trigger wall before insert on public.exchange_asks for each row execute function public._review_wall('from_user', 'to_user');
create trigger wall before insert on public.diary_members for each row execute function public._review_wall();

revoke execute on function public._is_review(uuid), public._is_reviewer(uuid), public._open_time(uuid, date), public._review_letters(uuid, date),
  public._review_wall(), public.review_setup(text) from public, anon, authenticated;
end $go$;

-- 審査用のアカウントを、アプリで登録して名前を決めたあとに（メールアドレスは、ここには書かない）：
--   select review_setup('登録したメールアドレス');
-- 審査の人がアカウントを消したときは、登録し直してもう一度。
