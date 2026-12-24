-- 申しこみ一覧に、申しこんだ人のひとこと紹介を出す（2026-12-20）。読むだけの関数を1つ足す。
create or replace function public.ask_bios()
returns table(id uuid, bio text)
language sql stable security definer set search_path = public as $$
  select a.id, p.bio
  from exchange_asks a join profiles p on p.id = a.from_user
  where a.to_user = auth.uid() and a.status = 'wait' and p.bio is not null
    and not exists(select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = a.from_user) or (b.blocker = a.from_user and b.blocked = auth.uid()))
$$;
revoke execute on function public.ask_bios() from public, anon;
grant execute on function public.ask_bios() to authenticated;
