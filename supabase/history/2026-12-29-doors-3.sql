-- ===== 12/29 セキュリティ点検の2周目（140〜148）=====
-- 今ある関数の、直す所だけを書きかえる。合わない所があれば、何も変えずに止まる。2回流しても同じ
do $do$
declare r record; s text;
  lk text := $$perform pg_advisory_xact_lock(hashtext('n' || me));$$;
  bl text := $$exists(select 1 from diary_members x join blocks k on (k.blocker = x.user_id and k.blocked = me) or (k.blocker = me and k.blocked = x.user_id) where x.diary_id = pg.diary_id)$$;
begin
  for r in select * from (values
    -- 140：ブロックした人の新しい写真・国・時刻が、前のノートからブロックされた人に見え続けた
    ('can_see_photo(uuid)', $$and b.user_id = p_user and d.mode <> 'random'$$, $$and b.user_id = p_user and d.mode <> 'random'
      and ((d.mode = 'group' and not d.closed) or not exists(select 1 from blocks k where k.blocker = p_user and k.blocked = auth.uid()))$$),
    ('get_profiles(uuid[])', $$and b.user_id = p.id and d.mode <> 'random'$$, $$and b.user_id = p.id and d.mode <> 'random'
      and ((d.mode = 'group' and not d.closed) or not exists(select 1 from blocks k where k.blocker = p.id and k.blocked = auth.uid()))$$),
    ('get_profiles(uuid[])', $$p.cc
$$, $$case when p.id = auth.uid() or not exists(select 1 from blocks k where k.blocker = p.id and k.blocked = auth.uid()) then p.cc end
$$),
    -- 141：ブロックのあとも、前のノートのリアクションを変えて合図を送れた
    ('react_page(bigint,text)', $$  if p_kind is null then$$, $$  if p_kind is not null and exists(select 1 from diaries where id = pg.diary_id and mode <> 'group') and $$ || bl || $$ then raise exception 'このノートは終わっています'; end if;
  if p_kind is null then$$),
    -- 142：公開の友だちから「制限」されていることが、返事の食いちがいで分かった
    ('friend_state(uuid)', $$'shut', not exists(select 1 from open_accounts where user_id = p_user)$$, $$'shut', exists(select 1 from restricts where owner = p_user and target = auth.uid()) or not exists(select 1 from open_accounts where user_id = p_user)$$),
    ('shut_ids(uuid[])', $$and not exists(select 1 from open_accounts o where o.user_id = p.id)$$, $$and (exists(select 1 from restricts r where r.owner = p.id and r.target = auth.uid()) or not exists(select 1 from open_accounts o where o.user_id = p.id))$$),
    -- 143：リクエストを送っただけで、相手のユーザーIDが分かった
    ('get_handles(uuid[])', $$(f.follower = auth.uid() and f.followee = p.id) or (f.follower = p.id and f.followee = auth.uid())$$, $$f.follower = p.id and f.followee = auth.uid()$$),
    -- 144：通知の宛先をいくらでも足せて、みんなへの通知を詰まらせられた
    ('save_push_sub(text,text,text)', $$auth = excluded.auth, created_at = now();$$, $$auth = excluded.auth, created_at = now();
  delete from push_subs where user_id = me and endpoint <> p_endpoint and endpoint not in (select endpoint from push_subs where user_id = me and endpoint <> p_endpoint order by created_at desc, endpoint limit 9);$$),
    -- 145：利用を止められた人が、グループの名前と写真を変えられた
    ('set_group(uuid,text,text)', $$perform _me();$$, $$perform _need_profile();$$),
    ('photo_put(text,integer,text)', $$select * into c from public._photo_cfg;$$, $$if public.is_banned(me) and not public.is_admin() then raise exception '写真を送れませんでした'; end if;
  $$ || lk || $$
  select * into c from public._photo_cfg;$$),
    -- 146：グループの写真は片づけの対象外で、使わない分も消えたノートの分も残り、置き場を埋められた
    ('_photo_gc()', $$  with u as (update public.photo_files set gc = gc + 1$$, $$  update public.photo_files set gc = 1 where path in (select o.path from public.photo_files o
    where o.gc = 0 and o.at < now() - interval '7 days' and split_part(o.path, '/', 4) like 'gicon-%'
      and (not exists(select 1 from public.diaries d where d.id::text = split_part(o.path, '/', 2))
        or exists(select 1 from public.photo_files n where n.gc = 0 and not n.failed and n.at > o.at and n.at < now() - interval '1 hour'
          and n.path like 'pages/' || split_part(o.path, '/', 2) || '/%' and split_part(n.path, '/', 4) like 'gicon-%'))
    order by o.at limit 150);
  with u as (update public.photo_files set gc = gc + 1$$),
    -- 147：同時に送ると、回数の上限をこえられた。使えない名前の記録は、上限がなかった
    ('ask_exchange(uuid)', $$  if duari_in.watched(me) then$$, '  ' || lk || $$
  if duari_in.watched(me) then$$),
    ('join_diary(text)', $$  if (select count(*) from join_fails$$, '  ' || lk || $$
  if (select count(*) from join_fails$$),
    ('find_handle(text)', $$  delete from handle_finds f$$, '  ' || lk || $$
  delete from handle_finds f$$),
    ('daily_comment(uuid,text)', $$  if (select count(*) from daily_comments$$, '  ' || lk || $$
  if (select count(*) from daily_comments$$),
    ('save_profile(text,text,text,text)', $$perform _alog('name_refused', me, null, m);$$, $$if (select count(*) from admin_log where action = 'name_refused' and target_user = me and at > now() - interval '1 day') < 10 then
      perform _alog('name_refused', me, null, m); end if;$$),
    -- 148：使っていない「お題」のらんは、言葉も連絡先も確かめていなかった
    ('write_page(uuid,text,text,text,text,text,text,uuid,integer)', $$left(p_topic, 60)$$, $$null::text$$)
  ) v(f, a, b) loop
    s := pg_get_functiondef(('public.' || r.f)::regprocedure);
    if position(r.b in s) > 0 and (position(r.a in r.b) > 0 or position(r.a in s) = 0) then continue; end if;
    if position(r.a in s) = 0 then raise exception '合わない所：%', r.f; end if;
    if length(s) - length(replace(s, r.a, '')) > length(r.a) then raise exception '2か所ある：%', r.f; end if;
    execute replace(s, r.a, r.b);
  end loop;
end $do$;

select 'できました' as "結果";
