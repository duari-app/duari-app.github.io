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
