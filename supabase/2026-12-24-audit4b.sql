do $x$
declare r record; d text; n text;
begin
  perform 'public._opened(uuid,date)'::regprocedure; -- 1つめの文が先
  for r in select * from (values
    ('my_posts', ' limit 90', ''),
    ('friend_letters', ' limit 90', ''),
    ('my_days', ' and \w\.\w+ > current_date-70', ''),
    ('daily_comment', 'begin\s+if not', 'begin perform _need_profile(); if not'),
    ('daily_react', 'begin\s+if not', 'begin if p_kind is not null or p_photo is not null then perform _need_profile(); end if; if not'),
    ('_can_view_post', 'select coalesce\(nullif\(tz.*''20:00'';', 'return _opened(p_viewer, x.day);'),
    ('tonight', 'op := w and lt::time >= time ''20:00'';', 'op := w and lt::time >= time ''20:00'' and _opened(me, d0);'),
    ('last_night', 'w boolean;', 'w boolean; o boolean;'),
    ('last_night', 'x\.day = d1\);', 'x.day = d1); o := w and _opened(me, d1);'),
    ('last_night', 'case when w then x\.body end, case when w then x\.photo end, w, w,', 'case when o or x.author = me then x.body end, case when o or x.author = me then x.photo end, o, w,'),
    ('nudge', 'perform _notify\(holder, ''nudge'',', 'insert into notices(url, user_id, kind, body) values (''#d-'' || d.code, holder, ''nudge'','),
    ('invite_to_diary', 'notices\(user_id, kind, body\) values \(', 'notices(url, user_id, kind, body) values (''#asks'', '),
    ('_push_collect', 'notices\.kind, notices\.body\)', 'notices.kind, notices.body, notices.url)'),
    ('_push_collect', 'end, app, ''n-''', 'end, app || coalesce(u.url, ''''), ''n-'''),
    ('_push_collect', 'x\.day = lt::date\) then(\s+insert into push_daily_k values \(r\.user_id, lt::date, ''open'')', 'x.day = lt::date) and _opened(r.user_id, lt::date) then\1')
  ) v(f, a, b) loop
    select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.f;
    n := regexp_replace(d, r.a, r.b, 'g');
    if n = d then raise exception '合わない所: % %', r.f, r.a; end if;
    execute n;
  end loop;
end $x$;
