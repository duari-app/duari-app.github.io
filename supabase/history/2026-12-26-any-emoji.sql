-- ===== リアクションに、全部の種類の絵文字を使えるようにする（手紙とノート）（2026-12-26）=====
-- 先に流してよい（今の画面はそのまま動く）。みんなの日記は、今までの5つのまま。
-- 変わる所だけを入れかえ、合わない所があれば何も変えずに止まる。
do $go$
declare r record; d text; ok boolean;
begin
  if to_regprocedure('duari_in.emoji_ok(text)') is not null then raise exception 'もう入っています'; end if;
  execute $f$
create function duari_in.emoji_ok(t text) returns boolean
language sql immutable set search_path = pg_catalog as $$
  -- 絵文字1つだけ（国旗・数字の絵文字・つなげて1つになる絵文字も）。文字は通さない
  select t in ('heart','good','laugh','wow','sad') or (char_length(t) <= 12 and t ~ ('^(?:[\U0001F1E6-\U0001F1FF]{2}|[0-9#*]\uFE0F?\u20E3|\U0001F3F4[\U000E0061-\U000E007A]{2,6}\U000E007F|'
    || e || '(?:\u200D' || e || ')*)$'))
  from (select '[\u00A9\u00AE\u203C\u2049\u2122\u2139\u2194-\u21AA\u231A-\u23FF\u24C2\u25AA-\u25FE\u2600-\u27BF\u2934\u2935\u2B05-\u2B55\u3030\u303D\u3297\u3299\U0001F004-\U0001F1E5\U0001F200-\U0001F3FA\U0001F400-\U0001FAFF]\uFE0F?[\U0001F3FB-\U0001F3FF]?\uFE0F?' e) x
$$
$f$;
  revoke execute on function duari_in.emoji_ok(text) from public;
  for r in select * from (values
    ('public.react_page(bigint,text)'),
    ('public.daily_react(uuid,text)')
  ) v(f) loop
    d := pg_get_functiondef(r.f::regprocedure);
    if length(d) - length(replace(d, $q$if p_kind not in ('heart','good','laugh','wow','sad') then$q$, '')) <> length($q$if p_kind not in ('heart','good','laugh','wow','sad') then$q$) then
      raise exception '合わない所があります %', r.f; end if;
    execute replace(d, $q$if p_kind not in ('heart','good','laugh','wow','sad') then$q$, 'if not duari_in.emoji_ok(p_kind) then');
  end loop;
  alter table public.page_reactions drop constraint page_reactions_kind_check;
  alter table public.page_reactions add constraint page_reactions_kind_check check (duari_in.emoji_ok(kind));
  select duari_in.emoji_ok('🎉') and duari_in.emoji_ok('heart') and not duari_in.emoji_ok('あ') into ok;
  if ok is not true then raise exception '確かめで合わない所がありました'; end if;
end $go$;
select '入りました 🎉' as "結果";
