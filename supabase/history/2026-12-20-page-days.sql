-- Duari：日付の基準を変えたら、サーバーの日記のページ（何日目）も入れ直す（2026-12-20）
-- 2026-12-20 に Supabase へ反映済み（migration redate_pages_on_tz_change_20261220）。何度実行しても大丈夫です。
-- pages にも tz 列があるため、変数は v_tz、pages は別名 p で書いている。

-- 日記のページ（何日目）を、いまの日付の基準で入れ直す（2026-12-20）
-- 書いた時刻 at を基準のタイムゾーンの日付にして date を決め、day = date - 開始日 + 1（1冊の範囲に収める）。
-- 画面の並べ方（app.js の pDay）と同じ。番・1日1回・月の区切り・通知・書き出しは date / day を使うので、これでそろう。
-- テストモードのノートは日付を進めて書いているので触らない。
create or replace function public._redate_pages(p_diary uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d diaries; v_tz text; total int;
begin
  select * into d from diaries where id = p_diary;
  if not found or d.is_test then return; end if;
  v_tz := _base_tz(d);
  if d.start_date is null then
    update pages p set date = (p.at at time zone v_tz)::date where p.diary_id = d.id;
    return;
  end if;
  total := _month_end(d.start_date) - d.start_date + 1;
  update pages p set date = (p.at at time zone v_tz)::date,
    day = least(total, greatest(1, (p.at at time zone v_tz)::date - d.start_date + 1))
  where p.diary_id = d.id
    and (p.date is distinct from (p.at at time zone v_tz)::date
      or p.day is distinct from least(total, greatest(1, (p.at at time zone v_tz)::date - d.start_date + 1)));
end $$;
revoke all on function public._redate_pages(uuid) from public, anon, authenticated;

-- 日付の基準（国・タイムゾーン）。変えたら、そのノートの日記のページも新しい基準で入れ直す
create or replace function public.set_diary_tz(p_diary uuid, p_tz text, p_cc text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _me();
  if not is_member(p_diary) then raise exception 'このノートのメンバーではありません'; end if;
  if p_tz is not null then
    begin perform now() at time zone p_tz; exception when others then raise exception 'その国・都市は選べません'; end;
  end if;
  perform 1 from diaries where id = p_diary for update;
  update diaries set tz = p_tz, cc = p_cc where id = p_diary;
  perform _redate_pages(p_diary);
end $$;

-- いまある日記のページを、それぞれのノートの日付の基準で一度入れ直す（2026-12-20。何度実行しても同じ結果）
do $$ declare r record; begin
  for r in select id from public.diaries where not is_test loop perform public._redate_pages(r.id); end loop;
end $$;


