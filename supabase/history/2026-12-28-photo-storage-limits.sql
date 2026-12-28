-- ===== 12/28 点検131：写真の置き場を1人で埋められないようにする（ユーザー「直して」「いれる」）=====
-- 1) 前の置き場（Supabase）に直接置けるのは、Cloudflare に置けないとき（photo_put が null を返すとき）だけ。1人1日30枚まで
create or replace function public._storage_put_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
    and (select count(*) from storage.objects o where o.bucket_id = 'photos' and o.owner_id = auth.uid()::text and o.created_at > now() - interval '1 day') < 30
    and (
      not exists(select 1 from public._photo_cfg c where c.on_)
      or not exists(select 1 from public._photo_cfg c cross join generate_series(1, c.boxes) g(n) left join public._photo_box x on x.n = g.n where coalesce(x.bytes, 0) < 450000000)
      or (not public.is_admin() and not exists(select 1 from public.agreements a, public._photo_cfg c where a.user_id = auth.uid() and a.at >= c.since))
    )
$$;
revoke execute on function public._storage_put_ok() from public, anon;
grant execute on function public._storage_put_ok() to authenticated;

alter policy duari_photos_insert on storage.objects with check (
  bucket_id = 'photos' and public._storage_put_ok() and (
    ((storage.foldername(name))[1] = 'avatars' and (storage.foldername(name))[2] = auth.uid()::text and public.is_approved())
    or ((storage.foldername(name))[1] = 'pages' and (storage.foldername(name))[3] = auth.uid()::text and public.is_member_txt((storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'daily' and (storage.foldername(name))[2] = auth.uid()::text and public.is_approved())
  )
);

-- 2) Cloudflare の写真を「送れなかった」としても、記録は消さずに片づけ（_photo_gc）にまわす。容量は片づけで消えるまで数える
--    1日100枚の数には入れない（点検65のまま）。ただし「送れなかった」は1人1日20枚まで。送れなかった写真のリンクは出さない
alter table public.photo_files add column if not exists failed boolean not null default false;

create or replace function public.photo_fail(p_path text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.photo_files where owner = auth.uid() and failed and at > now() - interval '1 day') >= 20 then return; end if;
  update public.photo_files set gc = 1, failed = true
  where path = p_path and owner = auth.uid() and gc = 0 and at > now() - interval '10 minutes';
end $$;
revoke execute on function public.photo_fail(text) from public, anon;
grant execute on function public.photo_fail(text) to authenticated;

do $$
declare d text; r record;
begin
  for r in select * from (values
    ('public.photo_put(text,integer,text)', $a$where owner = me and at > now() - interval '1 day') >= 100$a$, $b$where owner = me and at > now() - interval '1 day' and not failed) >= 100$b$),
    ('public._photo_get_ok(text)', $a$exists(select 1 from public.photo_files f where f.path = p)$a$, $b$exists(select 1 from public.photo_files f where f.path = p and not f.failed)$b$)
  ) v(f, a, b) loop
    select pg_get_functiondef(r.f::regprocedure) into d;
    if d is null or position(r.a in d) = 0 then raise exception '% が見つかった形と違います', r.f; end if;
    execute replace(d, r.a, r.b);
  end loop;
end $$;
