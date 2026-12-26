-- 写真の箱を1つから10個に（2026-12-26 ユーザー決定）。Cloudflare に箱が10個できたのを確かめてから流す
alter table public._photo_cfg alter column boxes set default 10;
update public._photo_cfg set boxes = 10;
