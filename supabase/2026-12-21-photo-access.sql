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
