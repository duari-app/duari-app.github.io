-- 招待制をやめる（2026-12-24 ユーザー「もう招待制はやめていいよ」）
-- アカウントをつくって規約に同意した人は、合言葉がなくても使える。受けつけは管理人の画面で止められ、人数の上限でも自動で止まる
begin;
insert into app_settings(key, value) values ('signup', '{"open": true, "max": 300}') on conflict (key) do nothing;

create or replace function public.join_open() returns boolean
language plpgsql security definer set search_path = public as $f$
declare me uuid := _me(); s jsonb;
begin
  if is_approved() then return true; end if;
  if is_banned(me) then return false; end if;
  -- メールの確認が済んでいないアカウントと、同意の前の人は入れない
  if not exists(select 1 from auth.users where id = me and not coalesce(is_anonymous, false) and email_confirmed_at is not null) then return false; end if;
  if not exists(select 1 from agreements where user_id = me and ver >= 2) then return false; end if;
  perform pg_advisory_xact_lock(hashtext('duari_join_open'));
  select value into s from app_settings where key = 'signup';
  if not coalesce((s->>'open')::boolean, false) or (select count(*) from app_members) >= coalesce((s->>'max')::int, 300) then return false; end if;
  insert into app_members(user_id, via) values (me, 'open') on conflict do nothing;
  return true;
end $f$;
revoke execute on function public.join_open() from public, anon;
grant execute on function public.join_open() to authenticated;

-- 止める・受けつける。いっぱいのときに受けつけると、上限をいまの人数より300人上にする
create or replace function public.admin_set_signup(p_open boolean) returns void
language plpgsql security definer set search_path = public as $f$
declare n int; m int;
begin
  if not is_admin() then raise exception '管理人だけが使えます'; end if;
  select count(*) into n from app_members;
  select (value->>'max')::int into m from app_settings where key = 'signup';
  m := coalesce(m, 300);
  if p_open and n >= m then m := n + 300; end if;
  insert into app_settings(key, value) values ('signup', jsonb_build_object('open', p_open, 'max', m))
    on conflict (key) do update set value = excluded.value;
end $f$;
revoke execute on function public.admin_set_signup(boolean) from public, anon;
grant execute on function public.admin_set_signup(boolean) to authenticated;

-- 「招待制です」の言葉を直す
do $x$
declare r record;
begin
  for r in select pg_get_functiondef(oid) d from pg_proc where pronamespace = 'public'::regnamespace and prosrc like '%招待制です%' loop
    execute replace(replace(r.d, 'Duariは招待制です。もらったリンクか合言葉から始めてください', 'いまは新しい登録を止めています'),
      'Duariは招待制です。招待された人だけが使えます', 'いまは新しい登録を止めています');
  end loop;
end $x$;
commit;
select 'できました' as kekka;
