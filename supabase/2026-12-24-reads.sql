-- ===== 読んだ印をサーバーにも残す（2026-12-24 総点検87）=====
-- スマホを変えても、読んだ日記と手紙が「未読」に戻らないようにする。
-- 表を1つと関数を2つ足すだけ。今あるデータは変えない。何度実行しても大丈夫。

begin;

create table if not exists public.reads(
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null check (length(key) <= 40),
  at timestamptz not null default now(),
  primary key (user_id, key));
alter table public.reads enable row level security;
revoke all on public.reads from anon, authenticated;

-- 印の形は「合言葉:ページ」か、手紙のid。ノートは自分が入っている物だけ
create or replace function public.mark_read(p_keys text[]) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return; end if;
  if coalesce(array_length(p_keys, 1), 0) > 500 then raise exception '多すぎます'; end if;
  insert into reads(user_id, key)
    select distinct me, k from unnest(p_keys) k
    where k ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or (k ~ '^[A-Z0-9]{4,12}:[0-9]{1,5}$' and exists(
             select 1 from diaries d join diary_members m on m.diary_id = d.id
             where d.code = split_part(k, ':', 1) and m.user_id = me
               and split_part(k, ':', 2)::int <= (select coalesce(max(n), 0) from pages p where p.diary_id = d.id)))
    on conflict do nothing;
  -- 手紙の印は、新しい200通だけ残す
  delete from reads where user_id = me and key in (
    select key from reads where user_id = me and key like '%-%' order by at desc, key offset 200);
end $$;

create or replace function public.my_reads() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'l', coalesce((select json_agg(key order by at) from reads where user_id = auth.uid() and key like '%-%'), '[]'::json),
    'n', coalesce((select json_object_agg(c, ns) from (
           select split_part(key, ':', 1) c, json_agg(split_part(key, ':', 2)::int) ns
           from reads where user_id = auth.uid() and key like '%:%' group by 1) x), '{}'::json))
$$;

revoke all on function public.mark_read(text[]), public.my_reads() from public, anon;
grant execute on function public.mark_read(text[]), public.my_reads() to authenticated;

commit;
