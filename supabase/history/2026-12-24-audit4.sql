begin;
alter table public.reports add column if not exists ref uuid;
alter table public.notices add column if not exists url text;
alter table public.profiles add column if not exists tz_hold text, add column if not exists tz_hold_until timestamptz;
create or replace function public._tz_hold() returns trigger language plpgsql set search_path = public as $f$
begin
  if new.tz <> old.tz then
    new.tz_hold := old.tz;
    if old.tz_hold_until > now() and now() at time zone old.tz_hold < now() at time zone old.tz then new.tz_hold := old.tz_hold; end if;
    new.tz_hold_until := now() + interval '24 hours';
  end if;
  return new;
end $f$;
drop trigger if exists tz_hold on public.profiles;
create trigger tz_hold before update of tz on public.profiles for each row execute function public._tz_hold();
create or replace function public._opened(p_user uuid, p_day date) returns boolean language sql stable security definer set search_path = public as $f$
  select coalesce(bool_and(_now() >= (p_day + time '20:00') at time zone z), false) from (
    select coalesce(nullif(tz, ''), 'Asia/Tokyo') z from profiles where id = p_user
    union all select tz_hold from profiles where id = p_user and tz_hold_until > now()) s
$f$;
create or replace function public.report_letter(p_post uuid, p_comment uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $f$
declare me uuid := _me(); a uuid; b text; k text := case when p_comment is null then 'letter' else 'comment' end; r uuid := coalesce(p_comment, p_post);
begin
  if not _can_view_post(me, p_post) then raise exception 'この手紙はまだひらいていません'; end if;
  if p_comment is null then select author, body into a, b from daily_posts where id = p_post;
  else select user_id, body into a, b from daily_comments where id = p_comment and post_id = p_post; end if;
  if a is null then raise exception 'もう消えています'; end if;
  if a = me or exists(select 1 from reports where reporter = me and ref = r and not handled) then return; end if;
  perform _report_ok(me);
  insert into reports(reporter, author, reason, excerpt, kind, ref) values (me, a, left(coalesce(p_reason, 'その他'), 60), b, k, r);
end $f$;
create or replace function public.delete_my_letter(p_day date) returns void language sql security definer set search_path = public as $f$
  delete from daily_posts where author = _me() and day = p_day
$f$;
create or replace function public.delete_my_lm_note(p_note uuid) returns void language sql security definer set search_path = public as $f$
  delete from landmark_notes where author = _me() and id = p_note
$f$;
create or replace function public.admin_letter_act(p_report uuid) returns void language plpgsql security definer set search_path = public as $f$
declare r reports;
begin
  perform _need_admin();
  select * into r from reports where id = p_report;
  if r.kind = 'letter' then update daily_posts set hidden = not hidden where id = r.ref;
  elsif r.kind = 'comment' then delete from daily_comments where id = r.ref; end if;
  perform _alog('letter_act', r.author, null, left(r.excerpt, 40));
end $f$;
drop policy if exists duari_photos_delete on storage.objects;
create policy duari_photos_delete on storage.objects for delete to authenticated using (bucket_id = 'photos' and (storage.foldername(name))[1] = 'daily' and (storage.foldername(name))[2] = auth.uid()::text);
revoke execute on function public._tz_hold(), public._opened(uuid, date) from public, anon, authenticated;
revoke execute on function public.report_letter(uuid, uuid, text), public.delete_my_letter(date), public.delete_my_lm_note(uuid), public.admin_letter_act(uuid) from public, anon;
grant execute on function public.report_letter(uuid, uuid, text), public.delete_my_letter(date), public.delete_my_lm_note(uuid), public.admin_letter_act(uuid) to authenticated;
commit;
