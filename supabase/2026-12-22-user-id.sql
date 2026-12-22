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
