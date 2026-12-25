-- ===== 友だちとのノートを、人数を決めずに作って、あとから10人まで入れるようにする（2026-12-25 ユーザー決定）=====
-- 画面より先に流す。前の画面のままでも動く。今あるノートの上限は変えない（2人のノートに、あとから人は入らない）。2回流しても変わらない。
begin;
alter table public.diaries drop constraint if exists diaries_max_members_check;
alter table public.diaries add constraint diaries_max_members_check check ((max_members >= 1) and (max_members <= 10));

create or replace function public._gword(p_gname text) returns text
language sql immutable set search_path = public as $$
  select case when coalesce(p_gname, 'グループ') = 'グループ' then 'グループ' else 'グループ「' || p_gname || '」' end
$$;

create or replace function public._to_group() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from diary_members where diary_id = new.diary_id) > 2 then
    update diaries set mode = 'group', gname = 'グループ', gcolor = '#2f2f2f' where id = new.diary_id and mode = 'pair';
  end if;
  return null;
end $$;

create or replace function public._new_diary(p_mode text, p_by uuid, p_nick text, p_max int, p_delivery text, p_tz text, p_cc text, p_gname text, p_gcolor text, p_test boolean) returns diaries
language plpgsql security definer set search_path = public as $$
declare d diaries;
begin
  insert into diaries(code, mode, max_members, delivery, created_by, tz, cc, gname, gcolor, is_test)
  values (_gen_code(), p_mode, greatest(2, least(10, coalesce(p_max, 2))),
          case when p_mode = 'random' then 'slow' else coalesce(p_delivery, 'now') end,
          p_by, _valid_tz(p_tz), case when _valid_tz(p_tz) is null then null else left(p_cc, 2) end,
          case when p_mode = 'group' then coalesce(nullif(left(trim(p_gname), 16), ''), 'グループ') end,
          case when p_mode = 'group' then case when p_gcolor ~ '^#[0-9a-fA-F]{6}$' then p_gcolor else '#2f2f2f' end end,
          coalesce(p_test, false))
  returning * into d;
  insert into diary_members(diary_id, user_id, nick, pos) values (d.id, p_by, p_nick, 0);
  return d;
end $$;

create or replace function public.create_diary(p_mode text, p_delivery text default 'now', p_max int default 2, p_gname text default NULL, p_gcolor text default NULL, p_tz text default NULL, p_cc text default NULL) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); d diaries;
begin
  perform _need_approved();
  if p_mode not in ('pair', 'group') then raise exception 'モードが正しくありません'; end if;
  if not is_admin() and (select count(*) from diaries where created_by = me and mode in ('pair','group') and vol = 1
      and created_at > now() - interval '1 day') >= 10 then
    raise exception '今日はたくさんノートをつくりました。また明日どうぞ'; end if;
  d := _new_diary(p_mode, me, nick, p_max, p_delivery, p_tz, p_cc, p_gname, p_gcolor, false);
  return json_build_object('id', d.id, 'code', d.code);
end $$;

create or replace function public.join_diary(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); d diaries; cnt int; c text; inv app_invites;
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
  -- 月が変わっていたら、いまの月のノートに入る（前の月のページは見せない）
  while d.next_id is not null loop
    select * into d from diaries where id = d.next_id for update;
  end loop;
  if exists(select 1 from diary_members where diary_id = d.id and user_id = me) then
    return json_build_object('id', d.id, 'code', d.code);
  end if;
  if d.closed then raise exception 'このノートは終わっています'; end if;
  select count(*) into cnt from diary_members where diary_id = d.id;
  if cnt >= d.max_members then raise exception 'このノートはもう全員そろっています'; end if;
  insert into diary_members(diary_id, user_id, nick, pos)
  values (d.id, me, nick, (select coalesce(max(pos), -1) + 1 from diary_members where diary_id = d.id));
  insert into app_members(user_id, via) values (me, 'diary:' || d.code) on conflict do nothing;
  return json_build_object('id', d.id, 'code', d.code);
end $$;

create or replace function public.answer_diary_invite(p_id uuid, p_ok boolean) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); i diary_invites; d diaries; cnt int;
begin
  select * into i from diary_invites where id = p_id and to_user = me and status = 'wait' for update;
  if not found then raise exception 'この招待はもうありません'; end if;
  if not coalesce(p_ok, false) then update diary_invites set status = 'no', answered_at = now() where id = i.id; return json_build_object('ok', false); end if;
  select * into d from diaries where id = i.diary_id for update;
  -- 月が変わっていたら、いまの月のノートに入る（前の月のページは見せない）
  while d.next_id is not null loop
    select * into d from diaries where id = d.next_id for update;
  end loop;
  if not found or d.closed then update diary_invites set status = 'gone' where id = i.id; raise exception 'このノートは終わっています'; end if;
  if exists(select 1 from diary_members where diary_id = d.id and user_id = me) then
    update diary_invites set status = 'ok', answered_at = now() where id = i.id; return json_build_object('id', d.id, 'code', d.code); end if;
  select count(*) into cnt from diary_members where diary_id = d.id;
  if cnt >= d.max_members then update diary_invites set status = 'gone' where id = i.id; raise exception 'このノートはもう全員そろっています'; end if;
  insert into diary_members(diary_id, user_id, nick, pos) values (d.id, me, nick, (select coalesce(max(pos), -1) + 1 from diary_members where diary_id = d.id));
  insert into app_members(user_id, via) values (me, 'invite-diary:' || d.code) on conflict do nothing;
  update diary_invites set status = 'ok', answered_at = now() where id = i.id;
  return json_build_object('id', d.id, 'code', d.code);
end $$;

create or replace function public.invite_to_diary(p_diary uuid, p_user uuid) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); d diaries; cnt int; gn text;
begin
  perform _need_approved();
  select * into d from diaries where id = p_diary;
  if not found or not exists(select 1 from diary_members where diary_id = d.id and user_id = me) then raise exception 'このノートは見つかりませんでした'; end if;
  if d.mode not in ('pair', 'group') then raise exception 'このノートには招待できません'; end if;
  if d.closed then raise exception 'このノートは終わっています'; end if;
  select count(*) into cnt from diary_members where diary_id = d.id;
  if cnt + (select count(*) from diary_invites where diary_id = d.id and status = 'wait') >= d.max_members then raise exception 'このノートはもう席がいっぱいです'; end if;
  if exists(select 1 from diary_members where diary_id = d.id and user_id = p_user) then raise exception 'この人はもうこのノートにいます'; end if;
  if not (exists(select 1 from follows where follower = me and followee = p_user) and exists(select 1 from follows where follower = p_user and followee = me)) then
    raise exception '友だちだけ招待できます'; end if;
  if exists(select 1 from blocks b where (b.blocker = me and b.blocked = p_user) or (b.blocker = p_user and b.blocked = me)) or is_banned(p_user) then
    raise exception 'この人は招待できません'; end if;
  if exists(select 1 from diary_invites where diary_id = d.id and to_user = p_user and status = 'wait') then raise exception 'もう招待しています'; end if;
  if (select count(*) from diary_invites where from_user = me and at > now() - interval '1 day') >= 20 then raise exception '今日はたくさん招待しました。また明日どうぞ'; end if;
  insert into diary_invites(diary_id, from_user, to_user) values (d.id, me, p_user);
  gn := case when d.mode = 'group' then _gword(d.gname) || 'の' else '' end;
  if not d.is_test then
    insert into notices(url, user_id, kind, body) values ('#asks', p_user, 'invite', nick || 'さんから、' || gn || '交換日記ノートに招待が届きました');
  end if;
  return json_build_object('ok', true);
end $$;

create or replace function public.nudge(p_diary uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); d diaries; last pages; today date; holder uuid; nm text; t text;
begin
  select * into d from diaries where id = p_diary;
  if not found or not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  if d.closed then raise exception 'このノートは終わっています'; end if;
  select * into last from pages where diary_id = d.id order by n desc limit 1;
  if last.id is null or last.deliver_at > now() then raise exception 'いまは知らせられません'; end if;
  today := _today(d, 0);
  holder := _holder(d, last, today);
  if holder is null or holder = me then raise exception 'いまはあなたの番です'; end if;
  if d.mode not in ('pair', 'group') and exists(select 1 from pages where diary_id = d.id and author = holder and date = today) then
    raise exception 'その人は今日もう書きました'; end if;
  insert into nudges(diary_id, from_user, day) values (d.id, me, today) on conflict do nothing;
  if not found then raise exception '今日はもう知らせました。また明日どうぞ'; end if;
  nm := coalesce((select name from profiles where id = me), 'だれか');
  t := case when d.mode = 'group' then _gword(d.gname) else nm || ' さんとのノート' end;
  insert into notices(url, user_id, kind, body) values ('#d-' || d.code, holder, 'nudge', t || 'で、あなたの番です。' || nm || ' さんが日記を待っています。');
end $$;

create or replace function public.set_diary_tz(p_diary uuid, p_tz text, p_cc text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); d diaries; nm text;
begin
  if not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  if p_tz is not null and _valid_tz(p_tz) is null then raise exception 'その国・都市は選べません'; end if;
  select * into d from diaries where id = p_diary for update;
  update diaries set tz = p_tz, cc = p_cc where id = p_diary;
  perform _redate_pages(p_diary);
  if not d.is_test and d.tz is distinct from p_tz then
    nm := coalesce((select name from profiles where id = me), 'だれか');
    insert into notices(user_id, kind, body)
      select m.user_id, 'info',
        nm || ' さんが、' || case when d.mode = 'group' then _gword(d.gname) else 'ノート' end
        || 'の日付の基準を変えました。ページの日付が変わることがあります。'
      from diary_members m where m.diary_id = p_diary and m.user_id <> me;
  end if;
end $$;

drop trigger if exists to_group on public.diary_members;
create trigger to_group after insert on public.diary_members for each row execute function public._to_group();

revoke execute on function public._gword(text), public._to_group(), public._new_diary(text, uuid, text, int, text, text, text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.create_diary(text, text, int, text, text, text, text), public.join_diary(text), public.answer_diary_invite(uuid, boolean), public.invite_to_diary(uuid, uuid), public.nudge(uuid), public.set_diary_tz(uuid, text, text) from public, anon;
grant execute on function public.create_diary(text, text, int, text, text, text, text), public.join_diary(text), public.answer_diary_invite(uuid, boolean), public.invite_to_diary(uuid, uuid), public.nudge(uuid), public.set_diary_tz(uuid, text, text) to authenticated;
commit;
