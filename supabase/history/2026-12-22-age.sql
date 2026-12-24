-- ===== 年齢の確認をアカウントごとに（2026-12-22 ユーザー「18歳以上だけ」「1 アカウントごと」）=====
-- 生まれた年と月を本人の記録として1回だけ保存する（あとから変えられない。変えるのは管理人だけ）。
-- だれも表から直接は読めず、関数だけが使う。知らない人とつながる3つの入口（random_match・ask_exchange・answer_ask）で18歳未満を断る。
create table if not exists public.birthdays (
  user_id uuid primary key references auth.users(id) on delete cascade,
  y int not null check (y between 1900 and 2100),
  m int not null check (m between 1 and 12),
  at timestamptz not null default now()
);
alter table public.birthdays enable row level security;
revoke all on public.birthdays from anon, authenticated;

create or replace function public._adult(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (extract(year from now() at time zone 'Asia/Tokyo')::int - b.y
           - case when extract(month from now() at time zone 'Asia/Tokyo')::int < b.m then 1 else 0 end) >= 18
         from birthdays b where b.user_id = p_user), false)
$$;
revoke execute on function public._adult(uuid) from public, anon, authenticated;

-- 自分の答え：null＝まだ答えていない、true＝18歳以上、false＝18歳未満
create or replace function public.my_age_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select case when exists(select 1 from birthdays where user_id = auth.uid()) then _adult(auth.uid()) end
$$;
revoke execute on function public.my_age_ok() from public, anon;
grant execute on function public.my_age_ok() to authenticated;

-- 生まれた年と月を保存（すでに答えていれば、前の答えのまま）
create or replace function public.set_birth(p_y int, p_m int) returns boolean
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); ny int := extract(year from now())::int;
begin
  if p_y is null or p_m is null or p_y < ny - 120 or p_y > ny or p_m < 1 or p_m > 12 then raise exception '生まれた年と月をえらんでください'; end if;
  insert into birthdays(user_id, y, m) values (me, p_y, p_m) on conflict (user_id) do nothing;
  return _adult(me);
end $$;
revoke execute on function public.set_birth(int, int) from public, anon;
grant execute on function public.set_birth(int, int) to authenticated;

CREATE OR REPLACE FUNCTION public.random_match(p_test boolean DEFAULT false, p_tz text DEFAULT NULL::text, p_cc text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := _me(); nick text := _need_profile(); t boolean := coalesce(p_test, false) and is_admin();
  w record; mine record; d diaries;
begin
  perform _need_approved();
  if not is_admin() and not _adult(me) then raise exception '知らない人とのノートは、18歳からです'; end if;
  perform pg_advisory_xact_lock(hashtext('duari_random_match'));
  for w in select mw.diary_id, mw.by_user, dd.code, dd.closed,
      (select count(*) from diary_members x where x.diary_id = mw.diary_id) as cnt,
      coalesce((select p.is_test from profiles p where p.id = mw.by_user), false) as tst
    from match_waits mw join diaries dd on dd.id = mw.diary_id
    where mw.by_user <> me order by mw.at
  loop
    if w.closed or w.cnt >= 2 then delete from match_waits where diary_id = w.diary_id; continue; end if;
    if w.tst <> t then continue; end if;
    if exists(select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id
              where a.user_id = me and b.user_id = w.by_user) then continue; end if;
    if exists(select 1 from blocks where (blocker = me and blocked = w.by_user) or (blocker = w.by_user and blocked = me)) then continue; end if;
    if is_banned(w.by_user) then continue; end if;
    if not w.tst and not _adult(w.by_user) then continue; end if;
    insert into diary_members(diary_id, user_id, nick, pos) values (w.diary_id, me, nick, 1);
    delete from match_waits where diary_id = w.diary_id;
    -- 自分の空の待ちノートは片づける
    for mine in select mw.diary_id from match_waits mw where mw.by_user = me loop
      delete from match_waits where diary_id = mine.diary_id;
      if (select count(*) from diary_members where diary_id = mine.diary_id) <= 1
         and not exists(select 1 from pages where diary_id = mine.diary_id) then
        delete from diaries where id = mine.diary_id;
      end if;
    end loop;
    return json_build_object('id', w.diary_id, 'code', w.code);
  end loop;
  select mw.diary_id, dd.code into mine from match_waits mw join diaries dd on dd.id = mw.diary_id where mw.by_user = me limit 1;
  if found then return json_build_object('id', mine.diary_id, 'code', mine.code); end if;
  d := _new_diary('random', me, nick, 2, 'slow', p_tz, p_cc, null, null, t);
  insert into match_waits(diary_id, by_user) values (d.id, me);
  return json_build_object('id', d.id, 'code', d.code);
end $function$;

CREATE OR REPLACE FUNCTION public.ask_exchange(p_note uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := _me(); nick text := _need_profile(); n landmark_notes;
begin
  perform _need_approved();
  if not is_admin() and not _adult(me) then raise exception '知らない人とのノートは、18歳からです'; end if;
  select * into n from landmark_notes where id = p_note and not hidden;
  if not found then raise exception 'この日記は見つかりませんでした'; end if;
  if n.author = me then raise exception '自分には申しこめません'; end if;
  if is_banned(n.author) then raise exception 'この人には申しこめません'; end if;
  if exists(select 1 from blocks where (blocker = me and blocked = n.author) or (blocker = n.author and blocked = me)) then
    raise exception 'この人には申しこめません'; end if;
  if exists(select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id join diaries d on d.id = a.diary_id
            where a.user_id = me and b.user_id = n.author and not d.closed) then
    raise exception 'この人とはもう交換日記をしています'; end if;
  if exists(select 1 from exchange_asks where from_user = me and to_user = n.author and (status = 'wait' or (status = 'no' and at > now() - interval '30 days'))) then
    raise exception 'この人にはもう申しこんでいます'; end if;
  if (select count(*) from exchange_asks where from_user = me and at > now() - interval '1 day') >= 3 then
    raise exception '申しこめるのは1日3回までです'; end if;
  insert into exchange_asks(from_user, to_user, note_id) values (me, n.author, n.id);
  return json_build_object('ok', true);
end $function$;

CREATE OR REPLACE FUNCTION public.answer_ask(p_id uuid, p_ok boolean, p_tz text DEFAULT NULL::text, p_cc text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := _me(); nick text := _need_profile(); a exchange_asks; fp profiles; d diaries;
begin
  select * into a from exchange_asks where id = p_id and to_user = me and status = 'wait' for update;
  if not found then raise exception 'この申しこみはもうありません'; end if;
  if not coalesce(p_ok, false) then
    update exchange_asks set status = 'no', answered_at = now() where id = a.id;
    return json_build_object('ok', false);
  end if;
  perform _need_approved();
  if not is_admin() and not _adult(me) then raise exception '知らない人とのノートは、18歳からです'; end if;
  if is_banned(a.from_user) or not (_adult(a.from_user) or exists(select 1 from admins ad where ad.user_id = a.from_user)) then raise exception 'この人とは始められません'; end if;
  select * into fp from profiles where id = a.from_user;
  d := _new_diary('random', a.from_user, coalesce(fp.name, 'だれか'), 2, 'slow', coalesce(fp.tz, p_tz), coalesce(fp.cc, p_cc), null, null, false);
  insert into diary_members(diary_id, user_id, nick, pos) values (d.id, me, nick, 1);
  update exchange_asks set status = 'ok', answered_at = now(), diary_id = d.id where id = a.id;
  return json_build_object('id', d.id, 'code', d.code);
end $function$;
