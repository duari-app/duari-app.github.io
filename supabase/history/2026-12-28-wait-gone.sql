-- ===== 12/28 相手が来ないまま7日たったノートを片づける（ユーザー「期限設けて勝手に消えるように」）=====
-- 数えはじめは、作った日・最後にだれかが抜けた日・最後に友だちを招待した日の、いちばん新しいもの（招待の期限と同じ7日）。
-- まだ何も書いていないノートは消す。書いた日記があるノートと、前の月から続くノートは、消さずに「終わったノート」にする。
create or replace function public._drop_waits() returns void
language plpgsql security definer set search_path = public as $$
declare v uuid; d diaries;
begin
  for v in select x.id from diaries x where not x.closed and x.created_at <= now() - interval '7 days'
      and (select count(*) from diary_members m where m.diary_id = x.id) < 2
  loop
    -- 合言葉で入ってくる人とぶつからないように、1冊ずつ押さえてから、もう一度たしかめる
    select * into d from diaries where id = v for update skip locked;
    if not found or d.closed or d.next_id is not null then continue; end if;
    if (select count(*) from diary_members m where m.diary_id = v) >= 2 then continue; end if;
    if exists(select 1 from diary_invites i where i.diary_id = v and i.at > now() - interval '7 days') then continue; end if;
    if exists(select 1 from jsonb_array_elements(coalesce(d.left_members, '[]'::jsonb)) l
              where (l->>'at')::timestamptz > now() - interval '7 days') then continue; end if;
    if d.prev_id is null and not exists(select 1 from pages p where p.diary_id = v) then
      delete from diaries where id = v;
    else
      delete from match_waits where diary_id = v;
      update diaries set closed = true, closed_by = null, closed_reason = 'wait', closed_at = now() where id = v;
    end if;
  end loop;
end $$;
revoke all on function public._drop_waits() from public, anon, authenticated;

-- 毎日の片づけ（日本時間 3:17）から呼ぶ。今の関数の文だけを置きかえる。見つからなければ止める
do $$
declare d text; a text := 'begin execute ''delete from cron.job_run_details';
begin
  select pg_get_functiondef('public._tidy()'::regprocedure) into d;
  if position('_drop_waits' in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception '_tidy が見つかった形と違います'; end if;
  execute replace(d, a, 'begin perform public._drop_waits(); exception when others then perform _alog(''drop_waits_fail'', null, null, sqlerrm); end;
  ' || a);
end $$;
