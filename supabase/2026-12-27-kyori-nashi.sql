-- ===== みんなの日記の、200m以内という制限をなくす =====
-- 場所の半径に3千万m（地球の半周より大きい数）を足す。関数は変えない。元の半径は、引けば戻る。
-- 規約とポリシーの改定の施行日より前に流さない。画面（js/map.js の lmFree）を先に公開してから流す。何度流してもよい。
-- 戻すときは 2026-12-27-kyori-modosu.sql
begin;
alter table public.landmarks alter column radius_m set default 30000200;
update public.landmarks set radius_m = radius_m + 30000000 where radius_m < 30000000;
commit;
select count(*) as "場所の数", count(*) filter (where radius_m >= 30000000) as "制限なしになった数" from public.landmarks;
