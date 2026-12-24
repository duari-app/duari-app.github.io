-- =============================================================
-- Duari（交換日記）Supabase 用の設定
-- Supabase の「SQL Editor」にこのファイルの中身を全部貼って「Run」を押してください。
-- 何度実行しても大丈夫なように書いてあります（作り直しのときも同じ手順）。
-- =============================================================

create extension if not exists pgcrypto;

-- ---------- テーブル ----------

-- 管理人（最初の1人は管理人の合言葉で、2人目からは管理人の招待の合言葉で）
create table if not exists public.admins(
  user_id uuid primary key,
  at timestamptz not null default now()
);

-- プロフィール（ペンネーム・写真アイコン・タイムゾーン）
create table if not exists public.profiles(
  id uuid primary key,
  name text not null check (char_length(name) between 1 and 16),
  photo text,
  tz text,
  cc text,
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ノート（1冊＝1か月）
create table if not exists public.diaries(
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  mode text not null check (mode in ('pair','group','random','solo')),
  max_members int not null default 2 check (max_members between 1 and 6),
  delivery text not null default 'now' check (delivery in ('now','slow')),
  vol int not null default 1,
  prev_id uuid references public.diaries(id) on delete set null,
  next_id uuid references public.diaries(id) on delete set null,
  created_by uuid,
  created_at timestamptz not null default now(),
  closed boolean not null default false,
  closed_by uuid,
  closed_by_admin boolean not null default false,
  closed_reason text,
  closed_at timestamptz,
  tz text,
  cc text,
  gname text,
  gcolor text,
  start_date date,
  is_test boolean not null default false
);

-- ノートのメンバー（pos の順に番が回る）
create table if not exists public.diary_members(
  diary_id uuid not null references public.diaries(id) on delete cascade,
  user_id uuid not null,
  nick text,
  pos int not null,
  joined_at timestamptz not null default now(),
  primary key(diary_id, user_id)
);
create index if not exists diary_members_user on public.diary_members(user_id);

-- 日記（ページの中の1人分）
create table if not exists public.pages(
  id bigint generated always as identity primary key,
  diary_id uuid not null references public.diaries(id) on delete cascade,
  n int not null,
  day int not null,
  author uuid not null,
  body text not null default '' check (char_length(body) <= 400),
  date date not null,
  at timestamptz not null default now(),
  deliver_at timestamptz not null default now(),
  topic text,
  weather text,
  tz text,
  cc text,
  photo text,
  ai boolean not null default false,
  hidden boolean not null default false,
  unique(diary_id, n)
);

-- 管理人が非表示にした日記の本文（管理人だけ読める）
create table if not exists public.hidden_pages(
  page_id bigint primary key references public.pages(id) on delete cascade,
  body text,
  photo text,
  at timestamptz not null default now()
);

-- 知らない人モードの待ちノート
create table if not exists public.match_waits(
  diary_id uuid primary key references public.diaries(id) on delete cascade,
  by_user uuid not null,
  at timestamptz not null default now()
);

create table if not exists public.blocks(
  blocker uuid not null,
  blocked uuid not null,
  at timestamptz not null default now(),
  primary key(blocker, blocked)
);

create table if not exists public.reports(
  id uuid primary key default gen_random_uuid(),
  reporter uuid not null,
  diary_id uuid references public.diaries(id) on delete set null,
  page_n int,
  author uuid,
  reason text not null,
  excerpt text,
  handled boolean not null default false,
  at timestamptz not null default now()
);

create table if not exists public.notices(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  kind text not null,
  body text not null,
  seen boolean not null default false,
  at timestamptz not null default now()
);
create index if not exists notices_user on public.notices(user_id);

create table if not exists public.bans(
  user_id uuid primary key,
  at timestamptz not null default now(),
  until timestamptz,
  is_out boolean not null default false
);


-- 場所に置く日記：ノートの場所（ノートとは別に持つ。公開範囲は今は members のみ。あとで public を足せる）
create table if not exists public.diary_places(
  diary_id uuid primary key references public.diaries(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  radius_m int not null default 200 check (radius_m between 50 and 5000),
  visibility text not null default 'members' check (visibility in ('members','public')),
  set_by uuid,
  at timestamptz not null default now()
);

-- その場所の近くにいると確かめられた記録（30分有効）
create table if not exists public.place_presence(
  diary_id uuid not null references public.diaries(id) on delete cascade,
  user_id uuid not null,
  until timestamptz not null,
  primary key(diary_id, user_id)
);

-- 招待制：使える人（合言葉・リンクで参加した人、招待の合言葉を使った人、管理人）
create table if not exists public.app_members(
  user_id uuid primary key,
  via text,
  at timestamptz not null default now()
);

-- 管理人が出す「招待の合言葉」
create table if not exists public.app_invites(
  code text primary key check (code ~ '^[A-Z0-9]{6}$'),
  uses_left int not null default 1,
  created_at timestamptz not null default now()
);

-- 合言葉の当てずっぽう対策（まちがえた回数）
create table if not exists public.join_fails(
  user_id uuid not null,
  at timestamptz not null default now()
);
create index if not exists join_fails_user on public.join_fails(user_id, at);

-- 管理人になるための秘密の合言葉（ハッシュだけを保存）
create table if not exists public.admin_secret(
  id int primary key default 1 check (id = 1),
  hash text not null
);

-- ---------- 判定用の関数 ----------

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from admins where user_id = auth.uid())
$$;

create or replace function public.is_approved() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from app_members where user_id = auth.uid()) or public.is_admin()
$$;

create or replace function public.is_member(p_diary uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from diary_members where diary_id = p_diary and user_id = auth.uid())
$$;

-- 写真の置き場所（文字列）から、メンバーかどうかを調べる
create or replace function public.is_member_txt(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then exists(select 1 from diary_members where diary_id = p::uuid and user_id = auth.uid())
    else false end
$$;

-- 管理人が読めるノートか（1人の日記は管理人も読めない：ユーザー決定 2026-12-16）
create or replace function public.admin_can(p_diary uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() and not exists(select 1 from diaries where id = p_diary and mode = 'solo')
$$;
create or replace function public.admin_can_txt(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.admin_can(p::uuid) else false end
$$;

create or replace function public.is_banned(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from bans where user_id = p_user and (until is null or until > now()))
$$;


-- 場所つきのノートなら、近くにいると確かめられているか（場所なしなら常に true）
create or replace function public.place_ok(p_diary uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists(select 1 from diary_places where diary_id = p_diary)
    or exists(select 1 from place_presence where diary_id = p_diary and user_id = auth.uid() and until > now())
$$;

-- 写真アイコンを見てよいか：本人・管理人・知らない人モード以外のノートで一緒の人
create or replace function public.can_see_photo(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user = auth.uid() or public.is_admin() or exists(
    select 1 from diary_members a
    join diary_members b on b.diary_id = a.diary_id
    join diaries d on d.id = a.diary_id
    where a.user_id = auth.uid() and b.user_id = p_user and d.mode <> 'random')
$$;

create or replace function public.place_ok_txt(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.place_ok(p::uuid) else false end
$$;

create or replace function public.can_see_photo_txt(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.can_see_photo(p::uuid) else false end
$$;

-- ---------- 読み取りの決まり（RLS） ----------
-- 書き込みはすべて下の関数（RPC）経由。テーブルへの直接の書き込みはできない。

alter table public.admins enable row level security;
alter table public.profiles enable row level security;
alter table public.diaries enable row level security;
alter table public.diary_members enable row level security;
alter table public.pages enable row level security;
alter table public.hidden_pages enable row level security;
alter table public.match_waits enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;
alter table public.notices enable row level security;
alter table public.bans enable row level security;
alter table public.app_members enable row level security;
alter table public.app_invites enable row level security;
alter table public.join_fails enable row level security;
alter table public.admin_secret enable row level security;
alter table public.diary_places enable row level security;
alter table public.place_presence enable row level security;

drop policy if exists r on public.admins;
create policy r on public.admins for select using (user_id = auth.uid());
drop policy if exists r on public.profiles;
create policy r on public.profiles for select using (id = auth.uid() or public.is_admin());
drop policy if exists r on public.diaries;
create policy r on public.diaries for select using (public.is_member(id) or public.admin_can(id));
drop policy if exists r on public.diary_members;
create policy r on public.diary_members for select using (public.is_member(diary_id) or public.admin_can(diary_id));
-- 届く前（8時間後の配達中）の日記は、書いた本人と管理人にしか見えない
drop policy if exists r on public.pages;
create policy r on public.pages for select using (
  public.admin_can(diary_id) or (public.is_member(diary_id) and public.place_ok(diary_id)
    and (author = auth.uid() or deliver_at <= now())));
drop policy if exists r on public.hidden_pages;
create policy r on public.hidden_pages for select using (public.is_admin());
drop policy if exists r on public.match_waits;
create policy r on public.match_waits for select using (public.is_admin());
drop policy if exists r on public.blocks;
create policy r on public.blocks for select using (blocker = auth.uid() or public.is_admin());
drop policy if exists r on public.reports;
create policy r on public.reports for select using (reporter = auth.uid() or public.is_admin());
drop policy if exists r on public.notices;
create policy r on public.notices for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists r on public.bans;
create policy r on public.bans for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists r on public.app_members;
create policy r on public.app_members for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists r on public.app_invites;
create policy r on public.app_invites for select using (public.is_admin());
drop policy if exists r on public.diary_places;
create policy r on public.diary_places for select using (public.is_member(diary_id) or public.admin_can(diary_id));
drop policy if exists r on public.place_presence;
create policy r on public.place_presence for select using (user_id = auth.uid() or public.is_admin());

revoke insert, update, delete on all tables in schema public from anon, authenticated;

-- ---------- 内部で使う関数 ----------

create or replace function public._me() returns uuid
language plpgsql stable as $$
begin
  if auth.uid() is null then raise exception 'ログインしていません'; end if;
  return auth.uid();
end $$;

create or replace function public._gen_code() returns text
language plpgsql as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; s text; i int;
begin
  loop
    s := '';
    for i in 1..6 loop s := s || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
    exit when not exists(select 1 from public.diaries where code = s);
  end loop;
  return s;
end $$;

create or replace function public._base_tz(d public.diaries) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(d.tz,
    (select p.tz from diary_members m join profiles p on p.id = m.user_id where m.diary_id = d.id order by m.pos limit 1),
    'Asia/Tokyo')
$$;

create or replace function public._today(d public.diaries, p_offset int default 0) returns date
language sql stable as $$
  select ((now() + make_interval(days => coalesce(p_offset, 0))) at time zone public._base_tz(d))::date
$$;

create or replace function public._month_end(p date) returns date
language sql immutable as $$
  select (date_trunc('month', p) + interval '1 month - 1 day')::date
$$;

create or replace function public._notify(p_user uuid, p_kind text, p_body text) returns void
language sql security definer set search_path = public as $$
  insert into notices(user_id, kind, body) values (p_user, p_kind, p_body)
$$;

create or replace function public._need_profile() returns text
language plpgsql stable security definer set search_path = public as $$
declare n text;
begin
  select name into n from profiles where id = public._me();
  if n is null then raise exception '先にペンネームを決めてください'; end if;
  if public.is_banned(auth.uid()) and not public.is_admin() then
    raise exception '管理人によって利用が止められています。いまは書けません';
  end if;
  return n;
end $$;

create or replace function public._need_approved() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_approved() then raise exception 'Duariは招待制です。もらったリンクか合言葉から始めてください'; end if;
end $$;

create or replace function public._new_diary(p_mode text, p_by uuid, p_nick text, p_max int, p_delivery text,
  p_tz text, p_cc text, p_gname text, p_gcolor text, p_test boolean) returns public.diaries
language plpgsql security definer set search_path = public as $$
declare d diaries;
begin
  insert into diaries(code, mode, max_members, delivery, created_by, tz, cc, gname, gcolor, is_test)
  values (_gen_code(), p_mode, case when p_mode = 'solo' then 1 else greatest(2, least(6, coalesce(p_max, 2))) end,
          case when p_mode = 'random' then 'slow' else coalesce(p_delivery, 'now') end,
          p_by, p_tz, p_cc,
          case when p_mode = 'group' then coalesce(nullif(trim(p_gname), ''), 'グループ') end,
          case when p_mode = 'group' then case when p_gcolor ~ '^#[0-9a-fA-F]{6}$' then p_gcolor else '#2f2f2f' end end,
          coalesce(p_test, false))
  returning * into d;
  insert into diary_members(diary_id, user_id, nick, pos) values (d.id, p_by, p_nick, 0);
  return d;
end $$;

-- ---------- 利用者が使う関数（RPC） ----------

-- 他の人のペンネームなど（同じノートの人だけ。知らない人モードだけの相手には写真を出さない）
create or replace function public.get_profiles(p_ids uuid[])
returns table(id uuid, name text, photo text, tz text, cc text)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, case when public.can_see_photo(p.id) then p.photo end, p.tz, p.cc
  from profiles p
  where p.id = any(p_ids) and (
    p.id = auth.uid() or public.is_admin() or exists(
      select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id
      where a.user_id = auth.uid() and b.user_id = p.id))
$$;

create or replace function public.save_profile(p_name text, p_photo text, p_tz text, p_cc text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); n text := left(trim(coalesce(p_name, '')), 16);
begin
  if n = '' then raise exception 'ペンネームを書いてください'; end if;
  if p_photo is not null and p_photo not like 'avatars/' || me || '/%' then raise exception '写真の場所が正しくありません'; end if;
  insert into profiles(id, name, photo, tz, cc) values (me, n, p_photo, p_tz, p_cc)
  on conflict (id) do update set name = excluded.name, photo = excluded.photo, tz = excluded.tz, cc = excluded.cc, updated_at = now();
  update diary_members set nick = n where user_id = me;
end $$;

create or replace function public.touch_profile(p_tz text, p_cc text) returns void
language sql security definer set search_path = public as $$
  update profiles set tz = p_tz, cc = p_cc, updated_at = now()
  where id = auth.uid() and (tz is distinct from p_tz or cc is distinct from p_cc)
$$;

-- 2人・グループのノートをつくる
create or replace function public.create_diary(p_mode text, p_delivery text default 'now', p_max int default 2,
  p_gname text default null, p_gcolor text default null, p_tz text default null, p_cc text default null)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); d diaries;
begin
  perform _need_approved();
  if p_mode not in ('pair', 'group') then raise exception 'モードが正しくありません'; end if;  -- 1人の日記は2026-12-16に廃止（ユーザー決定）
  d := _new_diary(p_mode, me, nick, case when p_mode = 'pair' then 2 when p_mode = 'solo' then 1 else p_max end, case when p_mode = 'solo' then 'now' else p_delivery end, p_tz, p_cc, p_gname, p_gcolor, false);
  return json_build_object('id', d.id, 'code', d.code);
end $$;

-- 合言葉で参加する
create or replace function public.join_diary(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); d diaries; cnt int; c text; inv app_invites;
begin
  c := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  if (select count(*) from join_fails where user_id = me and at > now() - interval '1 hour') >= 10 then
    raise exception '合言葉を何度もまちがえたので、1時間ほど待ってからもう一度どうぞ'; end if;
  select * into d from diaries where code = c for update;
  if not found or (d.mode = 'random' and not exists(select 1 from diary_members where diary_id = d.id and user_id = me)) then
    -- 招待の合言葉かどうか
    select * into inv from app_invites where code = c and uses_left > 0 for update;
    if found then
      update app_invites set uses_left = uses_left - 1 where code = c;
      insert into app_members(user_id, via) values (me, 'invite:' || c) on conflict do nothing;
      return json_build_object('invite', true);
    end if;
    insert into join_fails(user_id) values (me);
    return json_build_object('error', 'その合言葉のノートは見つかりませんでした');
  end if;
  if exists(select 1 from diary_members where diary_id = d.id and user_id = me) then
    return json_build_object('id', d.id, 'code', d.code);
  end if;
  if d.closed then raise exception 'このノートは終わっています'; end if;
  select count(*) into cnt from diary_members where diary_id = d.id;
  if cnt >= d.max_members then raise exception 'このノートはもう全員そろっています'; end if;
  insert into diary_members(diary_id, user_id, nick, pos)
  values (d.id, me, nick, (select coalesce(max(pos), -1) + 1 from diary_members where diary_id = d.id));
  insert into app_members(user_id, via) values (me, 'diary:' || d.code) on conflict do nothing;
  return json_build_object('id', d.id, 'code', d.code);
end $$;

-- 知らない誰かとつながる
create or replace function public.random_match(p_test boolean default false, p_tz text default null, p_cc text default null)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); t boolean := coalesce(p_test, false) and is_admin();
  w record; mine record; d diaries;
begin
  perform _need_approved();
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
end $$;

-- 日記の見出しだけ（配達中のものも含む。本文は入らない）：番と「届くまで」の表示に使う
create or replace function public.page_heads(p_ids uuid[])
returns table(diary_id uuid, n int, day int, author uuid, date date, at timestamptz, deliver_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.diary_id, p.n, p.day, p.author, p.date, p.at, p.deliver_at from pages p
  where p.diary_id = any(p_ids) and (public.is_member(p.diary_id) or public.admin_can(p.diary_id))
  order by p.diary_id, p.n
$$;

-- 番の決め方（抜けた人・書かない人への対処）
alter table public.diaries add column if not exists left_members jsonb not null default '[]';
-- 1人の日記（solo）を足す
do $$ declare c text; begin
  for c in select conname from pg_constraint where conrelid = 'public.diaries'::regclass and contype = 'c'
    and (pg_get_constraintdef(oid) like '%mode%' or pg_get_constraintdef(oid) like '%max_members%') loop
    execute format('alter table public.diaries drop constraint %I', c); end loop;
  alter table public.diaries add constraint diaries_mode_check check (mode in ('pair','group','random','solo'));
  alter table public.diaries add constraint diaries_max_members_check check (max_members between 1 and 6);
end $$;
alter table public.diaries add column if not exists skip_days int default 1;
alter table public.diaries alter column skip_days set default 1;

-- いまの番の人：最後に書いた人の次（抜けた人は元の位置で数える）。
-- 書いた日の翌日いっぱいまでは次の人の番。それを過ぎると skip_days 日ごとに次の人へ回る
create or replace function public._holder(d diaries, last pages, today date) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare ids uuid[]; ps int[]; n int; lp int; base int := 1; steps int := 0;
begin
  if last.id is null then return null; end if;
  select array_agg(user_id order by pos), array_agg(pos order by pos) into ids, ps
    from diary_members where diary_id = d.id;
  n := coalesce(array_length(ids, 1), 0);
  if n = 0 then return null; end if;
  select pos into lp from diary_members where diary_id = d.id and user_id = last.author;
  if lp is null then
    select (e->>'pos')::int into lp from jsonb_array_elements(coalesce(d.left_members, '[]'::jsonb)) e
      where e->>'id' = last.author::text order by e->>'at' desc limit 1;
  end if;
  if lp is not null then
    for i in 1..n loop if ps[i] > lp then base := i; exit; end if; end loop;
  end if;
  if coalesce(d.skip_days, 0) > 0 and last.date is not null then
    steps := greatest(0, today - last.date - 1) / d.skip_days;
  end if;
  return ids[((base - 1 + steps) % n) + 1];
end $$;
revoke all on function public._holder(diaries, pages, date) from public, anon, authenticated;


-- 催促（そっと知らせる）：1人1ノート1日1回
create table if not exists public.nudges(
  diary_id uuid not null references public.diaries(id) on delete cascade,
  from_user uuid not null,
  day date not null,
  primary key(diary_id, from_user, day)
);
alter table public.nudges enable row level security;

create or replace function public.nudge(p_diary uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); d diaries; last pages; today date; holder uuid; nm text; t text;
begin
  select * into d from diaries where id = p_diary;
  if not found or not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  if d.closed then raise exception 'このノートは終わっています'; end if;
  select * into last from pages where diary_id = d.id order by n desc limit 1;
  if last.id is null or last.deliver_at > now() then raise exception 'いまは知らせられません'; end if;
  today := _today(d, 0);
  holder := _holder(d, last, today);
  if holder is null or holder = me then raise exception 'いまはあなたの番です'; end if;
  if exists(select 1 from pages where diary_id = d.id and author = holder and date = today) then
    raise exception 'その人は今日もう書きました'; end if;
  insert into nudges(diary_id, from_user, day) values (d.id, me, today) on conflict do nothing;
  if not found then raise exception '今日はもう知らせました。また明日どうぞ'; end if;
  nm := coalesce((select name from profiles where id = me), 'だれか');
  t := case when d.mode = 'group' then 'グループ「' || coalesce(d.gname, 'グループ') || '」' else nm || ' さんとのノート' end;
  perform _notify(holder, 'nudge', t || 'で、あなたの番です。' || nm || ' さんが日記を待っています。');
end $$;

-- 日記を書いて届ける
create or replace function public.write_page(p_diary uuid, p_body text, p_weather text default null,
  p_topic text default null, p_photo text default null, p_tz text default null, p_cc text default null,
  p_as uuid default null, p_offset int default 0)
returns int language plpgsql security definer set search_path = public as $$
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
    -- 友だちとのノート（2人・グループ）は番が来たら何回でも（2026-12-16 ユーザー決定）
    if d.mode not in ('pair','group') and exists(select 1 from pages pg where pg.diary_id = d.id and pg.author = me and pg.date = today) then
      raise exception '今日はもう書きました'; end if;
  end if;
  if p_photo is not null and p_photo not like 'pages/' || d.id || '/' || me || '/%' then
    raise exception '写真の場所が正しくありません'; end if;
  if d.start_date is null then update diaries set start_date = st where id = d.id; end if;
  num := coalesce(last.n, 0) + 1;
  insert into pages(diary_id, n, day, author, body, date, deliver_at, topic, weather, tz, cc, photo)
  values (d.id, num, dayn, v_author, b, today,
          case when d.delivery = 'slow' and not d.is_test then now() + interval '8 hours' else now() end,
          left(p_topic, 60), case when p_weather in ('sun','cloud','rain','snow') then p_weather end,
          case when v_author = me then p_tz else (select pr.tz from profiles pr where pr.id = v_author) end,
          case when v_author = me then p_cc else (select pr.cc from profiles pr where pr.id = v_author) end,
          p_photo);
  return num;
end $$;

-- 次の月のノート
create or replace function public.next_volume(p_diary uuid, p_offset int default 0) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); d diaries; nd diaries; c text; off int := 0;
begin
  select * into d from diaries where id = p_diary for update;
  if not found or not is_member(d.id) then raise exception 'このノートのメンバーではありません'; end if;
  if d.next_id is not null then
    select code into c from diaries where id = d.next_id;
    return json_build_object('id', d.next_id, 'code', c);
  end if;
  if is_admin() then off := coalesce(p_offset, 0); end if;
  if d.start_date is null or _today(d, off) <= _month_end(d.start_date) then
    raise exception 'まだこの月のノートは終わっていません'; end if;
  insert into diaries(code, mode, max_members, delivery, vol, prev_id, created_by, tz, cc, gname, gcolor, is_test, closed)
  values (_gen_code(), d.mode, d.max_members, d.delivery, d.vol + 1, d.id, me, d.tz, d.cc, d.gname, d.gcolor, d.is_test, d.closed)
  returning * into nd;
  insert into diary_members(diary_id, user_id, nick, pos)
    select nd.id, user_id, nick, pos from diary_members where diary_id = d.id;
  update diaries set next_id = nd.id where id = d.id;
  return json_build_object('id', nd.id, 'code', nd.code);
end $$;

-- グループの名前と色
create or replace function public.set_group(p_diary uuid, p_gname text, p_gcolor text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _me();
  if not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  if p_gcolor is not null and p_gcolor !~ '^#[0-9a-fA-F]{6}$' then raise exception '色が正しくありません'; end if;
  update diaries set gname = coalesce(nullif(left(trim(p_gname), 16), ''), 'グループ'), gcolor = p_gcolor
  where id = p_diary and mode = 'group';
end $$;

-- 日記のページ（何日目）を、いまの日付の基準で入れ直す（2026-12-20）
-- 書いた時刻 at を基準のタイムゾーンの日付にして date を決め、day = date - 開始日 + 1（1冊の範囲に収める）。
-- 画面の並べ方（app.js の pDay）と同じ。番・1日1回・月の区切り・通知・書き出しは date / day を使うので、これでそろう。
-- テストモードのノートは日付を進めて書いているので触らない。
create or replace function public._redate_pages(p_diary uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d diaries; v_tz text; total int;
begin
  select * into d from diaries where id = p_diary;
  if not found or d.is_test then return; end if;
  v_tz := _base_tz(d);
  if d.start_date is null then
    update pages p set date = (p.at at time zone v_tz)::date where p.diary_id = d.id;
    return;
  end if;
  total := _month_end(d.start_date) - d.start_date + 1;
  update pages p set date = (p.at at time zone v_tz)::date,
    day = least(total, greatest(1, (p.at at time zone v_tz)::date - d.start_date + 1))
  where p.diary_id = d.id
    and (p.date is distinct from (p.at at time zone v_tz)::date
      or p.day is distinct from least(total, greatest(1, (p.at at time zone v_tz)::date - d.start_date + 1)));
end $$;
revoke all on function public._redate_pages(uuid) from public, anon, authenticated;

-- 日付の基準（国・タイムゾーン）。変えたら、そのノートの日記のページも新しい基準で入れ直す
create or replace function public.set_diary_tz(p_diary uuid, p_tz text, p_cc text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _me();
  if not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  if p_tz is not null then
    begin perform now() at time zone p_tz; exception when others then raise exception 'その国・都市は選べません'; end;
  end if;
  perform 1 from diaries where id = p_diary for update;
  update diaries set tz = p_tz, cc = p_cc where id = p_diary;
  perform _redate_pages(p_diary);
end $$;

-- 終わりにする（まだ誰も参加していなければ消す）
create or replace function public.close_diary(p_diary uuid) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); cnt int;
begin
  if not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  select count(*) into cnt from diary_members where diary_id = p_diary;
  if cnt <= 1 and not exists(select 1 from pages where diary_id = p_diary) then
    delete from diaries where id = p_diary;
    return 'deleted';
  end if;
  update diaries set closed = true, closed_by = me, closed_by_admin = false, closed_reason = null, closed_at = now()
  where id = p_diary;
  return 'closed';
end $$;

create or replace function public.reopen_diary(p_diary uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  update diaries set closed = false, closed_by = null, closed_at = null
  where id = p_diary and closed_by = me and not closed_by_admin
    and coalesce(closed_reason, '') <> 'block' and mode <> 'group';
  if not found then raise exception '再開できませんでした'; end if;
end $$;

-- グループからぬける
create or replace function public.leave_diary(p_diary uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); cnt int; m diary_members;
begin
  perform 1 from diaries where id = p_diary for update;
  select * into m from diary_members where diary_id = p_diary and user_id = me;
  if not found then raise exception 'このノートのメンバーではありません'; end if;
  update diaries set left_members = coalesce(left_members, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
    'id', me, 'pos', m.pos, 'nick', coalesce((select name from profiles where id = me), m.nick), 'at', now()))
  where id = p_diary;
  delete from diary_members where diary_id = p_diary and user_id = me;
  select count(*) into cnt from diary_members where diary_id = p_diary;
  if cnt < 2 and exists(select 1 from pages where diary_id = p_diary) then
    update diaries set closed = true, closed_at = now() where id = p_diary;
  end if;
  if cnt = 0 then delete from diaries where id = p_diary; end if;
end $$;

-- ブロック（このノートは終わり、二度とつながらない）
create or replace function public.block_user(p_diary uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  if not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  insert into blocks(blocker, blocked) values (me, p_user) on conflict do nothing;
  update diaries set closed = true, closed_by = me, closed_reason = 'block', closed_at = now() where id = p_diary;
end $$;

-- 管理人に知らせる（本文の抜き出しはサーバーで行う）
create or replace function public.report_page(p_diary uuid, p_n int, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); pg pages;
begin
  if not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  select * into pg from pages where diary_id = p_diary and n = p_n and deliver_at <= now();
  if not found then raise exception 'その日記は見つかりませんでした'; end if;
  insert into reports(reporter, diary_id, page_n, author, reason, excerpt)
  values (me, p_diary, p_n, pg.author, left(coalesce(p_reason, 'その他'), 60), pg.body);
end $$;

create or replace function public.mark_notices_seen(p_ids uuid[]) returns void
language sql security definer set search_path = public as $$
  update notices set seen = true where user_id = auth.uid() and id = any(p_ids)
$$;

-- 管理人がまだいなければ true
create or replace function public.has_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from admins)
$$;

-- 最初の1人だけが管理人になれる
drop function if exists public.claim_admin();
create or replace function public.claim_admin(p_secret text) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  perform pg_advisory_xact_lock(hashtext('duari_claim_admin'));
  if exists(select 1 from admins) then raise exception 'もう管理人がいます'; end if;
  if (select count(*) from join_fails where user_id = me and at > now() - interval '1 hour') >= 10 then
    raise exception 'まちがいが多いので、1時間ほど待ってからもう一度どうぞ'; end if;
  if not exists(select 1 from admin_secret where hash = encode(sha256(convert_to(upper(trim(coalesce(p_secret, ''))), 'UTF8')), 'hex')) then
    insert into join_fails(user_id) values (me);
    return json_build_object('error', '管理人の合言葉がちがいます'); end if;
  insert into admins(user_id) values (me);
  insert into app_members(user_id, via) values (me, 'admin') on conflict do nothing;
  return json_build_object('ok', true);
end $$;

-- 自分の状態（使えるか・管理人か）
create or replace function public.my_status() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('approved', public.is_approved(), 'admin', public.is_admin(), 'has_admin', exists(select 1 from admins))
$$;

-- 管理人：招待の合言葉をつくる
create or replace function public.admin_make_invite(p_uses int default 1) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  perform _need_admin();
  loop
    c := _gen_code();
    exit when not exists(select 1 from app_invites where code = c);
  end loop;
  insert into app_invites(code, uses_left) values (c, greatest(1, least(50, coalesce(p_uses, 1))));
  perform _alog('invite', null, null, c || '（' || greatest(1, least(50, coalesce(p_uses, 1))) || '人分）');
  return c;
end $$;

-- ---------- 管理人だけが使う関数 ----------

create or replace function public._need_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception '管理人だけができる操作です'; end if;
end $$;

create or replace function public.admin_set_closed(p_diary uuid, p_closed boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  update diaries set closed = p_closed, closed_by = null, closed_by_admin = p_closed,
    closed_at = case when p_closed then now() end, closed_reason = null where id = p_diary;
  perform _alog(case when p_closed then 'close' else 'reopen' end, null, p_diary, null);
end $$;

create or replace function public.admin_toggle_hidden(p_diary uuid, p_n int) returns boolean
language plpgsql security definer set search_path = public as $$
declare pg pages; h hidden_pages;
begin
  perform _need_admin();
  select * into pg from pages where diary_id = p_diary and n = p_n for update;
  if not found then raise exception 'その日記は見つかりませんでした'; end if;
  if pg.hidden then
    select * into h from hidden_pages where page_id = pg.id;
    update pages set hidden = false, body = coalesce(h.body, ''), photo = h.photo where id = pg.id;
    delete from hidden_pages where page_id = pg.id;
    perform _alog('show', pg.author, p_diary, p_n::text || '番目の日記');
    return false;
  end if;
  insert into hidden_pages(page_id, body, photo) values (pg.id, pg.body, pg.photo)
  on conflict (page_id) do update set body = excluded.body, photo = excluded.photo;
  update pages set hidden = true, body = '', photo = null where id = pg.id;
  perform _alog('hide', pg.author, p_diary, p_n::text || '番目の日記');
  return true;
end $$;

create or replace function public.admin_notify(p_user uuid, p_kind text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  perform _notify(p_user, p_kind, left(p_body, 400));
  perform _alog(case when p_kind = 'warn' then 'warn' else 'notify' end, p_user, null, left(p_body, 120));
end $$;

create or replace function public.admin_ban(p_user uuid, p_days int) returns void
language plpgsql security definer set search_path = public as $$
declare u timestamptz := case when coalesce(p_days, 0) > 0 then now() + make_interval(days => p_days) end;
begin
  perform _need_admin();
  insert into bans(user_id, until, is_out) values (p_user, u, false)
  on conflict (user_id) do update set at = now(), until = excluded.until, is_out = false;
  delete from match_waits where by_user = p_user;
  perform _alog('ban', p_user, null, case when coalesce(p_days, 0) > 0 then p_days::text || '日' else '期限なし' end);
  perform _notify(p_user, 'ban', 'きまりに反する書き込みがあったため、管理人が利用を止めました（'
    || coalesce(to_char(u at time zone 'Asia/Tokyo', 'MM/DD HH24:MI') || ' まで', '期限なし') || '）。');
end $$;

create or replace function public.admin_unban(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  delete from bans where user_id = p_user;
  perform _alog('unban', p_user, null, null);
  perform _notify(p_user, 'unban', '利用を再開できるようになりました。');
end $$;

create or replace function public.admin_out(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  update diaries set closed = true, closed_by_admin = true, closed_at = now()
  where not closed and id in (select diary_id from diary_members where user_id = p_user);
  insert into bans(user_id, until, is_out) values (p_user, null, true)
  on conflict (user_id) do update set at = now(), until = null, is_out = true;
  delete from match_waits where by_user = p_user;
  perform _alog('out', p_user, null, null);
  perform _notify(p_user, 'ban', 'きまりに反する書き込みがあったため、管理人が退会の手続きをしました。');
end $$;

create or replace function public.admin_report_done(p_report uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r reports;
begin
  perform _need_admin();
  update reports set handled = true where id = p_report returning * into r;
  if found then perform _alog('report_done', r.author, r.diary_id, r.reason); end if;
  if found then perform _notify(r.reporter, 'result', 'お知らせいただいた件を確認し、対応しました。ありがとうございました。'); end if;
end $$;

-- テストモード：テスト相手（架空の人）とテストノートを作る
create or replace function public._fake(i int) returns uuid
language plpgsql security definer set search_path = public as $$
declare id uuid := gen_random_uuid();
  names text[] := array['テスト太郎','テスト花子','テスト次郎','テスト桜','テスト健'];
  tzs text[] := array['Asia/Tokyo','Europe/London','America/New_York','Australia/Sydney','Asia/Seoul'];
  ccs text[] := array['JP','GB','US','AU','KR'];
  k int := (i % 5) + 1;
begin
  insert into profiles(id, name, tz, cc, is_test) values (id, names[k], tzs[k], ccs[k], true);
  return id;
end $$;

create or replace function public.admin_make_test(p_n int, p_tz text default null, p_cc text default null) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); d diaries; i int; f uuid;
begin
  perform _need_admin();
  d := _new_diary(case when p_n = 2 then 'pair' else 'group' end, me, nick, p_n, 'now', p_tz, p_cc, 'テストグループ', '#2f2f2f', true);
  for i in 1..(p_n - 1) loop
    f := _fake(i - 1);
    insert into diary_members(diary_id, user_id, nick, pos) select d.id, f, name, i from profiles where id = f;
  end loop;
  return json_build_object('id', d.id, 'code', d.code);
end $$;

create or replace function public.admin_make_wait() returns void
language plpgsql security definer set search_path = public as $$
declare f uuid; d diaries; p profiles;
begin
  perform _need_admin();
  f := _fake(floor(random() * 5)::int);
  select * into p from profiles where id = f;
  d := _new_diary('random', f, p.name, 2, 'slow', p.tz, p.cc, null, null, true);
  insert into match_waits(diary_id, by_user) values (d.id, f);
end $$;

create or replace function public.admin_clear_test() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform _need_admin();
  perform _clear_test_extra();
  delete from match_waits where by_user in (select id from profiles where is_test);
  with x as (delete from diaries where is_test returning 1) select count(*) into n from x;
  delete from diary_members where user_id in (select id from profiles where is_test);
  delete from profiles where is_test;
  return n;
end $$;


-- ---------- 場所に置く日記 ----------

-- 2点間の距離（メートル）
create or replace function public._dist_m(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
$$;

-- ノートの場所を決める（いまいる場所を使う）。2人・グループのノートだけ
drop function if exists public.set_place(uuid, text, double precision, double precision);
create or replace function public.set_place(p_diary uuid, p_name text, p_lat double precision, p_lng double precision, p_here boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); d diaries;
begin
  select * into d from diaries where id = p_diary;
  if not found or not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  if d.mode = 'random' then raise exception '知らない人とのノートには場所をつけられません'; end if;
  if p_lat is null or p_lng is null then raise exception '場所が分かりませんでした'; end if;
  insert into diary_places(diary_id, name, lat, lng, set_by)
  values (p_diary, coalesce(nullif(left(trim(p_name), 30), ''), '決めた場所'), p_lat, p_lng, me)
  on conflict (diary_id) do update set name = excluded.name, lat = excluded.lat, lng = excluded.lng, set_by = me, at = now();
  -- いまいる場所に置いた人は、そのまま開ける（名前でさがして置いたときは開かない）
  if not coalesce(p_here, true) then return; end if;
  insert into place_presence(diary_id, user_id, until) values (p_diary, me, now() + interval '30 minutes')
  on conflict (diary_id, user_id) do update set until = excluded.until;
end $$;

create or replace function public.clear_place(p_diary uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _me();
  if not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  delete from diary_places where diary_id = p_diary;
  delete from place_presence where diary_id = p_diary;
end $$;

-- いまの場所で開く：近ければ30分のあいだ読み書きできる。距離（メートル）を返す
create or replace function public.enter_place(p_diary uuid, p_lat double precision, p_lng double precision) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); pl diary_places; dist double precision;
begin
  if not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  select * into pl from diary_places where diary_id = p_diary;
  if not found then return json_build_object('ok', true, 'dist', 0); end if;
  dist := _dist_m(pl.lat, pl.lng, p_lat, p_lng);
  -- 管理人のテストモード中は、距離に関係なく開ける
  if dist <= pl.radius_m or (is_admin() and exists(select 1 from admin_test where user_id = me)) then
    insert into place_presence(diary_id, user_id, until) values (p_diary, me, now() + interval '30 minutes')
    on conflict (diary_id, user_id) do update set until = excluded.until;
    return json_build_object('ok', true, 'dist', round(dist));
  end if;
  return json_build_object('ok', false, 'dist', round(dist));
end $$;

-- ===== スマホの通知（Web Push）=====
create table if not exists public.push_subs(
  endpoint text primary key,
  user_id uuid not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subs enable row level security;
create table if not exists public.push_daily(user_id uuid not null, day date not null, primary key(user_id, day));
create table if not exists public.push_daily_k(user_id uuid not null, day date not null, kind text not null, primary key(user_id, day, kind));
alter table public.push_daily_k enable row level security;
alter table public.push_daily enable row level security;
alter table public.pages add column if not exists pushed boolean not null default false;
alter table public.notices add column if not exists pushed boolean not null default false;
update public.pages set pushed = true where not pushed and deliver_at < now() - interval '1 hour';
update public.notices set pushed = true where not pushed and at < now() - interval '1 hour';

create or replace function public.save_push_sub(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 or length(p_p256dh) > 200 or length(p_auth) > 100 then
    raise exception '通知の設定が正しくありません'; end if;
  insert into push_subs(endpoint, user_id, p256dh, auth) values (p_endpoint, me, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = me, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
end $$;

create or replace function public.delete_push_sub(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_subs where endpoint = p_endpoint and user_id = auth.uid()
$$;

-- その人がいま書ける（自分の番で、今日まだ書いていない）ノートがあるか
create or replace function public._my_turn(p_user uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare d diaries; last pages; cnt int;
begin
  for d in select x.* from diaries x join diary_members m on m.diary_id = x.id
           where m.user_id = p_user and not x.closed and not x.is_test loop
    select count(*) into cnt from diary_members where diary_id = d.id;
    if cnt < 2 then continue; end if;
    select * into last from pages where diary_id = d.id order by n desc limit 1;
    if last.id is not null and last.deliver_at > now() then continue; end if;
    if exists(select 1 from pages where diary_id = d.id and author = p_user and date = _today(d, 0)) then continue; end if;
    if last.id is null or _holder(d, last, _today(d, 0)) = p_user then return true; end if;
  end loop;
  return false;
end $$;

-- 送る通知を集める（通知サーバーだけが呼ぶ）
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
  insert into _msg select u.user_id, 'Duari', case when u.kind = 'nudge' then u.body else '管理人からお知らせがあります' end, app, 'n-' || u.kind from u;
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
        where x.day = lt::date and x.author <> r.user_id and not x.hidden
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

-- ===== ランドマークのみんなの日記（招待された人なら誰でも、200m以内で読み書き）=====
create table if not exists public.landmarks(
  id uuid primary key default gen_random_uuid(),
  okey text not null unique,
  name text not null,
  lat double precision not null,
  lng double precision not null,
  radius_m int not null default 200,
  created_by uuid,
  created_at timestamptz not null default now()
);
create table if not exists public.landmark_notes(
  id uuid primary key default gen_random_uuid(),
  landmark_id uuid not null references public.landmarks(id) on delete cascade,
  author uuid not null,
  author_name text not null,
  body text not null check (char_length(body) between 1 and 200),
  day date not null,
  at timestamptz not null default now(),
  hidden boolean not null default false
);
create index if not exists landmark_notes_lm on public.landmark_notes(landmark_id, at desc);
create table if not exists public.landmark_presence(
  landmark_id uuid not null references public.landmarks(id) on delete cascade,
  user_id uuid not null,
  until timestamptz not null,
  primary key(landmark_id, user_id)
);
alter table public.reports add column if not exists lm_note uuid;
alter table public.landmarks enable row level security;
alter table public.landmark_notes enable row level security;
alter table public.landmark_presence enable row level security;
drop policy if exists r on public.landmarks;
create policy r on public.landmarks for select using (public.is_approved());
drop policy if exists r on public.landmark_notes;
create policy r on public.landmark_notes for select using (
  public.is_admin() or author = auth.uid() or (
    public.is_approved() and not hidden
    and exists(select 1 from public.landmark_presence lp where lp.landmark_id = landmark_notes.landmark_id and lp.user_id = auth.uid() and lp.until > now())
    and not exists(select 1 from public.blocks b where b.blocker = auth.uid() and b.blocked = landmark_notes.author)));
drop policy if exists r on public.landmark_presence;
create policy r on public.landmark_presence for select using (user_id = auth.uid());

create or replace function public._lm_norm(t text) returns text language sql immutable as $$
  select regexp_replace(regexp_replace(regexp_replace(coalesce(t, ''), '[\s　]', '', 'g'), '^(JR|ＪＲ)', ''), '駅$', '')
$$;

-- 名前でさがした場所のメモ帳を開く（なければつくる）
create or replace function public.open_landmark(p_key text, p_name text, p_lat double precision, p_lng double precision) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); v uuid;
begin
  if not is_approved() then raise exception 'Duariは招待制です。招待された人だけが使えます'; end if;
  if p_key !~ '^[a-z]{1,10}/Q?[0-9]{1,20}$' then raise exception '場所が正しくありません'; end if;
  if p_lat is null or p_lng is null or abs(p_lat) > 90 or abs(p_lng) > 180 then raise exception '場所が正しくありません'; end if;
  -- 同じ名前の場所が近く（1.5km以内）にあれば、そのメモにまとめる（駅の改札ごとに分かれないように）
  select id into v from landmarks
    where okey = p_key or (_dist_m(lat, lng, p_lat, p_lng) < 1500 and (
            _lm_norm(name) = _lm_norm(p_name))
          and length(_lm_norm(p_name)) >= 2 and length(_lm_norm(name)) >= 2)
    order by (okey = p_key) desc, created_at limit 1;
  if v is not null then return v; end if;
  insert into landmarks(okey, name, lat, lng, created_by)
  values (p_key, coalesce(nullif(left(trim(p_name), 40), ''), '名前のない場所'), p_lat, p_lng, me)
  on conflict (okey) do nothing;
  select id into v from landmarks where okey = p_key;
  return v;
end $$;

-- メモのある場所の数（地図と一覧用）
create or replace function public.landmark_counts() returns table(landmark_id uuid, n bigint, last_at timestamptz)
language sql stable security definer set search_path = public as $$
  select ln.landmark_id, count(*), max(ln.at) from landmark_notes ln
  where public.is_approved() and not ln.hidden group by ln.landmark_id
$$;

create or replace function public.enter_landmark(p_id uuid, p_lat double precision, p_lng double precision) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); l landmarks; dist double precision;
begin
  if not is_approved() then raise exception 'Duariは招待制です。招待された人だけが使えます'; end if;
  select * into l from landmarks where id = p_id;
  if not found then raise exception 'その場所が見つかりません'; end if;
  dist := _dist_m(l.lat, l.lng, p_lat, p_lng);
  if dist <= l.radius_m or (is_admin() and exists(select 1 from admin_test where user_id = me)) then
    insert into landmark_presence values (p_id, me, now() + interval '30 minutes')
    on conflict (landmark_id, user_id) do update set until = excluded.until;
    return json_build_object('ok', true, 'dist', round(dist));
  end if;
  return json_build_object('ok', false, 'dist', round(dist));
end $$;

-- メモを書く（1つの場所に1日1回、200字まで）
create or replace function public.write_landmark_note(p_id uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nm text := _need_profile(); b text := left(trim(coalesce(p_body, '')), 400); tz text; today date;
begin
  if not is_approved() then raise exception 'Duariは招待制です。招待された人だけが使えます'; end if;
  if is_banned(me) then raise exception '管理人によって利用が止められています'; end if;
  if b = '' then raise exception 'なにか書いてから置きましょう'; end if;
  if not exists(select 1 from landmark_presence where landmark_id = p_id and user_id = me and until > now()) then
    raise exception 'この場所の近くでだけ書けます'; end if;
  select coalesce(p.tz, 'Asia/Tokyo') into tz from profiles p where p.id = me;
  begin today := (now() at time zone tz)::date; exception when others then today := (now() at time zone 'Asia/Tokyo')::date; end;
  if exists(select 1 from landmark_notes where landmark_id = p_id and author = me and day = today) then
    raise exception 'この場所には今日もう書きました。また明日どうぞ'; end if;
  insert into landmark_notes(landmark_id, author, author_name, body, day) values (p_id, me, nm, b, today);
end $$;

create or replace function public.report_landmark_note(p_note uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); n landmark_notes;
begin
  if not is_approved() then raise exception 'Duariは招待制です。招待された人だけが使えます'; end if;
  select * into n from landmark_notes where id = p_note;
  if not found then raise exception 'その日記が見つかりません'; end if;
  insert into reports(reporter, author, reason, excerpt, lm_note) values (me, n.author, left(coalesce(p_reason, ''), 60), left(n.body, 120), p_note);
end $$;

-- ブロック（ノートの外で。ランドマークのメモで使う）
create or replace function public.block_person(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  if p_user is null or p_user = me then raise exception 'ブロックできません'; end if;
  insert into blocks(blocker, blocked) values (me, p_user) on conflict do nothing;
end $$;

create or replace function public.admin_toggle_lm_note(p_note uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception '管理人だけができます'; end if;
  update landmark_notes set hidden = not hidden where id = p_note;
  perform _alog('lm_toggle', (select author from landmark_notes where id = p_note), null, (select case when hidden then '隠した：' else 'もどした：' end || left(body, 40) from landmark_notes where id = p_note));
end $$;

-- ===== リアクション（日記とみんなの日記。コメントはなし）=====
create table if not exists public.page_reactions(
  page_id bigint not null references public.pages(id) on delete cascade,
  user_id uuid not null,
  kind text check (kind in ('heart','good','laugh','wow','sad')),
  photo text,
  at timestamptz not null default now(),
  primary key(page_id, user_id)
);
create table if not exists public.lm_reactions(
  note_id uuid not null references public.landmark_notes(id) on delete cascade,
  user_id uuid not null,
  kind text not null check (kind in ('heart','good','laugh','wow','sad')),
  at timestamptz not null default now(),
  primary key(note_id, user_id)
);
alter table public.page_reactions enable row level security;
alter table public.lm_reactions enable row level security;
drop policy if exists r on public.page_reactions;
create policy r on public.page_reactions for select using (
  exists(select 1 from public.pages p where p.id = page_id and (public.is_member(p.diary_id) or public.admin_can(p.diary_id))));
drop policy if exists r on public.lm_reactions;
create policy r on public.lm_reactions for select using (
  exists(select 1 from public.landmark_notes n where n.id = note_id));

drop function if exists public.react_page(bigint, text);
create or replace function public.react_page(p_page bigint, p_kind text, p_photo text default null) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); pg pages; md text;
begin
  perform _need_profile();
  select * into pg from pages where id = p_page;
  select mode into md from diaries where id = pg.diary_id;
  if not found or not is_member(pg.diary_id) then raise exception 'このノートのメンバーではありません'; end if;
  if pg.author = me then raise exception '自分の日記にはリアクションできません'; end if;
  if pg.deliver_at > now() or pg.hidden then raise exception 'この日記にはリアクションできません'; end if;
  if not place_ok(pg.diary_id) then raise exception 'このノートは、決めた場所の近くでだけ開けます'; end if;
  if p_kind is null and p_photo is null then delete from page_reactions where page_id = p_page and user_id = me; return; end if;
  if p_photo is not null then
    if md = 'random' then raise exception '知らない人とのノートでは、写真のリアクションは使えません'; end if;
    if p_photo not like 'pages/' || pg.diary_id || '/' || me || '/%' then raise exception '写真の場所が正しくありません'; end if;
    p_kind := null;
  elsif p_kind not in ('heart','good','laugh','wow','sad') then raise exception 'リアクションが正しくありません'; end if;
  insert into page_reactions(page_id, user_id, kind, photo) values (p_page, me, p_kind, p_photo)
  on conflict (page_id, user_id) do update set kind = excluded.kind, photo = excluded.photo, at = now();
end $$;

create or replace function public.react_lm(p_note uuid, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); n landmark_notes;
begin
  perform _need_profile();
  if not is_approved() then raise exception 'Duariは招待制です。招待された人だけが使えます'; end if;
  select * into n from landmark_notes where id = p_note and not hidden;
  if not found then raise exception 'その日記が見つかりません'; end if;
  if n.author = me then raise exception '自分の日記にはリアクションできません'; end if;
  if not exists(select 1 from landmark_presence where landmark_id = n.landmark_id and user_id = me and until > now()) then
    raise exception 'この場所の近くでだけできます'; end if;
  if p_kind is null then delete from lm_reactions where note_id = p_note and user_id = me; return; end if;
  if p_kind not in ('heart','good','laugh','wow','sad') then raise exception 'リアクションが正しくありません'; end if;
  insert into lm_reactions(note_id, user_id, kind) values (p_note, me, p_kind)
  on conflict (note_id, user_id) do update set kind = excluded.kind, at = now();
end $$;

-- ===== お知らせ（新しい機能や直したところを、みんなに知らせる）=====
create table if not exists public.announcements(
  id uuid primary key default gen_random_uuid(),
  key text unique,
  title text not null check (char_length(title) between 1 and 60),
  body text not null check (char_length(body) between 1 and 1000),
  at timestamptz not null default now(),
  pushed boolean not null default false
);
alter table public.announcements enable row level security;
drop policy if exists r on public.announcements;
create policy r on public.announcements for select using (auth.uid() is not null);

create or replace function public.admin_announce(p_title text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception '管理人だけができます'; end if;
  insert into announcements(title, body) values (left(trim(p_title), 60), left(trim(p_body), 1000));
  perform _alog('announce', null, null, p_title);
end $$;

create or replace function public.admin_delete_announcement(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception '管理人だけができます'; end if;
  delete from announcements where id = p_id;
end $$;

-- これまでの更新（最初のお知らせ。通知は送らない）
insert into public.announcements(key, title, body, at, pushed) values
 ('2026-12-15-supabase', 'Duariが新しくなりました', '友達にリンクを送るだけで使えるようになりました。データは安全なサーバーに保存され、招待された人だけが使えます。ホーム画面に追加して使うのがおすすめです。使い方は「きまり」の一番下の「使い方ガイド」から見られます。', '2026-12-15 05:55+00', true),
 ('2026-12-15-turn', '書かない人がいても止まらなくなりました', '番が来た次の日いっぱいまでに書かないと、番は次の人に回ります。待っている人は「…」から「そっと知らせる」で、番の人に知らせられます（1日1回）。グループで誰かがぬけても、番は順番どおりに回ります。', '2026-12-15 06:25+00', true),
 ('2026-12-15-push', 'スマホに通知が届くようになりました', '日記が届いたとき、あなたの番が来たとき、「そっと知らせる」を押されたとき、毎日20時（あなたの番でまだ書いていないとき）に届きます。本棚の「通知をオンにしませんか？」か、右上の自分の名前→「スマホの通知」でオンにしてください。iPhoneはホーム画面に追加したDuariからオンにできます。', '2026-12-15 06:35+00', true),
 ('2026-12-15-places', '「場所」タブができました', '下の「場所」タブで、場所のメモとノートが使えます。「みんなの日記」は駅や建物の名前でさがすと開く、招待された人なら誰でも書けるメモです。読むのも書くのも、その場所から200m以内で。仲間だけで使う「場所のノート」もつくれます。地図に印が出ます。', '2026-12-15 07:10+00', true),
 ('2026-12-15-react', '自撮りでリアクションできるようになりました', '相手の日記の下のカメラのボタンを押すと、その場で撮った自分の顔でリアクションできます。知らない人とのノートとみんなの日記では、顔が出ないよう絵文字になります。自分のリアクションを押すと取り消せます。', '2026-12-15 07:30+00', true)
,
 ('2026-12-15-testmode', '管理人のテストモードを直しました', '管理人がテストモードをオフにすると、テスト中に作ったノートやテスト相手、テスト中に書いた日記・リアクションが自動で消えるようになりました。みなさんのノートには影響ありません。', '2026-12-15 07:40+00', true),
 ('2026-12-15-react2', 'リアクションが見やすくなりました', 'リアクションの下に名前が出るようになりました。リアクションを押すと、写真が大きく表示され、誰がいつリアクションしたか分かります。ほかの人の写真は長押しで保存できないようにしました。', '2026-12-15 07:50+00', true),
 ('2026-12-15-pois', '地図に駅や名所のメモが出るようになりました', '「場所」タブの地図を近づけると、駅や名所、大きな公園などに、まだ何も書かれていない「みんなの日記」が灰色の印で出ます。押すとそのメモが開きます。書かれている日記は緑の印です。', '2026-12-15 08:00+00', true),
 ('2026-12-15-near', '近くのメモが探しやすくなりました', '「場所」タブを開くと、いまいる場所の地図が出て、その下に近くの駅・名所の日記が近い順に並びます。それぞれ、いまの場所からの距離が出ます。メモを読んだり書いたりできるのは、その場所から200m以内にいるときです。', '2026-12-15 08:10+00', true),
 ('2026-12-15-cluster', '地図の印が遠くからでも見えるようになりました', '「みんなの日記」の印をオレンジにして大きくしました。地図を遠くから見ると、近くの印がまとまって数字の丸（その中にある印の数）になり、近づくにつれて1つずつに分かれます。印を押すと、名前といまの場所からの距離が出ます。', '2026-12-15 08:20+00', true)
on conflict (key) do nothing;
insert into announcements(key, title, body, at, pushed) values
 ('2026-12-15-pois-jp', '地図の印を日本の主な駅と名所にしぼりました', '地図に出す「みんなの日記」を、日本の主な駅と、有名な名所・お寺・神社・城・公園など約2,300か所にしぼりました。一度にまとめて読みこむので、すぐに表示されます。海外の印はしばらくお休みです。', '2026-12-15 09:40+00', true),
 ('2026-12-15-univ', '地図に大学が出るようになりました', '「場所」タブの地図に、日本中の大学（約750校）の「みんなの日記」を足しました。キャンパスの200m以内に行くと、読んだり書いたりできます。', '2026-12-15 09:50+00', true),
 ('2026-12-16-noplacenote', '「場所」タブをすっきりさせました', '「場所」タブから、仲間だけの場所のノートをつくる入口をなくし、地図と「みんなの日記」だけにしました。', '2026-12-15 19:10+00', true),
 ('2026-12-16-tour', '使い方の案内ができました', 'はじめて開いたときに、「ようこそ」から1画面ずつ使い方を紹介する案内が出るようになりました。右上の「?」の「使い方の案内を見る」から、いつでも見直せます。', '2026-12-15 19:30+00', true),
 ('2026-12-16-wrap', '文章を読みやすくしました', 'アプリの中の文章が、言葉の途中ではなく、文節の切れ目で改行されるようにしました。', '2026-12-15 19:45+00', true),
 ('2026-12-16-motion', '動きをつけました', '画面を移るとき、ページをめくるとき、案内を進めるとき、確認やメニューが出るときに、控えめな動きがつくようにしました。ボタンは押したときに少し沈みます。iPhoneの「視差効果を減らす」をオンにしている人には動きません。', '2026-12-15 19:55+00', true),
 ('2026-12-16-rename', '「みんなのメモ」は「みんなの日記」になりました', '駅や名所、大学に置かれている「みんなのメモ」の名前を「みんなの日記」に変えました。使い方は同じで、その場所の200m以内で読んだり書いたりできます。', '2026-12-15 20:00+00', true),
 ('2026-12-16-fav', 'みんなの日記をお気に入りに入れられるようになりました', 'よく行く場所のみんなの日記は、右上の星を押すとお気に入りに入ります。近くにいなくても入れられます。お気に入りは「場所」タブの一番上に並ぶので、さがさずにすぐ開けます。', '2026-12-15 20:10+00', true)
on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values
 ('2026-12-16-diaryview', 'ノートの画面を見やすくしました', '「○○さんがぬけました」の表示をなくしました。上の「いまの時刻」は、同じ国の人を1つにまとめて短くしました。写真は日記の本文の後ろに出るようにし、本文の文字を少し小さくしました。', '2026-12-15 20:20+00', true)
on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values
 ('2026-12-16-look', '見た目を落ち着いた色にしました', 'ボタンや印の色を、ロゴと同じワイン色にそろえました。背景を紙のような温かい色にし、太字や塗りつぶしのボタンを減らして、地図も色を抑えました。', '2026-12-15 20:30+00', true)
on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values
 ('2026-12-16-short', '説明を短くしました', 'アプリの中の説明を一言にし、なくても分かるところは消しました。くわしくは右上の「?」から見られます。', '2026-12-15 20:40+00', true)
on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values
 ('2026-12-16-tabname', '「場所」タブの名前を変えました', '下の「場所」タブは「みんなの日記」になりました。', '2026-12-15 20:50+00', true)
on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values
 ('2026-12-16-fit', 'スクロールせずに見られるようにしました', '「はじめる」は4つから選ぶ形に。「みんなの日記」は上でさがせて、近くの3か所が地図の下に出ます。', '2026-12-15 21:00+00', true)
on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values
 ('2026-12-16-friends', '「2人」と「グループ」を「友だちと」にまとめました', '「はじめる」の「友だちと」で、2〜6人から人数を選んでつくります。グループでも「ひと晩おいて届く」が選べます。今あるノートはそのままです。', '2026-12-15 21:10+00', true)
on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values
 ('2026-12-16-short-page', 'ノートの画面がスクロールしなくなりました', 'ページには日記の冒頭だけが出て、「続きを読む」を押すと全文が開きます。写真は小さく出て、押すと大きくなります。日記は今までどおり400字まで書けます。', '2026-12-15 21:20+00', true)
on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values
 ('2026-12-16-rxsheet', 'リアクションが大きく見られるようになりました', 'リアクションを押すと下から出てきて、大きな丸で見られます。下の小さな丸で、ほかの人のリアクションに切り替えられます。下に引くと閉じます。写真を押すと画面いっぱいに大きくなります。', '2026-12-15 21:30+00', true)
on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values
 ('2026-12-16-solo', '1人で書く日記ができました', '「はじめる」の「1人で」から、自分だけの日記をつくれます。順番を待たずに1日1ページ書けて、ほかの人も管理人も読めません。', '2026-12-15 21:40+00', true)
on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values
 ('2026-12-16-fly', 'さがすと地図がその場所へ飛びます', '「みんなの日記」で名前をさがして選ぶと、地図がその場所へ移って印が出ます。印を押すと開きます。駅や大学は、地図に入っている名前からもさがします。', '2026-12-15 21:50+00', true)
on conflict (key) do nothing;
update announcements set body='「みんなの日記」で名前をさがしたり、近くやお気に入りの一覧を押したりすると、地図がその場所へ移って印が出ます。印を押すと開きます。' where key='2026-12-16-fly';
insert into announcements(key, title, body, at, pushed) values ('2026-12-16-admin', '管理人の見回りを強くしました', '管理人が、みんなの日記の見回りや、2つに分かれてしまったアカウントのまとめをできるようになりました。調整するときは「メンテナンス中」と表示されます。1人の日記は、今までどおり管理人も読めません。', '2026-12-15 22:40+00', true)
on conflict (key) do nothing;
insert into announcements(key, title, body, at, pushed) values ('2026-12-16-mark', 'Duariの小さな印', 'ロゴのDから作った「ふたりのD」を、ようこそ案内と空の本棚に置きました。ふたつが近づいて、1つのDになります。', '2026-12-15 22:50+00', true)
on conflict (key) do nothing;
insert into announcements(key, title, body, at, pushed) values ('2026-12-16-logo', 'ロゴが新しくなりました', 'Dはロゴの印そのものになり、ariはまだ書かれていない下書きの形です。相手が書くまで次は開けない、Duariの決まりを名前に込めました。', '2026-12-16 00:15+00', true)
on conflict (key) do nothing;
update announcements set title='ノートの画面がスクロールしなくなりました', body='ページには日記の冒頭だけが出て、「続きを読む」を押すと全文が開きます。写真は小さく出て、押すと大きくなります。日記は今までどおり400字まで書けます。' where key='2026-12-16-short-page';
update announcements set body = replace(body, '「場所」タブ', '「みんなの日記」タブ') where key in ('2026-12-16-fav','2026-12-15-pois','2026-12-15-cluster');
update announcements set body = replace(body, 'オレンジ', 'ワイン色') where key = '2026-12-15-cluster';
update announcements set title = replace(title, 'みんなのメモ', 'みんなの日記'), body = replace(body, 'みんなのメモ', 'みんなの日記') where key <> '2026-12-16-rename' and (title like '%みんなのメモ%' or body like '%みんなのメモ%');
update announcements set body = replace(replace(body, '灰色の印', 'ワイン色の印'), 'オレンジの印', 'ワイン色の印') where key = '2026-12-15-pois';

-- ===== テストモード：オフにしたら、テスト中にやったことを全部消す =====
create table if not exists public.admin_test(user_id uuid primary key, started_at timestamptz not null default now());
alter table public.admin_test enable row level security;

create or replace function public.admin_test_start() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  insert into admin_test(user_id, started_at) values (auth.uid(), now())
  on conflict (user_id) do update set started_at = now();
end $$;

create or replace function public.admin_test_end() returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); st timestamptz; nd int := 0; np int := 0; nm int := 0; nr int := 0;
begin
  perform _need_admin();
  perform _clear_test_extra();
  select started_at into st from admin_test where user_id = me;
  -- テスト相手・テストノートに関わるもの
  delete from reports where diary_id in (select id from diaries where is_test)
    or reporter in (select id from profiles where is_test) or author in (select id from profiles where is_test);
  delete from notices where user_id in (select id from profiles where is_test);
  delete from exchange_asks where from_user in (select id from profiles where is_test) or to_user in (select id from profiles where is_test);
  delete from lm_favs where user_id = me and at >= st;
  delete from blocks where blocker in (select id from profiles where is_test) or blocked in (select id from profiles where is_test);
  delete from match_waits where by_user in (select id from profiles where is_test);
  with x as (delete from diaries where is_test returning 1) select count(*) into nd from x;
  delete from diary_members where user_id in (select id from profiles where is_test);
  delete from profiles where is_test;
  -- テストモード中に管理人がしたこと（本物のノートやみんなの日記への書き込み・リアクションなど）
  if st is not null then
    with x as (delete from pages where author = me and at >= st returning 1) select count(*) into np from x;
    with x as (delete from landmark_notes where author = me and at >= st returning 1) select count(*) into nm from x;
    delete from landmarks l where l.created_by = me and l.created_at >= st
      and not exists(select 1 from landmark_notes n where n.landmark_id = l.id);
    with x as (delete from page_reactions where user_id = me and at >= st returning 1) select count(*) into nr from x;
    with y as (delete from lm_reactions where user_id = me and at >= st returning 1) select nr + count(*) into nr from y;
    delete from nudges where from_user = me and day >= (st at time zone 'UTC')::date - 1;
    delete from reports where reporter = me and at >= st;
    delete from blocks where blocker = me and at >= st;
  end if;
  delete from admin_test where user_id = me;
  return json_build_object('diaries', nd, 'pages', np, 'memos', nm, 'reactions', nr);
end $$;

drop table if exists public.poi_cache;

-- みんなの日記のお気に入り（近くにいなくても入れられる）
create table if not exists public.lm_favs(
  user_id uuid not null,
  landmark_id uuid not null references public.landmarks(id) on delete cascade,
  at timestamptz not null default now(),
  primary key(user_id, landmark_id)
);
alter table public.lm_favs enable row level security;
drop policy if exists lm_favs_own on public.lm_favs;
create policy lm_favs_own on public.lm_favs for select to authenticated using (user_id = auth.uid());
create or replace function public.toggle_lm_fav(p_lm uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  if not exists (select 1 from landmarks where id = p_lm) then raise exception 'この場所は見つかりません'; end if;
  if exists (select 1 from lm_favs where user_id = me and landmark_id = p_lm) then
    delete from lm_favs where user_id = me and landmark_id = p_lm; return false;
  end if;
  if (select count(*) from lm_favs where user_id = me) >= 100 then raise exception 'お気に入りは100か所までです'; end if;
  insert into lm_favs(user_id, landmark_id) values (me, p_lm); return true;
end $$;

-- 地図の駅・名所（日本の主要なものだけ。中身は supabase/pois_jp.sql で入れる）
create table if not exists public.pois(id text primary key, name text not null, lat double precision not null, lng double precision not null, kind text not null);
alter table public.pois enable row level security;
drop function if exists public.poi_overview();
create or replace function public.poi_all() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_array(id, name, round(lat::numeric, 5), round(lng::numeric, 5))), '[]'::jsonb) from pois
$$;

-- ===== 管理人画面の追加機能（2026-12-16）=====
-- 対応の記録
create table if not exists public.admin_log(
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  action text not null,
  target_user uuid,
  target_diary uuid,
  detail text
);
alter table public.admin_log enable row level security;
drop policy if exists r on public.admin_log;
create policy r on public.admin_log for select using (public.is_admin());
create or replace function public._alog(p_action text, p_user uuid, p_diary uuid, p_detail text) returns void
language sql security definer set search_path = public as $$
  insert into admin_log(action, target_user, target_diary, detail) values (p_action, p_user, p_diary, left(p_detail, 300))
$$;

-- アプリの設定（メンテナンス中の表示など）。読むのは誰でも、変えるのは管理人だけ
create table if not exists public.app_settings(
  key text primary key,
  value jsonb not null,
  at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
drop policy if exists r on public.app_settings;
create policy r on public.app_settings for select using (true);
grant select on public.app_settings to anon, authenticated;
create or replace function public.admin_set_maintenance(p_on boolean, p_msg text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  insert into app_settings(key, value) values ('maintenance', jsonb_build_object('on', p_on, 'msg', left(coalesce(p_msg, ''), 200)))
  on conflict (key) do update set value = excluded.value, at = now();
  perform _alog(case when p_on then 'maint_on' else 'maint_off' end, null, null, p_msg);
end $$;

-- 利用者の一覧（数字だけ。日記の中身は返さない）
create or replace function public.admin_users() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _need_admin();
  return coalesce((select jsonb_agg(x order by x->>'last' desc nulls last) from (
    select jsonb_build_object(
      'id', p.id, 'name', p.name, 'photo', p.photo, 'cc', p.cc, 'since', p.created_at,
      'via', am.via, 'admin', exists(select 1 from admins a where a.user_id = p.id),
      'ban', b.until, 'banned', b.user_id is not null and (b.until is null or b.until > now()), 'out', coalesce(b.is_out, false),
      'notes', (select count(*) from diary_members m join diaries d on d.id = m.diary_id where m.user_id = p.id and not d.is_test),
      'pages', (select count(*) from pages g where g.author = p.id),
      'last', greatest((select max(at) from pages g where g.author = p.id), (select max(at) from landmark_notes l where l.author = p.id))
    ) x from profiles p left join app_members am on am.user_id = p.id left join bans b on b.user_id = p.id
    where not p.is_test) s), '[]'::jsonb);
end $$;

-- 同じノートに同じペンネームが2人いる＝二重アカウントの候補
create or replace function public.admin_dupes() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _need_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('diary', d.code, 'gname', d.gname, 'name', pa.name,
      'a', a.user_id, 'b', b.user_id,
      'a_pages', (select count(*) from pages g where g.diary_id = d.id and g.author = a.user_id),
      'b_pages', (select count(*) from pages g where g.diary_id = d.id and g.author = b.user_id),
      'a_at', a.joined_at, 'b_at', b.joined_at))
    from diary_members a join diary_members b on b.diary_id = a.diary_id and a.user_id < b.user_id
    join profiles pa on pa.id = a.user_id join profiles pb on pb.id = b.user_id
    join diaries d on d.id = a.diary_id
    where lower(trim(pa.name)) = lower(trim(pb.name)) and not d.is_test), '[]'::jsonb);
end $$;

-- 二重アカウントをまとめる（from の分を to へ移し、from はノートから外す）
create or replace function public.admin_merge_users(p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  if p_from = p_to then raise exception '同じ人です'; end if;
  if not exists(select 1 from profiles where id = p_to) then raise exception 'まとめる先が見つかりません'; end if;
  -- ノート：to がいないノートは from の席をそのまま to に、両方いるノートは from を外す
  delete from diary_members m where m.user_id = p_from and exists(select 1 from diary_members x where x.diary_id = m.diary_id and x.user_id = p_to);
  update diary_members set user_id = p_to where user_id = p_from;
  update pages set author = p_to where author = p_from;
  delete from page_reactions r where r.user_id = p_from and exists(select 1 from page_reactions x where x.page_id = r.page_id and x.user_id = p_to);
  update page_reactions set user_id = p_to where user_id = p_from;
  update landmark_notes set author = p_to where author = p_from;
  delete from lm_reactions r where r.user_id = p_from and exists(select 1 from lm_reactions x where x.note_id = r.note_id and x.user_id = p_to);
  update lm_reactions set user_id = p_to where user_id = p_from;
  insert into lm_favs(user_id, landmark_id) select p_to, landmark_id from lm_favs where user_id = p_from on conflict do nothing;
  delete from lm_favs where user_id = p_from;
  insert into blocks(blocker, blocked) select p_to, blocked from blocks where blocker = p_from and blocked <> p_to on conflict do nothing;
  delete from blocks where blocker = p_from;
  update match_waits set by_user = p_to where by_user = p_from;
  insert into app_members(user_id, via) select p_to, via from app_members where user_id = p_from on conflict do nothing;
  perform _alog('merge', p_to, null, 'まとめた元：' || coalesce((select name from profiles where id = p_from), '') || '（' || left(p_from::text, 8) || '）');
end $$;

-- 招待の合言葉の一覧と取り消し
create or replace function public.admin_invites() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _need_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('code', i.code, 'left', i.uses_left, 'at', i.created_at,
      'used', (select coalesce(jsonb_agg(jsonb_build_object('id', m.user_id, 'name', p.name, 'at', m.at) order by m.at), '[]'::jsonb)
               from app_members m left join profiles p on p.id = m.user_id where m.via = 'invite:' || i.code))
    order by i.created_at desc) from app_invites i), '[]'::jsonb);
end $$;
create or replace function public.admin_revoke_invite(p_code text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  update app_invites set uses_left = 0 where code = p_code;
  perform _alog('revoke_invite', null, null, p_code);
end $$;

-- みんなの日記の見回り（新しい順）
create or replace function public.admin_lm_recent(p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _need_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'lm', l.name, 'lmid', l.id, 'author', n.author, 'name', n.author_name,
      'body', n.body, 'at', n.at, 'hidden', n.hidden) order by n.at desc)
    from (select * from landmark_notes order by at desc limit greatest(1, least(500, p_limit))) n join landmarks l on l.id = n.landmark_id), '[]'::jsonb);
end $$;

-- 利用状況の数字
create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare jst date := (now() at time zone 'Asia/Tokyo')::date;
begin
  perform _need_admin();
  return jsonb_build_object(
    'users', (select count(*) from profiles where not is_test),
    'new7', (select count(*) from profiles where not is_test and created_at > now() - interval '7 days'),
    'today', (select count(distinct author) from (select author from pages where at > now() - interval '24 hours' union all select author from landmark_notes where at > now() - interval '24 hours') t),
    'week', (select count(distinct author) from (select author from pages where at > now() - interval '7 days' union all select author from landmark_notes where at > now() - interval '7 days') t),
    'streak7', (select count(*) from (select author from pages where (at at time zone 'Asia/Tokyo')::date > jst - 7
                 group by author having count(distinct (at at time zone 'Asia/Tokyo')::date) >= 7) s),
    'best', (select coalesce(max(c), 0) from (select author, count(distinct (at at time zone 'Asia/Tokyo')::date) c from pages group by author) s),
    'pages', (select count(*) from pages p join diaries d on d.id = p.diary_id where not d.is_test),
    'lmnotes', (select count(*) from landmark_notes),
    'reactions', (select count(*) from page_reactions) + (select count(*) from lm_reactions),
    'modes', (select coalesce(jsonb_object_agg(mode, c), '{}'::jsonb) from (select mode, count(*) c from diaries where not is_test and not closed group by mode) m)
  );
end $$;

-- 対応の記録
create or replace function public.admin_log_list(p_limit int default 200) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _need_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'action', l.action, 'user', p.name, 'diary', d.code, 'detail', l.detail) order by l.at desc)
    from (select * from admin_log order by at desc limit greatest(1, least(1000, p_limit))) l
    left join profiles p on p.id = l.target_user left join diaries d on d.id = l.target_diary), '[]'::jsonb);
end $$;

-- データの書き出し（バックアップ）。1人の日記の本文・写真は入れない
create or replace function public.admin_export() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _need_admin();
  perform _alog('export', null, null, null);
  return jsonb_build_object(
    'at', now(),
    'profiles', (select coalesce(jsonb_agg(to_jsonb(p) - 'photo'), '[]') from profiles p),
    'diaries', (select coalesce(jsonb_agg(to_jsonb(d)), '[]') from diaries d),
    'members', (select coalesce(jsonb_agg(to_jsonb(m)), '[]') from diary_members m),
    'pages', (select coalesce(jsonb_agg(case when d.mode = 'solo' then jsonb_build_object('diary_id', g.diary_id, 'n', g.n, 'author', g.author, 'date', g.date, 'at', g.at, 'solo', true) else to_jsonb(g) end), '[]')
              from pages g join diaries d on d.id = g.diary_id),
    'landmarks', (select coalesce(jsonb_agg(to_jsonb(l)), '[]') from landmarks l),
    'landmark_notes', (select coalesce(jsonb_agg(to_jsonb(n)), '[]') from landmark_notes n),
    'reports', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from reports r),
    'bans', (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from bans b),
    'announcements', (select coalesce(jsonb_agg(to_jsonb(a)), '[]') from announcements a),
    'admin_log', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from admin_log x)
  );
end $$;

-- 地図の名所の追加・削除（元のリストから消したものは pois_removed に覚えておく）
create table if not exists public.pois_removed(id text primary key, name text, at timestamptz not null default now());
alter table public.pois_removed enable row level security;
create or replace function public.admin_poi_add(p_name text, p_lat double precision, p_lng double precision, p_kind text default 'spot') returns text
language plpgsql security definer set search_path = public as $$
declare i text := 'm:' || replace(gen_random_uuid()::text, '-', '');
begin
  perform _need_admin();
  if coalesce(trim(p_name), '') = '' then raise exception '名前を入れてください'; end if;
  insert into pois(id, name, lat, lng, kind) values (i, left(trim(p_name), 60), p_lat, p_lng, coalesce(p_kind, 'spot'));
  perform _alog('poi_add', null, null, p_name);
  return i;
end $$;
create or replace function public.admin_poi_del(p_id text) returns void
language plpgsql security definer set search_path = public as $$
declare nm text;
begin
  perform _need_admin();
  delete from pois where id = p_id returning name into nm;
  if p_id not like 'm:%' then insert into pois_removed(id, name) values (p_id, nm) on conflict do nothing; end if;
  perform _alog('poi_del', null, null, nm);
end $$;
create or replace function public.admin_poi_find(p_q text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _need_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'lat', lat, 'lng', lng, 'kind', kind))
    from (select * from pois where name ilike '%' || p_q || '%' order by char_length(name) limit 30) s), '[]'::jsonb);
end $$;

-- 管理人マーク用：だれが管理人か（idだけ）
create or replace function public.admin_ids() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(user_id), '{}') from admins
$$;
insert into announcements(key, title, body, at, pushed) values ('2026-12-16-admark', '管理人マークがつきました', '管理人の名前の横に、小さな盾のマークが出るようになりました。写真は、つけたあとでも何回でも撮り直せます。', '2026-12-16 00:35+00', true)
on conflict (key) do nothing;

-- ===== みんなの日記から交換日記を申しこむ（相手がOKしたら知らない人モードのノート）=====
create table if not exists public.exchange_asks(
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null,
  to_user uuid not null,
  note_id uuid references public.landmark_notes(id) on delete set null,
  status text not null default 'wait' check (status in ('wait','ok','no')),
  diary_id uuid references public.diaries(id) on delete set null,
  at timestamptz not null default now(),
  answered_at timestamptz
);
create index if not exists exchange_asks_to on public.exchange_asks(to_user, status);
create index if not exists exchange_asks_from on public.exchange_asks(from_user, at desc);
alter table public.exchange_asks enable row level security;

create or replace function public.ask_exchange(p_note uuid) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); n landmark_notes;
begin
  perform _need_approved();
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
end $$;

-- 自分に届いた申しこみ（相手のペンネームと、申しこまれた自分の日記の冒頭だけ。相手の居場所は出さない）
create or replace function public.my_asks()
returns table(id uuid, from_name text, my_note text, at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.id, coalesce(p.name, 'だれか'), left(coalesce(n.body, ''), 40), a.at
  from exchange_asks a left join profiles p on p.id = a.from_user left join landmark_notes n on n.id = a.note_id
  where a.to_user = auth.uid() and a.status = 'wait'
    and not exists(select 1 from blocks b where b.blocker = auth.uid() and b.blocked = a.from_user)
  order by a.at
$$;

create or replace function public.answer_ask(p_id uuid, p_ok boolean, p_tz text default null, p_cc text default null) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); a exchange_asks; fp profiles; d diaries;
begin
  select * into a from exchange_asks where id = p_id and to_user = me and status = 'wait' for update;
  if not found then raise exception 'この申しこみはもうありません'; end if;
  if not coalesce(p_ok, false) then
    update exchange_asks set status = 'no', answered_at = now() where id = a.id;
    return json_build_object('ok', false);
  end if;
  perform _need_approved();
  if is_banned(a.from_user) then raise exception 'この人とは始められません'; end if;
  select * into fp from profiles where id = a.from_user;
  d := _new_diary('random', a.from_user, coalesce(fp.name, 'だれか'), 2, 'slow', coalesce(fp.tz, p_tz), coalesce(fp.cc, p_cc), null, null, false);
  insert into diary_members(diary_id, user_id, nick, pos) values (d.id, me, nick, 1);
  update exchange_asks set status = 'ok', answered_at = now(), diary_id = d.id where id = a.id;
  return json_build_object('id', d.id, 'code', d.code);
end $$;

insert into announcements(key,title,body,at,pushed) values ('2026-12-18-splash','ひらいたときの画面','アプリをひらくと、Duariの輪と「書くまで、ひらかない。」が出てからホームに移ります。','2026-12-18 18:50+00',true) on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values ('2026-12-20-story','ようこそ案内が物語に','はじめてひらくと、小さな街を歩く「ある1日」の物語が流れます。長押しで場面が進みます。設定の「きまり・使い方」からいつでも見られます。','2026-12-20 05:10+00',true) on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values ('2026-12-20-open','開封がもっと分かりやすく','19時に「あと1時間で開封」、20時に「ひらきました」と通知が届きます。20時には封ろうがはじけて手紙がひらきます。ノートの友だちをフォローしていないときは、一度だけ聞くようにしました。','2026-12-20 06:20+00',true) on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values ('2026-12-20-letter','デイリーレターにリアクションとコメント','「今日の出来事」は「デイリーレター」という名前になりました。ひらいた手紙を押すと、リアクションとコメントができます。コメントが来ると通知でお知らせします。','2026-12-20 06:40+00',true) on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values ('2026-12-18-tidy','プロフィールと設定を整理しました','フォローは「友だち」の数字から。ペンネーム・写真・メールとパスワードは設定の「アカウント」、通知は設定の「通知」にまとめました。','2026-12-18 07:50+00',false) on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values ('2026-12-17-letter','今日の出来事が手紙になりました','便せんに書いて封をすると、手紙が三つ折りになって封筒に入り、スタンプで封ろうが押されます。','2026-12-17 21:40+00',false) on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values ('2026-12-17-anim','封をする・届ける・本をひらく','今日の出来事に封をするとき、ノートに日記を届けたとき、思い出の本をひらくときに、動きがつきました。思い出の本は黒い表紙になりました。',now(),false) on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values ('2026-12-17-profile','プロフィールが新しくなりました','写真と名前の下に、連続の日数・友だち・ノートの数が並びます。下の「思い出」は、今日の出来事が月ごとに1冊の日記帳になっていきます。通知やアカウントは、右上の歯車の「設定」から。',now(),false) on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values ('2026-12-17-lastnight','開封した日記は、次の20時まで読めます','20時にひらいた「今日の出来事」は、これまで夜12時で消えていましたが、次の日の20時まで読めるようになりました。ホームの「昨夜ひらいた分」から読めます。',now(),false) on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values ('2026-12-17-icon','アイコンが新しくなりました','ねじれた二色の輪が、Duariの新しい印です。ようこそ案内では、輪を長押しすると封ろうになって、割れてひらきます。ホーム画面のアイコンは、一度消して追加し直すと切りかわります。',now(),false) on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values ('2026-12-16-mailcode','メールの確認コード','アカウントをつくるとき、メールに届く6けたの数字で確認するようになりました。パスワードを忘れても、ログイン画面の「パスワードを忘れた」から決め直せます。迷惑メールに入っていないかも見てください。',now(),false) on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values ('2026-12-16-account','メールのアカウント','「プロフィール」→「ほかの端末でも使う」で、メールとパスワードのアカウントにできます。今までの記録はそのまま。Safariとホーム画面、機種変更でも同じDuariが使えます。',now(),false) on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values ('2026-12-16-follow','フォローと制限','「今日の出来事」が見えるのは、おたがいにフォローしている人だけになりました。プロフィールの「フォロー」、ノートの「…」、みんなの日記の名前から押せます。見せたくない人には「制限」をかけられます。',now(),false) on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values ('2026-12-16-today','開封に「今日の出来事」を書けるようになりました','「開封」タブで、1日1回「今日の出来事」を書けます。書くと封をされ、おたがいにフォローしている人に並びます。自分も書いた日は、20時（それぞれの国の時刻）にみんなの今日の出来事がいっせいにひらきます。ノートの日記はこれまでどおりノートの中だけです。あわせて「1人で」の日記はなくなりました。','2026-12-16 20:35+00',true) on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values ('2026-12-16-guide2','案内ときまりを新しくしました','ようこその案内、きまり、使い方ガイドを新しい画面に合わせました。開封は20時（それぞれの国の時刻）になりました。','2026-12-16 20:25+00',true) on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values ('2026-12-16-layout','Duariの見た目が新しくなりました','黒い画面になり、下のタブが「開封・ノート・書く・みんなの日記・プロフィール」に変わりました。「開封」タブでは、友だちの今日の日記が封をされて並び、自分も書いた日は20時（それぞれの国の時刻）にいっせいにひらきます。右上の数字は、つづけて書いた日数です。友だちとのノートは、番が来たら1日に何回でも書けるようになりました。',now(),true) on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values ('2026-12-16-tour','ようこその案内が新しくなりました','印を長押しして封をあけながら進む案内になりました。押しているあいだ震えます。管理人画面から何回でも見られます。','2026-12-16 18:55+00',true) on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values ('2026-12-16-home','ホームができました','開くと最初に「ホーム」が出ます。あなたの番のノート、届いた交換日記の申しこみ、お気に入りの場所、お知らせをここから開けます。','2026-12-16 01:10+00',true) on conflict (key) do nothing;
insert into announcements(key,title,body,at,pushed) values ('2026-12-16-ask','みんなの日記から交換日記を申しこめます','みんなの日記で気になった人の名前を押すと、交換日記を申しこめます。相手がOKしたら、知らない人とのノートが始まります。相手に居場所は伝わりません。','2026-12-16 01:00+00',true) on conflict (key) do nothing;

-- 開封タブ：デイリーレター（1日1回）。ノートでつながる友だち全員に見え、自分も書いた日だけ20時（自分の国の時刻）にひらく
create table if not exists public.daily_posts(
  id uuid primary key default gen_random_uuid(),
  author uuid not null,
  day date not null,
  body text not null check (char_length(body) between 1 and 200),
  photo text,
  at timestamptz not null default now(),
  hidden boolean not null default false,
  unique(author, day)
);
alter table public.daily_posts enable row level security;

create or replace function public.is_friend(p_other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_other = auth.uid() or exists(
    select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id
    join diaries d on d.id = a.diary_id
    where a.user_id = auth.uid() and b.user_id = p_other and d.mode in ('pair', 'group') and not d.is_test)
$$;
create or replace function public.is_friend_txt(p text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin return public.is_friend(p::uuid); exception when others then return false; end $$;

-- テストモードの「日付を進める」をサーバーの判定にも反映（2026-12-17）
alter table public.admin_test add column if not exists off int not null default 0;
create or replace function public._now() returns timestamptz
language sql stable security definer set search_path = public as $$
  select now() + make_interval(days => coalesce((select t.off from admin_test t where t.user_id = auth.uid()), 0))
$$;
create or replace function public.admin_test_off(p_off int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  update admin_test set off = greatest(0, least(coalesce(p_off, 0), 365)) where user_id = auth.uid();
end $$;
create or replace function public._local_day(p_tz text) returns date
language plpgsql stable set search_path = public as $$
begin return (_now() at time zone coalesce(nullif(p_tz, ''), 'Asia/Tokyo'))::date;
exception when others then return (_now() at time zone 'Asia/Tokyo')::date; end $$;

create or replace function public.post_today(p_body text, p_photo text default null, p_tz text default null) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); b text := left(trim(coalesce(p_body, '')), 200); d0 date := _local_day(p_tz);
begin
  perform _need_profile();
  if not is_approved() then raise exception 'ノートに参加してから書けます'; end if;
  if b = '' then raise exception 'なにか書いてから封をしましょう'; end if;
  if p_photo is not null and p_photo not like 'daily/' || me || '/%' then raise exception '写真の場所が正しくありません'; end if;
  if exists(select 1 from daily_posts where author = me and day = d0) then raise exception 'デイリーレターは、もう書きました'; end if;
  insert into daily_posts(author, day, body, photo) values (me, d0, b, p_photo);
end $$;

-- フォロー（相互フォローの人にだけ「デイリーレター」が見える）と制限（2026-12-16 ユーザー決定）
create table if not exists public.follows(
  follower uuid not null, followee uuid not null, at timestamptz not null default now(),
  primary key(follower, followee), check (follower <> followee));
alter table public.follows enable row level security;
create table if not exists public.restricts(
  owner uuid not null, target uuid not null, at timestamptz not null default now(),
  primary key(owner, target));
alter table public.restricts enable row level security;

create or replace function public.can_see_today(p_author uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_author = auth.uid() or (
    exists(select 1 from follows where follower = auth.uid() and followee = p_author)
    and exists(select 1 from follows where follower = p_author and followee = auth.uid())
    and not exists(select 1 from restricts where owner = p_author and target = auth.uid())
    and not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = p_author) or (b.blocker = p_author and b.blocked = auth.uid())))
$$;
create or replace function public.can_see_today_txt(p text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin return public.can_see_today(p::uuid); exception when others then return false; end $$;

create or replace function public.follow_user(p_user uuid, p_on boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  if p_user is null or p_user = me then raise exception '自分はフォローできません'; end if;
  if not p_on then delete from follows where follower = me and followee = p_user; return; end if;
  if not is_approved() then raise exception 'ノートに参加してからフォローできます'; end if;
  if not exists(select 1 from profiles where id = p_user) then raise exception 'この人は見つかりませんでした'; end if;
  if exists(select 1 from blocks b where (b.blocker = me and b.blocked = p_user) or (b.blocker = p_user and b.blocked = me)) then
    raise exception 'この人はフォローできません'; end if;
  if (select count(*) from follows where follower = me and at > now() - interval '1 day') >= 30 then
    raise exception '今日はたくさんフォローしました。また明日どうぞ'; end if;
  insert into follows(follower, followee) values (me, p_user) on conflict do nothing;
end $$;

create or replace function public.restrict_user(p_user uuid, p_on boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  if p_on then insert into restricts(owner, target) values (me, p_user) on conflict do nothing;
  else delete from restricts where owner = me and target = p_user; end if;
end $$;

create or replace function public.my_follows()
returns table(id uuid, name text, photo text, i_follow boolean, follows_me boolean, restricted boolean)
language sql stable security definer set search_path = public as $$
  with ids as (select followee u from follows where follower = auth.uid() union select follower from follows where followee = auth.uid())
  select ids.u, coalesce(pr.name, 'だれか'), pr.photo,
    exists(select 1 from follows where follower = auth.uid() and followee = ids.u),
    exists(select 1 from follows where follower = ids.u and followee = auth.uid()),
    exists(select 1 from restricts where owner = auth.uid() and target = ids.u)
  from ids left join profiles pr on pr.id = ids.u
  where not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = ids.u) or (b.blocker = ids.u and b.blocked = auth.uid()))
  order by 4 desc, 5 desc, 2
$$;

create or replace function public.follow_state(p_user uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('i_follow', exists(select 1 from follows where follower = auth.uid() and followee = p_user),
    'follows_me', exists(select 1 from follows where follower = p_user and followee = auth.uid()),
    'restricted', exists(select 1 from restricts where owner = auth.uid() and target = p_user))
$$;

drop function if exists public.tonight(text);
create or replace function public.tonight(p_tz text default null)
returns table(author uuid, name text, photo_av text, at timestamptz, body text, photo text, opened boolean, wrote boolean, mine boolean, id uuid, rx int, cm int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare me uuid := auth.uid(); vtz text := coalesce(nullif(p_tz, ''), 'Asia/Tokyo'); lt timestamp; d0 date; op boolean; w boolean;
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
    and not exists(select 1 from blocks bl where (bl.blocker = me and bl.blocked = x.author) or (bl.blocker = x.author and bl.blocked = me))
  order by (x.author = me) desc, x.at desc;
end $$;

-- 昨夜ひらいた分：次の20時まで読める（2026-12-17 ユーザー決定）
drop function if exists public.last_night(text);
create or replace function public.last_night(p_tz text default null)
returns table(author uuid, name text, photo_av text, at timestamptz, body text, photo text, opened boolean, wrote boolean, mine boolean, id uuid, rx int, cm int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare me uuid := auth.uid(); vtz text := coalesce(nullif(p_tz, ''), 'Asia/Tokyo'); lt timestamp; d1 date; w boolean;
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
    and not exists(select 1 from blocks bl where (bl.blocker = me and bl.blocked = x.author) or (bl.blocker = x.author and bl.blocked = me))
  order by (x.author = me) desc, x.at desc;
end $$;
grant execute on function public.last_night(text) to authenticated;

-- デイリーレターのリアクションとコメント（2026-12-20 ユーザー要望）
-- 見えるのは、その手紙がひらいて読める人だけ（書いた本人・相互フォローで同じ日に書いた人）
create table if not exists public.daily_reactions(
  post_id uuid not null references public.daily_posts(id) on delete cascade, user_id uuid not null,
  kind text not null, at timestamptz not null default now(), primary key(post_id, user_id));
alter table public.daily_reactions enable row level security;
create table if not exists public.daily_comments(
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.daily_posts(id) on delete cascade, user_id uuid not null,
  body text not null check (char_length(body) between 1 and 200),
  at timestamptz not null default now(), pushed boolean not null default false);
alter table public.daily_comments enable row level security;
create index if not exists daily_comments_post on public.daily_comments(post_id, at);

create or replace function public._can_view_post(p_viewer uuid, p_post uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare x daily_posts; vtz text; lt timestamp;
begin
  select * into x from daily_posts where id = p_post;
  if not found or x.hidden then return false; end if;
  if x.author = p_viewer then return true; end if;
  if not exists(select 1 from follows where follower = p_viewer and followee = x.author)
     or not exists(select 1 from follows where follower = x.author and followee = p_viewer)
     or exists(select 1 from restricts where owner = x.author and target = p_viewer)
     or exists(select 1 from blocks b where (b.blocker = p_viewer and b.blocked = x.author) or (b.blocker = x.author and b.blocked = p_viewer)) then return false; end if;
  if not exists(select 1 from daily_posts y where y.author = p_viewer and y.day = x.day) then return false; end if;
  select coalesce(nullif(tz, ''), 'Asia/Tokyo') into vtz from profiles where id = p_viewer;
  begin lt := _now() at time zone coalesce(vtz, 'Asia/Tokyo'); exception when others then lt := _now() at time zone 'Asia/Tokyo'; end;
  return x.day < lt::date or lt::time >= time '20:00';
end $$;

create or replace function public.daily_thread(p_post uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not _can_view_post(me, p_post) then raise exception 'この手紙はまだひらいていません'; end if;
  return json_build_object(
    'reactions', coalesce((select json_agg(json_build_object('user_id', r.user_id, 'kind', r.kind, 'name', coalesce(p.name, 'だれか'), 'at', r.at) order by r.at)
      from daily_reactions r left join profiles p on p.id = r.user_id
      where r.post_id = p_post and not exists(select 1 from blocks b where (b.blocker = me and b.blocked = r.user_id) or (b.blocker = r.user_id and b.blocked = me))), '[]'::json),
    'comments', coalesce((select json_agg(json_build_object('id', c.id, 'user_id', c.user_id, 'name', coalesce(p.name, 'だれか'), 'photo_av', p.photo, 'body', c.body, 'at', c.at) order by c.at)
      from daily_comments c left join profiles p on p.id = c.user_id
      where c.post_id = p_post and not exists(select 1 from blocks b where (b.blocker = me and b.blocked = c.user_id) or (b.blocker = c.user_id and b.blocked = me))), '[]'::json));
end $$;

create or replace function public.daily_react(p_post uuid, p_kind text default null) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  if not _can_view_post(me, p_post) then raise exception 'この手紙はまだひらいていません'; end if;
  if p_kind is null then delete from daily_reactions where post_id = p_post and user_id = me; return; end if;
  if p_kind not in ('heart','good','laugh','wow','sad') then raise exception 'このリアクションは使えません'; end if;
  insert into daily_reactions(post_id, user_id, kind) values (p_post, me, p_kind)
    on conflict (post_id, user_id) do update set kind = excluded.kind, at = now();
end $$;

create or replace function public.daily_comment(p_post uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); b text := left(trim(coalesce(p_body, '')), 200);
begin
  if not _can_view_post(me, p_post) then raise exception 'この手紙はまだひらいていません'; end if;
  if b = '' then raise exception 'なにか書いてから送りましょう'; end if;
  if (select count(*) from daily_comments where user_id = me and at > now() - interval '1 hour') >= 30 then
    raise exception 'コメントが多すぎます。少し時間をおいてください'; end if;
  insert into daily_comments(post_id, user_id, body) values (p_post, me, b);
end $$;

create or replace function public.daily_comment_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  delete from daily_comments c where c.id = p_id
    and (c.user_id = me or exists(select 1 from daily_posts x where x.id = c.post_id and x.author = me));
end $$;

-- 思い出：自分のデイリーレター（プロフィール）
create or replace function public.my_posts() returns table(day date, body text, photo text)
language sql stable security definer set search_path = public as $$
  select x.day, x.body, x.photo from daily_posts x where x.author = auth.uid() order by x.day desc limit 90
$$;
revoke all on function public.my_posts() from public, anon;
grant execute on function public.my_posts() to authenticated;

-- ---------- 管理人のテスト：なんでも作れる ----------
alter table public.daily_posts add column if not exists is_test boolean not null default false;
create or replace function public._clear_test_extra() returns void
language sql security definer set search_path = public as $$
  delete from daily_posts where is_test or author in (select id from profiles where is_test);
  delete from follows where follower in (select id from profiles where is_test) or followee in (select id from profiles where is_test);
  delete from restricts where owner in (select id from profiles where is_test) or target in (select id from profiles where is_test);
  delete from landmark_notes where author in (select id from profiles where is_test);
  delete from lm_reactions where user_id in (select id from profiles where is_test);
  delete from page_reactions where user_id in (select id from profiles where is_test);
$$;
revoke all on function public._clear_test_extra() from public, anon, authenticated;

create or replace function public.admin_test_do(p_what text, p_n int default 1, p_tz text default null) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); f uuid; i int; n int := 0; d0 date; nm text; lm uuid; pg bigint; nt uuid;
  bodies text[] := array['駅前のパン屋で新作のクロワッサン。','雨。図書館で課題をやっつけた。','友だちと夜まで公園でしゃべってた','バイト帰りの夕焼けがきれいだった','部活の試合、ぎりぎりで勝った！','昼寝しすぎて夜ねむれない','新しい曲をずっとリピートしてる','カレーを作ったら作りすぎた','電車で寝過ごして2駅もどった','久しぶりに地元の友だちに会えた'];
  kinds text[] := array['heart','good','laugh','wow','sad'];
begin
  perform _need_admin();
  if not exists(select 1 from admin_test where user_id = me) then raise exception 'テストモードをオンにしてください'; end if;
  d0 := (_now() at time zone coalesce(nullif(p_tz,''), (select tz from profiles where id = me), 'Asia/Tokyo'))::date;
  p_n := greatest(1, least(coalesce(p_n,1), 60));
  if p_what = 'friends' then
    for i in 1..p_n loop f := _fake(floor(random()*5)::int);
      insert into follows(follower, followee) values (me, f), (f, me) on conflict do nothing; n := n + 1; end loop;
    return n || '人のテスト友だち（おたがいフォロー）を作りました';
  elsif p_what = 'follower' then
    for i in 1..p_n loop f := _fake(floor(random()*5)::int);
      insert into follows(follower, followee) values (f, me) on conflict do nothing; n := n + 1; end loop;
    return n || '人のテスト相手があなたをフォローしました';
  elsif p_what in ('today','yesterday') then
    for f in select p.id from profiles p where p.is_test and exists(select 1 from follows a where a.follower = me and a.followee = p.id)
        and exists(select 1 from follows b where b.follower = p.id and b.followee = me) loop
      insert into daily_posts(author, day, body, is_test) values (f, case when p_what = 'today' then d0 else d0 - 1 end, bodies[1 + floor(random()*10)::int], true)
        on conflict (author, day) do nothing;
      n := n + 1; end loop;
    if n = 0 then raise exception '先に「テスト友だちを作る」を押してください'; end if;
    return n || '人のテスト友だちが' || case when p_what = 'today' then '今日' else '昨日' end || 'の出来事を書きました';
  elsif p_what = 'mine' then
    for i in 1..p_n loop
      insert into daily_posts(author, day, body, is_test) values (me, d0 - i, bodies[1 + floor(random()*10)::int], true) on conflict (author, day) do nothing;
      get diagnostics n = row_count; end loop;
    return 'あなたのデイリーレターを、昨日から' || p_n || '日分作りました（連続日数と思い出の本に出ます）';
  elsif p_what = 'mine_today' then
    insert into daily_posts(author, day, body, is_test) values (me, d0, bodies[1 + floor(random()*10)::int], true) on conflict (author, day) do nothing;
    return 'あなたのデイリーレターを書きました';
  elsif p_what = 'ask' then
    for i in 1..p_n loop f := _fake(floor(random()*5)::int);
      insert into exchange_asks(from_user, to_user) values (f, me); n := n + 1; end loop;
    return n || '件の交換日記の申しこみが届きました';
  elsif p_what = 'react' then
    for pg in select p.id from pages p where p.author = me order by p.at desc limit p_n loop
      f := _fake(floor(random()*5)::int);
      insert into page_reactions(page_id, user_id, kind) values (pg, f, kinds[1 + floor(random()*5)::int]) on conflict do nothing; n := n + 1; end loop;
    for nt in select x.id from landmark_notes x where x.author = me order by x.at desc limit p_n loop
      f := _fake(floor(random()*5)::int);
      insert into lm_reactions(note_id, user_id, kind) values (nt, f, kinds[1 + floor(random()*5)::int]) on conflict do nothing; n := n + 1; end loop;
    if n = 0 then raise exception '先にノートかみんなの日記に書いてください'; end if;
    return n || '件のリアクションが届きました';
  elsif p_what = 'lmnotes' then
    select x.landmark_id into lm from landmark_notes x where x.author = me order by x.at desc limit 1;
    if lm is null then select l.id into lm from landmarks l order by l.created_at desc limit 1; end if;
    if lm is null then raise exception '先にみんなの日記をどこかに書いてください'; end if;
    for i in 1..p_n loop f := _fake(floor(random()*5)::int); select name into nm from profiles where id = f;
      insert into landmark_notes(landmark_id, author, author_name, body, day) values (lm, f, nm, bodies[1 + floor(random()*10)::int], d0); n := n + 1; end loop;
    return n || '件のみんなの日記を、' || (select name from landmarks where id = lm) || 'に置きました';
  end if;
  raise exception 'わからない操作です';
end $$;
revoke all on function public.admin_test_do(text, int, text) from public, anon;
grant execute on function public.admin_test_do(text, int, text) to authenticated;

revoke execute on function public.last_night(text) from anon, public;

-- 書いた日（つづけた日数とカレンダー用）
create or replace function public.my_days(p_tz text default null) returns setof date
language sql stable security definer set search_path=public as $$
  select distinct d from (
    select p.date d from public.pages p where p.author=auth.uid() and p.date > current_date-70
    union select l.day from public.landmark_notes l where l.author=auth.uid() and l.day > current_date-70
    union select x.day from public.daily_posts x where x.author=auth.uid() and x.day > current_date-70
  ) x order by 1 desc
$$;

-- いまある日記のページを、それぞれのノートの日付の基準で一度入れ直す（2026-12-20。何度実行しても同じ結果）
do $$ declare r record; begin
  for r in select id from public.diaries where not is_test loop perform public._redate_pages(r.id); end loop;
end $$;

-- 関数を呼べるのはログインした人だけ
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
-- 名前が _ で始まる関数は内部用。直接は呼べないようにする
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like '\_%' loop
    execute format('revoke execute on function %s from authenticated, anon, public', f.sig);
  end loop;
end $$;
grant execute on function public._push_collect() to service_role;

-- ---------- 写真の置き場所（Storage） ----------
-- avatars/{自分のid}/… ：アイコン写真
-- pages/{ノートのid}/{自分のid}/… ：日記につけた写真
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists duari_photos_insert on storage.objects;
create policy duari_photos_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'photos' and (
    ((storage.foldername(name))[1] = 'avatars' and (storage.foldername(name))[2] = auth.uid()::text and public.is_approved())
    or ((storage.foldername(name))[1] = 'pages' and (storage.foldername(name))[3] = auth.uid()::text
        and public.is_member_txt((storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'daily' and (storage.foldername(name))[2] = auth.uid()::text and public.is_approved())));

drop policy if exists duari_photos_select on storage.objects;
create policy duari_photos_select on storage.objects for select to authenticated using (
  bucket_id = 'photos' and (
    (public.is_admin() and ((storage.foldername(name))[1] <> 'pages' or public.admin_can_txt((storage.foldername(name))[2])))
    or ((storage.foldername(name))[1] = 'avatars' and public.can_see_photo_txt((storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'pages' and public.is_member_txt((storage.foldername(name))[2])
        and public.place_ok_txt((storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'daily' and public.can_see_today_txt((storage.foldername(name))[2]))));

-- ---------- すぐ画面に反映させる（Realtime） ----------
do $$
begin
  begin alter publication supabase_realtime add table public.pages; exception when others then null; end;
  begin alter publication supabase_realtime add table public.diaries; exception when others then null; end;
  begin alter publication supabase_realtime add table public.diary_members; exception when others then null; end;
  begin alter publication supabase_realtime add table public.page_reactions; exception when others then null; end;
end $$;
insert into announcements(key,title,body,at,pushed) values ('2026-12-20-paper','友だちとのノートが紙のノートに','友だちとのノートが、罫線のある白いノートの紙になりました。日付の見出しがつき、写真はテープで貼った写真のように、いまの番の人は名前の横の赤い輪で分かります。','2026-12-20 19:50:00+00',true) on conflict do nothing;

-- ===== 2026-12-20 アカウントを作るまで使えない =====
-- アカウント（メール＋パスワード）を作るまで使えないようにする（2026-12-20 ユーザー決定）
-- 匿名ログインのままでは、データの読み書き・関数・写真のどれも使えない。データは消さない（アカウントをつくると同じidのまま引き継がれる）。
create or replace function public._has_account() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true),'')::jsonb->>'is_anonymous','false') <> 'true'
$$;
grant execute on function public._has_account() to anon, authenticated, service_role;

-- REST とすべての関数（rpc）の入口で止める（PostgREST の pre-request）
create or replace function public.check_request() returns void
language plpgsql stable set search_path = '' as $$
declare c jsonb := nullif(current_setting('request.jwt.claims', true),'')::jsonb;
begin
  if c is not null and c->>'role' = 'authenticated' and coalesce(c->>'is_anonymous','false') = 'true' then
    raise exception 'account_required' using errcode = '42501', hint = 'アカウントをつくってから使えます';
  end if;
end $$;
grant execute on function public.check_request() to anon, authenticated, service_role;
alter role authenticator set pgrst.db_pre_request = 'public.check_request';
notify pgrst, 'reload config';

-- リアルタイムと写真の置き場所も：すべての表と storage.objects に「アカウントがある人だけ」の決まりを重ねる
do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
           where n.nspname='public' and c.relkind in ('r','p') and c.relrowsecurity loop
    execute format('drop policy if exists duari_require_account on public.%I', t);
    execute format('create policy duari_require_account on public.%I as restrictive for all to authenticated using ((select public._has_account())) with check ((select public._has_account()))', t);
  end loop;
end $$;
drop policy if exists duari_require_account on storage.objects;
create policy duari_require_account on storage.objects as restrictive for all to authenticated
  using ((select public._has_account())) with check ((select public._has_account()));
insert into announcements(key,title,body,at,pushed) values ('2026-12-20-account','はじめにアカウントをつくります','Duariは、メールとパスワードのアカウントをつくってから使う形になりました。いままで使っていた人も、アカウントをつくれば記録はそのまま続きます。ほかの端末では「ログイン」から。','2026-12-20 22:15:00+00',true) on conflict (key) do nothing;

-- ===== 管理人を複数にする（2026-12-20）=====
-- 管理人が「管理人の招待の合言葉」（1回きり・24時間）をつくり、アカウントのある友だちがそれを入れると管理人になる。
-- 権限はいまの管理人と同じ。最初の管理人（招待なしでなった人）は外せない。データは消さない。

-- だれに招待されたか（最初の管理人は空）
alter table public.admins add column if not exists invited_by uuid;

-- 対応の記録に「だれがしたか」を残す
alter table public.admin_log add column if not exists by_user uuid default auth.uid();

-- 管理人の招待の合言葉（ハッシュだけを保存。合言葉そのものは保存しない）
create table if not exists public.admin_invite_codes(
  id bigint generated always as identity primary key,
  hash text not null unique,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_by uuid,
  used_at timestamptz,
  revoked boolean not null default false
);
alter table public.admin_invite_codes enable row level security;
-- 直接は読めない（関数からだけ）。アカウント必須の決まりもほかの表とそろえる
revoke all on public.admin_invite_codes from anon, authenticated;
drop policy if exists duari_require_account on public.admin_invite_codes;
create policy duari_require_account on public.admin_invite_codes as restrictive for all to authenticated
  using ((select public._has_account())) with check ((select public._has_account()));

create or replace function public._admin_code_hash(p text) returns text
language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(upper(regexp_replace(coalesce(p, ''), '[[:space:]ー－-]', '', 'g')), 'UTF8')), 'hex')
$$;

-- 最初の管理人（招待なしでなった人のうち一番早い人）
create or replace function public._admin_owner() returns uuid
language sql stable security definer set search_path = public as $$
  select user_id from admins where invited_by is null order by at, user_id limit 1
$$;

-- 管理人になる：管理人がまだいなければ管理人専用の合言葉、いれば管理人の招待の合言葉
create or replace function public.claim_admin(p_secret text) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); h text; inv admin_invite_codes;
begin
  if not public._has_account() then raise exception '先にアカウントをつくってください'; end if;
  perform pg_advisory_xact_lock(hashtext('duari_claim_admin'));
  if exists(select 1 from admins where user_id = me) then return json_build_object('ok', true); end if;
  if (select count(*) from join_fails where user_id = me and at > now() - interval '1 hour') >= 10 then
    raise exception 'まちがいが多いので、1時間ほど待ってからもう一度どうぞ'; end if;
  if not exists(select 1 from admins) then
    if not exists(select 1 from admin_secret where hash = encode(sha256(convert_to(upper(trim(coalesce(p_secret, ''))), 'UTF8')), 'hex')) then
      insert into join_fails(user_id) values (me);
      return json_build_object('error', '管理人の合言葉がちがいます'); end if;
    insert into admins(user_id) values (me);
    insert into app_members(user_id, via) values (me, 'admin') on conflict do nothing;
    return json_build_object('ok', true);
  end if;
  h := _admin_code_hash(p_secret);
  select * into inv from admin_invite_codes
    where hash = h and used_by is null and not revoked and expires_at > now() for update;
  if inv.id is null or not exists(select 1 from admins where user_id = inv.created_by) then
    insert into join_fails(user_id) values (me);
    return json_build_object('error', '管理人の招待の合言葉がちがうか、期限が切れています'); end if;
  update admin_invite_codes set used_by = me, used_at = now() where id = inv.id;
  insert into admins(user_id, invited_by) values (me, inv.created_by);
  insert into app_members(user_id, via) values (me, 'admin') on conflict do nothing;
  insert into admin_log(action, target_user, detail, by_user)
    values ('admin_add', me, '招待した人：' || coalesce((select name from profiles where id = inv.created_by), ''), inv.created_by);
  return json_build_object('ok', true);
end $$;

-- 管理人：管理人の招待の合言葉をつくる（1回きり・24時間。合言葉はこのときだけ返す）
create or replace function public.admin_make_admin_invite() returns json
language plpgsql security definer set search_path = public as $$
declare c text; a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; i int; ex timestamptz := now() + interval '24 hours';
begin
  perform _need_admin();
  if (select count(*) from admin_invite_codes where used_by is null and not revoked and expires_at > now()) >= 5 then
    raise exception 'まだ使われていない招待が5つあります。いらないものを取り消してからどうぞ'; end if;
  loop
    c := '';
    for i in 1..8 loop c := c || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
    c := substr(c, 1, 4) || '-' || substr(c, 5, 4);
    exit when not exists(select 1 from admin_invite_codes where hash = _admin_code_hash(c));
  end loop;
  insert into admin_invite_codes(hash, created_by, expires_at) values (_admin_code_hash(c), auth.uid(), ex);
  perform _alog('admin_invite', null, null, '24時間・1回だけ');
  return json_build_object('code', c, 'expires', ex);
end $$;

-- 管理人：まだ使われていない管理人の招待を取り消す
create or replace function public.admin_revoke_admin_invite(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  update admin_invite_codes set revoked = true where id = p_id and used_by is null and not revoked;
  if found then perform _alog('admin_invite_revoke', null, null, null); end if;
end $$;

-- 管理人：管理人の一覧と、まだ使われていない招待
create or replace function public.admin_admins() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare ow uuid := _admin_owner();
begin
  perform _need_admin();
  return jsonb_build_object(
    'admins', coalesce((select jsonb_agg(jsonb_build_object('id', a.user_id, 'name', p.name, 'photo', p.photo, 'at', a.at,
        'owner', a.user_id = ow, 'me', a.user_id = auth.uid(), 'by', ip.name) order by a.at)
      from admins a left join profiles p on p.id = a.user_id left join profiles ip on ip.id = a.invited_by), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'by', p.name, 'at', i.created_at, 'expires', i.expires_at) order by i.created_at desc)
      from admin_invite_codes i left join profiles p on p.id = i.created_by
      where i.used_by is null and not i.revoked and i.expires_at > now()), '[]'::jsonb));
end $$;

-- 管理人：管理人から外す（自分でやめるのも可）。最初の管理人は外せない。最後の1人も外せない
create or replace function public.admin_remove(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  perform pg_advisory_xact_lock(hashtext('duari_claim_admin'));
  if not exists(select 1 from admins where user_id = p_user) then raise exception 'この人は管理人ではありません'; end if;
  if p_user = _admin_owner() then raise exception '最初の管理人は外せません'; end if;
  if (select count(*) from admins) <= 1 then raise exception '管理人が1人もいなくなるので外せません'; end if;
  delete from admins where user_id = p_user;
  delete from admin_test where user_id = p_user;
  -- この人がつくった、まだ使われていない招待も使えなくする
  update admin_invite_codes set revoked = true where created_by = p_user and used_by is null and not revoked;
  perform _alog('admin_remove', p_user, null, case when p_user = auth.uid() then '自分でやめた' else null end);
end $$;

-- 対応の記録に「だれがしたか」をつける
create or replace function public.admin_log_list(p_limit int default 200) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _need_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'action', l.action, 'user', p.name, 'diary', d.code, 'detail', l.detail, 'by', bp.name) order by l.at desc)
    from (select * from admin_log order by at desc limit greatest(1, least(1000, p_limit))) l
    left join profiles p on p.id = l.target_user left join diaries d on d.id = l.target_diary
    left join profiles bp on bp.id = l.by_user), '[]'::jsonb);
end $$;

-- テストモードを終えるとき：ほかの管理人がテストモード中なら、みんなのテスト相手・テストノートは残す
create or replace function public.admin_test_end() returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); st timestamptz; nd int := 0; np int := 0; nm int := 0; nr int := 0;
begin
  perform _need_admin();
  select started_at into st from admin_test where user_id = me;
  if not exists(select 1 from admin_test where user_id <> me) then
    perform _clear_test_extra();
    -- テスト相手・テストノートに関わるもの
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
  delete from lm_favs where user_id = me and at >= st;
  -- テストモード中に管理人がしたこと（本物のノートやみんなの日記への書き込み・リアクションなど）
  if st is not null then
    with x as (delete from pages where author = me and at >= st returning 1) select count(*) into np from x;
    with x as (delete from landmark_notes where author = me and at >= st returning 1) select count(*) into nm from x;
    delete from landmarks l where l.created_by = me and l.created_at >= st
      and not exists(select 1 from landmark_notes n where n.landmark_id = l.id);
    with x as (delete from page_reactions where user_id = me and at >= st returning 1) select count(*) into nr from x;
    with y as (delete from lm_reactions where user_id = me and at >= st returning 1) select nr + count(*) into nr from y;
    delete from nudges where from_user = me and day >= (st at time zone 'UTC')::date - 1;
    delete from reports where reporter = me and at >= st;
    delete from blocks where blocker = me and at >= st;
  end if;
  delete from admin_test where user_id = me;
  return json_build_object('diaries', nd, 'pages', np, 'memos', nm, 'reactions', nr);
end $$;

-- 呼べる人
revoke all on function public._admin_code_hash(text) from public, anon, authenticated;
revoke all on function public._admin_owner() from public, anon, authenticated;
revoke all on function public.admin_make_admin_invite() from public, anon;
revoke all on function public.admin_revoke_admin_invite(bigint) from public, anon;
revoke all on function public.admin_admins() from public, anon;
revoke all on function public.admin_remove(uuid) from public, anon;
grant execute on function public.admin_make_admin_invite() to authenticated;
grant execute on function public.admin_revoke_admin_invite(bigint) to authenticated;
grant execute on function public.admin_admins() to authenticated;
grant execute on function public.admin_remove(uuid) to authenticated;

-- ===== ひとこと紹介（Bio）（2026-12-20）=====
-- プロフィールに100字までの短い自己紹介を書ける。見えるのは、本人・管理人・同じノートの人
-- （知らない人とのノートの相手も含む）・自分に交換日記を申しこんでいる人。ブロックしあっている人には見えない。
-- 通報（管理人に知らせる）の対象にでき、管理人は消せる。データを消す変更はない。

alter table public.profiles add column if not exists bio text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_bio_len') then
    alter table public.profiles add constraint profiles_bio_len check (bio is null or char_length(bio) <= 100);
  end if;
end $$;
-- 通報の種類（'bio' ＝ ひとこと紹介。いままでの通報は null のまま）
alter table public.reports add column if not exists kind text;

-- この人のひとこと紹介を見てよいか
create or replace function public.can_see_bio(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user = auth.uid() or public.is_admin() or (
    not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = p_user) or (b.blocker = p_user and b.blocked = auth.uid()))
    and (exists(select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id
                where a.user_id = auth.uid() and b.user_id = p_user)
      or exists(select 1 from exchange_asks x where x.from_user = p_user and x.to_user = auth.uid() and x.status = 'wait')))
$$;

create or replace function public.get_bio(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when public.can_see_bio(p.id) then p.bio end from profiles p where p.id = p_user
$$;

-- 書く・消す（空で消える）。改行は2つ（3行）まで、空き行はつめる、100字まで
create or replace function public.save_bio(p_bio text) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); b text; ls text[];
begin
  perform _need_profile();
  b := regexp_replace(replace(coalesce(p_bio, ''), E'\r', ''), E'\n[ \t　]*\n+', E'\n', 'g');
  b := btrim(b, E' \n\t　');
  ls := string_to_array(b, E'\n');
  if coalesce(array_length(ls, 1), 0) > 3 then
    b := array_to_string(ls[1:3], E'\n') || ' ' || array_to_string(ls[4:], ' ');
  end if;
  b := nullif(btrim(left(b, 100), E' \n\t　'), '');
  update profiles set bio = b, updated_at = now() where id = me;
  return b;
end $$;

-- ひとこと紹介を管理人に知らせる
create or replace function public.report_bio(p_user uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); b text;
begin
  if p_user = me then raise exception '自分の紹介は知らせられません'; end if;
  if not public.can_see_bio(p_user) then raise exception 'この人の紹介は見られません'; end if;
  select bio into b from profiles where id = p_user;
  if b is null then raise exception 'ひとこと紹介はありません'; end if;
  if exists(select 1 from reports where reporter = me and author = p_user and kind = 'bio' and not handled) then return; end if;
  insert into reports(reporter, author, reason, excerpt, kind)
  values (me, p_user, left(coalesce(p_reason, 'その他'), 60), left(b, 120), 'bio');
end $$;

-- 管理人：ひとこと紹介を消す
create or replace function public.admin_clear_bio(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  update profiles set bio = null, updated_at = now() where id = p_user;
  perform _alog('bio_clear', p_user, null, 'ひとこと紹介を消した');
end $$;

revoke execute on function public.can_see_bio(uuid) from public, anon;
revoke execute on function public.get_bio(uuid) from public, anon;
revoke execute on function public.save_bio(text) from public, anon;
revoke execute on function public.report_bio(uuid, text) from public, anon;
revoke execute on function public.admin_clear_bio(uuid) from public, anon;
grant execute on function public.can_see_bio(uuid) to authenticated;
grant execute on function public.get_bio(uuid) to authenticated;
grant execute on function public.save_bio(text) to authenticated;
grant execute on function public.report_bio(uuid, text) to authenticated;
grant execute on function public.admin_clear_bio(uuid) to authenticated;
insert into announcements(key,title,body,at,pushed) values ('2026-12-20-bio','ひとこと紹介を書けるようになりました','プロフィールの名前の下や「知らない誰かと」の画面で、100字までのひとこと紹介を書けます。ノートで相手の名前やアイコンを押すと、その人の紹介が見られます。本名・連絡先・住所は書かないでください。','2026-12-20 23:40:00+00',true) on conflict (key) do nothing;

-- ===== 申しこみ一覧のひとこと紹介（2026-12-20）=====
create or replace function public.ask_bios()
returns table(id uuid, bio text)
language sql stable security definer set search_path = public as $$
  select a.id, p.bio
  from exchange_asks a join profiles p on p.id = a.from_user
  where a.to_user = auth.uid() and a.status = 'wait' and p.bio is not null
    and not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = a.from_user) or (b.blocker = a.from_user and b.blocked = auth.uid()))
$$;
revoke execute on function public.ask_bios() from public, anon;
grant execute on function public.ask_bios() to authenticated;

-- ===== 書くタブ＝デイリーレター（2026-12-21）=====
insert into announcements(key,title,body,at,pushed) values ('2026-12-21-write','「書く」はデイリーレター専用になりました','下のまん中の「書く」を押すと、今日のデイリーレターの便せんがすぐ開きます。ホームのカードは読む専用です。ノートは「ノート」タブから書けます。',now(),false) on conflict (key) do nothing;

-- ===== ノートの紙をそろえる・書き終えたときの動き（2026-12-21）=====
insert into announcements(key,title,body,at,pushed) values ('2026-12-21-note','ノートを書き終えると、しおりを挟んで閉じるようになりました','交換日記のノートを「届ける」と、ページがそのまま革のノートになり、しおりを挟んで閉じ、Duariの輪の印を押して次の人に渡ります。読む画面と書く画面のノートも、同じクリーム色の紙と黒い革にそろえました。',now(),false) on conflict (key) do nothing;

-- ===== ノートを閉じる動き：スタンプをやめて表紙を思い出の本と同じに（2026-12-21）=====
update announcements set body='交換日記のノートを「届ける」と、ページがそのまま革のノートになり、金色のしおりを挟んでパタンと閉じ、次の人へ渡ります。表紙はプロフィールの思い出の本と同じ、黒地に輪の型押しです。読む画面と書く画面のノートも、同じクリーム色の紙と黒い革にそろえました。', title='ノートを書き終えると、しおりを挟んで閉じるようになりました' where key='2026-12-21-note';

-- ===== 届いたノートをひらく動き（2026-12-21）=====
insert into announcements(key,title,body,at,pushed) values ('2026-12-21-open','届いたノートをひらく動きがつきました','友だちから返ってきたノートを開くと、金色のしおりの黒い本が届いてひらき、ページに近づいて文字が浮かびあがります。',now(),false) on conflict (key) do nothing;

-- ===== 送る・ひらく動きを短く・光つきに（2026-12-21）=====
update announcements set title='ノートを送る・ひらく動きを作り直しました', body='ノートを届けると、パタンと閉じた表紙に金の光が走り、光の筋を引いて次の人へ飛びます。届いたノートは、ひらくとページから金の光がこぼれます。どちらも約2秒にしました。' where key='2026-12-21-open';

-- ===== 友だちの友だちのおすすめ・ノートに友だちを招待（2026-12-21）=====
create table if not exists public.suggest_hides(
  owner uuid not null, target uuid not null, at timestamptz not null default now(), primary key(owner, target));
alter table public.suggest_hides enable row level security;

-- おすすめ：おたがいにフォローしている友だちの、そのまた友だち（おたがいフォロー）。共通の友だちの数が多い順
create or replace function public.friend_suggestions()
returns table(id uuid, name text, mutual int, via text[])
language sql stable security definer set search_path = public as $$
  with fr as (select a.followee u from follows a join follows b on b.follower = a.followee and b.followee = a.follower where a.follower = auth.uid()),
  fof as (select a.followee v, a.follower w from follows a join follows b on b.follower = a.followee and b.followee = a.follower
          where a.follower in (select u from fr) and a.followee <> auth.uid())
  select f.v, coalesce(p.name, 'だれか'), count(distinct f.w)::int,
    (array_agg(distinct coalesce(pw.name, 'だれか')))[1:2]
  from fof f left join profiles p on p.id = f.v left join profiles pw on pw.id = f.w
  where not exists(select 1 from follows x where x.follower = auth.uid() and x.followee = f.v)
    and not exists(select 1 from suggest_hides h where h.owner = auth.uid() and h.target = f.v)
    and not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = f.v) or (b.blocker = f.v and b.blocked = auth.uid()))
    and not public.is_banned(f.v)
  group by f.v, p.name order by 3 desc, 2 limit 12
$$;
create or replace function public.hide_suggestion(p_user uuid) returns void
language sql security definer set search_path = public as $$
  insert into suggest_hides(owner, target) values (auth.uid(), p_user) on conflict do nothing
$$;

-- ノートへの招待：空きのある友だちとのノート（2人・グループ）に、おたがいにフォローしている友だちを誘う
create table if not exists public.diary_invites(
  id uuid primary key default gen_random_uuid(),
  diary_id uuid not null, from_user uuid not null, to_user uuid not null,
  status text not null default 'wait', at timestamptz not null default now(), answered_at timestamptz);
alter table public.diary_invites enable row level security;
create unique index if not exists diary_invites_wait on public.diary_invites(diary_id, to_user) where status = 'wait';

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
    insert into notices(user_id, kind, body) values (p_user, 'nudge', nick || 'さんから、' || gn || '交換日記ノートに招待が届きました');
  end if;
  return json_build_object('ok', true);
end $$;

create or replace function public.my_diary_invites()
returns table(id uuid, from_name text, gname text, mode text, members text[], at timestamptz)
language sql stable security definer set search_path = public as $$
  select i.id, coalesce(p.name, 'だれか'), d.gname, d.mode,
    (select array_agg(coalesce(pm.name, m.nick) order by m.pos) from diary_members m left join profiles pm on pm.id = m.user_id where m.diary_id = d.id),
    i.at
  from diary_invites i join diaries d on d.id = i.diary_id left join profiles p on p.id = i.from_user
  where i.to_user = auth.uid() and i.status = 'wait' and not d.closed
    and not exists(select 1 from blocks b where b.blocker = auth.uid() and b.blocked = i.from_user)
  order by i.at
$$;

create or replace function public.answer_diary_invite(p_id uuid, p_ok boolean) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); i diary_invites; d diaries; cnt int;
begin
  select * into i from diary_invites where id = p_id and to_user = me and status = 'wait' for update;
  if not found then raise exception 'この招待はもうありません'; end if;
  if not coalesce(p_ok, false) then update diary_invites set status = 'no', answered_at = now() where id = i.id; return json_build_object('ok', false); end if;
  select * into d from diaries where id = i.diary_id for update;
  if not found or d.closed then update diary_invites set status = 'gone' where id = i.id; raise exception 'このノートは終わっています'; end if;
  if exists(select 1 from diary_members where diary_id = d.id and user_id = me) then
    update diary_invites set status = 'ok', answered_at = now() where id = i.id; return json_build_object('id', d.id, 'code', d.code); end if;
  select count(*) into cnt from diary_members where diary_id = d.id;
  if cnt >= d.max_members then update diary_invites set status = 'gone' where id = i.id; raise exception 'このノートはもう全員そろっています'; end if;
  insert into diary_members(diary_id, user_id, nick, pos) values (d.id, me, nick, (select coalesce(max(pos), -1) + 1 from diary_members where diary_id = d.id));
  insert into app_members(user_id, via) values (me, 'invite-diary:' || d.code) on conflict do nothing;
  update diary_invites set status = 'ok', answered_at = now() where id = i.id;
  return json_build_object('id', d.id, 'code', d.code);
end $$;

-- 招待できる友だち（このノートにいない、おたがいフォローの人。まだ招待していない）
create or replace function public.invitable_friends(p_diary uuid)
returns table(id uuid, name text, photo text, invited boolean)
language sql stable security definer set search_path = public as $$
  select a.followee, coalesce(p.name, 'だれか'), case when public.can_see_photo(a.followee) then p.photo end,
    exists(select 1 from diary_invites i where i.diary_id = p_diary and i.to_user = a.followee and i.status = 'wait')
  from follows a join follows b on b.follower = a.followee and b.followee = a.follower left join profiles p on p.id = a.followee
  where a.follower = auth.uid() and exists(select 1 from diary_members where diary_id = p_diary and user_id = auth.uid())
    and not exists(select 1 from diary_members where diary_id = p_diary and user_id = a.followee)
    and not exists(select 1 from blocks x where (x.blocker = auth.uid() and x.blocked = a.followee) or (x.blocker = a.followee and x.blocked = auth.uid()))
  order by 2
$$;

revoke execute on function public.friend_suggestions() from anon, public;
grant execute on function public.friend_suggestions() to authenticated;
revoke execute on function public.hide_suggestion(uuid) from anon, public;
grant execute on function public.hide_suggestion(uuid) to authenticated;
revoke execute on function public.invite_to_diary(uuid, uuid) from anon, public;
grant execute on function public.invite_to_diary(uuid, uuid) to authenticated;
revoke execute on function public.my_diary_invites() from anon, public;
grant execute on function public.my_diary_invites() to authenticated;
revoke execute on function public.answer_diary_invite(uuid, boolean) from anon, public;
grant execute on function public.answer_diary_invite(uuid, boolean) to authenticated;
revoke execute on function public.invitable_friends(uuid) from anon, public;
grant execute on function public.invitable_friends(uuid) to authenticated;
insert into announcements(key,title,body,at,pushed) values ('2026-12-21-fof','友だちの友だちのおすすめと、ノートへの招待','プロフィールの「友だち」に、友だちの友だちが「おすすめ」として出るようになりました。2人やグループのノートに空きがあれば、ノートの「…」から友だちを招待できます。招待はホームの案内から参加できます。',now(),false) on conflict (key) do nothing;

-- ===== デイリーレター：封筒をやめ、長押しで封ろうを押して送る（2026-12-21）=====
insert into announcements(key,title,body) values('2026-12-21-seal','デイリーレターの封のしかたが変わりました','クリーム色の封筒に入れて、閉じ口に置いた赤白の輪のロウへ、長押しでスタンプを押して封をします。押し終えると、そのまま送り出されます。') on conflict (key) do nothing;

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

-- ===== 写真を見られる人を、日記・手紙を読める人に合わせる（2026-12-21）=====
-- ノートの写真（pages/）：本人のほかは、届いた日記の写真・リアクションの写真・グループのアイコンだけ。
--   配達中（8時間後）の日記の写真や、管理人が非表示にした日記の写真は、相手からは取り出せない。
-- デイリーレターの写真（daily/）：本人のほかは、その手紙をひらける人だけ（20時の開封・自分も書いた日）。

create or replace function public.can_see_page_photo(p_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare f text[] := string_to_array(coalesce(p_name, ''), '/'); dg uuid;
begin
  if array_length(f, 1) is distinct from 4 or f[1] <> 'pages' then return false; end if;
  if f[3] = auth.uid()::text then return true; end if;
  begin dg := f[2]::uuid; exception when others then return false; end;
  if not is_member(dg) or not place_ok(dg) then return false; end if;
  if f[4] like 'gicon-%' then return true; end if;
  return exists(select 1 from pages p where p.diary_id = dg and p.photo = p_name and p.deliver_at <= now() and not p.hidden)
      or exists(select 1 from page_reactions r join pages p on p.id = r.page_id where p.diary_id = dg and r.photo = p_name);
end $$;

create or replace function public.can_see_daily_photo(p_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare f text[] := string_to_array(coalesce(p_name, ''), '/'); x uuid;
begin
  if array_length(f, 1) is distinct from 3 or f[1] <> 'daily' then return false; end if;
  if f[2] = auth.uid()::text then return true; end if;
  select d.id into x from daily_posts d where d.photo = p_name and d.author::text = f[2] limit 1;
  if x is null then return false; end if;
  return _can_view_post(auth.uid(), x);
end $$;

revoke execute on function public.can_see_page_photo(text) from public, anon;
revoke execute on function public.can_see_daily_photo(text) from public, anon;
grant execute on function public.can_see_page_photo(text) to authenticated;
grant execute on function public.can_see_daily_photo(text) to authenticated;

create index if not exists pages_photo_idx on public.pages(photo) where photo is not null;
create index if not exists page_reactions_photo_idx on public.page_reactions(photo) where photo is not null;
create index if not exists daily_posts_photo_idx on public.daily_posts(photo) where photo is not null;

drop policy if exists duari_photos_select on storage.objects;
create policy duari_photos_select on storage.objects for select to authenticated using (
  bucket_id = 'photos' and (
    (public.is_admin() and ((storage.foldername(name))[1] <> 'pages' or public.admin_can_txt((storage.foldername(name))[2])))
    or ((storage.foldername(name))[1] = 'avatars' and public.can_see_photo_txt((storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'pages' and public.can_see_page_photo(name))
    or ((storage.foldername(name))[1] = 'daily' and public.can_see_daily_photo(name))
  )
);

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

-- ユーザーID（2026-12-22）
-- ペンネームとは別の、ほかの人と重ならないID（@haru_1222 のような形）。友だちはIDをぴったり入れるとさがせる。
-- 半角の英小文字・数字・_ と . で 4〜20文字。さがせるのは参加ずみの人だけで、1時間に30回まで。
-- 見つかるのはペンネームとIDだけ（写真・紹介は出さない）。ブロックしあっている人・利用停止の人は見つからない。
-- 列・表・関数を足すだけで、今あるデータは変えない。

alter table public.profiles add column if not exists handle text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_handle_ok') then
    alter table public.profiles add constraint profiles_handle_ok
      check (handle is null or (handle ~ '^[a-z0-9_][a-z0-9_.]{2,18}[a-z0-9_]$' and handle !~ '\.\.'));
  end if;
end $$;
create unique index if not exists profiles_handle_key on public.profiles(handle);

-- さがした回数（使いすぎを止めるためだけ。1時間より古い分は消える）
create table if not exists public.handle_finds(user_id uuid not null, at timestamptz not null default now());
create index if not exists handle_finds_idx on public.handle_finds(user_id, at);
alter table public.handle_finds enable row level security;
revoke all on public.handle_finds from anon, authenticated;

create or replace function public._norm_handle(p text) returns text
language sql immutable set search_path = public as $$
  select lower(regexp_replace(btrim(coalesce(p, ''), E' \n\t　'), '^[@＠]', ''))
$$;

create or replace function public.save_handle(p_handle text) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); h text := _norm_handle(p_handle);
begin
  perform _need_profile();
  if h !~ '^[a-z0-9_.]*$' then raise exception 'IDに使えるのは、半角の英字・数字・_ と . です'; end if;
  if char_length(h) < 4 or char_length(h) > 20 then raise exception 'IDは4〜20文字にしてください'; end if;
  if h ~ '^\.' or h ~ '\.$' or h ~ '\.\.' then raise exception 'IDの . は、はじめと終わりや、2つ続けては使えません'; end if;
  if not is_admin() and (h ~ 'duari' or h in ('admin','administrator','official','support','staff','help','info','system','root','moderator')) then
    raise exception 'このIDは使えません'; end if;
  begin
    update profiles set handle = h, updated_at = now() where id = me and handle is distinct from h;
  exception when unique_violation then raise exception 'このIDは、もう使われています';
  end;
  return h;
end $$;

-- ぴったり同じIDの人を1人だけ返す
create or replace function public.find_handle(p_handle text)
returns table(id uuid, name text, handle text, is_me boolean, i_follow boolean, follows_me boolean)
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); h text := _norm_handle(p_handle);
begin
  perform _need_profile(); perform _need_approved();
  delete from handle_finds f where f.user_id = me and f.at < now() - interval '1 hour';
  if (select count(*) from handle_finds f where f.user_id = me) >= 30 then
    raise exception 'たくさんさがしました。1時間ほどおいてからどうぞ'; end if;
  insert into handle_finds(user_id) values (me);
  return query select p.id, p.name, p.handle, p.id = me,
      exists(select 1 from follows a where a.follower = me and a.followee = p.id),
      exists(select 1 from follows a where a.follower = p.id and a.followee = me)
    from profiles p where p.handle = h and not is_banned(p.id)
      and not exists(select 1 from blocks b where (b.blocker = me and b.blocked = p.id) or (b.blocker = p.id and b.blocked = me));
end $$;

-- 自分と、フォローの関係がある人のID
create or replace function public.get_handles(p_ids uuid[]) returns table(id uuid, handle text)
language sql stable security definer set search_path = public as $$
  select p.id, p.handle from profiles p where p.id = any(p_ids) and p.handle is not null and (
    p.id = auth.uid() or public.is_admin() or (
      exists(select 1 from follows f where (f.follower = auth.uid() and f.followee = p.id) or (f.follower = p.id and f.followee = auth.uid()))
      and not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = p.id) or (b.blocker = p.id and b.blocked = auth.uid()))))
$$;

revoke execute on function public._norm_handle(text) from public, anon, authenticated;
revoke execute on function public.save_handle(text) from public, anon;
revoke execute on function public.find_handle(text) from public, anon;
revoke execute on function public.get_handles(uuid[]) from public, anon;
grant execute on function public.save_handle(text) to authenticated;
grant execute on function public.find_handle(text) to authenticated;
grant execute on function public.get_handles(uuid[]) to authenticated;

-- ===== デイリーレターに自撮りでリアクション（2026-12-22 ユーザー要望）=====
-- 1人1つ（絵文字か自撮り）。写真は daily/{自分}/ に置き、その手紙をひらける人だけが見られる。
-- 何度実行しても大丈夫。

begin;

alter table public.daily_reactions add column if not exists photo text;
alter table public.daily_reactions alter column kind drop not null;
create index if not exists daily_reactions_photo_idx on public.daily_reactions(photo) where photo is not null;

drop function if exists public.daily_react(uuid, text);
create or replace function public.daily_react(p_post uuid, p_kind text default null, p_photo text default null) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  if not _can_view_post(me, p_post) then raise exception 'この手紙はまだひらいていません'; end if;
  if p_kind is null and p_photo is null then delete from daily_reactions where post_id = p_post and user_id = me; return; end if;
  if p_photo is not null then
    if p_photo not like 'daily/' || me || '/%' then raise exception '写真の場所が正しくありません'; end if;
    if exists(select 1 from daily_posts x where x.id = p_post and x.author = me) then raise exception '自分の手紙には、自撮りでリアクションできません'; end if;
    p_kind := null;
  elsif p_kind not in ('heart','good','laugh','wow','sad') then raise exception 'このリアクションは使えません'; end if;
  insert into daily_reactions(post_id, user_id, kind, photo) values (p_post, me, p_kind, p_photo)
    on conflict (post_id, user_id) do update set kind = excluded.kind, photo = excluded.photo, at = now();
end $$;
revoke execute on function public.daily_react(uuid, text, text) from public, anon;
grant execute on function public.daily_react(uuid, text, text) to authenticated;

-- selfie: true が返るときだけ、アプリは自撮りのボタンを出す
create or replace function public.daily_thread(p_post uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not _can_view_post(me, p_post) then raise exception 'この手紙はまだひらいていません'; end if;
  return json_build_object(
    'selfie', true,
    'reactions', coalesce((select json_agg(json_build_object('user_id', r.user_id, 'kind', r.kind, 'photo', r.photo, 'photo_av', p.photo, 'name', coalesce(p.name, 'だれか'), 'at', r.at) order by r.at)
      from daily_reactions r left join profiles p on p.id = r.user_id
      where r.post_id = p_post and not exists(select 1 from blocks b where (b.blocker = me and b.blocked = r.user_id) or (b.blocker = r.user_id and b.blocked = me))), '[]'::json),
    'comments', coalesce((select json_agg(json_build_object('id', c.id, 'user_id', c.user_id, 'name', coalesce(p.name, 'だれか'), 'photo_av', p.photo, 'body', c.body, 'at', c.at) order by c.at)
      from daily_comments c left join profiles p on p.id = c.user_id
      where c.post_id = p_post and not exists(select 1 from blocks b where (b.blocker = me and b.blocked = c.user_id) or (b.blocker = c.user_id and b.blocked = me))), '[]'::json));
end $$;

-- 写真を見られる人：手紙の写真に加えて、ひらける手紙についた自撮りも
create or replace function public.can_see_daily_photo(p_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare f text[] := string_to_array(coalesce(p_name, ''), '/'); x uuid; me uuid := auth.uid();
begin
  if array_length(f, 1) is distinct from 3 or f[1] <> 'daily' then return false; end if;
  if f[2] = me::text then return true; end if;
  select d.id into x from daily_posts d where d.photo = p_name and d.author::text = f[2] limit 1;
  if x is not null then return _can_view_post(me, x); end if;
  return exists(select 1 from daily_reactions r where r.photo = p_name and r.user_id::text = f[2] and _can_view_post(me, r.post_id)
    and not exists(select 1 from blocks b where (b.blocker = me and b.blocked = r.user_id) or (b.blocker = r.user_id and b.blocked = me)));
end $$;

-- 使われていない写真の片づけで、自撮りを消さないように
create or replace function public._orphan_photos(p_limit int default 50) returns setof text
language sql stable security definer set search_path = public as $$
  select o.name from storage.objects o
  where o.bucket_id = 'photos' and o.created_at < now() - interval '7 days'
    and split_part(o.name, '/', 4) not like 'gicon-%'
    and not exists(select 1 from pages p where p.photo = o.name)
    and not exists(select 1 from hidden_pages h where h.photo = o.name)
    and not exists(select 1 from page_reactions r where r.photo = o.name)
    and not exists(select 1 from daily_reactions dr where dr.photo = o.name)
    and not exists(select 1 from daily_posts x where x.photo = o.name)
    and not exists(select 1 from profiles f where f.photo = o.name)
  order by o.created_at limit greatest(1, least(coalesce(p_limit, 50), 200))
$$;
revoke execute on function public._orphan_photos(int) from public, anon, authenticated;
grant execute on function public._orphan_photos(int) to service_role;

insert into announcements(key,title,body) values('2026-12-22-selfie','デイリーレターに、自撮りで返せるようになりました','手紙の下のカメラを押すと、その場で自撮りしてリアクションできます。見られるのは、その手紙を読める人だけです。まだ読んでいない手紙は封筒に入っていて、押すと封がひらきます。') on conflict (key) do nothing;

notify pgrst, 'reload schema';
commit;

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

-- ===== 自分でアカウントを消す（2026-12-22 ユーザー「1 日記は残す」）=====
-- ノートの日記は「退会した人」の名前で残す（写真は外す）。グループはぬけ、2人・知らない人のノートは終わりにし、
-- 自分だけのノートとまだ誰も書いていないノートは消す。デイリーレター、みんなの日記、リアクション、コメント、
-- フォロー、知らせ、通知の登録、紹介、写真、生まれた年は消す。最後にログインの記録（メールアドレス）を消す。
-- 写真のファイルは、どこからも使われなくなるので、通知サーバーの片づけ（7日より前の分から）で消える。
-- 管理人のアカウントは、ここからは消せない。通報と管理人の記録は残る。
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); r record; cnt int; gone text := '退会した人';
begin
  if exists(select 1 from admins where user_id = me) then raise exception '管理人のアカウントは、ここからは消せません'; end if;
  for r in select d.id, d.mode from diary_members m join diaries d on d.id = m.diary_id where m.user_id = me for update of d loop
    select count(*) into cnt from diary_members where diary_id = r.id;
    if r.mode = 'solo' or (cnt <= 1 and not exists(select 1 from pages where diary_id = r.id and author <> me)) then
      delete from diaries where id = r.id;
    elsif r.mode = 'group' then
      update diaries set left_members = coalesce(left_members, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
        'id', me, 'pos', (select pos from diary_members where diary_id = r.id and user_id = me), 'nick', gone, 'at', now()))
      where id = r.id;
      delete from diary_members where diary_id = r.id and user_id = me;
      if cnt - 1 < 2 then update diaries set closed = true, closed_at = now() where id = r.id and not closed; end if;
    else
      update diary_members set nick = gone where diary_id = r.id and user_id = me;
      update diaries set closed = true, closed_by = me, closed_by_admin = false, closed_reason = null, closed_at = now()
      where id = r.id and not closed;
    end if;
  end loop;
  update pages set photo = null where author = me and photo is not null;
  delete from page_reactions where user_id = me;
  delete from daily_posts where author = me;
  delete from daily_comments where user_id = me;
  delete from daily_reactions where user_id = me;
  delete from landmark_notes where author = me;
  delete from lm_reactions where user_id = me;
  delete from lm_favs where user_id = me;
  delete from landmark_presence where user_id = me;
  delete from place_presence where user_id = me;
  delete from follows where follower = me or followee = me;
  delete from restricts where owner = me or target = me;
  delete from suggest_hides where owner = me or target = me;
  delete from blocks where blocker = me or blocked = me;
  delete from diary_invites where from_user = me or to_user = me;
  delete from exchange_asks where from_user = me or to_user = me;
  delete from match_waits where by_user = me;
  delete from notices where user_id = me;
  delete from nudges where from_user = me;
  delete from push_subs where user_id = me;
  delete from push_daily where user_id = me;
  delete from push_daily_k where user_id = me;
  delete from handle_finds where user_id = me;
  delete from join_fails where user_id = me;
  delete from admin_test where user_id = me;
  delete from app_members where user_id = me;
  delete from birthdays where user_id = me;
  update profiles set name = gone, photo = null, bio = null, handle = null, tz = null, cc = null, updated_at = now() where id = me;
  delete from auth.users where id = me;
end $$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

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

-- お知らせ：ホームが「手紙」になり、「書く」タブがなくなった（2026-12-23）。画面の公開のあとに入れる
insert into announcements(key,title,body,at,pushed) values ('2026-12-23-letter-tab','「ホーム」が「手紙」になりました','下の「書く」はなくなりました。今日のデイリーレターは、「手紙」にある自分の便せんを押して書きます。',now(),false) on conflict (key) do nothing;

-- ===== 通知サーバーの返事を待つ時間を5秒→60秒にする（2026-12-23）=====
-- 起動がおそいと5秒で時間切れになり、通知が次の回（5分後）まで遅れるため
do $$ begin
  if exists(select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.alter_job(jobid, command := replace(command, '''{}''::jsonb)', '''{}''::jsonb, timeout_milliseconds := 60000)'))
      from cron.job where jobname = 'duari-push' and command not like '%timeout_milliseconds%';
  end if;
end $$;

-- ===== フレンドリクエスト（2026-12-23）=====
-- フォローをやめて、フレンドリクエストにする（2026-12-23 ユーザー決定）
-- 記録は今の follows をそのまま使う。片方だけの行＝リクエスト中、両方の行＝友だち。
-- 今おたがいにフォローしている人は友だちのまま。片方だけのフォローは、届いているリクエストになる（ユーザー決定）。
-- 手紙などが見えるのは、今までと同じで両方の行がある人だけ。今あるデータは消さない・変えない。

-- ことわった相手。相手には伝えない（相手の画面では「リクエスト中」のまま）
create table if not exists public.friend_declines(
  owner uuid not null references auth.users(id) on delete cascade,
  target uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now(), primary key(owner, target));
alter table public.friend_declines enable row level security;
revoke all on public.friend_declines from public, anon, authenticated;

-- 送った記録（1日の数と、スマホの通知に使う）。kind: ask=リクエスト、ok=友だちになった
create table if not exists public.friend_events(
  id bigint generated always as identity primary key,
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  kind text not null, at timestamptz not null default now(), pushed boolean not null default false);
alter table public.friend_events enable row level security;
revoke all on public.friend_events from public, anon, authenticated;
create index if not exists friend_events_from on public.friend_events(from_user, at);
create index if not exists friend_events_wait on public.friend_events(id) where not pushed;

create or replace function public.friend_state(p_user uuid) returns json
language sql stable security definer set search_path = public as $$
  with x as (select
    exists(select 1 from follows where follower = auth.uid() and followee = p_user) a,
    exists(select 1 from follows where follower = p_user and followee = auth.uid()) b,
    exists(select 1 from friend_declines where owner = auth.uid() and target = p_user) d)
  select json_build_object('friend', a and b, 'sent', a and not b, 'received', b and not a and not d,
    'restricted', exists(select 1 from restricts where owner = auth.uid() and target = p_user)) from x
$$;

-- リクエストを送る。相手から届いていれば、そのまま友だちになる
create or replace function public.friend_request(p_user uuid) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); back boolean; quiet boolean;
begin
  if p_user is null or p_user = me then raise exception '自分には送れません'; end if;
  if not is_approved() then raise exception '参加してから送れます'; end if;
  if not exists(select 1 from profiles where id = p_user) then raise exception 'この人は見つかりませんでした'; end if;
  if is_banned(me) or is_banned(p_user)
     or exists(select 1 from blocks b where (b.blocker = me and b.blocked = p_user) or (b.blocker = p_user and b.blocked = me)) then
    raise exception 'この人には送れません'; end if;
  -- 2人が同時に送っても、順番に処理する
  perform pg_advisory_xact_lock(hashtextextended(least(me, p_user)::text || greatest(me, p_user)::text, 0));
  if exists(select 1 from follows where follower = me and followee = p_user) then return friend_state(p_user); end if;
  back := exists(select 1 from follows where follower = p_user and followee = me);
  if not back and (select count(*) from friend_events where from_user = me and kind = 'ask' and at > now() - interval '1 day') >= 30 then
    raise exception '今日はたくさん送りました。また明日どうぞ'; end if;
  insert into follows(follower, followee) values (me, p_user) on conflict do nothing;
  delete from friend_declines where owner = me and target = p_user;
  -- テスト用の相手には記録をつくらない（ログインの記録がない）
  if exists(select 1 from auth.users where id = p_user) then
    -- ことわられた相手と、7日以内に送り直した相手には、通知しない
    quiet := not back and (exists(select 1 from friend_declines where owner = p_user and target = me)
      or exists(select 1 from friend_events where from_user = me and to_user = p_user and kind = 'ask' and at > now() - interval '7 days'));
    insert into friend_events(from_user, to_user, kind, pushed) values (me, p_user, case when back then 'ok' else 'ask' end, quiet);
  end if;
  return friend_state(p_user);
end $$;

-- 友だちをやめる・送ったリクエストを取り消す・届いたリクエストをことわる。どれも相手には伝えない
create or replace function public.friend_remove(p_user uuid) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); a boolean; b boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended(least(me, p_user)::text || greatest(me, p_user)::text, 0));
  a := exists(select 1 from follows where follower = me and followee = p_user);
  b := exists(select 1 from follows where follower = p_user and followee = me);
  if b and not a then
    if exists(select 1 from auth.users where id = p_user) then
      insert into friend_declines(owner, target) values (me, p_user) on conflict do nothing;
    else delete from follows where follower = p_user and followee = me; end if;
  else
    delete from follows where (follower = me and followee = p_user) or (follower = p_user and followee = me);
  end if;
  return friend_state(p_user);
end $$;

-- 友だちの画面に出す人。写真は、友だちと、もともと写真を見られる人だけ
create or replace function public.my_friends()
returns table(id uuid, name text, photo text, friend boolean, sent boolean, received boolean, restricted boolean)
language sql stable security definer set search_path = public as $$
  with r as (select u, bool_or(a) a, bool_or(b) b from (
      select followee u, true a, false b from follows where follower = auth.uid()
      union all select follower, false, true from follows where followee = auth.uid()) x group by u)
  select r.u, coalesce(p.name, 'だれか'), case when (r.a and r.b) or public.can_see_photo(r.u) then p.photo end,
    r.a and r.b, r.a and not r.b, r.b and not r.a,
    exists(select 1 from restricts where owner = auth.uid() and target = r.u)
  from r left join profiles p on p.id = r.u
  where not (r.b and not r.a and (public.is_banned(r.u) or exists(select 1 from friend_declines d where d.owner = auth.uid() and d.target = r.u)))
    and not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = r.u) or (b.blocker = r.u and b.blocked = auth.uid()))
  order by 4 desc, 2
$$;

-- 届いているリクエストの数（手紙の画面とお知らせに出す）
create or replace function public.friend_asks() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from follows f where f.followee = auth.uid()
    and not exists(select 1 from follows g where g.follower = auth.uid() and g.followee = f.follower)
    and not exists(select 1 from friend_declines d where d.owner = auth.uid() and d.target = f.follower)
    and not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = f.follower) or (b.blocker = f.follower and b.blocked = auth.uid()))
    and not public.is_banned(f.follower)
$$;

-- 前の版の画面がまだ開いている人のために、名前を残して同じ動きにする
create or replace function public.follow_user(p_user uuid, p_on boolean default true) returns void
language plpgsql security definer set search_path = public as $$
begin if p_on then perform friend_request(p_user); else perform friend_remove(p_user); end if; end $$;
create or replace function public.follow_state(p_user uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('i_follow', (s->>'friend')::boolean or (s->>'sent')::boolean,
    'follows_me', (s->>'friend')::boolean or (s->>'received')::boolean, 'restricted', (s->>'restricted')::boolean)
  from (select public.friend_state(p_user) s) x
$$;
create or replace function public.my_follows()
returns table(id uuid, name text, photo text, i_follow boolean, follows_me boolean, restricted boolean)
language sql stable security definer set search_path = public as $$
  select f.id, f.name, f.photo, f.friend or f.sent, f.friend or f.received, f.restricted from public.my_friends() f
$$;

-- IDでさがす：ことわった相手は「届いている」と出さない
create or replace function public.find_handle(p_handle text)
returns table(id uuid, name text, handle text, is_me boolean, i_follow boolean, follows_me boolean)
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); h text := _norm_handle(p_handle);
begin
  perform _need_profile(); perform _need_approved();
  delete from handle_finds f where f.user_id = me and f.at < now() - interval '1 hour';
  if (select count(*) from handle_finds f where f.user_id = me) >= 30 then
    raise exception 'たくさんさがしました。1時間ほどおいてからどうぞ'; end if;
  insert into handle_finds(user_id) values (me);
  return query select p.id, p.name, p.handle, p.id = me, (s.j->>'friend')::boolean or (s.j->>'sent')::boolean, (s.j->>'friend')::boolean or (s.j->>'received')::boolean
    from profiles p cross join lateral (select public.friend_state(p.id) j) s
    where p.handle = h and not is_banned(p.id)
      and not exists(select 1 from blocks b where (b.blocker = me and b.blocked = p.id) or (b.blocker = p.id and b.blocked = me));
end $$;

-- おすすめ：友だちの友だち。リクエストを送った人・届いている人は出さない
create or replace function public.friend_suggestions()
returns table(id uuid, name text, mutual int, via text[])
language sql stable security definer set search_path = public as $$
  with fr as (select a.followee u from follows a join follows b on b.follower = a.followee and b.followee = a.follower where a.follower = auth.uid()),
  fof as (select a.followee v, a.follower w from follows a join follows b on b.follower = a.followee and b.followee = a.follower
          where a.follower in (select u from fr) and a.followee <> auth.uid())
  select f.v, coalesce(p.name, 'だれか'), count(distinct f.w)::int,
    (array_agg(distinct coalesce(pw.name, 'だれか')))[1:2]
  from fof f left join profiles p on p.id = f.v left join profiles pw on pw.id = f.w
  where not exists(select 1 from follows x where (x.follower = auth.uid() and x.followee = f.v) or (x.follower = f.v and x.followee = auth.uid()))
    and not exists(select 1 from suggest_hides h where h.owner = auth.uid() and h.target = f.v)
    and not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = f.v) or (b.blocker = f.v and b.blocked = auth.uid()))
    and not public.is_banned(f.v)
  group by f.v, p.name order by 3 desc, 2 limit 12
$$;

-- スマホの通知：リクエストが届いた／友だちになった。送る前に取り消された・ことわられた・ブロックされた分は送らない
create or replace function public._push_friends()
returns table(endpoint text, p256dh text, auth text, title text, body text, url text, tag text)
language sql security definer set search_path = public as $$
  with u as (update friend_events set pushed = true where pushed = false returning from_user, to_user, kind)
  select s.endpoint, s.p256dh, s.auth, 'Duari',
    coalesce(p.name, 'だれか') || case when u.kind = 'ok' then 'さんと友だちになりました' else 'さんから、フレンドリクエストが届きました' end,
    'https://duari-app.github.io/#follows', 'fr-' || u.kind || '-' || u.from_user
  from u join push_subs s on s.user_id = u.to_user left join profiles p on p.id = u.from_user
  where exists(select 1 from follows f where f.follower = u.from_user and f.followee = u.to_user)
    and (u.kind = 'ok') = exists(select 1 from follows f where f.follower = u.to_user and f.followee = u.from_user)
    and not exists(select 1 from friend_declines d where d.owner = u.to_user and d.target = u.from_user)
    and not exists(select 1 from blocks b where (b.blocker = u.from_user and b.blocked = u.to_user) or (b.blocker = u.to_user and b.blocked = u.from_user))
    and not public.is_banned(u.from_user)
$$;
create or replace function public._push_enqueue() returns int
language plpgsql security definer set search_path = public as $$
begin
  delete from push_queue where made_at < now() - interval '12 hours' or (tries >= 3 and taken_at < now() - interval '3 minutes');
  insert into push_queue(endpoint, p256dh, auth, title, body, url, tag)
    select c.endpoint, c.p256dh, c.auth, c.title, c.body, c.url, c.tag from _push_collect() c;
  insert into push_queue(endpoint, p256dh, auth, title, body, url, tag)
    select c.endpoint, c.p256dh, c.auth, c.title, c.body, c.url, c.tag from _push_friends() c;
  return (select count(*) from push_queue where taken_at is null or taken_at < now() - interval '3 minutes');
end $$;

-- 言葉だけ直す（中身はそのまま）
do $$ begin
  execute replace(pg_get_functiondef('public.invite_to_diary(uuid,uuid)'::regprocedure), 'おたがいにフォローしている友だちだけ', '友だちだけ');
  execute replace(replace(pg_get_functiondef('public.admin_test_do(text,int,text)'::regprocedure),
    '人のテスト友だち（おたがいフォロー）を作りました', '人のテスト友だちを作りました'), '人のテスト相手があなたをフォローしました', '件のフレンドリクエストが届きました');
end $$;

revoke execute on function public.friend_state(uuid), public.friend_request(uuid), public.friend_remove(uuid), public.my_friends(), public.friend_asks() from public, anon;
grant execute on function public.friend_state(uuid), public.friend_request(uuid), public.friend_remove(uuid), public.my_friends(), public.friend_asks() to authenticated;
revoke execute on function public._push_friends() from public, anon, authenticated;
grant execute on function public._push_friends() to service_role;

-- ===== 友だちのプロフィール（2026-12-23）
-- 友だちには、同じノートがなくても、写真とひとこと紹介が見える。
-- 友だちの手紙は、いままでどおり「ひらいて読める」ものだけを、あとからも読める（friend_letters）。
-- 表やデータの変更はない（関数だけ）。
-- おたがいに友だちで、ブロックもしていないか。友だちの決まりが変わったら、ここだけ直す
create or replace function public._is_friend(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from follows where follower = p_a and followee = p_b)
    and exists(select 1 from follows where follower = p_b and followee = p_a)
    and not exists(select 1 from blocks b where (b.blocker = p_a and b.blocked = p_b) or (b.blocker = p_b and b.blocked = p_a))
$$;
revoke execute on function public._is_friend(uuid, uuid) from public, anon, authenticated;

-- 写真アイコン：本人・管理人・友だち・知らない人モード以外のノートで一緒の人
create or replace function public.can_see_photo(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user = auth.uid() or public.is_admin() or public._is_friend(auth.uid(), p_user) or exists(
    select 1 from diary_members a
    join diary_members b on b.diary_id = a.diary_id
    join diaries d on d.id = a.diary_id
    where a.user_id = auth.uid() and b.user_id = p_user and d.mode <> 'random')
$$;

-- ひとこと紹介：本人・管理人・友だち・同じノートの人・自分に申しこんでいる人
create or replace function public.can_see_bio(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user = auth.uid() or public.is_admin() or (
    not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = p_user) or (b.blocker = p_user and b.blocked = auth.uid()))
    and (public._is_friend(auth.uid(), p_user)
      or exists(select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id
                where a.user_id = auth.uid() and b.user_id = p_user)
      or exists(select 1 from exchange_asks x where x.from_user = p_user and x.to_user = auth.uid() and x.status = 'wait')))
$$;

-- 友だちの手紙のうち、自分がひらけるもの（_can_view_post：自分も書いた日・ひらいた後・制限されていない）。新しい順に90通まで
create or replace function public.friend_letters(p_user uuid) returns table(id uuid, day date, body text, photo text)
language sql stable security definer set search_path = public as $$
  select x.id, x.day, x.body, x.photo from daily_posts x
  where x.author = p_user and p_user <> auth.uid() and public._is_friend(auth.uid(), p_user)
    and public._can_view_post(auth.uid(), x.id)
  order by x.day desc limit 90
$$;
revoke execute on function public.friend_letters(uuid) from public, anon;
grant execute on function public.friend_letters(uuid) to authenticated;

-- ===== 点検47（12・14・16番の残り）（2026-12-24 ユーザー「全部」）=====
-- 14 利用停止中かどうかを、ほかの人が調べられないようにする（画面からは使っておらず、中の関数は持ち主の権限で動くので影響なし）
revoke execute on function public.is_banned(uuid) from public, anon, authenticated;
-- 16 関数の検索先を固定する
alter function public._dist_m(double precision, double precision, double precision, double precision) set search_path = public;
alter function public._gen_code() set search_path = public;
alter function public._lm_norm(text) set search_path = public;
alter function public._me() set search_path = public;
alter function public._month_end(date) set search_path = public;
alter function public._today(public.diaries, integer) set search_path = public;
-- 16 参照に索引を足す
create index if not exists diaries_next_id_idx on public.diaries(next_id);
create index if not exists diaries_prev_id_idx on public.diaries(prev_id);
create index if not exists exchange_asks_diary_idx on public.exchange_asks(diary_id);
create index if not exists exchange_asks_note_idx on public.exchange_asks(note_id);
create index if not exists friend_declines_target_idx on public.friend_declines(target);
create index if not exists friend_events_to_idx on public.friend_events(to_user);
create index if not exists lm_favs_landmark_idx on public.lm_favs(landmark_id);
create index if not exists reports_diary_idx on public.reports(diary_id);
-- 16 見られる範囲の決まりで、ログインの確認を1回だけにする（中身は同じ）
alter policy r on public.admins using (user_id = (select auth.uid()));
alter policy r on public.profiles using ((id = (select auth.uid())) OR is_admin());
alter policy r on public.pages using (admin_can(diary_id) OR (is_member(diary_id) AND place_ok(diary_id) AND ((author = (select auth.uid())) OR (deliver_at <= now()))));
alter policy r on public.blocks using ((blocker = (select auth.uid())) OR is_admin());
alter policy r on public.reports using ((reporter = (select auth.uid())) OR is_admin());
alter policy r on public.notices using ((user_id = (select auth.uid())) OR is_admin());
alter policy r on public.bans using ((user_id = (select auth.uid())) OR is_admin());
alter policy r on public.app_members using ((user_id = (select auth.uid())) OR is_admin());
alter policy r on public.place_presence using ((user_id = (select auth.uid())) OR is_admin());
alter policy r on public.landmark_notes using (is_admin() OR (author = (select auth.uid())) OR (is_approved() AND (NOT hidden) AND (EXISTS ( SELECT 1 FROM landmark_presence lp WHERE ((lp.landmark_id = landmark_notes.landmark_id) AND (lp.user_id = (select auth.uid())) AND (lp.until > now())))) AND (NOT (EXISTS ( SELECT 1 FROM blocks b WHERE ((b.blocker = (select auth.uid())) AND (b.blocked = landmark_notes.author)))))));
alter policy r on public.landmark_presence using (user_id = (select auth.uid()));
alter policy r on public.announcements using ((select auth.uid()) IS NOT NULL);
alter policy lm_favs_own on public.lm_favs using (user_id = (select auth.uid()));

-- ===== 設定の項目を増やす（2026-12-24）=====
-- 通知を種類ごとにオン・オフ／ブロックした人・制限した人の一覧と、ブロックの解除。
-- 表を1つと関数を足す。今あるデータは変えない。何度実行しても大丈夫。

begin;

-- 通知：切った種類だけを覚える（行がない人は、いままでどおり全部届く）
create table if not exists public.push_prefs(user_id uuid primary key, off text[] not null default '{}');
alter table public.push_prefs enable row level security;
revoke all on public.push_prefs from anon, authenticated;

create or replace function public.my_push_prefs() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce((select off from push_prefs where user_id = auth.uid()), '{}'::text[])
$$;
create or replace function public.save_push_prefs(p_off text[]) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  insert into push_prefs(user_id, off)
    values (me, array(select k from unnest(array['remind','open','comment','note','friend','news']) k where k = any(coalesce(p_off, '{}'))))
    on conflict (user_id) do update set off = excluded.off;
end $$;

-- 通知の札（tag）から種類を決める。管理人からの大事なお知らせなどは null ＝いつも届く
create or replace function public._push_kind(p_tag text) returns text
language sql immutable set search_path = public as $$
  select case
    when p_tag in ('remind', 'open', 'news') then p_tag
    when p_tag like 'dc-%' then 'comment'
    when p_tag like 'fr-%' then 'friend'
    when p_tag like 'd-%' or p_tag in ('daily', 'n-nudge', 'n-invite') then 'note'
  end
$$;

create or replace function public._push_enqueue() returns int
language plpgsql security definer set search_path = public as $$
begin
  delete from push_queue where made_at < now() - interval '12 hours' or (tries >= 3 and taken_at < now() - interval '3 minutes');
  insert into push_queue(endpoint, p256dh, auth, title, body, url, tag)
    select c.endpoint, c.p256dh, c.auth, c.title, c.body, c.url, c.tag
    from (select * from _push_collect() union all select * from _push_friends()) c
    where not exists(select 1 from push_subs s join push_prefs p on p.user_id = s.user_id
                     where s.endpoint = c.endpoint and _push_kind(c.tag) = any(p.off));
  return (select count(*) from push_queue where taken_at is null or taken_at < now() - interval '3 minutes');
end $$;

-- プライバシー：自分がブロックした人・制限した人（名前だけ。写真は出さない）
create or replace function public.my_privacy() returns table(id uuid, name text, kind text)
language sql stable security definer set search_path = public as $$
  select x.u, coalesce(p.name, 'だれか'), x.k
  from (select blocked u, 'block' k, at from blocks where blocker = auth.uid()
        union all select r.target, 'restrict', null from restricts r where r.owner = auth.uid()
          and not exists(select 1 from blocks b where b.blocker = auth.uid() and b.blocked = r.target)) x
    left join profiles p on p.id = x.u
  order by x.k, x.at desc nulls last, 2
$$;

-- ブロックの解除。友だちには自動でもどさない（手紙が知らないうちに見えるようにならないため）
create or replace function public.unblock_person(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  delete from blocks where blocker = me and blocked = p_user;
  if not found then return; end if;
  delete from follows where (follower = me and followee = p_user) or (follower = p_user and followee = me);
end $$;

-- アカウントを消すときに、通知の設定も消す
do $$ declare d text := pg_get_functiondef('public.delete_my_account()'::regprocedure); begin
  if d not like '%push_prefs%' then
    execute replace(d, 'delete from push_subs where user_id = me;', 'delete from push_subs where user_id = me;' || chr(10) || '  delete from push_prefs where user_id = me;');
  end if;
end $$;

revoke execute on function public.my_push_prefs(), public.save_push_prefs(text[]), public.my_privacy(), public.unblock_person(uuid) from public, anon;
grant execute on function public.my_push_prefs(), public.save_push_prefs(text[]), public.my_privacy(), public.unblock_person(uuid) to authenticated;
revoke execute on function public._push_kind(text), public._push_enqueue() from public, anon, authenticated;
grant execute on function public._push_enqueue() to service_role;

commit;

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

-- ===== 総点検56〜63（2026-12-24 ユーザー「全部直す」）=====
begin;
alter table public.reports add column if not exists ref uuid;
alter table public.notices add column if not exists url text;
alter table public.profiles add column if not exists tz_hold text, add column if not exists tz_hold_until timestamptz;
create or replace function public._tz_hold() returns trigger language plpgsql set search_path = public as $f$
begin
  if new.tz <> old.tz then
    new.tz_hold := old.tz;
    if old.tz_hold_until > now() and now() at time zone old.tz_hold < now() at time zone old.tz then new.tz_hold := old.tz_hold; end if;
    new.tz_hold_until := now() + interval '24 hours';
  end if;
  return new;
end $f$;
drop trigger if exists tz_hold on public.profiles;
create trigger tz_hold before update of tz on public.profiles for each row execute function public._tz_hold();
create or replace function public._opened(p_user uuid, p_day date) returns boolean language sql stable security definer set search_path = public as $f$
  select coalesce(bool_and(_now() >= (p_day + time '20:00') at time zone z), false) from (
    select coalesce(nullif(tz, ''), 'Asia/Tokyo') z from profiles where id = p_user
    union all select tz_hold from profiles where id = p_user and tz_hold_until > now()) s
$f$;
create or replace function public.report_letter(p_post uuid, p_comment uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $f$
declare me uuid := _me(); a uuid; b text; k text := case when p_comment is null then 'letter' else 'comment' end; r uuid := coalesce(p_comment, p_post);
begin
  if not _can_view_post(me, p_post) then raise exception 'この手紙はまだひらいていません'; end if;
  if p_comment is null then select author, body into a, b from daily_posts where id = p_post;
  else select user_id, body into a, b from daily_comments where id = p_comment and post_id = p_post; end if;
  if a is null then raise exception 'もう消えています'; end if;
  if a = me or exists(select 1 from reports where reporter = me and ref = r and not handled) then return; end if;
  perform _report_ok(me);
  insert into reports(reporter, author, reason, excerpt, kind, ref) values (me, a, left(coalesce(p_reason, 'その他'), 60), b, k, r);
end $f$;
create or replace function public.delete_my_letter(p_day date) returns void language sql security definer set search_path = public as $f$
  delete from daily_posts where author = _me() and day = p_day
$f$;
create or replace function public.delete_my_lm_note(p_note uuid) returns void language sql security definer set search_path = public as $f$
  delete from landmark_notes where author = _me() and id = p_note
$f$;
create or replace function public.admin_letter_act(p_report uuid) returns void language plpgsql security definer set search_path = public as $f$
declare r reports;
begin
  perform _need_admin();
  select * into r from reports where id = p_report;
  if r.kind = 'letter' then update daily_posts set hidden = not hidden where id = r.ref;
  elsif r.kind = 'comment' then delete from daily_comments where id = r.ref; end if;
  perform _alog('letter_act', r.author, null, left(r.excerpt, 40));
end $f$;
drop policy if exists duari_photos_delete on storage.objects;
create policy duari_photos_delete on storage.objects for delete to authenticated using (bucket_id = 'photos' and (storage.foldername(name))[1] = 'daily' and (storage.foldername(name))[2] = auth.uid()::text);
revoke execute on function public._tz_hold(), public._opened(uuid, date) from public, anon, authenticated;
revoke execute on function public.report_letter(uuid, uuid, text), public.delete_my_letter(date), public.delete_my_lm_note(uuid), public.admin_letter_act(uuid) from public, anon;
grant execute on function public.report_letter(uuid, uuid, text), public.delete_my_letter(date), public.delete_my_lm_note(uuid), public.admin_letter_act(uuid) to authenticated;
commit;
do $x$
declare r record; d text; n text;
begin
  perform 'public._opened(uuid,date)'::regprocedure; -- 1つめの文が先
  for r in select * from (values
    ('my_posts', ' limit 90', ''),
    ('friend_letters', ' limit 90', ''),
    ('my_days', ' and \w\.\w+ > current_date-70', ''),
    ('daily_comment', 'begin\s+if not', 'begin perform _need_profile(); if not'),
    ('daily_react', 'begin\s+if not', 'begin if p_kind is not null or p_photo is not null then perform _need_profile(); end if; if not'),
    ('_can_view_post', 'select coalesce\(nullif\(tz.*''20:00'';', 'return _opened(p_viewer, x.day);'),
    ('tonight', 'op := w and lt::time >= time ''20:00'';', 'op := w and lt::time >= time ''20:00'' and _opened(me, d0);'),
    ('last_night', 'w boolean;', 'w boolean; o boolean;'),
    ('last_night', 'x\.day = d1\);', 'x.day = d1); o := w and _opened(me, d1);'),
    ('last_night', 'case when w then x\.body end, case when w then x\.photo end, w, w,', 'case when o or x.author = me then x.body end, case when o or x.author = me then x.photo end, o, w,'),
    ('nudge', 'perform _notify\(holder, ''nudge'',', 'insert into notices(url, user_id, kind, body) values (''#d-'' || d.code, holder, ''nudge'','),
    ('invite_to_diary', 'notices\(user_id, kind, body\) values \(', 'notices(url, user_id, kind, body) values (''#asks'', '),
    ('_push_collect', 'notices\.kind, notices\.body\)', 'notices.kind, notices.body, notices.url)'),
    ('_push_collect', 'end, app, ''n-''', 'end, app || coalesce(u.url, ''''), ''n-'''),
    ('_push_collect', 'x\.day = lt::date\) then(\s+insert into push_daily_k values \(r\.user_id, lt::date, ''open'')', 'x.day = lt::date) and _opened(r.user_id, lt::date) then\1')
  ) v(f, a, b) loop
    select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.f;
    n := regexp_replace(d, r.a, r.b, 'g');
    if n = d then raise exception '合わない所: % %', r.f, r.a; end if;
    execute n;
  end loop;
end $x$;


-- Duari 法律まわりの直し 1/3：管理人が読めるのは、通報されて対応が終わっていないノートだけ（2026-12-24 ユーザー決定）
do $x$
declare r record; d text; n text;
begin
  create or replace function public.admin_can(p_diary uuid) returns boolean
  language sql stable security definer set search_path to 'public' as $f$
    select public.is_admin() and exists(select 1 from reports where diary_id = p_diary and not handled)
  $f$;
  alter policy r on public.hidden_pages using (exists(select 1 from public.pages p where p.id = page_id and public.admin_can(p.diary_id)));
  -- 写真：管理人が見られるのは、アイコンと、通報されたノートの中だけ
  alter policy duari_photos_select on storage.objects using (bucket_id = 'photos' and (
    (public.is_admin() and ((storage.foldername(name))[1] = 'avatars'
      or ((storage.foldername(name))[1] = 'pages' and public.admin_can_txt((storage.foldername(name))[2]))))
    or ((storage.foldername(name))[1] = 'avatars' and public.can_see_photo_txt((storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'pages' and public.can_see_page_photo(name))
    or ((storage.foldername(name))[1] = 'daily' and public.can_see_daily_photo(name))));
  -- 通報の一覧に出す、ノートの今の状態（中身は返さない）
  create or replace function public.admin_report_state() returns jsonb
  language plpgsql stable security definer set search_path to 'public' as $f$
  begin
    perform _need_admin();
    return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'code', case when not r.handled then d.code end,
        'closed', d.closed, 'hidden', coalesce(p.hidden, false)))
      from reports r join diaries d on d.id = r.diary_id
      left join pages p on p.diary_id = r.diary_id and p.n = r.page_n), '[]'::jsonb);
  end $f$;
  revoke execute on function public.admin_report_state() from public, anon;
  grant execute on function public.admin_report_state() to authenticated;
  -- 書き出し：ノートの本文・写真・合言葉を外す
  for r in select * from (values
    ('then jsonb_build_object(''diary_id'', g.diary_id, ''n'', g.n, ''author'', g.author, ''date'', g.date, ''at'', g.at, ''solo'', true) else to_jsonb(g) end',
     'then jsonb_build_object(''diary_id'', g.diary_id, ''n'', g.n, ''author'', g.author, ''date'', g.date, ''at'', g.at, ''solo'', true) else to_jsonb(g) - ''body'' - ''photo'' end'),
    ('(select coalesce(jsonb_agg(to_jsonb(d)), ''[]'') from diaries d)', '(select coalesce(jsonb_agg(to_jsonb(d) - ''code''), ''[]'') from diaries d)')
  ) v(a, b) loop
    select pg_get_functiondef('public.admin_export()'::regprocedure) into d;
    n := replace(d, r.a, r.b);
    if n = d and strpos(d, r.b) = 0 then raise exception '合わない所: admin_export'; end if;
    execute n;
  end loop;
end $x$;


-- Duari 法律まわりの直し 2/3：きまりへの同意・年齢（13歳から）・使えない言葉を止める所（2026-12-24 ユーザー決定）
do $x$
declare d text; n text;
begin
  create table if not exists public.agreements(
    user_id uuid primary key references auth.users(id) on delete cascade,
    ver int not null, at timestamptz not null default now());
  alter table public.agreements enable row level security;
  revoke all on public.agreements from anon, authenticated;
  create or replace function public.agree_terms(p_y int default null, p_m int default null) returns boolean
  language plpgsql security definer set search_path to 'public' as $f$
  declare me uuid := _me(); a int;
  begin
    if p_y is not null then perform set_birth(p_y, p_m); end if;
    select extract(year from t)::int - b.y - case when extract(month from t)::int < b.m then 1 else 0 end into a
      from birthdays b, (select now() at time zone 'Asia/Tokyo' t) x where b.user_id = me;
    if a is null then raise exception '生まれた年と月をえらんでください'; end if;
    if a < 13 then raise exception 'Duariは13歳から使えます'; end if;
    insert into agreements(user_id, ver) values (me, 1) on conflict (user_id) do update set ver = 1, at = now();
    return true;
  end $f$;
  revoke execute on function public.agree_terms(int, int) from public, anon;
  grant execute on function public.agree_terms(int, int) to authenticated;
  create or replace function public.my_status() returns json
  language sql stable security definer set search_path to 'public' as $f$
    select json_build_object('approved', public.is_approved(), 'admin', public.is_admin(), 'has_admin', exists(select 1 from admins),
      'terms', exists(select 1 from agreements where user_id = auth.uid() and ver >= 1),
      'birth', exists(select 1 from birthdays where user_id = auth.uid()))
  $f$;
  -- 同意していない人は、サーバーでも書けない
  select pg_get_functiondef('public._need_profile()'::regprocedure) into d;
  if strpos(d, 'agreements') = 0 then
    n := replace(d, 'return n;', 'if not exists(select 1 from agreements where user_id = auth.uid()) then
    raise exception ''Duariをとじて、もう一度ひらいてください'';
  end if;
  return n;');
    if n = d then raise exception '合わない所: _need_profile'; end if;
    execute n;
  end if;
  -- 使えない言葉を止める所。言葉の一覧は terms-3.sql で入れる
  if to_regprocedure('public._ng(text)') is null then
    create function public._ng(p text) returns boolean language sql immutable as 'select false';
  end if;
  create or replace function public._ng_guard() returns trigger
  language plpgsql security definer set search_path to 'public' as $f$
  declare c text; v text;
  begin
    if tg_table_name = 'diaries' and to_jsonb(new)->>'prev_id' is not null and tg_op = 'INSERT' then return new; end if;
    foreach c in array tg_argv loop
      v := to_jsonb(new)->>c;
      if tg_op = 'UPDATE' and v is not distinct from to_jsonb(old)->>c then continue; end if;
      if _ng(v) then raise exception '使えない言葉が入っています'; end if;
    end loop;
    return new;
  end $f$;
  revoke execute on function public._ng(text), public._ng_guard() from public, anon, authenticated;
  create or replace trigger ng before insert on public.pages for each row execute function public._ng_guard('body');
  create or replace trigger ng before insert on public.daily_posts for each row execute function public._ng_guard('body');
  create or replace trigger ng before insert on public.daily_comments for each row execute function public._ng_guard('body');
  create or replace trigger ng before insert on public.landmark_notes for each row execute function public._ng_guard('body');
  create or replace trigger ng before insert or update of name, bio on public.profiles for each row execute function public._ng_guard('name', 'bio');
  create or replace trigger ng before insert or update of gname on public.diaries for each row execute function public._ng_guard('gname');
end $x$;


-- Duari 法律まわりの直し 3/3：使えない言葉の一覧。止めるだけで、内容は残さず、だれにも知らせない（2026-12-24 ユーザー決定）
create or replace function public._ng(p text) returns boolean
language sql immutable set search_path to 'public' as $f$
  select regexp_replace(lower(normalize(coalesce(p, ''), NFKC)), '[\s・.。、,_*○◯/|-]', '', 'g') ~
    '(?<!必)死ね(?![なるばど])|殺すぞ|殺してやる|自殺しろ|首吊れ|援交|援助交際|パパ活|ママ活|裏垢|セフレ|児童ポルノ|児ポ|レイプ|(?<!だ)まんこ|(?<!ぱ)ちんこ(?!ま)|セックス|オナニー|(裸|下着|えっち|エッチ)な?の?(写真|画像|動画|自撮り)を?(送|見せ|ちょうだい|くれ|売)|(大麻|覚醒剤|コカイン)を?(売|買)|killyourself|fuckyou'
$f$;


-- Duari 通信の秘密の直し（2026-12-24 ユーザー決定「2つとも直す」）。画面の公開が済んでから入れる
do $x$
declare d text; n text;
begin
  -- 1 管理人は、ノートを読めない。読めるのは、通報に写した文と、その日記の写真だけ
  create or replace function public.admin_can(p_diary uuid) returns boolean
  language sql immutable set search_path to 'public' as $f$ select false $f$;
  create or replace function public.admin_can_photo(p_name text) returns boolean
  language sql stable security definer set search_path to 'public' as $f$
    select public.is_admin() and exists(select 1 from reports r
      join pages p on p.diary_id = r.diary_id and p.n = r.page_n
      left join hidden_pages h on h.page_id = p.id
      where not r.handled and p_name in (p.photo, h.photo))
  $f$;
  revoke execute on function public.admin_can_photo(text) from public, anon;
  grant execute on function public.admin_can_photo(text) to authenticated;
  alter policy duari_photos_select on storage.objects using (bucket_id = 'photos' and (
    (public.is_admin() and ((storage.foldername(name))[1] = 'avatars'
      or ((storage.foldername(name))[1] = 'pages' and public.admin_can_photo(name))))
    or ((storage.foldername(name))[1] = 'avatars' and public.can_see_photo_txt((storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'pages' and public.can_see_page_photo(name))
    or ((storage.foldername(name))[1] = 'daily' and public.can_see_daily_photo(name))));
  create or replace function public.admin_report_state() returns jsonb
  language plpgsql stable security definer set search_path to 'public' as $f$
  begin
    perform _need_admin();
    return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'closed', d.closed, 'hidden', coalesce(p.hidden, false),
        'photo', case when not r.handled then coalesce(p.photo, h.photo) end))
      from reports r join diaries d on d.id = r.diary_id
      left join pages p on p.diary_id = r.diary_id and p.n = r.page_n
      left join hidden_pages h on h.page_id = p.id), '[]'::jsonb);
  end $f$;
  -- 2 言葉の機械チェックへの同意。ver 2 = 規約とは別に、チェックを入れてもらった人
  create or replace function public.agree_words() returns boolean
  language plpgsql security definer set search_path to 'public' as $f$
  begin
    update agreements set ver = 2, at = now() where user_id = _me();
    if not found then raise exception '先に利用規約への同意が要ります'; end if;
    return true;
  end $f$;
  revoke execute on function public.agree_words() from public, anon;
  grant execute on function public.agree_words() to authenticated;
  create or replace function public.my_status() returns json
  language sql stable security definer set search_path to 'public' as $f$
    select json_build_object('approved', public.is_approved(), 'admin', public.is_admin(), 'has_admin', exists(select 1 from admins),
      'terms', exists(select 1 from agreements where user_id = auth.uid() and ver >= 1),
      'words', exists(select 1 from agreements where user_id = auth.uid() and ver >= 2),
      'birth', exists(select 1 from birthdays where user_id = auth.uid()))
  $f$;
  -- チェックを入れていない人は、サーバーでも書けない
  select pg_get_functiondef('public._need_profile()'::regprocedure) into d;
  if strpos(d, 'ver >= 2') = 0 then
    n := replace(d, 'from agreements where user_id = auth.uid())', 'from agreements where user_id = auth.uid() and ver >= 2)');
    if n = d then raise exception '合わない所: _need_profile'; end if;
    execute n;
  end if;
end $x$;


-- 写真の置き場所を Cloudflare にも（2026-12-24 準備。まだ本番に入れていない）
-- 見てよい人・置いてよい人の決まりは、いまの写真（storage.objects）と同じ関数で決める。前からある写真は Supabase に置いたままにする
-- _photo_cfg に行を入れて on_ を true にするまでは photo_put が null を返し、画面はこれまでどおり Supabase に置く

create table if not exists public._photo_cfg(one boolean primary key default true check (one), k text not null, on_ boolean not null default false, boxes int not null default 1, url text not null, since timestamptz not null default now());
create table if not exists public._photo_box(n int primary key, bytes bigint not null default 0);
create table if not exists public.photo_files(path text primary key, owner uuid not null, box int not null, size int not null, at timestamptz not null default now(), gc int not null default 0);
create index if not exists photo_files_owner on public.photo_files(owner, at);
alter table public._photo_cfg enable row level security; alter table public._photo_box enable row level security; alter table public.photo_files enable row level security;
revoke all on public._photo_cfg, public._photo_box, public.photo_files from public, anon, authenticated;

create or replace function public._photo_sig(p_text text) returns text
language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(convert_to(p_text, 'UTF8'), convert_to(k, 'UTF8'), 'sha256'), 'hex') from public._photo_cfg
$$;

create or replace function public._photo_get_ok(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and public._has_account() and coalesce(case split_part(p, '/', 1)
    when 'avatars' then public.is_admin() or public.can_see_photo_txt(split_part(p, '/', 2))
    when 'pages' then public.can_see_page_photo(p) or (public.is_admin() and public.admin_can_photo(p))
    when 'daily' then public.can_see_daily_photo(p) end, false)
$$;

-- 写真を置く前に呼ぶ。名前を決めて、5分だけ使える印を返す
create or replace function public.photo_put(p_dir text, p_size int, p_kind text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); f text[] := string_to_array(coalesce(p_dir, ''), '/'); c public._photo_cfg; b int; p text; e bigint := extract(epoch from now())::bigint + 300;
begin
  if me is null or not public._has_account() then raise exception '写真を送れませんでした'; end if;
  if not coalesce(case
    when f[1] in ('avatars', 'daily') and array_length(f, 1) = 2 then f[2] = me::text and public.is_approved() and p_kind is null
    when f[1] = 'pages' and array_length(f, 1) = 3 then f[3] = me::text and public.is_member_txt(f[2]) and (p_kind is null or p_kind in ('gicon', 'gicon-off')) end, false)
    then raise exception '写真を送れませんでした'; end if;
  select * into c from public._photo_cfg;
  if not found or not c.on_ then return null; end if;
  -- 保存先に Cloudflare を加えたポリシーになってから同意した人の写真だけを置く。まだの人は Supabase のまま（管理人は知っているのでよい）
  if not public.is_admin() and not exists(select 1 from public.agreements a where a.user_id = me and a.at >= c.since) then return null; end if;
  if coalesce(p_size, 0) not between 50 and 1200000 then raise exception '写真が大きすぎます'; end if;
  if (select count(*) from public.photo_files where owner = me and at > now() - interval '1 day') >= 100 then raise exception '今日はもう写真を送れません'; end if;
  -- いっぱい（450MB）になっていない、いちばん前の箱に入れる。全部いっぱいなら Supabase に置く
  select n into b from generate_series(1, c.boxes) n left join public._photo_box x using (n) where coalesce(x.bytes, 0) < 450000000 order by n limit 1;
  if b is null then return null; end if;
  p := p_dir || '/' || coalesce(p_kind || '-', '') || (extract(epoch from clock_timestamp()) * 1000)::bigint || '-' || encode(extensions.gen_random_bytes(5), 'hex') || '.c' || b || case when p_kind = 'gicon-off' then '.png' else '.jpg' end;
  insert into public.photo_files(path, owner, box, size) values (p, me, b, p_size);
  insert into public._photo_box as x values (b, p_size) on conflict (n) do update set bytes = x.bytes + excluded.bytes;
  return jsonb_build_object('path', p, 'q', '?e=' || e || '&n=' || p_size || '&s=' || public._photo_sig('put|' || p || '|' || p_size || '|' || e));
end $$;

-- 見てよい写真にだけ、6時間使える印を返す
create or replace function public.photo_links(p_paths text[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e bigint := extract(epoch from now())::bigint + 21600;
begin
  if coalesce(array_length(p_paths, 1), 0) > 200 then raise exception '一度に読める写真は200枚までです'; end if;
  return (select coalesce(jsonb_object_agg(p, '?e=' || e || '&s=' || public._photo_sig('get|' || p || '|' || e)), '{}')
    from (select distinct unnest(p_paths) p) x where public._photo_get_ok(p));
end $$;

-- グループの写真の一覧（メンバーだけ）
create or replace function public.photo_gicons(p_diary uuid) returns setof text
language sql stable security definer set search_path = '' as $$
  select path from public.photo_files where path like 'pages/' || p_diary || '/%' and split_part(path, '/', 4) like 'gicon-%' and gc = 0
    and public._has_account() and public.is_member(p_diary) and public.place_ok(p_diary)
$$;

-- 自分の手紙を消したとき、つけた写真も次の片づけで消す。送りそこねたグループの写真も一覧から外す
create or replace function public.photo_drop(p_path text) returns void
language sql security definer set search_path = '' as $$
  update public.photo_files set gc = 1 where path = p_path and owner = auth.uid() and gc = 0
    and ((path like 'daily/%' and not exists(select 1 from public.daily_posts d where d.photo = p_path)) or split_part(path, '/', 4) like 'gicon-%')
$$;

-- 使われなくなった写真を片づける（1日1回、_tidy から）。届かなかったときのために3日つづけて知らせてから、一覧からも消す
create or replace function public._photo_gc() returns int
language plpgsql security definer set search_path = '' as $$
declare c public._photo_cfg; l text[]; e bigint := extract(epoch from now())::bigint + 600;
begin
  select * into c from public._photo_cfg; if not found then return 0; end if;
  with d as (delete from public.photo_files where gc > 3 returning box, size), s as (select box, sum(size) z from d group by box)
    update public._photo_box x set bytes = greatest(0, x.bytes - s.z) from s where x.n = s.box;
  update public.photo_files o set gc = 1 where path in (select o.path from public.photo_files o
    where o.gc = 0 and o.at < now() - interval '7 days' and split_part(o.path, '/', 4) not like 'gicon-%'
      and not exists(select 1 from public.pages x where x.photo = o.path)
      and not exists(select 1 from public.hidden_pages x where x.photo = o.path)
      and not exists(select 1 from public.page_reactions x where x.photo = o.path)
      and not exists(select 1 from public.daily_reactions x where x.photo = o.path)
      and not exists(select 1 from public.daily_posts x where x.photo = o.path)
      and not exists(select 1 from public.profiles x where x.photo = o.path)
    order by o.at limit 150);
  with u as (update public.photo_files set gc = gc + 1 where path in (select path from public.photo_files where gc > 0 order by gc desc, at limit 200) returning path)
    select array_agg(path order by path) into l from u;
  if l is null then return 0; end if;
  perform net.http_post(url := c.url || 'p/sweep', body := jsonb_build_object('paths', to_jsonb(l), 'e', e::text, 's', public._photo_sig('gc|' || array_to_string(l, E'\n') || '|' || e)), headers := '{"Content-Type":"application/json"}'::jsonb);
  return array_length(l, 1);
end $$;

create or replace function public._tidy() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from push_daily where day < current_date - 7;
  delete from push_daily_k where day < current_date - 7;
  begin execute 'delete from cron.job_run_details where start_time < now() - interval ''2 days'''; exception when others then null; end;
  begin perform public._photo_gc(); exception when others then null; end;
end $$;

revoke all on function public._photo_sig(text), public._photo_get_ok(text), public._photo_gc(), public._tidy() from public, anon, authenticated;
revoke all on function public.photo_put(text, int, text), public.photo_links(text[]), public.photo_gicons(uuid), public.photo_drop(text) from public, anon;
grant execute on function public.photo_put(text, int, text), public.photo_links(text[]), public.photo_gicons(uuid), public.photo_drop(text) to authenticated;


-- 招待制をやめる（2026-12-24 ユーザー「もう招待制はやめていいよ」）
-- アカウントをつくって規約に同意した人は、合言葉がなくても使える。受けつけは管理人の画面で止められ、人数の上限でも自動で止まる
begin;
insert into app_settings(key, value) values ('signup', '{"open": true, "max": 300}') on conflict (key) do nothing;

create or replace function public.join_open() returns boolean
language plpgsql security definer set search_path = public as $f$
declare me uuid := _me(); s jsonb;
begin
  if is_approved() then return true; end if;
  if is_banned(me) then return false; end if;
  -- メールの確認が済んでいないアカウントと、同意の前の人は入れない
  if not exists(select 1 from auth.users where id = me and not coalesce(is_anonymous, false) and email_confirmed_at is not null) then return false; end if;
  if not exists(select 1 from agreements where user_id = me and ver >= 2) then return false; end if;
  perform pg_advisory_xact_lock(hashtext('duari_join_open'));
  select value into s from app_settings where key = 'signup';
  if not coalesce((s->>'open')::boolean, false) or (select count(*) from app_members) >= coalesce((s->>'max')::int, 300) then return false; end if;
  insert into app_members(user_id, via) values (me, 'open') on conflict do nothing;
  return true;
end $f$;
revoke execute on function public.join_open() from public, anon;
grant execute on function public.join_open() to authenticated;

-- 止める・受けつける。いっぱいのときに受けつけると、上限をいまの人数より300人上にする
create or replace function public.admin_set_signup(p_open boolean) returns void
language plpgsql security definer set search_path = public as $f$
declare n int; m int;
begin
  if not is_admin() then raise exception '管理人だけが使えます'; end if;
  select count(*) into n from app_members;
  select (value->>'max')::int into m from app_settings where key = 'signup';
  m := coalesce(m, 300);
  if p_open and n >= m then m := n + 300; end if;
  insert into app_settings(key, value) values ('signup', jsonb_build_object('open', p_open, 'max', m))
    on conflict (key) do update set value = excluded.value;
end $f$;
revoke execute on function public.admin_set_signup(boolean) from public, anon;
grant execute on function public.admin_set_signup(boolean) to authenticated;

-- 「招待制です」の言葉を直す
do $x$
declare r record;
begin
  for r in select pg_get_functiondef(oid) d from pg_proc where pronamespace = 'public'::regnamespace and prosrc like '%招待制です%' loop
    execute replace(replace(r.d, 'Duariは招待制です。もらったリンクか合言葉から始めてください', 'いまは新しい登録を止めています'),
      'Duariは招待制です。招待された人だけが使えます', 'いまは新しい登録を止めています');
  end loop;
end $x$;
commit;
select 'できました' as kekka;


-- さそうリンク（2026-12-24 ユーザー「お願い」）
-- 1人に1本。リンクから来た人が「友だちになる」を1回押すと友だちになる。作り直すと、前のリンクは使えなくなる
begin;
create table if not exists public.friend_links(
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique, at timestamptz not null default now());
alter table public.friend_links enable row level security;
revoke all on public.friend_links from public, anon, authenticated;

create or replace function public.my_friend_link(p_new boolean default false) returns text
language plpgsql security definer set search_path = public as $f$
declare me uuid := _me(); c text;
begin
  if not is_approved() then raise exception '参加してから使えます'; end if;
  if is_banned(me) then raise exception 'いまは使えません'; end if;
  if not p_new then select code into c from friend_links where user_id = me; if c is not null then return c; end if; end if;
  c := substr(translate(encode(extensions.gen_random_bytes(16), 'hex'), '01', 'xy'), 1, 16);
  insert into friend_links(user_id, code) values (me, c)
    on conflict (user_id) do update set code = case when p_new then excluded.code else friend_links.code end, at = now()
    returning code into c;
  return c;
end $f$;

-- リンクをひらいた人に見せるのは、ペンネームだけ。ログインの前でも見える
create or replace function public.friend_link_peek(p_code text) returns json
language sql stable security definer set search_path = public as $f$
  select json_build_object('name', p.name, 'me', l.user_id = auth.uid(),
    'friend', auth.uid() is not null and public._is_friend(auth.uid(), l.user_id))
  from friend_links l join profiles p on p.id = l.user_id
  where l.code = p_code and not public.is_banned(l.user_id)
$f$;

create or replace function public.friend_link_accept(p_code text) returns json
language plpgsql security definer set search_path = public as $f$
declare me uuid := _me(); o uuid; n text;
begin
  if not is_approved() then raise exception '参加してから使えます'; end if;
  select l.user_id, p.name into o, n from friend_links l join profiles p on p.id = l.user_id where l.code = p_code;
  if o is null or is_banned(o) or is_banned(me)
     or exists(select 1 from blocks b where (b.blocker = me and b.blocked = o) or (b.blocker = o and b.blocked = me)) then
    raise exception 'このリンクは、もう使えません'; end if;
  if o = me then raise exception '自分のリンクです'; end if;
  perform pg_advisory_xact_lock(hashtextextended(least(me, o)::text || greatest(me, o)::text, 0));
  if _is_friend(me, o) then return json_build_object('name', n); end if;
  -- リンクが広まったときの歯止め
  if (select count(*) from friend_events where to_user = o and kind = 'ok' and at > now() - interval '1 day') >= 30 then
    raise exception '今日はたくさんの人が友だちになりました。また明日どうぞ'; end if;
  insert into follows(follower, followee) values (me, o), (o, me) on conflict do nothing;
  delete from friend_declines where (owner = me and target = o) or (owner = o and target = me);
  insert into friend_events(from_user, to_user, kind) values (me, o, 'ok');
  return json_build_object('name', n);
end $f$;
revoke execute on function public.my_friend_link(boolean), public.friend_link_accept(text), public.friend_link_peek(text) from public, anon;
grant execute on function public.my_friend_link(boolean), public.friend_link_accept(text) to authenticated;
grant execute on function public.friend_link_peek(text) to anon, authenticated;
commit;
select 'できました' as kekka;

-- ===== 本番では、総点検のときに書きかえてある（下の直しは、この形に合わせてある）=====
create or replace function public.can_see_daily_photo(p_name text) returns boolean language plpgsql stable security definer set search_path = public as $$ declare f text[]:=string_to_array(coalesce(p_name,''),'/');x uuid;me uuid:=auth.uid();begin if array_length(f,1) is distinct from 3 or f[1]<>'daily' then return false;end if;if f[2]=me::text then return true;end if;select d.id into x from daily_posts d where d.photo=p_name limit 1;if x is not null then return _can_view_post(me,x);end if;return exists(select 1 from daily_reactions r where r.photo=p_name and _can_view_post(me,r.post_id) and not exists(select 1 from blocks b where (b.blocker=me and b.blocked=r.user_id) or (b.blocker=r.user_id and b.blocked=me)));end $$;
create or replace function public._orphan_photos(p_limit int default 50) returns setof text language sql security definer set search_path = public as $$ select o.name from storage.objects o where o.bucket_id='photos' and o.created_at < now() - interval '7 days' and split_part(o.name,'/',4) not like 'gicon-%' and not exists(select 1 from pages p where p.photo=o.name) and not exists(select 1 from hidden_pages h where h.photo=o.name) and not exists(select 1 from page_reactions r where r.photo=o.name) and not exists(select 1 from daily_reactions dr where dr.photo=o.name) and not exists(select 1 from daily_posts x where x.photo=o.name) and not exists(select 1 from profiles f where f.photo=o.name) order by o.created_at limit greatest(1,least(coalesce(p_limit,50),200)) $$;
revoke execute on function public._orphan_photos(int) from public, anon, authenticated;
-- ===== トラブルへの備え（2026-12-24 ユーザー「7つとも直す」「いまでてきたトラブル全部起こらないように」）=====
-- 今の関数の一部を書きかえる。合わない所が1つでもあれば、何も変えずに止まる。2回目の Run も「合わない所」で止まる（もう入っている）

do $x$
declare r record; d text; n text;
begin
  create schema if not exists duari_in;
  grant usage on schema duari_in to authenticated;

  -- 1：大人と18歳未満。どちらかの年齢がまだ分からないときは false
  create or replace function duari_in.mixed(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public as $f$
    select exists(select 1 from birthdays where user_id = a) and exists(select 1 from birthdays where user_id = b) and _adult(a) <> _adult(b)
  $f$;
  -- ノートの中に、大人と18歳未満の両方がいるか（いれば写真をつけられない）
  create or replace function public.photo_ok(p_diary uuid) returns boolean language sql stable security definer set search_path = public as $f$
    select public.is_member(p_diary) and not exists(select 1 from diary_members m where m.diary_id = p_diary and duari_in.mixed(auth.uid(), m.user_id))
  $f$;

  -- 2：闇バイトの募集・薬物の売り買い・脅し。ニュースや感想まで止めないように、さそう言い方と組になったものだけ
  create or replace function public._ng2(p text) returns boolean language sql immutable set search_path = public as $f$
    select regexp_replace(lower(normalize(coalesce(p, ''), NFKC)), '[\s・.。、,_*○◯/|!?-]', '', 'g') ~ (
      '(闇|裏|やみ|ヤミ)バイト.{0,12}(募集(中|します|しています|してます)|しませんか|やりませんか|紹介(します|できます)|稼げます|ありますよ)'
      || '|(受け子|出し子|かけ子|運び屋|たたき役|タタキ要員).{0,8}(募集(中|し)|しませんか|やりませんか|できる(人|方))'
      || '|ホワイト案件|即日即金|(高額|高収入|即金|裏)(案件|バイト).{0,10}(募集(中|し)|あります|紹介(します|できます)|しませんか|やりませんか|dm|連絡)'
      || '|(口座|キャッシュカード|携帯|スマホ)を?(買い取ります|買取ります|高く買います|売ってください|譲ってください|貸してくれる(人|方))|口座を?(売ります|買います)'
      || '|(大麻|マリファナ|ガンジャ|覚醒剤|覚せい剤|コカイン|mdma|lsd|シャブ|ガンコロ|脱法ハーブ).{0,8}(売ります|売る(よ|人|方)|買います|買える|譲り?ます|あります|あるよ|欲しい(人|方)|ほしい(人|方)|手に入ります|やりませんか|吸いませんか)'
      || '|(野菜|草|葉っぱ|ハッパ|アイス|氷|リキッド|ブロッコリー|🥦|🍁|大麻).{0,10}手押し(?!車|相撲|ポンプ|式|信号)|手押し(?!車|相撲|ポンプ|式|信号).{0,10}(野菜|草|葉っぱ|ハッパ|アイス|氷|リキッド|ブロッコリー|🥦|🍁|大麻)|ニコパケ'
      || '|(写真|画像|動画|裸)を?(ばらま|バラま|ばら撒|さら|晒)(くぞ|くよ|すぞ|すよ|かれたくな|されたくな)|裸を?(見せて|送って)|一緒に死(にませんか|のう|んでくれ)')
  $f$;
  -- 知らない人に見える所の連絡先（電話・メール・リンク・ほかのアプリへのさそい）
  create or replace function public._contact(p text) returns boolean language sql immutable set search_path = public as $f$
    select x ~ '(^|[^0-9])(0|\+?81)[5789]0[0-9]{8}([^0-9]|$)' or x ~ '[a-z0-9_%+]@[a-z0-9]' or x ~ 'https?:|www\.|line\.me|t\.me/|discord\.gg|lit\.link'
      or x ~ ('((?<!オン)ライン(?!ナップ|イン|ダンス|スト)|(?<![a-z])line(?![a-z])|カカオ(トーク)?|kakao|インスタ|instagram|(?<![a-z])insta|テレグラム|telegram|シグナル|(?<![a-z])signal|ディスコード|discord|スナチャ|snapchat|tiktok|ツイッター|twitter)'
        || '.{0,4}(id|教えて|おしえて|交換|追加|しよう|やってる\?|やってますか|やりませんか|登録して|来て|きて|で連絡|で話そう|で話しませんか|まで|[a-z0-9_.]{5,})')
      or x ~ '(連絡先|電話番号|住所|本名)を?(教えて|おしえて|交換)|@[a-z0-9_.]{4,}'
    from (select regexp_replace(lower(normalize(coalesce(p, ''), NFKC)), '[\s‐‑–−-]', '', 'g') x) z
  $f$;
  -- 知らない人に見える所での、仕事のさそい（2026-12-24 ユーザー「はいお願いします」）。自分のバイトの話は止めない
  create or replace function public._job(p text) returns boolean language sql immutable set search_path = public as $f$
    select regexp_replace(lower(normalize(coalesce(p, ''), NFKC)), '[\s・.。、,_*○◯/|!?-]', '', 'g') ~ (
      '(バイト|副業|副収入|仕事|求人|案件|在宅ワーク|お小遣い稼ぎ).{0,10}(募集(中|し(て(い)?ます|ます))|しませんか|やりませんか|紹介(します|できます|するよ)|興味(ありませんか|あります?か|ある(人|方)|ない(ですか|かな))|手伝って(くれる(人|方)|くれませんか|ほしい))'
      || '|(簡単|かんたん|楽|誰でも|だれでも|すぐ|スマホだけ)(に|で)?(稼げ(ます|る(よ|仕事|バイト|方法))|儲か(ります|る(よ|話|方法)))|(日給|日当|報酬|時給)[0-9一二三五十]+万|(即金|日払い|高収入).{0,6}(可|あり|です|保証|ok)')
  $f$;
  create or replace function public._safe_guard() returns trigger language plpgsql security definer set search_path = public as $f$
  declare c text; v text; o text; me uuid := auth.uid();
  begin
    if tg_table_name = 'diaries' and to_jsonb(new)->>'prev_id' is not null and tg_op = 'INSERT' then return new; end if;
    foreach c in array tg_argv loop
      v := to_jsonb(new)->>c; o := case when tg_op = 'UPDATE' then to_jsonb(old)->>c end;
      if v is null or v is not distinct from o then continue; end if;
      if _ng2(v) then raise exception using message = '使えない言葉が入っています', detail = case when v ~ '一緒に死' then '' else 'watch' end; end if;
      -- 7：運営に見える名前
      if c in ('name', 'gname') and me is not null and not is_admin()
         and regexp_replace(lower(normalize(v, NFKC)), '[\s・.。、,_*/|-]', '', 'g') ~ '管理人|管理者|運営|公式|事務局|duari|official|^admin' then
        raise exception 'この名前は使えません'; end if;
      -- 知らない人に見える所には、連絡先と仕事のさそいを書けない
      if tg_table_name = 'landmark_notes' or c = 'bio' or (tg_table_name = 'pages' and exists(select 1 from diaries where id = (to_jsonb(new)->>'diary_id')::uuid and mode = 'random')) then
        if _contact(v) then raise exception 'ここには、連絡先を書けません'; end if;
        if _job(v) then raise exception using message = 'ここには、仕事のさそいを書けません', detail = 'watch'; end if;
      end if;
    end loop;
    if tg_table_name = 'landmark_notes' and tg_op = 'INSERT' and not is_admin() then
      if (select count(*) from landmark_notes where author = new.author and at > now() - interval '1 day') >= 5 then raise exception 'みんなの日記は、1日5つまでです'; end if;
      if char_length(new.body) >= 10 and exists(select 1 from landmark_notes where author = new.author and body = new.body and at > now() - interval '7 days') then
        raise exception '同じ文は、くり返し置けません'; end if;
    end if;
    return new;
  end $f$;
  create trigger safe before insert on pages for each row execute function _safe_guard('body');
  create trigger safe before insert on daily_posts for each row execute function _safe_guard('body');
  create trigger safe before insert on daily_comments for each row execute function _safe_guard('body');
  create trigger safe before insert on landmark_notes for each row execute function _safe_guard('body');
  create trigger safe before insert or update of name, bio on profiles for each row execute function _safe_guard('name', 'bio');
  create trigger safe before insert or update of gname on diaries for each row execute function _safe_guard('gname');

  -- 注視（2026-12-24 ユーザー決定「注視＋通報で前後も読む」）：闇バイト・薬物などの文を止めた回数だけを数える。書いた文は残さない
  -- 押し直しで増えないように、10分に1回まで。30日で3回になったら、知らない人とつながれなくして、管理人に知らせる
  create table public.watch_hits(id bigint generated always as identity primary key, user_id uuid not null references auth.users(id) on delete cascade, at timestamptz not null default now());
  create index watch_hits_u on public.watch_hits(user_id, at);
  alter table public.watch_hits enable row level security;
  revoke all on public.watch_hits from public, anon, authenticated;
  create or replace function duari_in.watched(p uuid) returns boolean language sql stable security definer set search_path = public as $f$
    select (select count(*) from watch_hits where user_id = p and at > now() - interval '30 days') >= 3 and not exists(select 1 from admins where user_id = p)
  $f$;
  create or replace function public._hit(p uuid) returns void language plpgsql security definer set search_path = public as $f$
  begin
    if p is null or not duari_in.keep_on() or exists(select 1 from admins where user_id = p) then return; end if;
    perform pg_advisory_xact_lock(hashtext('hit' || p));
    if exists(select 1 from watch_hits where user_id = p and at > now() - interval '10 minutes') then return; end if;
    insert into watch_hits(user_id) values (p);
    if duari_in.watched(p) and not exists(select 1 from reports where author = p and kind = 'watch' and not handled) then
      insert into reports(reporter, author, reason, excerpt, kind) values (p, p, '闇バイト・薬物などの文を3回止めた', '知らない人とつながれないようにしました。書いた文は残っていません。', 'watch'); end if;
  end $f$;
  -- 書いて送るときの入口。止めた文の回数を数えるために、エラーを受けとめてから返す（エラーのままだと、数えた分も取り消されるため）
  create or replace function public.say(p_fn text, p_args jsonb) returns jsonb language plpgsql security definer set search_path = public as $f$
  declare a jsonb := coalesce(p_args, '{}'); r jsonb; m text; d text;
  begin
    begin
      case p_fn
        when 'write_page' then r := to_jsonb(write_page((a->>'p_diary')::uuid, a->>'p_body', a->>'p_weather', a->>'p_topic', a->>'p_photo', a->>'p_tz', a->>'p_cc', (a->>'p_as')::uuid, coalesce((a->>'p_offset')::int, 0)));
        when 'post_today' then perform post_today(a->>'p_body', a->>'p_photo', a->>'p_tz');
        when 'daily_comment' then perform daily_comment((a->>'p_post')::uuid, a->>'p_body');
        when 'write_landmark_note' then perform write_landmark_note((a->>'p_id')::uuid, a->>'p_body');
        when 'save_bio' then r := to_jsonb(save_bio(a->>'p_bio'));
        else raise exception '使えません';
      end case;
    exception when raise_exception then
      get stacked diagnostics m = message_text, d = pg_exception_detail;
      if d is distinct from 'watch' then raise; end if;
      perform _hit(auth.uid());
      return jsonb_build_object('error', m);
    end;
    return jsonb_build_object('ok', r);
  end $f$;
  create or replace function public.admin_unwatch(p_user uuid) returns void language plpgsql security definer set search_path = public as $f$
  begin
    perform _need_admin();
    delete from watch_hits where user_id = p_user;
    update reports set handled = true where author = p_user and kind = 'watch';
    perform _alog('unwatch', p_user, null, '知らない人とつながれるようにもどした');
  end $f$;

  -- ノートのページの通報には、前後4ページずつの文も届ける。通報した人が見られるページだけで、写真は入れない
  alter table public.reports add column if not exists context jsonb;
  create or replace function public._report_context() returns trigger language plpgsql security definer set search_path = public as $f$
  begin
    if new.diary_id is not null and new.page_n is not null and new.kind is null and duari_in.keep_on() then
      select jsonb_agg(jsonb_build_object('n', p.n, 'author', p.author, 'body', p.body) order by p.n) into new.context from pages p
        where p.diary_id = new.diary_id and p.n between new.page_n - 4 and new.page_n + 4 and p.n <> new.page_n and not p.hidden and (p.deliver_at <= now() or p.author = new.reporter);
    end if;
    return new;
  end $f$;
  create trigger ctx before insert on reports for each row execute function _report_context();

  -- 同意の画面が変わったので、一度だけ聞き直す
  create or replace function public.agree_watch() returns boolean language plpgsql security definer set search_path = public as $f$
  begin
    update agreements set ver = 3, at = now() where user_id = _me();
    if not found then raise exception '先に利用規約への同意が要ります'; end if;
    return true;
  end $f$;

  -- 知らない人とつながれるのは1日3回まで
  create or replace function public._random_cap() returns trigger language plpgsql security definer set search_path = public as $f$
  begin
    if duari_in.watched(new.user_id) and exists(select 1 from diaries where id = new.diary_id and mode = 'random' and prev_id is null) then raise exception 'いまは、知らない人とつながれません'; end if;
    if exists(select 1 from diaries where id = new.diary_id and mode = 'random' and not is_test) and not exists(select 1 from admins where user_id = new.user_id)
       and (select count(*) from diary_members m join diaries d on d.id = m.diary_id where m.user_id = new.user_id and d.mode = 'random' and d.prev_id is null and m.joined_at > now() - interval '1 day') >= 3
       and not exists(select 1 from diaries where id = new.diary_id and prev_id is not null) then
      raise exception '知らない人とつながれるのは、1日3回までです'; end if;
    return new;
  end $f$;
  create trigger cap before insert on diary_members for each row execute function _random_cap();

  -- 3：通報に関わる記録を1年残す（プライバシーポリシーの新しい版が始まる日から）
  create table public.kept(id bigint generated always as identity primary key, at timestamptz not null default now(), user_id uuid not null, kind text not null,
    ref uuid, diary_id uuid, n int, body text, photo text, mail text);
  create index kept_ref on public.kept(ref); create index kept_photo on public.kept(photo);
  create table public.ban_mails(user_id uuid primary key, hash text not null);
  alter table public.kept enable row level security; alter table public.ban_mails enable row level security;
  revoke all on public.kept, public.ban_mails from public, anon, authenticated;
  create or replace function duari_in.keep_on() returns boolean language sql stable as $f$ select now() >= timestamptz '2027-01-03 00:00+09' $f$;
  create or replace function duari_in.mail_hash(p text) returns text language sql immutable as $f$
    select encode(sha256(convert_to(case when m like '%@gmail.com' or m like '%@googlemail.com' then replace(regexp_replace(split_part(m, '@', 1), '\+.*$', ''), '.', '') || '@gmail.com'
      else regexp_replace(m, '\+[^@]*@', '@') end, 'UTF8')), 'hex') from (select lower(trim(p)) m) x
  $f$;
  create or replace function public._keep() returns trigger language plpgsql security definer set search_path = public as $f$
  declare o jsonb := to_jsonb(old);
  begin
    if duari_in.keep_on() then
      if tg_table_name = 'pages' then
        if (tg_op = 'DELETE' or (old.photo is not null and new.photo is null and not new.hidden)) and exists(select 1 from reports where diary_id = old.diary_id and page_n = old.n) then
          insert into kept(user_id, kind, diary_id, n, body, photo) values (old.author, 'page', old.diary_id, old.n, old.body, old.photo); end if;
      elsif exists(select 1 from reports where ref = (o->>'id')::uuid or lm_note = (o->>'id')::uuid) then
        insert into kept(user_id, kind, ref, body, photo) values (coalesce(o->>'author', o->>'user_id')::uuid, tg_table_name, (o->>'id')::uuid, o->>'body', o->>'photo');
      end if;
    end if;
    return case when tg_op = 'DELETE' then old else new end;
  end $f$;
  create trigger keep before delete or update of photo on pages for each row execute function _keep();
  create trigger keep before delete on daily_posts for each row execute function _keep();
  create trigger keep before delete on daily_comments for each row execute function _keep();
  create trigger keep before delete on landmark_notes for each row execute function _keep();
  create or replace function duari_in.keep_user(p uuid) returns void language plpgsql security definer set search_path = public as $f$
  declare m text := (select email from auth.users where id = p);
  begin
    if not duari_in.keep_on() or m is null then return; end if;
    if is_banned(p) then insert into ban_mails values (p, duari_in.mail_hash(m)) on conflict (user_id) do update set hash = excluded.hash; end if;
    if is_banned(p) or exists(select 1 from reports where author = p) then
      insert into kept(user_id, kind, body, photo, mail) select p, 'account', concat_ws(' @', name, handle), photo, m from profiles where id = p; end if;
  end $f$;
  revoke execute on function duari_in.keep_user(uuid) from public, anon, authenticated;
  -- 止められた人が、消したあとに同じメールで入り直せないように
  create or replace function public._ban_mail() returns trigger language plpgsql security definer set search_path = public as $f$
  declare m text := (select email from auth.users where id = new.user_id);
  begin
    if m is not null and exists(select 1 from ban_mails x where x.hash = duari_in.mail_hash(m) and is_banned(x.user_id)) then raise exception 'このアカウントでは使えません'; end if;
    return new;
  end $f$;
  create trigger ban_mail before insert on app_members for each row execute function _ban_mail();

  -- 4：人そのものを通報する。名前・紹介・アイコン（ノートからなら、グループの名前も）の写しをつける
  create or replace function public.report_person(p_user uuid, p_reason text, p_diary uuid default null) returns void language plpgsql security definer set search_path = public as $f$
  declare me uuid := _me(); p profiles; g text; i uuid;
  begin
    select * into p from profiles where id = p_user;
    if p.id is null or p_user = me then raise exception 'この人は通報できません'; end if;
    if exists(select 1 from reports where reporter = me and author = p_user and kind = 'person' and not handled) then return; end if;
    perform _report_ok(me);
    if p_diary is not null and is_member(p_diary) then select gname into g from diaries where id = p_diary and mode = 'group'; end if;
    insert into reports(reporter, author, reason, excerpt, kind) values (me, p_user, left(coalesce(p_reason, 'その他'), 60),
      concat_ws(E'\n', '名前：' || p.name, '紹介：' || p.bio, 'グループ：' || g), 'person') returning id into i;
    if p.photo is not null and duari_in.keep_on() then insert into kept(user_id, kind, ref, photo) values (p_user, 'person', i, p.photo); end if;
  end $f$;
  -- 名前・アイコン・紹介をまとめて消す（管理人）
  create or replace function public.admin_clear_person(p_user uuid) returns void language plpgsql security definer set search_path = public as $f$
  begin
    perform _need_admin();
    update profiles set name = '名前なし', photo = null, bio = null, updated_at = now() where id = p_user;
    update diary_members set nick = '名前なし' where user_id = p_user;
    update landmark_notes set author_name = '名前なし' where author = p_user;
    perform _alog('bio_clear', p_user, null, '名前・アイコン・紹介を消した');
  end $f$;

  -- 5：通報された手紙の写真とアイコンも、対応が終わるまで見られる（手紙の写真は、ポリシーの新しい版が始まる日から）
  create or replace function duari_in.rep_photo(r public.reports) returns text language sql stable security definer set search_path = public as $f$
    select case when r.kind = 'person' then coalesce((select photo from kept where ref = r.id and kind = 'person' limit 1), (select photo from profiles where id = r.author))
      when r.kind = 'letter' and duari_in.keep_on() then coalesce((select photo from daily_posts where id = r.ref), (select photo from kept where ref = r.ref and kind = 'daily_posts' limit 1))
      when r.diary_id is not null then coalesce((select coalesce(p.photo, h.photo) from pages p left join hidden_pages h on h.page_id = p.id where p.diary_id = r.diary_id and p.n = r.page_n),
        (select photo from kept where diary_id = r.diary_id and n = r.page_n and photo is not null limit 1)) end
  $f$;
  create or replace function public.admin_report_state() returns jsonb language plpgsql stable security definer set search_path = public as $f$
  begin
    perform _need_admin();
    return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'closed', coalesce(d.closed, false),
      'hidden', coalesce(p.hidden, x.hidden, false), 'photo', case when not r.handled then duari_in.rep_photo(r) end))
      from reports r left join diaries d on d.id = r.diary_id left join pages p on p.diary_id = r.diary_id and p.n = r.page_n
      left join daily_posts x on r.kind = 'letter' and x.id = r.ref), '[]'::jsonb);
  end $f$;
  create or replace function public.admin_can_photo(p_name text) returns boolean language sql stable security definer set search_path = public as $f$
    select public.is_admin() and exists(select 1 from reports r where not r.handled and duari_in.rep_photo(r) = p_name)
  $f$;

  -- 6：通報を管理人にメールでも知らせる。Vault に brevo_key を入れるまでは何もしない。続けて来たときは10分に1通、急ぐ理由はいつでも
  create or replace function public._report_mail() returns trigger language plpgsql security definer set search_path = public as $f$
  declare k text; t jsonb; u boolean := new.reason in ('命が心配', '18歳未満が心配');
  begin
    if not u and exists(select 1 from reports where id <> new.id and at > now() - interval '10 minutes') then return new; end if;
    execute 'select decrypted_secret from vault.decrypted_secrets where name = ''brevo_key'' limit 1' into k;
    select jsonb_agg(jsonb_build_object('email', a.email)) into t from admins m join auth.users a on a.id = m.user_id where a.email is not null;
    if k is null or t is null then return new; end if;
    perform net.http_post(url := 'https://api.brevo.com/v3/smtp/email', headers := jsonb_build_object('Content-Type', 'application/json', 'api-key', trim(k)),
      body := jsonb_build_object('sender', jsonb_build_object('name', 'Duari', 'email', 'duari.app@gmail.com'), 'to', t,
        'subject', case when u then '【急ぎ】' else '' end || 'Duariに通報が届きました',
        'textContent', '管理人の画面で確かめてください。' || E'\nhttps://app.duari.workers.dev/#admin-reports'));
    return new;
  exception when others then return new;
  end $f$;
  create trigger mail after insert on reports for each row execute function _report_mail();

  for r in select * from (values
    ('can_see_page_photo', 'p.photo = p_name and p.deliver_at', 'p.photo = p_name and not duari_in.mixed(auth.uid(), p.author) and p.deliver_at'),
    ('can_see_page_photo', 'and r.photo = p_name)', 'and r.photo = p_name and not duari_in.mixed(auth.uid(), r.user_id))'),
    ('can_see_daily_photo', 'return _can_view_post(me,x);', 'return _can_view_post(me,x) and not duari_in.mixed(me,(select author from daily_posts where id=x));'),
    ('can_see_daily_photo', 'where r.photo=p_name and', 'where r.photo=p_name and not duari_in.mixed(me,r.user_id) and'),
    ('write_page', '  if p_photo is not null and p_photo not like', '  if p_photo is not null and not photo_ok(d.id) then raise exception ''このノートでは、写真をつけられません''; end if;' || chr(10) || '  if p_photo is not null and p_photo not like'),
    -- 大人が18歳未満をさがせない・申しこめない（向こうから来たとき、同じノートにいるとき、リンクをもらったときは友だちになれる）
    ('find_handle', 'where p.handle = h and', 'where p.handle = h and not (duari_in.mixed(me, p.id) and _adult(me) and not _is_friend(me, p.id) and not exists(select 1 from follows w where w.follower = p.id and w.followee = me)) and'),
    ('friend_suggestions', 'and not public.is_banned(f.v)', 'and not public.is_banned(f.v) and not duari_in.mixed(auth.uid(), f.v)'),
    ('friend_request', '  back := exists(select 1 from follows where follower = p_user and followee = me);', '  back := exists(select 1 from follows where follower = p_user and followee = me);' || chr(10)
      || '  if not back and duari_in.mixed(me, p_user) and _adult(me) and not exists(select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id where a.user_id = me and b.user_id = p_user) then raise exception ''この人には送れません''; end if;'),
    ('ask_exchange', 'if is_banned(n.author) then', 'if is_banned(n.author) or not (_adult(n.author) or exists(select 1 from admins z where z.user_id = n.author)) then'),
    ('ask_exchange', '  select * into n from landmark_notes where id = p_note', '  if duari_in.watched(me) then raise exception ''いまは、知らない人とつながれません''; end if;' || chr(10) || '  select * into n from landmark_notes where id = p_note'),
    ('my_status', 'ver >= 2', 'ver >= 3'),
    ('_need_profile', 'ver >= 2', 'ver >= 3'),
    ('join_open', 'ver >= 2', 'ver >= 3'),
    ('report_landmark_note', 'left(n.body, 120)', 'n.body'),
    ('delete_my_account', '  for r in select d.id, d.mode', '  perform duari_in.keep_user(me);' || chr(10) || '  for r in select d.id, d.mode'),
    ('photo_drop', 'gc = 0', 'gc = 0 and not exists(select 1 from public.kept k where k.photo = p_path)'),
    ('_photo_gc', 'and not exists(select 1 from public.profiles x where x.photo = o.path)', 'and not exists(select 1 from public.profiles x where x.photo = o.path) and not exists(select 1 from public.kept x where x.photo = o.path)'),
    ('_orphan_photos', 'and not exists(select 1 from profiles f where f.photo=o.name)', 'and not exists(select 1 from profiles f where f.photo=o.name) and not exists(select 1 from kept k where k.photo=o.name)'),
    ('_photo_get_ok', 'when ''daily'' then public.can_see_daily_photo(p)', 'when ''daily'' then public.can_see_daily_photo(p) or (public.is_admin() and public.admin_can_photo(p))'),
    ('_tidy', 'delete from push_daily where', 'delete from kept where at < now() - interval ''1 year''; delete from watch_hits where at < now() - interval ''30 days''; update reports set context = null where context is not null and at < now() - interval ''1 year''; delete from push_daily where')
  ) v(f, a, b) loop
    select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.f;
    n := replace(d, r.a, r.b);
    if n = d then raise exception '合わない所: % %', r.f, r.a; end if;
    execute n;
  end loop;

  alter policy duari_photos_select on storage.objects using (bucket_id = 'photos' and (
    (public.is_admin() and ((storage.foldername(name))[1] = 'avatars'
      or ((storage.foldername(name))[1] in ('pages', 'daily') and public.admin_can_photo(name))))
    or ((storage.foldername(name))[1] = 'avatars' and public.can_see_photo_txt((storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'pages' and public.can_see_page_photo(name))
    or ((storage.foldername(name))[1] = 'daily' and public.can_see_daily_photo(name))));

  revoke execute on function public._ng2(text), public._contact(text), public._job(text), public._safe_guard(), public._random_cap(), public._keep(), public._ban_mail(), public._report_mail(), public._hit(uuid), public._report_context() from public, anon, authenticated;
  revoke execute on function duari_in.rep_photo(public.reports) from public, anon, authenticated;
  revoke execute on function public.photo_ok(uuid), public.report_person(uuid, text, uuid), public.admin_clear_person(uuid) from public, anon;
  revoke execute on function public.say(text, jsonb), public.agree_watch(), public.admin_unwatch(uuid) from public, anon;
  grant execute on function public.say(text, jsonb), public.agree_watch(), public.admin_unwatch(uuid) to authenticated;
  grant execute on function public.photo_ok(uuid), public.report_person(uuid, text, uuid), public.admin_clear_person(uuid) to authenticated;
  -- 場所を最初にひらいた人の番号は、だれにも見せない
  revoke select on public.landmarks from anon, authenticated;
  grant select (id, okey, name, lat, lng, radius_m, created_at) on public.landmarks to authenticated;
  insert into announcements(key, title, body, pushed) values ('2027-01-03-safety', '安心して使うための直し',
    '1月3日から、利用規約とプライバシーポリシーが変わります。知らない人とのノートなどで、仕事にさそうことを禁止します。闇バイトや薬物などの文を止めた回数を数え、くり返す人は知らない人とつながれなくします。ノートのページが通報されたときは、前後4ページずつの文も管理人が読みます。通報に関わる記録は、消したあとも1年残します。くわしくは、設定の「このアプリについて」から読めます。', false);
end $x$;
select 'できました' as kekka;
