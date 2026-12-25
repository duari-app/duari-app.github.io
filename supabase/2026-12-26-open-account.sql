-- ===== アカウントの「非公開（南京錠）/ 公開」。公開の人の手紙とプロフィールを、友だちの友だちまで見せる（2026-12-25 ユーザー決定）=====
-- 先に画面（規約とポリシーの新しい版）を公開してから流す。流すと、次にひらいたときに規約への同意を一度だけ聞く。公開を選べるのは、同意した人だけ。
-- 直す関数が本番とちがえば、何も変えずに止まる。
begin;
do $go$
declare r record;
begin
  if to_regclass('public.open_accounts') is not null then raise exception 'もう入っています'; end if;
  for r in select * from (values
    ('public._merge_letters(uuid,uuid)', 'b886c33258cfdd5bb0f515cb330926e7'),
    ('public.agree_watch()', '2952d2dc945af704215a9a552ce15f29'),
    ('public.my_status()', '79331111011af45ba209e439cfee4b1d'),
    ('public.can_see_bio(uuid)', '6ffe5450927f149248f46af33d35ed46'),
    ('public.delete_my_account()', 'f9db417ea2e1bf27324469af0dd53de7'),
    ('public.daily_thread(uuid)', '479ade9c3a827d4888509393542c027e'),
    ('public.letter_bits(uuid[])', '01199e7e324b9fd25f9f6fda2fef9761'),
    ('public.add_more(uuid,text,text)', '34acbce632b6bbdd5508a71178374d07'),
    ('public.daily_rx(uuid[])', '4ffa4d334615a0c0dcb5a693fb882a89'),
    ('public.daily_react(uuid,text)', 'cd48d4bd03de52bfef823f163e552af8'),
    ('public.friend_state(uuid)', 'b6eb17ff3115e88092fe4ddcb782eba0'),
    ('public.report_letter(uuid,uuid,text)', '24e23d523788f3482bc41d62d9cbd3a5'),
    ('public.can_see_photo(uuid)', 'd49a8f88fb8f5dc74a8ef02f36ae9d4b')
  ) v(f, h) loop
    if (select md5(regexp_replace(regexp_replace(prosrc, '--[^\n]*', '', 'g'), '\s+', '', 'g')) from pg_proc where oid = r.f::regprocedure) is distinct from r.h then
      raise exception '合わない所があります %', r.f; end if;
  end loop;
end $go$;
set local check_function_bodies = off;
alter table public.daily_posts add column open boolean not null default false;
create table public.open_accounts(
  user_id uuid primary key,
  at timestamptz not null default now()
);
alter table public.open_accounts enable row level security;
revoke all on public.open_accounts from anon, authenticated;

-- いま公開か。18歳から。止められた人と、注視中の人は、公開にしていても出さない
create or replace function public._is_open(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from open_accounts where user_id = p_user) and _adult(p_user) and not is_banned(p_user) and not duari_in.watched(p_user)
$$;

-- 友だちの友だちとして、p_author の公開のものを見てよいか。見る人も18歳から
create or replace function public._open_ok(p_viewer uuid, p_author uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_viewer <> p_author and _is_open(p_author) and _adult(p_viewer) and not is_banned(p_viewer)
    and not exists(select 1 from restricts where owner = p_author and target = p_viewer)
    and not exists(select 1 from blocks b where (b.blocker = p_viewer and b.blocked = p_author) or (b.blocker = p_author and b.blocked = p_viewer))
    and exists(select 1 from follows a join follows b on b.follower = a.followee and b.followee = p_author
      where a.follower = p_viewer and _is_friend(p_viewer, a.followee) and _is_friend(a.followee, p_author))
$$;

-- プロフィールの手紙の本を見てよいか。友だちの友だちと、友だち
create or replace function public._book_ok(p_viewer uuid, p_author uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(_open_ok(p_viewer, p_author) or (_is_open(p_author) and _is_friend(p_viewer, p_author)
    and not exists(select 1 from restricts where owner = p_author and target = p_viewer)), false)
$$;

-- 公開の手紙として出してよいか。通報された手紙は、管理人が確かめるまで外す
create or replace function public._open_post(x daily_posts) returns boolean
language sql stable security definer set search_path = public as $$
  select x.open and not x.hidden and not x.is_test and not exists(select 1 from reports r where r.ref = x.id and r.kind = 'letter' and not r.handled)
$$;

-- 友だちの友だちの手紙を読めるか。その日に自分も書いた人だけ・時間の決まりは、友だちの手紙と同じ（_can_view_post）
create or replace function public._can_open_post(p_viewer uuid, p_post uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare x daily_posts;
begin
  select * into x from daily_posts where id = p_post;
  if not found or not _open_post(x) or not _open_ok(p_viewer, x.author) then return false; end if;
  if not exists(select 1 from daily_posts y where y.author = p_viewer and y.day = x.day) then return false; end if;
  return _opened(p_viewer, x.day) and (not _opened(p_viewer, x.day + 1) or _now() < x.at + interval '24 hours');
end $$;

-- 読んで、絵文字を押せるか。コメントと写真は友だちだけ（_can_view_post のまま）
create or replace function public._can_read_post(p_viewer uuid, p_post uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select _can_view_post(p_viewer, p_post) or _can_open_post(p_viewer, p_post)
$$;

-- 手紙ができるときに、公開かどうかを決める。公開にする前に書いた一言が入っている日と、写真だけの手紙は、友だちだけ
create or replace function public._post_open() returns trigger
language plpgsql security definer set search_path = public as $$
declare o timestamptz := (select at from open_accounts where user_id = new.author);
begin
  new.open := o is not null and _is_open(new.author)
    and not exists(select 1 from daily_bits where author = new.author and day = new.day and at < o)
    and (not exists(select 1 from daily_bits where author = new.author and day = new.day) or exists(select 1 from daily_bits where author = new.author and day = new.day and body <> ''));
  return new;
end $$;

-- 設定：open=公開か、can=公開を選べるか（18歳から）、today=今日の手紙が友だちの友だちにも読まれるか
create or replace function public.my_letter_to(p_tz text default NULL) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('open', o.at is not null, 'can', _adult(auth.uid()),
    'today', o.at is not null and _is_open(auth.uid()) and not exists(select 1 from daily_bits where author = auth.uid() and day = _local_day(p_tz) and at < o.at))
  from (select (select at from open_accounts where user_id = auth.uid()) at) o
$$;

create or replace function public.set_letter_to(p_open boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  if not coalesce(p_open, false) then delete from open_accounts where user_id = me; return; end if;
  perform _need_profile(); perform _need_approved();
  if not _adult(me) then raise exception '公開にできるのは、18歳からです'; end if;
  if not exists(select 1 from agreements where user_id = me and ver >= 4) then raise exception '新しい利用規約への同意が要ります。Duariをひらき直してください'; end if;
  if is_banned(me) or duari_in.watched(me) then raise exception '今は、公開にできません'; end if;
  insert into open_accounts(user_id, at) values (me, _now()) on conflict (user_id) do nothing;
end $$;

-- 友だちの友だちの手紙。今日の分と、21時までは昨日の分（eve）。1日10通まで、共通の友だちが多い順。via＝だれの友だちか
create or replace function public.open_letters(p_tz text default NULL) returns table(author uuid, name text, photo_av text, at timestamptz, body text, opened boolean, wrote boolean, mine boolean, id uuid, rx int, via text, eve boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare me uuid := auth.uid(); d0 date := _local_day(p_tz); fof uuid[];
begin
  if me is null or not _adult(me) then return; end if;
  fof := array(select distinct b.followee from follows a join follows b on b.follower = a.followee join open_accounts o on o.user_id = b.followee
    where a.follower = me and b.followee <> me and _is_friend(me, a.followee) and not _is_friend(me, b.followee));
  if cardinality(fof) = 0 then return; end if;
  perform _seal_due(fof);
  return query
  with p as (
    select x.*, x.day < d0 e, _opened(me, x.day) and exists(select 1 from daily_posts y where y.author = me and y.day = x.day) o,
      exists(select 1 from daily_posts y where y.author = me and y.day = x.day) w, v.n vn, v.c vc
    from daily_posts x
      cross join lateral (select count(*) c, min(q.name) n from follows a join follows b on b.follower = a.followee and b.followee = x.author
        left join profiles q on q.id = a.followee where a.follower = me and _is_friend(me, a.followee) and _is_friend(a.followee, x.author)) v
    where x.author = any(fof) and (x.day = d0 or (x.day = d0 - 1 and not _opened(me, d0))) and _open_post(x) and _open_ok(me, x.author)),
  r as (select p.*, row_number() over (partition by p.day order by p.vc desc, p.id) k from p)
  select r.author, coalesce(pr.name, 'だれか'), pr.photo, r.at, case when r.o then r.body end, r.o, r.w, false, r.id,
    (select count(*)::int from daily_reactions dr where dr.post_id = r.id), r.vn, r.e
  from r left join profiles pr on pr.id = r.author where r.k <= 10 order by r.e, r.k;
end $$;

-- プロフィールの手紙の本。公開にしてからの手紙のうち、その日に自分も書いた分。写真は出さない（2026-12-25 ユーザー決定）
create or replace function public.open_book(p_user uuid) returns table(day date, body text, photo text)
language sql stable security definer set search_path = public as $$
  select x.day, x.body, null::text from daily_posts x
  where x.author = p_user and _book_ok(auth.uid(), p_user) and _open_post(x) and _opened(auth.uid(), x.day)
    and exists(select 1 from daily_posts y where y.author = auth.uid() and y.day = x.day)
  order by x.day desc
$$;

-- 南京錠を付ける人（非公開の人）
create or replace function public.shut_ids(p_ids uuid[]) returns setof uuid
language sql stable security definer set search_path = public as $$
  select p.id from profiles p where p.id = any(p_ids[1:200]) and not exists(select 1 from open_accounts o where o.user_id = p.id)
$$;

create trigger post_open before insert on public.daily_posts for each row execute function public._post_open();

-- 今ある関数の直し
create or replace function public._merge_letters(a uuid, b uuid) returns void
language plpgsql security definer set search_path = public as $$
  begin
    -- 同じ日に両方が書いた手紙は、元のアカウントに残す
    update daily_posts p set author = b where author = a and not exists(select 1 from daily_posts x where x.author = b and x.day = p.day);
    update daily_bits p set author = b where author = a and not exists(select 1 from daily_posts x where x.author = a and x.day = p.day) and not exists(select 1 from daily_bits x where x.author = b and x.day = p.day);
    update daily_comments set user_id = b where user_id = a;
    delete from daily_reactions r where user_id = a and exists(select 1 from daily_reactions x where x.post_id = r.post_id and x.user_id = b);
    update daily_reactions set user_id = b where user_id = a;
    insert into follows(follower, followee, at) select b, followee, at from follows where follower = a and followee <> b on conflict do nothing;
    insert into follows(follower, followee, at) select follower, b, at from follows where followee = a and follower <> b on conflict do nothing;
    delete from follows where a in (follower, followee);
    insert into restricts(owner, target) select b, target from restricts where owner = a and target <> b on conflict do nothing;
    insert into restricts(owner, target) select owner, b from restricts where target = a and owner <> b on conflict do nothing;
    delete from restricts where a in (owner, target);
    delete from open_accounts where user_id = a;
    insert into blocks(blocker, blocked) select blocker, b from blocks where blocked = a and blocker <> b on conflict do nothing;
    insert into reads(user_id, key) select b, key from reads where user_id = a on conflict do nothing;
  end $$;

create or replace function public.agree_watch() returns boolean
language plpgsql security definer set search_path = public as $$
  begin
    update agreements set ver = 4, at = now() where user_id = _me();
    if not found then raise exception '先に利用規約への同意が要ります'; end if;
    return true;
  end $$;

create or replace function public.my_status() returns json
language sql stable security definer set search_path = public as $$
    select json_build_object('approved', public.is_approved(), 'admin', public.is_admin(), 'has_admin', exists(select 1 from admins),
      'terms', exists(select 1 from agreements where user_id = auth.uid() and ver >= 1),
      'words', exists(select 1 from agreements where user_id = auth.uid() and ver >= 4),
      'birth', exists(select 1 from birthdays where user_id = auth.uid()))
  $$;

create or replace function public.can_see_bio(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user = auth.uid() or public.is_admin() or (
    not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = p_user) or (b.blocker = p_user and b.blocked = auth.uid()))
    and (public._is_friend(auth.uid(), p_user) or public._open_ok(auth.uid(), p_user)
      or exists(select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id
                where a.user_id = auth.uid() and b.user_id = p_user)
      or exists(select 1 from exchange_asks x where x.from_user = p_user and x.to_user = auth.uid() and x.status = 'wait')))
$$;

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); r record; cnt int; gone text := '退会した人';
begin
  if exists(select 1 from admins where user_id = me) then raise exception '管理人のアカウントは、ここからは消せません'; end if;
  perform duari_in.keep_user(me);
  for r in select d.id, d.mode from diary_members m join diaries d on d.id = m.diary_id where m.user_id = me for update of d loop
    select count(*) into cnt from diary_members where diary_id = r.id;
    if cnt <= 1 and not exists(select 1 from pages where diary_id = r.id and author <> me) then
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
  delete from daily_bits where author = me;
  delete from daily_comments where user_id = me;
  delete from daily_reactions where user_id = me;
  delete from landmark_notes where author = me;
  delete from lm_reactions where user_id = me;
  delete from lm_favs where user_id = me;
  delete from landmark_presence where user_id = me;
  delete from follows where follower = me or followee = me;
  delete from restricts where owner = me or target = me;
  delete from open_accounts where user_id = me;
  delete from suggest_hides where owner = me or target = me;
  delete from blocks where blocker = me or blocked = me;
  delete from diary_invites where from_user = me or to_user = me;
  delete from exchange_asks where from_user = me or to_user = me;
  delete from match_waits where by_user = me;
  delete from notices where user_id = me;
  delete from nudges where from_user = me;
  delete from push_subs where user_id = me;
  delete from push_prefs where user_id = me;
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

create or replace function public.daily_thread(p_post uuid) returns json
language plpgsql stable security definer set search_path = public as $$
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
    'comments', coalesce((select json_agg(json_build_object('id', c.id, 'user_id', c.user_id, 'name', coalesce(p.name, 'だれか'), 'photo_av', p.photo, 'body', c.body, 'at', c.at) order by c.at)
      from daily_comments c left join profiles p on p.id = c.user_id
      where c.post_id = p_post and not exists(select 1 from blocks b where (b.blocker = me and b.blocked = c.user_id) or (b.blocker = c.user_id and b.blocked = me))), '[]'::json));
end $$;

create or replace function public.letter_bits(p_ids uuid[]) returns table(post_id uuid, bits json)
language sql stable security definer set search_path = public as $$
  select x.id, json_agg(json_build_object('id', b.id, 'at', to_char(b.tm, 'FMHH24:MI'), 't', b.body, 'p', case when v.f then b.photo end, 's', b.more) order by b.more, case when b.more then b.at end, b.tm)
  from daily_posts x cross join lateral (select _can_view_post(auth.uid(), x.id) f) v join daily_bits b on b.author = x.author and b.day = x.day
  where x.id = any(p_ids[1:200]) and (v.f or _can_open_post(auth.uid(), x.id)) and (v.f or b.body <> '') group by x.id
$$;

create or replace function public.add_more(p_post uuid, p_body text, p_tz text default NULL) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); b text := trim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g')); x daily_posts; j text; n int;
begin
  perform _need_profile();
  perform pg_advisory_xact_lock(hashtext('bits' || me));
  select * into x from daily_posts where id = p_post and author = me;
  if not found then raise exception 'もう消えています'; end if;
  if x.hidden or not _opened(me, x.day) then raise exception 'この手紙はまだひらいていません'; end if;
  if x.day <> _local_day(p_tz) then raise exception '0時をすぎました。つづきは、今日の手紙に書けます'; end if;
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
end $$;

create or replace function public.daily_rx(p_ids uuid[]) returns table(post_id uuid, kinds text[])
language sql stable security definer set search_path = public as $$
  select t.id, array_agg(t.kind order by t.c desc, t.kind) from (
    select r.post_id id, r.kind, count(*) c from daily_reactions r
    where r.post_id = any(p_ids[1:200]) and r.kind is not null and _can_read_post(auth.uid(), r.post_id)
      and not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = r.user_id) or (b.blocker = r.user_id and b.blocked = auth.uid()))
    group by 1, 2) t
  group by t.id
$$;

create or replace function public.daily_react(p_post uuid, p_kind text default NULL) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  if p_kind is not null then perform _need_profile(); end if;
  if not _can_read_post(me, p_post) then raise exception 'この手紙はまだひらいていません'; end if;
  if p_kind is null then delete from daily_reactions where post_id = p_post and user_id = me; return; end if;
  if not duari_in.emoji_ok(p_kind) then raise exception 'このリアクションは使えません'; end if;
  insert into daily_reactions(post_id, user_id, kind) values (p_post, me, p_kind)
  on conflict (post_id, user_id) do update set kind = excluded.kind, photo = null, at = now();
end $$;

create or replace function public.friend_state(p_user uuid) returns json
language sql stable security definer set search_path = public as $$
  with x as (select
    exists(select 1 from follows where follower = auth.uid() and followee = p_user) a,
    exists(select 1 from follows where follower = p_user and followee = auth.uid()) b,
    exists(select 1 from friend_declines where owner = auth.uid() and target = p_user) d)
  select json_build_object('friend', a and b, 'sent', a and not b, 'received', b and not a and not d,
    'restricted', exists(select 1 from restricts where owner = auth.uid() and target = p_user),
    'open', _book_ok(auth.uid(), p_user), 'shut', not exists(select 1 from open_accounts where user_id = p_user)) from x
$$;

create or replace function public.report_letter(p_post uuid, p_comment uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); a uuid; b text; k text := case when p_comment is null then 'letter' else 'comment' end; r uuid := coalesce(p_comment, p_post);
begin
  if not (_can_view_post(me, p_post) or (p_comment is null and _can_open_post(me, p_post))) then raise exception 'この手紙はまだひらいていません'; end if;
  if p_comment is null then
    select x.author, concat_ws(E'\n', x.body, (select string_agg(d.body, E'\n' order by d.at) from daily_bits d where d.author = x.author and d.day = x.day and d.more)) into a, b
      from daily_posts x where x.id = p_post;
  else select user_id, body into a, b from daily_comments where id = p_comment and post_id = p_post; end if;
  if a is null then raise exception 'もう消えています'; end if;
  if a = me or exists(select 1 from reports where reporter = me and ref = r and not handled) then return; end if;
  perform _report_ok(me);
  insert into reports(reporter, author, reason, excerpt, kind, ref) values (me, a, left(coalesce(p_reason, 'その他'), 60), b, k, r);
end $$;

create or replace function public.can_see_photo(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user = auth.uid() or public.is_admin() or public._is_friend(auth.uid(), p_user) or public._open_ok(auth.uid(), p_user) or exists(
    select 1 from diary_members a
    join diary_members b on b.diary_id = a.diary_id
    join diaries d on d.id = a.diary_id
    where a.user_id = auth.uid() and b.user_id = p_user and d.mode <> 'random')
$$;

revoke execute on function public._book_ok(uuid,uuid), public.open_book(uuid), public._is_open(uuid), public._open_ok(uuid,uuid), public._open_post(daily_posts), public._can_open_post(uuid,uuid), public._can_read_post(uuid,uuid), public._post_open(), public.my_letter_to(text), public.set_letter_to(boolean), public.open_letters(text), public.shut_ids(uuid[]) from public, anon, authenticated;
grant execute on function public.my_letter_to(text), public.set_letter_to(boolean), public.open_letters(text), public.open_book(uuid), public.shut_ids(uuid[]) to authenticated;
commit;
notify pgrst, 'reload schema';
select '入りました' as "結果";
