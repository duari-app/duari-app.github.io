-- ===== 12/29 セキュリティ点検の3周目（149〜154）=====
-- 今ある関数の、直す所だけを書きかえる。合わない所があれば、何も変えずに止まる。2回流しても同じ
do $do$
declare r record; s text;
  lk text := $$perform pg_advisory_xact_lock(hashtext('n' || me));$$;
begin
  for r in select * from (values
    -- 149：地名でない時差（何日も先など）を国・都市として入れられた。友だちの手紙を早く読めて、ノートの日付もずらせた
    ('_valid_tz(text)', $$length(p) > 64 then return null; end if;$$, $$length(p) > 64 then return null; end if;
  if p !~ '^([A-Za-z_]+(/[A-Za-z_-]+)*|EST5EDT|CST6CDT|MST7MDT|PST8PDT|Etc/GMT([+]([0-9]|1[0-2])|-([0-9]|1[0-4])))$' then return null; end if;$$),
    -- 150：21時のあと、手紙を消して書き直すたびに、友だちに「手紙が届きました」の通知が出た。同じ人の同じ日の手紙は1回だけ
    ('_push_collect()', $$and not exists(select 1 from _msg m where m.user_id = v.id and m.tag = 'open')$$, $$and not exists(select 1 from _msg m where m.user_id = v.id and m.tag = 'open')
      and not exists(select 1 from push_daily_k k where k.user_id = v.id and k.day = u.day and k.kind = 'dl:' || u.author)$$),
    ('_push_collect()', $$  with u as (select b.at, x.id, x.author, x.day from daily_bits b$$, $$  insert into push_daily_k select distinct m.user_id, x.day, 'dl:' || x.author from _msg m join daily_posts x on m.tag = 'dl-' || x.id on conflict do nothing;
  with u as (select b.at, x.id, x.author, x.day from daily_bits b$$),
    -- 151：管理人が隠した手紙を、消して書き直せば、また友だちに見せられた
    ('delete_my_letter(date)', $$  delete from daily_posts where$$, $$  insert into push_daily_k select author, day, 'shut' from daily_posts where author = _me() and day = p_day and hidden on conflict do nothing;
  delete from daily_posts where$$),
    ('_post_open()', $$  new.open := o is not null$$, $$  if exists(select 1 from push_daily_k where user_id = new.author and day = new.day and kind = 'shut') then
    raise exception 'この日の手紙は、もう書けません'; end if;
  new.open := o is not null$$),
    ('keep_bit(uuid,text,text,text)', $$  select * into x from daily_bits where id = p_id;$$, $$  if exists(select 1 from push_daily_k where user_id = me and day = d0 and kind = 'shut') then raise exception 'この日の手紙は、もう書けません'; end if;
  select * into x from daily_bits where id = p_id;$$),
    -- 152：ノートを作って招待して消す、をくり返すと、1日20件の数えがもどり、招待の通知をいくらでも送れた。同じ人への通知は1時間に5回まで（招待は届く）
    ('invite_to_diary(uuid,uuid)', $$insert into notices(url, user_id, kind, body) values ('#asks', p_user, 'invite', nick || 'さんから、' || gn || '交換日記ノートに招待が届きました');$$,
      $$insert into notices(url, user_id, kind, body, pushed) values ('#asks', p_user, 'invite', nick || 'さんから、' || gn || '交換日記ノートに招待が届きました',
      (select count(*) from notices x where x.user_id = p_user and x.kind = 'invite' and x.at > now() - interval '1 hour') >= 5);$$),
    -- 153：利用を止められた人が、「あなたの番です」を送れて、地図に新しい場所も作れた
    ('nudge(uuid)', $$  select * into d from diaries where id = p_diary;$$, $$  perform _need_profile();
  select * into d from diaries where id = p_diary;$$),
    ('open_landmark(text,text,double precision,double precision)', $$  if _contact(p_name) or _ng2(p_name)$$, $$  if is_banned(me) and not is_admin() then raise exception '管理人によって利用が止められています'; end if;
  $$ || lk || $$
  if _contact(p_name) or _ng2(p_name)$$),
    -- 154：同時に送ると、1日の上限をこえられた
    ('create_diary(text,text,integer,text,text,text,text)', $$  if not is_admin() and (select count(*) from diaries$$, '  ' || lk || $$
  if not is_admin() and (select count(*) from diaries$$),
    ('invite_to_diary(uuid,uuid)', $$  select * into d from diaries where id = p_diary;$$, '  ' || lk || $$
  select * into d from diaries where id = p_diary for update;$$),
    ('enter_landmark(uuid,double precision,double precision)', $$    delete from lm_tries where$$, '    ' || lk || $$
    delete from lm_tries where$$),
    ('friend_request(uuid)', $$  perform pg_advisory_xact_lock(hashtextextended($$, '  ' || lk || $$
  perform pg_advisory_xact_lock(hashtextextended($$),
    ('friend_link_accept(text)', $$  perform pg_advisory_xact_lock(hashtextextended($$, '  ' || lk || $$
  perform pg_advisory_xact_lock(hashtextextended($$),
    ('_report_ok(uuid)', $$  if (select count(*) from reports$$, $$  perform pg_advisory_xact_lock(hashtext('n' || p_me));
  if (select count(*) from reports$$)
  ) v(f, a, b) loop
    s := pg_get_functiondef(('public.' || r.f)::regprocedure);
    if position(r.b in s) > 0 and (position(r.a in r.b) > 0 or position(r.a in s) = 0) then continue; end if;
    if position(r.a in s) = 0 then raise exception '合わない所：%', r.f; end if;
    if length(s) - length(replace(s, r.a, '')) > length(r.a) then raise exception '2か所ある：%', r.f; end if;
    execute replace(s, r.a, r.b);
  end loop;
end $do$;
alter function public._report_ok(uuid) volatile; -- 順番を待ったあとの数を読むため

select 'できました' as "結果";
