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
