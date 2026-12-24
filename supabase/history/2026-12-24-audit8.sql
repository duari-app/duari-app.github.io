-- ===== 総点検107・109・110・111（2026-12-24）=====
-- 通知の直し。合わない所が1つでもあれば、何も変えずに止まる。2回目の Run も止まる（もう入っている）。
do $x$
declare r record; d text; n text;
begin
  for r in select * from (values
    -- 107：月が終わったノートは「あなたの番」に数えない
    ('_my_turn', 'if cnt < 2 then continue; end if;', 'if cnt < 2 or _today(d, 0) > _month_end(d.start_date) then continue; end if;'),
    -- 110：2人・グループのノートは、その日に書いていても、また番が来たら数える
    ('_my_turn', 'if exists(select 1 from pages where diary_id = d.id and author = p_user', 'if d.mode not in (''pair'', ''group'') and exists(select 1 from pages where diary_id = d.id and author = p_user'),
    -- 109：ブロックで終わったノートの日記は知らせない。終わったノート・月が終わったノートでは「次はあなたの番」と言わない
    ('_push_collect', 'if not found or d.is_test then continue; end if;', 'if not found or d.is_test or (d.closed and coalesce(d.closed_reason, '''') = ''block'') then continue; end if;'),
    ('_push_collect', 'where diary_id = d.id) then _holder(', 'where diary_id = d.id) and not d.closed and (_today(d, 0) > _month_end(d.start_date)) is not true then _holder('),
    -- 111：国を移って20時よりあとにひらく手紙は、ひらいたときに知らせる
    ('_push_collect', 'if extract(hour from lt) <> 20 then continue; end if;', 'if extract(hour from lt) <> 20 then
      with k as (insert into push_daily_k select r.user_id, x.day, ''open'' from daily_posts x join profiles p on p.id = x.author
        where x.author = r.user_id and p.tz_hold_until > now() and x.day between lt::date - 1 and lt::date
          and _opened(r.user_id, x.day) and (x.day + time ''20:00'') at time zone p.tz_hold > now() - interval ''1 hour''
        on conflict do nothing returning user_id)
      insert into _msg select k.user_id, ''Duari'', ''開封の時間です。デイリーレターがひらきました'', app || ''#home'', ''open'' from k;
      continue;
    end if;')
  ) v(f, a, b) loop
    select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.f;
    n := replace(d, r.a, r.b);
    if n = d or strpos(d, r.b) > 0 then raise exception '合わない所: %', r.f; end if;
    execute n;
  end loop;
end $x$;
