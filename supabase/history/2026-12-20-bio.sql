-- ひとこと紹介（Bio）（2026-12-20）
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
