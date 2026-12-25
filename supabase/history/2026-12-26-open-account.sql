-- ===== アカウントの「非公開（南京錠）/ 公開」。公開の人の手紙とプロフィールを、友だちの友だちまで見せる（2026-12-25 ユーザー決定）=====
-- 先に画面（規約とポリシーの新しい版）を公開してから流す。流すと、次にひらいたときに規約への同意を一度だけ聞く。公開を選べるのは、同意した人だけ。
-- 変わる所だけを入れかえ、合わない所があれば何も変えずに止まる。新しい関数の説明は schema.sql に。
-- ----- 1つ目 -----
do $go$
begin
  if to_regclass('public.open_accounts') is not null then raise exception 'もう入っています'; end if;
end $go$;
alter table public.daily_posts add column open boolean not null default false;
create table public.open_accounts(
  user_id uuid primary key,
  at timestamptz not null default now()
);
alter table public.open_accounts enable row level security;
revoke all on public.open_accounts from anon, authenticated;
create or replace function public._is_open(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from open_accounts where user_id = p_user) and _adult(p_user) and not is_banned(p_user) and not duari_in.watched(p_user)
$$;
create or replace function public._open_ok(p_viewer uuid, p_author uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_viewer <> p_author and _is_open(p_author) and _adult(p_viewer) and not is_banned(p_viewer)
    and not exists(select 1 from restricts where owner = p_author and target = p_viewer)
    and not exists(select 1 from blocks b where (b.blocker = p_viewer and b.blocked = p_author) or (b.blocker = p_author and b.blocked = p_viewer))
    and exists(select 1 from follows a join follows b on b.follower = a.followee and b.followee = p_author
      where a.follower = p_viewer and _is_friend(p_viewer, a.followee) and _is_friend(a.followee, p_author))
$$;
create or replace function public._book_ok(p_viewer uuid, p_author uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(_open_ok(p_viewer, p_author) or (_is_open(p_author) and _is_friend(p_viewer, p_author)
    and not exists(select 1 from restricts where owner = p_author and target = p_viewer)), false)
$$;
create or replace function public._open_post(x daily_posts) returns boolean
language sql stable security definer set search_path = public as $$
  select x.open and not x.hidden and not x.is_test and not exists(select 1 from reports r where r.ref = x.id and r.kind = 'letter' and not r.handled)
$$;
create or replace function public._can_open_post(p_viewer uuid, p_post uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare x daily_posts;
begin
  select * into x from daily_posts where id = p_post;
  if not found or not _open_post(x) or not _open_ok(p_viewer, x.author) then return false; end if;
  if not exists(select 1 from daily_posts y where y.author = p_viewer and y.day = x.day) then return false; end if;
  return _opened(p_viewer, x.day) and (not _opened(p_viewer, x.day + 1) or _now() < x.at + interval '24 hours');
end $$;
create or replace function public._can_read_post(p_viewer uuid, p_post uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select _can_view_post(p_viewer, p_post) or _can_open_post(p_viewer, p_post)
$$;
create or replace function public._post_open() returns trigger
language plpgsql security definer set search_path = public as $$
declare o timestamptz := (select at from open_accounts where user_id = new.author);
begin
  new.open := o is not null and _is_open(new.author)
    and not exists(select 1 from daily_bits where author = new.author and day = new.day and at < o)
    and (not exists(select 1 from daily_bits where author = new.author and day = new.day) or exists(select 1 from daily_bits where author = new.author and day = new.day and body <> ''));
  return new;
end $$;
create trigger post_open before insert on public.daily_posts for each row execute function public._post_open();
revoke execute on function public._is_open(uuid), public._open_ok(uuid,uuid), public._book_ok(uuid,uuid), public._open_post(daily_posts), public._can_open_post(uuid,uuid), public._can_read_post(uuid,uuid), public._post_open() from public, anon, authenticated;
select '1つ目が入りました' as "結果";
-- ----- 2つ目 -----
do $go$
begin
  if to_regclass('public.open_accounts') is null then raise exception '前のSQLがまだです'; end if;
  if to_regprocedure('public.open_letters(text)') is not null then raise exception 'もう入っています'; end if;
end $go$;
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
create or replace function public.open_book(p_user uuid) returns table(day date, body text, photo text)
language sql stable security definer set search_path = public as $$
  select x.day, x.body, null::text from daily_posts x
  where x.author = p_user and _book_ok(auth.uid(), p_user) and _open_post(x) and _opened(auth.uid(), x.day)
    and exists(select 1 from daily_posts y where y.author = auth.uid() and y.day = x.day)
  order by x.day desc
$$;
create or replace function public.shut_ids(p_ids uuid[]) returns setof uuid
language sql stable security definer set search_path = public as $$
  select p.id from profiles p where p.id = any(p_ids[1:200]) and not exists(select 1 from open_accounts o where o.user_id = p.id)
$$;
revoke execute on function public.open_letters(text), public.open_book(uuid), public.shut_ids(uuid[]) from public, anon, authenticated;
grant execute on function public.open_letters(text), public.open_book(uuid), public.shut_ids(uuid[]) to authenticated;
select '2つ目が入りました' as "結果";
-- ----- 3つ目 -----
do $go$
begin
  if to_regprocedure('public.open_letters(text)') is null then raise exception '前のSQLがまだです'; end if;
  if pg_get_functiondef('public.can_see_bio(uuid)'::regprocedure) like '%_open_ok%' then raise exception 'もう入っています'; end if;
end $go$;
do $go$
declare r record; d text;
begin
  for r in select * from (values
    (1, 'public._merge_letters(uuid,uuid)', $q$er, target);$q$, $q$er, target);
    delete from open_accounts where user_id = a;$q$),
    (4, 'public.can_see_bio(uuid)', $q$d(), p_user)$q$, $q$d(), p_user) or public._open_ok(auth.uid(), p_user)$q$),
    (5, 'public.delete_my_account()', $q$restricts where owner = me or target = me;$q$, $q$restricts where owner = me or target = me;
  delete from open_accounts where user_id = me;$q$),
    (6, 'public.letter_bits(uuid[])', $q$.body, 'p', b.photo, 's', b.more) order by b.more, case when b.more then b.at end, b.tm)
  from daily_posts x join daily_bits b on b.author = x.author and b.day = x.day
  where x.id = any(p_ids[1:200]) and _can_view_post(auth.uid(), x.id) group by x$q$, $q$.body, 'p', case when v.f then b.photo end, 's', b.more) order by b.more, case when b.more then b.at end, b.tm)
  from daily_posts x cross join lateral (select _can_view_post(auth.uid(), x.id) f) v join daily_bits b on b.author = x.author and b.day = x.day
  where x.id = any(p_ids[1:200]) and (v.f or _can_open_post(auth.uid(), x.id)) and (v.f or b.body <> '') group by x$q$),
    (7, 'public.add_more(uuid,text,text)', $q$test, true);$q$, $q$test, true);
  -- 非公開に戻したあとに書いたつづきは、また公開にしても出さない
  if x.open and not _is_open(me) then update daily_posts set open = false where id = x.id; end if;$q$),
    (8, 'public.daily_rx(uuid[])', $q$ll and _can_view_post(auth.u$q$, $q$ll and _can_read_post(auth.u$q$),
    (9, 'public.daily_react(uuid,text)', $q$if not _can_view_post(me, p_$q$, $q$if not _can_read_post(me, p_$q$),
    (10, 'public.friend_state(uuid)', $q$et = p_user)) from x$q$, $q$et = p_user),
    'open', _book_ok(auth.uid(), p_user), 'shut', not exists(select 1 from open_accounts where user_id = p_user)) from x$q$),
    (11, 'public.report_letter(uuid,uuid,text)', $q$  if not _can_view_post(me, p_post) then raise$q$, $q$  if not (_can_view_post(me, p_post) or (p_comment is null and _can_open_post(me, p_post))) then raise$q$),
    (12, 'public.can_see_photo(uuid)', $q$ p_user) or exists($q$, $q$ p_user) or public._open_ok(auth.uid(), p_user) or exists($q$)
  ) v(i, f, a, b) order by i loop
    d := pg_get_functiondef(r.f::regprocedure);
    if length(d) - length(replace(d, r.a, '')) <> length(r.a) then raise exception '合わない所があります %', r.i; end if;
    execute replace(d, r.a, r.b);
  end loop;
end $go$;
select '3つ目が入りました' as "結果";
-- ----- 4つ目 -----
do $go$
begin
  if substring(pg_get_functiondef('public.can_see_bio(uuid)'::regprocedure) from '_open_ok') is null then raise exception '前のSQLがまだです'; end if;
  if to_regprocedure('public.my_letter_to(text)') is not null then raise exception 'もう入っています'; end if;
  if (select md5(regexp_replace(regexp_replace(prosrc, '--[^\n]*', '', 'g'), '\s+', '', 'g')) from pg_proc where oid = 'public.daily_thread(uuid)'::regprocedure) <> '479ade9c3a827d4888509393542c027e' then raise exception '合わない所があります thread'; end if;
end $go$;
do $go$
declare r record; d text;
begin
  for r in select * from (values
    (2, 'public.agree_watch()', $q$s set ver = 3, at = now()$q$, $q$s set ver = 4, at = now()$q$),
    (3, 'public.my_status()', $q$ and ver >= 3),$q$, $q$ and ver >= 4),$q$)
  ) v(i, f, a, b) order by i loop
    d := pg_get_functiondef(r.f::regprocedure);
    if length(d) - length(replace(d, r.a, '')) <> length(r.a) then raise exception '合わない所があります %', r.i; end if;
    execute replace(d, r.a, r.b);
  end loop;
end $go$;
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
revoke execute on function public.my_letter_to(text), public.set_letter_to(boolean) from public, anon, authenticated;
grant execute on function public.my_letter_to(text), public.set_letter_to(boolean) to authenticated;
notify pgrst, 'reload schema';
select '4つ目が入りました' as "結果";
