-- ===== 点検47（12・14・16番の残り）（2026-12-24 ユーザー「全部」）=====
-- 14 利用停止中かどうかを、ほかの人が調べられないようにする（画面からは使っておらず、中の関数は持ち主の権限で動くので影響なし）
revoke execute on function public.is_banned(uuid) from public, anon, authenticated;
-- 16 関数の検索先を固定する
alter function public._dist_m(double precision, double precision, double precision, double precision) set search_path = public;
alter function public._gen_code() set search_path = public;
alter function public._lm_norm(text) set search_path = public;
alter function public._me() set search_path = public;
alter function public._month_end(date) set search_path = public;
alter function public._today(public.diaries, integer) set search_path = public;
-- 16 参照に索引を足す
create index if not exists diaries_next_id_idx on public.diaries(next_id);
create index if not exists diaries_prev_id_idx on public.diaries(prev_id);
create index if not exists exchange_asks_diary_idx on public.exchange_asks(diary_id);
create index if not exists exchange_asks_note_idx on public.exchange_asks(note_id);
create index if not exists friend_declines_target_idx on public.friend_declines(target);
create index if not exists friend_events_to_idx on public.friend_events(to_user);
create index if not exists lm_favs_landmark_idx on public.lm_favs(landmark_id);
create index if not exists reports_diary_idx on public.reports(diary_id);
-- 16 見られる範囲の決まりで、ログインの確認を1回だけにする（中身は同じ）
alter policy r on public.admins using (user_id = (select auth.uid()));
alter policy r on public.profiles using ((id = (select auth.uid())) OR is_admin());
alter policy r on public.pages using (admin_can(diary_id) OR (is_member(diary_id) AND place_ok(diary_id) AND ((author = (select auth.uid())) OR (deliver_at <= now()))));
alter policy r on public.blocks using ((blocker = (select auth.uid())) OR is_admin());
alter policy r on public.reports using ((reporter = (select auth.uid())) OR is_admin());
alter policy r on public.notices using ((user_id = (select auth.uid())) OR is_admin());
alter policy r on public.bans using ((user_id = (select auth.uid())) OR is_admin());
alter policy r on public.app_members using ((user_id = (select auth.uid())) OR is_admin());
alter policy r on public.place_presence using ((user_id = (select auth.uid())) OR is_admin());
alter policy r on public.landmark_notes using (is_admin() OR (author = (select auth.uid())) OR (is_approved() AND (NOT hidden) AND (EXISTS ( SELECT 1 FROM landmark_presence lp WHERE ((lp.landmark_id = landmark_notes.landmark_id) AND (lp.user_id = (select auth.uid())) AND (lp.until > now())))) AND (NOT (EXISTS ( SELECT 1 FROM blocks b WHERE ((b.blocker = (select auth.uid())) AND (b.blocked = landmark_notes.author)))))));
alter policy r on public.landmark_presence using (user_id = (select auth.uid()));
alter policy r on public.announcements using ((select auth.uid()) IS NOT NULL);
alter policy lm_favs_own on public.lm_favs using (user_id = (select auth.uid()));
