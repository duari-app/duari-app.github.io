-- 古いお知らせを消す。規約とポリシーに関わる5件と、これから出すお知らせは残す
do $do$
declare n int; keep uuid[] := array[
    '212d87ce-4266-4454-8915-fbdf0c9b6348',
    '0f9651a3-a758-4cd3-8f02-c43d3344bac8',
    'e8839f2c-f7f1-4efc-a32c-c0354953edcc',
    'c0e7496b-3325-46cd-b9cd-f2133d462cc0',
    '6eb220ed-59b5-4aba-9bd1-7d8cc20fdccb'
  ]::uuid[];
begin
  if (select count(*) from announcements where id = any(keep)) <> 5 then
    raise exception '残すお知らせが見つかりません。何も消していません';
  end if;
  delete from announcements where at < timestamptz '2026-12-25 04:27:00+00' and not (id = any(keep));
  get diagnostics n = row_count;
  raise notice '% 件消しました', n;
end $do$;
select '消えました' as "結果", count(*) as "残ったお知らせ" from announcements;
