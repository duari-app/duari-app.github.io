-- ===== 12/29 セキュリティ点検の4周目（155〜158）=====
-- 今ある関数の、直す所だけを書きかえる。合わない所があれば、何も変えずに止まる。2回流しても同じ
do $do$
declare r record; s text;
  hid text := $$'[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\U000E0000-\U000E007F]'$$;
begin
  for r in select * from (values
    -- 155：アカウントを消したあとも、ほかの端末に残ったログインで1時間ほど、消したはずの行に名前・写真・国を書きこめた
    ('_me()', $$  return auth.uid();$$, $$  if not exists(select 1 from auth.users where id = auth.uid()) then raise exception 'ログインしていません'; end if;
  return auth.uid();$$),
    ('_me()', $$ STABLE
 SET$$, $$ STABLE SECURITY DEFINER
 SET$$),
    ('touch_profile(text,text)', $$where id = auth.uid() and$$, $$where id = _me() and$$),
    -- 156：ノートのブロックで、自分をブロックできた（自分のノートが使えなくなる）
    ('block_user(uuid,uuid)', $$  insert into blocks(blocker, blocked)$$, $$  if p_user is null or p_user = me then raise exception 'ブロックできません'; end if;
  insert into blocks(blocker, blocked)$$),
    -- 157：ブロックの相手が、みんなの日記の前の書きこみにリアクションできた
    ('react_lm(uuid,text)', $$  if n.author = me then raise$$, $$  if p_kind is not null and duari_in.lm_blocked(n.author) then raise exception 'その日記は見つかりませんでした'; end if;
  if n.author = me then raise$$),
    -- 158：見えない文字をはさむと、連絡先・危ない言葉・「管理人」などの名前の確かめをすりぬけた。「LINE ID」と英字で書いた連絡先も通っていた
    ('_contact(text)', $$normalize(coalesce(p, ''), NFKC)$$, $$normalize(regexp_replace(coalesce(p, ''), $$ || hid || $$, '', 'g'), NFKC)$$),
    ('_contact(text)', $$www\.|line\.me$$, $$www\.|(?<![a-z])lineid|line\.me$$),
    ('_job(text)', $$normalize(coalesce(p, ''), NFKC)$$, $$normalize(regexp_replace(coalesce(p, ''), $$ || hid || $$, '', 'g'), NFKC)$$),
    ('_ng(text)', $$normalize(coalesce(p, ''), NFKC)$$, $$normalize(regexp_replace(coalesce(p, ''), $$ || hid || $$, '', 'g'), NFKC)$$),
    ('_ng2(text)', $$normalize(coalesce(p, ''), NFKC)$$, $$normalize(regexp_replace(coalesce(p, ''), $$ || hid || $$, '', 'g'), NFKC)$$),
    ('_safe_guard()', $$    if c in ('name', 'gname') and me is not null$$, $$    if c in ('name', 'gname', 'title') and v ~ '[\u202A-\u202E\u2066-\u2069]' then raise exception 'この名前は使えません'; end if;
    v := regexp_replace(v, $$ || hid || $$, '', 'g');
    if c in ('name', 'gname', 'title') and v !~ '\S' then raise exception 'この名前は使えません'; end if;
    if c in ('name', 'gname') and me is not null$$)
  ) v(f, a, b) loop
    s := pg_get_functiondef(('public.' || r.f)::regprocedure);
    if position(r.b in s) > 0 and (position(r.a in r.b) > 0 or position(r.a in s) = 0) then continue; end if;
    if position(r.a in s) = 0 then raise exception '合わない所：%', r.f; end if;
    if length(s) - length(replace(s, r.a, '')) > length(r.a) then raise exception '2か所ある：%', r.f; end if;
    execute replace(s, r.a, r.b);
  end loop;
end $do$;

select 'できました' as "結果";
