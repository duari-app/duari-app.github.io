-- ===== 12/28 点検110〜116（ユーザー「1」「全部」）=====

-- 110：デイリーレターのリアクションとコメントは、友だちの友だちも名前とアイコンを出す（押すとフォローできる）。
--      大人と18歳未満で、まだつながっていない人どうしは、名前を出さず「友だちの友だち」とする（IDで探すときと同じ）
CREATE OR REPLACE FUNCTION public.daily_thread(p_post uuid)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := auth.uid(); a uuid := (select author from daily_posts where id = p_post);
begin
  if me is null or not _can_read_post(me, p_post) then raise exception '%', _post_why(me, p_post); end if;
  -- 公開の手紙を読む友だちの友だちには、絵文字の数だけを見せる。コメントと、だれが押したかは出さない
  if not _can_view_post(me, p_post) then
    return json_build_object('selfie', false, 'comments', '[]'::json,
      'reactions', coalesce((select json_agg(json_build_object('user_id', case when r.user_id = me then me end, 'kind', r.kind, 'at', r.at) order by r.at)
        from daily_reactions r where r.post_id = p_post and r.kind is not null), '[]'::json));
  end if;
  return json_build_object(
    'selfie', true,
    'reactions', coalesce((select json_agg(json_build_object('user_id', case when k.f then r.user_id end, 'kind', r.kind, 'photo', case when k.f then r.photo end, 'photo_av', case when k.f then p.photo end, 'name', case when k.f then coalesce(p.name, 'だれか') end, 'at', r.at) order by r.at)
      from daily_reactions r left join profiles p on p.id = r.user_id
      cross join lateral (select r.user_id in (me, a) or (_is_friend(a, r.user_id) and not duari_in.apart(me, r.user_id)) f) k
      where r.post_id = p_post and not exists(select 1 from blocks b where (b.blocker = me and b.blocked = r.user_id) or (b.blocker = r.user_id and b.blocked = me))), '[]'::json),
    'comments', coalesce((select json_agg(json_build_object('id', c.id, 'user_id', case when k.f then c.user_id end,
        'name', case when k.f then coalesce(p.name, 'だれか') else '友だちの友だち' end, 'photo_av', case when k.f then p.photo end, 'body', c.body, 'at', c.at) order by c.at)
      from daily_comments c left join profiles p on p.id = c.user_id
      cross join lateral (select c.user_id in (me, a) or (_is_friend(a, c.user_id) and not duari_in.apart(me, c.user_id)) f) k
      where c.post_id = p_post and not exists(select 1 from blocks b where (b.blocker = me and b.blocked = c.user_id) or (b.blocker = c.user_id and b.blocked = me))), '[]'::json));
end $function$;

-- 110：アイコンの写真も、友だちの友だちなら見られる（ブロックしあっている人と、大人と18歳未満でつながっていない人はのぞく）
CREATE OR REPLACE FUNCTION public.can_see_photo(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select p_user = auth.uid() or public.is_admin() or public._is_friend(auth.uid(), p_user) or public._open_ok(auth.uid(), p_user) or exists(
    select 1 from diary_members a
    join diary_members b on b.diary_id = a.diary_id
    join diaries d on d.id = a.diary_id
    where a.user_id = auth.uid() and b.user_id = p_user and d.mode <> 'random')
  or (exists(select 1 from follows x where x.follower = auth.uid() and public._is_friend(auth.uid(), x.followee) and public._is_friend(x.followee, p_user))
      and not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = p_user) or (b.blocker = p_user and b.blocked = auth.uid()))
      and not duari_in.apart(auth.uid(), p_user))
$function$;

-- 112：読めない理由を分けて伝える（読める時間をすぎたのに「まだひらいていません」と出ていた）
CREATE OR REPLACE FUNCTION public._post_why(p_me uuid, p_post uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when x.id is null or x.hidden then 'この手紙は、もう読めません'
    when _opened(p_me, x.day + 1) and _now() >= x.at + interval '24 hours' then 'この手紙は、読める時間（次の日の21時まで）をすぎました'
    else 'この手紙はまだひらいていません' end
  from (select 1) one left join daily_posts x on x.id = p_post
$function$;
revoke execute on function public._post_why(uuid, uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.daily_comment(p_post uuid, p_body text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := _me(); b text := left(trim(coalesce(p_body, '')), 200);
begin perform _need_profile(); if not _can_view_post(me, p_post) then raise exception '%', _post_why(me, p_post); end if;
  if b = '' then raise exception 'なにか書いてから送りましょう'; end if;
  if (select count(*) from daily_comments where user_id = me and at > now() - interval '1 hour') >= 30 then
    raise exception 'コメントが多すぎます。少し時間をおいてください'; end if;
  insert into daily_comments(post_id, user_id, body) values (p_post, me, b);
end $function$;

CREATE OR REPLACE FUNCTION public.daily_react(p_post uuid, p_kind text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  declare me uuid := _me();
  begin
    if p_kind is null then delete from daily_reactions where post_id = p_post and user_id = me; return; end if;
    perform _need_profile();
    if not _can_read_post(me, p_post) then raise exception '%', _post_why(me, p_post); end if;
    if not duari_in.emoji_ok(p_kind) then raise exception 'このリアクションは使えません'; end if;
    insert into daily_reactions(post_id, user_id, kind) values (p_post, me, p_kind)
    on conflict (post_id, user_id) do update set kind = excluded.kind, photo = null, at = now();
  end $function$;

-- 111：7日で切れた招待は「招待中」に数えない
CREATE OR REPLACE FUNCTION public.invitable_friends(p_diary uuid)
 RETURNS TABLE(id uuid, name text, photo text, invited boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select a.followee, coalesce(p.name, 'だれか'), case when public.can_see_photo(a.followee) then p.photo end,
    exists(select 1 from diary_invites i where i.diary_id = p_diary and i.to_user = a.followee and i.status = 'wait' and i.at > now() - interval '7 days')
  from follows a join follows b on b.follower = a.followee and b.followee = a.follower left join profiles p on p.id = a.followee
  where a.follower = auth.uid() and exists(select 1 from diary_members where diary_id = p_diary and user_id = auth.uid())
    and not exists(select 1 from diary_members where diary_id = p_diary and user_id = a.followee)
    and not exists(select 1 from blocks x where (x.blocker = auth.uid() and x.blocked = a.followee) or (x.blocker = a.followee and x.blocked = auth.uid()))
  order by 2
$function$;

-- 111：返事待ちの招待の数（招待の画面の「あと○人」に使う）
CREATE OR REPLACE FUNCTION public.diary_seats(p_diary uuid)
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select json_build_object('members', (select count(*) from diary_members m where m.diary_id = d.id),
    'waiting', (select count(*) from diary_invites i where i.diary_id = d.id and i.status = 'wait' and i.at > now() - interval '7 days'),
    'max', d.max_members)
  from diaries d where d.id = p_diary and exists(select 1 from diary_members m where m.diary_id = d.id and m.user_id = auth.uid())
$function$;
revoke execute on function public.diary_seats(uuid) from public, anon;
grant execute on function public.diary_seats(uuid) to authenticated;

-- 115：前に友だちだった人のリンクは、断らずにリクエストとして送る（相手が受けたら友だちに戻る）
CREATE OR REPLACE FUNCTION public.friend_link_accept(p_code text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := _me(); o uuid; n text; back boolean;
begin
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
  select l.user_id, p.name into o, n from friend_links l join profiles p on p.id = l.user_id where l.code = p_code;
  if o is null or is_banned(o) or is_banned(me)
     or exists(select 1 from blocks b where (b.blocker = me and b.blocked = o) or (b.blocker = o and b.blocked = me)) then
    raise exception 'このリンクは、もう使えません'; end if;
  if o = me then raise exception '自分のリンクです'; end if;
  perform pg_advisory_xact_lock(hashtextextended(least(me, o)::text || greatest(me, o)::text, 0));
  if _is_friend(me, o) then return json_build_object('name', n); end if;
  if exists(select 1 from friend_declines where owner = o and target = me) then
    raise exception 'このリンクは、もう使えません'; end if;
  if exists(select 1 from friend_events where kind = 'ok' and ((from_user = me and to_user = o) or (from_user = o and to_user = me))) then
    back := exists(select 1 from follows where follower = o and followee = me);
    if not back and (select count(*) from friend_events where from_user = me and kind = 'ask' and at > now() - interval '1 day') >= 30 then
      raise exception '今日はたくさん送りました。また明日どうぞ'; end if;
    insert into follows(follower, followee) values (me, o) on conflict do nothing;
    insert into friend_events(from_user, to_user, kind, pushed) values (me, o, case when back then 'ok' else 'ask' end,
      not back and exists(select 1 from friend_events where from_user = me and to_user = o and kind = 'ask' and at > now() - interval '7 days'));
    return json_build_object('name', n, 'asked', not back);
  end if;
  -- リンクが広まったときの歯止め
  if (select count(*) from friend_events where to_user = o and kind = 'ok' and at > now() - interval '1 day') >= 30 then
    raise exception '今日はたくさんの人が友だちになりました。また明日どうぞ'; end if;
  insert into follows(follower, followee) values (me, o), (o, me) on conflict do nothing;
  delete from friend_declines where (owner = me and target = o) or (owner = o and target = me);
  insert into friend_events(from_user, to_user, kind) values (me, o, 'ok');
  return json_build_object('name', n);
end $function$;

-- 116：住んでいる地域（時間の地域）は、友だちと、知り合いのノートのメンバーにだけ送る。知らない人とのノートでは国だけ
CREATE OR REPLACE FUNCTION public.get_profiles(p_ids uuid[])
 RETURNS TABLE(id uuid, name text, photo text, tz text, cc text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select p.id, p.name, case when public.can_see_photo(p.id) then p.photo end,
    case when p.id = auth.uid() or public.is_admin() or public._is_friend(auth.uid(), p.id) or exists(
      select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id join diaries d on d.id = a.diary_id
      where a.user_id = auth.uid() and b.user_id = p.id and d.mode <> 'random') then p.tz end,
    p.cc
  from profiles p
  where p.id = any(p_ids) and (
    p.id = auth.uid() or public.is_admin() or exists(
      select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id
      where a.user_id = auth.uid() and b.user_id = p.id))
$function$;

-- 111（合言葉）・113（文のゆれ）・114（招待制のころの文）：今の関数の文だけを置きかえる。見つからなければ止める
do $$
declare r record; d text; n text;
begin
  for r in select * from (values
    ('join_diary', 'select count(*) into cnt from diary_members where diary_id = d.id;
  if cnt >= d.max_members then raise exception ''このノートはもう全員そろっています''; end if;',
     'select count(*) into cnt from diary_members where diary_id = d.id;
  if cnt >= d.max_members then raise exception ''このノートはもう全員そろっています''; end if;
  -- 111：招待の返事を待っている人の席は、合言葉で入る人には使わせない（自分あての招待はのぞく）
  if cnt + (select count(*) from diary_invites where diary_id = d.id and status = ''wait'' and at > now() - interval ''7 days'' and to_user <> me) >= d.max_members then
    raise exception ''このノートは、招待の返事を待っている人で席がうまっています''; end if;
  update diary_invites set status = ''ok'', answered_at = now() where diary_id = d.id and to_user = me and status = ''wait'';'),
    ('delete_my_lm_book', '''この本は見つかりません''', '''この本は見つかりませんでした'''),
    ('write_landmark_note', '''この本は見つかりません''', '''この本は見つかりませんでした'''),
    ('enter_landmark', '''その場所が見つかりません''', '''その場所は見つかりませんでした'''),
    ('toggle_lm_fav', '''この場所は見つかりません''', '''この場所は見つかりませんでした'''),
    ('react_lm', '''その日記が見つかりません''', '''その日記は見つかりませんでした'''),
    ('write_page', '''今はほかの人の番です''', '''いまはほかの人の番です'''),
    ('set_letter_to', '''今は、公開にできません''', '''いまは、公開にできません'''),
    ('say', 'raise exception ''使えません''', 'raise exception ''この操作は使えません。Duariをひらき直してください'''),
    ('mark_read', '''多すぎます''', '''一度に記録できる数をこえました'''),
    ('keep_bit', '''ノートに参加してから書けます''', '''いまは新しい登録を止めています'''),
    ('friend_request', '''参加してから送れます''', '''いまは新しい登録を止めています''')
  ) v(f, a, b) loop
    select pg_get_functiondef(p.oid) into d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.f;
    if d is null or position(r.a in d) = 0 then raise exception '% が見つかった形と違います', r.f; end if;
    n := replace(d, r.a, r.b);
    execute n;
  end loop;
end $$;
