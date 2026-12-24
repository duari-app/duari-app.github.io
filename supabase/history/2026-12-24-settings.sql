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
