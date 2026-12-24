-- ===== 総点検91・94・96・97・99（2026-12-24）=====
-- 今の関数の一部を書きかえる。合わない所が1つでもあれば、何も変えずに止まる。2回目の Run も「合わない所」で止まる（もう入っている）。

do $x$
declare r record; d text; n text;
begin
  -- 91：ブロックした人・された人どうしは、みんなの日記の書きこみが見えない
  -- 直接は呼べない場所（duari_in）に置く。「ブロックされているか」を調べられないように
  create schema if not exists duari_in;
  grant usage on schema duari_in to authenticated;
  create or replace function duari_in.lm_blocked(p_author uuid) returns boolean language sql stable security definer set search_path = public as $f$
    select exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = p_author) or (b.blocker = p_author and b.blocked = auth.uid()))
  $f$;
  revoke execute on function duari_in.lm_blocked(uuid) from public, anon;
  grant execute on function duari_in.lm_blocked(uuid) to authenticated;
  alter policy r on public.landmark_notes using (is_admin() or author = (select auth.uid()) or (is_approved() and not hidden
    and exists(select 1 from landmark_presence lp where lp.landmark_id = landmark_notes.landmark_id and lp.user_id = (select auth.uid()) and lp.until > now())
    and not duari_in.lm_blocked(author)));
  for r in select * from (values
    ('landmark_counts', 'and not ln.hidden group', 'and not ln.hidden and not duari_in.lm_blocked(ln.author) group'),
    -- 94：もう参加している人が招待の合言葉を入れても、人数を減らさない
    ('join_diary', 'if found then' || chr(10) || '      update app_invites', 'if found and is_approved() then return json_build_object(''invite'', true); end if;' || chr(10) || '    if found then' || chr(10) || '      update app_invites'),
    -- 99：利用を止めた期限は、その人の国の時刻で伝える
    ('admin_ban', 'u at time zone ''Asia/Tokyo''', 'u at time zone coalesce((select nullif(tz, '''') from profiles where id = p_user), ''Asia/Tokyo'')'),
    -- 96：数字と「最後」に手紙を入れる
    ('admin_users', 'where l.author = p.id))', 'where l.author = p.id), (select max(at) from daily_posts x where x.author = p.id and not x.is_test))'),
    ('admin_stats', 'from landmark_notes where at > now() - interval ''24 hours''', 'from landmark_notes where at > now() - interval ''24 hours'' union all select author from daily_posts where not is_test and at > now() - interval ''24 hours'''),
    ('admin_stats', 'from landmark_notes where at > now() - interval ''7 days''', 'from landmark_notes where at > now() - interval ''7 days'' union all select author from daily_posts where not is_test and at > now() - interval ''7 days'''),
    ('admin_stats', 'select author from pages where (at', 'select author from (select author, at from pages union all select author, at from daily_posts where not is_test) w where (at'),
    ('admin_stats', ' c from pages group by', ' c from (select author, at from pages union all select author, at from daily_posts where not is_test) w group by'),
    ('admin_stats', '''lmnotes'',', '''letters'', (select count(*) from daily_posts where not is_test), ''lmnotes'','),
    -- 97：書き出しに手紙とコメントを入れる（中身は友だちだけの物なので入れない）。まとめるときは手紙・友だちなども移す
    ('admin_export', '''landmarks'',', '''letters'', (select coalesce(jsonb_agg(jsonb_build_object(''id'', x.id, ''author'', x.author, ''day'', x.day, ''at'', x.at, ''hidden'', x.hidden)), ''[]'') from daily_posts x), ''letter_comments'', (select coalesce(jsonb_agg(jsonb_build_object(''post_id'', c.post_id, ''user_id'', c.user_id, ''at'', c.at)), ''[]'') from daily_comments c), ''landmarks'','),
    ('can_see_daily_photo', 'd.photo=p_name and d.author::text=f[2]', 'd.photo=p_name'),
    ('can_see_daily_photo', 'r.photo=p_name and r.user_id::text=f[2]', 'r.photo=p_name'),
    ('admin_merge_users', 'update match_waits', 'perform _merge_letters(p_from, p_to);' || chr(10) || '  update match_waits')
  ) v(f, a, b) loop
    select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.f;
    n := replace(d, r.a, r.b);
    if n = d then raise exception '合わない所: % %', r.f, r.a; end if;
    execute n;
  end loop;
  create or replace function public._merge_letters(a uuid, b uuid) returns void language plpgsql security definer set search_path = public as $f$
  begin
    -- 同じ日に両方が書いた手紙は、元のアカウントに残す
    update daily_posts p set author = b where author = a and not exists(select 1 from daily_posts x where x.author = b and x.day = p.day);
    update daily_comments set user_id = b where user_id = a;
    delete from daily_reactions r where user_id = a and exists(select 1 from daily_reactions x where x.post_id = r.post_id and x.user_id = b);
    update daily_reactions set user_id = b where user_id = a;
    insert into follows(follower, followee, at) select b, followee, at from follows where follower = a and followee <> b on conflict do nothing;
    insert into follows(follower, followee, at) select follower, b, at from follows where followee = a and follower <> b on conflict do nothing;
    delete from follows where a in (follower, followee);
    insert into restricts(owner, target) select b, target from restricts where owner = a and target <> b on conflict do nothing;
    insert into restricts(owner, target) select owner, b from restricts where target = a and owner <> b on conflict do nothing;
    delete from restricts where a in (owner, target);
    insert into blocks(blocker, blocked) select blocker, b from blocks where blocked = a and blocker <> b on conflict do nothing;
    insert into reads(user_id, key) select b, key from reads where user_id = a on conflict do nothing;
  end $f$;
  revoke execute on function public._merge_letters(uuid, uuid) from public, anon, authenticated;
end $x$;
