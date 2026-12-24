-- 写真の置き場所を Cloudflare にも（2026-12-24 準備。まだ本番に入れていない）
-- 見てよい人・置いてよい人の決まりは、いまの写真（storage.objects）と同じ関数で決める。前からある写真は Supabase に置いたままにする
-- _photo_cfg に行を入れて on_ を true にするまでは photo_put が null を返し、画面はこれまでどおり Supabase に置く

create table if not exists public._photo_cfg(one boolean primary key default true check (one), k text not null, on_ boolean not null default false, boxes int not null default 1, url text not null, since timestamptz not null default now());
create table if not exists public._photo_box(n int primary key, bytes bigint not null default 0);
create table if not exists public.photo_files(path text primary key, owner uuid not null, box int not null, size int not null, at timestamptz not null default now(), gc int not null default 0);
create index if not exists photo_files_owner on public.photo_files(owner, at);
alter table public._photo_cfg enable row level security; alter table public._photo_box enable row level security; alter table public.photo_files enable row level security;
revoke all on public._photo_cfg, public._photo_box, public.photo_files from public, anon, authenticated;

create or replace function public._photo_sig(p_text text) returns text
language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(convert_to(p_text, 'UTF8'), convert_to(k, 'UTF8'), 'sha256'), 'hex') from public._photo_cfg
$$;

create or replace function public._photo_get_ok(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and public._has_account() and coalesce(case split_part(p, '/', 1)
    when 'avatars' then public.is_admin() or public.can_see_photo_txt(split_part(p, '/', 2))
    when 'pages' then public.can_see_page_photo(p) or (public.is_admin() and public.admin_can_photo(p))
    when 'daily' then public.can_see_daily_photo(p) end, false)
$$;

-- 写真を置く前に呼ぶ。名前を決めて、5分だけ使える印を返す
create or replace function public.photo_put(p_dir text, p_size int, p_kind text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); f text[] := string_to_array(coalesce(p_dir, ''), '/'); c public._photo_cfg; b int; p text; e bigint := extract(epoch from now())::bigint + 300;
begin
  if me is null or not public._has_account() then raise exception '写真を送れませんでした'; end if;
  if not coalesce(case
    when f[1] in ('avatars', 'daily') and array_length(f, 1) = 2 then f[2] = me::text and public.is_approved() and p_kind is null
    when f[1] = 'pages' and array_length(f, 1) = 3 then f[3] = me::text and public.is_member_txt(f[2]) and (p_kind is null or p_kind in ('gicon', 'gicon-off')) end, false)
    then raise exception '写真を送れませんでした'; end if;
  select * into c from public._photo_cfg;
  if not found or not c.on_ then return null; end if;
  -- 保存先に Cloudflare を加えたポリシーになってから同意した人の写真だけを置く。まだの人は Supabase のまま（管理人は知っているのでよい）
  if not public.is_admin() and not exists(select 1 from public.agreements a where a.user_id = me and a.at >= c.since) then return null; end if;
  if coalesce(p_size, 0) not between 50 and 1200000 then raise exception '写真が大きすぎます'; end if;
  if (select count(*) from public.photo_files where owner = me and at > now() - interval '1 day') >= 100 then raise exception '今日はもう写真を送れません'; end if;
  -- いっぱい（450MB）になっていない、いちばん前の箱に入れる。全部いっぱいなら Supabase に置く
  select n into b from generate_series(1, c.boxes) n left join public._photo_box x using (n) where coalesce(x.bytes, 0) < 450000000 order by n limit 1;
  if b is null then return null; end if;
  p := p_dir || '/' || coalesce(p_kind || '-', '') || (extract(epoch from clock_timestamp()) * 1000)::bigint || '-' || encode(extensions.gen_random_bytes(5), 'hex') || '.c' || b || case when p_kind = 'gicon-off' then '.png' else '.jpg' end;
  insert into public.photo_files(path, owner, box, size) values (p, me, b, p_size);
  insert into public._photo_box as x values (b, p_size) on conflict (n) do update set bytes = x.bytes + excluded.bytes;
  return jsonb_build_object('path', p, 'q', '?e=' || e || '&n=' || p_size || '&s=' || public._photo_sig('put|' || p || '|' || p_size || '|' || e));
end $$;

-- 見てよい写真にだけ、6時間使える印を返す
create or replace function public.photo_links(p_paths text[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e bigint := extract(epoch from now())::bigint + 21600;
begin
  if coalesce(array_length(p_paths, 1), 0) > 200 then raise exception '一度に読める写真は200枚までです'; end if;
  return (select coalesce(jsonb_object_agg(p, '?e=' || e || '&s=' || public._photo_sig('get|' || p || '|' || e)), '{}')
    from (select distinct unnest(p_paths) p) x where public._photo_get_ok(p));
end $$;

-- グループの写真の一覧（メンバーだけ）
create or replace function public.photo_gicons(p_diary uuid) returns setof text
language sql stable security definer set search_path = '' as $$
  select path from public.photo_files where path like 'pages/' || p_diary || '/%' and split_part(path, '/', 4) like 'gicon-%' and gc = 0
    and public._has_account() and public.is_member(p_diary) and public.place_ok(p_diary)
$$;

-- 自分の手紙を消したとき、つけた写真も次の片づけで消す。送りそこねたグループの写真も一覧から外す
create or replace function public.photo_drop(p_path text) returns void
language sql security definer set search_path = '' as $$
  update public.photo_files set gc = 1 where path = p_path and owner = auth.uid() and gc = 0
    and ((path like 'daily/%' and not exists(select 1 from public.daily_posts d where d.photo = p_path)) or split_part(path, '/', 4) like 'gicon-%')
$$;

-- 使われなくなった写真を片づける（1日1回、_tidy から）。届かなかったときのために3日つづけて知らせてから、一覧からも消す
create or replace function public._photo_gc() returns int
language plpgsql security definer set search_path = '' as $$
declare c public._photo_cfg; l text[]; e bigint := extract(epoch from now())::bigint + 600;
begin
  select * into c from public._photo_cfg; if not found then return 0; end if;
  with d as (delete from public.photo_files where gc > 3 returning box, size), s as (select box, sum(size) z from d group by box)
    update public._photo_box x set bytes = greatest(0, x.bytes - s.z) from s where x.n = s.box;
  update public.photo_files o set gc = 1 where path in (select o.path from public.photo_files o
    where o.gc = 0 and o.at < now() - interval '7 days' and split_part(o.path, '/', 4) not like 'gicon-%'
      and not exists(select 1 from public.pages x where x.photo = o.path)
      and not exists(select 1 from public.hidden_pages x where x.photo = o.path)
      and not exists(select 1 from public.page_reactions x where x.photo = o.path)
      and not exists(select 1 from public.daily_reactions x where x.photo = o.path)
      and not exists(select 1 from public.daily_posts x where x.photo = o.path)
      and not exists(select 1 from public.profiles x where x.photo = o.path)
    order by o.at limit 150);
  with u as (update public.photo_files set gc = gc + 1 where path in (select path from public.photo_files where gc > 0 order by gc desc, at limit 200) returning path)
    select array_agg(path order by path) into l from u;
  if l is null then return 0; end if;
  perform net.http_post(url := c.url || 'p/sweep', body := jsonb_build_object('paths', to_jsonb(l), 'e', e::text, 's', public._photo_sig('gc|' || array_to_string(l, E'\n') || '|' || e)), headers := '{"Content-Type":"application/json"}'::jsonb);
  return array_length(l, 1);
end $$;

create or replace function public._tidy() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from push_daily where day < current_date - 7;
  delete from push_daily_k where day < current_date - 7;
  begin execute 'delete from cron.job_run_details where start_time < now() - interval ''2 days'''; exception when others then null; end;
  begin perform public._photo_gc(); exception when others then null; end;
end $$;

revoke all on function public._photo_sig(text), public._photo_get_ok(text), public._photo_gc(), public._tidy() from public, anon, authenticated;
revoke all on function public.photo_put(text, int, text), public.photo_links(text[]), public.photo_gicons(uuid), public.photo_drop(text) from public, anon;
grant execute on function public.photo_put(text, int, text), public.photo_links(text[]), public.photo_gicons(uuid), public.photo_drop(text) to authenticated;
