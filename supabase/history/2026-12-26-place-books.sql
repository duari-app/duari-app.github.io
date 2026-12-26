-- ===== みんなの日記：場所に、題のついた本が何冊も並ぶ（2026-12-26 ユーザー決定）=====
-- 本の表。landmark_notes.book が空の日記は、どの場所にもある「（場所の名前）の日記」の本に入る（前からの日記もここ）
create table public.landmark_books(
  id uuid default gen_random_uuid() primary key,
  landmark_id uuid not null references public.landmarks(id) on delete cascade,
  author uuid, -- 作った人。題を消したとき・アカウントを消したときは空
  title text not null check (char_length(title) between 1 and 20),
  day date not null,
  at timestamptz not null default now(),
  hidden boolean not null default false
);
alter table public.landmark_books enable row level security;
revoke all on public.landmark_books from anon, authenticated; -- 読むのも書くのも、下の関数だけ
create unique index landmark_books_title on public.landmark_books (landmark_id, public._lm_norm(lower(title))) where author is not null;
create index landmark_books_author on public.landmark_books (author, at);
alter table public.landmark_notes add column book uuid references public.landmark_books(id) on delete cascade;
create index landmark_notes_book on public.landmark_notes (book, at);

-- 題にも、日記と同じ言葉のチェック（連絡先・仕事のさそい・使えない言葉）。運営に見える題も止める
do $$ declare d text := pg_get_functiondef('public._safe_guard()'::regprocedure); k text := 'if tg_table_name = ''landmark_notes'' or c = ''bio''';
begin
  if strpos(d, k) = 0 then raise exception '_safe_guard が思っていた形とちがいます'; end if;
  execute replace(d, k, 'if tg_table_name = ''landmark_books'' and not is_admin() and lower(normalize(v, NFKC)) ~ ''管理人|運営|事務局|duari'' then raise exception ''この題は使えません''; end if;
      if tg_table_name in (''landmark_notes'', ''landmark_books'') or c = ''bio''');
end $$;
create trigger ng before insert on public.landmark_books for each row execute function public._ng_guard('title');
create trigger safe before insert on public.landmark_books for each row execute function public._safe_guard('title');

-- 日記が1つもなくなった本は、消える
create function public._book_gone() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.book is not null then
    delete from landmark_books b where b.id = old.book and not exists(select 1 from landmark_notes where book = b.id); end if;
  return null;
end $$;
create trigger book_gone after delete on public.landmark_notes for each row execute function public._book_gone();

-- 読める本か（隠された本・ブロックした人の本は、中の日記ごと見えない）
create function duari_in.book_ok(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p is null or exists(select 1 from landmark_books b where b.id = p and not b.hidden and (b.author is null or not duari_in.lm_blocked(b.author)))
$$;
drop policy r on public.landmark_notes;
create policy r on public.landmark_notes for select to authenticated
  using (
    is_admin()
    or (author = (select auth.uid()))
    or (is_approved()
      and (not hidden)
      and (exists (select 1 from landmark_presence lp where ((lp.landmark_id = landmark_notes.landmark_id) and (lp.user_id = (select auth.uid())) and (lp.until > now()))))
      and (not duari_in.lm_blocked(author))
      and duari_in.book_ok(book)));

create or replace function public.landmark_counts() returns table(landmark_id uuid, n bigint, last_at timestamptz)
language sql stable security definer set search_path = public as $$
  select ln.landmark_id, count(*), max(ln.at) from landmark_notes ln
  where public.is_approved() and not ln.hidden and not duari_in.lm_blocked(ln.author) and duari_in.book_ok(ln.book) group by ln.landmark_id
$$;

-- 場所に並ぶ本。題が見えるのは、その場所にいる人・自分が書いた本・管理人だけ（ポリシー第3条のとおり）。ほかの人には冊数だけ
create function public.landmark_shelf(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := _me(); ad boolean := is_admin(); op boolean;
begin
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
  op := ad or exists(select 1 from landmark_presence where landmark_id = p_id and user_id = me and until > now());
  return (with x as (
    select b.id, b.title, b.hidden, coalesce(b.author = me, false) mine,
      (select count(*) from landmark_notes n where n.book = b.id and (ad or n.author = me or (not n.hidden and not duari_in.lm_blocked(n.author)))) n,
      exists(select 1 from landmark_notes n where n.book = b.id and n.author = me) wrote,
      (select max(n.at) from landmark_notes n where n.book = b.id) last
    from landmark_books b where b.landmark_id = p_id and (ad or duari_in.book_ok(b.id)))
    select jsonb_build_object('total', count(*), 'made', exists(select 1 from landmark_books where author = me and at > now() - interval '24 hours'), 'books', coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'n', n, 'mine', mine, 'hidden', hidden) order by last desc)
      filter (where op or wrote), '[]')) from (select * from x where n > 0 order by last desc limit 300) x);
end $$;

-- 書く。題（p_title）があれば新しい本を作り、その1行目に置く。1冊に1日1回・24時間で5つまで・本は24時間に1冊まで
drop function public.write_landmark_note(uuid, text);
create function public.write_landmark_note(p_id uuid, p_body text, p_book uuid default null, p_title text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nm text := _need_profile(); b text := left(trim(coalesce(p_body, '')), 200); today date; k uuid := p_book;
  t text := trim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
begin
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
  if is_banned(me) then raise exception '管理人によって利用が止められています'; end if;
  if b = '' then raise exception 'なにか書いてから置きましょう'; end if;
  if not exists(select 1 from landmark_presence where landmark_id = p_id and user_id = me and until > now()) then
    raise exception 'この場所の近くでだけ書けます'; end if;
  perform pg_advisory_xact_lock(hashtext('lm' || me));
  begin today := (now() at time zone (select coalesce(tz, 'Asia/Tokyo') from profiles where id = me))::date; exception when others then today := (now() at time zone 'Asia/Tokyo')::date; end;
  if p_title is not null then
    if t = '' then raise exception '題を書いてください'; end if;
    if char_length(t) > 20 then raise exception '題は20字までです'; end if;
    if not is_admin() and exists(select 1 from landmark_books where author = me and at > now() - interval '24 hours') then
      raise exception '本を作れるのは、1日1冊までです。また明日どうぞ'; end if;
    if exists(select 1 from landmarks where id = p_id and _lm_norm(lower(name || 'の日記')) = _lm_norm(lower(t))) then raise exception '同じ題の本があります'; end if;
    begin
      insert into landmark_books(landmark_id, author, title, day) values (p_id, me, t, today) returning id into k;
    exception when unique_violation then raise exception '同じ題の本があります'; end;
  elsif k is not null and not exists(select 1 from landmark_books where id = k and landmark_id = p_id and duari_in.book_ok(id)) then
    raise exception 'この本は見つかりません';
  end if;
  if exists(select 1 from landmark_notes where landmark_id = p_id and author = me and day = today and book is not distinct from k) then
    raise exception 'この本には今日もう書きました。また明日どうぞ'; end if;
  if not is_admin() and (select count(*) from landmark_notes where author = me and at > now() - interval '24 hours') >= 5 then
    raise exception '1日に書けるのは5つまでです。また明日どうぞ'; end if;
  insert into landmark_notes(landmark_id, author, author_name, body, day, book) values (p_id, me, nm, b, today, k);
  return k;
end $$;

-- 自分で作った本：ほかの人の日記がなければ本ごと消す。あれば題だけを消す
create function public.delete_my_lm_book(p_book uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  if not exists(select 1 from landmark_books where id = p_book and author = me) then raise exception 'この本は見つかりません'; end if;
  if exists(select 1 from landmark_notes where book = p_book and author <> me) then
    update landmark_books set author = null, title = '題のない本' where id = p_book;
  else delete from landmark_notes where book = p_book; end if;
end $$;

create function public.report_landmark_book(p_book uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); b landmark_books;
begin
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
  select * into b from landmark_books where id = p_book;
  if not found then raise exception 'この本は見つかりません'; end if;
  if exists(select 1 from reports where reporter = me and kind = 'book' and ref = p_book and not handled) then return; end if;
  perform _report_ok(me);
  insert into reports(reporter, author, reason, excerpt, kind, ref) values (me, b.author, left(coalesce(p_reason, ''), 60), b.title, 'book', p_book);
end $$;

create function public.admin_toggle_lm_book(p_book uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b landmark_books;
begin
  perform _need_admin();
  update landmark_books set hidden = not hidden where id = p_book returning * into b;
  if found then perform _alog('lm_toggle', b.author, null, case when b.hidden then '本を隠した：' else '本をもどした：' end || b.title); end if;
end $$;

create or replace function public.admin_lm_recent(p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _need_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'lm', l.name, 'lmid', l.id, 'author', n.author, 'name', n.author_name,
      'body', n.body, 'at', n.at, 'hidden', n.hidden, 'book', b.id, 'title', b.title, 'bhidden', coalesce(b.hidden, false)) order by n.at desc)
    from (select * from landmark_notes order by at desc limit greatest(1, least(500, p_limit))) n join landmarks l on l.id = n.landmark_id
      left join landmark_books b on b.id = n.book), '[]'::jsonb);
end $$;

-- ほかの関数：書く窓口・アカウントを消す・人をまとめる・通報の一覧・控え
do $$ declare r record; d text;
begin
  for r in select * from (values
    ('say', 'perform write_landmark_note((a->>''p_id'')::uuid, a->>''p_body'')', 'r := to_jsonb(write_landmark_note((a->>''p_id'')::uuid, a->>''p_body'', (a->>''p_book'')::uuid, a->>''p_title''))'),
    ('delete_my_account', 'delete from landmark_notes where author = me;', 'update landmark_books set author = null, title = ''題のない本'' where author = me;
  delete from landmark_notes where author = me;'),
    ('admin_merge_users', 'update landmark_notes set author = p_to where author = p_from;', 'update landmark_notes set author = p_to where author = p_from;
  update landmark_books set author = p_to where author = p_from;'),
    ('admin_report_state', 'x.hidden, false)', 'x.hidden, (select b.hidden from landmark_books b where r.kind = ''book'' and b.id = r.ref), false)'),
    ('admin_export', '''landmark_notes'', (', '''landmark_books'', (select coalesce(jsonb_agg(to_jsonb(b)), ''[]'') from landmark_books b),
    ''landmark_notes'', (')) v(f, a, b)
  loop
    select pg_get_functiondef(oid) into strict d from pg_proc where pronamespace = 'public'::regnamespace and proname = r.f;
    if strpos(d, r.a) = 0 then raise exception '% が思っていた形とちがいます', r.f; end if;
    execute replace(d, r.a, r.b);
  end loop;
end $$;

revoke execute on function public._book_gone(), public.landmark_shelf(uuid), public.write_landmark_note(uuid, text, uuid, text), public.delete_my_lm_book(uuid),
  public.report_landmark_book(uuid, text), public.admin_toggle_lm_book(uuid), duari_in.book_ok(uuid) from public, anon, authenticated;
grant execute on function public.landmark_shelf(uuid), public.delete_my_lm_book(uuid), public.report_landmark_book(uuid, text),
  public.admin_toggle_lm_book(uuid), duari_in.book_ok(uuid) to authenticated;
