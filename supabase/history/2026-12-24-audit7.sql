-- ===== 総点検101〜104（2026-12-24）=====
-- 1つでも合わない所があれば、何も変えずに止まる。2回目の Run は「合わない所」で止まる（もう入っている）。
do $x$
declare r record; d text; n text;
begin
  -- 101：ブロックしたら、2人のあいだの返事待ちの招待と申しこみを終わらせる
  create or replace function public._block_clean() returns trigger language plpgsql security definer set search_path = public as $f$
  begin
    update diary_invites set status = 'gone', answered_at = now() where status = 'wait' and ((from_user = new.blocker and to_user = new.blocked) or (from_user = new.blocked and to_user = new.blocker));
    update exchange_asks set status = 'no', answered_at = now() where status = 'wait' and ((from_user = new.blocker and to_user = new.blocked) or (from_user = new.blocked and to_user = new.blocker));
    return null;
  end $f$;
  create or replace trigger block_clean after insert on public.blocks for each row execute function public._block_clean();
  update diary_invites i set status = 'gone', answered_at = now() where status = 'wait' and exists(select 1 from blocks b where (b.blocker, b.blocked) in ((i.from_user, i.to_user), (i.to_user, i.from_user)));
  update exchange_asks i set status = 'no', answered_at = now() where status = 'wait' and exists(select 1 from blocks b where (b.blocker, b.blocked) in ((i.from_user, i.to_user), (i.to_user, i.from_user)));
  -- 103：前の月のノートを本人が終わらせたら、次の月のノートも終わる
  create or replace function public._close_next() returns trigger language plpgsql security definer set search_path = public as $f$
  begin
    update diaries set closed = true, closed_by = new.closed_by, closed_reason = new.closed_reason, closed_at = now() where id = new.next_id and not closed;
    return null;
  end $f$;
  create or replace trigger close_next after update of closed on public.diaries for each row
    when (new.closed and not old.closed and new.next_id is not null and new.closed_by is not null and not coalesce(new.closed_by_admin, false)) execute function public._close_next();
  -- 102：招待を取り消す（送った本人だけ）
  create or replace function public.cancel_diary_invite(p_diary uuid, p_user uuid) returns void language plpgsql security definer set search_path = public as $f$
  declare me uuid := _me();
  begin
    update diary_invites set status = 'gone', answered_at = now() where diary_id = p_diary and to_user = p_user and from_user = me and status = 'wait';
    if not found then raise exception 'この招待は取り消せませんでした'; end if;
  end $f$;
  revoke execute on function public._block_clean() from public, anon, authenticated;
  revoke execute on function public._close_next() from public, anon, authenticated;
  revoke execute on function public.cancel_diary_invite(uuid, uuid) from public, anon;
  grant execute on function public.cancel_diary_invite(uuid, uuid) to authenticated;
  for r in select * from (values
    -- 104：2人・グループのノートは1日に何回でも番が回るので、その日に書いた人にも知らせられる
    ('nudge', 'if exists(select 1 from pages where diary_id = d.id and author = holder', 'if d.mode not in (''pair'', ''group'') and exists(select 1 from pages where diary_id = d.id and author = holder'),
    -- 103：ぬけるときは、次の月のノートからもぬける。次の月のノートは、まだ書いていなくても1人になったら終わる
    ('leave_diary', 'if cnt < 2 and exists(select 1 from pages where diary_id = p_diary)', 'if cnt < 2 and (exists(select 1 from pages where diary_id = p_diary) or exists(select 1 from diaries where id = p_diary and prev_id is not null))'),
    ('leave_diary', 'if cnt = 0 then', 'perform leave_diary(x.next_id) from diaries x join diary_members y on y.diary_id = x.next_id and y.user_id = me where x.id = p_diary;' || chr(10) || '  if cnt = 0 then')
  ) v(f, a, b) loop
    select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.f;
    n := replace(d, r.a, r.b);
    if n = d or strpos(d, r.b) > 0 then raise exception '合わない所: %', r.f; end if;
    execute n;
  end loop;
end $x$;
