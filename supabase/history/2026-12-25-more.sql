-- ===== 手紙のつづき（2026-12-25 ユーザー決定）=====
-- ひらいた自分の手紙に、その日の0時まで5回書き足せる（消すと、その分また書ける）。
-- 先に 2026-12-25-open-21.sql を流しておく。審査用アカウントのSQLとは、どちらが先でもよい。
do $go$
declare r record; o oid; d text;
begin
  if to_regprocedure('public._open_at(date)') is null then raise exception '先に、開封を21時にするSQLを流してください'; end if;
  if to_regprocedure('public.add_more(uuid,text,text)') is not null then raise exception 'もう入っています'; end if;

  alter table public.daily_bits add column more boolean not null default false;
  drop index public.daily_bits_hour;
  create unique index daily_bits_hour on public.daily_bits (author, day, extract(hour from tm)) where (not more);
  create index daily_bits_more_idx on public.daily_bits (at) where more;
  drop function public.my_bits(text);

  for r in select * from (values
    (1, 'public.report_letter(uuid,uuid,text)', $q$  if p_comment is null then select author, body into a, b from daily_posts where id = p_post;$q$, $q$  if p_comment is null then
    select x.author, concat_ws(E'\n', x.body, (select string_agg(d.body, E'\n' order by d.at) from daily_bits d where d.author = x.author and d.day = x.day and d.more)) into a, b
      from daily_posts x where x.id = p_post;$q$),
    (2, 'public.say(text,jsonb)', $q$        when 'daily_comment' then$q$, $q$        when 'add_more' then perform add_more((a->>'p_post')::uuid, a->>'p_body', a->>'p_tz');
        when 'daily_comment' then$q$),
    (3, 'public._push_collect()', $q$  return query select s.endpoint, s.p256dh$q$, $q$  -- 手紙のつづき。知らせるのは、リアクションかコメントをくれた友だちだけ。同じ手紙では1回だけ（2026-12-25 ユーザー決定）
  with u as (select b.at, x.id, x.author, x.day from daily_bits b join daily_posts x on x.author = b.author and x.day = b.day
      where b.more and b.at > now() - interval '15 minutes' and not x.is_test),
    v as (select post_id, user_id, at from daily_reactions union all select post_id, user_id, at from daily_comments),
    k as (insert into push_daily_k select distinct v.user_id, u.day, 'more:' || u.id from u join v on v.post_id = u.id
      where v.user_id <> u.author and v.at < u.at and _can_view_post(v.user_id, u.id)
      on conflict do nothing returning user_id, kind)
  insert into _msg select k.user_id, 'Duari', coalesce(p.name, 'だれか') || 'さんが、手紙のつづきを書きました', app || '#home', 'dl-' || x.id
    from k join daily_posts x on x.id = substr(k.kind, 6)::uuid left join profiles p on p.id = x.author;
  return query select s.endpoint, s.p256dh$q$)
  ) v(i, f, a, b) order by i loop
    o := r.f::regprocedure;
    d := pg_get_functiondef(o);
    if (length(d) - length(replace(d, r.a, ''))) <> length(r.a) then raise exception '合わない所があります %', r.i; end if;
    execute replace(d, r.a, r.b);
  end loop;
end $go$;

create function public.my_bits(p_tz text default NULL) returns table(id uuid, day date, tm text, body text, photo text, more boolean)
language sql stable security definer set search_path = public as $$
  select x.id, x.day, to_char(x.tm, 'FMHH24:MI'), x.body, x.photo, x.more from daily_bits x
  where x.author = auth.uid() and (p_tz is null or x.day = _local_day(p_tz)) order by x.day desc, x.more, case when x.more then x.at end, x.tm
$$;

create or replace function public.letter_bits(p_ids uuid[]) returns table(post_id uuid, bits json)
language sql stable security definer set search_path = public as $$
  select x.id, json_agg(json_build_object('id', b.id, 'at', to_char(b.tm, 'FMHH24:MI'), 't', b.body, 'p', b.photo, 's', b.more) order by b.more, case when b.more then b.at end, b.tm)
  from daily_posts x join daily_bits b on b.author = x.author and b.day = x.day
  where x.id = any(p_ids[1:200]) and _can_view_post(auth.uid(), x.id) group by x.id
$$;

-- 手紙のつづき。ひらいた自分の手紙に、その日の0時まで5回書き足せる（消すと、その分また書ける）（2026-12-25 ユーザー決定）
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
end $$;

create or replace function public.drop_more(p_id uuid) returns void
language sql security definer set search_path = public as $$
  delete from daily_bits where id = p_id and author = _me() and more
$$;

revoke execute on function public.my_bits(text), public.add_more(uuid, text, text), public.drop_more(uuid) from public, anon;
grant execute on function public.my_bits(text), public.add_more(uuid, text, text), public.drop_more(uuid) to authenticated;
notify pgrst, 'reload schema';
select '入りました' as "結果";
