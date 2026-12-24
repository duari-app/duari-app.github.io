-- ===== 見守りを、同意した人には今すぐ働かせる（2026-12-24 ユーザー「監視の仕組みは今すぐ入れて欲しい」）=====
-- まだ新しい規約に同意していない人には、告知どおり2027-01-03から。先に画面（規約とポリシー）を公開してから流す
do $go$
begin
  if to_regprocedure('duari_in.keep_on()') is null then raise exception '合わない所があります'; end if;
  if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'duari_in') and p.prosrc like '%keep_on()%') <> 6 then raise exception '合わない所があります'; end if;
  insert into app_settings(key, value) values ('watch_from', jsonb_build_object('at', now())) on conflict (key) do nothing;

create or replace function duari_in.keep_on(p uuid) returns boolean
language sql stable security definer set search_path = public as $f$
    select now() >= timestamptz '2027-01-03 00:00+09'
      or exists(select 1 from agreements where user_id = p and ver >= 3 and at >= (select (value->>'at')::timestamptz from app_settings where key = 'watch_from'))
      or exists(select 1 from kept where user_id = p and kind = 'account')
  $f$;

create or replace function duari_in.mail_hash(p text) returns text
language sql immutable set search_path = '' as $f$
    select encode(sha256(convert_to(case when m like '%@gmail.com' or m like '%@googlemail.com' then replace(regexp_replace(split_part(m, '@', 1), '\+.*$', ''), '.', '') || '@gmail.com'
      else regexp_replace(m, '\+[^@]*@', '@') end, 'UTF8')), 'hex') from (select lower(trim(p)) m) x
  $f$;

create or replace function public._hit(p uuid) returns void
language plpgsql security definer set search_path = public as $f$
  begin
    if p is null or not duari_in.keep_on(p) or exists(select 1 from admins where user_id = p) then return; end if;
    perform pg_advisory_xact_lock(hashtext('hit' || p));
    if exists(select 1 from watch_hits where user_id = p and at > now() - interval '10 minutes') then return; end if;
    insert into watch_hits(user_id) values (p);
    if duari_in.watched(p) and not exists(select 1 from reports where author = p and kind = 'watch' and not handled) then
      insert into reports(reporter, author, reason, excerpt, kind) values (p, p, '闇バイト・薬物などの文を3回止めた', '知らない人とつながれないようにしました。書いた文は残っていません。', 'watch'); end if;
  end $f$;

create or replace function public._keep() returns trigger
language plpgsql security definer set search_path = public as $f$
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
  end $f$;

create or replace function duari_in.keep_user(p uuid) returns void
language plpgsql security definer set search_path = public as $f$
  declare m text := (select email from auth.users where id = p);
  begin
    if not duari_in.keep_on(p) or m is null then return; end if;
    if is_banned(p) then insert into ban_mails values (p, duari_in.mail_hash(m)) on conflict (user_id) do update set hash = excluded.hash; end if;
    if is_banned(p) or exists(select 1 from reports where author = p) then
      insert into kept(user_id, kind, body, photo, mail) select p, 'account', concat_ws(' @', name, handle), photo, m from profiles where id = p; end if;
  end $f$;

create or replace function public._report_context() returns trigger
language plpgsql security definer set search_path = public as $f$
  begin
    if new.diary_id is not null and new.page_n is not null and new.kind is null and duari_in.keep_on(new.reporter) then
      select jsonb_agg(jsonb_build_object('n', p.n, 'author', p.author, 'body', p.body) order by p.n) into new.context from pages p
        where p.diary_id = new.diary_id and p.n between new.page_n - 4 and new.page_n + 4 and p.n <> new.page_n and not p.hidden and (p.deliver_at <= now() or p.author = new.reporter) and duari_in.keep_on(p.author);
    end if;
    return new;
  end $f$;

create or replace function public.report_person(p_user uuid, p_reason text, p_diary uuid default NULL::uuid) returns void
language plpgsql security definer set search_path = public as $f$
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
  end $f$;

create or replace function duari_in.rep_photo(r reports) returns text
language sql stable security definer set search_path = public as $f$
    select case when r.kind = 'person' then coalesce((select photo from kept where ref = r.id and kind = 'person' limit 1), (select photo from profiles where id = r.author))
      when r.kind = 'letter' and duari_in.keep_on(r.author) then coalesce((select photo from daily_posts where id = r.ref), (select photo from kept where ref = r.ref and kind = 'daily_posts' limit 1))
      when r.diary_id is not null then coalesce((select coalesce(p.photo, h.photo) from pages p left join hidden_pages h on h.page_id = p.id where p.diary_id = r.diary_id and p.n = r.page_n),
        (select photo from kept where diary_id = r.diary_id and n = r.page_n and photo is not null limit 1)) end
  $f$;

  drop function duari_in.keep_on();
  revoke execute on function duari_in.keep_on(uuid) from public;
  update announcements set body = replace(body, '変わります。知らない人とのノート', '変わります。画面で同意した人には、同意した時から始まります。知らない人とのノート') where key = '2027-01-03-safety' and body not like '%同意した時から%';
end $go$;
select 'できました' as kekka;
