-- ===== 点検67〜75（2026-12-26 ユーザー「全部」「入れる」「もう一度入れる」、本番に入れたものと同じ）=====
-- 67：手紙の日付は、端末が送る時刻の国ではなく、サーバーにあるその人の時刻の国で決める。
--     国を変えてから24時間は、前の国と新しい国の遅いほうの日付にする（0時をすぎてから「きのうの手紙」を書けないように）
create or replace function public._write_day(p_user uuid) returns date
language plpgsql stable security definer set search_path = public as $$
declare t text; h text; hu timestamptz; d date; d2 date;
begin
  select coalesce(nullif(tz, ''), 'Asia/Tokyo'), tz_hold, tz_hold_until into t, h, hu from profiles where id = p_user;
  begin d := (_now() at time zone coalesce(t, 'Asia/Tokyo'))::date; exception when others then d := (_now() at time zone 'Asia/Tokyo')::date; end;
  if h is not null and hu > now() then
    begin d2 := (_now() at time zone h)::date; exception when others then d2 := null; end;
    if d2 > d then d := d2; end if;
  end if;
  return d;
end $$;
revoke execute on function public._write_day(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.post_today(p_body text, p_photo text DEFAULT NULL::text, p_tz text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := _me(); b text := left(trim(coalesce(p_body, '')), 200); d0 date := _write_day(me);
  tst boolean := exists(select 1 from admin_test t where t.user_id = me);
begin
  perform _need_profile();
  if not is_approved() then raise exception 'ノートに参加してから書けます'; end if;
  -- ためた断片があれば、それを1通にする
  if exists(select 1 from daily_bits where author = me and day = d0) then
    if b <> '' or p_photo is not null then perform put_bit(b, p_photo, p_tz); end if;
    if exists(select 1 from daily_posts where author = me and day = d0) then raise exception 'デイリーレターは、もう書きました'; end if;
    perform _seal_bits(me, d0); return;
  end if;
  if b = '' then raise exception 'なにか書いてから封をしましょう'; end if;
  if p_photo is not null and p_photo not like 'daily/' || me || '/%' then raise exception '写真の場所が正しくありません'; end if;
  if exists(select 1 from daily_posts where author = me and day = d0) then raise exception 'デイリーレターは、もう書きました'; end if;
  insert into daily_posts(author, day, body, photo, is_test) values (me, d0, b, p_photo, tst);
end $function$;

CREATE OR REPLACE FUNCTION public.put_bit(p_body text, p_photo text DEFAULT NULL::text, p_tz text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare i uuid;
begin
  select id into i from daily_bits where author = _me() and day = _write_day(_me()) and not more
    and extract(hour from tm) = extract(hour from _now() at time zone coalesce(_valid_tz(p_tz), 'Asia/Tokyo')) order by tm desc limit 1;
  perform keep_bit(coalesce(i, gen_random_uuid()), p_body, p_photo, p_tz);
end $function$;

CREATE OR REPLACE FUNCTION public.keep_bit(p_id uuid, p_body text, p_photo text DEFAULT NULL::text, p_tz text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := _me(); b text := trim(coalesce(p_body, '')); d0 date := _write_day(me);
  x daily_bits; n int; c int; ph int; j text;
begin
  perform _need_profile();
  if not is_approved() then raise exception 'ノートに参加してから書けます'; end if;
  if p_id is null then raise exception 'もう一度試してください'; end if;
  if p_photo is not null and p_photo not like 'daily/' || me || '/%' then raise exception '写真の場所が正しくありません'; end if;
  perform pg_advisory_xact_lock(hashtext('bits' || me));
  perform _seal_due(array[me]);
  if exists(select 1 from daily_posts where author = me and day = d0) then raise exception 'デイリーレターは、もう書きました'; end if;
  select * into x from daily_bits where id = p_id;
  if x.id is not null and (x.author <> me or x.day <> d0 or x.more) then raise exception 'この一言は、もう書き直せません'; end if;
  if b = '' and p_photo is null then delete from daily_bits where id = x.id; return; end if;
  select count(*), coalesce(sum(char_length(body) + 1), 0), count(photo) into n, c, ph from daily_bits where author = me and day = d0 and id <> p_id;
  if n >= 5 then raise exception '1日に書けるのは、5つまでです'; end if;
  if c + char_length(b) > 200 then raise exception '1日の手紙は、合わせて200字までです'; end if;
  if ph >= 3 and p_photo is not null then raise exception '写真は、1日3枚までです'; end if;
  if x.id is null then
    insert into daily_bits(id, author, day, tm, body, photo, is_test)
      values (p_id, me, d0, (_now() at time zone coalesce(_valid_tz(p_tz), 'Asia/Tokyo'))::time, b, p_photo, exists(select 1 from admin_test where user_id = me));
  else update daily_bits set body = b, photo = p_photo where id = x.id; end if;
  -- 続けて読むと使えない言葉になるものも、ここで止める（21時に手紙にできなくならないように）
  select string_agg(body, E'\n' order by tm) into j from daily_bits where author = me and day = d0;
  if _ng(j) or _ng2(j) then raise exception '使えない言葉が入っています'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.add_more(p_post uuid, p_body text, p_tz text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := _me(); b text := trim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g')); x daily_posts; j text; n int;
begin
  perform _need_profile();
  perform pg_advisory_xact_lock(hashtext('bits' || me));
  select * into x from daily_posts where id = p_post and author = me;
  if not found then raise exception 'もう消えています'; end if;
  if x.hidden or not _opened(me, x.day) then raise exception 'この手紙はまだひらいていません'; end if;
  if x.day <> _write_day(me) then raise exception '0時をすぎました。つづきは、今日の手紙に書けます'; end if;
  if b = '' then raise exception 'なにか書いてから添えましょう'; end if;
  if char_length(b) > 100 then raise exception 'つづきは、1回100字までです'; end if;
  select count(*), string_agg(body, E'\n' order by at) into n, j from daily_bits where author = me and day = x.day and more;
  if n >= 5 then raise exception 'つづきは、1日5回までです'; end if;
  -- 続けて読むと使えない言葉になるものも止める（1日の断片と同じ）
  j := concat_ws(E'\n', j, b);
  if _ng(j) or _ng2(j) then raise exception '使えない言葉が入っています'; end if;
  insert into daily_bits(author, day, tm, body, at, is_test, more)
    values (me, x.day, (_now() at time zone coalesce(_valid_tz(p_tz), 'Asia/Tokyo'))::time, b, _now(), x.is_test, true);
  -- 非公開に戻したあとに書いたつづきは、また公開にしても出さない
  if x.open and not _is_open(me) then update daily_posts set open = false where id = x.id; end if;
end $function$;

-- 68：場所の名前にも、言葉のチェック
drop trigger if exists ng on public.landmarks;
create trigger ng before insert or update of name on public.landmarks for each row execute function public._ng_guard('name');

-- 69：ユーザーIDにも、言葉のチェック
drop trigger if exists ng on public.profiles;
create trigger ng before insert or update of name, bio, handle on public.profiles for each row execute function public._ng_guard('name', 'bio', 'handle');
drop trigger if exists safe on public.profiles;
create trigger safe before insert or update of name, bio, handle on public.profiles for each row execute function public._safe_guard('name', 'bio', 'handle');

-- 70：利用停止中は、ペンネームとアイコンを変えられない
CREATE OR REPLACE FUNCTION public.save_profile(p_name text, p_photo text, p_tz text, p_cc text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := _me(); n text := left(trim(coalesce(p_name, '')), 16); v_tz text := _valid_tz(p_tz);
begin
  if is_banned(me) and not is_admin() then raise exception '管理人によって利用が止められています。いまは変えられません'; end if;
  if n = '' then raise exception 'ペンネームを書いてください'; end if;
  if p_photo is not null and p_photo not like 'avatars/' || me || '/%' then raise exception '写真の場所が正しくありません'; end if;
  insert into profiles(id, name, photo, tz, cc) values (me, n, p_photo, v_tz, left(p_cc, 2))
  on conflict (id) do update set name = excluded.name, photo = excluded.photo,
    tz = coalesce(excluded.tz, profiles.tz), cc = excluded.cc, updated_at = now();
  update diary_members set nick = n where user_id = me;
  update landmark_notes set author_name = n where author = me and author_name is distinct from n;
end $function$;

-- 71：管理人の一覧は、管理人だけ
create or replace function public.admin_ids() returns uuid[]
language plpgsql stable security definer set search_path = public as $$
begin
  perform _need_admin();
  return coalesce((select array_agg(user_id) from admins), '{}');
end $$;

-- 72：書く関数は、say からだけ呼べる（言葉に引っかかった回数を、もれなく数える）
revoke execute on function public.write_page(uuid, text, text, text, text, text, text, uuid, integer) from public, anon, authenticated;
revoke execute on function public.post_today(text, text, text) from public, anon, authenticated;
revoke execute on function public.put_bit(text, text, text) from public, anon, authenticated;
revoke execute on function public.keep_bit(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.add_more(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.daily_comment(uuid, text) from public, anon, authenticated;
revoke execute on function public.write_landmark_note(uuid, text) from public, anon, authenticated;
revoke execute on function public.save_bio(text) from public, anon, authenticated;

-- 73：ノートの合言葉は、暗号向けの乱数で作る
create or replace function public._gen_code() returns text
language plpgsql volatile set search_path = public as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; s text; r bytea; i int;
begin
  loop
    r := extensions.gen_random_bytes(6); s := '';
    for i in 0..5 loop s := s || substr(a, 1 + (get_byte(r, i) % 32), 1); end loop;
    exit when not exists(select 1 from public.diaries where code = s);
  end loop;
  return s;
end $$;

-- 74：写真のリンクの期限を6時間から1時間に
CREATE OR REPLACE FUNCTION public.photo_links(p_paths text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e bigint := extract(epoch from now())::bigint + 3600;
begin
  if coalesce(array_length(p_paths, 1), 0) > 200 then raise exception '一度に読める写真は200枚までです'; end if;
  return (select coalesce(jsonb_object_agg(p, '?e=' || e || '&s=' || public._photo_sig('get|' || p || '|' || e)), '{}')
    from (select distinct unnest(p_paths) p) x where public._photo_get_ok(p));
end $function$;

-- 75：通知の中のアドレスを、新しいアドレスに
do $$
declare f text; d text;
begin
  foreach f in array array['public._push_collect', 'public._push_friends'] loop
    d := pg_get_functiondef(f::regproc);
    if position('https://duari-app.github.io/' in d) > 0 then execute replace(d, 'https://duari-app.github.io/', 'https://app.duari.workers.dev/'); end if;
  end loop;
end $$;
