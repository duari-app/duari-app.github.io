-- ===== みんなの日記の上限をサーバーでも・場所の検索に印（2026-12-26 点検56・62、ユーザー「全部」）=====
-- 56：画面だけだった「24時間で5つまで」をサーバーでも止める。文字数も画面と同じ200字に
CREATE OR REPLACE FUNCTION public.write_landmark_note(p_id uuid, p_body text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := _me(); nm text := _need_profile(); b text := left(trim(coalesce(p_body, '')), 200); tz text; today date;
begin
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
  if is_banned(me) then raise exception '管理人によって利用が止められています'; end if;
  if b = '' then raise exception 'なにか書いてから置きましょう'; end if;
  if not exists(select 1 from landmark_presence where landmark_id = p_id and user_id = me and until > now()) then
    raise exception 'この場所の近くでだけ書けます'; end if;
  select coalesce(p.tz, 'Asia/Tokyo') into tz from profiles p where p.id = me;
  begin today := (now() at time zone tz)::date; exception when others then today := (now() at time zone 'Asia/Tokyo')::date; end;
  if exists(select 1 from landmark_notes where landmark_id = p_id and author = me and day = today) then
    raise exception 'この場所には今日もう書きました。また明日どうぞ'; end if;
  if not is_admin() and (select count(*) from landmark_notes where author = me and at > now() - interval '24 hours') >= 5 then
    raise exception '1日に書けるのは5つまでです。また明日どうぞ'; end if;
  insert into landmark_notes(landmark_id, author, author_name, body, day) values (p_id, me, nm, b, today);
end $function$;

-- 62：場所の検索（worker の /geo）は、アカウントのある人に10分だけ使える印を出して、それがあるときだけ答える
create or replace function public.geo_pass() returns text
language plpgsql stable security definer set search_path = '' as $$
declare e bigint := extract(epoch from now())::bigint + 600;
begin
  if auth.uid() is null or not public._has_account() then raise exception '検索できませんでした'; end if;
  return '&e=' || e || '&s=' || public._photo_sig('geo|' || e);
end $$;
revoke execute on function public.geo_pass() from public, anon;
grant execute on function public.geo_pass() to authenticated;

-- 65：写真を送れなかったときは、出した名前を取り消して、1日の枚数と箱の使用量から引く（出してから10分以内・自分の写真だけ）
create or replace function public.photo_fail(p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare f public.photo_files;
begin
  delete from public.photo_files where path = p_path and owner = auth.uid() and gc = 0 and at > now() - interval '10 minutes' returning * into f;
  if found then update public._photo_box set bytes = greatest(0, bytes - f.size) where n = f.box; end if;
end $$;
revoke execute on function public.photo_fail(text) from public, anon;
grant execute on function public.photo_fail(text) to authenticated;
