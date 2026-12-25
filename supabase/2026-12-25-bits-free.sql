-- ===== 手紙の断片を、好きなだけ書けるようにする =====
-- 写真だけ1日3枚まで。画面（js/letter.js）より先に、これを本番に入れる。前の画面のままでも動く
-- 先に 2026-12-25-more.sql（手紙のつづき）を流しておく
begin;
do $do$ begin
  if to_regprocedure('public.add_more(uuid,text,text)') is null then raise exception '先に、手紙のつづきのSQL（2026-12-25-more.sql）を流してください'; end if;
end $do$;
drop index if exists public.daily_bits_hour;
create index if not exists daily_bits_author_idx on public.daily_bits (author, day, tm);
alter table public.daily_posts drop constraint if exists daily_posts_body_check;
alter table public.daily_posts add constraint daily_posts_body_check check ((char_length(body) >= 1) and (char_length(body) <= 20100));

-- 断片を書く。p_id が空なら新しく足し、あればその分を書き直す。空にすると消える。返すのは、書いた断片の id
-- 数と長さは画面では言わない。1日100個は、いたずらで大量に送られないための止め（2026-12-25 ユーザー決定）
create or replace function public.keep_bit(p_id uuid, p_body text, p_photo text default NULL, p_tz text default NULL) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); b text := trim(coalesce(p_body, '')); d0 date := _local_day(p_tz); t0 time := (_now() at time zone coalesce(_valid_tz(p_tz), 'Asia/Tokyo'))::time;
  x daily_bits; n int; ph int; j text;
begin
  perform _need_profile();
  if not is_approved() then raise exception 'ノートに参加してから書けます'; end if;
  if p_photo is not null and p_photo not like 'daily/' || me || '/%' then raise exception '写真の場所が正しくありません'; end if;
  if char_length(b) > 200 then raise exception '1つに書けるのは、200字までです'; end if;
  perform pg_advisory_xact_lock(hashtext('bits' || me));
  perform _seal_due(array[me]);
  if exists(select 1 from daily_posts where author = me and day = d0) then raise exception 'デイリーレターは、もう書きました'; end if;
  if p_id is not null then
    select * into x from daily_bits where id = p_id and author = me and day = d0;
    if not found then raise exception 'この一言は、もう消えています'; end if;
  end if;
  if b = '' and p_photo is null then delete from daily_bits where id = x.id; return null; end if;
  select count(*), count(photo) into n, ph from daily_bits where author = me and day = d0 and id is distinct from x.id;
  if n >= 100 then raise exception '今日はたくさん書きました。また明日どうぞ'; end if;
  if ph >= 3 and p_photo is not null then raise exception '写真は、1日3枚までです'; end if;
  if x.id is null then insert into daily_bits(author, day, tm, body, photo, is_test) values (me, d0, t0, b, p_photo, exists(select 1 from admin_test where user_id = me)) returning * into x;
  else update daily_bits set body = b, photo = p_photo where id = x.id; end if;
  -- 続けて読むと使えない言葉になるものも、ここで止める（21時に手紙にできなくならないように）
  select string_agg(body, E'\n' order by tm) into j from daily_bits where author = me and day = d0;
  if _ng(j) or _ng2(j) then raise exception '使えない言葉が入っています'; end if;
  return x.id;
end $$;

-- 前の画面が開いたままの人のために残す。同じ1時間に書いた、いちばん新しい断片を書き直す
create or replace function public.put_bit(p_body text, p_photo text default NULL, p_tz text default NULL) returns void
language plpgsql security definer set search_path = public as $$
declare i uuid;
begin
  select id into i from daily_bits where author = _me() and day = _local_day(p_tz)
    and extract(hour from tm) = extract(hour from _now() at time zone coalesce(_valid_tz(p_tz), 'Asia/Tokyo')) order by tm desc limit 1;
  perform keep_bit(i, p_body, p_photo, p_tz);
end $$;

revoke all on function public.keep_bit(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.keep_bit(uuid, text, text, text) to authenticated;

do $do$
declare d text; a text := $q$        when 'put_bit' then perform put_bit(a->>'p_body', a->>'p_photo', a->>'p_tz');
$q$;
begin
  d := pg_get_functiondef('public.say(text, jsonb)'::regprocedure);
  if position('keep_bit' in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception '合わない所があります: say'; end if;
  execute replace(d, a, a || $q$        when 'keep_bit' then r := to_jsonb(keep_bit((a->>'p_id')::uuid, a->>'p_body', a->>'p_photo', a->>'p_tz'));
$q$);
end $do$;
commit;
select '入りました' as "結果";
