-- ===== 友だちの友だちの手紙に出る「◯◯の友だち」を、◯◯さんも公開のときだけにする =====
-- 非公開の人の名前が出ると、その人がだれと友だちかが伝わってしまうため。画面と、どちらを先に入れてもよい。
do $go$
declare d text := pg_get_functiondef('public.open_letters(text)'::regprocedure);
  a text := 'min(q.name) n from follows'; b text := 'min(q.name) filter (where _is_open(q.id)) n from follows';
begin
  if position(b in d) > 0 then raise exception 'もう入っています'; end if;
  if length(d) - length(replace(d, a, '')) <> length(a) then raise exception '合わない所があります'; end if;
  execute replace(d, a, b);
end $go$;
select '入りました' as "結果";
