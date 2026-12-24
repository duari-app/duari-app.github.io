-- アカウント（メール＋パスワード）を作るまで使えないようにする（2026-12-20 ユーザー決定）
-- 匿名ログインのままでは、データの読み書き・関数・写真のどれも使えない。データは消さない（アカウントをつくると同じidのまま引き継がれる）。
create or replace function public._has_account() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true),'')::jsonb->>'is_anonymous','false') <> 'true'
$$;
grant execute on function public._has_account() to anon, authenticated, service_role;

-- REST とすべての関数（rpc）の入口で止める（PostgREST の pre-request）
create or replace function public.check_request() returns void
language plpgsql stable set search_path = '' as $$
declare c jsonb := nullif(current_setting('request.jwt.claims', true),'')::jsonb;
begin
  if c is not null and c->>'role' = 'authenticated' and coalesce(c->>'is_anonymous','false') = 'true' then
    raise exception 'account_required' using errcode = '42501', hint = 'アカウントをつくってから使えます';
  end if;
end $$;
grant execute on function public.check_request() to anon, authenticated, service_role;
alter role authenticator set pgrst.db_pre_request = 'public.check_request';
notify pgrst, 'reload config';

-- リアルタイムと写真の置き場所も：すべての表と storage.objects に「アカウントがある人だけ」の決まりを重ねる
do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
           where n.nspname='public' and c.relkind in ('r','p') and c.relrowsecurity loop
    execute format('drop policy if exists duari_require_account on public.%I', t);
    execute format('create policy duari_require_account on public.%I as restrictive for all to authenticated using ((select public._has_account())) with check ((select public._has_account()))', t);
  end loop;
end $$;
drop policy if exists duari_require_account on storage.objects;
create policy duari_require_account on storage.objects as restrictive for all to authenticated
  using ((select public._has_account())) with check ((select public._has_account()));
