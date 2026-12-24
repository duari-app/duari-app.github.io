-- Duari 通信の秘密の直し（2026-12-24 ユーザー決定「2つとも直す」）。画面の公開が済んでから入れる
do $x$
declare d text; n text;
begin
  -- 1 管理人は、ノートを読めない。読めるのは、通報に写した文と、その日記の写真だけ
  create or replace function public.admin_can(p_diary uuid) returns boolean
  language sql immutable set search_path to 'public' as $f$ select false $f$;
  create or replace function public.admin_can_photo(p_name text) returns boolean
  language sql stable security definer set search_path to 'public' as $f$
    select public.is_admin() and exists(select 1 from reports r
      join pages p on p.diary_id = r.diary_id and p.n = r.page_n
      left join hidden_pages h on h.page_id = p.id
      where not r.handled and p_name in (p.photo, h.photo))
  $f$;
  revoke execute on function public.admin_can_photo(text) from public, anon;
  grant execute on function public.admin_can_photo(text) to authenticated;
  alter policy duari_photos_select on storage.objects using (bucket_id = 'photos' and (
    (public.is_admin() and ((storage.foldername(name))[1] = 'avatars'
      or ((storage.foldername(name))[1] = 'pages' and public.admin_can_photo(name))))
    or ((storage.foldername(name))[1] = 'avatars' and public.can_see_photo_txt((storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'pages' and public.can_see_page_photo(name))
    or ((storage.foldername(name))[1] = 'daily' and public.can_see_daily_photo(name))));
  create or replace function public.admin_report_state() returns jsonb
  language plpgsql stable security definer set search_path to 'public' as $f$
  begin
    perform _need_admin();
    return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'closed', d.closed, 'hidden', coalesce(p.hidden, false),
        'photo', case when not r.handled then coalesce(p.photo, h.photo) end))
      from reports r join diaries d on d.id = r.diary_id
      left join pages p on p.diary_id = r.diary_id and p.n = r.page_n
      left join hidden_pages h on h.page_id = p.id), '[]'::jsonb);
  end $f$;
  -- 2 言葉の機械チェックへの同意。ver 2 = 規約とは別に、チェックを入れてもらった人
  create or replace function public.agree_words() returns boolean
  language plpgsql security definer set search_path to 'public' as $f$
  begin
    update agreements set ver = 2, at = now() where user_id = _me();
    if not found then raise exception '先に利用規約への同意が要ります'; end if;
    return true;
  end $f$;
  revoke execute on function public.agree_words() from public, anon;
  grant execute on function public.agree_words() to authenticated;
  create or replace function public.my_status() returns json
  language sql stable security definer set search_path to 'public' as $f$
    select json_build_object('approved', public.is_approved(), 'admin', public.is_admin(), 'has_admin', exists(select 1 from admins),
      'terms', exists(select 1 from agreements where user_id = auth.uid() and ver >= 1),
      'words', exists(select 1 from agreements where user_id = auth.uid() and ver >= 2),
      'birth', exists(select 1 from birthdays where user_id = auth.uid()))
  $f$;
  -- チェックを入れていない人は、サーバーでも書けない
  select pg_get_functiondef('public._need_profile()'::regprocedure) into d;
  if strpos(d, 'ver >= 2') = 0 then
    n := replace(d, 'from agreements where user_id = auth.uid())', 'from agreements where user_id = auth.uid() and ver >= 2)');
    if n = d then raise exception '合わない所: _need_profile'; end if;
    execute n;
  end if;
end $x$;
