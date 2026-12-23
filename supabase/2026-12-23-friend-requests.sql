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

-- お知らせ。画面の公開のあとに入れる（この1行だけ別に実行する）
-- insert into announcements(key,title,body,at,pushed) values ('2026-12-23-friend-requests','フォローが「フレンドリクエスト」になりました','プロフィールの「友だち」からリクエストを送り、相手が「友だちになる」を押すと友だちです。今までの友だちは、そのままです。',now(),false) on conflict (key) do nothing;
