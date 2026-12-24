-- Duari 法律まわりの直し 3/3：使えない言葉の一覧。止めるだけで、内容は残さず、だれにも知らせない（2026-12-24 ユーザー決定）
create or replace function public._ng(p text) returns boolean
language sql immutable set search_path to 'public' as $f$
  select regexp_replace(lower(normalize(coalesce(p, ''), NFKC)), '[\s・.。、,_*○◯/|-]', '', 'g') ~
    '(?<!必)死ね(?![なるばど])|殺すぞ|殺してやる|自殺しろ|首吊れ|援交|援助交際|パパ活|ママ活|裏垢|セフレ|児童ポルノ|児ポ|レイプ|(?<!だ)まんこ|(?<!ぱ)ちんこ(?!ま)|セックス|オナニー|(裸|下着|えっち|エッチ)な?の?(写真|画像|動画|自撮り)を?(送|見せ|ちょうだい|くれ|売)|(大麻|覚醒剤|コカイン)を?(売|買)|killyourself|fuckyou'
$f$;
