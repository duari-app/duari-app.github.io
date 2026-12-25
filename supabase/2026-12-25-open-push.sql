-- ===== 友だちが誰も書いていない日の、20時の通知の文を直す =====
do $do$
declare d text := pg_get_functiondef('public._push_collect()'::regprocedure); a text := 'else ''開封の時間です。デイリーレターがひらきました'' end';
begin
  if position(a in d) = 0 then raise exception '合わない所があります'; end if;
  execute replace(d, a, 'else ''開封の時間です。あなたの手紙がひらきました'' end');
end $do$;
select '入りました' as "結果";
