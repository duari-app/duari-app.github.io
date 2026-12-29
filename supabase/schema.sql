-- =============================================================
-- Duari のデータベースの設計書（本番と同じ内容。2026-12-24 に作り直し）
--
-- ・空の Supabase に、1回だけ流して作るためのもの。本番には流さない。
-- ・本番を直すときは、日付つきの小さな SQL を作って流し、この設計書も同じ形に直す。
-- ・書きこみは、すべて関数（security definer）を通す。表は読むだけ。
-- ・名前が _ で始まる関数と、duari_in の中の関数は、中でだけ使う。
--
-- 秘密の値（管理人の合言葉・写真の合い鍵・通知の合い鍵）は、ここには書かない。
-- 作ったあとに入れる物は、いちばん下にまとめてある。
-- =============================================================

do $$ begin
  if to_regclass('public.diaries') is not null then
    raise exception 'もう作ってあります。設計書は、空のデータベースにだけ流してください'; end if;
end $$;

create extension if not exists pgcrypto with schema extensions;
create schema if not exists duari_in;

-- リアクションに使える絵文字か。並びの5つの名前か、絵文字ちょうど1つ
create or replace function duari_in.emoji_ok(t text) returns boolean
language sql immutable set search_path = pg_catalog as $$
  -- 絵文字1つだけ（国旗・数字の絵文字・つなげて1つになる絵文字も）。文字は通さない
  select t in ('heart','good','laugh','wow','sad') or (char_length(t) <= 12 and t ~ ('^(?:[\U0001F1E6-\U0001F1FF]{2}|[0-9#*]\uFE0F?\u20E3|\U0001F3F4[\U000E0061-\U000E007A]{2,6}\U000E007F|'
    || e || '(?:\u200D' || e || ')*)$'))
  from (select '[\u00A9\u00AE\u203C\u2049\u2122\u2139\u2194-\u21AA\u231A-\u23FF\u24C2\u25AA-\u25FE\u2600-\u27BF\u2934\u2935\u2B05-\u2B55\u3030\u303D\u3297\u3299\U0001F004-\U0001F1E5\U0001F200-\U0001F3FA\U0001F400-\U0001FAFF]\uFE0F?[\U0001F3FB-\U0001F3FF]?\uFE0F?' e) x
$$;


-- =============================================================
-- 表：人とアカウント
-- =============================================================

-- プロフィール（ペンネーム・写真アイコン・タイムゾーン）
create table public.profiles(
  id uuid primary key,
  name text not null check ((char_length(name) >= 1) and (char_length(name) <= 16)),
  photo text,
  tz text,
  cc text,
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  bio text constraint profiles_bio_len check ((bio is null) or (char_length(bio) <= 100)),
  handle text constraint profiles_handle_ok check ((handle is null) or ((handle ~ '^[a-z0-9_][a-z0-9_.]{2,18}[a-z0-9_]$') and (handle !~ '\.\.'))),
  tz_hold text,
  tz_hold_until timestamptz
);

-- 生まれた年と月を本人の記録として1回だけ保存する（あとから変えられない。変えるのは管理人だけ）。
-- だれも表から直接は読めず、関数だけが使う。知らない人とつながる3つの入口（random_match・ask_exchange・answer_ask）で18歳未満を断る。
create table public.birthdays(
  user_id uuid primary key,
  y int not null check ((y >= 1900) and (y <= 2100)),
  m int not null check ((m >= 1) and (m <= 12)),
  at timestamptz not null default now()
);

-- 利用規約とプライバシーポリシーへの同意（ver＝どの版か）
create table public.agreements(
  user_id uuid primary key,
  ver int not null,
  at timestamptz not null default now()
);

-- ブロック（blocker がした人）
create table public.blocks(
  blocker uuid not null,
  blocked uuid not null,
  at timestamptz not null default now(),
  primary key (blocker, blocked)
);

-- 管理人が止めた人（until が空なら、もどすまで）
create table public.bans(
  user_id uuid primary key,
  at timestamptz not null default now(),
  until timestamptz,
  is_out boolean not null default false
);

-- 管理人（最初の1人は管理人の合言葉で、2人目からは管理人の招待の合言葉で）
create table public.admins(
  user_id uuid primary key,
  at timestamptz not null default now(),
  invited_by uuid
);

-- 管理人になるための秘密の合言葉（ハッシュだけを保存）
create table public.admin_secret(
  id int default 1 primary key check (id = 1),
  hash text not null
);

-- 管理人の招待の合言葉（ハッシュだけを保存。合言葉そのものは保存しない）
create table public.admin_invite_codes(
  id bigint generated always as identity primary key,
  hash text not null unique,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_by uuid,
  used_at timestamptz,
  revoked boolean not null default false
);

-- 招待制：使える人（合言葉・リンクで参加した人、招待の合言葉を使った人、管理人）
create table public.app_members(
  user_id uuid primary key,
  via text,
  at timestamptz not null default now()
);

-- 管理人が出す「招待の合言葉」
create table public.app_invites(
  code text primary key check (code ~ '^[A-Z0-9]{6}$'),
  uses_left int not null default 1,
  created_at timestamptz not null default now()
);

-- アプリの設定（メンテナンス中の表示など）。読むのは誰でも、変えるのは管理人だけ
create table public.app_settings(
  key text primary key,
  value jsonb not null,
  at timestamptz not null default now()
);

-- 合言葉の当てずっぽう対策（まちがえた回数）
create table public.join_fails(
  user_id uuid not null,
  at timestamptz not null default now()
);

-- さがした回数（使いすぎを止めるためだけ。1時間より古い分は消える）
create table public.handle_finds(
  user_id uuid not null,
  at timestamptz not null default now()
);


-- =============================================================
-- 表：ノート
-- =============================================================

-- ノート（1冊＝1か月）
create table public.diaries(
  id uuid default gen_random_uuid() primary key,
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  mode text not null check (mode in ('pair', 'group', 'random')),
  max_members int not null default 2 check ((max_members >= 1) and (max_members <= 10)),
  delivery text not null default 'now' check (delivery in ('now', 'slow')),
  vol int not null default 1,
  prev_id uuid references public.diaries(id) on delete set null,
  next_id uuid references public.diaries(id) on delete set null,
  created_by uuid,
  created_at timestamptz not null default now(),
  closed boolean not null default false,
  closed_by uuid,
  closed_by_admin boolean not null default false,
  closed_reason text,
  closed_at timestamptz,
  tz text,
  cc text,
  gname text,
  gcolor text,
  start_date date,
  is_test boolean not null default false,
  left_members jsonb not null default '[]'::jsonb,
  skip_days int default 1
);

-- ノートのメンバー（pos の順に番が回る）
create table public.diary_members(
  diary_id uuid not null references public.diaries(id) on delete cascade,
  user_id uuid not null,
  nick text,
  pos int not null,
  joined_at timestamptz not null default now(),
  primary key (diary_id, user_id)
);

-- 日記（ページの中の1人分）
create table public.pages(
  id bigint generated always as identity primary key,
  diary_id uuid not null references public.diaries(id) on delete cascade,
  n int not null,
  day int not null,
  author uuid not null,
  body text not null default '' check (char_length(body) <= 400),
  date date not null,
  at timestamptz not null default now(),
  deliver_at timestamptz not null default now(),
  topic text,
  weather text,
  tz text,
  cc text,
  photo text,
  ai boolean not null default false,
  hidden boolean not null default false,
  pushed boolean not null default false,
  constraint pages_diary_id_n_key unique (diary_id, n)
);

-- 管理人が非表示にした日記の本文（管理人だけ読める）
create table public.hidden_pages(
  page_id bigint primary key references public.pages(id) on delete cascade,
  body text,
  photo text,
  at timestamptz not null default now()
);

-- ノートの日記へのリアクション（絵文字1つ。前は自撮りも）
create table public.page_reactions(
  page_id bigint not null references public.pages(id) on delete cascade,
  user_id uuid not null,
  kind text check (duari_in.emoji_ok(kind)),
  photo text,
  at timestamptz not null default now(),
  primary key (page_id, user_id)
);

-- どこまで読んだか
create table public.reads(
  user_id uuid not null,
  key text not null check (length(key) <= 40),
  at timestamptz not null default now(),
  primary key (user_id, key)
);

-- 催促（そっと知らせる）：1人1ノート1日1回
create table public.nudges(
  diary_id uuid not null references public.diaries(id) on delete cascade,
  from_user uuid not null,
  day date not null,
  primary key (diary_id, from_user, day)
);

-- ノートへの招待：空きのある友だちとのノート（2人・グループ）に、おたがいにフォローしている友だちを誘う
create table public.diary_invites(
  id uuid default gen_random_uuid() primary key,
  diary_id uuid not null,
  from_user uuid not null,
  to_user uuid not null,
  status text not null default 'wait',
  at timestamptz not null default now(),
  answered_at timestamptz
);

-- 知らない人モードの待ちノート
create table public.match_waits(
  diary_id uuid primary key references public.diaries(id) on delete cascade,
  by_user uuid not null,
  at timestamptz not null default now()
);

-- みんなの日記から送る、交換日記の申しこみ
create table public.exchange_asks(
  id uuid default gen_random_uuid() primary key,
  from_user uuid not null,
  to_user uuid not null,
  note_id uuid,
  status text not null default 'wait' check (status in ('wait', 'ok', 'no')),
  diary_id uuid references public.diaries(id) on delete set null,
  at timestamptz not null default now(),
  answered_at timestamptz
);


-- =============================================================
-- 表：手紙（デイリーレター）
-- =============================================================

-- 開封タブ：デイリーレター（1日1回）。ノートでつながる友だち全員に見え、自分も書いた日だけ21時（自分の国の時刻）にひらく
create table public.daily_posts(
  id uuid default gen_random_uuid() primary key,
  author uuid not null,
  day date not null,
  body text not null check ((char_length(body) >= 1) and (char_length(body) <= 200)),
  photo text,
  at timestamptz not null default now(),
  hidden boolean not null default false,
  is_test boolean not null default false,
  pushed boolean not null default false, -- 開封のあとに届いた手紙の通知を、調べ終えたか
  open boolean not null default false, -- 公開のアカウントで書いた手紙（友だちの友だちまで読める）
  constraint daily_posts_author_day_key unique (author, day)
);

-- 手紙にためる「1日の断片」。時刻つきの一言と写真。1日5つ、写真は3枚まで（2026-12-25 ユーザー決定）
-- 21時（書いた人の国の時刻）に、その日の分が1通の手紙（daily_posts）になる。手紙になったあとも、並びと写真はここから読む
create table public.daily_bits(
  id uuid default gen_random_uuid() primary key,
  author uuid not null,
  day date not null,
  tm time not null, -- 書いた人の国の時刻
  body text not null default '' check (char_length(body) <= 200),
  photo text,
  at timestamptz not null default now(),
  is_test boolean not null default false,
  more boolean not null default false, -- ひらいたあとに書き足した、手紙のつづき
  check (body <> '' or photo is not null)
);

-- デイリーレターのリアクションとコメント（2026-12-20 ユーザー要望）
-- 見えるのは、その手紙がひらいて読める人だけ（書いた本人・相互フォローで同じ日に書いた人）
create table public.daily_reactions(
  post_id uuid not null references public.daily_posts(id) on delete cascade,
  user_id uuid not null,
  kind text,
  at timestamptz not null default now(),
  photo text,
  primary key (post_id, user_id)
);

-- 手紙へのコメント
create table public.daily_comments(
  id uuid default gen_random_uuid() primary key,
  post_id uuid not null references public.daily_posts(id) on delete cascade,
  user_id uuid not null,
  body text not null check ((char_length(body) >= 1) and (char_length(body) <= 200)),
  at timestamptz not null default now(),
  pushed boolean not null default false
);

-- 公開にしている人（ここにいない人は非公開＝南京錠）。at＝公開にした時。その前に書いた手紙は出さない（2026-12-25 ユーザー決定）
create table public.open_accounts(
  user_id uuid primary key,
  at timestamptz not null default now()
);

-- 手紙を見せない相手
create table public.restricts(
  owner uuid not null,
  target uuid not null,
  at timestamptz not null default now(),
  primary key (owner, target)
);


-- =============================================================
-- 表：友だち
-- =============================================================

-- フォロー（相互フォローの人にだけ「デイリーレター」が見える）と制限（2026-12-16 ユーザー決定）
create table public.follows(
  follower uuid not null,
  followee uuid not null,
  at timestamptz not null default now(),
  primary key (follower, followee),
  constraint follows_check check ((follower <> followee))
);

-- ことわった相手。相手には伝えない（相手の画面では「リクエスト中」のまま）
create table public.friend_declines(
  owner uuid not null,
  target uuid not null,
  at timestamptz not null default now(),
  primary key (owner, target)
);

-- 送った記録（1日の数と、スマホの通知に使う）。kind: ask=リクエスト、ok=友だちになった
create table public.friend_events(
  id bigint generated always as identity primary key,
  from_user uuid not null,
  to_user uuid not null,
  kind text not null,
  at timestamptz not null default now(),
  pushed boolean not null default false
);

-- 友だちをさそうリンク
create table public.friend_links(
  user_id uuid primary key,
  code text not null unique,
  at timestamptz not null default now()
);

-- おすすめから外した人
create table public.suggest_hides(
  owner uuid not null,
  target uuid not null,
  at timestamptz not null default now(),
  primary key (owner, target)
);


-- =============================================================
-- 表：みんなの日記
-- =============================================================

-- 場所
create table public.landmarks(
  id uuid default gen_random_uuid() primary key,
  okey text not null unique,
  name text not null,
  lat float8 not null,
  lng float8 not null,
  radius_m int not null default 30000200, -- 3千万を足した数は、距離の制限なし（2026-12-27。戻すと200）
  created_by uuid,
  created_at timestamptz not null default now()
);

-- 場所に書いた日記
create table public.landmark_notes(
  id uuid default gen_random_uuid() primary key,
  landmark_id uuid not null references public.landmarks(id) on delete cascade,
  author uuid not null,
  author_name text not null,
  body text not null check ((char_length(body) >= 1) and (char_length(body) <= 200)),
  day date not null,
  at timestamptz not null default now(),
  hidden boolean not null default false
);

-- その場所にいると確かめた人（30分）
create table public.landmark_presence(
  landmark_id uuid not null references public.landmarks(id) on delete cascade,
  user_id uuid not null,
  until timestamptz not null,
  primary key (landmark_id, user_id)
);

-- みんなの日記へのリアクション
create table public.lm_reactions(
  note_id uuid not null references public.landmark_notes(id) on delete cascade,
  user_id uuid not null,
  kind text not null check (kind in ('heart', 'good', 'laugh', 'wow', 'sad')),
  at timestamptz not null default now(),
  primary key (note_id, user_id)
);

-- みんなの日記のお気に入り（近くにいなくても入れられる）
create table public.lm_favs(
  user_id uuid not null,
  landmark_id uuid not null references public.landmarks(id) on delete cascade,
  at timestamptz not null default now(),
  primary key (user_id, landmark_id)
);

-- 地図の駅・名所（日本の主要なものだけ。中身は supabase/pois_jp.sql で入れる）
create table public.pois(
  id text primary key,
  name text not null,
  lat float8 not null,
  lng float8 not null,
  kind text not null
);

-- 地図の名所の追加・削除（元のリストから消したものは pois_removed に覚えておく）
create table public.pois_removed(
  id text primary key,
  name text,
  at timestamptz not null default now()
);


-- =============================================================
-- 表：写真（Cloudflare に置いた分の控え）
-- =============================================================

-- 写真を Cloudflare に置く設定と合い鍵
create table public._photo_cfg(
  one boolean default true primary key check (one),
  k text not null,
  on_ boolean not null default false,
  boxes int not null default 10,
  url text not null,
  since timestamptz not null default now()
);

-- 箱ごとの、使っている大きさ
create table public._photo_box(
  n int primary key,
  bytes bigint not null default 0
);

-- Cloudflare に置いた写真の一覧
create table public.photo_files(
  path text primary key,
  owner uuid not null,
  box int not null,
  size int not null,
  at timestamptz not null default now(),
  gc int not null default 0
);


-- =============================================================
-- 表：お知らせと通知
-- =============================================================

-- その人だけへの知らせ
create table public.notices(
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null,
  kind text not null,
  body text not null,
  seen boolean not null default false,
  at timestamptz not null default now(),
  pushed boolean not null default false,
  url text
);

-- 全員へのお知らせ
create table public.announcements(
  id uuid default gen_random_uuid() primary key,
  key text unique,
  title text not null check ((char_length(title) >= 1) and (char_length(title) <= 60)),
  body text not null check ((char_length(body) >= 1) and (char_length(body) <= 1000)),
  at timestamptz not null default now(),
  pushed boolean not null default false
);

-- 通知の届け先
create table public.push_subs(
  endpoint text primary key,
  user_id uuid not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- 通知：切った種類だけを覚える（行がない人は、いままでどおり全部届く）
create table public.push_prefs(
  user_id uuid primary key,
  off text[] not null default '{}'::text[]
);

-- 21時の通知を、その日に送ったか
create table public.push_daily(
  user_id uuid not null,
  day date not null,
  primary key (user_id, day)
);

-- 20時の書き忘れなど、種類ごとの通知を、その日に送ったか
create table public.push_daily_k(
  user_id uuid not null,
  day date not null,
  kind text not null,
  primary key (user_id, day, kind)
);

-- 4) 通知の順番待ちの列。送る分をいったんここに入れ、少しずつ取り出して送る（人数が多くても切れない）
create table public.push_queue(
  id bigint generated always as identity primary key,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  title text,
  body text,
  url text,
  tag text,
  made_at timestamptz not null default now(),
  taken_at timestamptz,
  tries int not null default 0
);


-- =============================================================
-- 表：通報と見守り
-- =============================================================

-- 通報
create table public.reports(
  id uuid default gen_random_uuid() primary key,
  reporter uuid not null,
  diary_id uuid references public.diaries(id) on delete set null,
  page_n int,
  author uuid,
  reason text not null,
  excerpt text,
  handled boolean not null default false,
  at timestamptz not null default now(),
  lm_note uuid,
  kind text,
  pushed boolean not null default false,
  ref uuid,
  context jsonb
);

-- 注視（2026-12-24 ユーザー決定「注視＋通報で前後も読む」）：闇バイト・薬物などの文を止めた回数だけを数える。書いた文は残さない
-- 押し直しで増えないように、10分に1回まで。30日で3回になったら、知らない人とつながれなくして、管理人に知らせる
create table public.watch_hits(
  id bigint generated always as identity primary key,
  user_id uuid not null,
  at timestamptz not null default now()
);

-- 3：通報に関わる記録を1年残す（プライバシーポリシーの新しい版が始まる日から）
create table public.kept(
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid not null,
  kind text not null,
  ref uuid,
  diary_id uuid,
  n int,
  body text,
  photo text,
  mail text
);

-- 退会させた人のメール（ハッシュだけ。作り直しを断る）
create table public.ban_mails(
  user_id uuid primary key,
  hash text not null
);


-- =============================================================
-- 表：管理人
-- =============================================================

-- 対応の記録
create table public.admin_log(
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  action text not null,
  target_user uuid,
  target_diary uuid,
  detail text,
  by_user uuid default auth.uid()
);

-- テストモードの管理人（off＝何日進めたか）
create table public.admin_test(
  user_id uuid primary key,
  started_at timestamptz not null default now(),
  off int not null default 0
);

-- ストアの審査で使うアカウント（owner が空の人）と、その人にだけ見える見本の友だち（owner＝審査用のアカウント）
create table public.review_users(
  user_id uuid primary key,
  owner uuid
);

-- 先に作った表から、あとの表を指すもの
alter table public.birthdays add constraint birthdays_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade;
alter table public.agreements add constraint agreements_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade;
alter table public.reads add constraint reads_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade;
alter table public.exchange_asks add constraint exchange_asks_note_id_fkey foreign key (note_id) references public.landmark_notes(id) on delete set null;
alter table public.friend_declines add constraint friend_declines_owner_fkey foreign key (owner) references auth.users(id) on delete cascade;
alter table public.friend_declines add constraint friend_declines_target_fkey foreign key (target) references auth.users(id) on delete cascade;
alter table public.friend_events add constraint friend_events_from_user_fkey foreign key (from_user) references auth.users(id) on delete cascade;
alter table public.friend_events add constraint friend_events_to_user_fkey foreign key (to_user) references auth.users(id) on delete cascade;
alter table public.friend_links add constraint friend_links_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade;
alter table public.watch_hits add constraint watch_hits_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade;


-- =============================================================
-- 索引（探すのを速くする）
-- =============================================================

create index daily_comments_post on public.daily_comments (post_id, at);
create index daily_comments_unpushed_idx on public.daily_comments (post_id) where (pushed = false);
create index daily_posts_unpushed_idx on public.daily_posts (at) where (pushed = false);
create index daily_posts_photo_idx on public.daily_posts (photo) where (photo is not null);
create index daily_bits_author_idx on public.daily_bits (author, day);
create index daily_bits_more_idx on public.daily_bits (at) where more;
create index daily_bits_day_idx on public.daily_bits (day);
create index daily_bits_photo_idx on public.daily_bits (photo) where (photo is not null);
create index daily_reactions_photo_idx on public.daily_reactions (photo) where (photo is not null);
create index diaries_next_id_idx on public.diaries (next_id);
create index diaries_prev_id_idx on public.diaries (prev_id);
create unique index diary_invites_wait on public.diary_invites (diary_id, to_user) where (status = 'wait'::text);
create index diary_members_user on public.diary_members (user_id);
create index exchange_asks_diary_idx on public.exchange_asks (diary_id);
create index exchange_asks_from on public.exchange_asks (from_user, at desc);
create index exchange_asks_note_idx on public.exchange_asks (note_id);
create index exchange_asks_to on public.exchange_asks (to_user, status);
create index friend_declines_target_idx on public.friend_declines (target);
create index friend_events_from on public.friend_events (from_user, at);
create index friend_events_to_idx on public.friend_events (to_user);
create index friend_events_wait on public.friend_events (id) where (not pushed);
create index handle_finds_idx on public.handle_finds (user_id, at);
create index join_fails_user on public.join_fails (user_id, at);
create index kept_photo on public.kept (photo);
create index kept_ref on public.kept (ref);
create index landmark_notes_author_day_idx on public.landmark_notes (author, day);
create index landmark_notes_lm on public.landmark_notes (landmark_id, at desc);
create index lm_favs_landmark_idx on public.lm_favs (landmark_id);
create index notices_unpushed_idx on public.notices (user_id) where (pushed = false);
create index notices_user on public.notices (user_id);
create index page_reactions_photo_idx on public.page_reactions (photo) where (photo is not null);
create index pages_author_date_idx on public.pages (author, date);
create index pages_photo_idx on public.pages (photo) where (photo is not null);
create index pages_unpushed_idx on public.pages (deliver_at) where (pushed = false);
create index photo_files_owner on public.photo_files (owner, at);
create unique index profiles_handle_key on public.profiles (handle);
create index reports_diary_idx on public.reports (diary_id);
create index watch_hits_u on public.watch_hits (user_id, at);

set check_function_bodies = off;  -- 関数どうしの順番を気にせずに作る


-- =============================================================
-- 仕組み：土台（だれか・いつか）
-- =============================================================

create or replace function public._me() returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'ログインしていません'; end if;
  if not exists(select 1 from auth.users where id = auth.uid()) then raise exception 'ログインしていません'; end if;
  return auth.uid();
end $$;

create or replace function public._now() returns timestamptz
language sql stable security definer set search_path = public as $$
  select now() + make_interval(days => coalesce((select t.off from admin_test t where t.user_id = auth.uid()), 0))
$$;

create or replace function public._valid_tz(p text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or p = '' or length(p) > 64 then return null; end if;
  if p !~ '^([A-Za-z_]+(/[A-Za-z_-]+)*|EST5EDT|CST6CDT|MST7MDT|PST8PDT|Etc/GMT([+]([0-9]|1[0-2])|-([0-9]|1[0-4])))$' then return null; end if;
  perform now() at time zone p;
  return p;
exception when others then return null;
end $$;

create or replace function public._base_tz(d diaries) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(d.tz,
    (select p.tz from diary_members m join profiles p on p.id = m.user_id where m.diary_id = d.id order by m.pos limit 1),
    'Asia/Tokyo')
$$;

create or replace function public._local_day(p_tz text) returns date
language plpgsql stable set search_path = public as $$
begin return (_now() at time zone coalesce(nullif(p_tz, ''), 'Asia/Tokyo'))::date;
exception when others then return (_now() at time zone 'Asia/Tokyo')::date; end $$;

create or replace function public._today(d diaries, p_offset int default 0) returns date
language sql stable set search_path = public as $$
  select ((now() + make_interval(days => coalesce(p_offset, 0))) at time zone public._base_tz(d))::date
$$;

create or replace function public._month_end(p date) returns date
language sql immutable set search_path = public as $$
  select (date_trunc('month', p) + interval '1 month - 1 day')::date
$$;

create or replace function public._tz_hold() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.tz <> old.tz then
    new.tz_hold := old.tz;
    if old.tz_hold_until > now() and now() at time zone old.tz_hold < now() at time zone old.tz then new.tz_hold := old.tz_hold; end if;
    new.tz_hold_until := now() + interval '24 hours';
  end if;
  return new;
end $$;

-- アカウント（メール＋パスワード）を作るまで使えないようにする（2026-12-20 ユーザー決定）
-- 匿名ログインのままでは、データの読み書き・関数・写真のどれも使えない。データは消さない（アカウントをつくると同じidのまま引き継がれる）。
create or replace function public._has_account() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true),'')::jsonb->>'is_anonymous','false') <> 'true'
$$;

create or replace function public._need_approved() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
end $$;

create or replace function public._need_profile() returns text
language plpgsql stable security definer set search_path = public as $$
declare n text;
begin
  select name into n from profiles where id = public._me();
  if n is null then raise exception '先にペンネームを決めてください'; end if;
  if public.is_banned(auth.uid()) and not public.is_admin() then
    raise exception '管理人によって利用が止められています。いまは書けません';
  end if;
  if not exists(select 1 from agreements where user_id = auth.uid() and ver >= 3) then
    raise exception 'Duariをとじて、もう一度ひらいてください';
  end if;
  return n;
end $$;

create or replace function public._need_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception '管理人だけができる操作です'; end if;
end $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from admins where user_id = auth.uid())
$$;

create or replace function public.is_approved() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from app_members where user_id = auth.uid()) or public.is_admin()
$$;

create or replace function public.is_banned(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from bans where user_id = p_user and (until is null or until > now()))
$$;

create or replace function public.is_member(p_diary uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from diary_members where diary_id = p_diary and user_id = auth.uid())
$$;

-- 写真の置き場所（文字列）から、メンバーかどうかを調べる
create or replace function public.is_member_txt(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then exists(select 1 from diary_members where diary_id = p::uuid and user_id = auth.uid())
    else false end
$$;

-- 1 管理人は、ノートを読めない。読めるのは、通報に写した文と、その日記の写真だけ
create or replace function public.admin_can(p_diary uuid) returns boolean
language sql immutable set search_path = public as $$ select false $$;

create or replace function public.admin_can_txt(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.admin_can(p::uuid) else false end
$$;

-- REST とすべての関数（rpc）の入口で止める（PostgREST の pre-request）
create or replace function public.check_request() returns void
language plpgsql stable set search_path = '' as $$
declare c jsonb := nullif(current_setting('request.jwt.claims', true),'')::jsonb;
begin
  if c is not null and c->>'role' = 'authenticated' and coalesce(c->>'is_anonymous','false') = 'true' then
    raise exception 'account_required' using errcode = '42501', hint = 'アカウントをつくってから使えます';
  end if;
end $$;

create or replace function public._alog(p_action text, p_user uuid, p_diary uuid, p_detail text) returns void
language sql security definer set search_path = public as $$
  insert into admin_log(action, target_user, target_diary, detail) values (p_action, p_user, p_diary, left(p_detail, 300))
$$;

create or replace function public._notify(p_user uuid, p_kind text, p_body text) returns void
language sql security definer set search_path = public as $$
  insert into notices(user_id, kind, body) values (p_user, p_kind, p_body)
$$;

create or replace function public._gen_code() returns text
language plpgsql set search_path = public as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; s text; i int;
begin
  loop
    s := '';
    for i in 1..6 loop s := s || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
    exit when not exists(select 1 from public.diaries where code = s);
  end loop;
  return s;
end $$;

-- 2点間の距離（メートル）
create or replace function public._dist_m(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision) returns double precision
language sql immutable set search_path = public as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
$$;


-- =============================================================
-- 仕組み：アカウントとプロフィール
-- =============================================================

-- 自分の状態（使えるか・管理人か）
create or replace function public.my_status() returns json
language sql stable security definer set search_path = public as $$
    select json_build_object('approved', public.is_approved(), 'admin', public.is_admin(), 'has_admin', exists(select 1 from admins),
      'terms', exists(select 1 from agreements where user_id = auth.uid() and ver >= 1),
      'words', exists(select 1 from agreements where user_id = auth.uid() and ver >= 4),
      'birth', exists(select 1 from birthdays where user_id = auth.uid()),
      'review', _is_reviewer(auth.uid()))
  $$;

create or replace function public.join_open() returns boolean
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); s jsonb;
begin
  if is_approved() then return true; end if;
  if is_banned(me) then return false; end if;
  -- メールの確認が済んでいないアカウントと、同意の前の人は入れない
  if not exists(select 1 from auth.users where id = me and not coalesce(is_anonymous, false) and email_confirmed_at is not null) then return false; end if;
  if not exists(select 1 from agreements where user_id = me and ver >= 3) then return false; end if;
  perform pg_advisory_xact_lock(hashtext('duari_join_open'));
  select value into s from app_settings where key = 'signup';
  if not coalesce((s->>'open')::boolean, false) or (select count(*) from app_members) >= coalesce((s->>'max')::int, 300) then return false; end if;
  insert into app_members(user_id, via) values (me, 'open') on conflict do nothing;
  return true;
end $$;

create or replace function public.agree_terms(p_y int default NULL, p_m int default NULL) returns boolean
language plpgsql security definer set search_path = public as $$
  declare me uuid := _me(); a int;
  begin
    if p_y is not null then perform set_birth(p_y, p_m); end if;
    select extract(year from t)::int - b.y - case when extract(month from t)::int < b.m then 1 else 0 end into a
      from birthdays b, (select now() at time zone 'Asia/Tokyo' t) x where b.user_id = me;
    if a is null then raise exception '生まれた年と月をえらんでください'; end if;
    if a < 13 then raise exception 'Duariは13歳から使えます'; end if;
    insert into agreements(user_id, ver) values (me, 1) on conflict (user_id) do update set ver = 1, at = now();
    return true;
  end $$;

-- 2 言葉の機械チェックへの同意。ver 2 = 規約とは別に、チェックを入れてもらった人
create or replace function public.agree_words() returns boolean
language plpgsql security definer set search_path = public as $$
  begin
    update agreements set ver = 2, at = now() where user_id = _me();
    if not found then raise exception '先に利用規約への同意が要ります'; end if;
    return true;
  end $$;

-- 同意の画面や規約が変わったら、数を上げて一度だけ聞き直す（3＝見守り、4＝アカウントの公開）
create or replace function public.agree_watch() returns boolean
language plpgsql security definer set search_path = public as $$
  begin
    update agreements set ver = 4, at = now() where user_id = _me();
    if not found then raise exception '先に利用規約への同意が要ります'; end if;
    return true;
  end $$;

create or replace function public._adult(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (extract(year from now() at time zone 'Asia/Tokyo')::int - b.y
           - case when extract(month from now() at time zone 'Asia/Tokyo')::int < b.m then 1 else 0 end) >= 18
         from birthdays b where b.user_id = p_user), false)
$$;

-- 自分の答え：null＝まだ答えていない、true＝18歳以上、false＝18歳未満
create or replace function public.my_age_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select case when exists(select 1 from birthdays where user_id = auth.uid()) then _adult(auth.uid()) end
$$;

-- 生まれた年と月を保存（すでに答えていれば、前の答えのまま）
create or replace function public.set_birth(p_y int, p_m int) returns boolean
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); ny int := extract(year from now())::int;
begin
  if p_y is null or p_m is null or p_y < ny - 120 or p_y > ny or p_m < 1 or p_m > 12 then raise exception '生まれた年と月をえらんでください'; end if;
  insert into birthdays(user_id, y, m) values (me, p_y, p_m) on conflict (user_id) do nothing;
  return _adult(me);
end $$;

create or replace function public.save_profile(p_name text, p_photo text, p_tz text, p_cc text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); n text := left(trim(coalesce(p_name, '')), 16); v_tz text := _valid_tz(p_tz);
begin
  if n = '' then raise exception 'ペンネームを書いてください'; end if;
  if p_photo is not null and p_photo not like 'avatars/' || me || '/%' then raise exception '写真の場所が正しくありません'; end if;
  insert into profiles(id, name, photo, tz, cc) values (me, n, p_photo, v_tz, left(p_cc, 2))
  on conflict (id) do update set name = excluded.name, photo = excluded.photo,
    tz = coalesce(excluded.tz, profiles.tz), cc = excluded.cc, updated_at = now();
  update diary_members set nick = n where user_id = me;
  update landmark_notes set author_name = n where author = me and author_name is distinct from n;
end $$;

create or replace function public.touch_profile(p_tz text, p_cc text) returns void
language sql security definer set search_path = public as $$
  update profiles set tz = coalesce(_valid_tz(p_tz), tz), cc = left(p_cc, 2), updated_at = now()
  where id = _me() and (tz is distinct from coalesce(_valid_tz(p_tz), tz) or cc is distinct from left(p_cc, 2))
$$;

-- 他の人のペンネームなど（同じノートの人だけ。知らない人モードだけの相手には写真を出さない）
create or replace function public.get_profiles(p_ids uuid[]) returns table(id uuid, name text, photo text, tz text, cc text)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, case when public.can_see_photo(p.id) then p.photo end, p.tz, p.cc
  from profiles p
  where p.id = any(p_ids) and (
    p.id = auth.uid() or public.is_admin() or exists(
      select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id
      where a.user_id = auth.uid() and b.user_id = p.id))
$$;

-- 書く・消す（空で消える）。改行は2つ（3行）まで、空き行はつめる、100字まで
create or replace function public.save_bio(p_bio text) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); b text; ls text[];
begin
  perform _need_profile();
  b := regexp_replace(replace(coalesce(p_bio, ''), E'\r', ''), E'\n[ \t　]*\n+', E'\n', 'g');
  b := btrim(b, E' \n\t　');
  ls := string_to_array(b, E'\n');
  if coalesce(array_length(ls, 1), 0) > 3 then
    b := array_to_string(ls[1:3], E'\n') || ' ' || array_to_string(ls[4:], ' ');
  end if;
  b := nullif(btrim(left(b, 100), E' \n\t　'), '');
  update profiles set bio = b, updated_at = now() where id = me;
  return b;
end $$;

create or replace function public.get_bio(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when public.can_see_bio(p.id) then p.bio end from profiles p where p.id = p_user
$$;

-- ひとこと紹介：本人・管理人・友だち・同じノートの人・自分に申しこんでいる人
create or replace function public.can_see_bio(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user = auth.uid() or public.is_admin() or (
    not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = p_user) or (b.blocker = p_user and b.blocked = auth.uid()))
    and (public._is_friend(auth.uid(), p_user) or public._open_ok(auth.uid(), p_user)
      or exists(select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id
                where a.user_id = auth.uid() and b.user_id = p_user)
      or exists(select 1 from exchange_asks x where x.from_user = p_user and x.to_user = auth.uid() and x.status = 'wait')))
$$;

create or replace function public.ask_bios() returns table(id uuid, bio text)
language sql stable security definer set search_path = public as $$
  select a.id, p.bio
  from exchange_asks a join profiles p on p.id = a.from_user
  where a.to_user = auth.uid() and a.status = 'wait' and p.bio is not null
    and not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = a.from_user) or (b.blocker = a.from_user and b.blocked = auth.uid()))
$$;

create or replace function public._norm_handle(p text) returns text
language sql immutable set search_path = public as $$
  select lower(regexp_replace(btrim(coalesce(p, ''), E' \n\t　'), '^[@＠]', ''))
$$;

create or replace function public.save_handle(p_handle text) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); h text := _norm_handle(p_handle);
begin
  perform _need_profile();
  if h !~ '^[a-z0-9_.]*$' then raise exception 'IDに使えるのは、半角の英字・数字・_ と . です'; end if;
  if char_length(h) < 4 or char_length(h) > 20 then raise exception 'IDは4〜20文字にしてください'; end if;
  if h ~ '^\.' or h ~ '\.$' or h ~ '\.\.' then raise exception 'IDの . は、はじめと終わりや、2つ続けては使えません'; end if;
  if not is_admin() and (h ~ 'duari' or h in ('admin','administrator','official','support','staff','help','info','system','root','moderator')) then
    raise exception 'このIDは使えません'; end if;
  begin
    update profiles set handle = h, updated_at = now() where id = me and handle is distinct from h;
  exception when unique_violation then raise exception 'このIDは、もう使われています';
  end;
  return h;
end $$;

-- IDでさがす：ことわった相手は「届いている」と出さない
create or replace function public.find_handle(p_handle text) returns table(id uuid, name text, handle text, is_me boolean, i_follow boolean, follows_me boolean)
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); h text := _norm_handle(p_handle);
begin
  perform _need_profile(); perform _need_approved();
  perform pg_advisory_xact_lock(hashtext('n' || me));
  delete from handle_finds f where f.user_id = me and f.at < now() - interval '1 hour';
  if (select count(*) from handle_finds f where f.user_id = me) >= 30 then
    raise exception 'たくさんさがしました。1時間ほどおいてからどうぞ'; end if;
  insert into handle_finds(user_id) values (me);
  return query select p.id, p.name, p.handle, p.id = me, (s.j->>'friend')::boolean or (s.j->>'sent')::boolean, (s.j->>'friend')::boolean or (s.j->>'received')::boolean
    from profiles p cross join lateral (select public.friend_state(p.id) j) s
    where p.handle = h and not duari_in.apart(me, p.id) and not is_banned(p.id)
      and not exists(select 1 from blocks b where (b.blocker = me and b.blocked = p.id) or (b.blocker = p.id and b.blocked = me));
end $$;

-- 自分と、フォローの関係がある人のID
create or replace function public.get_handles(p_ids uuid[]) returns table(id uuid, handle text)
language sql stable security definer set search_path = public as $$
  select p.id, p.handle from profiles p where p.id = any(p_ids) and p.handle is not null and (
    p.id = auth.uid() or public.is_admin() or (
      exists(select 1 from follows f where f.follower = p.id and f.followee = auth.uid())
      and not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = p.id) or (b.blocker = p.id and b.blocked = auth.uid()))))
$$;

-- プライバシー：自分がブロックした人・制限した人（名前だけ。写真は出さない）
create or replace function public.my_privacy() returns table(id uuid, name text, kind text)
language sql stable security definer set search_path = public as $$
  select x.u, coalesce(p.name, 'だれか'), x.k
  from (select blocked u, 'block' k, at from blocks where blocker = auth.uid()
        union all select r.target, 'restrict', null from restricts r where r.owner = auth.uid()
          and not exists(select 1 from blocks b where b.blocker = auth.uid() and b.blocked = r.target)) x
    left join profiles p on p.id = x.u
  order by x.k, x.at desc nulls last, 2
$$;

-- 書いた日（つづけた日数とカレンダー用）
create or replace function public.my_days(p_tz text default NULL) returns setof date
language sql stable security definer set search_path = public as $$
  select distinct d from (
    select p.date d from public.pages p where p.author=auth.uid()
    union select l.day from public.landmark_notes l where l.author=auth.uid()
    union select x.day from public.daily_posts x where x.author=auth.uid()
  ) x order by 1 desc
$$;

-- ノートの日記は「退会した人」の名前で残す（写真は外す）。グループはぬけ、2人・知らない人のノートは終わりにし、
-- 自分だけのノートとまだ誰も書いていないノートは消す。デイリーレター、みんなの日記、リアクション、コメント、
-- フォロー、知らせ、通知の登録、紹介、写真、生まれた年は消す。最後にログインの記録（メールアドレス）を消す。
-- 写真のファイルは、どこからも使われなくなるので、通知サーバーの片づけ（7日より前の分から）で消える。
-- 管理人のアカウントは、ここからは消せない。通報と管理人の記録は残る。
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

create or replace function duari_in.mail_hash(p text) returns text
language sql immutable set search_path = '' as $$
    select encode(sha256(convert_to(case when m like '%@gmail.com' or m like '%@googlemail.com' then replace(regexp_replace(split_part(m, '@', 1), '\+.*$', ''), '.', '') || '@gmail.com'
      else regexp_replace(m, '\+[^@]*@', '@') end, 'UTF8')), 'hex') from (select lower(trim(p)) m) x
  $$;


-- =============================================================
-- 仕組み：使えない言葉と見守り
-- =============================================================

-- Duari 法律まわりの直し 3/3：使えない言葉の一覧。止めるだけで、内容は残さず、だれにも知らせない（2026-12-24 ユーザー決定）
create or replace function public._ng(p text) returns boolean
language sql immutable set search_path = public as $$
  select regexp_replace(lower(normalize(regexp_replace(coalesce(p, ''), '[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\U000E0000-\U000E007F]', '', 'g'), NFKC)), '[\s・.。、,_*○◯/|-]', '', 'g') ~
    '(?<!必)死ね(?![なるばど])|殺すぞ|殺してやる|自殺しろ|首吊れ|援交|援助交際|パパ活|ママ活|裏垢|セフレ|児童ポルノ|児ポ|レイプ|(?<!だ)まんこ|(?<!ぱ)ちんこ(?!ま)|セックス|オナニー|(裸|下着|えっち|エッチ)な?の?(写真|画像|動画|自撮り)を?(送|見せ|ちょうだい|くれ|売)|(大麻|覚醒剤|コカイン)を?(売|買)|killyourself|fuckyou'
$$;

-- 2：闇バイトの募集・薬物の売り買い・脅し。ニュースや感想まで止めないように、さそう言い方と組になったものだけ
create or replace function public._ng2(p text) returns boolean
language sql immutable set search_path = public as $$
    select regexp_replace(lower(normalize(regexp_replace(coalesce(p, ''), '[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\U000E0000-\U000E007F]', '', 'g'), NFKC)), '[\s・.。、,_*○◯/|!?-]', '', 'g') ~ (
      '(闇|裏|やみ|ヤミ)バイト.{0,12}(募集(中|します|しています|してます)|しませんか|やりませんか|紹介(します|できます)|稼げます|ありますよ)'
      || '|(受け子|出し子|かけ子|運び屋|たたき役|タタキ要員).{0,8}(募集(中|し)|しませんか|やりませんか|できる(人|方))'
      || '|ホワイト案件|即日即金|(高額|高収入|即金|裏)(案件|バイト).{0,10}(募集(中|し)|あります|紹介(します|できます)|しませんか|やりませんか|dm|連絡)'
      || '|(口座|キャッシュカード|携帯|スマホ)を?(買い取ります|買取ります|高く買います|売ってください|譲ってください|貸してくれる(人|方))|口座を?(売ります|買います)'
      || '|(大麻|マリファナ|ガンジャ|覚醒剤|覚せい剤|コカイン|mdma|lsd|シャブ|ガンコロ|脱法ハーブ).{0,8}(売ります|売る(よ|人|方)|買います|買える|譲り?ます|あります|あるよ|欲しい(人|方)|ほしい(人|方)|手に入ります|やりませんか|吸いませんか)'
      || '|(野菜|草|葉っぱ|ハッパ|アイス|氷|リキッド|ブロッコリー|🥦|🍁|大麻).{0,10}手押し(?!車|相撲|ポンプ|式|信号)|手押し(?!車|相撲|ポンプ|式|信号).{0,10}(野菜|草|葉っぱ|ハッパ|アイス|氷|リキッド|ブロッコリー|🥦|🍁|大麻)|ニコパケ'
      || '|(写真|画像|動画|裸)を?(ばらま|バラま|ばら撒|さら|晒)(くぞ|くよ|すぞ|すよ|かれたくな|されたくな)|裸を?(見せて|送って)|一緒に死(にませんか|のう|んでくれ)')
  $$;

create or replace function public._ng_guard() returns trigger
language plpgsql security definer set search_path = public as $$
  declare c text; v text;
  begin
    if tg_table_name = 'diaries' and to_jsonb(new)->>'prev_id' is not null and tg_op = 'INSERT' then return new; end if;
    foreach c in array tg_argv loop
      v := to_jsonb(new)->>c;
      if tg_op = 'UPDATE' and v is not distinct from to_jsonb(old)->>c then continue; end if;
      if _ng(v) then raise exception '使えない言葉が入っています'; end if;
    end loop;
    return new;
  end $$;

-- 知らない人に見える所の連絡先（電話・メール・リンク・ほかのアプリへのさそい）
create or replace function public._contact(p text) returns boolean
language sql immutable set search_path = public as $$
    select x ~ '(^|[^0-9])(0|\+?81)[5789]0[0-9]{8}([^0-9]|$)' or x ~ '[a-z0-9_%+]@[a-z0-9]' or x ~ 'https?:|www\.|(?<![a-z])lineid|line\.me|t\.me/|discord\.gg|lit\.link'
      or x ~ ('((?<!オン)ライン(?!ナップ|イン|ダンス|スト)|(?<![a-z])line(?![a-z])|カカオ(トーク)?|kakao|インスタ|instagram|(?<![a-z])insta|テレグラム|telegram|シグナル|(?<![a-z])signal|ディスコード|discord|スナチャ|snapchat|tiktok|ツイッター|twitter)'
        || '.{0,4}(id|教えて|おしえて|交換|追加|しよう|やってる\?|やってますか|やりませんか|登録して|来て|きて|で連絡|で話そう|で話しませんか|まで|[a-z0-9_.]{5,})')
      or x ~ '(連絡先|電話番号|住所|本名)を?(教えて|おしえて|交換)|@[a-z0-9_.]{4,}'
    from (select regexp_replace(lower(normalize(regexp_replace(coalesce(p, ''), '[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\U000E0000-\U000E007F]', '', 'g'), NFKC)), '[\s‐‑–−-]', '', 'g') x) z
  $$;

-- 知らない人に見える所での、仕事のさそい（2026-12-24 ユーザー「はいお願いします」）。自分のバイトの話は止めない
create or replace function public._job(p text) returns boolean
language sql immutable set search_path = public as $$
    select regexp_replace(lower(normalize(regexp_replace(coalesce(p, ''), '[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\U000E0000-\U000E007F]', '', 'g'), NFKC)), '[\s・.。、,_*○◯/|!?-]', '', 'g') ~ (
      '(バイト|副業|副収入|仕事|求人|案件|在宅ワーク|お小遣い稼ぎ).{0,10}(募集(中|し(て(い)?ます|ます))|しませんか|やりませんか|紹介(します|できます|するよ)|興味(ありませんか|あります?か|ある(人|方)|ない(ですか|かな))|手伝って(くれる(人|方)|くれませんか|ほしい))'
      || '|(簡単|かんたん|楽|誰でも|だれでも|すぐ|スマホだけ)(に|で)?(稼げ(ます|る(よ|仕事|バイト|方法))|儲か(ります|る(よ|話|方法)))|(日給|日当|報酬|時給)[0-9一二三五十]+万|(即金|日払い|高収入).{0,6}(可|あり|です|保証|ok)')
  $$;

create or replace function public._safe_guard() returns trigger
language plpgsql security definer set search_path = public as $$
  declare c text; v text; o text; me uuid := auth.uid();
  begin
    if tg_table_name = 'diaries' and to_jsonb(new)->>'prev_id' is not null and tg_op = 'INSERT' then return new; end if;
    foreach c in array tg_argv loop
      v := to_jsonb(new)->>c; o := case when tg_op = 'UPDATE' then to_jsonb(old)->>c end;
      if v is null or v is not distinct from o then continue; end if;
      if _ng2(v) then raise exception using message = '使えない言葉が入っています', detail = case when v ~ '一緒に死' then '' else 'watch' end; end if;
      -- 7：運営に見える名前
      if c in ('name', 'gname', 'title') and v ~ '[\u202A-\u202E\u2066-\u2069]' then raise exception 'この名前は使えません'; end if;
    v := regexp_replace(v, '[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\U000E0000-\U000E007F]', '', 'g');
    if c in ('name', 'gname', 'title') and v !~ '\S' then raise exception 'この名前は使えません'; end if;
    if c in ('name', 'gname') and me is not null and not is_admin()
         and regexp_replace(lower(normalize(v, NFKC)), '[\s・.。、,_*/|-]', '', 'g') ~ '管理人|管理者|運営|公式|事務局|duari|official|^admin' then
        raise exception 'この名前は使えません'; end if;
      -- 知らない人に見える所には、連絡先と仕事のさそいを書けない
      if tg_table_name = 'landmark_notes' or c = 'bio' or (tg_table_name = 'pages' and exists(select 1 from diaries where id = (to_jsonb(new)->>'diary_id')::uuid and mode = 'random')) then
        if _contact(v) then raise exception 'ここには、連絡先を書けません'; end if;
        if _job(v) then raise exception using message = 'ここには、仕事のさそいを書けません', detail = 'watch'; end if;
      end if;
    end loop;
    if tg_table_name = 'landmark_notes' and tg_op = 'INSERT' and not is_admin() then
      if (select count(*) from landmark_notes where author = new.author and at > now() - interval '1 day') >= 5 then raise exception 'みんなの日記は、1日5つまでです'; end if;
      if char_length(new.body) >= 10 and exists(select 1 from landmark_notes where author = new.author and body = new.body and at > now() - interval '7 days') then
        raise exception '同じ文は、くり返し置けません'; end if;
    end if;
    return new;
  end $$;

create or replace function public._hit(p uuid) returns void
language plpgsql security definer set search_path = public as $$
  begin
    if p is null or not duari_in.keep_on(p) or exists(select 1 from admins where user_id = p) then return; end if;
    perform pg_advisory_xact_lock(hashtext('hit' || p));
    if exists(select 1 from watch_hits where user_id = p and at > now() - interval '10 minutes') then return; end if;
    insert into watch_hits(user_id) values (p);
    if duari_in.watched(p) and not exists(select 1 from reports where author = p and kind = 'watch' and not handled) then
      insert into reports(reporter, author, reason, excerpt, kind) values (p, p, '闇バイト・薬物などの文を3回止めた', '知らない人とつながれないようにしました。書いた文は残っていません。', 'watch'); end if;
  end $$;

-- 書いて送るときの入口。止めた文の回数を数えるために、エラーを受けとめてから返す（エラーのままだと、数えた分も取り消されるため）
create or replace function public.say(p_fn text, p_args jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
  declare a jsonb := coalesce(p_args, '{}'); r jsonb; m text; d text;
  begin
    begin
      case p_fn
        when 'write_page' then r := to_jsonb(write_page((a->>'p_diary')::uuid, a->>'p_body', a->>'p_weather', a->>'p_topic', a->>'p_photo', a->>'p_tz', a->>'p_cc', (a->>'p_as')::uuid, coalesce((a->>'p_offset')::int, 0)));
        when 'post_today' then perform post_today(a->>'p_body', a->>'p_photo', a->>'p_tz');
        when 'put_bit' then perform put_bit(a->>'p_body', a->>'p_photo', a->>'p_tz');
        when 'keep_bit' then perform keep_bit((a->>'p_id')::uuid, a->>'p_body', a->>'p_photo', a->>'p_tz');
        when 'add_more' then perform add_more((a->>'p_post')::uuid, a->>'p_body', a->>'p_tz');
        when 'daily_comment' then perform daily_comment((a->>'p_post')::uuid, a->>'p_body');
        when 'write_landmark_note' then perform write_landmark_note((a->>'p_id')::uuid, a->>'p_body');
        when 'save_bio' then r := to_jsonb(save_bio(a->>'p_bio'));
        else raise exception '使えません';
      end case;
    exception when raise_exception then
      get stacked diagnostics m = message_text, d = pg_exception_detail;
      if d is distinct from 'watch' then raise; end if;
      perform _hit(auth.uid());
      return jsonb_build_object('error', m);
    end;
    return jsonb_build_object('ok', r);
  end $$;

create or replace function duari_in.watched(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
    select (select count(*) from watch_hits where user_id = p and at > now() - interval '30 days') >= 3 and not exists(select 1 from admins where user_id = p)
  $$;

-- 1：大人と18歳未満。どちらかの年齢がまだ分からないときは false
create or replace function duari_in.mixed(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
    select exists(select 1 from birthdays where user_id = a) and exists(select 1 from birthdays where user_id = b) and _adult(a) <> _adult(b)
  $$;

-- 知り合いではない、大人と18歳未満。どちらからもIDで見つからず、フレンドリクエストも送れない
create or replace function duari_in.apart(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
    select duari_in.mixed(a, b) and not _is_friend(a, b)
      and not exists(select 1 from diary_members x join diary_members y on y.diary_id = x.diary_id where x.user_id = a and y.user_id = b)
  $$;

-- 知らない人とつながれるのは1日3回まで
create or replace function public._random_cap() returns trigger
language plpgsql security definer set search_path = public as $$
  begin
    if duari_in.watched(new.user_id) and exists(select 1 from diaries where id = new.diary_id and mode = 'random' and prev_id is null) then raise exception 'いまは、知らない人とつながれません'; end if;
    if exists(select 1 from diaries where id = new.diary_id and mode = 'random' and not is_test) and not exists(select 1 from admins where user_id = new.user_id)
       and (select count(*) from diary_members m join diaries d on d.id = m.diary_id where m.user_id = new.user_id and d.mode = 'random' and d.prev_id is null and m.joined_at > now() - interval '1 day') >= 3
       and not exists(select 1 from diaries where id = new.diary_id and prev_id is not null) then
      raise exception '知らない人とつながれるのは、1日3回までです'; end if;
    return new;
  end $$;

-- 見守り（止めた回数・前後のページ・記録の保存）を、この人に働かせてよいか。
-- 規約の改定は2027-01-03からだが、画面で同意した人には同意した時から（2026-12-24 ユーザー「監視の仕組みは今すぐ入れて欲しい」）
-- 退会の途中は同意の行が先に消えることがあるので、keep_user が残した記録でも見る
create or replace function duari_in.keep_on(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
    select now() >= timestamptz '2027-01-03 00:00+09'
      or exists(select 1 from agreements where user_id = p and ver >= 3 and at >= (select (value->>'at')::timestamptz from app_settings where key = 'watch_from'))
      or exists(select 1 from kept where user_id = p and kind = 'account')
  $$;

create or replace function public._keep() returns trigger
language plpgsql security definer set search_path = public as $$
  declare o jsonb := to_jsonb(old);
  begin
    if duari_in.keep_on(coalesce(o->>'author', o->>'user_id')::uuid) then
      if tg_table_name = 'pages' then
        if (tg_op = 'DELETE' or (old.photo is not null and new.photo is null and not new.hidden)) and exists(select 1 from reports where diary_id = old.diary_id and page_n = old.n) then
          insert into kept(user_id, kind, diary_id, n, body, photo) values (old.author, 'page', old.diary_id, old.n, old.body, old.photo); end if;
      elsif exists(select 1 from reports where ref = (o->>'id')::uuid or lm_note = (o->>'id')::uuid) then
        insert into kept(user_id, kind, ref, body, photo) values (coalesce(o->>'author', o->>'user_id')::uuid, tg_table_name, (o->>'id')::uuid, o->>'body', o->>'photo');
      end if;
    end if;
    return case when tg_op = 'DELETE' then old else new end;
  end $$;

create or replace function duari_in.keep_user(p uuid) returns void
language plpgsql security definer set search_path = public as $$
  declare m text := (select email from auth.users where id = p);
  begin
    if not duari_in.keep_on(p) or m is null then return; end if;
    if is_banned(p) then insert into ban_mails values (p, duari_in.mail_hash(m)) on conflict (user_id) do update set hash = excluded.hash; end if;
    if is_banned(p) or exists(select 1 from reports where author = p) then
      insert into kept(user_id, kind, body, photo, mail) select p, 'account', concat_ws(' @', name, handle), photo, m from profiles where id = p; end if;
  end $$;


-- =============================================================
-- 仕組み：ノート
-- =============================================================

create or replace function public._new_diary(p_mode text, p_by uuid, p_nick text, p_max int, p_delivery text, p_tz text, p_cc text, p_gname text, p_gcolor text, p_test boolean) returns diaries
language plpgsql security definer set search_path = public as $$
declare d diaries;
begin
  insert into diaries(code, mode, max_members, delivery, created_by, tz, cc, gname, gcolor, is_test)
  values (_gen_code(), p_mode, greatest(2, least(10, coalesce(p_max, 2))),
          case when p_mode = 'random' then 'slow' else coalesce(p_delivery, 'now') end,
          p_by, _valid_tz(p_tz), case when _valid_tz(p_tz) is null then null else left(p_cc, 2) end,
          case when p_mode = 'group' then coalesce(nullif(left(trim(p_gname), 16), ''), 'グループ') end,
          case when p_mode = 'group' then case when p_gcolor ~ '^#[0-9a-fA-F]{6}$' then p_gcolor else '#2f2f2f' end end,
          coalesce(p_test, false))
  returning * into d;
  insert into diary_members(diary_id, user_id, nick, pos) values (d.id, p_by, p_nick, 0);
  return d;
end $$;

-- 通知の文でのグループの呼び方。名前を付けていなければ「グループ」だけ
create or replace function public._gword(p_gname text) returns text
language sql immutable set search_path = public as $$
  select case when coalesce(p_gname, 'グループ') = 'グループ' then 'グループ' else 'グループ「' || p_gname || '」' end
$$;

-- 2人のノートに3人目が入ったら、グループにする
create or replace function public._to_group() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from diary_members where diary_id = new.diary_id) > 2 then
    update diaries set mode = 'group', gname = 'グループ', gcolor = '#2f2f2f' where id = new.diary_id and mode = 'pair';
  end if;
  return null;
end $$;

-- 友だちとのノートをつくる。人数は決めずに、あとから p_max 人まで入れる（3人目で _to_group がグループに変える）
create or replace function public.create_diary(p_mode text, p_delivery text default 'now', p_max int default 2, p_gname text default NULL, p_gcolor text default NULL, p_tz text default NULL, p_cc text default NULL) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); d diaries;
begin
  perform _need_approved();
  if p_mode not in ('pair', 'group') then raise exception 'モードが正しくありません'; end if;
  perform pg_advisory_xact_lock(hashtext('n' || me));
  if not is_admin() and (select count(*) from diaries where created_by = me and mode in ('pair','group') and vol = 1
      and created_at > now() - interval '1 day') >= 10 then
    raise exception '今日はたくさんノートをつくりました。また明日どうぞ'; end if;
  d := _new_diary(p_mode, me, nick, p_max, p_delivery, p_tz, p_cc, p_gname, p_gcolor, false);
  return json_build_object('id', d.id, 'code', d.code);
end $$;

-- 合言葉で参加する
create or replace function public.join_diary(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); d diaries; cnt int; c text; inv app_invites;
begin
  c := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  if (select count(*) from join_fails where user_id = me and at > now() - interval '1 hour') >= 10 then
    raise exception '合言葉を何度もまちがえたので、1時間ほど待ってからもう一度どうぞ'; end if;
  select * into d from diaries where code = c for update;
  if not found or (d.mode = 'random' and not exists(select 1 from diary_members where diary_id = d.id and user_id = me)) then
    -- 招待の合言葉かどうか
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
  -- 月が変わっていたら、いまの月のノートに入る（前の月のページは見せない）
  while d.next_id is not null loop
    select * into d from diaries where id = d.next_id for update;
  end loop;
  if exists(select 1 from diary_members where diary_id = d.id and user_id = me) then
    return json_build_object('id', d.id, 'code', d.code);
  end if;
  if d.closed then raise exception 'このノートは終わっています'; end if;
  -- ブロックした人・された人がいるノートと、自分で抜けたノートには、合言葉では入れない
  if exists(select 1 from diary_members m join blocks b on (b.blocker = m.user_id and b.blocked = me) or (b.blocker = me and b.blocked = m.user_id) where m.diary_id = d.id) then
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
  return json_build_object('id', d.id, 'code', d.code);
end $$;

-- 知らない誰かとつながる
create or replace function public.random_match(p_test boolean default false, p_tz text default NULL, p_cc text default NULL) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); t boolean := coalesce(p_test, false) and is_admin();
  w record; mine record; d diaries;
begin
  perform _need_approved();
  if not is_admin() and not _adult(me) then raise exception '知らない人とのノートは、18歳からです'; end if;
  perform pg_advisory_xact_lock(hashtext('duari_random_match'));
  for w in select mw.diary_id, mw.by_user, dd.code, dd.closed,
      (select count(*) from diary_members x where x.diary_id = mw.diary_id) as cnt,
      coalesce((select p.is_test from profiles p where p.id = mw.by_user), false) as tst
    from match_waits mw join diaries dd on dd.id = mw.diary_id
    where mw.by_user <> me order by mw.at
  loop
    if w.closed or w.cnt >= 2 then delete from match_waits where diary_id = w.diary_id; continue; end if;
    if w.tst <> t then continue; end if;
    if exists(select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id
              where a.user_id = me and b.user_id = w.by_user) then continue; end if;
    if exists(select 1 from blocks where (blocker = me and blocked = w.by_user) or (blocker = w.by_user and blocked = me)) then continue; end if;
    if is_banned(w.by_user) then continue; end if;
    if not w.tst and not _adult(w.by_user) then continue; end if;
    insert into diary_members(diary_id, user_id, nick, pos) values (w.diary_id, me, nick, 1);
    delete from match_waits where diary_id = w.diary_id;
    -- 自分の空の待ちノートは片づける
    for mine in select mw.diary_id from match_waits mw where mw.by_user = me loop
      delete from match_waits where diary_id = mine.diary_id;
      if (select count(*) from diary_members where diary_id = mine.diary_id) <= 1
         and not exists(select 1 from pages where diary_id = mine.diary_id) then
        delete from diaries where id = mine.diary_id;
      end if;
    end loop;
    return json_build_object('id', w.diary_id, 'code', w.code);
  end loop;
  select mw.diary_id, dd.code into mine from match_waits mw join diaries dd on dd.id = mw.diary_id where mw.by_user = me limit 1;
  if found then return json_build_object('id', mine.diary_id, 'code', mine.code); end if;
  d := _new_diary('random', me, nick, 2, 'slow', p_tz, p_cc, null, null, t);
  insert into match_waits(diary_id, by_user) values (d.id, me);
  return json_build_object('id', d.id, 'code', d.code);
end $$;

-- いまの番の人：最後に書いた人の次（抜けた人は元の位置で数える）。
-- 書いた日の翌日いっぱいまでは次の人の番。それを過ぎると skip_days 日ごとに次の人へ回る
create or replace function public._holder(d diaries, last pages, today date) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare ids uuid[]; ps int[]; n int; lp int; base int := 1; steps int := 0;
begin
  if last.id is null then return null; end if;
  select array_agg(user_id order by pos), array_agg(pos order by pos) into ids, ps
    from diary_members where diary_id = d.id;
  n := coalesce(array_length(ids, 1), 0);
  if n = 0 then return null; end if;
  select pos into lp from diary_members where diary_id = d.id and user_id = last.author;
  if lp is null then
    select (e->>'pos')::int into lp from jsonb_array_elements(coalesce(d.left_members, '[]'::jsonb)) e
      where e->>'id' = last.author::text order by e->>'at' desc limit 1;
  end if;
  if lp is not null then
    for i in 1..n loop if ps[i] > lp then base := i; exit; end if; end loop;
  end if;
  if coalesce(d.skip_days, 0) > 0 and last.date is not null then
    steps := greatest(0, today - last.date - 1) / d.skip_days;
  end if;
  return ids[((base - 1 + steps) % n) + 1];
end $$;

-- その人がいま書ける（自分の番で、今日まだ書いていない）ノートがあるか
create or replace function public._my_turn(p_user uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare d diaries; last pages; cnt int;
begin
  for d in select x.* from diaries x join diary_members m on m.diary_id = x.id
           where m.user_id = p_user and not x.closed and not x.is_test loop
    select count(*) into cnt from diary_members where diary_id = d.id;
    if cnt < 2 or _today(d, 0) > _month_end(d.start_date) then continue; end if;
    select * into last from pages where diary_id = d.id order by n desc limit 1;
    if last.id is not null and last.deliver_at > now() then continue; end if;
    if d.mode not in ('pair', 'group') and exists(select 1 from pages where diary_id = d.id and author = p_user and date = _today(d, 0)) then continue; end if;
    if last.id is null or _holder(d, last, _today(d, 0)) = p_user then return true; end if;
  end loop;
  return false;
end $$;

-- 日記の見出しだけ（配達中のものも含む。本文は入らない）：番と「届くまで」の表示に使う
create or replace function public.page_heads(p_ids uuid[]) returns table(diary_id uuid, n int, day int, author uuid, date date, at timestamptz, deliver_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.diary_id, p.n, p.day, p.author, p.date, p.at, p.deliver_at from pages p
  where p.diary_id = any(p_ids) and (public.is_member(p.diary_id) or public.admin_can(p.diary_id))
  order by p.diary_id, p.n
$$;

-- 2) ホームとノート一覧：いちばん新しいページの見出しだけを返す（これまでは全ページ分を送っていた）
create or replace function public.page_last(p_ids uuid[]) returns table(diary_id uuid, n int, day int, author uuid, date date, at timestamptz, deliver_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.diary_id, p.n, p.day, p.author, p.date, p.at, p.deliver_at
  from (select distinct u as id from unnest(p_ids) u) i
    cross join lateral (select * from pages x where x.diary_id = i.id order by x.n desc limit 1) p
  where public.is_member(i.id) or public.admin_can(i.id)
$$;

-- 23 知らない人とのノートには写真をつけられない（write_page の写真の確かめに1行足す）
create or replace function public.write_page(p_diary uuid, p_body text, p_weather text default NULL, p_topic text default NULL, p_photo text default NULL, p_tz text default NULL, p_cc text default NULL, p_as uuid default NULL::uuid, p_offset int default 0) returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); d diaries; adm boolean := is_admin(); tst boolean; v_author uuid;
  off int := 0; today date; st date; dayn int; last pages; holder uuid; cnt int; num int;
  b text := left(trim(coalesce(p_body, '')), 400);
begin
  perform _need_profile();
  select * into d from diaries where id = p_diary for update;
  if not found or not exists(select 1 from diary_members where diary_id = d.id and user_id = me) then
    raise exception 'このノートのメンバーではありません'; end if;
  if d.closed or (d.mode <> 'group' and exists(select 1 from diary_members x join blocks k on (k.blocker = x.user_id and k.blocked = me) or (k.blocker = me and k.blocked = x.user_id) where x.diary_id = p_diary)) then raise exception 'このノートは終わっています'; end if;
  if b = '' then raise exception 'なにか書いてから届けましょう'; end if;
  tst := d.is_test and adm;
  if adm then off := coalesce(p_offset, 0); end if;
  if off <> 0 and not d.is_test then raise exception 'テストモードで日付を進めているあいだは、本物のノートには書けません'; end if;
  v_author := me;
  if tst and p_as is not null and exists(select 1 from diary_members where diary_id = d.id and user_id = p_as) then v_author := p_as; end if;
  today := _today(d, off);
  st := coalesce(d.start_date, today);
  dayn := today - st + 1;
  if dayn < 1 then raise exception 'まだこのノートの日付になっていません'; end if;
  if dayn > _month_end(st) - st + 1 then
    raise exception 'このノートは%月の分を書き終わりました。次の月のノートへどうぞ', extract(month from st); end if;
  select count(*) into cnt from diary_members where diary_id = d.id;
  select * into last from pages where diary_id = d.id order by n desc limit 1;
  if cnt < 2 and (last.id is not null or d.mode = 'random') then raise exception 'まだ相手がいません'; end if;
  if not tst then
    if last.id is not null then
      if last.deliver_at > now() then raise exception 'まだ日記が届いていません'; end if;
      holder := _holder(d, last, today);
      if holder is not null and holder <> me then raise exception '今はほかの人の番です'; end if;
    end if;
    if d.mode not in ('pair','group') and exists(select 1 from pages pg where pg.diary_id = d.id and pg.author = me and pg.date = today) then
      raise exception '今日はもう書きました'; end if;
  end if;
  if p_photo is not null and d.mode = 'random' then raise exception '知らない人とのノートには、写真はつけられません'; end if;
  if p_photo is not null and not photo_ok(d.id) then raise exception 'このノートでは、写真をつけられません'; end if;
  if p_photo is not null and p_photo not like 'pages/' || d.id || '/' || me || '/%' then
    raise exception '写真の場所が正しくありません'; end if;
  if d.start_date is null then update diaries set start_date = st where id = d.id; end if;
  num := coalesce(last.n, 0) + 1;
  insert into pages(diary_id, n, day, author, body, date, deliver_at, topic, weather, tz, cc, photo)
  values (d.id, num, dayn, v_author, b, today,
          case when d.delivery = 'slow' and not d.is_test then now() + interval '8 hours' else now() end,
          null::text, case when p_weather in ('sun','cloud','rain','snow') then p_weather end,
          case when v_author = me then _valid_tz(p_tz) else (select pr.tz from profiles pr where pr.id = v_author) end,
          case when v_author = me then left(p_cc, 2) else (select pr.cc from profiles pr where pr.id = v_author) end,
          p_photo);
  return num;
end $$;

-- 次の月のノート
create or replace function public.next_volume(p_diary uuid, p_offset int default 0) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); d diaries; nd diaries; c text; off int := 0;
begin
  select * into d from diaries where id = p_diary for update;
  if not found or not is_member(d.id) then raise exception 'このノートのメンバーではありません'; end if;
  if d.next_id is not null then
    select code into c from diaries where id = d.next_id;
    return json_build_object('id', d.next_id, 'code', c);
  end if;
  if is_admin() then off := coalesce(p_offset, 0); end if;
  if d.start_date is null or _today(d, off) <= _month_end(d.start_date) then
    raise exception 'まだこの月のノートは終わっていません'; end if;
  insert into diaries(code, mode, max_members, delivery, vol, prev_id, created_by, tz, cc, gname, gcolor, is_test, closed)
  values (_gen_code(), d.mode, d.max_members, d.delivery, d.vol + 1, d.id, me, d.tz, d.cc, d.gname, d.gcolor, d.is_test, d.closed)
  returning * into nd;
  insert into diary_members(diary_id, user_id, nick, pos)
    select nd.id, user_id, nick, pos from diary_members where diary_id = d.id;
  update diaries set next_id = nd.id where id = d.id;
  return json_build_object('id', nd.id, 'code', nd.code);
end $$;

-- グループの名前と色
create or replace function public.set_group(p_diary uuid, p_gname text, p_gcolor text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_profile();
  if not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  if p_gcolor is not null and p_gcolor !~ '^#[0-9a-fA-F]{6}$' then raise exception '色が正しくありません'; end if;
  update diaries set gname = coalesce(nullif(left(trim(p_gname), 16), ''), 'グループ'), gcolor = p_gcolor
  where id = p_diary and mode = 'group';
end $$;

-- 日記のページ（何日目）を、いまの日付の基準で入れ直す（2026-12-20）
-- 書いた時刻 at を基準のタイムゾーンの日付にして date を決め、day = date - 開始日 + 1（1冊の範囲に収める）。
-- 画面の並べ方（app.js の pDay）と同じ。番・1日1回・月の区切り・通知・書き出しは date / day を使うので、これでそろう。
-- テストモードのノートは日付を進めて書いているので触らない。
create or replace function public._redate_pages(p_diary uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d diaries; v_tz text; total int;
begin
  select * into d from diaries where id = p_diary;
  if not found or d.is_test then return; end if;
  v_tz := _base_tz(d);
  if d.start_date is null then
    update pages p set date = (p.at at time zone v_tz)::date where p.diary_id = d.id;
    return;
  end if;
  total := _month_end(d.start_date) - d.start_date + 1;
  update pages p set date = (p.at at time zone v_tz)::date,
    day = least(total, greatest(1, (p.at at time zone v_tz)::date - d.start_date + 1))
  where p.diary_id = d.id
    and (p.date is distinct from (p.at at time zone v_tz)::date
      or p.day is distinct from least(total, greatest(1, (p.at at time zone v_tz)::date - d.start_date + 1)));
end $$;

-- 日付の基準（国・タイムゾーン）。変えたら、そのノートの日記のページも新しい基準で入れ直す
create or replace function public.set_diary_tz(p_diary uuid, p_tz text, p_cc text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); d diaries; nm text;
begin
  if not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  perform _need_profile();
  if p_tz is not null and _valid_tz(p_tz) is null then raise exception 'その国・都市は選べません'; end if;
  select * into d from diaries where id = p_diary for update;
  if d.closed or (d.mode <> 'group' and exists(select 1 from diary_members x join blocks k on (k.blocker = x.user_id and k.blocked = me) or (k.blocker = me and k.blocked = x.user_id) where x.diary_id = p_diary)) then raise exception 'このノートは終わっています'; end if;
  update diaries set tz = p_tz, cc = left(p_cc, 2) where id = p_diary;
  perform _redate_pages(p_diary);
  if not d.is_test and d.tz is distinct from p_tz then
    nm := coalesce((select name from profiles where id = me), 'だれか');
    insert into notices(url, user_id, kind, body)
      select '#d-' || d.code, m.user_id, 'info',
        nm || ' さんが、' || case when d.mode = 'group' then _gword(d.gname) else 'ノート' end
        || 'の日付の基準を変えました。ページの日付が変わることがあります。'
      from diary_members m where m.diary_id = p_diary and m.user_id <> me
        and not exists(select 1 from notices x where x.user_id = m.user_id and x.url = '#d-' || d.code and x.body like '%日付の基準を変えました%' and x.at > now() - interval '1 day');
  end if;
end $$;

-- 終わりにする（まだ誰も参加していなければ消す）
create or replace function public.close_diary(p_diary uuid) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); cnt int;
begin
  if not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  select count(*) into cnt from diary_members where diary_id = p_diary;
  if cnt <= 1 and not exists(select 1 from pages where diary_id = p_diary) then
    delete from diaries where id = p_diary;
    return 'deleted';
  end if;
  if exists(select 1 from diaries where id = p_diary and closed) then return 'closed'; end if;
  -- グループは、1人が全員の分を終わらせることはできない（抜けるだけ）
  if cnt > 2 and exists(select 1 from diaries where id = p_diary and mode = 'group') then raise exception 'グループは、終わりにできません。抜けることはできます'; end if;
  update diaries set closed = true, closed_by = me, closed_by_admin = false, closed_reason = null, closed_at = now()
  where id = p_diary;
  return 'closed';
end $$;

create or replace function public.reopen_diary(p_diary uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  update diaries set closed = false, closed_by = null, closed_at = null
  where id = p_diary and closed_by = me and not closed_by_admin
    and coalesce(closed_reason, '') <> 'block' and mode <> 'group'
    and not exists(select 1 from diary_members x join blocks k on (k.blocker = x.user_id and k.blocked = me) or (k.blocker = me and k.blocked = x.user_id) where x.diary_id = p_diary);
  if not found then raise exception '再開できませんでした'; end if;
end $$;

-- グループからぬける
create or replace function public.leave_diary(p_diary uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); cnt int; m diary_members;
begin
  perform 1 from diaries where id = p_diary for update;
  select * into m from diary_members where diary_id = p_diary and user_id = me;
  if not found then raise exception 'このノートのメンバーではありません'; end if;
  update diaries set left_members = coalesce(left_members, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
    'id', me, 'pos', m.pos, 'nick', coalesce((select name from profiles where id = me), m.nick), 'at', now()))
  where id = p_diary;
  delete from diary_members where diary_id = p_diary and user_id = me;
  select count(*) into cnt from diary_members where diary_id = p_diary;
  if cnt < 2 and (exists(select 1 from pages where diary_id = p_diary) or exists(select 1 from diaries where id = p_diary and prev_id is not null)) then
    update diaries set closed = true, closed_at = now() where id = p_diary;
  end if;
  perform leave_diary(x.next_id) from diaries x join diary_members y on y.diary_id = x.next_id and y.user_id = me where x.id = p_diary;
  if cnt = 0 then delete from diaries where id = p_diary; end if;
end $$;

-- 103：前の月のノートを本人が終わらせたら、次の月のノートも終わる
create or replace function public._close_next() returns trigger
language plpgsql security definer set search_path = public as $$
  begin
    update diaries set closed = true, closed_by = new.closed_by, closed_reason = new.closed_reason, closed_at = now() where id = new.next_id and not closed;
    return null;
  end $$;

create or replace function public.nudge(p_diary uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); d diaries; last pages; today date; holder uuid; nm text; t text;
begin
  perform _need_profile();
  select * into d from diaries where id = p_diary;
  if not found or not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  if d.closed or (d.mode <> 'group' and exists(select 1 from diary_members x join blocks k on (k.blocker = x.user_id and k.blocked = me) or (k.blocker = me and k.blocked = x.user_id) where x.diary_id = p_diary)) then raise exception 'このノートは終わっています'; end if;
  select * into last from pages where diary_id = d.id order by n desc limit 1;
  if last.id is null or last.deliver_at > now() then raise exception 'いまは知らせられません'; end if;
  today := _today(d, 0);
  holder := _holder(d, last, today);
  if holder is null or holder = me then raise exception 'いまはあなたの番です'; end if;
  if d.mode not in ('pair', 'group') and exists(select 1 from pages where diary_id = d.id and author = holder and date = today) then
    raise exception 'その人は今日もう書きました'; end if;
  insert into nudges(diary_id, from_user, day) values (d.id, me, today) on conflict do nothing;
  if not found then raise exception '今日はもう知らせました。また明日どうぞ'; end if;
  nm := coalesce((select name from profiles where id = me), 'だれか');
  t := case when d.mode = 'group' then _gword(d.gname) else nm || ' さんとのノート' end;
  insert into notices(url, user_id, kind, body) values ('#d-' || d.code, holder, 'nudge', t || 'で、あなたの番です。' || nm || ' さんが日記を待っています。');
end $$;

create or replace function public.react_page(p_page bigint, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); pg pages;
begin
  perform _need_profile();
  select * into pg from pages where id = p_page;
  if not found or not is_member(pg.diary_id) then raise exception 'このノートのメンバーではありません'; end if;
  if pg.author = me then raise exception '自分の日記にはリアクションできません'; end if;
  if pg.deliver_at > now() or pg.hidden then raise exception 'この日記にはリアクションできません'; end if;
  if p_kind is not null and exists(select 1 from diaries where id = pg.diary_id and mode <> 'group') and exists(select 1 from diary_members x join blocks k on (k.blocker = x.user_id and k.blocked = me) or (k.blocker = me and k.blocked = x.user_id) where x.diary_id = pg.diary_id) then raise exception 'このノートは終わっています'; end if;
  if p_kind is null then delete from page_reactions where page_id = p_page and user_id = me; return; end if;
  if not duari_in.emoji_ok(p_kind) then raise exception 'リアクションが正しくありません'; end if;
  insert into page_reactions(page_id, user_id, kind) values (p_page, me, p_kind)
  on conflict (page_id, user_id) do update set kind = excluded.kind, photo = null, at = now();
end $$;

-- 印の形は「合言葉:ページ」か、手紙のid。ノートは自分が入っている物だけ
create or replace function public.mark_read(p_keys text[]) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return; end if;
  if coalesce(array_length(p_keys, 1), 0) > 500 then raise exception '多すぎます'; end if;
  insert into reads(user_id, key)
    select distinct me, k from unnest(p_keys) k
    where k ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or (k ~ '^[A-Z0-9]{4,12}:[0-9]{1,5}$' and exists(
             select 1 from diaries d join diary_members m on m.diary_id = d.id
             where d.code = split_part(k, ':', 1) and m.user_id = me
               and split_part(k, ':', 2)::int <= (select coalesce(max(n), 0) from pages p where p.diary_id = d.id)))
    on conflict do nothing;
  -- 手紙の印は、新しい200通だけ残す
  delete from reads where user_id = me and key in (
    select key from reads where user_id = me and key like '%-%' order by at desc, key offset 200);
end $$;

create or replace function public.my_reads() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'l', coalesce((select json_agg(key order by at) from reads where user_id = auth.uid() and key like '%-%'), '[]'::json),
    'n', coalesce((select json_object_agg(c, ns) from (
           select split_part(key, ':', 1) c, json_agg(split_part(key, ':', 2)::int) ns
           from reads where user_id = auth.uid() and key like '%:%' group by 1) x), '{}'::json))
$$;

-- 友だちには、同じノートがなくても、写真とひとこと紹介が見える。
-- 表やデータの変更はない（関数だけ）。
-- おたがいに友だちで、ブロックもしていないか。友だちの決まりが変わったら、ここだけ直す
create or replace function public._is_friend(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from follows where follower = p_a and followee = p_b)
    and exists(select 1 from follows where follower = p_b and followee = p_a)
    and not exists(select 1 from blocks b where (b.blocker = p_a and b.blocked = p_b) or (b.blocker = p_b and b.blocked = p_a))
$$;

-- 招待できる友だち（このノートにいない、おたがいフォローの人。まだ招待していない）
create or replace function public.invitable_friends(p_diary uuid) returns table(id uuid, name text, photo text, invited boolean)
language sql stable security definer set search_path = public as $$
  select a.followee, coalesce(p.name, 'だれか'), case when public.can_see_photo(a.followee) then p.photo end,
    exists(select 1 from diary_invites i where i.diary_id = p_diary and i.to_user = a.followee and i.status = 'wait')
  from follows a join follows b on b.follower = a.followee and b.followee = a.follower left join profiles p on p.id = a.followee
  where a.follower = auth.uid() and exists(select 1 from diary_members where diary_id = p_diary and user_id = auth.uid())
    and not exists(select 1 from diary_members where diary_id = p_diary and user_id = a.followee)
    and not exists(select 1 from blocks x where (x.blocker = auth.uid() and x.blocked = a.followee) or (x.blocker = a.followee and x.blocked = auth.uid()))
  order by 2
$$;

create or replace function public.invite_to_diary(p_diary uuid, p_user uuid) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); d diaries; cnt int; gn text;
begin
  perform _need_approved();
  select * into d from diaries where id = p_diary;
  if not found or not exists(select 1 from diary_members where diary_id = d.id and user_id = me) then raise exception 'このノートは見つかりませんでした'; end if;
  if d.mode not in ('pair', 'group') then raise exception 'このノートには招待できません'; end if;
  if d.closed then raise exception 'このノートは終わっています'; end if;
  select count(*) into cnt from diary_members where diary_id = d.id;
  if cnt + (select count(*) from diary_invites where diary_id = d.id and status = 'wait') >= d.max_members then raise exception 'このノートはもう席がいっぱいです'; end if;
  if exists(select 1 from diary_members where diary_id = d.id and user_id = p_user) then raise exception 'この人はもうこのノートにいます'; end if;
  if not (exists(select 1 from follows where follower = me and followee = p_user) and exists(select 1 from follows where follower = p_user and followee = me)) then
    raise exception '友だちだけ招待できます'; end if;
  if exists(select 1 from blocks b where (b.blocker = me and b.blocked = p_user) or (b.blocker = p_user and b.blocked = me)) or is_banned(p_user) then
    raise exception 'この人は招待できません'; end if;
  if exists(select 1 from diary_invites where diary_id = d.id and to_user = p_user and status = 'wait') then raise exception 'もう招待しています'; end if;
  if (select count(*) from diary_invites where from_user = me and at > now() - interval '1 day') >= 20 then raise exception '今日はたくさん招待しました。また明日どうぞ'; end if;
  insert into diary_invites(diary_id, from_user, to_user) values (d.id, me, p_user);
  gn := case when d.mode = 'group' then _gword(d.gname) || 'の' else '' end;
  if not d.is_test then
    insert into notices(url, user_id, kind, body) values ('#asks', p_user, 'invite', nick || 'さんから、' || gn || '交換日記ノートに招待が届きました');
  end if;
  return json_build_object('ok', true);
end $$;

create or replace function public.my_diary_invites() returns table(id uuid, from_name text, gname text, mode text, members text[], at timestamptz)
language sql stable security definer set search_path = public as $$
  select i.id, coalesce(p.name, 'だれか'), d.gname, d.mode,
    (select array_agg(coalesce(pm.name, m.nick) order by m.pos) from diary_members m left join profiles pm on pm.id = m.user_id where m.diary_id = d.id),
    i.at
  from diary_invites i join diaries d on d.id = i.diary_id left join profiles p on p.id = i.from_user
  where i.to_user = auth.uid() and i.status = 'wait' and not d.closed
    and not exists(select 1 from blocks b where b.blocker = auth.uid() and b.blocked = i.from_user)
  order by i.at
$$;

create or replace function public.answer_diary_invite(p_id uuid, p_ok boolean) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); i diary_invites; d diaries; cnt int;
begin
  select * into i from diary_invites where id = p_id and to_user = me and status = 'wait' for update;
  if not found then raise exception 'この招待はもうありません'; end if;
  if not coalesce(p_ok, false) then update diary_invites set status = 'no', answered_at = now() where id = i.id; return json_build_object('ok', false); end if;
  select * into d from diaries where id = i.diary_id for update;
  -- 月が変わっていたら、いまの月のノートに入る（前の月のページは見せない）
  while d.next_id is not null loop
    select * into d from diaries where id = d.next_id for update;
  end loop;
  if not found or d.closed then update diary_invites set status = 'gone' where id = i.id; raise exception 'このノートは終わっています'; end if;
  if exists(select 1 from diary_members where diary_id = d.id and user_id = me) then
    update diary_invites set status = 'ok', answered_at = now() where id = i.id; return json_build_object('id', d.id, 'code', d.code); end if;
  select count(*) into cnt from diary_members where diary_id = d.id;
  if exists(select 1 from diary_members m join blocks b on (b.blocker = m.user_id and b.blocked = me) or (b.blocker = me and b.blocked = m.user_id) where m.diary_id = d.id) then
    raise exception 'このノートには入れません'; end if;
  if cnt >= d.max_members then update diary_invites set status = 'gone' where id = i.id; raise exception 'このノートはもう全員そろっています'; end if;
  insert into diary_members(diary_id, user_id, nick, pos) values (d.id, me, nick, (select coalesce(max(pos), -1) + 1 from diary_members where diary_id = d.id));
  insert into app_members(user_id, via) values (me, 'invite-diary:' || d.code) on conflict do nothing;
  update diary_invites set status = 'ok', answered_at = now() where id = i.id;
  return json_build_object('id', d.id, 'code', d.code);
end $$;

-- 102：招待を取り消す（送った本人だけ）
create or replace function public.cancel_diary_invite(p_diary uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
  declare me uuid := _me();
  begin
    update diary_invites set status = 'gone', answered_at = now() where diary_id = p_diary and to_user = p_user and from_user = me and status = 'wait';
    if not found then raise exception 'この招待は取り消せませんでした'; end if;
  end $$;


-- =============================================================
-- 仕組み：知らない人との交換日記
-- =============================================================

create or replace function public.ask_exchange(p_note uuid) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); n landmark_notes;
begin
  perform _need_approved();
  if not is_admin() and not _adult(me) then raise exception '知らない人とのノートは、18歳からです'; end if;
  perform pg_advisory_xact_lock(hashtext('n' || me));
  if duari_in.watched(me) then raise exception 'いまは、知らない人とつながれません'; end if;
  select * into n from landmark_notes where id = p_note and not hidden;
  if not found then raise exception 'この日記は見つかりませんでした'; end if;
  if n.author = me then raise exception '自分には申しこめません'; end if;
  if is_banned(n.author) or not (_adult(n.author) or exists(select 1 from admins z where z.user_id = n.author)) then raise exception 'この人には申しこめません'; end if;
  if exists(select 1 from blocks where (blocker = me and blocked = n.author) or (blocker = n.author and blocked = me)) then
    raise exception 'この人には申しこめません'; end if;
  if exists(select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id join diaries d on d.id = a.diary_id
            where a.user_id = me and b.user_id = n.author and not d.closed) then
    raise exception 'この人とはもう交換日記をしています'; end if;
  if exists(select 1 from exchange_asks where from_user = me and to_user = n.author and (status = 'wait' or (status = 'no' and at > now() - interval '30 days'))) then
    raise exception 'この人にはもう申しこんでいます'; end if;
  if (select count(*) from exchange_asks where from_user = me and at > now() - interval '1 day') >= 3 then
    raise exception '申しこめるのは1日3回までです'; end if;
  insert into exchange_asks(from_user, to_user, note_id) values (me, n.author, n.id);
  return json_build_object('ok', true);
end $$;

-- 自分に届いた申しこみ（相手のペンネームと、申しこまれた自分の日記の冒頭だけ。相手の居場所は出さない）
create or replace function public.my_asks() returns table(id uuid, from_name text, my_note text, at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.id, coalesce(p.name, 'だれか'), left(coalesce(n.body, ''), 40), a.at
  from exchange_asks a left join profiles p on p.id = a.from_user left join landmark_notes n on n.id = a.note_id
  where a.to_user = auth.uid() and a.status = 'wait'
    and not exists(select 1 from blocks b where b.blocker = auth.uid() and b.blocked = a.from_user)
  order by a.at
$$;

create or replace function public.answer_ask(p_id uuid, p_ok boolean, p_tz text default NULL, p_cc text default NULL) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); a exchange_asks; fp profiles; d diaries;
begin
  select * into a from exchange_asks where id = p_id and to_user = me and status = 'wait' for update;
  if not found then raise exception 'この申しこみはもうありません'; end if;
  if not coalesce(p_ok, false) then
    update exchange_asks set status = 'no', answered_at = now() where id = a.id;
    return json_build_object('ok', false);
  end if;
  perform _need_approved();
  if not is_admin() and not _adult(me) then raise exception '知らない人とのノートは、18歳からです'; end if;
  if is_banned(a.from_user) or not (_adult(a.from_user) or exists(select 1 from admins ad where ad.user_id = a.from_user)) then raise exception 'この人とは始められません'; end if;
  select * into fp from profiles where id = a.from_user;
  d := _new_diary('random', a.from_user, coalesce(fp.name, 'だれか'), 2, 'slow', coalesce(fp.tz, p_tz), coalesce(fp.cc, p_cc), null, null, false);
  insert into diary_members(diary_id, user_id, nick, pos) values (d.id, me, nick, 1);
  update exchange_asks set status = 'ok', answered_at = now(), diary_id = d.id where id = a.id;
  return json_build_object('id', d.id, 'code', d.code);
end $$;


-- =============================================================
-- 仕組み：手紙（デイリーレター）
-- =============================================================

create or replace function public.post_today(p_body text, p_photo text default NULL, p_tz text default NULL) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); b text := left(trim(coalesce(p_body, '')), 200); d0 date := _local_day(p_tz);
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
end $$;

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

-- 自分の断片。p_tz を渡すと今日の分、渡さなければ全部（思い出の本）
create or replace function public.my_bits(p_tz text default NULL) returns table(id uuid, day date, tm text, body text, photo text, more boolean)
language sql stable security definer set search_path = public as $$
  select x.id, x.day, to_char(x.tm, 'FMHH24:MI'), x.body, x.photo, x.more from daily_bits x
  where x.author = auth.uid() and (p_tz is null or x.day = _local_day(p_tz)) order by x.day desc, x.more, case when x.more then x.at end, x.tm
$$;

create or replace function public.drop_bit(p_id uuid) returns void
language sql security definer set search_path = public as $$
  delete from daily_bits b where b.id = p_id and b.author = _me() and not exists(select 1 from daily_posts x where x.author = b.author and x.day = b.day)
$$;

-- 手紙の中の断片。読んでよい手紙の分だけ返す
create or replace function public.letter_bits(p_ids uuid[]) returns table(post_id uuid, bits json)
language sql stable security definer set search_path = public as $$
  select x.id, json_agg(json_build_object('id', b.id, 'at', to_char(b.tm, 'FMHH24:MI'), 't', b.body, 'p', case when v.f then b.photo end, 's', b.more) order by b.more, case when b.more then b.at end, b.tm)
  from daily_posts x cross join lateral (select _can_view_post(auth.uid(), x.id) f) v join daily_bits b on b.author = x.author and b.day = x.day
  where x.id = any(p_ids[1:200]) and (v.f or _can_open_post(auth.uid(), x.id)) and (v.f or b.body <> '') group by x.id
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
  -- 非公開に戻したあとに書いたつづきは、また公開にしても出さない
  if x.open and not _is_open(me) then update daily_posts set open = false where id = x.id; end if;
end $$;

create or replace function public.drop_more(p_id uuid) returns void
language sql security definer set search_path = public as $$
  delete from daily_bits where id = p_id and author = _me() and more
$$;

-- その日の断片を1通の手紙にする。p_at は手紙を出した時刻
create or replace function public._seal_bits(p_user uuid, p_day date, p_at timestamptz default NULL) returns void
language sql security definer set search_path = public as $$
  insert into daily_posts(author, day, body, photo, at, is_test)
  select p_user, p_day, coalesce(nullif(string_agg(nullif(body, ''), E'\n' order by tm), ''), '写真'),
    (array_agg(photo order by tm) filter (where photo is not null))[1], coalesce(p_at, now()), bool_or(is_test)
  from daily_bits where author = p_user and day = p_day having count(*) > 0
  on conflict (author, day) do nothing
$$;

-- 21時をすぎた断片を手紙にする。p_users が空なら全員（5分ごとの作業から）。
-- 出した時刻は21時の1秒前にする。21時ちょうどからは「おそく届いた手紙」の扱いになるため
create or replace function public._seal_due(p_users uuid[] default NULL) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select distinct b.author, b.day, coalesce(nullif(p.tz, ''), 'Asia/Tokyo') z from daily_bits b join profiles p on p.id = b.author
    where (p_users is null or b.author = any(p_users)) and b.day >= current_date - 3
      and not exists(select 1 from daily_posts x where x.author = b.author and x.day = b.day) and _opened(b.author, b.day)
  loop
    begin perform _seal_bits(r.author, r.day, least(now(), (r.day + _open_at(r.day)) at time zone r.z - interval '1 second'));
    exception when others then null; end;
  end loop;
end $$;

-- 手紙が消えたら、断片も消す。通報されていた手紙の写真は、対応のために写しを残す
create or replace function public._bits_gone() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if duari_in.keep_on(old.author) and exists(select 1 from reports where ref = old.id) then
    insert into kept(user_id, kind, ref, photo) select author, 'daily_bits', old.id, photo from daily_bits where author = old.author and day = old.day and photo is not null; end if;
  delete from daily_bits where author = old.author and day = old.day;
  return old;
end $$;

-- その日の手紙がひらく時刻。2026-12-25の手紙から21時、その前の日の手紙は20時（2026-12-25 ユーザー決定。画面は js/base.js の openH）
create or replace function public._open_at(p_day date) returns time
language sql immutable set search_path = public as $$
  select case when p_day < date '2026-12-25' then time '20:00' else time '21:00' end
$$;

create or replace function public._opened(p_user uuid, p_day date) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(bool_and(_now() >= (p_day + _open_time(p_user, p_day)) at time zone z), false) from (
    select coalesce(nullif(tz, ''), 'Asia/Tokyo') z from profiles where id = p_user
    union all select tz_hold from profiles where id = p_user and tz_hold_until > now()) s
$$;

create or replace function public.can_see_today(p_author uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_author = auth.uid() or (
    exists(select 1 from follows where follower = auth.uid() and followee = p_author)
    and exists(select 1 from follows where follower = p_author and followee = auth.uid())
    and not exists(select 1 from restricts where owner = p_author and target = auth.uid())
    and not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = p_author) or (b.blocker = p_author and b.blocked = auth.uid())))
$$;

create or replace function public.can_see_today_txt(p text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin return public.can_see_today(p::uuid); exception when others then return false; end $$;

create or replace function public._can_view_post(p_viewer uuid, p_post uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare x daily_posts; vtz text; lt timestamp;
begin
  select * into x from daily_posts where id = p_post;
  if not found or x.hidden then return false; end if;
  if x.author = p_viewer then return true; end if;
  if x.is_test and not exists(select 1 from admin_test t where t.user_id = p_viewer) then return false; end if;
  if not exists(select 1 from follows where follower = p_viewer and followee = x.author)
     or not exists(select 1 from follows where follower = x.author and followee = p_viewer)
     or exists(select 1 from restricts where owner = x.author and target = p_viewer)
     or exists(select 1 from blocks b where (b.blocker = p_viewer and b.blocked = x.author) or (b.blocker = x.author and b.blocked = p_viewer)) then return false; end if;
  if not exists(select 1 from daily_posts y where y.author = p_viewer and y.day = x.day) then return false; end if;
  -- 読めるのは、ひらいてから次の日の21時まで（時差でおそく届いた手紙は、届いてから24時間）。そのあとは書いた人だけのもの（2026-12-24 ユーザー決定）
  return _opened(p_viewer, x.day) and (not _opened(p_viewer, x.day + 1) or _now() < x.at + interval '24 hours');
end $$;

-- 1) ホームの手紙：今日書いた全員を1人ずつ調べるのをやめ、自分がフォローしている人の手紙だけを調べる
create or replace function public.tonight(p_tz text default NULL) returns table(author uuid, name text, photo_av text, at timestamptz, body text, photo text, opened boolean, wrote boolean, mine boolean, id uuid, rx int, cm int)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare me uuid := auth.uid(); vtz text := coalesce(nullif(p_tz, ''), 'Asia/Tokyo'); lt timestamp; d0 date; op boolean; w boolean;
  tst boolean := exists(select 1 from admin_test t where t.user_id = auth.uid());
begin
  if me is null then return; end if;
  begin lt := _now() at time zone vtz; exception when others then vtz := 'Asia/Tokyo'; lt := _now() at time zone vtz; end;
  d0 := lt::date;
  if _is_reviewer(me) then perform _review_letters(me, d0); end if;
  perform _seal_due(array(select me union select f.followee from follows f where f.follower = me)); -- 21時をすぎた断片を、先に手紙にする
  w := exists(select 1 from daily_posts x where x.author = me and x.day = d0);
  op := w and lt::time >= _open_time(me, d0) and _opened(me, d0);
  return query
  select x.author, coalesce(pr.name, 'だれか'), pr.photo, x.at,
    case when op or x.author = me then x.body end, case when op or x.author = me then x.photo end, op, w, x.author = me,
    x.id, (select count(*)::int from daily_reactions dr where dr.post_id = x.id), (select count(*)::int from daily_comments dc where dc.post_id = x.id)
  from (select me as u union select f.followee from follows f where f.follower = me) c
    join daily_posts x on x.author = c.u
    left join profiles pr on pr.id = x.author
  where x.day = d0 and not x.hidden and can_see_today(x.author)
    and (not x.is_test or x.author = me or tst)
    and not exists(select 1 from blocks bl where (bl.blocker = me and bl.blocked = x.author) or (bl.blocker = x.author and bl.blocked = me))
  order by (x.author = me) desc, x.at desc;
end $$;

create or replace function public.last_night(p_tz text default NULL) returns table(author uuid, name text, photo_av text, at timestamptz, body text, photo text, opened boolean, wrote boolean, mine boolean, id uuid, rx int, cm int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare me uuid := auth.uid(); vtz text := coalesce(nullif(p_tz, ''), 'Asia/Tokyo'); lt timestamp; d1 date; e boolean;
  tst boolean := exists(select 1 from admin_test t where t.user_id = auth.uid());
begin
  if me is null then return; end if;
  begin lt := _now() at time zone vtz; exception when others then vtz := 'Asia/Tokyo'; lt := _now() at time zone vtz; end;
  d1 := lt::date - 1;
  e := lt::time < _open_time(me, lt::date);
  return query
  select x.author, coalesce(pr.name, 'だれか'), pr.photo, x.at,
    case when o.o or x.author = me then x.body end, case when o.o or x.author = me then x.photo end, o.o, w.w, x.author = me,
    x.id, (select count(*)::int from daily_reactions dr where dr.post_id = x.id), (select count(*)::int from daily_comments dc where dc.post_id = x.id)
  from (select me as u union select f.followee from follows f where f.follower = me) c
    join daily_posts x on x.author = c.u
    left join profiles pr on pr.id = x.author
    cross join lateral (select exists(select 1 from daily_posts y where y.author = me and y.day = x.day) w) w
    cross join lateral (select w.w and _opened(me, x.day) o) o
  -- 21時までは昨日の分。時差でおそく届いた手紙は、21時をすぎても、届いてから24時間は残す
  where ((e and x.day = d1) or (x.day between d1 - 1 and d1 and x.author <> me and o.o and _now() < x.at + interval '24 hours')) and not x.hidden and can_see_today(x.author)
    and (not x.is_test or x.author = me or tst)
    and not exists(select 1 from blocks bl where (bl.blocker = me and bl.blocked = x.author) or (bl.blocker = x.author and bl.blocked = me))
  order by (x.author = me) desc, x.day desc, x.at desc;
end $$;

-- 日付が先の国の友だちが、もう書いた明日の手紙。中身は返さない（封のまま見せるだけ。2026-12-24 ユーザー決定）
create or replace function public.ahead_letters(p_tz text default NULL) returns table(author uuid, name text, photo_av text, at timestamptz, id uuid)
language sql stable security definer set search_path = public as $$
  select x.author, coalesce(pr.name, 'だれか'), pr.photo, x.at, x.id
  from follows f join daily_posts x on x.author = f.followee left join profiles pr on pr.id = x.author
  where f.follower = auth.uid() and x.day = _local_day(p_tz) + 1 and not x.hidden and can_see_today(x.author)
    and (not x.is_test or exists(select 1 from admin_test t where t.user_id = auth.uid()))
  order by x.at desc
$$;

-- 思い出：自分のデイリーレター（プロフィール）
create or replace function public.my_posts() returns table(day date, body text, photo text)
language sql stable security definer set search_path = public as $$
  select x.day, x.body, x.photo from daily_posts x where x.author = auth.uid() order by x.day desc
$$;

-- selfie: true が返るときだけ、アプリは自撮りのボタンを出す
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

-- 手紙に付いた絵文字の種類（多い順）。見てよい手紙の分だけ返す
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

create or replace function public.daily_comment(p_post uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); b text := left(trim(coalesce(p_body, '')), 200);
begin perform _need_profile(); if not _can_view_post(me, p_post) then raise exception 'この手紙はまだひらいていません'; end if;
  if b = '' then raise exception 'なにか書いてから送りましょう'; end if;
  if (select count(*) from daily_comments where user_id = me and at > now() - interval '1 hour') >= 30 then
    raise exception 'コメントが多すぎます。少し時間をおいてください'; end if;
  insert into daily_comments(post_id, user_id, body) values (p_post, me, b);
end $$;

create or replace function public.daily_comment_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  delete from daily_comments c where c.id = p_id
    and (c.user_id = me or exists(select 1 from daily_posts x where x.id = c.post_id and x.author = me));
end $$;

create or replace function public.delete_my_letter(p_day date) returns void
language sql security definer set search_path = public as $$
  insert into push_daily_k select author, day, 'shut' from daily_posts where author = _me() and day = p_day and hidden on conflict do nothing;
  delete from daily_posts where author = _me() and day = p_day
$$;


-- =============================================================
-- 仕組み：公開のアカウント（2026-12-25 ユーザー決定。手紙とプロフィールを、友だちの友だちまで見せる）
-- =============================================================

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
  if exists(select 1 from push_daily_k where user_id = new.author and day = new.day and kind = 'shut') then
    raise exception 'この日の手紙は、もう書けません'; end if;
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

-- 友だちの友だちの手紙。今日の分と、21時までは昨日の分（eve）。1日10通まで、共通の友だちが多い順。via＝だれの友だちか（その人も公開のときだけ。非公開なら出さない）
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
      cross join lateral (select count(*) c, min(q.name) filter (where _is_open(q.id)) n from follows a join follows b on b.follower = a.followee and b.followee = x.author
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
  select p.id from profiles p where p.id = any(p_ids[1:200]) and (exists(select 1 from restricts r where r.owner = p.id and r.target = auth.uid()) or not exists(select 1 from open_accounts o where o.user_id = p.id))
$$;


-- =============================================================
-- 仕組み：友だち
-- =============================================================

create or replace function public.is_friend(p_other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_other = auth.uid() or exists(
    select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id
    join diaries d on d.id = a.diary_id
    where a.user_id = auth.uid() and b.user_id = p_other and d.mode in ('pair', 'group') and not d.is_test)
$$;

create or replace function public.is_friend_txt(p text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin return public.is_friend(p::uuid); exception when others then return false; end $$;

create or replace function public.friend_state(p_user uuid) returns json
language sql stable security definer set search_path = public as $$
  with x as (select
    exists(select 1 from follows where follower = auth.uid() and followee = p_user) a,
    exists(select 1 from follows where follower = p_user and followee = auth.uid()) b,
    exists(select 1 from friend_declines where owner = auth.uid() and target = p_user) d)
  select json_build_object('friend', a and b, 'sent', a and not b, 'received', b and not a and not d,
    'restricted', exists(select 1 from restricts where owner = auth.uid() and target = p_user),
    'open', _book_ok(auth.uid(), p_user), 'shut', exists(select 1 from restricts where owner = p_user and target = auth.uid()) or not exists(select 1 from open_accounts where user_id = p_user)) from x
$$;

-- リクエストを送る。相手から届いていれば、そのまま友だちになる
create or replace function public.friend_request(p_user uuid) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); back boolean; quiet boolean;
begin
  if p_user is null or p_user = me then raise exception '自分には送れません'; end if;
  if not is_approved() then raise exception '参加してから送れます'; end if;
  if not exists(select 1 from profiles where id = p_user) then raise exception 'この人は見つかりませんでした'; end if;
  if is_banned(me) or is_banned(p_user)
     or exists(select 1 from blocks b where (b.blocker = me and b.blocked = p_user) or (b.blocker = p_user and b.blocked = me)) then
    raise exception 'この人には送れません'; end if;
  -- 2人が同時に送っても、順番に処理する
  perform pg_advisory_xact_lock(hashtext('n' || me));
  perform pg_advisory_xact_lock(hashtextextended(least(me, p_user)::text || greatest(me, p_user)::text, 0));
  if exists(select 1 from follows where follower = me and followee = p_user) then return friend_state(p_user); end if;
  back := exists(select 1 from follows where follower = p_user and followee = me);
  if duari_in.apart(me, p_user) then raise exception 'この人には送れません'; end if;
  if not back and (select count(*) from friend_events where from_user = me and kind = 'ask' and at > now() - interval '1 day') >= 30 then
    raise exception '今日はたくさん送りました。また明日どうぞ'; end if;
  insert into follows(follower, followee) values (me, p_user) on conflict do nothing;
  delete from friend_declines where owner = me and target = p_user;
  -- テスト用の相手には記録をつくらない（ログインの記録がない）
  if exists(select 1 from auth.users where id = p_user) then
    -- ことわられた相手と、7日以内に送り直した相手には、通知しない
    quiet := not back and (exists(select 1 from friend_declines where owner = p_user and target = me)
      or exists(select 1 from friend_events where from_user = me and to_user = p_user and kind = 'ask' and at > now() - interval '7 days'));
    insert into friend_events(from_user, to_user, kind, pushed) values (me, p_user, case when back then 'ok' else 'ask' end, quiet);
  end if;
  return friend_state(p_user);
end $$;

-- 友だちをやめる・送ったリクエストを取り消す・届いたリクエストをことわる。どれも相手には伝えない
create or replace function public.friend_remove(p_user uuid) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); a boolean; b boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended(least(me, p_user)::text || greatest(me, p_user)::text, 0));
  a := exists(select 1 from follows where follower = me and followee = p_user);
  b := exists(select 1 from follows where follower = p_user and followee = me);
  if b and not a then
    if exists(select 1 from auth.users where id = p_user) then
      insert into friend_declines(owner, target) values (me, p_user) on conflict do nothing;
    else delete from follows where follower = p_user and followee = me; end if;
  else
    delete from follows where (follower = me and followee = p_user) or (follower = p_user and followee = me);
  end if;
  return friend_state(p_user);
end $$;

-- 友だちの画面に出す人。写真は、友だちと、もともと写真を見られる人だけ
create or replace function public.my_friends() returns table(id uuid, name text, photo text, friend boolean, sent boolean, received boolean, restricted boolean)
language sql stable security definer set search_path = public as $$
  with r as (select u, bool_or(a) a, bool_or(b) b from (
      select followee u, true a, false b from follows where follower = auth.uid()
      union all select follower, false, true from follows where followee = auth.uid()) x group by u)
  select r.u, coalesce(p.name, 'だれか'), case when (r.a and r.b) or public.can_see_photo(r.u) then p.photo end,
    r.a and r.b, r.a and not r.b, r.b and not r.a,
    exists(select 1 from restricts where owner = auth.uid() and target = r.u)
  from r left join profiles p on p.id = r.u
  where not (r.b and not r.a and (public.is_banned(r.u) or exists(select 1 from friend_declines d where d.owner = auth.uid() and d.target = r.u)))
    and not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = r.u) or (b.blocker = r.u and b.blocked = auth.uid()))
  order by 4 desc, 2
$$;

-- 届いているリクエストの数（手紙の画面とお知らせに出す）
create or replace function public.friend_asks() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from follows f where f.followee = auth.uid()
    and not exists(select 1 from follows g where g.follower = auth.uid() and g.followee = f.follower)
    and not exists(select 1 from friend_declines d where d.owner = auth.uid() and d.target = f.follower)
    and not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = f.follower) or (b.blocker = f.follower and b.blocked = auth.uid()))
    and not public.is_banned(f.follower)
$$;

-- おすすめ：友だちの友だち。リクエストを送った人・届いている人は出さない
create or replace function public.friend_suggestions() returns table(id uuid, name text, mutual int, via text[])
language sql stable security definer set search_path = public as $$
  with fr as (select a.followee u from follows a join follows b on b.follower = a.followee and b.followee = a.follower where a.follower = auth.uid()),
  fof as (select a.followee v, a.follower w from follows a join follows b on b.follower = a.followee and b.followee = a.follower
          where a.follower in (select u from fr) and a.followee <> auth.uid())
  select f.v, coalesce(p.name, 'だれか'), count(distinct f.w)::int,
    (array_agg(distinct coalesce(pw.name, 'だれか')))[1:2]
  from fof f left join profiles p on p.id = f.v left join profiles pw on pw.id = f.w
  where not exists(select 1 from follows x where (x.follower = auth.uid() and x.followee = f.v) or (x.follower = f.v and x.followee = auth.uid()))
    and not exists(select 1 from suggest_hides h where h.owner = auth.uid() and h.target = f.v)
    and not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = f.v) or (b.blocker = f.v and b.blocked = auth.uid()))
    and not public.is_banned(f.v) and not duari_in.mixed(auth.uid(), f.v)
  group by f.v, p.name order by 3 desc, 2 limit 12
$$;

create or replace function public.hide_suggestion(p_user uuid) returns void
language sql security definer set search_path = public as $$
  insert into suggest_hides(owner, target) select auth.uid(), id from profiles where id = p_user on conflict do nothing
$$;

create or replace function public.restrict_user(p_user uuid, p_on boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  if p_on then insert into restricts(owner, target) select me, id from profiles where id = p_user on conflict do nothing;
  else delete from restricts where owner = me and target = p_user; end if;
end $$;

create or replace function public.my_friend_link(p_new boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); c text;
begin
  if not is_approved() then raise exception '参加してから使えます'; end if;
  if is_banned(me) then raise exception 'いまは使えません'; end if;
  if not p_new then select code into c from friend_links where user_id = me; if c is not null then return c; end if; end if;
  c := substr(translate(encode(extensions.gen_random_bytes(16), 'hex'), '01', 'xy'), 1, 16);
  insert into friend_links(user_id, code) values (me, c)
    on conflict (user_id) do update set code = case when p_new then excluded.code else friend_links.code end, at = now()
    returning code into c;
  return c;
end $$;

-- リンクをひらいた人に見せるのは、ペンネームだけ。ログインの前でも見える
create or replace function public.friend_link_peek(p_code text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('name', p.name, 'me', l.user_id = auth.uid(),
    'friend', auth.uid() is not null and public._is_friend(auth.uid(), l.user_id))
  from friend_links l join profiles p on p.id = l.user_id
  where l.code = p_code and not public.is_banned(l.user_id)
$$;

create or replace function public.friend_link_accept(p_code text) returns json
language plpgsql security definer set search_path = public as $$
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
  -- 友だちをやめた人・断られた人は、前にもらったリンクではもどれない
  if exists(select 1 from friend_events where kind = 'ok' and ((from_user = me and to_user = o) or (from_user = o and to_user = me)))
     or exists(select 1 from friend_declines where owner = o and target = me) then
    raise exception 'このリンクは使えません。IDで探して、リクエストを送ってください'; end if;
  -- リンクが広まったときの歯止め
  if (select count(*) from friend_events where to_user = o and kind = 'ok' and at > now() - interval '1 day') >= 30 then
    raise exception '今日はたくさんの人が友だちになりました。また明日どうぞ'; end if;
  insert into follows(follower, followee) values (me, o), (o, me) on conflict do nothing;
  delete from friend_declines where (owner = me and target = o) or (owner = o and target = me);
  insert into friend_events(from_user, to_user, kind) values (me, o, 'ok');
  return json_build_object('name', n);
end $$;


-- =============================================================
-- 仕組み：ブロックと通報
-- =============================================================

-- ブロック（2人のノートは終わり、二度とつながらない。3人以上のノートは、ほかの人のために続く）
create or replace function public.block_user(p_diary uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  if not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  if p_user is null or p_user = me then raise exception 'ブロックできません'; end if;
  insert into blocks(blocker, blocked) select me, id from profiles where id = p_user on conflict do nothing;
  if (select count(*) from diary_members where diary_id = p_diary) > 2 then return; end if;
  update diaries set closed = true, closed_by = me, closed_reason = 'block', closed_at = now() where id = p_diary;
end $$;

-- ブロック（ノートの外で。ランドマークのメモで使う）
create or replace function public.block_person(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  if p_user is null or p_user = me then raise exception 'ブロックできません'; end if;
  insert into blocks(blocker, blocked) select me, id from profiles where id = p_user on conflict do nothing;
end $$;

-- ブロックの解除。友だちには自動でもどさない（手紙が知らないうちに見えるようにならないため）
create or replace function public.unblock_person(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  delete from blocks where blocker = me and blocked = p_user;
  if not found then return; end if;
  delete from follows where (follower = me and followee = p_user) or (follower = p_user and followee = me);
end $$;

-- 101：ブロックしたら、2人のあいだの返事待ちの招待と申しこみを終わらせる
create or replace function public._block_clean() returns trigger
language plpgsql security definer set search_path = public as $$
  begin
    update diary_invites set status = 'gone', answered_at = now() where status = 'wait' and ((from_user = new.blocker and to_user = new.blocked) or (from_user = new.blocked and to_user = new.blocker));
    update exchange_asks set status = 'no', answered_at = now() where status = 'wait' and ((from_user = new.blocker and to_user = new.blocked) or (from_user = new.blocked and to_user = new.blocker));
    return null;
  end $$;

create or replace function duari_in.lm_blocked(p_author uuid) returns boolean
language sql stable security definer set search_path = public as $$
    select exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = p_author) or (b.blocker = p_author and b.blocked = auth.uid()))
      or _is_review(auth.uid()) <> _is_review(p_author)
  $$;

-- 1人が知らせられるのは、24時間で10件まで
create or replace function public._report_ok(p_me uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('n' || p_me));
  if (select count(*) from reports where reporter = p_me and at > now() - interval '24 hours') >= 10 then
    raise exception '管理人への知らせは、1日10件までです。急ぐときは、プロフィールの歯車にある「意見を送る」から連絡してください';
  end if;
end $$;

create or replace function public._report_context() returns trigger
language plpgsql security definer set search_path = public as $$
  begin
    if new.diary_id is not null and new.page_n is not null and new.kind is null and duari_in.keep_on(new.reporter) then
      select jsonb_agg(jsonb_build_object('n', p.n, 'author', p.author, 'body', p.body) order by p.n) into new.context from pages p
        where p.diary_id = new.diary_id and p.n between new.page_n - 4 and new.page_n + 4 and p.n <> new.page_n and not p.hidden and (p.deliver_at <= now() or p.author = new.reporter) and duari_in.keep_on(p.author);
    end if;
    return new;
  end $$;

-- 6：通報を管理人にメールでも知らせる。Vault に brevo_key を入れるまでは何もしない。続けて来たときは10分に1通、急ぐ理由はいつでも
create or replace function public._report_mail() returns trigger
language plpgsql security definer set search_path = public as $$
  declare k text; t jsonb; u boolean := new.reason in ('命が心配', '18歳未満が心配');
  begin
    if not u and exists(select 1 from reports where id <> new.id and at > now() - interval '10 minutes') then return new; end if;
    execute 'select decrypted_secret from vault.decrypted_secrets where name = ''brevo_key'' limit 1' into k;
    select jsonb_agg(jsonb_build_object('email', a.email)) into t from admins m join auth.users a on a.id = m.user_id where a.email is not null;
    if k is null or t is null then return new; end if;
    perform net.http_post(url := 'https://api.brevo.com/v3/smtp/email', headers := jsonb_build_object('Content-Type', 'application/json', 'api-key', trim(k)),
      body := jsonb_build_object('sender', jsonb_build_object('name', 'Duari', 'email', 'duari.app@gmail.com'), 'to', t,
        'subject', case when u then '【急ぎ】' else '' end || 'Duariに通報が届きました',
        'textContent', '管理人の画面で確かめてください。' || E'\nhttps://app.duari.workers.dev/#admin-reports'));
    return new;
  exception when others then return new;
  end $$;

-- 止められた人が、消したあとに同じメールで入り直せないように
create or replace function public._ban_mail() returns trigger
language plpgsql security definer set search_path = public as $$
  declare m text := (select email from auth.users where id = new.user_id);
  begin
    if m is not null and exists(select 1 from ban_mails x where x.hash = duari_in.mail_hash(m) and is_banned(x.user_id)) then raise exception 'このアカウントでは使えません'; end if;
    return new;
  end $$;

-- 管理人に知らせる（本文の抜き出しはサーバーで行う）
create or replace function public.report_page(p_diary uuid, p_n int, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); pg pages;
begin
  if not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  select * into pg from pages where diary_id = p_diary and n = p_n and deliver_at <= now();
  if not found then raise exception 'その日記は見つかりませんでした'; end if;
  if exists(select 1 from reports where reporter = me and diary_id = p_diary and page_n = p_n and not handled) then return; end if;
  perform _report_ok(me);
  insert into reports(reporter, diary_id, page_n, author, reason, excerpt)
  values (me, p_diary, p_n, pg.author, left(coalesce(p_reason, 'その他'), 60), pg.body);
end $$;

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

-- 4：人そのものを通報する。名前・紹介・アイコン（ノートからなら、グループの名前も）の写しをつける
create or replace function public.report_person(p_user uuid, p_reason text, p_diary uuid default NULL::uuid) returns void
language plpgsql security definer set search_path = public as $$
  declare me uuid := _me(); p profiles; g text; i uuid;
  begin
    select * into p from profiles where id = p_user;
    if p.id is null or p_user = me then raise exception 'この人は通報できません'; end if;
    if exists(select 1 from reports where reporter = me and author = p_user and kind = 'person' and not handled) then return; end if;
    perform _report_ok(me);
    if p_diary is not null and is_member(p_diary) then select gname into g from diaries where id = p_diary and mode = 'group'; end if;
    insert into reports(reporter, author, reason, excerpt, kind) values (me, p_user, left(coalesce(p_reason, 'その他'), 60),
      concat_ws(E'\n', '名前：' || p.name, '紹介：' || p.bio, 'グループ：' || g), 'person') returning id into i;
    if p.photo is not null and duari_in.keep_on(p_user) then insert into kept(user_id, kind, ref, photo) values (p_user, 'person', i, p.photo); end if;
  end $$;

create or replace function public.report_landmark_note(p_note uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); n landmark_notes;
begin
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
  select * into n from landmark_notes where id = p_note;
  if not found then raise exception 'その日記が見つかりません'; end if;
  if exists(select 1 from reports where reporter = me and lm_note = p_note and not handled) then return; end if;
  perform _report_ok(me);
  insert into reports(reporter, author, reason, excerpt, lm_note) values (me, n.author, left(coalesce(p_reason, ''), 60), n.body, p_note);
end $$;


-- =============================================================
-- 仕組み：みんなの日記
-- =============================================================

create or replace function public._lm_norm(t text) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(regexp_replace(regexp_replace(coalesce(t, ''), '[\s　]', '', 'g'), '^(JR|ＪＲ)', ''), '駅$', '')
$$;

-- 名前でさがした場所のメモ帳を開く（なければつくる）
create or replace function public.open_landmark(p_key text, p_name text, p_lat double precision, p_lng double precision) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); v uuid;
begin
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
  if p_key !~ '^[a-z]{1,10}/Q?[0-9]{1,20}$' then raise exception '場所が正しくありません'; end if;
  if p_lat is null or p_lng is null or abs(p_lat) > 90 or abs(p_lng) > 180 then raise exception '場所が正しくありません'; end if;
  -- 同じ名前の場所が近く（1.5km以内）にあれば、そのメモにまとめる（駅の改札ごとに分かれないように）
  select id into v from landmarks
    where okey = p_key or (_dist_m(lat, lng, p_lat, p_lng) < 1500 and (
            _lm_norm(name) = _lm_norm(p_name))
          and length(_lm_norm(p_name)) >= 2 and length(_lm_norm(name)) >= 2)
    order by (okey = p_key) desc, created_at limit 1;
  if v is not null then return v; end if;
  insert into landmarks(okey, name, lat, lng, created_by)
  values (p_key, coalesce(nullif(left(trim(p_name), 40), ''), '名前のない場所'), p_lat, p_lng, me)
  on conflict (okey) do nothing;
  select id into v from landmarks where okey = p_key;
  return v;
end $$;

-- メモのある場所の数（地図と一覧用）
create or replace function public.landmark_counts() returns table(landmark_id uuid, n bigint, last_at timestamptz)
language sql stable security definer set search_path = public as $$
  select ln.landmark_id, count(*), max(ln.at) from landmark_notes ln
  where public.is_approved() and not ln.hidden and not duari_in.lm_blocked(ln.author) group by ln.landmark_id
$$;

create or replace function public.enter_landmark(p_id uuid, p_lat double precision, p_lng double precision) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); l landmarks; dist double precision;
begin
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
  select * into l from landmarks where id = p_id;
  if not found then raise exception 'その場所が見つかりません'; end if;
  dist := _dist_m(l.lat, l.lng, p_lat, p_lng);
  if dist <= l.radius_m or _is_reviewer(me) or (is_admin() and exists(select 1 from admin_test where user_id = me)) then
    insert into landmark_presence values (p_id, me, now() + interval '30 minutes')
    on conflict (landmark_id, user_id) do update set until = excluded.until;
    return json_build_object('ok', true, 'dist', round(dist));
  end if;
  return json_build_object('ok', false, 'dist', round(dist));
end $$;

-- メモを書く（1つの場所に1日1回、200字まで）
create or replace function public.write_landmark_note(p_id uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nm text := _need_profile(); b text := left(trim(coalesce(p_body, '')), 400); tz text; today date;
begin
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
  if is_banned(me) then raise exception '管理人によって利用が止められています'; end if;
  if b = '' then raise exception 'なにか書いてから置きましょう'; end if;
  if not exists(select 1 from landmark_presence where landmark_id = p_id and user_id = me and until > now()) then
    raise exception 'この場所の近くでだけ書けます'; end if;
  select coalesce(p.tz, 'Asia/Tokyo') into tz from profiles p where p.id = me;
  begin today := (now() at time zone tz)::date; exception when others then today := (now() at time zone 'Asia/Tokyo')::date; end;
  if exists(select 1 from landmark_notes where landmark_id = p_id and author = me and day = today) then
    raise exception 'この場所には今日もう書きました。また明日どうぞ'; end if;
  insert into landmark_notes(landmark_id, author, author_name, body, day) values (p_id, me, nm, b, today);
end $$;

create or replace function public.delete_my_lm_note(p_note uuid) returns void
language sql security definer set search_path = public as $$
  delete from landmark_notes where author = _me() and id = p_note
$$;

create or replace function public.react_lm(p_note uuid, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); n landmark_notes;
begin
  perform _need_profile();
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
  select * into n from landmark_notes where id = p_note and not hidden;
  if not found then raise exception 'その日記が見つかりません'; end if;
  if p_kind is not null and duari_in.lm_blocked(n.author) then raise exception 'その日記は見つかりませんでした'; end if;
  if n.author = me then raise exception '自分の日記にはリアクションできません'; end if;
  if not exists(select 1 from landmark_presence where landmark_id = n.landmark_id and user_id = me and until > now()) then
    raise exception 'この場所の近くでだけできます'; end if;
  if p_kind is null then delete from lm_reactions where note_id = p_note and user_id = me; return; end if;
  if p_kind not in ('heart','good','laugh','wow','sad') then raise exception 'リアクションが正しくありません'; end if;
  insert into lm_reactions(note_id, user_id, kind) values (p_note, me, p_kind)
  on conflict (note_id, user_id) do update set kind = excluded.kind, at = now();
end $$;

create or replace function public.toggle_lm_fav(p_lm uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  if not exists (select 1 from landmarks where id = p_lm) then raise exception 'この場所は見つかりません'; end if;
  if exists (select 1 from lm_favs where user_id = me and landmark_id = p_lm) then
    delete from lm_favs where user_id = me and landmark_id = p_lm; return false;
  end if;
  if (select count(*) from lm_favs where user_id = me) >= 100 then raise exception 'お気に入りは100か所までです'; end if;
  insert into lm_favs(user_id, landmark_id) values (me, p_lm); return true;
end $$;

create or replace function public.poi_all() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_array(id, name, round(lat::numeric, 5), round(lng::numeric, 5))), '[]'::jsonb) from pois
$$;


-- =============================================================
-- 仕組み：ストアの審査
-- =============================================================

-- 審査用のアカウントか、その見本の友だちか
create or replace function public._is_review(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from review_users where user_id = p)
$$;

create or replace function public._is_reviewer(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from review_users where user_id = p and owner is null)
$$;

-- 手紙がひらく時刻。審査の人は21時を待たない
create or replace function public._open_time(p uuid, p_day date) returns time
language sql stable security definer set search_path = public as $$
  select case when _is_reviewer(p) then time '00:00' else _open_at(p_day) end
$$;

-- 見本の友だちの、その日の手紙。審査の日が分からないので、画面をひらいた日に作る
create or replace function public._review_letters(p_user uuid, p_day date) returns void
language sql security definer set search_path = public as $$
  insert into daily_posts(author, day, body, at, pushed)
  select f.id, p_day, (array[
      '駅前のパン屋さんで、焼きたてのクロワッサンを買えた。朝からいい日。',
      '雨だったので、図書館でずっと本を読んでいた。帰りの道に、大きな水たまりができていた。',
      '部活のあと、みんなでアイスを食べた。明日は筋肉痛だと思う。',
      '夕焼けがすごくて、バス停でしばらく見ていた。写真だと伝わらない。',
      '久しぶりにカレーを作った。二日目のほうがおいしいはず。'])[1 + (p_day - date '2026-01-01' + f.k) % 5], now() - interval '1 minute' * f.k, true
  from (select p.id, (row_number() over (order by p.name))::int k from follows a join follows b on b.follower = a.followee and b.followee = a.follower
        join review_users r on r.user_id = a.followee and r.owner = p_user join profiles p on p.id = a.followee where a.follower = p_user) f
  on conflict (author, day) do nothing
$$;

-- 審査の人・見本の友だちと、ほかの人とは、友だち・ノート・申しこみのどれでもつながらない。知らない人とのノートも始められない
create or replace function public._review_wall() returns trigger
language plpgsql security definer set search_path = public as $$
declare j jsonb := to_jsonb(new); bad boolean;
begin
  if not exists(select 1 from review_users) then return new; end if;
  if tg_table_name = 'diary_members' then
    bad := exists(select 1 from diary_members m where m.diary_id = new.diary_id and _is_review(m.user_id) <> _is_review(new.user_id));
    bad := bad or (_is_review(new.user_id) and exists(select 1 from diaries where id = new.diary_id and mode = 'random'));
  else
    bad := _is_review((j->>tg_argv[0])::uuid) <> _is_review((j->>tg_argv[1])::uuid);
  end if;
  if bad then raise exception 'この人とはつながれません'; end if;
  return new;
end $$;

-- 登録したアカウントを審査用にして、見本の友だち・手紙・ノート・みんなの日記を入れる。何度でもやり直せる
create or replace function public.review_setup(p_email text) returns text
language plpgsql security definer set search_path = public as $$
declare u uuid; z text; old uuid[]; f uuid[] := '{}'; i int; d diaries; lm uuid; d0 date;
  names text[] := array['あおい', 'はると', 'ゆい', 'そら', 'れん'];
begin
  select a.id, coalesce(p.tz, 'Asia/Tokyo') into u, z from auth.users a join profiles p on p.id = a.id where lower(a.email) = lower(trim(p_email));
  if u is null then raise exception '先にアプリで登録して、名前を決めてください'; end if;
  if exists(select 1 from admins where user_id = u) then raise exception '管理人のアカウントは、審査用にできません'; end if;
  if exists(select 1 from follows where u in (follower, followee) and not _is_review(case when follower = u then followee else follower end))
     or exists(select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id and b.user_id <> u where a.user_id = u and not _is_review(b.user_id)) then
    raise exception 'もう友だちやノートがあるアカウントは、審査用にできません'; end if;
  d0 := (now() at time zone z)::date;

  -- 前の見本を片づける（このアカウントの分と、もういないアカウントの分）
  select coalesce(array_agg(r.user_id), '{}') into old from review_users r where r.owner = u or (r.owner is not null and not exists(select 1 from auth.users a where a.id = r.owner));
  delete from diaries where id in (select diary_id from diary_members where user_id = any(old));
  delete from landmark_notes where author = any(old);
  delete from lm_reactions where user_id = any(old);
  delete from daily_posts where author = any(old);
  delete from follows where follower = any(old) or followee = any(old);
  delete from profiles where id = any(old);
  delete from review_users r where r.user_id = any(old) or (r.owner is null and not exists(select 1 from auth.users a where a.id = r.user_id));

  insert into review_users(user_id) values (u) on conflict do nothing;
  insert into app_members(user_id, via) values (u, 'review') on conflict do nothing;
  for i in 1..5 loop
    f := f || gen_random_uuid();
    insert into review_users(user_id, owner) values (f[i], u);
    insert into profiles(id, name, tz, cc) values (f[i], names[i], z, 'JP');
  end loop;
  -- 1〜3は友だち、4は「友だちの友だち」、5はフレンドリクエストをくれた人
  insert into follows(follower, followee) select u, f[k] from generate_series(1, 3) k union all select f[k], u from generate_series(1, 3) k
    union all values (f[1], f[4]), (f[4], f[1]), (f[5], u);

  -- あおいさんとのノート。次は審査の人の番
  d := _new_diary('pair', f[1], names[1], 2, 'now', z, null, null, null, false);
  insert into diary_members(diary_id, user_id, nick, pos) select d.id, u, name, 1 from profiles where id = u;
  update diaries set start_date = d0 where id = d.id;
  insert into pages(diary_id, n, day, author, body, date, weather, tz, pushed)
    values (d.id, 1, 1, f[1], 'ノート、はじめてみました。今日は電車で席をゆずってもらって、うれしかった。そっちはどんな一日だった？', d0, 'sun', z, true);

  -- 東京駅の「みんなの日記」
  select id into lm from landmarks where name = '東京駅' order by created_at limit 1;
  if lm is null then
    insert into landmarks(okey, name, lat, lng) values ('node/Q283196', '東京駅', 35.68083, 139.76694) on conflict (okey) do update set name = excluded.name returning id into lm;
  end if;
  insert into landmark_notes(landmark_id, author, author_name, body, day, at) values
    (lm, f[4], names[4], '待ち合わせまで30分。丸の内側の空が広くて、ずっと見ていられる。', d0 - 1, now() - interval '20 hours'),
    (lm, f[2], names[2], '新幹線を見送ったあと、ひとりで駅弁を買って帰った。', d0, now() - interval '3 hours');
  insert into lm_favs(user_id, landmark_id) values (u, lm) on conflict do nothing;
  return 'できました';
end $$;


-- =============================================================
-- 仕組み：写真
-- =============================================================

-- 写真アイコン：本人・管理人・友だち・知らない人モード以外のノートで一緒の人
create or replace function public.can_see_photo(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user = auth.uid() or public.is_admin() or public._is_friend(auth.uid(), p_user) or public._open_ok(auth.uid(), p_user) or exists(
    select 1 from diary_members a
    join diary_members b on b.diary_id = a.diary_id
    join diaries d on d.id = a.diary_id
    where a.user_id = auth.uid() and b.user_id = p_user and d.mode <> 'random')
$$;

create or replace function public.can_see_photo_txt(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.can_see_photo(p::uuid) else false end
$$;

create or replace function public.can_see_page_photo(p_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare f text[] := string_to_array(coalesce(p_name, ''), '/'); dg uuid;
begin
  if array_length(f, 1) is distinct from 4 or f[1] <> 'pages' then return false; end if;
  if f[3] = auth.uid()::text then return true; end if;
  begin dg := f[2]::uuid; exception when others then return false; end;
  if not is_member(dg) then return false; end if;
  if f[4] like 'gicon-%' then return true; end if;
  return exists(select 1 from pages p where p.diary_id = dg and p.photo = p_name and not duari_in.mixed(auth.uid(), p.author) and p.deliver_at <= now() and not p.hidden)
      or exists(select 1 from page_reactions r join pages p on p.id = r.page_id where p.diary_id = dg and r.photo = p_name and not duari_in.mixed(auth.uid(), r.user_id));
end $$;

-- 写真を見られる人：手紙の写真に加えて、ひらける手紙についた自撮りも
create or replace function public.can_see_daily_photo(p_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare f text[] := string_to_array(coalesce(p_name, ''), '/'); x uuid; me uuid := auth.uid();
begin
  if array_length(f, 1) is distinct from 3 or f[1] <> 'daily' then return false; end if;
  if f[2] = me::text then return true; end if;
  select d.id into x from daily_posts d where d.photo = p_name limit 1;
  if x is null then select d.id into x from daily_bits b join daily_posts d on d.author = b.author and d.day = b.day where b.photo = p_name limit 1; end if;
  if x is not null then return _can_view_post(me, x) and not duari_in.mixed(me, (select author from daily_posts where id = x)); end if;
  return exists(select 1 from daily_reactions r where r.photo = p_name and not duari_in.mixed(me, r.user_id) and _can_view_post(me, r.post_id)
    and not exists(select 1 from blocks b where (b.blocker = me and b.blocked = r.user_id) or (b.blocker = r.user_id and b.blocked = me)));
end $$;

-- 通報された手紙の、断片の写真ぜんぶ
create or replace function duari_in.rep_photos(r reports) returns text[]
language sql stable security definer set search_path = public as $$
  select array_agg(q.photo order by q.n) from (
    select b.photo, extract(epoch from b.tm) n from daily_posts x join daily_bits b on b.author = x.author and b.day = x.day where x.id = r.ref and b.photo is not null
    union all select photo, id from kept where ref = r.ref and kind = 'daily_bits') q
  where r.kind = 'letter' and duari_in.keep_on(r.author)
$$;

create or replace function public.admin_can_photo(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
    select public.is_admin() and exists(select 1 from reports r where not r.handled and (duari_in.rep_photo(r) = p_name or p_name = any(duari_in.rep_photos(r))))
  $$;

-- 5：通報された手紙の写真とアイコンも、対応が終わるまで見られる（手紙の写真は、ポリシーの新しい版が始まる日から）
create or replace function duari_in.rep_photo(r reports) returns text
language sql stable security definer set search_path = public as $$
    select case when r.kind = 'person' then coalesce((select photo from kept where ref = r.id and kind = 'person' limit 1), (select photo from profiles where id = r.author))
      when r.kind = 'letter' and duari_in.keep_on(r.author) then coalesce((select photo from daily_posts where id = r.ref), (select photo from kept where ref = r.ref and kind = 'daily_posts' limit 1))
      when r.diary_id is not null then coalesce((select coalesce(p.photo, h.photo) from pages p left join hidden_pages h on h.page_id = p.id where p.diary_id = r.diary_id and p.n = r.page_n),
        (select photo from kept where diary_id = r.diary_id and n = r.page_n and photo is not null limit 1)) end
  $$;

-- ノートの中に、大人と18歳未満の両方がいるか（いれば写真をつけられない）
create or replace function public.photo_ok(p_diary uuid) returns boolean
language sql stable security definer set search_path = public as $$
    select public.is_member(p_diary) and not exists(select 1 from diary_members m where m.diary_id = p_diary and duari_in.mixed(auth.uid(), m.user_id))
  $$;

create or replace function public._photo_sig(p_text text) returns text
language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(convert_to(p_text, 'UTF8'), convert_to(k, 'UTF8'), 'sha256'), 'hex') from public._photo_cfg
$$;

create or replace function public._photo_get_ok(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and public._has_account() and coalesce(case split_part(p, '/', 1)
    when 'avatars' then public.is_admin() or public.can_see_photo_txt(split_part(p, '/', 2))
    when 'pages' then public.can_see_page_photo(p) or (public.is_admin() and public.admin_can_photo(p))
    when 'daily' then public.can_see_daily_photo(p) or (public.is_admin() and public.admin_can_photo(p)) end, false)
$$;

-- 写真を置く前に呼ぶ。名前を決めて、5分だけ使える印を返す
create or replace function public.photo_put(p_dir text, p_size int, p_kind text default NULL) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); f text[] := string_to_array(coalesce(p_dir, ''), '/'); c public._photo_cfg; b int; p text; e bigint := extract(epoch from now())::bigint + 300;
begin
  if me is null or not public._has_account() then raise exception '写真を送れませんでした'; end if;
  if not coalesce(case
    when f[1] in ('avatars', 'daily') and array_length(f, 1) = 2 then f[2] = me::text and public.is_approved() and p_kind is null
    when f[1] = 'pages' and array_length(f, 1) = 3 then f[3] = me::text and public.is_member_txt(f[2]) and (p_kind is null or p_kind in ('gicon', 'gicon-off')) end, false)
    then raise exception '写真を送れませんでした'; end if;
  if public.is_banned(me) and not public.is_admin() then raise exception '写真を送れませんでした'; end if;
  perform pg_advisory_xact_lock(hashtext('n' || me));
  select * into c from public._photo_cfg;
  if not found or not c.on_ then return null; end if;
  -- 保存先に Cloudflare を加えたポリシーになってから同意した人の写真だけを置く。まだの人は Supabase のまま（管理人は知っているのでよい）
  if not public.is_admin() and not exists(select 1 from public.agreements a where a.user_id = me and a.at >= c.since) then return null; end if;
  if coalesce(p_size, 0) not between 50 and 1200000 then raise exception '写真が大きすぎます'; end if;
  if (select count(*) from public.photo_files where owner = me and at > now() - interval '1 day') >= 100 then raise exception '今日はもう写真を送れません'; end if;
  -- いっぱい（450MB）になっていない、いちばん前の箱に入れる。全部いっぱいなら Supabase に置く
  select n into b from generate_series(1, c.boxes) n left join public._photo_box x using (n) where coalesce(x.bytes, 0) < 450000000 order by n limit 1;
  if b is null then return null; end if;
  p := p_dir || '/' || coalesce(p_kind || '-', '') || (extract(epoch from clock_timestamp()) * 1000)::bigint || '-' || encode(extensions.gen_random_bytes(5), 'hex') || '.c' || b || case when p_kind = 'gicon-off' then '.png' else '.jpg' end;
  insert into public.photo_files(path, owner, box, size) values (p, me, b, p_size);
  insert into public._photo_box as x values (b, p_size) on conflict (n) do update set bytes = x.bytes + excluded.bytes;
  return jsonb_build_object('path', p, 'q', '?e=' || e || '&n=' || p_size || '&s=' || public._photo_sig('put|' || p || '|' || p_size || '|' || e));
end $$;

-- 見てよい写真にだけ、6時間使える印を返す
create or replace function public.photo_links(p_paths text[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e bigint := extract(epoch from now())::bigint + 21600;
begin
  if coalesce(array_length(p_paths, 1), 0) > 200 then raise exception '一度に読める写真は200枚までです'; end if;
  return (select coalesce(jsonb_object_agg(p, '?e=' || e || '&s=' || public._photo_sig('get|' || p || '|' || e)), '{}')
    from (select distinct unnest(p_paths) p) x where public._photo_get_ok(p));
end $$;

-- グループの写真の一覧（メンバーだけ）
create or replace function public.photo_gicons(p_diary uuid) returns setof text
language sql stable security definer set search_path = '' as $$
  select path from public.photo_files where path like 'pages/' || p_diary || '/%' and split_part(path, '/', 4) like 'gicon-%' and gc = 0
    and public._has_account() and public.is_member(p_diary)
$$;

-- 自分の手紙を消したとき、つけた写真も次の片づけで消す。送りそこねたグループの写真も一覧から外す
create or replace function public.photo_drop(p_path text) returns void
language sql security definer set search_path = '' as $$
  update public.photo_files set gc = 1 where path = p_path and owner = auth.uid() and gc = 0 and not exists(select 1 from public.kept k where k.photo = p_path)
    and ((path like 'daily/%' and not exists(select 1 from public.daily_posts d where d.photo = p_path) and not exists(select 1 from public.daily_bits d where d.photo = p_path)) or split_part(path, '/', 4) like 'gicon-%')
$$;

-- 使われていない写真の片づけで、自撮りを消さないように
create or replace function public._orphan_photos(p_limit int default 50) returns setof text
language sql security definer set search_path = public as $$
  select o.name from storage.objects o
  where o.bucket_id = 'photos' and o.created_at < now() - interval '7 days' and split_part(o.name, '/', 4) not like 'gicon-%'
    and not exists(select 1 from pages p where p.photo = o.name)
    and not exists(select 1 from hidden_pages h where h.photo = o.name)
    and not exists(select 1 from page_reactions r where r.photo = o.name)
    and not exists(select 1 from daily_reactions dr where dr.photo = o.name)
    and not exists(select 1 from daily_posts x where x.photo = o.name)
    and not exists(select 1 from daily_bits x where x.photo = o.name)
    and not exists(select 1 from profiles f where f.photo = o.name)
    and not exists(select 1 from kept k where k.photo = o.name)
  order by o.created_at limit greatest(1, least(coalesce(p_limit, 50), 200))
$$;

-- 使われなくなった写真を片づける（1日1回、_tidy から）。届かなかったときのために3日つづけて知らせてから、一覧からも消す
create or replace function public._photo_gc() returns int
language plpgsql security definer set search_path = '' as $$
declare c public._photo_cfg; l text[]; e bigint := extract(epoch from now())::bigint + 600;
begin
  select * into c from public._photo_cfg; if not found then return 0; end if;
  with d as (delete from public.photo_files where gc > 3 returning box, size), s as (select box, sum(size) z from d group by box)
    update public._photo_box x set bytes = greatest(0, x.bytes - s.z) from s where x.n = s.box;
  update public.photo_files o set gc = 1 where path in (select o.path from public.photo_files o
    where o.gc = 0 and o.at < now() - interval '7 days' and split_part(o.path, '/', 4) not like 'gicon-%'
      and not exists(select 1 from public.pages x where x.photo = o.path)
      and not exists(select 1 from public.hidden_pages x where x.photo = o.path)
      and not exists(select 1 from public.page_reactions x where x.photo = o.path)
      and not exists(select 1 from public.daily_reactions x where x.photo = o.path)
      and not exists(select 1 from public.daily_posts x where x.photo = o.path)
      and not exists(select 1 from public.daily_bits x where x.photo = o.path)
      and not exists(select 1 from public.profiles x where x.photo = o.path) and not exists(select 1 from public.kept x where x.photo = o.path)
    order by o.at limit 150);
  update public.photo_files set gc = 1 where path in (select o.path from public.photo_files o
    where o.gc = 0 and o.at < now() - interval '7 days' and split_part(o.path, '/', 4) like 'gicon-%'
      and (not exists(select 1 from public.diaries d where d.id::text = split_part(o.path, '/', 2))
        or exists(select 1 from public.photo_files n where n.gc = 0 and not n.failed and n.at > o.at and n.at < now() - interval '1 hour'
          and n.path like 'pages/' || split_part(o.path, '/', 2) || '/%' and split_part(n.path, '/', 4) like 'gicon-%'))
    order by o.at limit 150);
  with u as (update public.photo_files set gc = gc + 1 where path in (select path from public.photo_files where gc > 0 order by gc desc, at limit 200) returning path)
    select array_agg(path order by path) into l from u;
  if l is null then return 0; end if;
  perform net.http_post(url := c.url || 'p/sweep', body := jsonb_build_object('paths', to_jsonb(l), 'e', e::text, 's', public._photo_sig('gc|' || array_to_string(l, E'\n') || '|' || e)), headers := '{"Content-Type":"application/json"}'::jsonb);
  return array_length(l, 1);
end $$;


-- =============================================================
-- 仕組み：お知らせと通知
-- =============================================================

create or replace function public.mark_notices_seen(p_ids uuid[]) returns void
language sql security definer set search_path = public as $$
  update notices set seen = true where user_id = auth.uid() and id = any(p_ids)
$$;

create or replace function public.save_push_sub(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 or length(p_p256dh) > 200 or length(p_auth) > 100 then
    raise exception '通知の設定が正しくありません'; end if;
  insert into push_subs(endpoint, user_id, p256dh, auth) values (p_endpoint, me, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = me, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  delete from push_subs where user_id = me and endpoint <> p_endpoint and endpoint not in (select endpoint from push_subs where user_id = me and endpoint <> p_endpoint order by created_at desc, endpoint limit 9);
end $$;

create or replace function public.delete_push_sub(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_subs where endpoint = p_endpoint and user_id = auth.uid()
$$;

create or replace function public.my_push_prefs() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce((select off from push_prefs where user_id = auth.uid()), '{}'::text[])
$$;

create or replace function public.save_push_prefs(p_off text[]) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  insert into push_prefs(user_id, off)
    values (me, array(select k from unnest(array['remind','open','comment','note','friend','news']) k where k = any(coalesce(p_off, '{}'))))
    on conflict (user_id) do update set off = excluded.off;
end $$;

-- 通知の札（tag）から種類を決める。管理人からの大事なお知らせなどは null ＝いつも届く
create or replace function public._push_kind(p_tag text) returns text
language sql immutable set search_path = public as $$
  select case
    when p_tag in ('remind', 'open', 'news') then p_tag
    when p_tag like 'dl-%' then 'open'
    when p_tag like 'dc-%' then 'comment'
    when p_tag like 'fr-%' then 'friend'
    when p_tag like 'd-%' or p_tag in ('daily', 'n-nudge', 'n-invite') then 'note'
  end
$$;

-- スマホの通知：リクエストが届いた／友だちになった。送る前に取り消された・ことわられた・ブロックされた分は送らない
create or replace function public._push_friends() returns table(endpoint text, p256dh text, auth text, title text, body text, url text, tag text)
language sql security definer set search_path = public as $$
  with u as (update friend_events set pushed = true where pushed = false returning from_user, to_user, kind)
  select s.endpoint, s.p256dh, s.auth, 'Duari',
    coalesce(p.name, 'だれか') || case when u.kind = 'ok' then 'さんと友だちになりました' else 'さんから、フレンドリクエストが届きました' end,
    'https://duari-app.github.io/#follows', 'fr-' || u.kind || '-' || u.from_user
  from u join push_subs s on s.user_id = u.to_user left join profiles p on p.id = u.from_user
  where exists(select 1 from follows f where f.follower = u.from_user and f.followee = u.to_user)
    and (u.kind = 'ok') = exists(select 1 from follows f where f.follower = u.to_user and f.followee = u.from_user)
    and not exists(select 1 from friend_declines d where d.owner = u.to_user and d.target = u.from_user)
    and not exists(select 1 from blocks b where (b.blocker = u.from_user and b.blocked = u.to_user) or (b.blocker = u.to_user and b.blocked = u.from_user))
    and not public.is_banned(u.from_user)
$$;

-- 通報が届いたら、管理人みんなに通知する（5分ごとの通知でまとめて）
create or replace function public._push_collect() returns table(endpoint text, p256dh text, auth text, title text, body text, url text, tag text)
language plpgsql security definer set search_path = public as $$
declare r record; pg pages; d diaries; h uuid; lt timestamp; n_open int; app text := 'https://duari-app.github.io/';
begin
  create temp table if not exists _msg(user_id uuid, title text, body text, url text, tag text) on commit drop;
  for pg in update pages set pushed = true where pushed = false and deliver_at <= now() returning * loop
    select * into d from diaries where id = pg.diary_id;
    if not found or d.is_test or (d.closed and coalesce(d.closed_reason, '') = 'block') then continue; end if;
    h := case when pg.n = (select max(n) from pages where diary_id = d.id) and not d.closed and (_today(d, 0) > _month_end(d.start_date)) is not true then _holder(d, pg, _today(d, 0)) end;
    insert into _msg
      select dm.user_id, 'Duari',
             coalesce(p.name, 'だれか') || ' さんの日記が届きました' || case when dm.user_id = h then '。次はあなたの番です' else '' end,
             app || '#d-' || d.code, 'd-' || d.code
      from diary_members dm left join profiles p on p.id = pg.author
      where dm.diary_id = d.id and dm.user_id <> pg.author;
  end loop;
  with u as (update daily_comments set pushed = true where pushed = false returning daily_comments.post_id, daily_comments.user_id)
  insert into _msg select x.author, 'Duari', coalesce(p.name, 'だれか') || 'さんが、あなたのデイリーレターにコメントしました', app || '#home', 'dc-' || x.id
    from u join daily_posts x on x.id = u.post_id left join profiles p on p.id = u.user_id where x.author <> u.user_id;
  with u as (update notices set pushed = true where pushed = false returning notices.user_id, notices.kind, notices.body, notices.url)
  insert into _msg select u.user_id, 'Duari', case when u.kind in ('nudge','invite','info') then u.body else '管理人からお知らせがあります' end, app || coalesce(u.url, ''), 'n-' || u.kind from u;
  with u as (update announcements set pushed = true where pushed = false returning announcements.title)
  insert into _msg select distinct ps.user_id, 'Duariのお知らせ', u.title, app || '#news', 'news' from u cross join push_subs ps;
  with u as (update reports set pushed = true where pushed = false returning reports.id)
  insert into _msg select a.user_id, 'Duari', '管理人への知らせが' || (select count(*) from u) || '件届きました。管理人画面で確かめてください',
    app || '#admin-reports', 'rep' from admins a where exists(select 1 from u);
  for r in select distinct s.user_id, coalesce(p.tz, 'Asia/Tokyo') as tz from push_subs s left join profiles p on p.id = s.user_id loop
    begin lt := now() at time zone r.tz; exception when others then lt := now() at time zone 'Asia/Tokyo'; end;
    if extract(hour from lt) = extract(hour from _open_at(lt::date)) - 1
       and not exists(select 1 from push_daily_k k where k.user_id = r.user_id and k.day = lt::date and k.kind = 'remind')
       and not exists(select 1 from daily_posts x where x.author = r.user_id and x.day = lt::date)
       and not exists(select 1 from daily_bits x where x.author = r.user_id and x.day = lt::date)
       and exists(select 1 from follows a join follows b on b.follower = a.followee and b.followee = a.follower where a.follower = r.user_id) then
      insert into push_daily_k values (r.user_id, lt::date, 'remind') on conflict do nothing;
      insert into _msg values (r.user_id, 'Duari', 'あと1時間で開封です。デイリーレターを書いて、封をしましょう', app || '#home', 'remind');
    end if;
    if extract(hour from lt) <> extract(hour from _open_at(lt::date)) then
      with k as (insert into push_daily_k select r.user_id, x.day, 'open' from daily_posts x join profiles p on p.id = x.author
        where x.author = r.user_id and p.tz_hold_until > now() and x.day between lt::date - 1 and lt::date
          and _opened(r.user_id, x.day) and (x.day + _open_at(x.day)) at time zone p.tz_hold > now() - interval '1 hour'
        on conflict do nothing returning user_id)
      insert into _msg select k.user_id, 'Duari', '開封の時間です。デイリーレターがひらきました', app || '#home', 'open' from k;
      continue;
    end if;
    if not exists(select 1 from push_daily_k k where k.user_id = r.user_id and k.day = lt::date and k.kind = 'open')
       and exists(select 1 from daily_posts x where x.author = r.user_id and x.day = lt::date) and _opened(r.user_id, lt::date) then
      insert into push_daily_k values (r.user_id, lt::date, 'open') on conflict do nothing;
      select count(*) into n_open from daily_posts x
        where x.day = lt::date and x.author <> r.user_id and not x.hidden and not x.is_test
          and exists(select 1 from follows a where a.follower = r.user_id and a.followee = x.author)
          and exists(select 1 from follows b where b.follower = x.author and b.followee = r.user_id)
          and not exists(select 1 from restricts rs where rs.owner = x.author and rs.target = r.user_id)
          and not exists(select 1 from blocks bl where (bl.blocker = r.user_id and bl.blocked = x.author) or (bl.blocker = x.author and bl.blocked = r.user_id));
      insert into _msg values (r.user_id, 'Duari',
        case when n_open > 0 then '開封の時間です。友だち' || n_open || '人のデイリーレターがひらきました' else '開封の時間です。あなたの手紙がひらきました' end,
        app || '#home', 'open');
    end if;
    if exists(select 1 from push_daily pd where pd.user_id = r.user_id and pd.day = lt::date) then continue; end if;
    insert into push_daily values (r.user_id, lt::date);
    if _my_turn(r.user_id) then
      insert into _msg values (r.user_id, 'Duari', 'あなたの番のノートがあります', app || '#shelf', 'daily');
    end if;
  end loop;
  -- 自分の21時のあとに届いた友だちの手紙（時差、または遅く書いた日）。もうひらけて、まだ画面に出ているものだけ（2026-12-24 ユーザー決定）
  with u as (update daily_posts set pushed = true where pushed = false returning id, author, day, at, hidden, is_test)
  insert into _msg select v.id, 'Duari', coalesce(p.name, 'だれか') || 'さんの手紙が届きました。もうひらけます', app || '#home', 'dl-' || u.id
    from u join follows f on f.followee = u.author join follows b on b.follower = u.author and b.followee = f.follower
      join profiles v on v.id = f.follower left join profiles p on p.id = u.author
    where not u.hidden and not u.is_test and _opened(v.id, u.day)
      and u.at >= (u.day + _open_at(u.day)) at time zone coalesce(nullif(v.tz, ''), 'Asia/Tokyo')
      and now() < greatest((u.day + 1 + _open_at(u.day + 1)) at time zone coalesce(nullif(v.tz, ''), 'Asia/Tokyo'), u.at + interval '24 hours')
      and exists(select 1 from daily_posts y where y.author = v.id and y.day = u.day and y.at < u.at)
      and not exists(select 1 from restricts rs where rs.owner = u.author and rs.target = v.id)
      and not exists(select 1 from blocks bl where (bl.blocker = v.id and bl.blocked = u.author) or (bl.blocker = u.author and bl.blocked = v.id))
      and not exists(select 1 from _msg m where m.user_id = v.id and m.tag = 'open')
      and not exists(select 1 from push_daily_k k where k.user_id = v.id and k.day = u.day and k.kind = 'dl:' || u.author);
  -- 手紙のつづき。知らせるのは、リアクションかコメントをくれた友だちだけ。同じ手紙では1回だけ（2026-12-25 ユーザー決定）
  insert into push_daily_k select distinct m.user_id, x.day, 'dl:' || x.author from _msg m join daily_posts x on m.tag = 'dl-' || x.id on conflict do nothing;
  with u as (select b.at, x.id, x.author, x.day from daily_bits b join daily_posts x on x.author = b.author and x.day = b.day
      where b.more and b.at > now() - interval '15 minutes' and not x.is_test),
    v as (select post_id, user_id, at from daily_reactions union all select post_id, user_id, at from daily_comments),
    k as (insert into push_daily_k select distinct v.user_id, u.day, 'more:' || u.id from u join v on v.post_id = u.id
      where v.user_id <> u.author and v.at < u.at and _can_view_post(v.user_id, u.id)
      on conflict do nothing returning user_id, kind)
  insert into _msg select k.user_id, 'Duari', coalesce(p.name, 'だれか') || 'さんが、手紙のつづきを書きました', app || '#home', 'dl-' || x.id
    from k join daily_posts x on x.id = substr(k.kind, 6)::uuid left join profiles p on p.id = x.author;
  return query select s.endpoint, s.p256dh, s.auth, m.title, m.body, m.url, m.tag from _msg m join push_subs s on s.user_id = m.user_id;
end $$;

-- 今回送る分を列に入れて、待っている数を返す
create or replace function public._push_enqueue() returns int
language plpgsql security definer set search_path = public as $$
begin
  perform _seal_due();
  delete from push_queue where made_at < now() - interval '12 hours' or (tries >= 3 and taken_at < now() - interval '3 minutes');
  insert into push_queue(endpoint, p256dh, auth, title, body, url, tag)
    select c.endpoint, c.p256dh, c.auth, c.title, c.body, c.url, c.tag
    from (select * from _push_collect() union all select * from _push_friends()) c
    where not exists(select 1 from push_subs s join push_prefs p on p.user_id = s.user_id
                     where s.endpoint = c.endpoint and _push_kind(c.tag) = any(p.off));
  return (select count(*) from push_queue where taken_at is null or taken_at < now() - interval '3 minutes');
end $$;

-- 列から取り出す。3分たっても送り終わりの知らせがないものは、もう一度出す
create or replace function public._push_take(p_limit int default 200) returns table(id bigint, endpoint text, p256dh text, auth text, title text, body text, url text, tag text)
language sql security definer set search_path = public as $$
  update push_queue q set taken_at = now(), tries = q.tries + 1
  where q.id in (
    select w.id from push_queue w
    where w.tries < 3 and (w.taken_at is null or w.taken_at < now() - interval '3 minutes')
    order by w.id limit greatest(1, least(coalesce(p_limit, 200), 500)) for update skip locked)
  returning q.id, q.endpoint, q.p256dh, q.auth, q.title, q.body, q.url, q.tag
$$;

create or replace function public._push_done(p_ids bigint[]) returns void
language sql security definer set search_path = public as $$
  delete from push_queue where id = any(p_ids)
$$;


-- =============================================================
-- 仕組み：毎日の片づけ
-- =============================================================

-- 5) たまり続ける作業の記録を、毎日片づける（日記・手紙・写真には触れない）
create or replace function public._tidy() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from kept where at < now() - interval '1 year'; delete from watch_hits where at < now() - interval '30 days'; update reports set context = null where context is not null and at < now() - interval '1 year'; delete from push_daily where day < current_date - 7;
  delete from push_daily_k where day < current_date - 7;
  -- 通報と対応の記録は1年まで（プライバシーポリシー第8条）。まだ対応していない通報と、続いている利用停止は残す
  if now() >= timestamptz '2027-01-03 00:00+09' then
    delete from reports where handled and at < now() - interval '1 year';
    delete from hidden_pages where at < now() - interval '1 year';
    delete from admin_log where at < now() - interval '1 year';
    delete from bans where until < now() - interval '1 year';
    delete from ban_mails m where not is_banned(m.user_id);
  end if;
  delete from daily_bits b where b.day < current_date - 4 and not exists(select 1 from daily_posts x where x.author = b.author and x.day = b.day);
  begin execute 'delete from cron.job_run_details where start_time < now() - interval ''2 days'''; exception when others then null; end;
  begin perform public._photo_gc(); exception when others then null; end;
end $$;


-- =============================================================
-- 仕組み：管理人
-- =============================================================

-- 管理人がまだいなければ true
create or replace function public.has_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from admins)
$$;

-- 管理人になる：管理人がまだいなければ管理人専用の合言葉、いれば管理人の招待の合言葉
create or replace function public.claim_admin(p_secret text) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); h text; inv admin_invite_codes;
begin
  if not public._has_account() then raise exception '先にアカウントをつくってください'; end if;
  perform pg_advisory_xact_lock(hashtext('duari_claim_admin'));
  if exists(select 1 from admins where user_id = me) then return json_build_object('ok', true); end if;
  if (select count(*) from join_fails where user_id = me and at > now() - interval '1 hour') >= 10 then
    raise exception 'まちがいが多いので、1時間ほど待ってからもう一度どうぞ'; end if;
  if not exists(select 1 from admins) then
    if not exists(select 1 from admin_secret where hash = encode(sha256(convert_to(upper(trim(coalesce(p_secret, ''))), 'UTF8')), 'hex')) then
      insert into join_fails(user_id) values (me);
      return json_build_object('error', '管理人の合言葉がちがいます'); end if;
    insert into admins(user_id) values (me);
    insert into app_members(user_id, via) values (me, 'admin') on conflict do nothing;
    return json_build_object('ok', true);
  end if;
  h := _admin_code_hash(p_secret);
  select * into inv from admin_invite_codes
    where hash = h and used_by is null and not revoked and expires_at > now() for update;
  if inv.id is null or not exists(select 1 from admins where user_id = inv.created_by) then
    insert into join_fails(user_id) values (me);
    return json_build_object('error', '管理人の招待の合言葉がちがうか、期限が切れています'); end if;
  update admin_invite_codes set used_by = me, used_at = now() where id = inv.id;
  insert into admins(user_id, invited_by) values (me, inv.created_by);
  insert into app_members(user_id, via) values (me, 'admin') on conflict do nothing;
  insert into admin_log(action, target_user, detail, by_user)
    values ('admin_add', me, '招待した人：' || coalesce((select name from profiles where id = inv.created_by), ''), inv.created_by);
  return json_build_object('ok', true);
end $$;

create or replace function public._admin_code_hash(p text) returns text
language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(upper(regexp_replace(coalesce(p, ''), '[[:space:]ー－-]', '', 'g')), 'UTF8')), 'hex')
$$;

-- 最初の管理人（招待なしでなった人のうち一番早い人）
create or replace function public._admin_owner() returns uuid
language sql stable security definer set search_path = public as $$
  select user_id from admins where invited_by is null order by at, user_id limit 1
$$;

-- 管理人：管理人の招待の合言葉をつくる（1回きり・24時間。合言葉はこのときだけ返す）
create or replace function public.admin_make_admin_invite() returns json
language plpgsql security definer set search_path = public as $$
declare c text; a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; i int; ex timestamptz := now() + interval '24 hours';
begin
  perform _need_admin();
  if (select count(*) from admin_invite_codes where used_by is null and not revoked and expires_at > now()) >= 5 then
    raise exception 'まだ使われていない招待が5つあります。いらないものを取り消してからどうぞ'; end if;
  loop
    c := '';
    for i in 1..8 loop c := c || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
    c := substr(c, 1, 4) || '-' || substr(c, 5, 4);
    exit when not exists(select 1 from admin_invite_codes where hash = _admin_code_hash(c));
  end loop;
  insert into admin_invite_codes(hash, created_by, expires_at) values (_admin_code_hash(c), auth.uid(), ex);
  perform _alog('admin_invite', null, null, '24時間・1回だけ');
  return json_build_object('code', c, 'expires', ex);
end $$;

-- 管理人：まだ使われていない管理人の招待を取り消す
create or replace function public.admin_revoke_admin_invite(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  update admin_invite_codes set revoked = true where id = p_id and used_by is null and not revoked;
  if found then perform _alog('admin_invite_revoke', null, null, null); end if;
end $$;

-- 管理人：管理人の一覧と、まだ使われていない招待
create or replace function public.admin_admins() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare ow uuid := _admin_owner();
begin
  perform _need_admin();
  return jsonb_build_object(
    'admins', coalesce((select jsonb_agg(jsonb_build_object('id', a.user_id, 'name', p.name, 'photo', p.photo, 'at', a.at,
        'owner', a.user_id = ow, 'me', a.user_id = auth.uid(), 'by', ip.name) order by a.at)
      from admins a left join profiles p on p.id = a.user_id left join profiles ip on ip.id = a.invited_by), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'by', p.name, 'at', i.created_at, 'expires', i.expires_at) order by i.created_at desc)
      from admin_invite_codes i left join profiles p on p.id = i.created_by
      where i.used_by is null and not i.revoked and i.expires_at > now()), '[]'::jsonb));
end $$;

-- 管理人：管理人から外す（自分でやめるのも可）。最初の管理人は外せない。最後の1人も外せない
create or replace function public.admin_remove(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  perform pg_advisory_xact_lock(hashtext('duari_claim_admin'));
  if not exists(select 1 from admins where user_id = p_user) then raise exception 'この人は管理人ではありません'; end if;
  if p_user = _admin_owner() then raise exception '最初の管理人は外せません'; end if;
  if (select count(*) from admins) <= 1 then raise exception '管理人が1人もいなくなるので外せません'; end if;
  delete from admins where user_id = p_user;
  delete from admin_test where user_id = p_user;
  -- この人がつくった、まだ使われていない招待も使えなくする
  update admin_invite_codes set revoked = true where created_by = p_user and used_by is null and not revoked;
  perform _alog('admin_remove', p_user, null, case when p_user = auth.uid() then '自分でやめた' else null end);
end $$;

-- 管理人マーク用：だれが管理人か（idだけ）
create or replace function public.admin_ids() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(user_id), '{}') from admins
$$;

-- 利用状況の数字
create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare jst date := (now() at time zone 'Asia/Tokyo')::date;
begin
  perform _need_admin();
  return jsonb_build_object(
    'users', (select count(*) from profiles where not is_test),
    'new7', (select count(*) from profiles where not is_test and created_at > now() - interval '7 days'),
    'today', (select count(distinct author) from (select author from pages where at > now() - interval '24 hours' union all select author from landmark_notes where at > now() - interval '24 hours' union all select author from daily_posts where not is_test and at > now() - interval '24 hours') t),
    'week', (select count(distinct author) from (select author from pages where at > now() - interval '7 days' union all select author from landmark_notes where at > now() - interval '7 days' union all select author from daily_posts where not is_test and at > now() - interval '7 days') t),
    'streak7', (select count(*) from (select author from (select author, at from pages union all select author, at from daily_posts where not is_test) w where (at at time zone 'Asia/Tokyo')::date > jst - 7
                 group by author having count(distinct (at at time zone 'Asia/Tokyo')::date) >= 7) s),
    'best', (select coalesce(max(c), 0) from (select author, count(distinct (at at time zone 'Asia/Tokyo')::date) c from (select author, at from pages union all select author, at from daily_posts where not is_test) w group by author) s),
    'pages', (select count(*) from pages p join diaries d on d.id = p.diary_id where not d.is_test),
    'letters', (select count(*) from daily_posts where not is_test), 'lmnotes', (select count(*) from landmark_notes),
    'reactions', (select count(*) from page_reactions) + (select count(*) from lm_reactions),
    'modes', (select coalesce(jsonb_object_agg(mode, c), '{}'::jsonb) from (select mode, count(*) c from diaries where not is_test and not closed group by mode) m)
  );
end $$;

-- 利用者の一覧（数字だけ。日記の中身は返さない）
create or replace function public.admin_users() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _need_admin();
  return coalesce((select jsonb_agg(x order by x->>'last' desc nulls last) from (
    select jsonb_build_object(
      'id', p.id, 'name', p.name, 'photo', p.photo, 'cc', p.cc, 'since', p.created_at,
      'via', am.via, 'admin', exists(select 1 from admins a where a.user_id = p.id),
      'ban', b.until, 'banned', b.user_id is not null and (b.until is null or b.until > now()), 'out', coalesce(b.is_out, false),
      'notes', (select count(*) from diary_members m join diaries d on d.id = m.diary_id where m.user_id = p.id and not d.is_test),
      'pages', (select count(*) from pages g where g.author = p.id),
      'last', greatest((select max(at) from pages g where g.author = p.id), (select max(at) from landmark_notes l where l.author = p.id), (select max(at) from daily_posts x where x.author = p.id and not x.is_test))
    ) x from profiles p left join app_members am on am.user_id = p.id left join bans b on b.user_id = p.id
    where not p.is_test) s), '[]'::jsonb);
end $$;

-- 同じノートに同じペンネームが2人いる＝二重アカウントの候補
create or replace function public.admin_dupes() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _need_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('diary', d.code, 'gname', d.gname, 'name', pa.name,
      'a', a.user_id, 'b', b.user_id,
      'a_pages', (select count(*) from pages g where g.diary_id = d.id and g.author = a.user_id),
      'b_pages', (select count(*) from pages g where g.diary_id = d.id and g.author = b.user_id),
      'a_at', a.joined_at, 'b_at', b.joined_at))
    from diary_members a join diary_members b on b.diary_id = a.diary_id and a.user_id < b.user_id
    join profiles pa on pa.id = a.user_id join profiles pb on pb.id = b.user_id
    join diaries d on d.id = a.diary_id
    where lower(trim(pa.name)) = lower(trim(pb.name)) and not d.is_test), '[]'::jsonb);
end $$;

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

-- 二重アカウントをまとめる（from の分を to へ移し、from はノートから外す）
create or replace function public.admin_merge_users(p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  if p_from = p_to then raise exception '同じ人です'; end if;
  if not exists(select 1 from profiles where id = p_to) then raise exception 'まとめる先が見つかりません'; end if;
  -- ノート：to がいないノートは from の席をそのまま to に、両方いるノートは from を外す
  delete from diary_members m where m.user_id = p_from and exists(select 1 from diary_members x where x.diary_id = m.diary_id and x.user_id = p_to);
  update diary_members set user_id = p_to where user_id = p_from;
  update pages set author = p_to where author = p_from;
  delete from page_reactions r where r.user_id = p_from and exists(select 1 from page_reactions x where x.page_id = r.page_id and x.user_id = p_to);
  update page_reactions set user_id = p_to where user_id = p_from;
  update landmark_notes set author = p_to where author = p_from;
  delete from lm_reactions r where r.user_id = p_from and exists(select 1 from lm_reactions x where x.note_id = r.note_id and x.user_id = p_to);
  update lm_reactions set user_id = p_to where user_id = p_from;
  insert into lm_favs(user_id, landmark_id) select p_to, landmark_id from lm_favs where user_id = p_from on conflict do nothing;
  delete from lm_favs where user_id = p_from;
  insert into blocks(blocker, blocked) select p_to, blocked from blocks where blocker = p_from and blocked <> p_to on conflict do nothing;
  delete from blocks where blocker = p_from;
  perform _merge_letters(p_from, p_to);
  update match_waits set by_user = p_to where by_user = p_from;
  insert into app_members(user_id, via) select p_to, via from app_members where user_id = p_from on conflict do nothing;
  perform _alog('merge', p_to, null, 'まとめた元：' || coalesce((select name from profiles where id = p_from), '') || '（' || left(p_from::text, 8) || '）');
end $$;

create or replace function public.admin_ban(p_user uuid, p_days int) returns void
language plpgsql security definer set search_path = public as $$
declare u timestamptz := case when coalesce(p_days, 0) > 0 then now() + make_interval(days => p_days) end;
begin
  perform _need_admin();
  insert into bans(user_id, until, is_out) values (p_user, u, false)
  on conflict (user_id) do update set at = now(), until = excluded.until, is_out = false;
  delete from match_waits where by_user = p_user;
  perform _alog('ban', p_user, null, case when coalesce(p_days, 0) > 0 then p_days::text || '日' else '期限なし' end);
  perform _notify(p_user, 'ban', 'きまりに反する書き込みがあったため、管理人が利用を止めました（'
    || coalesce(to_char(u at time zone coalesce((select nullif(tz, '') from profiles where id = p_user), 'Asia/Tokyo'), 'MM/DD HH24:MI') || ' まで', '期限なし') || '）。');
end $$;

create or replace function public.admin_unban(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  delete from bans where user_id = p_user;
  perform _alog('unban', p_user, null, null);
  perform _notify(p_user, 'unban', '利用を再開できるようになりました。');
end $$;

create or replace function public.admin_unwatch(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
  begin
    perform _need_admin();
    delete from watch_hits where user_id = p_user;
    update reports set handled = true where author = p_user and kind = 'watch';
    perform _alog('unwatch', p_user, null, '知らない人とつながれるようにもどした');
  end $$;

create or replace function public.admin_out(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  update diaries set closed = true, closed_by_admin = true, closed_at = now()
  where not closed and id in (select diary_id from diary_members where user_id = p_user);
  insert into bans(user_id, until, is_out) values (p_user, null, true)
  on conflict (user_id) do update set at = now(), until = null, is_out = true;
  delete from match_waits where by_user = p_user;
  perform _alog('out', p_user, null, null);
  perform _notify(p_user, 'ban', 'きまりに反する書き込みがあったため、管理人が退会の手続きをしました。');
end $$;

create or replace function public.admin_notify(p_user uuid, p_kind text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  perform _notify(p_user, p_kind, left(p_body, 400));
  perform _alog(case when p_kind = 'warn' then 'warn' else 'notify' end, p_user, null, left(p_body, 120));
end $$;

-- 管理人：ひとこと紹介を消す
create or replace function public.admin_clear_bio(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  update profiles set bio = null, updated_at = now() where id = p_user;
  perform _alog('bio_clear', p_user, null, 'ひとこと紹介を消した');
end $$;

-- 名前・アイコン・紹介をまとめて消す（管理人）
create or replace function public.admin_clear_person(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
  begin
    perform _need_admin();
    update profiles set name = '名前なし', photo = null, bio = null, updated_at = now() where id = p_user;
    update diary_members set nick = '名前なし' where user_id = p_user;
    update landmark_notes set author_name = '名前なし' where author = p_user;
    perform _alog('bio_clear', p_user, null, '名前・アイコン・紹介を消した');
  end $$;

-- 通報の一覧に出す、ノートの今の状態（中身は返さない）
create or replace function public.admin_report_state() returns jsonb
language plpgsql stable security definer set search_path = public as $$
  begin
    perform _need_admin();
    return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'closed', coalesce(d.closed, false),
      'hidden', coalesce(p.hidden, x.hidden, false), 'photo', case when not r.handled then duari_in.rep_photo(r) end, 'photos', case when not r.handled then duari_in.rep_photos(r) end))
      from reports r left join diaries d on d.id = r.diary_id left join pages p on p.diary_id = r.diary_id and p.n = r.page_n
      left join daily_posts x on r.kind = 'letter' and x.id = r.ref), '[]'::jsonb);
  end $$;

create or replace function public.admin_report_done(p_report uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r reports;
begin
  perform _need_admin();
  update reports set handled = true where id = p_report returning * into r;
  if found then perform _alog('report_done', r.author, r.diary_id, r.reason); end if;
  if found then perform _notify(r.reporter, 'result', 'お知らせいただいた件を確認し、対応しました。ありがとうございました。'); end if;
end $$;

create or replace function public.admin_letter_act(p_report uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r reports;
begin
  perform _need_admin();
  select * into r from reports where id = p_report;
  if r.kind = 'letter' then update daily_posts set hidden = not hidden where id = r.ref;
  elsif r.kind = 'comment' then delete from daily_comments where id = r.ref; end if;
  perform _alog('letter_act', r.author, null, left(r.excerpt, 40));
end $$;

create or replace function public.admin_set_closed(p_diary uuid, p_closed boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  update diaries set closed = p_closed, closed_by = null, closed_by_admin = p_closed,
    closed_at = case when p_closed then now() end, closed_reason = null where id = p_diary;
  perform _alog(case when p_closed then 'close' else 'reopen' end, null, p_diary, null);
end $$;

create or replace function public.admin_toggle_hidden(p_diary uuid, p_n int) returns boolean
language plpgsql security definer set search_path = public as $$
declare pg pages; h hidden_pages;
begin
  perform _need_admin();
  select * into pg from pages where diary_id = p_diary and n = p_n for update;
  if not found then raise exception 'その日記は見つかりませんでした'; end if;
  if pg.hidden then
    select * into h from hidden_pages where page_id = pg.id;
    if not found then raise exception '1年を過ぎて消えたので、元に戻せません'; end if;
    update pages set hidden = false, body = coalesce(h.body, ''), photo = h.photo where id = pg.id;
    delete from hidden_pages where page_id = pg.id;
    perform _alog('show', pg.author, p_diary, p_n::text || '番目の日記');
    return false;
  end if;
  insert into hidden_pages(page_id, body, photo) values (pg.id, pg.body, pg.photo)
  on conflict (page_id) do update set body = excluded.body, photo = excluded.photo;
  update pages set hidden = true, body = '', photo = null where id = pg.id;
  perform _alog('hide', pg.author, p_diary, p_n::text || '番目の日記');
  return true;
end $$;

-- みんなの日記の見回り（新しい順）
create or replace function public.admin_lm_recent(p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _need_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'lm', l.name, 'lmid', l.id, 'author', n.author, 'name', n.author_name,
      'body', n.body, 'at', n.at, 'hidden', n.hidden) order by n.at desc)
    from (select * from landmark_notes order by at desc limit greatest(1, least(500, p_limit))) n join landmarks l on l.id = n.landmark_id), '[]'::jsonb);
end $$;

create or replace function public.admin_toggle_lm_note(p_note uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception '管理人だけができます'; end if;
  update landmark_notes set hidden = not hidden where id = p_note;
  perform _alog('lm_toggle', (select author from landmark_notes where id = p_note), null, (select case when hidden then '隠した：' else 'もどした：' end || left(body, 40) from landmark_notes where id = p_note));
end $$;

-- 管理人：招待の合言葉をつくる
create or replace function public.admin_make_invite(p_uses int default 1) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  perform _need_admin();
  loop
    c := _gen_code();
    exit when not exists(select 1 from app_invites where code = c);
  end loop;
  insert into app_invites(code, uses_left) values (c, greatest(1, least(50, coalesce(p_uses, 1))));
  perform _alog('invite', null, null, c || '（' || greatest(1, least(50, coalesce(p_uses, 1))) || '人分）');
  return c;
end $$;

-- 招待の合言葉の一覧と取り消し
create or replace function public.admin_invites() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _need_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('code', i.code, 'left', i.uses_left, 'at', i.created_at,
      'used', (select coalesce(jsonb_agg(jsonb_build_object('id', m.user_id, 'name', p.name, 'at', m.at) order by m.at), '[]'::jsonb)
               from app_members m left join profiles p on p.id = m.user_id where m.via = 'invite:' || i.code))
    order by i.created_at desc) from app_invites i), '[]'::jsonb);
end $$;

create or replace function public.admin_revoke_invite(p_code text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  update app_invites set uses_left = 0 where code = p_code;
  perform _alog('revoke_invite', null, null, p_code);
end $$;

-- 止める・受けつける。いっぱいのときに受けつけると、上限をいまの人数より300人上にする
create or replace function public.admin_set_signup(p_open boolean) returns void
language plpgsql security definer set search_path = public as $$
declare n int; m int;
begin
  if not is_admin() then raise exception '管理人だけが使えます'; end if;
  select count(*) into n from app_members;
  select (value->>'max')::int into m from app_settings where key = 'signup';
  m := coalesce(m, 300);
  if p_open and n >= m then m := n + 300; end if;
  insert into app_settings(key, value) values ('signup', jsonb_build_object('open', p_open, 'max', m))
    on conflict (key) do update set value = excluded.value;
end $$;

create or replace function public.admin_set_maintenance(p_on boolean, p_msg text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  insert into app_settings(key, value) values ('maintenance', jsonb_build_object('on', p_on, 'msg', left(coalesce(p_msg, ''), 200)))
  on conflict (key) do update set value = excluded.value, at = now();
  perform _alog(case when p_on then 'maint_on' else 'maint_off' end, null, null, p_msg);
end $$;

create or replace function public.admin_announce(p_title text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception '管理人だけができます'; end if;
  insert into announcements(title, body) values (left(trim(p_title), 60), left(trim(p_body), 1000));
  perform _alog('announce', null, null, p_title);
end $$;

create or replace function public.admin_delete_announcement(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception '管理人だけができます'; end if;
  delete from announcements where id = p_id;
end $$;

-- 対応の記録に「だれがしたか」をつける
create or replace function public.admin_log_list(p_limit int default 200) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _need_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'action', l.action, 'user', p.name, 'diary', d.code, 'detail', l.detail, 'by', bp.name) order by l.at desc)
    from (select * from admin_log order by at desc limit greatest(1, least(1000, p_limit))) l
    left join profiles p on p.id = l.target_user left join diaries d on d.id = l.target_diary
    left join profiles bp on bp.id = l.by_user), '[]'::jsonb);
end $$;

-- データの書き出し（バックアップ）。1人の日記の本文・写真は入れない
create or replace function public.admin_export() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _need_admin();
  perform _alog('export', null, null, null);
  return jsonb_build_object(
    'at', now(),
    'profiles', (select coalesce(jsonb_agg(to_jsonb(p) - 'photo'), '[]') from profiles p),
    'diaries', (select coalesce(jsonb_agg(to_jsonb(d) - 'code'), '[]') from diaries d),
    'members', (select coalesce(jsonb_agg(to_jsonb(m)), '[]') from diary_members m),
    'pages', (select coalesce(jsonb_agg(to_jsonb(g) - 'body' - 'photo'), '[]')
              from pages g join diaries d on d.id = g.diary_id),
    'letters', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'author', x.author, 'day', x.day, 'at', x.at, 'hidden', x.hidden)), '[]') from daily_posts x), 'letter_comments', (select coalesce(jsonb_agg(jsonb_build_object('post_id', c.post_id, 'user_id', c.user_id, 'at', c.at)), '[]') from daily_comments c), 'landmarks', (select coalesce(jsonb_agg(to_jsonb(l)), '[]') from landmarks l),
    'landmark_notes', (select coalesce(jsonb_agg(to_jsonb(n)), '[]') from landmark_notes n),
    'reports', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from reports r),
    'bans', (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from bans b),
    'announcements', (select coalesce(jsonb_agg(to_jsonb(a)), '[]') from announcements a),
    'admin_log', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from admin_log x)
  );
end $$;

create or replace function public.admin_poi_add(p_name text, p_lat double precision, p_lng double precision, p_kind text default 'spot') returns text
language plpgsql security definer set search_path = public as $$
declare i text := 'm:' || replace(gen_random_uuid()::text, '-', '');
begin
  perform _need_admin();
  if coalesce(trim(p_name), '') = '' then raise exception '名前を入れてください'; end if;
  insert into pois(id, name, lat, lng, kind) values (i, left(trim(p_name), 60), p_lat, p_lng, coalesce(p_kind, 'spot'));
  perform _alog('poi_add', null, null, p_name);
  return i;
end $$;

create or replace function public.admin_poi_del(p_id text) returns void
language plpgsql security definer set search_path = public as $$
declare nm text;
begin
  perform _need_admin();
  delete from pois where id = p_id returning name into nm;
  if p_id not like 'm:%' then insert into pois_removed(id, name) values (p_id, nm) on conflict do nothing; end if;
  perform _alog('poi_del', null, null, nm);
end $$;

create or replace function public.admin_poi_find(p_q text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _need_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'lat', lat, 'lng', lng, 'kind', kind))
    from (select * from pois where name ilike '%' || p_q || '%' order by char_length(name) limit 30) s), '[]'::jsonb);
end $$;


-- =============================================================
-- 仕組み：管理人のテストモード
-- =============================================================

-- テストモード：テスト相手（架空の人）とテストノートを作る
create or replace function public._fake(i int) returns uuid
language plpgsql security definer set search_path = public as $$
declare id uuid := gen_random_uuid();
  names text[] := array['テスト太郎','テスト花子','テスト次郎','テスト桜','テスト健'];
  tzs text[] := array['Asia/Tokyo','Europe/London','America/New_York','Australia/Sydney','Asia/Seoul'];
  ccs text[] := array['JP','GB','US','AU','KR'];
  k int := (i % 5) + 1;
begin
  insert into profiles(id, name, tz, cc, is_test) values (id, names[k], tzs[k], ccs[k], true);
  return id;
end $$;

create or replace function public.admin_make_test(p_n int, p_tz text default NULL, p_cc text default NULL) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); nick text := _need_profile(); d diaries; i int; f uuid;
begin
  perform _need_admin();
  d := _new_diary(case when p_n = 2 then 'pair' else 'group' end, me, nick, p_n, 'now', p_tz, p_cc, 'テストグループ', '#2f2f2f', true);
  for i in 1..(p_n - 1) loop
    f := _fake(i - 1);
    insert into diary_members(diary_id, user_id, nick, pos) select d.id, f, name, i from profiles where id = f;
  end loop;
  return json_build_object('id', d.id, 'code', d.code);
end $$;

create or replace function public.admin_make_wait() returns void
language plpgsql security definer set search_path = public as $$
declare f uuid; d diaries; p profiles;
begin
  perform _need_admin();
  f := _fake(floor(random() * 5)::int);
  select * into p from profiles where id = f;
  d := _new_diary('random', f, p.name, 2, 'slow', p.tz, p.cc, null, null, true);
  insert into match_waits(diary_id, by_user) values (d.id, f);
end $$;

create or replace function public.admin_clear_test() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform _need_admin();
  perform _clear_test_extra();
  delete from match_waits where by_user in (select id from profiles where is_test);
  with x as (delete from diaries where is_test returning 1) select count(*) into n from x;
  delete from diary_members where user_id in (select id from profiles where is_test);
  delete from profiles where is_test;
  return n;
end $$;

create or replace function public._clear_test_extra() returns void
language sql security definer set search_path = public as $$
  delete from daily_posts where is_test or author in (select id from profiles where is_test);
  delete from daily_bits where is_test or author in (select id from profiles where is_test);
  delete from follows where follower in (select id from profiles where is_test) or followee in (select id from profiles where is_test);
  delete from restricts where owner in (select id from profiles where is_test) or target in (select id from profiles where is_test);
  delete from landmark_notes where author in (select id from profiles where is_test);
  delete from lm_reactions where user_id in (select id from profiles where is_test);
  delete from page_reactions where user_id in (select id from profiles where is_test);
$$;

create or replace function public.admin_test_start() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  insert into admin_test(user_id, started_at) values (auth.uid(), now())
  on conflict (user_id) do update set started_at = now();
end $$;

create or replace function public.admin_test_do(p_what text, p_n int default 1, p_tz text default NULL) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); f uuid; i int; n int := 0; d0 date; nm text; lm uuid; pg bigint; nt uuid;
  bodies text[] := array['駅前のパン屋で新作のクロワッサン。','雨。図書館で課題をやっつけた。','友だちと夜まで公園でしゃべってた','バイト帰りの夕焼けがきれいだった','部活の試合、ぎりぎりで勝った！','昼寝しすぎて夜ねむれない','新しい曲をずっとリピートしてる','カレーを作ったら作りすぎた','電車で寝過ごして2駅もどった','久しぶりに地元の友だちに会えた'];
  kinds text[] := array['heart','good','laugh','wow','sad'];
begin
  perform _need_admin();
  if not exists(select 1 from admin_test where user_id = me) then raise exception 'テストモードをオンにしてください'; end if;
  d0 := (_now() at time zone coalesce(nullif(p_tz,''), (select tz from profiles where id = me), 'Asia/Tokyo'))::date;
  p_n := greatest(1, least(coalesce(p_n,1), 60));
  if p_what = 'friends' then
    for i in 1..p_n loop f := _fake(floor(random()*5)::int);
      insert into follows(follower, followee) values (me, f), (f, me) on conflict do nothing; n := n + 1; end loop;
    return n || '人のテスト友だちを作りました';
  elsif p_what = 'follower' then
    for i in 1..p_n loop f := _fake(floor(random()*5)::int);
      insert into follows(follower, followee) values (f, me) on conflict do nothing; n := n + 1; end loop;
    return n || '件のフレンドリクエストが届きました';
  elsif p_what in ('today','yesterday') then
    for f in select p.id from profiles p where p.is_test and exists(select 1 from follows a where a.follower = me and a.followee = p.id)
        and exists(select 1 from follows b where b.follower = p.id and b.followee = me) loop
      insert into daily_posts(author, day, body, is_test) values (f, case when p_what = 'today' then d0 else d0 - 1 end, bodies[1 + floor(random()*10)::int], true)
        on conflict (author, day) do nothing;
      n := n + 1; end loop;
    if n = 0 then raise exception '先に「テスト友だちを作る」を押してください'; end if;
    return n || '人のテスト友だちが' || case when p_what = 'today' then '今日' else '昨日' end || 'の出来事を書きました';
  elsif p_what = 'mine' then
    for i in 1..p_n loop
      insert into daily_posts(author, day, body, is_test) values (me, d0 - i, bodies[1 + floor(random()*10)::int], true) on conflict (author, day) do nothing;
      get diagnostics n = row_count; end loop;
    return 'あなたのデイリーレターを、昨日から' || p_n || '日分作りました（連続日数と思い出の本に出ます）';
  elsif p_what = 'mine_today' then
    insert into daily_posts(author, day, body, is_test) values (me, d0, bodies[1 + floor(random()*10)::int], true) on conflict (author, day) do nothing;
    return 'あなたのデイリーレターを書きました';
  elsif p_what = 'ask' then
    for i in 1..p_n loop f := _fake(floor(random()*5)::int);
      insert into exchange_asks(from_user, to_user) values (f, me); n := n + 1; end loop;
    return n || '件の交換日記の申しこみが届きました';
  elsif p_what = 'react' then
    for pg in select p.id from pages p where p.author = me order by p.at desc limit p_n loop
      f := _fake(floor(random()*5)::int);
      insert into page_reactions(page_id, user_id, kind) values (pg, f, kinds[1 + floor(random()*5)::int]) on conflict do nothing; n := n + 1; end loop;
    for nt in select x.id from landmark_notes x where x.author = me order by x.at desc limit p_n loop
      f := _fake(floor(random()*5)::int);
      insert into lm_reactions(note_id, user_id, kind) values (nt, f, kinds[1 + floor(random()*5)::int]) on conflict do nothing; n := n + 1; end loop;
    if n = 0 then raise exception '先にノートかみんなの日記に書いてください'; end if;
    return n || '件のリアクションが届きました';
  elsif p_what = 'lmnotes' then
    select x.landmark_id into lm from landmark_notes x where x.author = me order by x.at desc limit 1;
    if lm is null then select l.id into lm from landmarks l order by l.created_at desc limit 1; end if;
    if lm is null then raise exception '先にみんなの日記をどこかに書いてください'; end if;
    for i in 1..p_n loop f := _fake(floor(random()*5)::int); select name into nm from profiles where id = f;
      insert into landmark_notes(landmark_id, author, author_name, body, day) values (lm, f, nm, bodies[1 + floor(random()*10)::int], d0); n := n + 1; end loop;
    return n || '件のみんなの日記を、' || (select name from landmarks where id = lm) || 'に置きました';
  end if;
  raise exception 'わからない操作です';
end $$;

create or replace function public.admin_test_off(p_off int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  update admin_test set off = greatest(0, least(coalesce(p_off, 0), 365)) where user_id = auth.uid();
end $$;

-- テストを終えたら、自分のテスト中のデイリーレターと、テスト中につけたリアクション・コメントも消す
create or replace function public.admin_test_end() returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); st timestamptz; nd int := 0; np int := 0; nm int := 0; nr int := 0;
begin
  perform _need_admin();
  select started_at into st from admin_test where user_id = me;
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
  delete from lm_favs where user_id = me and at >= st;
  if st is not null then
    with x as (delete from pages where author = me and at >= st returning 1) select count(*) into np from x;
    with x as (delete from landmark_notes where author = me and at >= st returning 1) select count(*) into nm from x;
    delete from landmarks l where l.created_by = me and l.created_at >= st
      and not exists(select 1 from landmark_notes n where n.landmark_id = l.id);
    with x as (delete from page_reactions where user_id = me and at >= st returning 1) select count(*) into nr from x;
    with y as (delete from lm_reactions where user_id = me and at >= st returning 1) select nr + count(*) into nr from y;
    delete from daily_reactions where user_id = me and at >= st;
    delete from daily_comments where user_id = me and at >= st;
    delete from nudges where from_user = me and day >= (st at time zone 'UTC')::date - 1;
    delete from reports where reporter = me and at >= st;
    delete from blocks where blocker = me and at >= st;
  end if;
  delete from admin_test where user_id = me;
  return json_build_object('diaries', nd, 'pages', np, 'memos', nm, 'reactions', nr);
end $$;

set check_function_bodies = on;


-- =============================================================
-- 自動で動くもの（トリガー）
-- =============================================================

create trigger ban_mail before insert on public.app_members for each row execute function public._ban_mail();
create trigger block_clean after insert on public.blocks for each row execute function public._block_clean();
create trigger keep before delete on public.daily_comments for each row execute function public._keep();
create trigger ng before insert on public.daily_comments for each row execute function public._ng_guard('body');
create trigger safe before insert on public.daily_comments for each row execute function public._safe_guard('body');
create trigger keep before delete on public.daily_posts for each row execute function public._keep();
create trigger ng before insert or update of body on public.daily_bits for each row execute function public._ng_guard('body');
create trigger safe before insert or update of body on public.daily_bits for each row execute function public._safe_guard('body');
create trigger post_open before insert on public.daily_posts for each row execute function public._post_open();
create trigger bits after delete on public.daily_posts for each row execute function public._bits_gone();
create trigger ng before insert on public.daily_posts for each row execute function public._ng_guard('body');
create trigger safe before insert on public.daily_posts for each row execute function public._safe_guard('body');
create trigger close_next after update of closed on public.diaries for each row WHEN ((new.closed AND (NOT old.closed) AND (new.next_id IS NOT NULL) AND (new.closed_by IS NOT NULL) AND (NOT COALESCE(new.closed_by_admin, false)))) execute function public._close_next();
create trigger ng before insert or update of gname on public.diaries for each row execute function public._ng_guard('gname');
create trigger safe before insert or update of gname on public.diaries for each row execute function public._safe_guard('gname');
create trigger cap before insert on public.diary_members for each row execute function public._random_cap();
create trigger keep before delete on public.landmark_notes for each row execute function public._keep();
create trigger ng before insert on public.landmark_notes for each row execute function public._ng_guard('body');
create trigger safe before insert on public.landmark_notes for each row execute function public._safe_guard('body');
create trigger keep before delete or update of photo on public.pages for each row execute function public._keep();
create trigger ng before insert on public.pages for each row execute function public._ng_guard('body');
create trigger safe before insert on public.pages for each row execute function public._safe_guard('body');
create trigger ng before insert or update of name, bio on public.profiles for each row execute function public._ng_guard('name', 'bio');
create trigger safe before insert or update of name, bio on public.profiles for each row execute function public._safe_guard('name', 'bio');
create trigger tz_hold before update of tz on public.profiles for each row execute function public._tz_hold();
create trigger wall before insert on public.follows for each row execute function public._review_wall('follower', 'followee');
create trigger wall before insert on public.exchange_asks for each row execute function public._review_wall('from_user', 'to_user');
create trigger wall before insert on public.diary_members for each row execute function public._review_wall();
create trigger to_group after insert on public.diary_members for each row execute function public._to_group();
create trigger ctx before insert on public.reports for each row execute function public._report_context();
create trigger mail after insert on public.reports for each row execute function public._report_mail();


-- =============================================================
-- だれが読めるか（書きこみは、すべて上の関数を通す）
-- =============================================================

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop execute format('alter table public.%I enable row level security', t); end loop;
end $$;

create policy r on public.admin_log for select to public using (is_admin());
create policy r on public.admins for select to public using (user_id = (select auth.uid()));
create policy r on public.announcements for select to public using ((select auth.uid()) is not null);
create policy r on public.app_invites for select to public using (is_admin());
create policy r on public.app_members for select to public using ((user_id = (select auth.uid())) or is_admin());
create policy r on public.app_settings for select to public using (true);
create policy r on public.bans for select to public using ((user_id = (select auth.uid())) or is_admin());
create policy r on public.blocks for select to public using ((blocker = (select auth.uid())) or is_admin());
create policy r on public.diaries for select to public using (is_member(id) or admin_can(id));
create policy r on public.diary_members for select to public using (is_member(diary_id) or admin_can(diary_id));
create policy r on public.hidden_pages for select to public using (exists (select 1 from pages p where ((p.id = hidden_pages.page_id) and admin_can(p.diary_id))));
create policy r on public.landmark_notes for select to public
  using (
    is_admin()
    or (author = (select auth.uid()))
    or (is_approved()
      and (not hidden)
      and (exists (select 1 from landmark_presence lp where ((lp.landmark_id = landmark_notes.landmark_id) and (lp.user_id = (select auth.uid())) and (lp.until > now()))))
      and (not duari_in.lm_blocked(author))));
create policy r on public.landmark_presence for select to public using (user_id = (select auth.uid()));
create policy r on public.landmarks for select to public using (is_approved());
create policy lm_favs_own on public.lm_favs for select to authenticated using (user_id = (select auth.uid()));
create policy r on public.lm_reactions for select to public using (exists (select 1 from landmark_notes n where (n.id = lm_reactions.note_id)));
create policy r on public.match_waits for select to public using (is_admin());
create policy r on public.notices for select to public using ((user_id = (select auth.uid())) or is_admin());
create policy r on public.page_reactions for select to public
  using (
    exists (select 1 from pages p where ((p.id = page_reactions.page_id) and (is_member(p.diary_id) or admin_can(p.diary_id)))));
create policy r on public.pages for select to public using (admin_can(diary_id) or (is_member(diary_id) and ((author = (select auth.uid())) or (deliver_at <= now()))));
create policy r on public.profiles for select to public using ((id = (select auth.uid())) or is_admin());
create policy r on public.reports for select to public using (is_admin());

-- 写真の置き場所
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
  values ('photos', 'photos', false, 3145728, array['image/jpeg','image/png','image/webp']) on conflict (id) do nothing;
create policy duari_photos_delete on storage.objects for delete to authenticated
  using (
    (bucket_id = 'photos') and ((storage.foldername(name))[1] = 'daily') and ((storage.foldername(name))[2] = auth.uid()::text));
create policy duari_photos_insert on storage.objects for insert to authenticated
  with check (
    (bucket_id = 'photos')
    and ((((storage.foldername(name))[1] = 'avatars') and ((storage.foldername(name))[2] = auth.uid()::text) and is_approved())
      or (((storage.foldername(name))[1] = 'pages')
        and ((storage.foldername(name))[3] = auth.uid()::text)
        and is_member_txt((storage.foldername(name))[2]))
      or (((storage.foldername(name))[1] = 'daily') and ((storage.foldername(name))[2] = auth.uid()::text) and is_approved())));
create policy duari_photos_select on storage.objects for select to authenticated
  using (
    (bucket_id = 'photos')
    and ((is_admin()
        and (((storage.foldername(name))[1] = 'avatars') or (((storage.foldername(name))[1] in ('pages', 'daily')) and admin_can_photo(name))))
      or (((storage.foldername(name))[1] = 'avatars') and can_see_photo_txt((storage.foldername(name))[2]))
      or (((storage.foldername(name))[1] = 'pages') and can_see_page_photo(name))
      or (((storage.foldername(name))[1] = 'daily') and can_see_daily_photo(name))));

-- すべてに重ねる決まり：アカウントのない人は、何も読めない
do $$ declare t text; begin
  foreach t in array array[
    'admin_invite_codes', 'admin_log', 'admin_secret', 'admin_test', 'admins', 'announcements', 'app_invites', 'app_members',
    'app_settings', 'bans', 'blocks', 'daily_comments', 'daily_posts', 'daily_reactions', 'diaries', 'diary_members', 'exchange_asks',
    'follows', 'hidden_pages', 'join_fails', 'landmark_notes', 'landmark_presence', 'landmarks', 'lm_favs', 'lm_reactions',
    'match_waits', 'notices', 'nudges', 'page_reactions', 'pages', 'pois', 'pois_removed', 'profiles', 'push_daily', 'push_daily_k',
    'push_subs', 'reports', 'restricts'
  ] loop
    execute format('create policy duari_require_account on public.%I as restrictive for all to authenticated using ((select _has_account())) with check ((select _has_account()))', t);
  end loop;
end $$;
create policy duari_require_account on storage.objects as restrictive for all to authenticated using ((select _has_account())) with check ((select _has_account()));

-- 表：読めるものだけ許す
revoke all on all tables in schema public from anon, authenticated;
grant select on
  public.admin_log, public.admin_secret, public.admin_test, public.admins, public.announcements, public.app_invites,
  public.app_members, public.app_settings, public.bans, public.blocks, public.daily_comments, public.daily_posts,
  public.daily_reactions, public.diaries, public.diary_invites, public.diary_members, public.exchange_asks, public.follows,
  public.hidden_pages, public.join_fails, public.landmark_notes, public.landmark_presence, public.lm_favs, public.lm_reactions,
  public.match_waits, public.notices, public.nudges, public.page_reactions, public.pages, public.pois, public.pois_removed,
  public.profiles, public.push_daily, public.push_daily_k, public.push_subs, public.reports, public.restricts, public.suggest_hides
  to anon, authenticated;
-- 見つけた人（だれが場所を足したか）は、読めない列にしておく
grant select (id, okey, name, lat, lng, radius_m, created_at) on public.landmarks to authenticated;

-- 関数：画面から呼ぶものだけ許す（名前が _ で始まるものは、中でだけ使う）
revoke execute on all functions in schema public from public, anon, authenticated;
revoke all on schema duari_in from public;
grant usage on schema duari_in to authenticated;
revoke execute on all functions in schema duari_in from public;
grant execute on function
  public._has_account(), public.check_request(), public.friend_link_peek(text)
  to anon, authenticated;
grant execute on function
  duari_in.mail_hash(text), duari_in.watched(uuid), duari_in.mixed(uuid, uuid)
  to anon, authenticated;
grant execute on function
  public.is_admin(), public.is_approved(), public.is_member(uuid), public.is_member_txt(text), public.admin_can(uuid),
  public.admin_can_txt(text), public.my_status(), public.join_open(), public.agree_terms(int, int), public.agree_words(),
  public.agree_watch(), public.my_age_ok(), public.set_birth(int, int), public.save_profile(text, text, text, text),
  public.touch_profile(text, text), public.get_profiles(uuid[]), public.save_bio(text), public.get_bio(uuid),
  public.can_see_bio(uuid), public.ask_bios(), public.save_handle(text), public.find_handle(text), public.get_handles(uuid[]),
  public.my_privacy(), public.my_days(text), public.delete_my_account(), public.say(text, jsonb),
  public.create_diary(text, text, int, text, text, text, text), public.join_diary(text), public.random_match(boolean, text, text),
  public.page_heads(uuid[]), public.page_last(uuid[]), public.write_page(uuid, text, text, text, text, text, text, uuid, int),
  public.next_volume(uuid, int), public.set_group(uuid, text, text), public.set_diary_tz(uuid, text, text),
  public.close_diary(uuid), public.reopen_diary(uuid), public.leave_diary(uuid), public.nudge(uuid),
  public.react_page(bigint, text), public.mark_read(text[]), public.my_reads(), public.invitable_friends(uuid),
  public.invite_to_diary(uuid, uuid), public.my_diary_invites(), public.answer_diary_invite(uuid, boolean),
  public.cancel_diary_invite(uuid, uuid), public.ask_exchange(uuid), public.my_asks(), public.answer_ask(uuid, boolean, text, text),
  public.post_today(text, text, text), public.put_bit(text, text, text), public.keep_bit(uuid, text, text, text), public.my_bits(text), public.drop_bit(uuid), public.letter_bits(uuid[]),
  public.add_more(uuid, text, text), public.drop_more(uuid),
  public.my_letter_to(text), public.set_letter_to(boolean), public.open_letters(text), public.open_book(uuid), public.shut_ids(uuid[]),
  public.tonight(text), public.ahead_letters(text),
  public.last_night(text), public.my_posts(), public.daily_thread(uuid),
  public.daily_rx(uuid[]), public.daily_react(uuid, text), public.daily_comment(uuid, text), public.daily_comment_delete(uuid),
  public.delete_my_letter(date), public.is_friend(uuid), public.is_friend_txt(text), public.friend_state(uuid),
  public.friend_request(uuid), public.friend_remove(uuid), public.my_friends(), public.friend_asks(), public.friend_suggestions(),
  public.hide_suggestion(uuid), public.restrict_user(uuid, boolean), public.my_friend_link(boolean),
  public.friend_link_accept(text), public.block_user(uuid, uuid), public.block_person(uuid), public.unblock_person(uuid),
  public.report_page(uuid, int, text), public.report_letter(uuid, uuid, text), public.report_person(uuid, text, uuid),
  public.report_landmark_note(uuid, text), public.open_landmark(text, text, double precision, double precision),
  public.landmark_counts(), public.enter_landmark(uuid, double precision, double precision), public.write_landmark_note(uuid, text),
  public.delete_my_lm_note(uuid), public.react_lm(uuid, text), public.toggle_lm_fav(uuid), public.poi_all(),
  public.can_see_photo(uuid), public.can_see_photo_txt(text), public.can_see_page_photo(text), public.can_see_daily_photo(text),
  public.admin_can_photo(text), public.photo_ok(uuid), public.photo_put(text, int, text), public.photo_links(text[]),
  public.photo_gicons(uuid), public.photo_drop(text), public.mark_notices_seen(uuid[]), public.save_push_sub(text, text, text),
  public.delete_push_sub(text), public.my_push_prefs(), public.save_push_prefs(text[]), public.has_admin(),
  public.claim_admin(text), public.admin_make_admin_invite(), public.admin_revoke_admin_invite(bigint), public.admin_admins(),
  public.admin_remove(uuid), public.admin_ids(), public.admin_stats(), public.admin_users(), public.admin_dupes(),
  public.admin_merge_users(uuid, uuid), public.admin_ban(uuid, int), public.admin_unban(uuid), public.admin_unwatch(uuid),
  public.admin_out(uuid), public.admin_notify(uuid, text, text), public.admin_clear_bio(uuid), public.admin_clear_person(uuid),
  public.admin_report_state(), public.admin_report_done(uuid), public.admin_letter_act(uuid),
  public.admin_set_closed(uuid, boolean), public.admin_toggle_hidden(uuid, int), public.admin_lm_recent(int),
  public.admin_toggle_lm_note(uuid), public.admin_make_invite(int), public.admin_invites(), public.admin_revoke_invite(text),
  public.admin_set_signup(boolean), public.admin_set_maintenance(boolean, text), public.admin_announce(text, text),
  public.admin_delete_announcement(uuid), public.admin_log_list(int), public.admin_export(),
  public.admin_poi_add(text, double precision, double precision, text), public.admin_poi_del(text), public.admin_poi_find(text),
  public.admin_make_test(int, text, text), public.admin_make_wait(), public.admin_clear_test(), public.admin_test_start(),
  public.admin_test_do(text, int, text), public.admin_test_off(int), public.admin_test_end()
  to authenticated;
grant execute on function
  duari_in.lm_blocked(uuid)
  to authenticated;


-- =============================================================
-- すぐに届ける（Realtime）
-- =============================================================

alter publication supabase_realtime add table public.diaries;
alter publication supabase_realtime add table public.diary_members;
alter publication supabase_realtime add table public.page_reactions;
alter publication supabase_realtime add table public.pages;


-- =============================================================
-- 時間で動くもの（pg_cron）
-- =============================================================

do $$ begin
  if exists(select 1 from pg_extension where extname = 'pg_cron') then
    -- 毎日の片づけ（日本時間 3:17）
    perform cron.schedule('duari-tidy', '17 18 * * *', 'select public._tidy()');
  end if;
end $$;


-- =============================================================
-- 作ったあとに入れる物（秘密なので、値は書かない）
-- =============================================================

insert into public.app_settings(key, value) values ('signup', '{"open": true, "max": 300}') on conflict (key) do nothing;
-- この時より後に同意した人には、見守りがすぐ働く（duari_in.keep_on）
insert into public.app_settings(key, value) values ('watch_from', jsonb_build_object('at', now())) on conflict (key) do nothing;

-- 1. admin_secret   管理人の合言葉（ハッシュだけ）
-- 2. _photo_cfg     Cloudflare に写真を置くときの設定と合い鍵（Worker の PHOTO_KEY と同じもの）
-- 3. pois           駅と名所。supabase/pois_jp.sql を流す
-- 4. duari-push     5分ごとに通知を送る cron。select public._push_enqueue(); のあとに、
--                   net.http_post で Edge Function の push を呼ぶ（x-push-secret が要る。待つ時間は60秒）

-- ===== みんなの日記の上限をサーバーでも・場所の検索に印（2026-12-26 点検56・62、ユーザー「全部」）=====
-- 56：画面だけだった「24時間で5つまで」をサーバーでも止める。文字数も画面と同じ200字に
CREATE OR REPLACE FUNCTION public.write_landmark_note(p_id uuid, p_body text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := _me(); nm text := _need_profile(); b text := left(trim(coalesce(p_body, '')), 200); tz text; today date;
begin
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
  if is_banned(me) then raise exception '管理人によって利用が止められています'; end if;
  if b = '' then raise exception 'なにか書いてから置きましょう'; end if;
  if not exists(select 1 from landmark_presence where landmark_id = p_id and user_id = me and until > now()) then
    raise exception 'この場所の近くでだけ書けます'; end if;
  select coalesce(p.tz, 'Asia/Tokyo') into tz from profiles p where p.id = me;
  begin today := (now() at time zone tz)::date; exception when others then today := (now() at time zone 'Asia/Tokyo')::date; end;
  if exists(select 1 from landmark_notes where landmark_id = p_id and author = me and day = today) then
    raise exception 'この場所には今日もう書きました。また明日どうぞ'; end if;
  if not is_admin() and (select count(*) from landmark_notes where author = me and at > now() - interval '24 hours') >= 5 then
    raise exception '1日に書けるのは5つまでです。また明日どうぞ'; end if;
  insert into landmark_notes(landmark_id, author, author_name, body, day) values (p_id, me, nm, b, today);
end $function$;

-- 62：場所の検索（worker の /geo）は、アカウントのある人に10分だけ使える印を出して、それがあるときだけ答える
create or replace function public.geo_pass() returns text
language plpgsql stable security definer set search_path = '' as $$
declare e bigint := extract(epoch from now())::bigint + 600;
begin
  if auth.uid() is null or not public._has_account() then raise exception '検索できませんでした'; end if;
  return '&e=' || e || '&s=' || public._photo_sig('geo|' || e);
end $$;
revoke execute on function public.geo_pass() from public, anon;
grant execute on function public.geo_pass() to authenticated;

-- 65：写真を送れなかったときは、出した名前を取り消して、1日の枚数と箱の使用量から引く（出してから10分以内・自分の写真だけ）
create or replace function public.photo_fail(p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare f public.photo_files;
begin
  delete from public.photo_files where path = p_path and owner = auth.uid() and gc = 0 and at > now() - interval '10 minutes' returning * into f;
  if found then update public._photo_box set bytes = greatest(0, bytes - f.size) where n = f.box; end if;
end $$;
revoke execute on function public.photo_fail(text) from public, anon;
grant execute on function public.photo_fail(text) to authenticated;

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
  if exists(select 1 from push_daily_k where user_id = me and day = d0 and kind = 'shut') then raise exception 'この日の手紙は、もう書けません'; end if;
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
      if tg_table_name in (''landmark_notes'', ''landmark_books'') or c in (''bio'', ''name'')');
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

-- ===== 点検76〜78・86（2026-12-27 ユーザー「全部」「いれるー」）=====
-- 76：管理人の一覧は、名前の横の盾の印に使うので、アカウントのある人ならだれでも読める形に戻す（12/26の71番を取り消す）
create or replace function public.admin_ids() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(user_id), '{}') from admins
$$;
revoke execute on function public.admin_ids() from public, anon;
grant execute on function public.admin_ids() to authenticated;

-- 77：リンク（合言葉）でだれかがノートに入ったら、ほかのメンバーに知らせる（「このノートに招待」のリンクを送る道は残す）
CREATE OR REPLACE FUNCTION public.join_diary(p_code text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := _me(); nick text := _need_profile(); d diaries; cnt int; c text; inv app_invites; msg text;
begin
  c := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  if (select count(*) from join_fails where user_id = me and at > now() - interval '1 hour') >= 10 then
    raise exception '合言葉を何度もまちがえたので、1時間ほど待ってからもう一度どうぞ'; end if;
  select * into d from diaries where code = c for update;
  if not found or (d.mode = 'random' and not exists(select 1 from diary_members where diary_id = d.id and user_id = me)) then
    -- 招待の合言葉かどうか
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
  if exists(select 1 from diary_members m join blocks b on (b.blocker = m.user_id and b.blocked = me) or (b.blocker = me and b.blocked = m.user_id) where m.diary_id = d.id) then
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

-- 78：ペンネームを保存できなかったときは、理由を管理人の記録に残し、画面にその理由を返す
drop function public.save_profile(text, text, text, text);
create function public.save_profile(p_name text, p_photo text, p_tz text, p_cc text) returns json
language plpgsql security definer set search_path = public as $function$
declare me uuid := _me(); n text := left(trim(coalesce(p_name, '')), 16); v_tz text := _valid_tz(p_tz); m text;
begin
  begin
    if is_banned(me) and not is_admin() then raise exception '管理人によって利用が止められています。いまは変えられません'; end if;
    if n = '' then raise exception 'ペンネームを書いてください'; end if;
    if p_photo is not null and p_photo not like 'avatars/' || me || '/%' then raise exception '写真の場所が正しくありません'; end if;
    insert into profiles(id, name, photo, tz, cc) values (me, n, p_photo, v_tz, left(p_cc, 2))
    on conflict (id) do update set name = excluded.name, photo = excluded.photo,
      tz = coalesce(excluded.tz, profiles.tz), cc = excluded.cc, updated_at = now();
    update diary_members set nick = n where user_id = me;
    update landmark_notes set author_name = n where author = me and author_name is distinct from n;
  exception when raise_exception then
    get stacked diagnostics m = message_text;
    if (select count(*) from admin_log where action = 'name_refused' and target_user = me and at > now() - interval '1 day') < 10 then
      perform _alog('name_refused', me, null, m); end if;
    return json_build_object('error', m);
  end;
  return json_build_object('ok', true);
end $function$;
revoke execute on function public.save_profile(text, text, text, text) from public, anon;
grant execute on function public.save_profile(text, text, text, text) to authenticated;

-- 86：日記を届けたあと、次の番の人をサーバーから返す（画面の「○○さんに渡しました」の名前を、サーバーと同じにする）
create or replace function public.note_holder(p_diary uuid) returns uuid
language plpgsql stable security definer set search_path = public as $function$
declare d diaries; last pages;
begin
  select * into d from diaries where id = p_diary;
  if not found or not is_member(d.id) then return null; end if;
  select * into last from pages where diary_id = d.id order by n desc limit 1;
  if last.id is null then return null; end if;
  return _holder(d, last, _today(d, 0));
end $function$;
revoke execute on function public.note_holder(uuid) from public, anon;
grant execute on function public.note_holder(uuid) to authenticated;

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
  perform pg_advisory_xact_lock(hashtext('n' || me));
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
  perform pg_advisory_xact_lock(hashtext('n' || me));
  select * into d from diaries where id = p_diary for update;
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
    insert into notices(url, user_id, kind, body, pushed) values ('#asks', p_user, 'invite', nick || 'さんから、' || gn || '交換日記ノートに招待が届きました',
      (select count(*) from notices x where x.user_id = p_user and x.kind = 'invite' and x.at > now() - interval '1 hour') >= 5);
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

-- 相手が来ないまま7日たったノートを片づける（2026-12-28 ユーザー決定）。_tidy から毎日呼ぶ
-- 数えはじめは、作った日・最後にだれかが抜けた日・最後に友だちを招待した日の、いちばん新しいもの（招待の期限と同じ7日）。
-- まだ何も書いていないノートは消す。書いた日記があるノートと、前の月から続くノートは、消さずに「終わったノート」にする。
create or replace function public._drop_waits() returns void
language plpgsql security definer set search_path = public as $$
declare v uuid; d diaries;
begin
  for v in select x.id from diaries x where not x.closed and x.created_at <= now() - interval '7 days'
      and (select count(*) from diary_members m where m.diary_id = x.id) < 2
  loop
    -- 合言葉で入ってくる人とぶつからないように、1冊ずつ押さえてから、もう一度たしかめる
    select * into d from diaries where id = v for update skip locked;
    if not found or d.closed or d.next_id is not null then continue; end if;
    if (select count(*) from diary_members m where m.diary_id = v) >= 2 then continue; end if;
    if exists(select 1 from diary_invites i where i.diary_id = v and i.at > now() - interval '7 days') then continue; end if;
    if exists(select 1 from jsonb_array_elements(coalesce(d.left_members, '[]'::jsonb)) l
              where (l->>'at')::timestamptz > now() - interval '7 days') then continue; end if;
    if d.prev_id is null and not exists(select 1 from pages p where p.diary_id = v) then
      delete from diaries where id = v;
    else
      delete from match_waits where diary_id = v;
      update diaries set closed = true, closed_by = null, closed_reason = 'wait', closed_at = now() where id = v;
    end if;
  end loop;
end $$;
revoke all on function public._drop_waits() from public, anon, authenticated;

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
  begin perform public._drop_waits(); exception when others then perform _alog('drop_waits_fail', null, null, sqlerrm); end;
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
  if _is_reviewer(me) then perform _review_letters(me, d0); end if;
  perform _seal_due(array(select me union select f.followee from follows f where f.follower = me)); -- 20時をすぎた断片を、先に手紙にする
  w := exists(select 1 from daily_posts x where x.author = me and x.day = d0);
  op := w and lt::time >= _open_time(me, d0) and _opened(me, d0);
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
  e := lt::time < _open_time(me, lt::date);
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

-- N14：通知を送る合図を、定期の仕事の命令文から Vault に移す（記録に合図が出ないようにする）
select vault.create_secret((regexp_match(command, '"x-push-secret":"([^"]+)"'))[1], 'duari_push_secret', 'push の Edge Function を呼ぶ合図')
from cron.job where jobid = 1 and command like '%"x-push-secret":"%';
select cron.alter_job(1, command := $c$select public._push_enqueue(); select net.http_post(url:='https://jmuwpmlrmclhitkivaer.supabase.co/functions/v1/push', headers:=jsonb_build_object('Content-Type','application/json','x-push-secret',(select decrypted_secret from vault.decrypted_secrets where name = 'duari_push_secret')), body:='{}'::jsonb, timeout_milliseconds := 60000)$c$);

-- ===== 102番：12/25の決まりに戻す（ユーザー「1でいいよ」＝元に戻す）=====
-- IDで探す・リクエストは今までどおり大人と18歳未満を分ける。友だちリンク・ノートの合言葉・招待は、知り合いどうしの道として残す。
-- 夜通し点検の直しのうち、ほかの部分（招待の期限、理由を返すときの片づけ、入ったときの知らせなど）はそのまま。
do $$
declare f text; d text; n int;
begin
  foreach f in array array['public.friend_link_accept(text)', 'public.join_diary(text)', 'public.invite_to_diary(uuid,uuid)', 'public.answer_diary_invite(uuid,boolean)'] loop
    d := pg_get_functiondef(f::regprocedure);
    n := length(d);
    d := replace(d, E'  if duari_in.apart(me, o) then raise exception ''このリンクは使えません''; end if;\n', '');
    d := replace(d, E'\n     or _mixed_note(d.id, me)', '');
    d := replace(d, E'\n     or _mixed_note(d.id, p_user)', '');
    if length(d) = n then raise exception '% が見つかった形と違います', f; end if;
    execute d;
  end loop;
end $$;
drop function public._mixed_note(uuid, uuid);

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
    where a.user_id = auth.uid() and b.user_id = p_user and d.mode <> 'random'
      and ((d.mode = 'group' and not d.closed) or not exists(select 1 from blocks k where k.blocker = p_user and k.blocked = auth.uid())))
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
  perform pg_advisory_xact_lock(hashtext('n' || me));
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
  perform pg_advisory_xact_lock(hashtext('n' || me));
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
      where a.user_id = auth.uid() and b.user_id = p.id and d.mode <> 'random'
      and ((d.mode = 'group' and not d.closed) or not exists(select 1 from blocks k where k.blocker = p.id and k.blocked = auth.uid()))) then p.tz end,
    case when p.id = auth.uid() or not exists(select 1 from blocks k where k.blocker = p.id and k.blocked = auth.uid()) then p.cc end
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

-- ===== 12/28 点検117〜120（ユーザー「全部」「いれる」）=====

-- 118：みんなの日記の場所を作るのは、1人1日10か所まで
CREATE OR REPLACE FUNCTION public.open_landmark(p_key text, p_name text, p_lat double precision, p_lng double precision)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := _me(); v uuid;
begin
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
  if p_key !~ '^[a-z]{1,10}/Q?[0-9]{1,20}$' then raise exception '場所が正しくありません'; end if;
  p_name := coalesce((select name from pois where 'wd/' || id = p_key), p_name);
  p_lat := coalesce((select lat from pois where 'wd/' || id = p_key), p_lat);
  p_lng := coalesce((select lng from pois where 'wd/' || id = p_key), p_lng);
  if p_lat is null or p_lng is null or abs(p_lat) > 90 or abs(p_lng) > 180 then raise exception '場所が正しくありません'; end if;
  -- 同じ名前の場所が近く（1.5km以内）にあれば、そのメモにまとめる（駅の改札ごとに分かれないように）
  select id into v from landmarks
    where okey = p_key or (_dist_m(lat, lng, p_lat, p_lng) < 1500 and (
            _lm_norm(name) = _lm_norm(p_name))
          and length(_lm_norm(p_name)) >= 2 and length(_lm_norm(name)) >= 2)
    order by (okey = p_key) desc, created_at limit 1;
  if v is not null then return v; end if;
  if is_banned(me) and not is_admin() then raise exception '管理人によって利用が止められています'; end if;
  perform pg_advisory_xact_lock(hashtext('n' || me));
  if _contact(p_name) or _ng2(p_name) then raise exception 'この名前の場所は、ひらけません'; end if;
  if not is_admin() and (select count(*) from landmarks where created_by = me and created_at > now() - interval '1 day') >= 10 then
    raise exception '新しい場所をひらけるのは、1日10か所までです。また明日どうぞ'; end if;
  insert into landmarks(okey, name, lat, lng, created_by)
  values (p_key, coalesce(nullif(left(trim(p_name), 40), ''), '名前のない場所'), p_lat, p_lng, me)
  on conflict (okey) do nothing;
  select id into v from landmarks where okey = p_key;
  return v;
end $function$;

-- 118：「その場所に来た」の確かめは、1人1時間60回まで（位置を少しずつ変えて試すのを止める）
create table if not exists public.lm_tries(user_id uuid not null, at timestamptz not null default now());
create index if not exists lm_tries_user_at on public.lm_tries(user_id, at);
alter table public.lm_tries enable row level security;
revoke all on public.lm_tries from anon, authenticated;

CREATE OR REPLACE FUNCTION public.enter_landmark(p_id uuid, p_lat double precision, p_lng double precision)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := _me(); l landmarks; dist double precision;
begin
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
  select * into l from landmarks where id = p_id;
  if not found then raise exception 'その場所は見つかりませんでした'; end if;
  if not is_admin() then
    perform pg_advisory_xact_lock(hashtext('n' || me));
    delete from lm_tries where user_id = me and at < now() - interval '1 hour';
    if (select count(*) from lm_tries where user_id = me) >= 60 then
      raise exception '場所の確かめが多すぎます。少し時間をおいてください'; end if;
    insert into lm_tries(user_id) values (me);
  end if;
  dist := _dist_m(l.lat, l.lng, p_lat, p_lng);
  if dist <= l.radius_m or _is_reviewer(me) or (is_admin() and exists(select 1 from admin_test where user_id = me)) then
    insert into landmark_presence values (p_id, me, now() + interval '30 minutes')
    on conflict (landmark_id, user_id) do update set until = excluded.until;
    return json_build_object('ok', true, 'dist', round(dist));
  end if;
  return json_build_object('ok', false, 'dist', round(dist));
end $function$;

-- 120：続きのコメントを知らせたかどうかの印。今までのコメントは知らせ済みにする
alter table public.daily_comments add column if not exists pushed_more boolean not null default true;
alter table public.daily_comments alter column pushed_more set default false;

-- 117：今ある知らない人とのノートのページからも、書いた人の地域を外す（国は残す）
update public.pages set tz = null from public.diaries d where d.id = pages.diary_id and d.mode = 'random' and pages.tz is not null;

-- 117・120：今の関数の文だけを置きかえる。見つからなければ止める
do $$
declare r record; d text;
begin
  for r in select * from (values
    -- 117：知らない人とのノートのページには、書いた人の地域を残さない（国だけ）
    ('write_page', 'case when v_author = me then _valid_tz(p_tz) else (select pr.tz from profiles pr where pr.id = v_author) end,',
                   'case when d.mode = ''random'' then null when v_author = me then _valid_tz(p_tz) else (select pr.tz from profiles pr where pr.id = v_author) end,'),
    -- 120：同じ手紙にコメントした人にも、続きのコメントを知らせる（読める人だけ。大人と18歳未満でつながっていない人どうしは名前を出さない）
    ('_push_collect', 'from u join daily_posts x on x.id = u.post_id left join profiles p on p.id = u.user_id where x.author <> u.user_id;',
                      'from u join daily_posts x on x.id = u.post_id left join profiles p on p.id = u.user_id where x.author <> u.user_id;
  insert into _msg select distinct on (o.user_id, x.id) o.user_id, ''Duari'',
      case when duari_in.apart(o.user_id, c.user_id) then ''友だちの友だち'' else coalesce(p.name, ''だれか'') || ''さん'' end || ''が、あなたもコメントした手紙にコメントしました'',
      app || ''#home'', ''dc-'' || x.id
    from daily_comments c join daily_posts x on x.id = c.post_id left join profiles p on p.id = c.user_id
    join daily_comments o on o.post_id = c.post_id and o.user_id <> c.user_id and o.user_id <> x.author and o.at < c.at
    where c.at > now() - interval ''10 minutes'' and c.pushed_more = false
      and not exists(select 1 from blocks b where (b.blocker = o.user_id and b.blocked = c.user_id) or (b.blocker = c.user_id and b.blocked = o.user_id))
      and _can_view_post(o.user_id, x.id);
  update daily_comments set pushed_more = true where pushed_more = false and pushed;')
  ) v(f, a, b) loop
    select pg_get_functiondef(p.oid) into d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.f;
    if d is null or position(r.a in d) = 0 then raise exception '% が見つかった形と違います', r.f; end if;
    execute replace(d, r.a, r.b);
  end loop;
end $$;

-- ===== 12/28 点検124：毎日の片づけで、古い記録も消す（ユーザー「いれる」、123は「今のまま」）=====
do $$
declare d text;
  a text := '  begin perform public._photo_gc();';
  b text := '  -- 124：古い記録を片づける（2026-12-28）
  delete from notices where at < now() - interval ''90 days'';
  delete from friend_events where kind <> ''ok'' and at < now() - interval ''180 days'';
  delete from join_fails where at < now() - interval ''1 day'';
  delete from handle_finds where at < now() - interval ''1 day'';
  delete from nudges where day < current_date - 30;
  delete from diary_invites where status <> ''wait'' and coalesce(answered_at, at) < now() - interval ''90 days'';
  begin perform public._photo_gc();';
begin
  select pg_get_functiondef('public._tidy'::regproc) into d;
  if position(a in d) = 0 then raise exception '_tidy が見つかった形と違います'; end if;
  execute replace(d, a, b);
end $$;

-- ===== 12/28 点検128：通知の届け先は、Apple・Google・Mozilla・Microsoft の通知のアドレスだけ（ユーザー「全部」「入れる」）=====
do $$
declare d text;
  a text := $q$if p_endpoint !~ '^https://' or$q$;
  b text := $q$if p_endpoint !~ '^https://(web\.push\.apple\.com|fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/' or$q$;
begin
  select pg_get_functiondef('public.save_push_sub'::regproc) into d;
  if position(a in d) = 0 then raise exception 'save_push_sub が見つかった形と違います'; end if;
  execute replace(d, a, b);
end $$;

-- ===== 12/28 点検131：写真の置き場を1人で埋められないようにする（ユーザー「直して」「いれる」）=====
-- 1) 前の置き場（Supabase）に直接置けるのは、Cloudflare に置けないとき（photo_put が null を返すとき）だけ。1人1日30枚まで
create or replace function public._storage_put_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
    and (select count(*) from storage.objects o where o.bucket_id = 'photos' and o.owner_id = auth.uid()::text and o.created_at > now() - interval '1 day') < 30
    and (
      not exists(select 1 from public._photo_cfg c where c.on_)
      or not exists(select 1 from public._photo_cfg c cross join generate_series(1, c.boxes) g(n) left join public._photo_box x on x.n = g.n where coalesce(x.bytes, 0) < 450000000)
      or (not public.is_admin() and not exists(select 1 from public.agreements a, public._photo_cfg c where a.user_id = auth.uid() and a.at >= c.since))
    )
$$;
revoke execute on function public._storage_put_ok() from public, anon;
grant execute on function public._storage_put_ok() to authenticated;

alter policy duari_photos_insert on storage.objects with check (
  bucket_id = 'photos' and public._storage_put_ok() and (
    ((storage.foldername(name))[1] = 'avatars' and (storage.foldername(name))[2] = auth.uid()::text and public.is_approved())
    or ((storage.foldername(name))[1] = 'pages' and (storage.foldername(name))[3] = auth.uid()::text and public.is_member_txt((storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'daily' and (storage.foldername(name))[2] = auth.uid()::text and public.is_approved())
  )
);

-- 2) Cloudflare の写真を「送れなかった」としても、記録は消さずに片づけ（_photo_gc）にまわす。容量は片づけで消えるまで数える
--    1日100枚の数には入れない（点検65のまま）。ただし「送れなかった」は1人1日20枚まで。送れなかった写真のリンクは出さない
alter table public.photo_files add column if not exists failed boolean not null default false;

create or replace function public.photo_fail(p_path text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.photo_files where owner = auth.uid() and failed and at > now() - interval '1 day') >= 20 then return; end if;
  update public.photo_files set gc = 1, failed = true
  where path = p_path and owner = auth.uid() and gc = 0 and at > now() - interval '10 minutes';
end $$;
revoke execute on function public.photo_fail(text) from public, anon;
grant execute on function public.photo_fail(text) to authenticated;

do $$
declare d text; r record;
begin
  for r in select * from (values
    ('public.photo_put(text,integer,text)', $a$where owner = me and at > now() - interval '1 day') >= 100$a$, $b$where owner = me and at > now() - interval '1 day' and not failed) >= 100$b$),
    ('public._photo_get_ok(text)', $a$exists(select 1 from public.photo_files f where f.path = p)$a$, $b$exists(select 1 from public.photo_files f where f.path = p and not f.failed)$b$)
  ) v(f, a, b) loop
    select pg_get_functiondef(r.f::regprocedure) into d;
    if d is null or position(r.a in d) = 0 then raise exception '% が見つかった形と違います', r.f; end if;
    execute replace(d, r.a, r.b);
  end loop;
end $$;

-- ===== 12/28 iPhoneアプリの通知：届け先に、Appleのアプリ用のアドレスも入れられるようにする =====
do $$
declare d text;
  a text := $q$'^https://(web\.push\.apple\.com|fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/'$q$;
  b text := $q$'^https://((web\.push\.apple\.com|fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/|api\.push\.apple\.com/3/device/[0-9a-f]{64,200}$)'$q$;
begin
  select pg_get_functiondef('public.save_push_sub'::regproc) into d;
  if position(a in d) = 0 then raise exception 'save_push_sub が見つかった形と違います'; end if;
  execute replace(d, a, b);
end $$;
