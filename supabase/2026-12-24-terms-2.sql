-- Duari 法律まわりの直し 2/2：きまりへの同意・年齢（13歳から）・使えない言葉（2026-12-24 ユーザー決定）
do $x$
declare d text; n text;
begin
  create table if not exists public.agreements(
    user_id uuid primary key references auth.users(id) on delete cascade,
    ver int not null, at timestamptz not null default now());
  alter table public.agreements enable row level security;
  revoke all on public.agreements from anon, authenticated;
  create or replace function public.agree_terms(p_y int default null, p_m int default null) returns boolean
  language plpgsql security definer set search_path to 'public' as $f$
  declare me uuid := _me(); a int;
  begin
    if p_y is not null then perform set_birth(p_y, p_m); end if;
    select extract(year from t)::int - b.y - case when extract(month from t)::int < b.m then 1 else 0 end into a
      from birthdays b, (select now() at time zone 'Asia/Tokyo' t) x where b.user_id = me;
    if a is null then raise exception '生まれた年と月をえらんでください'; end if;
    if a < 13 then raise exception 'Duariは13歳から使えます'; end if;
    insert into agreements(user_id, ver) values (me, 1) on conflict (user_id) do update set ver = 1, at = now();
    return true;
  end $f$;
  revoke execute on function public.agree_terms(int, int) from public, anon;
  grant execute on function public.agree_terms(int, int) to authenticated;
  create or replace function public.my_status() returns json
  language sql stable security definer set search_path to 'public' as $f$
    select json_build_object('approved', public.is_approved(), 'admin', public.is_admin(), 'has_admin', exists(select 1 from admins),
      'terms', exists(select 1 from agreements where user_id = auth.uid() and ver >= 1),
      'birth', exists(select 1 from birthdays where user_id = auth.uid()))
  $f$;
  -- 同意していない人は、サーバーでも書けない
  select pg_get_functiondef('public._need_profile()'::regprocedure) into d;
  if strpos(d, 'agreements') = 0 then
    n := replace(d, 'return n;', 'if not exists(select 1 from agreements where user_id = auth.uid()) then
    raise exception ''Duariをとじて、もう一度ひらいてください'';
  end if;
  return n;');
    if n = d then raise exception '合わない所: _need_profile'; end if;
    execute n;
  end if;
  -- 使えない言葉。止めるだけで、内容は残さず、だれにも知らせない
  create or replace function public._ng(p text) returns boolean
  language sql immutable set search_path to 'public' as $f$
    select regexp_replace(lower(normalize(coalesce(p, ''), NFKC)), '[\s・.。、,_*○◯/|-]', '', 'g') ~
      '(?<!必)死ね(?![なるばど])|殺すぞ|殺してやる|自殺しろ|首吊れ|援交|援助交際|パパ活|ママ活|裏垢|セフレ|児童ポルノ|児ポ|レイプ|(?<!だ)まんこ|(?<!ぱ)ちんこ(?!ま)|セックス|オナニー|(裸|下着|えっち|エッチ)な?の?(写真|画像|動画|自撮り)を?(送|見せ|ちょうだい|くれ|売)|(大麻|覚醒剤|コカイン)を?(売|買)|killyourself|fuckyou'
  $f$;
  create or replace function public._ng_guard() returns trigger
  language plpgsql security definer set search_path to 'public' as $f$
  declare c text; v text;
  begin
    if tg_table_name = 'diaries' and to_jsonb(new)->>'prev_id' is not null and tg_op = 'INSERT' then return new; end if;
    foreach c in array tg_argv loop
      v := to_jsonb(new)->>c;
      if tg_op = 'UPDATE' and v is not distinct from to_jsonb(old)->>c then continue; end if;
      if _ng(v) then raise exception '使えない言葉が入っています'; end if;
    end loop;
    return new;
  end $f$;
  revoke execute on function public._ng(text), public._ng_guard() from public, anon, authenticated;
  create or replace trigger ng before insert on public.pages for each row execute function public._ng_guard('body');
  create or replace trigger ng before insert on public.daily_posts for each row execute function public._ng_guard('body');
  create or replace trigger ng before insert on public.daily_comments for each row execute function public._ng_guard('body');
  create or replace trigger ng before insert on public.landmark_notes for each row execute function public._ng_guard('body');
  create or replace trigger ng before insert or update of name, bio on public.profiles for each row execute function public._ng_guard('name', 'bio');
  create or replace trigger ng before insert or update of gname on public.diaries for each row execute function public._ng_guard('gname');
end $x$;
