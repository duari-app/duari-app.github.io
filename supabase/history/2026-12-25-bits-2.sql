-- ===== 手紙の「1日の断片」 2/4 =====
begin;
-- 手紙の中の断片。読んでよい手紙の分だけ返す
create or replace function public.letter_bits(p_ids uuid[]) returns table(post_id uuid, bits json)
language sql stable security definer set search_path = public as $$
  select x.id, json_agg(json_build_object('at', to_char(b.tm, 'FMHH24:MI'), 't', b.body, 'p', b.photo) order by b.tm)
  from daily_posts x join daily_bits b on b.author = x.author and b.day = x.day
  where x.id = any(p_ids[1:200]) and _can_view_post(auth.uid(), x.id) group by x.id
$$;

-- その日の断片を1通の手紙にする。p_at は手紙を出した時刻
create or replace function public._seal_bits(p_user uuid, p_day date, p_at timestamptz default NULL) returns void
language sql security definer set search_path = public as $$
  insert into daily_posts(author, day, body, photo, at, is_test)
  select p_user, p_day, coalesce(nullif(string_agg(nullif(body, ''), E'\n' order by tm), ''), '写真'),
    (array_agg(photo order by tm) filter (where photo is not null))[1], coalesce(p_at, now()), bool_or(is_test)
  from daily_bits where author = p_user and day = p_day having count(*) > 0
  on conflict (author, day) do nothing
$$;

-- 20時をすぎた断片を手紙にする。p_users が空なら全員（5分ごとの作業から）。
-- 出した時刻は20時の1秒前にする。20時ちょうどからは「おそく届いた手紙」の扱いになるため
create or replace function public._seal_due(p_users uuid[] default NULL) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select distinct b.author, b.day, coalesce(nullif(p.tz, ''), 'Asia/Tokyo') z from daily_bits b join profiles p on p.id = b.author
    where (p_users is null or b.author = any(p_users)) and b.day >= current_date - 3
      and not exists(select 1 from daily_posts x where x.author = b.author and x.day = b.day) and _opened(b.author, b.day)
  loop
    begin perform _seal_bits(r.author, r.day, least(now(), (r.day + time '20:00') at time zone r.z - interval '1 second'));
    exception when others then null; end;
  end loop;
end $$;

-- 手紙が消えたら、断片も消す。通報されていた手紙の写真は、対応のために写しを残す
create or replace function public._bits_gone() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if duari_in.keep_on(old.author) and exists(select 1 from reports where ref = old.id) then
    insert into kept(user_id, kind, ref, photo) select author, 'daily_bits', old.id, photo from daily_bits where author = old.author and day = old.day and photo is not null; end if;
  delete from daily_bits where author = old.author and day = old.day;
  return old;
end $$;

-- 通報された手紙の、断片の写真ぜんぶ
create or replace function duari_in.rep_photos(r reports) returns text[]
language sql stable security definer set search_path = public as $$
  select array_agg(q.photo order by q.n) from (
    select b.photo, extract(epoch from b.tm) n from daily_posts x join daily_bits b on b.author = x.author and b.day = x.day where x.id = r.ref and b.photo is not null
    union all select photo, id from kept where ref = r.ref and kind = 'daily_bits') q
  where r.kind = 'letter' and duari_in.keep_on(r.author)
$$;

create trigger ng before insert or update of body on public.daily_bits for each row execute function public._ng_guard('body');
create trigger safe before insert or update of body on public.daily_bits for each row execute function public._safe_guard('body');
create trigger bits after delete on public.daily_posts for each row execute function public._bits_gone();

-- 中だけの関数は、だれも呼べないようにする
revoke all on function public.letter_bits(uuid[]), public._seal_bits(uuid, date, timestamptz), public._seal_due(uuid[]), public._bits_gone(), duari_in.rep_photos(reports) from public, anon, authenticated;
grant execute on function public.letter_bits(uuid[]) to authenticated;
grant execute on function public._seal_due(uuid[]) to service_role;
commit;
select '2つ目が入りました' as "結果";
