-- ===== 使っていない仕組みを片づける（2026-12-24 ユーザー「はいやろう」）=====
-- 1 場所に置くノート  2 1人で書くノート  3 前のフォローと、前の紹介の通報  4 自撮りのリアクションの受け口
-- 前に送られた自撮り（page_reactions.photo）は消さない。中身が残っている表や、合わない所が1つでもあれば、何も変えずに止まる

do $x$
declare r record; d text; n text;
begin
  if exists(select 1 from diary_places) or exists(select 1 from place_presence) then raise exception '場所のノートが残っています'; end if;
  if exists(select 1 from diaries where mode = 'solo') then raise exception '1人のノートが残っています'; end if;

  -- 4：絵文字だけを受け取る形にする
  drop function public.react_page(bigint, text, text);
  create function public.react_page(p_page bigint, p_kind text) returns void language plpgsql security definer set search_path = public as $f$
  declare me uuid := _me(); pg pages;
  begin
    perform _need_profile();
    select * into pg from pages where id = p_page;
    if not found or not is_member(pg.diary_id) then raise exception 'このノートのメンバーではありません'; end if;
    if pg.author = me then raise exception '自分の日記にはリアクションできません'; end if;
    if pg.deliver_at > now() or pg.hidden then raise exception 'この日記にはリアクションできません'; end if;
    if p_kind is null then delete from page_reactions where page_id = p_page and user_id = me; return; end if;
    if p_kind not in ('heart','good','laugh','wow','sad') then raise exception 'リアクションが正しくありません'; end if;
    insert into page_reactions(page_id, user_id, kind) values (p_page, me, p_kind)
    on conflict (page_id, user_id) do update set kind = excluded.kind, photo = null, at = now();
  end $f$;
  drop function public.daily_react(uuid, text, text);
  create function public.daily_react(p_post uuid, p_kind text default null) returns void language plpgsql security definer set search_path = public as $f$
  declare me uuid := _me();
  begin
    if p_kind is not null then perform _need_profile(); end if;
    if not _can_view_post(me, p_post) then raise exception 'この手紙はまだひらいていません'; end if;
    if p_kind is null then delete from daily_reactions where post_id = p_post and user_id = me; return; end if;
    if p_kind not in ('heart','good','laugh','wow','sad') then raise exception 'このリアクションは使えません'; end if;
    insert into daily_reactions(post_id, user_id, kind) values (p_post, me, p_kind)
    on conflict (post_id, user_id) do update set kind = excluded.kind, photo = null, at = now();
  end $f$;
  revoke execute on function public.react_page(bigint, text), public.daily_react(uuid, text) from public, anon;
  grant execute on function public.react_page(bigint, text), public.daily_react(uuid, text) to authenticated;

  -- 1・2：残す関数から、場所のノートと1人のノートの分だけを外す
  for r in select * from (values
    ('write_page', $a$  if not place_ok(d.id) and not adm then raise exception 'このノートは、決めた場所の近くでだけ書けます'; end if;$a$ || chr(10), ''),
    ('write_page', $a$cnt < 2 and d.mode <> 'solo' and ($a$, 'cnt < 2 and ('),
    ('can_see_page_photo', 'if not is_member(dg) or not place_ok(dg) then', 'if not is_member(dg) then'),
    ('photo_gicons', ' and public.place_ok(p_diary)', ''),
    ('delete_my_account', '  delete from place_presence where user_id = me;' || chr(10), ''),
    ('delete_my_account', $a$if r.mode = 'solo' or (cnt <= 1 and not exists(select 1 from pages where diary_id = r.id and author <> me)) then$a$,
      'if cnt <= 1 and not exists(select 1 from pages where diary_id = r.id and author <> me) then'),
    ('_new_diary', $a$case when p_mode = 'solo' then 1 else greatest(2, least(6, coalesce(p_max, 2))) end$a$, 'greatest(2, least(6, coalesce(p_max, 2)))'),
    ('admin_export', $a$case when d.mode = 'solo' then jsonb_build_object('diary_id', g.diary_id, 'n', g.n, 'author', g.author, 'date', g.date, 'at', g.at, 'solo', true) else to_jsonb(g) - 'body' - 'photo' end$a$,
      $a$to_jsonb(g) - 'body' - 'photo'$a$)
  ) v(f, a, b) loop
    select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.f;
    n := replace(d, r.a, r.b);
    if n = d then raise exception '合わない所: % %', r.f, r.a; end if;
    execute n;
  end loop;
  alter policy r on public.pages using (admin_can(diary_id) or (is_member(diary_id) and (author = (select auth.uid()) or deliver_at <= now())));
  alter table public.diaries drop constraint diaries_mode_check, add constraint diaries_mode_check check (mode in ('pair', 'group', 'random'));

  -- 1・3：もう呼ばれない関数と、からの表を消す
  drop function public.set_place(uuid, text, double precision, double precision, boolean), public.clear_place(uuid),
    public.enter_place(uuid, double precision, double precision), public.place_ok_txt(text), public.place_ok(uuid),
    public.follow_user(uuid, boolean), public.my_follows(), public.follow_state(uuid), public.report_bio(uuid, text);
  drop table public.place_presence, public.diary_places;

  -- 残した関数に、消したものの名前が残っていないかを確かめる
  select string_agg(p.proname, ' ') into d from pg_proc p where p.pronamespace in ('public'::regnamespace, 'duari_in'::regnamespace)
    and p.prosrc ~ 'place_ok|diary_places|place_presence|solo|report_bio|my_follows|follow_state|follow_user';
  if d is not null then raise exception 'まだ使っている関数: %', d; end if;
end $x$;
