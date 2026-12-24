-- 友だちのプロフィール（2026-12-23）
-- 友だちには、同じノートがなくても、写真とひとこと紹介が見える。
-- 友だちの手紙は、いままでどおり「ひらいて読める」ものだけを、あとからも読める（friend_letters）。
-- 表やデータの変更はない（関数だけ）。
begin;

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

notify pgrst, 'reload schema';
commit;
