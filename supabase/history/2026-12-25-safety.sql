-- ===== トラブルへの備え（2026-12-24 ユーザー「7つとも直す」「いまでてきたトラブル全部起こらないように」）=====
-- 今の関数の一部を書きかえる。合わない所が1つでもあれば、何も変えずに止まる。2回目の Run も「合わない所」で止まる（もう入っている）

do $x$
declare r record; d text; n text;
begin
  create schema if not exists duari_in;
  grant usage on schema duari_in to authenticated;

  -- 1：大人と18歳未満。どちらかの年齢がまだ分からないときは false
  create or replace function duari_in.mixed(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public as $f$
    select exists(select 1 from birthdays where user_id = a) and exists(select 1 from birthdays where user_id = b) and _adult(a) <> _adult(b)
  $f$;
  -- ノートの中に、大人と18歳未満の両方がいるか（いれば写真をつけられない）
  create or replace function public.photo_ok(p_diary uuid) returns boolean language sql stable security definer set search_path = public as $f$
    select public.is_member(p_diary) and not exists(select 1 from diary_members m where m.diary_id = p_diary and duari_in.mixed(auth.uid(), m.user_id))
  $f$;

  -- 2：闇バイトの募集・薬物の売り買い・脅し。ニュースや感想まで止めないように、さそう言い方と組になったものだけ
  create or replace function public._ng2(p text) returns boolean language sql immutable set search_path = public as $f$
    select regexp_replace(lower(normalize(coalesce(p, ''), NFKC)), '[\s・.。、,_*○◯/|!?-]', '', 'g') ~ (
      '(闇|裏|やみ|ヤミ)バイト.{0,12}(募集(中|します|しています|してます)|しませんか|やりませんか|紹介(します|できます)|稼げます|ありますよ)'
      || '|(受け子|出し子|かけ子|運び屋|たたき役|タタキ要員).{0,8}(募集(中|し)|しませんか|やりませんか|できる(人|方))'
      || '|ホワイト案件|即日即金|(高額|高収入|即金|裏)(案件|バイト).{0,10}(募集(中|し)|あります|紹介(します|できます)|しませんか|やりませんか|dm|連絡)'
      || '|(口座|キャッシュカード|携帯|スマホ)を?(買い取ります|買取ります|高く買います|売ってください|譲ってください|貸してくれる(人|方))|口座を?(売ります|買います)'
      || '|(大麻|マリファナ|ガンジャ|覚醒剤|覚せい剤|コカイン|mdma|lsd|シャブ|ガンコロ|脱法ハーブ).{0,8}(売ります|売る(よ|人|方)|買います|買える|譲り?ます|あります|あるよ|欲しい(人|方)|ほしい(人|方)|手に入ります|やりませんか|吸いませんか)'
      || '|(野菜|草|葉っぱ|ハッパ|アイス|氷|リキッド|ブロッコリー|🥦|🍁|大麻).{0,10}手押し(?!車|相撲|ポンプ|式|信号)|手押し(?!車|相撲|ポンプ|式|信号).{0,10}(野菜|草|葉っぱ|ハッパ|アイス|氷|リキッド|ブロッコリー|🥦|🍁|大麻)|ニコパケ'
      || '|(写真|画像|動画|裸)を?(ばらま|バラま|ばら撒|さら|晒)(くぞ|くよ|すぞ|すよ|かれたくな|されたくな)|裸を?(見せて|送って)|一緒に死(にませんか|のう|んでくれ)')
  $f$;
  -- 知らない人に見える所の連絡先（電話・メール・リンク・ほかのアプリへのさそい）
  create or replace function public._contact(p text) returns boolean language sql immutable set search_path = public as $f$
    select x ~ '(^|[^0-9])(0|\+?81)[5789]0[0-9]{8}([^0-9]|$)' or x ~ '[a-z0-9_%+]@[a-z0-9]' or x ~ 'https?:|www\.|line\.me|t\.me/|discord\.gg|lit\.link'
      or x ~ ('((?<!オン)ライン(?!ナップ|イン|ダンス|スト)|(?<![a-z])line(?![a-z])|カカオ(トーク)?|kakao|インスタ|instagram|(?<![a-z])insta|テレグラム|telegram|シグナル|(?<![a-z])signal|ディスコード|discord|スナチャ|snapchat|tiktok|ツイッター|twitter)'
        || '.{0,4}(id|教えて|おしえて|交換|追加|しよう|やってる\?|やってますか|やりませんか|登録して|来て|きて|で連絡|で話そう|で話しませんか|まで|[a-z0-9_.]{5,})')
      or x ~ '(連絡先|電話番号|住所|本名)を?(教えて|おしえて|交換)|@[a-z0-9_.]{4,}'
    from (select regexp_replace(lower(normalize(coalesce(p, ''), NFKC)), '[\s‐‑–−-]', '', 'g') x) z
  $f$;
  -- 知らない人に見える所での、仕事のさそい（2026-12-24 ユーザー「はいお願いします」）。自分のバイトの話は止めない
  create or replace function public._job(p text) returns boolean language sql immutable set search_path = public as $f$
    select regexp_replace(lower(normalize(coalesce(p, ''), NFKC)), '[\s・.。、,_*○◯/|!?-]', '', 'g') ~ (
      '(バイト|副業|副収入|仕事|求人|案件|在宅ワーク|お小遣い稼ぎ).{0,10}(募集(中|し(て(い)?ます|ます))|しませんか|やりませんか|紹介(します|できます|するよ)|興味(ありませんか|あります?か|ある(人|方)|ない(ですか|かな))|手伝って(くれる(人|方)|くれませんか|ほしい))'
      || '|(簡単|かんたん|楽|誰でも|だれでも|すぐ|スマホだけ)(に|で)?(稼げ(ます|る(よ|仕事|バイト|方法))|儲か(ります|る(よ|話|方法)))|(日給|日当|報酬|時給)[0-9一二三五十]+万|(即金|日払い|高収入).{0,6}(可|あり|です|保証|ok)')
  $f$;
  create or replace function public._safe_guard() returns trigger language plpgsql security definer set search_path = public as $f$
  declare c text; v text; o text; me uuid := auth.uid();
  begin
    if tg_table_name = 'diaries' and to_jsonb(new)->>'prev_id' is not null and tg_op = 'INSERT' then return new; end if;
    foreach c in array tg_argv loop
      v := to_jsonb(new)->>c; o := case when tg_op = 'UPDATE' then to_jsonb(old)->>c end;
      if v is null or v is not distinct from o then continue; end if;
      if _ng2(v) then raise exception using message = '使えない言葉が入っています', detail = case when v ~ '一緒に死' then '' else 'watch' end; end if;
      -- 7：運営に見える名前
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
  end $f$;
  create trigger safe before insert on pages for each row execute function _safe_guard('body');
  create trigger safe before insert on daily_posts for each row execute function _safe_guard('body');
  create trigger safe before insert on daily_comments for each row execute function _safe_guard('body');
  create trigger safe before insert on landmark_notes for each row execute function _safe_guard('body');
  create trigger safe before insert or update of name, bio on profiles for each row execute function _safe_guard('name', 'bio');
  create trigger safe before insert or update of gname on diaries for each row execute function _safe_guard('gname');

  -- 注視（2026-12-24 ユーザー決定「注視＋通報で前後も読む」）：闇バイト・薬物などの文を止めた回数だけを数える。書いた文は残さない
  -- 押し直しで増えないように、10分に1回まで。30日で3回になったら、知らない人とつながれなくして、管理人に知らせる
  create table public.watch_hits(id bigint generated always as identity primary key, user_id uuid not null references auth.users(id) on delete cascade, at timestamptz not null default now());
  create index watch_hits_u on public.watch_hits(user_id, at);
  alter table public.watch_hits enable row level security;
  revoke all on public.watch_hits from public, anon, authenticated;
  create or replace function duari_in.watched(p uuid) returns boolean language sql stable security definer set search_path = public as $f$
    select (select count(*) from watch_hits where user_id = p and at > now() - interval '30 days') >= 3 and not exists(select 1 from admins where user_id = p)
  $f$;
  create or replace function public._hit(p uuid) returns void language plpgsql security definer set search_path = public as $f$
  begin
    if p is null or not duari_in.keep_on() or exists(select 1 from admins where user_id = p) then return; end if;
    perform pg_advisory_xact_lock(hashtext('hit' || p));
    if exists(select 1 from watch_hits where user_id = p and at > now() - interval '10 minutes') then return; end if;
    insert into watch_hits(user_id) values (p);
    if duari_in.watched(p) and not exists(select 1 from reports where author = p and kind = 'watch' and not handled) then
      insert into reports(reporter, author, reason, excerpt, kind) values (p, p, '闇バイト・薬物などの文を3回止めた', '知らない人とつながれないようにしました。書いた文は残っていません。', 'watch'); end if;
  end $f$;
  -- 書いて送るときの入口。止めた文の回数を数えるために、エラーを受けとめてから返す（エラーのままだと、数えた分も取り消されるため）
  create or replace function public.say(p_fn text, p_args jsonb) returns jsonb language plpgsql security definer set search_path = public as $f$
  declare a jsonb := coalesce(p_args, '{}'); r jsonb; m text; d text;
  begin
    begin
      case p_fn
        when 'write_page' then r := to_jsonb(write_page((a->>'p_diary')::uuid, a->>'p_body', a->>'p_weather', a->>'p_topic', a->>'p_photo', a->>'p_tz', a->>'p_cc', (a->>'p_as')::uuid, coalesce((a->>'p_offset')::int, 0)));
        when 'post_today' then perform post_today(a->>'p_body', a->>'p_photo', a->>'p_tz');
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
  end $f$;
  create or replace function public.admin_unwatch(p_user uuid) returns void language plpgsql security definer set search_path = public as $f$
  begin
    perform _need_admin();
    delete from watch_hits where user_id = p_user;
    update reports set handled = true where author = p_user and kind = 'watch';
    perform _alog('unwatch', p_user, null, '知らない人とつながれるようにもどした');
  end $f$;

  -- ノートのページの通報には、前後4ページずつの文も届ける。通報した人が見られるページだけで、写真は入れない
  alter table public.reports add column if not exists context jsonb;
  create or replace function public._report_context() returns trigger language plpgsql security definer set search_path = public as $f$
  begin
    if new.diary_id is not null and new.page_n is not null and new.kind is null and duari_in.keep_on() then
      select jsonb_agg(jsonb_build_object('n', p.n, 'author', p.author, 'body', p.body) order by p.n) into new.context from pages p
        where p.diary_id = new.diary_id and p.n between new.page_n - 4 and new.page_n + 4 and p.n <> new.page_n and not p.hidden and (p.deliver_at <= now() or p.author = new.reporter);
    end if;
    return new;
  end $f$;
  create trigger ctx before insert on reports for each row execute function _report_context();

  -- 同意の画面が変わったので、一度だけ聞き直す
  create or replace function public.agree_watch() returns boolean language plpgsql security definer set search_path = public as $f$
  begin
    update agreements set ver = 3, at = now() where user_id = _me();
    if not found then raise exception '先に利用規約への同意が要ります'; end if;
    return true;
  end $f$;

  -- 知らない人とつながれるのは1日3回まで
  create or replace function public._random_cap() returns trigger language plpgsql security definer set search_path = public as $f$
  begin
    if duari_in.watched(new.user_id) and exists(select 1 from diaries where id = new.diary_id and mode = 'random' and prev_id is null) then raise exception 'いまは、知らない人とつながれません'; end if;
    if exists(select 1 from diaries where id = new.diary_id and mode = 'random' and not is_test) and not exists(select 1 from admins where user_id = new.user_id)
       and (select count(*) from diary_members m join diaries d on d.id = m.diary_id where m.user_id = new.user_id and d.mode = 'random' and d.prev_id is null and m.joined_at > now() - interval '1 day') >= 3
       and not exists(select 1 from diaries where id = new.diary_id and prev_id is not null) then
      raise exception '知らない人とつながれるのは、1日3回までです'; end if;
    return new;
  end $f$;
  create trigger cap before insert on diary_members for each row execute function _random_cap();

  -- 3：通報に関わる記録を1年残す（プライバシーポリシーの新しい版が始まる日から）
  create table public.kept(id bigint generated always as identity primary key, at timestamptz not null default now(), user_id uuid not null, kind text not null,
    ref uuid, diary_id uuid, n int, body text, photo text, mail text);
  create index kept_ref on public.kept(ref); create index kept_photo on public.kept(photo);
  create table public.ban_mails(user_id uuid primary key, hash text not null);
  alter table public.kept enable row level security; alter table public.ban_mails enable row level security;
  revoke all on public.kept, public.ban_mails from public, anon, authenticated;
  create or replace function duari_in.keep_on() returns boolean language sql stable as $f$ select now() >= timestamptz '2027-01-03 00:00+09' $f$;
  create or replace function duari_in.mail_hash(p text) returns text language sql immutable as $f$
    select encode(sha256(convert_to(case when m like '%@gmail.com' or m like '%@googlemail.com' then replace(regexp_replace(split_part(m, '@', 1), '\+.*$', ''), '.', '') || '@gmail.com'
      else regexp_replace(m, '\+[^@]*@', '@') end, 'UTF8')), 'hex') from (select lower(trim(p)) m) x
  $f$;
  create or replace function public._keep() returns trigger language plpgsql security definer set search_path = public as $f$
  declare o jsonb := to_jsonb(old);
  begin
    if duari_in.keep_on() then
      if tg_table_name = 'pages' then
        if (tg_op = 'DELETE' or (old.photo is not null and new.photo is null and not new.hidden)) and exists(select 1 from reports where diary_id = old.diary_id and page_n = old.n) then
          insert into kept(user_id, kind, diary_id, n, body, photo) values (old.author, 'page', old.diary_id, old.n, old.body, old.photo); end if;
      elsif exists(select 1 from reports where ref = (o->>'id')::uuid or lm_note = (o->>'id')::uuid) then
        insert into kept(user_id, kind, ref, body, photo) values (coalesce(o->>'author', o->>'user_id')::uuid, tg_table_name, (o->>'id')::uuid, o->>'body', o->>'photo');
      end if;
    end if;
    return case when tg_op = 'DELETE' then old else new end;
  end $f$;
  create trigger keep before delete or update of photo on pages for each row execute function _keep();
  create trigger keep before delete on daily_posts for each row execute function _keep();
  create trigger keep before delete on daily_comments for each row execute function _keep();
  create trigger keep before delete on landmark_notes for each row execute function _keep();
  create or replace function duari_in.keep_user(p uuid) returns void language plpgsql security definer set search_path = public as $f$
  declare m text := (select email from auth.users where id = p);
  begin
    if not duari_in.keep_on() or m is null then return; end if;
    if is_banned(p) then insert into ban_mails values (p, duari_in.mail_hash(m)) on conflict (user_id) do update set hash = excluded.hash; end if;
    if is_banned(p) or exists(select 1 from reports where author = p) then
      insert into kept(user_id, kind, body, photo, mail) select p, 'account', concat_ws(' @', name, handle), photo, m from profiles where id = p; end if;
  end $f$;
  revoke execute on function duari_in.keep_user(uuid) from public, anon, authenticated;
  -- 止められた人が、消したあとに同じメールで入り直せないように
  create or replace function public._ban_mail() returns trigger language plpgsql security definer set search_path = public as $f$
  declare m text := (select email from auth.users where id = new.user_id);
  begin
    if m is not null and exists(select 1 from ban_mails x where x.hash = duari_in.mail_hash(m) and is_banned(x.user_id)) then raise exception 'このアカウントでは使えません'; end if;
    return new;
  end $f$;
  create trigger ban_mail before insert on app_members for each row execute function _ban_mail();

  -- 4：人そのものを通報する。名前・紹介・アイコン（ノートからなら、グループの名前も）の写しをつける
  create or replace function public.report_person(p_user uuid, p_reason text, p_diary uuid default null) returns void language plpgsql security definer set search_path = public as $f$
  declare me uuid := _me(); p profiles; g text; i uuid;
  begin
    select * into p from profiles where id = p_user;
    if p.id is null or p_user = me then raise exception 'この人は通報できません'; end if;
    if exists(select 1 from reports where reporter = me and author = p_user and kind = 'person' and not handled) then return; end if;
    perform _report_ok(me);
    if p_diary is not null and is_member(p_diary) then select gname into g from diaries where id = p_diary and mode = 'group'; end if;
    insert into reports(reporter, author, reason, excerpt, kind) values (me, p_user, left(coalesce(p_reason, 'その他'), 60),
      concat_ws(E'\n', '名前：' || p.name, '紹介：' || p.bio, 'グループ：' || g), 'person') returning id into i;
    if p.photo is not null and duari_in.keep_on() then insert into kept(user_id, kind, ref, photo) values (p_user, 'person', i, p.photo); end if;
  end $f$;
  -- 名前・アイコン・紹介をまとめて消す（管理人）
  create or replace function public.admin_clear_person(p_user uuid) returns void language plpgsql security definer set search_path = public as $f$
  begin
    perform _need_admin();
    update profiles set name = '名前なし', photo = null, bio = null, updated_at = now() where id = p_user;
    update diary_members set nick = '名前なし' where user_id = p_user;
    update landmark_notes set author_name = '名前なし' where author = p_user;
    perform _alog('bio_clear', p_user, null, '名前・アイコン・紹介を消した');
  end $f$;

  -- 5：通報された手紙の写真とアイコンも、対応が終わるまで見られる（手紙の写真は、ポリシーの新しい版が始まる日から）
  create or replace function duari_in.rep_photo(r public.reports) returns text language sql stable security definer set search_path = public as $f$
    select case when r.kind = 'person' then coalesce((select photo from kept where ref = r.id and kind = 'person' limit 1), (select photo from profiles where id = r.author))
      when r.kind = 'letter' and duari_in.keep_on() then coalesce((select photo from daily_posts where id = r.ref), (select photo from kept where ref = r.ref and kind = 'daily_posts' limit 1))
      when r.diary_id is not null then coalesce((select coalesce(p.photo, h.photo) from pages p left join hidden_pages h on h.page_id = p.id where p.diary_id = r.diary_id and p.n = r.page_n),
        (select photo from kept where diary_id = r.diary_id and n = r.page_n and photo is not null limit 1)) end
  $f$;
  create or replace function public.admin_report_state() returns jsonb language plpgsql stable security definer set search_path = public as $f$
  begin
    perform _need_admin();
    return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'closed', coalesce(d.closed, false),
      'hidden', coalesce(p.hidden, x.hidden, false), 'photo', case when not r.handled then duari_in.rep_photo(r) end))
      from reports r left join diaries d on d.id = r.diary_id left join pages p on p.diary_id = r.diary_id and p.n = r.page_n
      left join daily_posts x on r.kind = 'letter' and x.id = r.ref), '[]'::jsonb);
  end $f$;
  create or replace function public.admin_can_photo(p_name text) returns boolean language sql stable security definer set search_path = public as $f$
    select public.is_admin() and exists(select 1 from reports r where not r.handled and duari_in.rep_photo(r) = p_name)
  $f$;

  -- 6：通報を管理人にメールでも知らせる。Vault に brevo_key を入れるまでは何もしない。続けて来たときは10分に1通、急ぐ理由はいつでも
  create or replace function public._report_mail() returns trigger language plpgsql security definer set search_path = public as $f$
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
  end $f$;
  create trigger mail after insert on reports for each row execute function _report_mail();

  for r in select * from (values
    ('can_see_page_photo', 'p.photo = p_name and p.deliver_at', 'p.photo = p_name and not duari_in.mixed(auth.uid(), p.author) and p.deliver_at'),
    ('can_see_page_photo', 'and r.photo = p_name)', 'and r.photo = p_name and not duari_in.mixed(auth.uid(), r.user_id))'),
    ('can_see_daily_photo', 'return _can_view_post(me,x);', 'return _can_view_post(me,x) and not duari_in.mixed(me,(select author from daily_posts where id=x));'),
    ('can_see_daily_photo', 'where r.photo=p_name and', 'where r.photo=p_name and not duari_in.mixed(me,r.user_id) and'),
    ('write_page', '  if p_photo is not null and p_photo not like', '  if p_photo is not null and not photo_ok(d.id) then raise exception ''このノートでは、写真をつけられません''; end if;' || chr(10) || '  if p_photo is not null and p_photo not like'),
    -- 大人が18歳未満をさがせない・申しこめない（向こうから来たとき、同じノートにいるとき、リンクをもらったときは友だちになれる）
    ('find_handle', 'where p.handle = h and', 'where p.handle = h and not (duari_in.mixed(me, p.id) and _adult(me) and not _is_friend(me, p.id) and not exists(select 1 from follows w where w.follower = p.id and w.followee = me)) and'),
    ('friend_suggestions', 'and not public.is_banned(f.v)', 'and not public.is_banned(f.v) and not duari_in.mixed(auth.uid(), f.v)'),
    ('friend_request', '  back := exists(select 1 from follows where follower = p_user and followee = me);', '  back := exists(select 1 from follows where follower = p_user and followee = me);' || chr(10)
      || '  if not back and duari_in.mixed(me, p_user) and _adult(me) and not exists(select 1 from diary_members a join diary_members b on b.diary_id = a.diary_id where a.user_id = me and b.user_id = p_user) then raise exception ''この人には送れません''; end if;'),
    ('ask_exchange', 'if is_banned(n.author) then', 'if is_banned(n.author) or not (_adult(n.author) or exists(select 1 from admins z where z.user_id = n.author)) then'),
    ('ask_exchange', '  select * into n from landmark_notes where id = p_note', '  if duari_in.watched(me) then raise exception ''いまは、知らない人とつながれません''; end if;' || chr(10) || '  select * into n from landmark_notes where id = p_note'),
    ('my_status', 'ver >= 2', 'ver >= 3'),
    ('_need_profile', 'ver >= 2', 'ver >= 3'),
    ('join_open', 'ver >= 2', 'ver >= 3'),
    ('report_landmark_note', 'left(n.body, 120)', 'n.body'),
    ('delete_my_account', '  for r in select d.id, d.mode', '  perform duari_in.keep_user(me);' || chr(10) || '  for r in select d.id, d.mode'),
    ('photo_drop', 'gc = 0', 'gc = 0 and not exists(select 1 from public.kept k where k.photo = p_path)'),
    ('_photo_gc', 'and not exists(select 1 from public.profiles x where x.photo = o.path)', 'and not exists(select 1 from public.profiles x where x.photo = o.path) and not exists(select 1 from public.kept x where x.photo = o.path)'),
    ('_orphan_photos', 'and not exists(select 1 from profiles f where f.photo=o.name)', 'and not exists(select 1 from profiles f where f.photo=o.name) and not exists(select 1 from kept k where k.photo=o.name)'),
    ('_photo_get_ok', 'when ''daily'' then public.can_see_daily_photo(p)', 'when ''daily'' then public.can_see_daily_photo(p) or (public.is_admin() and public.admin_can_photo(p))'),
    ('_tidy', 'delete from push_daily where', 'delete from kept where at < now() - interval ''1 year''; delete from watch_hits where at < now() - interval ''30 days''; update reports set context = null where context is not null and at < now() - interval ''1 year''; delete from push_daily where')
  ) v(f, a, b) loop
    select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.f;
    n := replace(d, r.a, r.b);
    if n = d then raise exception '合わない所: % %', r.f, r.a; end if;
    execute n;
  end loop;

  alter policy duari_photos_select on storage.objects using (bucket_id = 'photos' and (
    (public.is_admin() and ((storage.foldername(name))[1] = 'avatars'
      or ((storage.foldername(name))[1] in ('pages', 'daily') and public.admin_can_photo(name))))
    or ((storage.foldername(name))[1] = 'avatars' and public.can_see_photo_txt((storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'pages' and public.can_see_page_photo(name))
    or ((storage.foldername(name))[1] = 'daily' and public.can_see_daily_photo(name))));

  revoke execute on function public._ng2(text), public._contact(text), public._job(text), public._safe_guard(), public._random_cap(), public._keep(), public._ban_mail(), public._report_mail(), public._hit(uuid), public._report_context() from public, anon, authenticated;
  revoke execute on function duari_in.rep_photo(public.reports) from public, anon, authenticated;
  revoke execute on function public.photo_ok(uuid), public.report_person(uuid, text, uuid), public.admin_clear_person(uuid) from public, anon;
  revoke execute on function public.say(text, jsonb), public.agree_watch(), public.admin_unwatch(uuid) from public, anon;
  grant execute on function public.say(text, jsonb), public.agree_watch(), public.admin_unwatch(uuid) to authenticated;
  grant execute on function public.photo_ok(uuid), public.report_person(uuid, text, uuid), public.admin_clear_person(uuid) to authenticated;
  -- 場所を最初にひらいた人の番号は、だれにも見せない
  revoke select on public.landmarks from anon, authenticated;
  grant select (id, okey, name, lat, lng, radius_m, created_at) on public.landmarks to authenticated;
  insert into announcements(key, title, body, pushed) values ('2027-01-03-safety', '安心して使うための直し',
    '1月3日から、利用規約とプライバシーポリシーが変わります。知らない人とのノートなどで、仕事にさそうことを禁止します。闇バイトや薬物などの文を止めた回数を数え、くり返す人は知らない人とつながれなくします。ノートのページが通報されたときは、前後4ページずつの文も管理人が読みます。通報に関わる記録は、消したあとも1年残します。くわしくは、設定の「このアプリについて」から読めます。', false);
end $x$;
select 'できました' as kekka;
