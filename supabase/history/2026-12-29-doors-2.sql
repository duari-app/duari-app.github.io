-- ===== 12/29 セキュリティ点検（132〜139）=====
-- 今ある関数の、直す所だけを書きかえる。合わない所があれば、何も変えずに止まる。2回流しても同じ
do $do$
declare r record; s text;
  bl text := $$exists(select 1 from diary_members x join blocks k on (k.blocker = x.user_id and k.blocked = me) or (k.blocker = me and k.blocked = x.user_id) where x.diary_id = p_diary)$$;
begin
  for r in select * from (values
    -- 132：ブロックや管理人が終わらせたノートを、相手が「終わりにする」→「再開」でひらき直せた
    ('close_diary(uuid)', $$  if cnt > 2 and$$, $$  if exists(select 1 from diaries where id = p_diary and closed) then return 'closed'; end if;
  if cnt > 2 and$$),
    ('reopen_diary(uuid)', $$and mode <> 'group';$$, $$and mode <> 'group'
    and not $$ || bl || ';'),
    ('write_page(uuid,text,text,text,text,text,text,uuid,integer)', $$if d.closed then$$, $$if d.closed or (d.mode <> 'group' and $$ || bl || ') then'),
    ('nudge(uuid)', $$if d.closed then$$, $$if d.closed or (d.mode <> 'group' and $$ || bl || ') then'),
    -- 133：国の変更の知らせを、終わったノートから何回でも送れた（名前を変えれば、好きな文が届く）
    ('set_diary_tz(uuid,text,text)', $$  if p_tz is not null and$$, $$  perform _need_profile();
  if p_tz is not null and$$),
    ('set_diary_tz(uuid,text,text)', $$ for update;
  update diaries set tz = p_tz, cc = p_cc where$$, $$ for update;
  if d.closed or (d.mode <> 'group' and $$ || bl || $$) then raise exception 'このノートは終わっています'; end if;
  update diaries set tz = p_tz, cc = left(p_cc, 2) where$$),
    ('set_diary_tz(uuid,text,text)', $$notices(user_id, kind, body)
      select m.user_id,$$, $$notices(url, user_id, kind, body)
      select '#d-' || d.code, m.user_id,$$),
    ('set_diary_tz(uuid,text,text)', $$m.user_id <> me;$$, $$m.user_id <> me
        and not exists(select 1 from notices x where x.user_id = m.user_id and x.url = '#d-' || d.code and x.body like '%日付の基準を変えました%' and x.at > now() - interval '1 day');$$),
    -- 135：知らない人に見えるペンネームにも、連絡先と仕事のさそいを書けない
    ('_safe_guard()', $$or c = 'bio' or$$, $$or c in ('bio', 'name') or$$),
    -- 136：駅と名所は、送られてきた名前と位置ではなく、こちらの表の物を使う
    ('open_landmark(text,text,double precision,double precision)', $$  if p_lat is null or$$, $$  p_name := coalesce((select name from pois where 'wd/' || id = p_key), p_name);
  p_lat := coalesce((select lat from pois where 'wd/' || id = p_key), p_lat);
  p_lng := coalesce((select lng from pois where 'wd/' || id = p_key), p_lng);
  if p_lat is null or$$),
    ('open_landmark(text,text,double precision,double precision)', $$  if v is not null then return v; end if;$$, $$  if v is not null then return v; end if;
  if _contact(p_name) or _ng2(p_name) then raise exception 'この名前の場所は、ひらけません'; end if;$$),
    -- 137：いない人の番号で、行をいくらでも増やせた
    ('hide_suggestion(uuid)', $$values (auth.uid(), p_user)$$, $$select auth.uid(), id from profiles where id = p_user$$),
    ('restrict_user(uuid,boolean)', $$values (me, p_user)$$, $$select me, id from profiles where id = p_user$$),
    ('block_user(uuid,uuid)', $$values (me, p_user)$$, $$select me, id from profiles where id = p_user$$),
    ('block_person(uuid)', $$values (me, p_user)$$, $$select me, id from profiles where id = p_user$$)
  ) v(f, a, b) loop
    s := pg_get_functiondef(('public.' || r.f)::regprocedure);
    if position(r.b in s) > 0 then continue; end if;
    if position(r.a in s) = 0 then raise exception '合わない所：%', r.f; end if;
    execute replace(s, r.a, r.b);
  end loop;
end $do$;

-- 134：通報の控えは、管理人だけが読む（通報すると、隠してある名前・紹介・書いた人が読めた。見守りの記録も本人に見えた）
alter policy r on public.reports using (is_admin());

-- 138：相手が自分を「制限」しているかを、直接聞けた（画面では使っていない）
revoke execute on function public.can_see_today(uuid), public.can_see_today_txt(text) from public, anon, authenticated;

select 'できました' as "結果";
