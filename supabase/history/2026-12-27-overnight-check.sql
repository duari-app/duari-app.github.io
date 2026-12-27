-- ===== 夜通し点検（12/27）の直し（ユーザー「全部やろう」「いれる」）=====

-- N11：友だちリンクから友だちになるときも、大人と18歳未満を分ける（IDで送るリクエストと同じ）
CREATE OR REPLACE FUNCTION public.friend_link_accept(p_code text)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
  if duari_in.apart(me, o) then raise exception 'このリンクは使えません'; end if;
  if exists(select 1 from friend_events where kind = 'ok' and ((from_user = me and to_user = o) or (from_user = o and to_user = me)))
     or exists(select 1 from friend_declines where owner = o and target = me) then
    raise exception 'このリンクは使えません。IDでさがして、リクエストを送ってください'; end if;
  -- リンクが広まったときの歯止め
  if (select count(*) from friend_events where to_user = o and kind = 'ok' and at > now() - interval '1 day') >= 30 then
    raise exception '今日はたくさんの人が友だちになりました。また明日どうぞ'; end if;
  insert into follows(follower, followee) values (me, o), (o, me) on conflict do nothing;
  delete from friend_declines where (owner = me and target = o) or (owner = o and target = me);
  insert into friend_events(from_user, to_user, kind) values (me, o, 'ok');
  return json_build_object('name', n);
end $function$;

-- N11：ノートの合言葉で入るときも、知らない大人と18歳未満が同じノートにならないようにする
create or replace function public._mixed_note(p_diary uuid, p_user uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists(select 1 from diary_members m where m.diary_id = p_diary and m.user_id <> p_user and duari_in.apart(p_user, m.user_id))
$$;
revoke execute on function public._mixed_note(uuid, uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.join_diary(p_code text)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare me uuid := _me(); nick text := _need_profile(); d diaries; cnt int; c text; inv app_invites; msg text;
begin
  c := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  if (select count(*) from join_fails where user_id = me and at > now() - interval '1 hour') >= 10 then
    raise exception '合言葉を何度もまちがえたので、1時間ほど待ってからもう一度どうぞ'; end if;
  select * into d from diaries where code = c for update;
  if not found or (d.mode = 'random' and not exists(select 1 from diary_members where diary_id = d.id and user_id = me)) then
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
  if exists(select 1 from diary_members m join blocks b on (b.blocker = m.user_id and b.blocked = me) or (b.blocker = me and b.blocked = m.user_id) where m.diary_id = d.id)
     or _mixed_note(d.id, me) then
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

-- N4：招待は7日で切れる。席にも数えない。ノートのメンバーならだれでも取り消せる。抜けた人の招待は片づける
-- N11：招待で入るときも、知らない大人と18歳未満が同じノートにならないようにする
CREATE OR REPLACE FUNCTION public.invite_to_diary(p_diary uuid, p_user uuid)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare me uuid := _me(); nick text := _need_profile(); d diaries; cnt int; gn text;
begin
  perform _need_approved();
  select * into d from diaries where id = p_diary;
  if not found or not exists(select 1 from diary_members where diary_id = d.id and user_id = me) then raise exception 'このノートは見つかりませんでした'; end if;
  if d.mode not in ('pair', 'group') then raise exception 'このノートには招待できません'; end if;
  if d.closed then raise exception 'このノートは終わっています'; end if;
  select count(*) into cnt from diary_members where diary_id = d.id;
  if cnt + (select count(*) from diary_invites where diary_id = d.id and status = 'wait' and at > now() - interval '7 days') >= d.max_members then raise exception 'このノートはもう席がいっぱいです'; end if;
  if exists(select 1 from diary_members where diary_id = d.id and user_id = p_user) then raise exception 'この人はもうこのノートにいます'; end if;
  if not (exists(select 1 from follows where follower = me and followee = p_user) and exists(select 1 from follows where follower = p_user and followee = me)) then
    raise exception '友だちだけ招待できます'; end if;
  if exists(select 1 from blocks b where (b.blocker = me and b.blocked = p_user) or (b.blocker = p_user and b.blocked = me)) or is_banned(p_user)
     or _mixed_note(d.id, p_user) then
    raise exception 'この人は招待できません'; end if;
  -- 7日たって切れた招待は、ここで片づけてから招待し直せるようにする
  update diary_invites set status = 'gone', answered_at = now() where diary_id = d.id and to_user = p_user and status = 'wait' and at <= now() - interval '7 days';
  if exists(select 1 from diary_invites where diary_id = d.id and to_user = p_user and status = 'wait') then raise exception 'もう招待しています'; end if;
  if (select count(*) from diary_invites where from_user = me and at > now() - interval '1 day') >= 20 then raise exception '今日はたくさん招待しました。また明日どうぞ'; end if;
  insert into diary_invites(diary_id, from_user, to_user) values (d.id, me, p_user);
  gn := case when d.mode = 'group' then _gword(d.gname) || 'の' else '' end;
  if not d.is_test then
    insert into notices(url, user_id, kind, body) values ('#asks', p_user, 'invite', nick || 'さんから、' || gn || '交換日記ノートに招待が届きました');
  end if;
  return json_build_object('ok', true);
end $function$;

-- 断るとき・入れないときは、招待を片づけてから理由を返す（前は理由を出すと片づけも取り消されていた）
CREATE OR REPLACE FUNCTION public.answer_diary_invite(p_id uuid, p_ok boolean)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare me uuid := _me(); nick text := _need_profile(); i diary_invites; d diaries; cnt int;
begin
  select * into i from diary_invites where id = p_id and to_user = me and status = 'wait' for update;
  if not found then raise exception 'この招待はもうありません'; end if;
  if i.at <= now() - interval '7 days' then
    update diary_invites set status = 'gone', answered_at = now() where id = i.id;
    return json_build_object('error', 'この招待は期限が切れました。もう一度招待してもらってください'); end if;
  if not coalesce(p_ok, false) then update diary_invites set status = 'no', answered_at = now() where id = i.id; return json_build_object('ok', false); end if;
  select * into d from diaries where id = i.diary_id for update;
  while d.next_id is not null loop
    select * into d from diaries where id = d.next_id for update;
  end loop;
  if not found or d.closed then
    update diary_invites set status = 'gone', answered_at = now() where id = i.id;
    return json_build_object('error', 'このノートは終わっています'); end if;
  if exists(select 1 from diary_members where diary_id = d.id and user_id = me) then
    update diary_invites set status = 'ok', answered_at = now() where id = i.id; return json_build_object('id', d.id, 'code', d.code); end if;
  select count(*) into cnt from diary_members where diary_id = d.id;
  if exists(select 1 from diary_members m join blocks b on (b.blocker = m.user_id and b.blocked = me) or (b.blocker = me and b.blocked = m.user_id) where m.diary_id = d.id)
     or _mixed_note(d.id, me) then
    update diary_invites set status = 'gone', answered_at = now() where id = i.id;
    return json_build_object('error', 'このノートには入れません'); end if;
  if cnt >= d.max_members then
    update diary_invites set status = 'gone', answered_at = now() where id = i.id;
    return json_build_object('error', 'このノートはもう全員そろっています'); end if;
  insert into diary_members(diary_id, user_id, nick, pos) values (d.id, me, nick, (select coalesce(max(pos), -1) + 1 from diary_members where diary_id = d.id));
  insert into app_members(user_id, via) values (me, 'invite-diary:' || d.code) on conflict do nothing;
  update diary_invites set status = 'ok', answered_at = now() where id = i.id;
  return json_build_object('id', d.id, 'code', d.code);
end $function$;

CREATE OR REPLACE FUNCTION public.cancel_diary_invite(p_diary uuid, p_user uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare me uuid := _me();
begin
  update diary_invites set status = 'gone', answered_at = now()
  where diary_id = p_diary and to_user = p_user and status = 'wait'
    and (from_user = me or exists(select 1 from diary_members m where m.diary_id = p_diary and m.user_id = me));
  if not found then raise exception 'この招待は取り消せませんでした'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.my_diary_invites()
 RETURNS TABLE(id uuid, from_name text, gname text, mode text, members text[], at timestamp with time zone)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select i.id, coalesce(p.name, 'だれか'), d.gname, d.mode,
    (select array_agg(coalesce(pm.name, m.nick) order by m.pos) from diary_members m left join profiles pm on pm.id = m.user_id where m.diary_id = d.id),
    i.at
  from diary_invites i join diaries d on d.id = i.diary_id left join profiles p on p.id = i.from_user
  where i.to_user = auth.uid() and i.status = 'wait' and i.at > now() - interval '7 days' and not d.closed
    and not exists(select 1 from blocks b where b.blocker = auth.uid() and b.blocked = i.from_user)
  order by i.at
$function$;

CREATE OR REPLACE FUNCTION public.leave_diary(p_diary uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare me uuid := _me(); cnt int; m diary_members;
begin
  perform 1 from diaries where id = p_diary for update;
  select * into m from diary_members where diary_id = p_diary and user_id = me;
  if not found then raise exception 'このノートのメンバーではありません'; end if;
  update diaries set left_members = coalesce(left_members, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
    'id', me, 'pos', m.pos, 'nick', coalesce((select name from profiles where id = me), m.nick), 'at', now()))
  where id = p_diary;
  delete from diary_members where diary_id = p_diary and user_id = me;
  update diary_invites set status = 'gone', answered_at = now() where diary_id = p_diary and from_user = me and status = 'wait';
  select count(*) into cnt from diary_members where diary_id = p_diary;
  if cnt < 2 and (exists(select 1 from pages where diary_id = p_diary) or exists(select 1 from diaries where id = p_diary and prev_id is not null)) then
    update diaries set closed = true, closed_at = now() where id = p_diary;
  end if;
  perform leave_diary(x.next_id) from diaries x join diary_members y on y.diary_id = x.next_id and y.user_id = me where x.id = p_diary;
  if cnt = 0 then delete from diaries where id = p_diary; end if;
end $function$;

-- N7：管理人には「退会させる」「利用を止める」を使えない（先に管理人から外す）
-- N8：退会させても、3人以上のグループのノートはとじず、その人だけ抜ける（自分で退会したときと同じ）
CREATE OR REPLACE FUNCTION public.admin_out(p_user uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare r record; cnt int;
begin
  perform _need_admin();
  if exists(select 1 from admins where user_id = p_user) then raise exception '管理人は退会させられません。先に管理人から外してください'; end if;
  for r in select d.id, d.mode, d.closed from diary_members m join diaries d on d.id = m.diary_id where m.user_id = p_user for update of d loop
    select count(*) into cnt from diary_members where diary_id = r.id;
    if r.mode = 'group' and cnt >= 3 then
      update diaries set left_members = coalesce(left_members, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
        'id', p_user, 'pos', (select pos from diary_members where diary_id = r.id and user_id = p_user),
        'nick', coalesce((select name from profiles where id = p_user), '退会した人'), 'at', now()))
      where id = r.id;
      delete from diary_members where diary_id = r.id and user_id = p_user;
    elsif not r.closed then
      update diaries set closed = true, closed_by_admin = true, closed_at = now() where id = r.id;
    end if;
  end loop;
  update diary_invites set status = 'gone', answered_at = now() where status = 'wait' and (from_user = p_user or to_user = p_user);
  insert into bans(user_id, until, is_out) values (p_user, null, true)
  on conflict (user_id) do update set at = now(), until = null, is_out = true;
  delete from match_waits where by_user = p_user;
  perform _alog('out', p_user, null, null);
  perform _notify(p_user, 'ban', 'きまりに反する書き込みがあったため、管理人が退会の手続きをしました。');
end $function$;

CREATE OR REPLACE FUNCTION public.admin_ban(p_user uuid, p_days integer)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare u timestamptz := case when coalesce(p_days, 0) > 0 then now() + make_interval(days => p_days) end;
begin
  perform _need_admin();
  if exists(select 1 from admins where user_id = p_user) then raise exception '管理人の利用は止められません。先に管理人から外してください'; end if;
  insert into bans(user_id, until, is_out) values (p_user, u, false)
  on conflict (user_id) do update set at = now(), until = excluded.until, is_out = false;
  delete from match_waits where by_user = p_user;
  perform _alog('ban', p_user, null, case when coalesce(p_days, 0) > 0 then p_days::text || '日' else '期限なし' end);
  perform _notify(p_user, 'ban', 'きまりに反する書き込みがあったため、管理人が利用を止めました（'
    || coalesce(to_char(u at time zone coalesce((select nullif(tz, '') from profiles where id = p_user), 'Asia/Tokyo'), 'MM/DD HH24:MI') || ' まで', '期限なし') || '）。');
end $function$;

-- N7：止められている人は管理人の操作を使えない
CREATE OR REPLACE FUNCTION public._need_admin()
 RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  if not is_admin() or is_banned(auth.uid()) then raise exception '管理人だけができる操作です'; end if;
end $function$;

-- N5：Cloudflareに置いた写真は、記録があるものだけ見せる（記録を消して数をすり抜けても、写真は見えなくなる）
CREATE OR REPLACE FUNCTION public._photo_get_ok(p text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
select auth.uid() is not null and public._has_account()
and (p !~ '\.c\d+\.(jpg|png)$' or exists(select 1 from public.photo_files f where f.path = p))
and coalesce(case split_part(p, '/', 1)
when 'avatars' then public.is_admin() or public.can_see_photo_txt(split_part(p, '/', 2))
when 'pages' then public.can_see_page_photo(p) or (public.is_admin() and public.admin_can_photo(p))
when 'daily' then public.can_see_daily_photo(p) or (public.is_admin() and public.admin_can_photo(p)) end, false)
$function$;

-- N1：グループの写真は、古い置き場（Supabase）の分もこの関数で返す。画面が置き場の一覧を何度も呼ばなくてよくする
CREATE OR REPLACE FUNCTION public.photo_gicons(p_diary uuid)
 RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
select path from public.photo_files where path like 'pages/' || p_diary || '/%' and split_part(path, '/', 4) like 'gicon-%' and gc = 0
and public._has_account() and public.is_member(p_diary)
union all
select o.name from storage.objects o where o.bucket_id = 'photos' and o.name like 'pages/' || p_diary || '/%' and split_part(o.name, '/', 4) like 'gicon-%'
and public._has_account() and public.is_member(p_diary)
$function$;

-- N6：写真の片づけがうまくいかなかったら、管理人の記録に残す。招待は7日で切れたものを片づける
CREATE OR REPLACE FUNCTION public._tidy()
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare m text;
begin
  delete from kept where at < now() - interval '1 year'; delete from watch_hits where at < now() - interval '30 days'; update reports set context = null where context is not null and at < now() - interval '1 year'; delete from push_daily where day < current_date - 7;
  delete from push_daily_k where day < current_date - 7;
  if now() >= timestamptz '2027-01-03 00:00+09' then
    delete from reports where handled and at < now() - interval '1 year';
    delete from hidden_pages where at < now() - interval '1 year';
    delete from admin_log where at < now() - interval '1 year';
    delete from bans where until < now() - interval '1 year';
    delete from ban_mails m2 where not is_banned(m2.user_id);
  end if;
  delete from daily_bits b where b.day < current_date - 4 and not exists(select 1 from daily_posts x where x.author = b.author and x.day = b.day);
  update diary_invites set status = 'gone', answered_at = now() where status = 'wait' and at <= now() - interval '7 days';
  begin execute 'delete from cron.job_run_details where start_time < now() - interval ''2 days'''; exception when others then null; end;
  begin perform public._photo_gc();
  exception when others then
    get stacked diagnostics m = message_text;
    perform _alog('photo_gc_fail', null, null, m);
  end;
end $function$;

-- N12：自分の日記・自分の本は通報できない。N13：文をほかの通報とそろえる
CREATE OR REPLACE FUNCTION public.report_page(p_diary uuid, p_n integer, p_reason text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare me uuid := _me(); pg pages;
begin
  if not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  select * into pg from pages where diary_id = p_diary and n = p_n and deliver_at <= now();
  if not found then raise exception 'その日記は見つかりませんでした'; end if;
  if pg.author = me then raise exception '自分の日記は通報できません'; end if;
  if exists(select 1 from reports where reporter = me and diary_id = p_diary and page_n = p_n and not handled) then return; end if;
  perform _report_ok(me);
  insert into reports(reporter, diary_id, page_n, author, reason, excerpt)
  values (me, p_diary, p_n, pg.author, left(coalesce(p_reason, 'その他'), 60), pg.body);
end $function$;

CREATE OR REPLACE FUNCTION public.report_landmark_note(p_note uuid, p_reason text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare me uuid := _me(); n landmark_notes;
begin
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
  select * into n from landmark_notes where id = p_note;
  if not found then raise exception 'その日記は見つかりませんでした'; end if;
  if n.author = me then raise exception '自分の日記は通報できません'; end if;
  if exists(select 1 from reports where reporter = me and lm_note = p_note and not handled) then return; end if;
  perform _report_ok(me);
  insert into reports(reporter, author, reason, excerpt, lm_note) values (me, n.author, left(coalesce(p_reason, ''), 60), n.body, p_note);
end $function$;

CREATE OR REPLACE FUNCTION public.report_landmark_book(p_book uuid, p_reason text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare me uuid := _me(); b landmark_books;
begin
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
  select * into b from landmark_books where id = p_book;
  if not found then raise exception 'この本は見つかりませんでした'; end if;
  if b.author = me then raise exception '自分の本は通報できません'; end if;
  if exists(select 1 from reports where reporter = me and kind = 'book' and ref = p_book and not handled) then return; end if;
  perform _report_ok(me);
  insert into reports(reporter, author, reason, excerpt, kind, ref) values (me, b.author, left(coalesce(p_reason, ''), 60), b.title, 'book', p_book);
end $function$;

-- N16：コメントの名前とアイコンは、見る人の友だち（と自分・手紙を書いた人）のものだけ出す。ほかの人は「友だちの友だち」と出す
-- N17：コメントの数は、見る人がブロックし合っている人の分を数えない（中身と数をそろえる）
CREATE OR REPLACE FUNCTION public.daily_thread(p_post uuid)
 RETURNS json LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); a uuid := (select author from daily_posts where id = p_post);
begin
  if me is null or not _can_read_post(me, p_post) then raise exception 'この手紙はまだひらいていません'; end if;
  -- 友だちの友だちには、絵文字の数だけを見せる。コメントと、だれが押したかは出さない
  if not _can_view_post(me, p_post) then
    return json_build_object('selfie', false, 'comments', '[]'::json,
      'reactions', coalesce((select json_agg(json_build_object('user_id', case when r.user_id = me then me end, 'kind', r.kind, 'at', r.at) order by r.at)
        from daily_reactions r where r.post_id = p_post and r.kind is not null), '[]'::json));
  end if;
  return json_build_object(
    'selfie', true,
    'reactions', coalesce((select json_agg(json_build_object('user_id', case when k.f then r.user_id end, 'kind', r.kind, 'photo', case when k.f then r.photo end, 'photo_av', case when k.f then p.photo end, 'name', case when k.f then coalesce(p.name, 'だれか') end, 'at', r.at) order by r.at)
      from daily_reactions r left join profiles p on p.id = r.user_id cross join lateral (select r.user_id in (me, a) or _is_friend(a, r.user_id) f) k
      where r.post_id = p_post and not exists(select 1 from blocks b where (b.blocker = me and b.blocked = r.user_id) or (b.blocker = r.user_id and b.blocked = me))), '[]'::json),
    'comments', coalesce((select json_agg(json_build_object('id', c.id, 'user_id', case when k.f then c.user_id end,
        'name', case when k.f then coalesce(p.name, 'だれか') else '友だちの友だち' end, 'photo_av', case when k.f then p.photo end, 'body', c.body, 'at', c.at) order by c.at)
      from daily_comments c left join profiles p on p.id = c.user_id
      cross join lateral (select c.user_id in (me, a) or _is_friend(me, c.user_id) f) k
      where c.post_id = p_post and not exists(select 1 from blocks b where (b.blocker = me and b.blocked = c.user_id) or (b.blocker = c.user_id and b.blocked = me))), '[]'::json));
end $function$;

-- N18：自分のリアクションは、読める時間が過ぎても取り消せる
CREATE OR REPLACE FUNCTION public.daily_react(p_post uuid, p_kind text DEFAULT NULL::text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
  declare me uuid := _me();
  begin
    if p_kind is null then delete from daily_reactions where post_id = p_post and user_id = me; return; end if;
    perform _need_profile();
    if not _can_read_post(me, p_post) then raise exception 'この手紙はまだひらいていません'; end if;
    if not duari_in.emoji_ok(p_kind) then raise exception 'このリアクションは使えません'; end if;
    insert into daily_reactions(post_id, user_id, kind) values (p_post, me, p_kind)
    on conflict (post_id, user_id) do update set kind = excluded.kind, photo = null, at = now();
  end $function$;

-- N9：アカウントをまとめるとき、止め・生まれた年・招待・写真の持ち主・申し込み・通報・友だちの記録も移す
CREATE OR REPLACE FUNCTION public.admin_merge_users(p_from uuid, p_to uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  perform _need_admin();
  if p_from = p_to then raise exception '同じ人です'; end if;
  if not exists(select 1 from profiles where id = p_to) then raise exception 'まとめる先が見つかりません'; end if;
  delete from diary_members m where m.user_id = p_from and exists(select 1 from diary_members x where x.diary_id = m.diary_id and x.user_id = p_to);
  update diary_members set user_id = p_to where user_id = p_from;
  update pages set author = p_to where author = p_from;
  delete from page_reactions r where r.user_id = p_from and exists(select 1 from page_reactions x where x.page_id = r.page_id and x.user_id = p_to);
  update page_reactions set user_id = p_to where user_id = p_from;
  update landmark_notes set author = p_to where author = p_from;
  update landmark_books set author = p_to where author = p_from;
  delete from lm_reactions r where r.user_id = p_from and exists(select 1 from lm_reactions x where x.note_id = r.note_id and x.user_id = p_to);
  update lm_reactions set user_id = p_to where user_id = p_from;
  insert into lm_favs(user_id, landmark_id) select p_to, landmark_id from lm_favs where user_id = p_from on conflict do nothing;
  delete from lm_favs where user_id = p_from;
  insert into blocks(blocker, blocked) select p_to, blocked from blocks where blocker = p_from and blocked <> p_to on conflict do nothing;
  delete from blocks where blocker = p_from;
  perform _merge_letters(p_from, p_to);
  update match_waits set by_user = p_to where by_user = p_from;
  insert into app_members(user_id, via) select p_to, via from app_members where user_id = p_from on conflict do nothing;
  -- 止めは、きびしい方を残す（止められた人をまとめても止めが外れないように）
  insert into bans(user_id, at, until, is_out) select p_to, b.at, b.until, b.is_out from bans b where b.user_id = p_from
  on conflict (user_id) do update set is_out = bans.is_out or excluded.is_out,
    until = case when bans.until is null or excluded.until is null then null else greatest(bans.until, excluded.until) end;
  insert into birthdays(user_id, y, m, at) select p_to, y, m, at from birthdays where user_id = p_from on conflict (user_id) do nothing;
  update diary_invites set from_user = p_to where from_user = p_from;
  update diary_invites set to_user = p_to where to_user = p_from;
  update photo_files set owner = p_to where owner = p_from;
  update exchange_asks set from_user = p_to where from_user = p_from;
  update exchange_asks set to_user = p_to where to_user = p_from;
  update reports set reporter = p_to where reporter = p_from;
  update reports set author = p_to where author = p_from;
  update kept set user_id = p_to where user_id = p_from;
  update friend_events set from_user = p_to where from_user = p_from;
  update friend_events set to_user = p_to where to_user = p_from;
  insert into friend_declines(owner, target, at) select p_to, target, at from friend_declines where owner = p_from and target <> p_to on conflict do nothing;
  delete from friend_declines where owner = p_from;
  perform _alog('merge', p_to, null, 'まとめた元：' || coalesce((select name from profiles where id = p_from), '') || '（' || left(p_from::text, 8) || '）');
end $function$;

-- N17：手紙のコメントの数は、見る人がブロックし合っている人の分を数えない
CREATE OR REPLACE FUNCTION public.tonight(p_tz text DEFAULT NULL::text)
 RETURNS TABLE(author uuid, name text, photo_av text, at timestamp with time zone, body text, photo text, opened boolean, wrote boolean, mine boolean, id uuid, rx integer, cm integer)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare me uuid := auth.uid(); vtz text := coalesce(nullif(p_tz, ''), 'Asia/Tokyo'); lt timestamp; d0 date; op boolean; w boolean;
  tst boolean := exists(select 1 from admin_test t where t.user_id = auth.uid());
begin
  if me is null then return; end if;
  begin lt := _now() at time zone vtz; exception when others then vtz := 'Asia/Tokyo'; lt := _now() at time zone vtz; end;
  d0 := lt::date;
  perform _seal_due(array(select me union select f.followee from follows f where f.follower = me)); -- 20時をすぎた断片を、先に手紙にする
  w := exists(select 1 from daily_posts x where x.author = me and x.day = d0);
  op := w and lt::time >= _open_at(d0) and _opened(me, d0);
  return query
  select x.author, coalesce(pr.name, 'だれか'), pr.photo, x.at,
    case when op or x.author = me then x.body end, case when op or x.author = me then x.photo end, op, w, x.author = me,
    x.id, (select count(*)::int from daily_reactions dr where dr.post_id = x.id),
    (select count(*)::int from daily_comments dc where dc.post_id = x.id
      and not exists(select 1 from blocks bb where (bb.blocker = me and bb.blocked = dc.user_id) or (bb.blocker = dc.user_id and bb.blocked = me)))
  from (select me as u union select f.followee from follows f where f.follower = me) c join daily_posts x on x.author = c.u left join profiles pr on pr.id = x.author
  where x.day = d0 and not x.hidden and can_see_today(x.author)
    and (not x.is_test or x.author = me or tst)
    and not exists(select 1 from blocks bl where (bl.blocker = me and bl.blocked = x.author) or (bl.blocker = x.author and bl.blocked = me))
  order by (x.author = me) desc, x.at desc;
end $function$;

CREATE OR REPLACE FUNCTION public.last_night(p_tz text DEFAULT NULL::text)
 RETURNS TABLE(author uuid, name text, photo_av text, at timestamp with time zone, body text, photo text, opened boolean, wrote boolean, mine boolean, id uuid, rx integer, cm integer)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare me uuid := auth.uid(); vtz text := coalesce(nullif(p_tz, ''), 'Asia/Tokyo'); lt timestamp; d1 date; e boolean;
  tst boolean := exists(select 1 from admin_test t where t.user_id = auth.uid());
begin
  if me is null then return; end if;
  begin lt := _now() at time zone vtz; exception when others then vtz := 'Asia/Tokyo'; lt := _now() at time zone vtz; end;
  d1 := lt::date - 1;
  e := lt::time < _open_at(lt::date);
  return query
  select x.author, coalesce(pr.name, 'だれか'), pr.photo, x.at,
    case when o.o or x.author = me then x.body end, case when o.o or x.author = me then x.photo end, o.o, w.w, x.author = me,
    x.id, (select count(*)::int from daily_reactions dr where dr.post_id = x.id),
    (select count(*)::int from daily_comments dc where dc.post_id = x.id
      and not exists(select 1 from blocks bb where (bb.blocker = me and bb.blocked = dc.user_id) or (bb.blocker = dc.user_id and bb.blocked = me)))
  from (select me as u union select f.followee from follows f where f.follower = me) c
    join daily_posts x on x.author = c.u
    left join profiles pr on pr.id = x.author
    cross join lateral (select exists(select 1 from daily_posts y where y.author = me and y.day = x.day) w) w
    cross join lateral (select w.w and _opened(me, x.day) o) o
  -- 20時までは昨日の分。時差でおそく届いた手紙は、20時をすぎても、届いてから24時間は残す
  where ((e and x.day = d1) or (x.day between d1 - 1 and d1 and x.author <> me and o.o and _now() < x.at + interval '24 hours')) and not x.hidden and can_see_today(x.author)
    and (not x.is_test or x.author = me or tst)
    and not exists(select 1 from blocks bl where (bl.blocker = me and bl.blocked = x.author) or (bl.blocker = x.author and bl.blocked = me))
  order by (x.author = me) desc, x.day desc, x.at desc;
end $function$;
-- ===== テストモードを終えても、本物の日記・リアクション・コメントは消さない（2026-12-27 夜通し点検N10）=====
-- 前は、テストを始めてから自分が書いた日記・リアクション・コメント・みんなの日記などを、テストかどうかに関係なく消していた。
-- テストモードでも、日付を進めていなければ本物のノートには本物として書けるので、消すのはテストの物（テストのノート・テストの手紙）に入れた分だけにする。
CREATE OR REPLACE FUNCTION public.admin_test_end()
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := _me(); st timestamptz; nd int := 0; np int := 0; nm int := 0; nr int := 0;
begin
  perform _need_admin();
  select started_at into st from admin_test where user_id = me;
  -- テストの手紙へのリアクション・コメントは、手紙と一緒に消す
  delete from daily_comments where post_id in (select id from daily_posts where is_test and author = me)
    or (user_id = me and post_id in (select id from daily_posts where is_test));
  delete from daily_reactions where post_id in (select id from daily_posts where is_test and author = me)
    or (user_id = me and post_id in (select id from daily_posts where is_test));
  if not exists(select 1 from admin_test where user_id <> me) then
    perform _clear_test_extra();
    delete from reports where diary_id in (select id from diaries where is_test)
      or reporter in (select id from profiles where is_test) or author in (select id from profiles where is_test);
    delete from notices where user_id in (select id from profiles where is_test);
    delete from exchange_asks where from_user in (select id from profiles where is_test) or to_user in (select id from profiles where is_test);
    delete from blocks where blocker in (select id from profiles where is_test) or blocked in (select id from profiles where is_test);
    delete from match_waits where by_user in (select id from profiles where is_test);
    with x as (delete from diaries where is_test returning 1) select count(*) into nd from x;
    delete from diary_members where user_id in (select id from profiles where is_test);
    delete from profiles where is_test;
  end if;
  delete from daily_posts where author = me and is_test;
  delete from daily_bits where author = me and is_test;
  if st is not null then
    -- ほかの管理人がまだテスト中でテストのノートが残るときも、自分がテストのノートに書いた分は消す
    with x as (delete from pages p using diaries d where d.id = p.diary_id and d.is_test and p.author = me and p.at >= st returning 1)
      select count(*) into np from x;
    with x as (delete from page_reactions r using pages p, diaries d where p.id = r.page_id and d.id = p.diary_id and d.is_test
      and r.user_id = me and r.at >= st returning 1) select count(*) into nr from x;
    delete from nudges n using diaries d where d.id = n.diary_id and d.is_test and n.from_user = me;
    -- 中身のないまま作った場所だけは片づける（だれも書いていないので、消えて困る人はいない）
    delete from landmarks l where l.created_by = me and l.created_at >= st
      and not exists(select 1 from landmark_notes n where n.landmark_id = l.id);
  end if;
  delete from admin_test where user_id = me;
  return json_build_object('diaries', nd, 'pages', np, 'memos', nm, 'reactions', nr);
end $function$;
