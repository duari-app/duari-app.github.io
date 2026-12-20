-- ===== 管理人を複数にする（2026-12-20）=====
-- 管理人が「管理人の招待の合言葉」（1回きり・24時間）をつくり、アカウントのある友だちがそれを入れると管理人になる。
-- 権限はいまの管理人と同じ。最初の管理人（招待なしでなった人）は外せない。データは消さない。

-- だれに招待されたか（最初の管理人は空）
alter table public.admins add column if not exists invited_by uuid;

-- 対応の記録に「だれがしたか」を残す
alter table public.admin_log add column if not exists by_user uuid default auth.uid();

-- 管理人の招待の合言葉（ハッシュだけを保存。合言葉そのものは保存しない）
create table if not exists public.admin_invite_codes(
  id bigint generated always as identity primary key,
  hash text not null unique,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_by uuid,
  used_at timestamptz,
  revoked boolean not null default false
);
alter table public.admin_invite_codes enable row level security;
-- 直接は読めない（関数からだけ）。アカウント必須の決まりもほかの表とそろえる
revoke all on public.admin_invite_codes from anon, authenticated;
drop policy if exists duari_require_account on public.admin_invite_codes;
create policy duari_require_account on public.admin_invite_codes as restrictive for all to authenticated
  using ((select public._has_account())) with check ((select public._has_account()));

create or replace function public._admin_code_hash(p text) returns text
language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(upper(regexp_replace(coalesce(p, ''), '[[:space:]ー－-]', '', 'g')), 'UTF8')), 'hex')
$$;

-- 最初の管理人（招待なしでなった人のうち一番早い人）
create or replace function public._admin_owner() returns uuid
language sql stable security definer set search_path = public as $$
  select user_id from admins where invited_by is null order by at, user_id limit 1
$$;

-- 管理人になる：管理人がまだいなければ管理人専用の合言葉、いれば管理人の招待の合言葉
create or replace function public.claim_admin(p_secret text) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); h text; inv admin_invite_codes;
begin
  if not public._has_account() then raise exception '先にアカウントをつくってください'; end if;
  perform pg_advisory_xact_lock(hashtext('duari_claim_admin'));
  if exists(select 1 from admins where user_id = me) then return json_build_object('ok', true); end if;
  if (select count(*) from join_fails where user_id = me and at > now() - interval '1 hour') >= 10 then
    raise exception 'まちがいが多いので、1時間ほど待ってからもう一度どうぞ'; end if;
  if not exists(select 1 from admins) then
    if not exists(select 1 from admin_secret where hash = encode(sha256(convert_to(upper(trim(coalesce(p_secret, ''))), 'UTF8')), 'hex')) then
      insert into join_fails(user_id) values (me);
      return json_build_object('error', '管理人の合言葉がちがいます'); end if;
    insert into admins(user_id) values (me);
    insert into app_members(user_id, via) values (me, 'admin') on conflict do nothing;
    return json_build_object('ok', true);
  end if;
  h := _admin_code_hash(p_secret);
  select * into inv from admin_invite_codes
    where hash = h and used_by is null and not revoked and expires_at > now() for update;
  if inv.id is null or not exists(select 1 from admins where user_id = inv.created_by) then
    insert into join_fails(user_id) values (me);
    return json_build_object('error', '管理人の招待の合言葉がちがうか、期限が切れています'); end if;
  update admin_invite_codes set used_by = me, used_at = now() where id = inv.id;
  insert into admins(user_id, invited_by) values (me, inv.created_by);
  insert into app_members(user_id, via) values (me, 'admin') on conflict do nothing;
  insert into admin_log(action, target_user, detail, by_user)
    values ('admin_add', me, '招待した人：' || coalesce((select name from profiles where id = inv.created_by), ''), inv.created_by);
  return json_build_object('ok', true);
end $$;

-- 管理人：管理人の招待の合言葉をつくる（1回きり・24時間。合言葉はこのときだけ返す）
create or replace function public.admin_make_admin_invite() returns json
language plpgsql security definer set search_path = public as $$
declare c text; a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; i int; ex timestamptz := now() + interval '24 hours';
begin
  perform _need_admin();
  if (select count(*) from admin_invite_codes where used_by is null and not revoked and expires_at > now()) >= 5 then
    raise exception 'まだ使われていない招待が5つあります。いらないものを取り消してからどうぞ'; end if;
  loop
    c := '';
    for i in 1..8 loop c := c || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
    c := substr(c, 1, 4) || '-' || substr(c, 5, 4);
    exit when not exists(select 1 from admin_invite_codes where hash = _admin_code_hash(c));
  end loop;
  insert into admin_invite_codes(hash, created_by, expires_at) values (_admin_code_hash(c), auth.uid(), ex);
  perform _alog('admin_invite', null, null, '24時間・1回だけ');
  return json_build_object('code', c, 'expires', ex);
end $$;

-- 管理人：まだ使われていない管理人の招待を取り消す
create or replace function public.admin_revoke_admin_invite(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  update admin_invite_codes set revoked = true where id = p_id and used_by is null and not revoked;
  if found then perform _alog('admin_invite_revoke', null, null, null); end if;
end $$;

-- 管理人：管理人の一覧と、まだ使われていない招待
create or replace function public.admin_admins() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare ow uuid := _admin_owner();
begin
  perform _need_admin();
  return jsonb_build_object(
    'admins', coalesce((select jsonb_agg(jsonb_build_object('id', a.user_id, 'name', p.name, 'photo', p.photo, 'at', a.at,
        'owner', a.user_id = ow, 'me', a.user_id = auth.uid(), 'by', ip.name) order by a.at)
      from admins a left join profiles p on p.id = a.user_id left join profiles ip on ip.id = a.invited_by), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'by', p.name, 'at', i.created_at, 'expires', i.expires_at) order by i.created_at desc)
      from admin_invite_codes i left join profiles p on p.id = i.created_by
      where i.used_by is null and not i.revoked and i.expires_at > now()), '[]'::jsonb));
end $$;

-- 管理人：管理人から外す（自分でやめるのも可）。最初の管理人は外せない。最後の1人も外せない
create or replace function public.admin_remove(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_admin();
  perform pg_advisory_xact_lock(hashtext('duari_claim_admin'));
  if not exists(select 1 from admins where user_id = p_user) then raise exception 'この人は管理人ではありません'; end if;
  if p_user = _admin_owner() then raise exception '最初の管理人は外せません'; end if;
  if (select count(*) from admins) <= 1 then raise exception '管理人が1人もいなくなるので外せません'; end if;
  delete from admins where user_id = p_user;
  delete from admin_test where user_id = p_user;
  -- この人がつくった、まだ使われていない招待も使えなくする
  update admin_invite_codes set revoked = true where created_by = p_user and used_by is null and not revoked;
  perform _alog('admin_remove', p_user, null, case when p_user = auth.uid() then '自分でやめた' else null end);
end $$;

-- 対応の記録に「だれがしたか」をつける
create or replace function public.admin_log_list(p_limit int default 200) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _need_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'action', l.action, 'user', p.name, 'diary', d.code, 'detail', l.detail, 'by', bp.name) order by l.at desc)
    from (select * from admin_log order by at desc limit greatest(1, least(1000, p_limit))) l
    left join profiles p on p.id = l.target_user left join diaries d on d.id = l.target_diary
    left join profiles bp on bp.id = l.by_user), '[]'::jsonb);
end $$;

-- テストモードを終えるとき：ほかの管理人がテストモード中なら、みんなのテスト相手・テストノートは残す
create or replace function public.admin_test_end() returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); st timestamptz; nd int := 0; np int := 0; nm int := 0; nr int := 0;
begin
  perform _need_admin();
  select started_at into st from admin_test where user_id = me;
  if not exists(select 1 from admin_test where user_id <> me) then
    perform _clear_test_extra();
    -- テスト相手・テストノートに関わるもの
    delete from reports where diary_id in (select id from diaries where is_test)
      or reporter in (select id from profiles where is_test) or author in (select id from profiles where is_test);
    delete from notices where user_id in (select id from profiles where is_test);
    delete from exchange_asks where from_user in (select id from profiles where is_test) or to_user in (select id from profiles where is_test);
    delete from blocks where blocker in (select id from profiles where is_test) or blocked in (select id from profiles where is_test);
    delete from match_waits where by_user in (select id from profiles where is_test);
    with x as (delete from diaries where is_test returning 1) select count(*) into nd from x;
    delete from diary_members where user_id in (select id from profiles where is_test);
    delete from profiles where is_test;
  end if;
  delete from lm_favs where user_id = me and at >= st;
  -- テストモード中に管理人がしたこと（本物のノートやみんなの日記への書き込み・リアクションなど）
  if st is not null then
    with x as (delete from pages where author = me and at >= st returning 1) select count(*) into np from x;
    with x as (delete from landmark_notes where author = me and at >= st returning 1) select count(*) into nm from x;
    delete from landmarks l where l.created_by = me and l.created_at >= st
      and not exists(select 1 from landmark_notes n where n.landmark_id = l.id);
    with x as (delete from page_reactions where user_id = me and at >= st returning 1) select count(*) into nr from x;
    with y as (delete from lm_reactions where user_id = me and at >= st returning 1) select nr + count(*) into nr from y;
    delete from nudges where from_user = me and day >= (st at time zone 'UTC')::date - 1;
    delete from reports where reporter = me and at >= st;
    delete from blocks where blocker = me and at >= st;
  end if;
  delete from admin_test where user_id = me;
  return json_build_object('diaries', nd, 'pages', np, 'memos', nm, 'reactions', nr);
end $$;

-- 呼べる人
revoke all on function public._admin_code_hash(text) from public, anon, authenticated;
revoke all on function public._admin_owner() from public, anon, authenticated;
revoke all on function public.admin_make_admin_invite() from public, anon;
revoke all on function public.admin_revoke_admin_invite(bigint) from public, anon;
revoke all on function public.admin_admins() from public, anon;
revoke all on function public.admin_remove(uuid) from public, anon;
grant execute on function public.admin_make_admin_invite() to authenticated;
grant execute on function public.admin_revoke_admin_invite(bigint) to authenticated;
grant execute on function public.admin_admins() to authenticated;
grant execute on function public.admin_remove(uuid) to authenticated;
