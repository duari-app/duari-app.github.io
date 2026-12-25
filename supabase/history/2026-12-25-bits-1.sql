-- ===== 手紙の「1日の断片」 1/4 =====
begin;
-- 手紙にためる「1日の断片」。時刻つきの一言と写真。1時間に1つ、1日5つ、写真は3枚まで（2026-12-25 ユーザー決定）
-- 20時（書いた人の国の時刻）に、その日の分が1通の手紙（daily_posts）になる。手紙になったあとも、並びと写真はここから読む
create table public.daily_bits(
  id uuid default gen_random_uuid() primary key,
  author uuid not null,
  day date not null,
  tm time not null, -- 書いた人の国の時刻
  body text not null default '' check (char_length(body) <= 200),
  photo text,
  at timestamptz not null default now(),
  is_test boolean not null default false,
  check (body <> '' or photo is not null)
);
create unique index daily_bits_hour on public.daily_bits (author, day, extract(hour from tm));
create index daily_bits_day_idx on public.daily_bits (day);
create index daily_bits_photo_idx on public.daily_bits (photo) where (photo is not null);
alter table public.daily_bits enable row level security;
revoke all on public.daily_bits from anon, authenticated;

-- 今の時刻の断片を書く。同じ1時間のうちは書き直せて、空にすると消える
create or replace function public.put_bit(p_body text, p_photo text default NULL, p_tz text default NULL) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); b text := trim(coalesce(p_body, '')); d0 date := _local_day(p_tz); t0 time := (_now() at time zone coalesce(_valid_tz(p_tz), 'Asia/Tokyo'))::time;
  x daily_bits; n int; c int; ph int; j text;
begin
  perform _need_profile();
  if not is_approved() then raise exception 'ノートに参加してから書けます'; end if;
  if p_photo is not null and p_photo not like 'daily/' || me || '/%' then raise exception '写真の場所が正しくありません'; end if;
  perform pg_advisory_xact_lock(hashtext('bits' || me));
  perform _seal_due(array[me]);
  if exists(select 1 from daily_posts where author = me and day = d0) then raise exception 'デイリーレターは、もう書きました'; end if;
  select * into x from daily_bits where author = me and day = d0 and extract(hour from tm) = extract(hour from t0);
  if b = '' and p_photo is null then delete from daily_bits where id = x.id; return; end if;
  select count(*), coalesce(sum(char_length(body) + 1), 0), count(photo) into n, c, ph from daily_bits where author = me and day = d0 and id is distinct from x.id;
  if n >= 5 then raise exception '1日に書けるのは、5つまでです'; end if;
  if c + char_length(b) > 200 then raise exception '1日の手紙は、合わせて200字までです'; end if;
  if ph >= 3 and p_photo is not null then raise exception '写真は、1日3枚までです'; end if;
  if x.id is null then insert into daily_bits(author, day, tm, body, photo, is_test) values (me, d0, t0, b, p_photo, exists(select 1 from admin_test where user_id = me));
  else update daily_bits set body = b, photo = p_photo where id = x.id; end if;
  -- 続けて読むと使えない言葉になるものも、ここで止める（20時に手紙にできなくならないように）
  select string_agg(body, E'\n' order by tm) into j from daily_bits where author = me and day = d0;
  if _ng(j) or _ng2(j) then raise exception '使えない言葉が入っています'; end if;
end $$;

-- 自分の断片。p_tz を渡すと今日の分、渡さなければ全部（思い出の本）
create or replace function public.my_bits(p_tz text default NULL) returns table(id uuid, day date, tm text, body text, photo text)
language sql stable security definer set search_path = public as $$
  select x.id, x.day, to_char(x.tm, 'FMHH24:MI'), x.body, x.photo from daily_bits x
  where x.author = auth.uid() and (p_tz is null or x.day = _local_day(p_tz)) order by x.day desc, x.tm
$$;

create or replace function public.drop_bit(p_id uuid) returns void
language sql security definer set search_path = public as $$
  delete from daily_bits b where b.id = p_id and b.author = _me() and not exists(select 1 from daily_posts x where x.author = b.author and x.day = b.day)
$$;

-- 画面から呼ぶ3つだけ、アカウントのある人に許す
revoke all on function public.put_bit(text, text, text), public.my_bits(text), public.drop_bit(uuid) from public, anon, authenticated;
grant execute on function public.put_bit(text, text, text), public.my_bits(text), public.drop_bit(uuid) to authenticated;
commit;
select '1つ目が入りました' as "結果";
