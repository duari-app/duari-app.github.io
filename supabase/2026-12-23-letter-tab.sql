-- お知らせ：ホームが「手紙」になり、「書く」タブがなくなった（2026-12-23）。画面の公開のあとに入れる
insert into announcements(key,title,body,at,pushed) values ('2026-12-23-letter-tab','「ホーム」が「手紙」になりました','下の「書く」はなくなりました。今日のデイリーレターは、「手紙」にある自分の便せんを押して書きます。',now(),false) on conflict (key) do nothing;
