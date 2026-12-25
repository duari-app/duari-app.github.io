-- ===== 手紙がひらく時刻を、2026-12-25の手紙から21時にする（2026-12-25 ユーザー決定「今日の手紙から21時でいいよ」）=====
-- 使っている人のいる日本とカナダで、もう20時にひらいた手紙が閉じてしまう1時間だけは、流せないようにする。
-- 通知も同じ時刻に合わせて動く（書き忘れは1時間前、「ひらきました」はちょうど）。
do $go$
declare r record; o oid; d text;
begin
  if (now() >= timestamptz '2026-12-25 20:00+09' and now() < timestamptz '2026-12-25 21:00+09')
     or (now() >= timestamptz '2026-12-25 20:00-07' and now() < timestamptz '2026-12-25 21:00-07') then
    raise exception '今日の手紙がひらいたところです。1時間あとに、もう一度Runしてください'; end if;
  if to_regprocedure('public._open_at(date)') is not null then raise exception 'もう入っています'; end if;

create function public._open_at(p_day date) returns time
language sql immutable set search_path = public as $f$
  select case when p_day < date '2026-12-25' then time '20:00' else time '21:00' end
$f$;
revoke execute on function public._open_at(date) from public, anon, authenticated;

  for r in select * from (values
    (1, 'public._opened(uuid,date)', $q$p_day + time '20:00'$q$, $q$p_day + _open_at(p_day)$q$),
    (2, 'public.tonight(text)', $q$lt::time >= time '20:00'$q$, $q$lt::time >= _open_at(d0)$q$),
    (3, 'public.last_night(text)', $q$lt::time < time '20:00'$q$, $q$lt::time < _open_at(lt::date)$q$),
    (4, 'public._seal_due(uuid[])', $q$r.day + time '20:00'$q$, $q$r.day + _open_at(r.day)$q$),
    (5, 'public._push_collect()', $q$extract(hour from lt) = 19$q$, $q$extract(hour from lt) = extract(hour from _open_at(lt::date)) - 1$q$),
    (6, 'public._push_collect()', $q$extract(hour from lt) <> 20$q$, $q$extract(hour from lt) <> extract(hour from _open_at(lt::date))$q$),
    (7, 'public._push_collect()', $q$x.day + time '20:00'$q$, $q$x.day + _open_at(x.day)$q$),
    (8, 'public._push_collect()', $q$(u.day + time '20:00')$q$, $q$(u.day + _open_at(u.day))$q$),
    (9, 'public._push_collect()', $q$(u.day + 1 + time '20:00')$q$, $q$(u.day + 1 + _open_at(u.day + 1))$q$)
  ) v(i, f, a, b) order by i loop
    o := r.f::regprocedure;
    d := pg_get_functiondef(o);
    if (length(d) - length(replace(d, r.a, ''))) <> length(r.a) then raise exception '合わない所があります %', r.i; end if;
    execute replace(d, r.a, r.b);
  end loop;
  if exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'duari_in') and p.proname <> '_open_at' and p.prosrc like '%20:00%') then
    raise exception '残っている所があります'; end if;

  insert into announcements(key, title, body) values ('2026-12-25-open-21', '開封が21時になりました',
    '12月25日のデイリーレターから、ひらく時刻が20時から21時に変わりました。書き忘れの通知は、1時間前の20時に届きます。これに合わせて、1月3日に利用規約の第2条とプライバシーポリシーの第3条の時刻も「午後9時」に変えます。どちらも、設定の「このアプリについて」から読めます。');
end $go$;
notify pgrst, 'reload schema';
select '入りました' as "結果";
