-- ===== 手紙の一覧に、付いた絵文字を出す =====
begin;
-- 手紙に付いた絵文字の種類（多い順）。見てよい手紙の分だけ返す
create or replace function public.daily_rx(p_ids uuid[]) returns table(post_id uuid, kinds text[])
language sql stable security definer set search_path = public as $$
  select t.id, array_agg(t.kind order by t.c desc, t.kind) from (
    select r.post_id id, r.kind, count(*) c from daily_reactions r
    where r.post_id = any(p_ids[1:200]) and r.kind is not null and _can_view_post(auth.uid(), r.post_id)
      and not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = r.user_id) or (b.blocker = r.user_id and b.blocked = auth.uid()))
    group by 1, 2) t
  group by t.id
$$;
revoke execute on function public.daily_rx(uuid[]) from public, anon;
grant execute on function public.daily_rx(uuid[]) to authenticated;
notify pgrst, 'reload schema';
commit;
select '入りました' as "結果";
