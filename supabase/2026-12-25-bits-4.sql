-- ===== 手紙の「1日の断片」 4/4 =====
-- 写真の片づけなどに、断片の写真を消さない決まりを足す（中身はほかは前と同じ）
begin;
create or replace function public.can_see_daily_photo(p_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare f text[] := string_to_array(coalesce(p_name, ''), '/'); x uuid; me uuid := auth.uid();
begin
  if array_length(f, 1) is distinct from 3 or f[1] <> 'daily' then return false; end if;
  if f[2] = me::text then return true; end if;
  select d.id into x from daily_posts d where d.photo = p_name limit 1;
  if x is null then select d.id into x from daily_bits b join daily_posts d on d.author = b.author and d.day = b.day where b.photo = p_name limit 1; end if;
  if x is not null then return _can_view_post(me, x) and not duari_in.mixed(me, (select author from daily_posts where id = x)); end if;
  return exists(select 1 from daily_reactions r where r.photo = p_name and not duari_in.mixed(me, r.user_id) and _can_view_post(me, r.post_id)
    and not exists(select 1 from blocks b where (b.blocker = me and b.blocked = r.user_id) or (b.blocker = r.user_id and b.blocked = me)));
end $$;

create or replace function public._orphan_photos(p_limit int default 50) returns setof text
language sql security definer set search_path = public as $$
  select o.name from storage.objects o
  where o.bucket_id = 'photos' and o.created_at < now() - interval '7 days' and split_part(o.name, '/', 4) not like 'gicon-%'
    and not exists(select 1 from pages p where p.photo = o.name)
    and not exists(select 1 from hidden_pages h where h.photo = o.name)
    and not exists(select 1 from page_reactions r where r.photo = o.name)
    and not exists(select 1 from daily_reactions dr where dr.photo = o.name)
    and not exists(select 1 from daily_posts x where x.photo = o.name)
    and not exists(select 1 from daily_bits x where x.photo = o.name)
    and not exists(select 1 from profiles f where f.photo = o.name)
    and not exists(select 1 from kept k where k.photo = o.name)
  order by o.created_at limit greatest(1, least(coalesce(p_limit, 50), 200))
$$;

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
      and not exists(select 1 from public.daily_bits x where x.photo = o.path)
      and not exists(select 1 from public.profiles x where x.photo = o.path) and not exists(select 1 from public.kept x where x.photo = o.path)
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
  delete from kept where at < now() - interval '1 year'; delete from watch_hits where at < now() - interval '30 days'; update reports set context = null where context is not null and at < now() - interval '1 year'; delete from push_daily where day < current_date - 7;
  delete from push_daily_k where day < current_date - 7;
  delete from daily_bits b where b.day < current_date - 4 and not exists(select 1 from daily_posts x where x.author = b.author and x.day = b.day);
  begin execute 'delete from cron.job_run_details where start_time < now() - interval ''2 days'''; exception when others then null; end;
  begin perform public._photo_gc(); exception when others then null; end;
end $$;

revoke all on function public.can_see_daily_photo(text), public._orphan_photos(int), public._photo_gc(), public._tidy() from public, anon, authenticated;
grant execute on function public.can_see_daily_photo(text) to authenticated;
grant execute on function public._orphan_photos(int), public._photo_gc(), public._tidy() to service_role;
commit;
select '4つ目が入りました' as "結果";
