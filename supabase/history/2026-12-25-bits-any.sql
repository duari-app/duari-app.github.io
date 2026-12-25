-- ===== 手紙の断片を、1日5つまで、いつでも書けるようにする（2026-12-25 ユーザー決定）=====
-- 「1時間に1つ」をなくすだけ。5つ・合わせて200字・写真3枚は同じ。画面（js/letter.js）より先に流す。前の画面のままでも書ける。
-- 先に 2026-12-25-more.sql（手紙のつづき）を流しておく。2回流しても変わらない。
begin;
do $do$ begin
  if to_regprocedure('public.add_more(uuid,text,text)') is null then raise exception '先に、手紙のつづきのSQLを流してください'; end if;
end $do$;
-- 消すのは「同じ1時間に1つだけ」の決まり。書いたものは消えない
drop index if exists public.daily_bits_hour;
create index if not exists daily_bits_author_idx on public.daily_bits (author, day);

-- 断片を書く。p_id は画面が決める。同じ p_id なら書き直しになるので、通信が切れて送り直しても2つにならない。空にすると消える
-- 1日5つ・合わせて200字・写真3枚まで。時刻の決まりはない（2026-12-25 ユーザー決定）
create or replace function public.keep_bit(p_id uuid, p_body text, p_photo text default NULL, p_tz text default NULL) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); b text := trim(coalesce(p_body, '')); d0 date := _local_day(p_tz);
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
end $$;

-- 前の画面が開いたままの人のために残す。同じ1時間に書いた、いちばん新しい断片を書き直す
create or replace function public.put_bit(p_body text, p_photo text default NULL, p_tz text default NULL) returns void
language plpgsql security definer set search_path = public as $$
declare i uuid;
begin
  select id into i from daily_bits where author = _me() and day = _local_day(p_tz) and not more
    and extract(hour from tm) = extract(hour from _now() at time zone coalesce(_valid_tz(p_tz), 'Asia/Tokyo')) order by tm desc limit 1;
  perform keep_bit(coalesce(i, gen_random_uuid()), p_body, p_photo, p_tz);
end $$;

revoke all on function public.keep_bit(uuid, text, text, text), public.put_bit(text, text, text) from public, anon, authenticated;
grant execute on function public.keep_bit(uuid, text, text, text), public.put_bit(text, text, text) to authenticated;

do $do$
declare d text := pg_get_functiondef('public.say(text,jsonb)'::regprocedure); a text := $q$        when 'add_more' then$q$;
begin
  if position('keep_bit' in d) > 0 then return; end if;
  if (length(d) - length(replace(d, a, ''))) <> length(a) then raise exception '合わない所があります say'; end if;
  execute replace(d, a, $q$        when 'keep_bit' then perform keep_bit((a->>'p_id')::uuid, a->>'p_body', a->>'p_photo', a->>'p_tz');
$q$ || a);
end $do$;
commit;
notify pgrst, 'reload schema';
select '入りました' as "結果";
