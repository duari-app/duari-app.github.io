-- ===== 通報と対応の記録を1年で消す（プライバシーポリシー第8条。消しはじめるのは2027-01-03から）=====
-- 1日1回の片づけ（_tidy）に足す。まだ対応していない通報と、続いている利用停止は残す。お知らせも一緒に出すので、画面（規約とポリシー）を公開してから流す。
do $go$
declare d text; a text;
begin
  d := pg_get_functiondef('public._tidy()'::regprocedure);
  a := 'delete from push_daily_k where day < current_date - 7;';
  if position('delete from hidden_pages' in d) > 0 then raise exception 'もう入っています'; end if;
  if length(d) - length(replace(d, a, '')) <> length(a) then raise exception '合わない所があります（1）'; end if;
  execute replace(d, a, a || $x$
  if now() >= timestamptz '2027-01-03 00:00+09' then
    delete from reports where handled and at < now() - interval '1 year';
    delete from hidden_pages where at < now() - interval '1 year';
    delete from admin_log where at < now() - interval '1 year';
    delete from bans where until < now() - interval '1 year';
    delete from ban_mails m where not is_banned(m.user_id);
  end if;$x$);

  d := pg_get_functiondef('public.admin_toggle_hidden(uuid,int)'::regprocedure);
  a := 'select * into h from hidden_pages where page_id = pg.id;';
  if length(d) - length(replace(d, a, '')) <> length(a) then raise exception '合わない所があります（2）'; end if;
  execute replace(d, a, a || $x$
    if not found then raise exception '1年を過ぎて消えたので、元に戻せません'; end if;$x$);
end $go$;
insert into announcements(key, title, body) values ('2027-01-03-keep', '1月3日から、規約とポリシーが変わります',
  '1月3日から、利用規約とプライバシーポリシーの一部が変わります。18歳以上の人は、設定でアカウントを公開にできます。公開にすると、友だちの友だちにも、手紙の文とプロフィールが見えます。はじめは全員が非公開です。通報の記録と管理人の対応の記録は、1年で消します。写真の保存先の説明も、実際に合わせて書き直しました。アカウントの公開と、手紙が21時にひらくことは、画面で同意した人には同意した時から始まります。くわしくは、設定の「このアプリについて」から読めます。');
select '入りました' as "結果";
