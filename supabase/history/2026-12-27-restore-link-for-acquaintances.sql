-- ===== 102番：12/25の決まりに戻す（ユーザー「1でいいよ」＝元に戻す）=====
-- IDで探す・リクエストは今までどおり大人と18歳未満を分ける。友だちリンク・ノートの合言葉・招待は、知り合いどうしの道として残す。
-- 夜通し点検の直しのうち、ほかの部分（招待の期限、理由を返すときの片づけ、入ったときの知らせなど）はそのまま。
do $$
declare f text; d text; n int;
begin
  foreach f in array array['public.friend_link_accept(text)', 'public.join_diary(text)', 'public.invite_to_diary(uuid,uuid)', 'public.answer_diary_invite(uuid,boolean)'] loop
    d := pg_get_functiondef(f::regprocedure);
    n := length(d);
    d := replace(d, E'  if duari_in.apart(me, o) then raise exception ''このリンクは使えません''; end if;\n', '');
    d := replace(d, E'\n     or _mixed_note(d.id, me)', '');
    d := replace(d, E'\n     or _mixed_note(d.id, p_user)', '');
    if length(d) = n then raise exception '% が見つかった形と違います', f; end if;
    execute d;
  end loop;
end $$;
drop function public._mixed_note(uuid, uuid);
