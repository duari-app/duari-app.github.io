-- ===== みんなの日記の、200m以内という制限を戻す =====
-- 2026-12-27-kyori-nashi.sql で足した3千万を引く。遠くからひらいていた人も、すぐ読めなくなる（近くの人は、もう一度ひらく）。何度流してもよい。
begin;
alter table public.landmarks alter column radius_m set default 200;
delete from public.landmark_presence where landmark_id in (select id from public.landmarks where radius_m >= 30000000);
update public.landmarks set radius_m = radius_m - 30000000 where radius_m >= 30000000;
commit;
select count(*) as "場所の数", count(*) filter (where radius_m < 30000000) as "近くの人だけに戻った数" from public.landmarks;
