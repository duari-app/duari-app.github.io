-- ===== 点検76〜78・86（2026-12-27 ユーザー「全部」「いれるー」）=====
-- 76：管理人の一覧は、名前の横の盾の印に使うので、アカウントのある人ならだれでも読める形に戻す（12/26の71番を取り消す）
create or replace function public.admin_ids() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(user_id), '{}') from admins
$$;
revoke execute on function public.admin_ids() from public, anon;
grant execute on function public.admin_ids() to authenticated;

-- 77：リンク（合言葉）でだれかがノートに入ったら、ほかのメンバーに知らせる（「このノートに招待」のリンクを送る道は残す）
CREATE OR REPLACE FUNCTION public.join_diary(p_code text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := _me(); nick text := _need_profile(); d diaries; cnt int; c text; inv app_invites; msg text;
begin
  c := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  if (select count(*) from join_fails where user_id = me and at > now() - interval '1 hour') >= 10 then
    raise exception '合言葉を何度もまちがえたので、1時間ほど待ってからもう一度どうぞ'; end if;
  select * into d from diaries where code = c for update;
  if not found or (d.mode = 'random' and not exists(select 1 from diary_members where diary_id = d.id and user_id = me)) then
    -- 招待の合言葉かどうか
    select * into inv from app_invites where code = c and uses_left > 0 for update;
    if found and is_approved() then return json_build_object('invite', true); end if;
    if found then
      update app_invites set uses_left = uses_left - 1 where code = c;
      insert into app_members(user_id, via) values (me, 'invite:' || c) on conflict do nothing;
      return json_build_object('invite', true);
    end if;
    insert into join_fails(user_id) values (me);
    return json_build_object('error', 'その合言葉のノートは見つかりませんでした');
  end if;
  if exists(select 1 from diary_members where diary_id = d.id and user_id = me) then
    return json_build_object('id', d.id, 'code', d.code);
  end if;
  while d.next_id is not null loop
    select * into d from diaries where id = d.next_id for update;
  end loop;
  if exists(select 1 from diary_members where diary_id = d.id and user_id = me) then
    return json_build_object('id', d.id, 'code', d.code);
  end if;
  if d.closed then raise exception 'このノートは終わっています'; end if;
  if exists(select 1 from diary_members m join blocks b on (b.blocker = m.user_id and b.blocked = me) or (b.blocker = me and b.blocked = m.user_id) where m.diary_id = d.id) then
    raise exception 'このノートには入れません'; end if;
  if exists(with recursive v as (select id, prev_id, left_members from diaries where id = d.id
      union all select x.id, x.prev_id, x.left_members from diaries x join v on x.id = v.prev_id)
    select 1 from v, jsonb_array_elements(coalesce(v.left_members, '[]'::jsonb)) l where l->>'id' = me::text) then
    raise exception '前に抜けたノートです。入り直すときは、メンバーに招待してもらってください'; end if;
  select count(*) into cnt from diary_members where diary_id = d.id;
  if cnt >= d.max_members then raise exception 'このノートはもう全員そろっています'; end if;
  insert into diary_members(diary_id, user_id, nick, pos)
  values (d.id, me, nick, (select coalesce(max(pos), -1) + 1 from diary_members where diary_id = d.id));
  insert into app_members(user_id, via) values (me, 'diary:' || d.code) on conflict do nothing;
  if not d.is_test then
    msg := nick || 'さんが、' || case when d.mode = 'group' then _gword(d.gname) || 'の' else '' end || 'ノートに入りました';
    insert into notices(url, user_id, kind, body)
      select '#d-' || d.code, m.user_id, 'info', msg
      from diary_members m where m.diary_id = d.id and m.user_id <> me;
  end if;
  return json_build_object('id', d.id, 'code', d.code);
end $function$;

-- 78：ペンネームを保存できなかったときは、理由を管理人の記録に残し、画面にその理由を返す
drop function public.save_profile(text, text, text, text);
create function public.save_profile(p_name text, p_photo text, p_tz text, p_cc text) returns json
language plpgsql security definer set search_path = public as $function$
declare me uuid := _me(); n text := left(trim(coalesce(p_name, '')), 16); v_tz text := _valid_tz(p_tz); m text;
begin
  begin
    if is_banned(me) and not is_admin() then raise exception '管理人によって利用が止められています。いまは変えられません'; end if;
    if n = '' then raise exception 'ペンネームを書いてください'; end if;
    if p_photo is not null and p_photo not like 'avatars/' || me || '/%' then raise exception '写真の場所が正しくありません'; end if;
    insert into profiles(id, name, photo, tz, cc) values (me, n, p_photo, v_tz, left(p_cc, 2))
    on conflict (id) do update set name = excluded.name, photo = excluded.photo,
      tz = coalesce(excluded.tz, profiles.tz), cc = excluded.cc, updated_at = now();
    update diary_members set nick = n where user_id = me;
    update landmark_notes set author_name = n where author = me and author_name is distinct from n;
  exception when raise_exception then
    get stacked diagnostics m = message_text;
    perform _alog('name_refused', me, null, m);
    return json_build_object('error', m);
  end;
  return json_build_object('ok', true);
end $function$;
revoke execute on function public.save_profile(text, text, text, text) from public, anon;
grant execute on function public.save_profile(text, text, text, text) to authenticated;

-- 86：日記を届けたあと、次の番の人をサーバーから返す（画面の「○○さんに渡しました」の名前を、サーバーと同じにする）
create or replace function public.note_holder(p_diary uuid) returns uuid
language plpgsql stable security definer set search_path = public as $function$
declare d diaries; last pages;
begin
  select * into d from diaries where id = p_diary;
  if not found or not is_member(d.id) then return null; end if;
  select * into last from pages where diary_id = d.id order by n desc limit 1;
  if last.id is null then return null; end if;
  return _holder(d, last, _today(d, 0));
end $function$;
revoke execute on function public.note_holder(uuid) from public, anon;
grant execute on function public.note_holder(uuid) to authenticated;
