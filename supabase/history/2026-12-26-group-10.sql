-- ===== 友だちとのノートを、人数を決めずに作って、あとから10人まで入れるようにする（2026-12-25 ユーザー決定）=====
-- 画面より先に流す。前の画面のままでも動く。今あるノートの上限は変えない（2人のノートに、あとから人は入らない）。
do $go$
declare r record; o oid; d text;
begin
  if to_regprocedure('public._to_group()') is not null then raise exception 'もう入っています'; end if;
  alter table public.diaries drop constraint diaries_max_members_check;
  alter table public.diaries add constraint diaries_max_members_check check ((max_members >= 1) and (max_members <= 10));
  create function public._gword(p_gname text) returns text
  language sql immutable set search_path = public as $f$
    select case when coalesce(p_gname, 'グループ') = 'グループ' then 'グループ' else 'グループ「' || p_gname || '」' end
  $f$;
  create function public._to_group() returns trigger
  language plpgsql security definer set search_path = public as $f$
  begin
    if (select count(*) from diary_members where diary_id = new.diary_id) > 2 then
      update diaries set mode = 'group', gname = 'グループ', gcolor = '#2f2f2f' where id = new.diary_id and mode = 'pair';
    end if;
    return null;
  end $f$;
  create trigger to_group after insert on public.diary_members for each row execute function public._to_group();
  for r in select * from (values
    (1, 'public._new_diary(text,uuid,text,int,text,text,text,text,text,boolean)', 'least(6,', 'least(10,'),
    (2, 'public.create_diary(text,text,int,text,text,text,text)', $q$case when p_mode = 'pair' then 2 else p_max end$q$, 'p_max'),
    (3, 'public.join_diary(text)', $q$  if d.closed then raise$q$, $q$  while d.next_id is not null loop
    select * into d from diaries where id = d.next_id for update;
  end loop;
  if exists(select 1 from diary_members where diary_id = d.id and user_id = me) then
    return json_build_object('id', d.id, 'code', d.code);
  end if;
  if d.closed then raise$q$),
    (4, 'public.answer_diary_invite(uuid,boolean)', $q$  if not found or d.closed then$q$, $q$  while d.next_id is not null loop
    select * into d from diaries where id = d.next_id for update;
  end loop;
  if not found or d.closed then$q$),
    (5, 'public.invite_to_diary(uuid,uuid)', $q$'「' || coalesce(d.gname, 'グループ') || '」の'$q$, $q$_gword(d.gname) || 'の'$q$),
    (6, 'public.nudge(uuid)', $q$'グループ「' || coalesce(d.gname, 'グループ') || '」'$q$, '_gword(d.gname)'),
    (7, 'public.set_diary_tz(uuid,text,text)', $q$'グループ「' || coalesce(d.gname, 'グループ') || '」'$q$, '_gword(d.gname)')
  ) v(i, f, a, b) order by i loop
    o := r.f::regprocedure;
    d := pg_get_functiondef(o);
    if (length(d) - length(replace(d, r.a, ''))) <> length(r.a) then raise exception '合わない所があります %', r.i; end if;
    execute replace(d, r.a, r.b);
  end loop;
end $go$;
revoke execute on function public._gword(text), public._to_group() from public, anon, authenticated;
notify pgrst, 'reload schema';
select '入りました' as "結果";
