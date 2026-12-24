-- Duari 法律まわりの直し 1/3：管理人が読めるのは、通報されて対応が終わっていないノートだけ（2026-12-24 ユーザー決定）
do $x$
declare r record; d text; n text;
begin
  create or replace function public.admin_can(p_diary uuid) returns boolean
  language sql stable security definer set search_path to 'public' as $f$
    select public.is_admin() and exists(select 1 from reports where diary_id = p_diary and not handled)
  $f$;
  alter policy r on public.hidden_pages using (exists(select 1 from public.pages p where p.id = page_id and public.admin_can(p.diary_id)));
  -- 写真：管理人が見られるのは、アイコンと、通報されたノートの中だけ
  alter policy duari_photos_select on storage.objects using (bucket_id = 'photos' and (
    (public.is_admin() and ((storage.foldername(name))[1] = 'avatars'
      or ((storage.foldername(name))[1] = 'pages' and public.admin_can_txt((storage.foldername(name))[2]))))
    or ((storage.foldername(name))[1] = 'avatars' and public.can_see_photo_txt((storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'pages' and public.can_see_page_photo(name))
    or ((storage.foldername(name))[1] = 'daily' and public.can_see_daily_photo(name))));
  -- 通報の一覧に出す、ノートの今の状態（中身は返さない）
  create or replace function public.admin_report_state() returns jsonb
  language plpgsql stable security definer set search_path to 'public' as $f$
  begin
    perform _need_admin();
    return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'code', case when not r.handled then d.code end,
        'closed', d.closed, 'hidden', coalesce(p.hidden, false)))
      from reports r join diaries d on d.id = r.diary_id
      left join pages p on p.diary_id = r.diary_id and p.n = r.page_n), '[]'::jsonb);
  end $f$;
  revoke execute on function public.admin_report_state() from public, anon;
  grant execute on function public.admin_report_state() to authenticated;
  -- 書き出し：ノートの本文・写真・合言葉を外す
  for r in select * from (values
    ('then jsonb_build_object(''diary_id'', g.diary_id, ''n'', g.n, ''author'', g.author, ''date'', g.date, ''at'', g.at, ''solo'', true) else to_jsonb(g) end',
     'then jsonb_build_object(''diary_id'', g.diary_id, ''n'', g.n, ''author'', g.author, ''date'', g.date, ''at'', g.at, ''solo'', true) else to_jsonb(g) - ''body'' - ''photo'' end'),
    ('(select coalesce(jsonb_agg(to_jsonb(d)), ''[]'') from diaries d)', '(select coalesce(jsonb_agg(to_jsonb(d) - ''code''), ''[]'') from diaries d)')
  ) v(a, b) loop
    select pg_get_functiondef('public.admin_export()'::regprocedure) into d;
    n := replace(d, r.a, r.b);
    if n = d and strpos(d, r.b) = 0 then raise exception '合わない所: admin_export'; end if;
    execute n;
  end loop;
end $x$;
