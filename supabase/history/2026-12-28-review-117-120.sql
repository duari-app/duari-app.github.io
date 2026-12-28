-- ===== 12/28 点検117〜120（ユーザー「全部」「いれる」）=====

-- 118：みんなの日記の場所を作るのは、1人1日10か所まで
CREATE OR REPLACE FUNCTION public.open_landmark(p_key text, p_name text, p_lat double precision, p_lng double precision)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := _me(); v uuid;
begin
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
  if p_key !~ '^[a-z]{1,10}/Q?[0-9]{1,20}$' then raise exception '場所が正しくありません'; end if;
  if p_lat is null or p_lng is null or abs(p_lat) > 90 or abs(p_lng) > 180 then raise exception '場所が正しくありません'; end if;
  -- 同じ名前の場所が近く（1.5km以内）にあれば、そのメモにまとめる（駅の改札ごとに分かれないように）
  select id into v from landmarks
    where okey = p_key or (_dist_m(lat, lng, p_lat, p_lng) < 1500 and (
            _lm_norm(name) = _lm_norm(p_name))
          and length(_lm_norm(p_name)) >= 2 and length(_lm_norm(name)) >= 2)
    order by (okey = p_key) desc, created_at limit 1;
  if v is not null then return v; end if;
  if not is_admin() and (select count(*) from landmarks where created_by = me and created_at > now() - interval '1 day') >= 10 then
    raise exception '新しい場所をひらけるのは、1日10か所までです。また明日どうぞ'; end if;
  insert into landmarks(okey, name, lat, lng, created_by)
  values (p_key, coalesce(nullif(left(trim(p_name), 40), ''), '名前のない場所'), p_lat, p_lng, me)
  on conflict (okey) do nothing;
  select id into v from landmarks where okey = p_key;
  return v;
end $function$;

-- 118：「その場所に来た」の確かめは、1人1時間60回まで（位置を少しずつ変えて試すのを止める）
create table if not exists public.lm_tries(user_id uuid not null, at timestamptz not null default now());
create index if not exists lm_tries_user_at on public.lm_tries(user_id, at);
alter table public.lm_tries enable row level security;
revoke all on public.lm_tries from anon, authenticated;

CREATE OR REPLACE FUNCTION public.enter_landmark(p_id uuid, p_lat double precision, p_lng double precision)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me uuid := _me(); l landmarks; dist double precision;
begin
  if not is_approved() then raise exception 'いまは新しい登録を止めています'; end if;
  select * into l from landmarks where id = p_id;
  if not found then raise exception 'その場所は見つかりませんでした'; end if;
  if not is_admin() then
    delete from lm_tries where user_id = me and at < now() - interval '1 hour';
    if (select count(*) from lm_tries where user_id = me) >= 60 then
      raise exception '場所の確かめが多すぎます。少し時間をおいてください'; end if;
    insert into lm_tries(user_id) values (me);
  end if;
  dist := _dist_m(l.lat, l.lng, p_lat, p_lng);
  if dist <= l.radius_m or (is_admin() and exists(select 1 from admin_test where user_id = me)) then
    insert into landmark_presence values (p_id, me, now() + interval '30 minutes')
    on conflict (landmark_id, user_id) do update set until = excluded.until;
    return json_build_object('ok', true, 'dist', round(dist));
  end if;
  return json_build_object('ok', false, 'dist', round(dist));
end $function$;

-- 120：続きのコメントを知らせたかどうかの印。今までのコメントは知らせ済みにする
alter table public.daily_comments add column if not exists pushed_more boolean not null default true;
alter table public.daily_comments alter column pushed_more set default false;

-- 117：今ある知らない人とのノートのページからも、書いた人の地域を外す（国は残す）
update public.pages set tz = null from public.diaries d where d.id = pages.diary_id and d.mode = 'random' and pages.tz is not null;

-- 117・120：今の関数の文だけを置きかえる。見つからなければ止める
do $$
declare r record; d text;
begin
  for r in select * from (values
    -- 117：知らない人とのノートのページには、書いた人の地域を残さない（国だけ）
    ('write_page', 'case when v_author = me then _valid_tz(p_tz) else (select pr.tz from profiles pr where pr.id = v_author) end,',
                   'case when d.mode = ''random'' then null when v_author = me then _valid_tz(p_tz) else (select pr.tz from profiles pr where pr.id = v_author) end,'),
    -- 120：同じ手紙にコメントした人にも、続きのコメントを知らせる（読める人だけ。大人と18歳未満でつながっていない人どうしは名前を出さない）
    ('_push_collect', 'from u join daily_posts x on x.id = u.post_id left join profiles p on p.id = u.user_id where x.author <> u.user_id;',
                      'from u join daily_posts x on x.id = u.post_id left join profiles p on p.id = u.user_id where x.author <> u.user_id;
  insert into _msg select distinct on (o.user_id, x.id) o.user_id, ''Duari'',
      case when duari_in.apart(o.user_id, c.user_id) then ''友だちの友だち'' else coalesce(p.name, ''だれか'') || ''さん'' end || ''が、あなたもコメントした手紙にコメントしました'',
      app || ''#home'', ''dc-'' || x.id
    from daily_comments c join daily_posts x on x.id = c.post_id left join profiles p on p.id = c.user_id
    join daily_comments o on o.post_id = c.post_id and o.user_id <> c.user_id and o.user_id <> x.author and o.at < c.at
    where c.at > now() - interval ''10 minutes'' and c.pushed_more = false
      and not exists(select 1 from blocks b where (b.blocker = o.user_id and b.blocked = c.user_id) or (b.blocker = c.user_id and b.blocked = o.user_id))
      and _can_view_post(o.user_id, x.id);
  update daily_comments set pushed_more = true where pushed_more = false and pushed;')
  ) v(f, a, b) loop
    select pg_get_functiondef(p.oid) into d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.f;
    if d is null or position(r.a in d) = 0 then raise exception '% が見つかった形と違います', r.f; end if;
    execute replace(d, r.a, r.b);
  end loop;
end $$;
