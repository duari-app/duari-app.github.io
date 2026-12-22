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

insert into announcements(key,title,body) values('2026-12-22-selfie','デイリーレターに、自撮りで返せるようになりました','手紙の下のカメラを押すと、その場で自撮りしてリアクションできます。見られるのは、その手紙を読める人だけです。ホームの手紙は、押すまで封のまま。読んだものには「開封済み」と出ます。') on conflict (key) do nothing;

notify pgrst, 'reload schema';
commit;
