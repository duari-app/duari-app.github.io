# Duari（交換日記）

友だちや恋人と、順番に書く交換日記アプリ。

- アプリ：https://app.duari.workers.dev/
- 前のアドレス https://duari-app.github.io/ は、新しいアドレスへの案内だけを出す（`config.js` の `movedTo`）

## 置き場所

| もの | 場所 |
|---|---|
| 画面 | Cloudflare Workers（このリポジトリの `main` に入ると、約1分で公開される） |
| データ・ログイン・前の写真 | Supabase（東京） |
| 新しい写真 | Cloudflare D1（`worker/index.js` が出し入れする） |
| 通知 | Supabase の Edge Function `push`（`supabase/functions/push`） |

画面は、組み立ての作業なしで、そのまま配る。

## ファイル

| 場所 | 中身 |
|---|---|
| `index.html` | アプリの入口。起動画面の輪だけは、すぐ動くように中に書いてある |
| `css/app.css` | アプリの見た目 |
| `js/` | アプリの動き（下の表） |
| `img/` | アプリの中で使う絵 |
| `story.html` | 物語「ある1日」 |
| `snd/` | 物語の音（本物の録音）。もとの音と使ってよい条件は `snd/SOURCES.md` |
| `guide.html`・`guide/` | 説明書と、その図 |
| `terms.html`・`privacy.html`・`legal.css` | 利用規約とプライバシーポリシー |
| `legal/` | 規約とポリシーの前の版。**消さない** |
| `_headers` | Cloudflare が画面のファイルに付ける決まり（ほかのサイトに埋めこませない） |
| `config.js` | つなぎ先など。秘密の値は入れない |
| `sw.js` | 通知を受け取る・見た写真と、アプリの決まった絵や部品を端末に残す |
| `vendor/` | ほかの人が作った部品 |
| `app/` | iPhoneアプリ版の入れ物。画面は同じファイルを `app/build.mjs` が集めて使う。下のタブと上の丸いボタンは、Apple純正のガラス（`app/DuariTabs.swift`、`js/ui.js` の natTabs。ページを移ると残るので、片づける行を `app/build.mjs` が全ページに入れる） |
| `worker/`・`wrangler.jsonc` | Cloudflare の設定と、写真の出し入れ・場所の検索（`/geo`）・山の高さ（`/dem/`） |
| `worker/seat.js` | テスト係（test1〜test7・zagros）の入口（下の「テスト係の入口」） |
| `supabase/schema.sql` | データベースの設計書（本番と同じ内容） |
| `supabase/history/` | 本番に流した SQL の記録 |
| `tools/` | 公開のときに使う道具 |

### js/（`index.html` に書いた順に読みこむ）

どのファイルも同じ場所で動き、ほかのファイルの関数をそのまま呼べる。`import` は使わない（3D のファイルだけは、使うときに読みこむ）。

| ファイル | 中身 |
|---|---|
| `base.js` | どの画面でも使う小さな道具と、通報の入口 |
| `server.js` | サーバーとのやりとり |
| `motion.js` | 画面の切りかえの動き |
| `ui.js` | 下のタブ・下から出るシート・確認の小窓 |
| `signup.js` | 登録・ログイン・同意・はじめての流れ |
| `photo.js` | 写真を選ぶ・小さくする・見る |
| `letterfx.js`・`letter.js` | 封ろうなどの動き／手紙 |
| `shelf.js`・`note.js` | ノートの一覧／ノートを読む・書く |
| `wheel.js` | ノートの下の日にちのホイールと、続きのページがある紙のかど |
| `map.js` | みんなの日記と地図 |
| `city.js` | 場所をひらいたときの、その場所の街の絵（3D で描いて、1枚の絵にする） |
| `profile.js`・`settings.js` | プロフィールと友だち／設定 |
| `fx.js`・`fx3d.js`・`fxnote.js`・`fxflip.js` | 手紙に封をする・ひらく、ノートを届ける、届いたページまでめくれるときの 3D |
| `admin.js` | 管理人の画面 |
| `app.js` | はじまり。どの画面を出すかを決める。**いちばん最後** |
| `tiny.js` | 小さな動きの仕上げ |
| `story.js`・`story-sprites.js` | 物語（`story.html` だけで使う） |

## 公開のしかた

1. 直す
2. `node tools/release.mjs`（読みこむファイルの `?v=` を上げる。忘れると、開いたままの端末に届かない）
3. `main` に入れる

形をそろえるには `npx prettier --write "js/*.js" css/app.css`。

## アプリ版を Apple に送るとき

GitHub の「Actions」→「Send to TestFlight」→「Run workflow」。GitHub の Mac が組み立てて、署名して送る（`app/archive.sh`・`app/apple.mjs`）。

合い鍵は「Settings」→「Secrets and variables」→「Actions」の Repository secrets に入れる：`ASC_KEY`（App Store Connect の API キー、.p8 の中身。役割は Admin）・`ASC_KEY_ID`・`ASC_ISSUER_ID`。（Environments の Secrets は、無料プランの非公開リポジトリでは使えない。）

## テスト係の入口

- `https://duari-test1.pages.dev/` 〜 `https://duari-test7.pages.dev/` と、まとめ役の `https://duari-zagros.pages.dev/`。保存したログインはサイトごとに1つしか残らないため、1人に1つのサイトを分けている（`〜.duari.workers.dev` は全部で1つのサイトと数えられるので使えない）。
- 中身とデータは本番と同じ（本番の `app` にそのまま渡す）。その名前のアカウントだけがログインできる。確かめているのは画面（`js/base.js` の `SEAT`）で、サーバーの権限はふつうの利用者と同じ。
- 招待リンクは本番のアドレスで作られる。受け取った招待をひらくときは、リンクの `#` から後ろを自分の入口につける（例：`https://duari-test1.pages.dev/#d-ABC234`）。
- 置くのは `tools/seats.mjs`。`main` の公開のときに動き、`worker/seat.js` が変わったときだけ置き直す。公開に使う Cloudflare の API トークンに「Cloudflare Pages：編集」の権限が要る。

## データベースを直すとき

1. 変える分だけの SQL を `supabase/日付-名前.sql` に作る
2. Supabase の「SQL Editor」に貼って Run
3. `supabase/schema.sql` も同じ形に直し、流した SQL は `supabase/history/` に移す

`schema.sql` は、空のデータベースに1回だけ流して作るためのもの。本番には流さない（流しても、先頭で止まる）。

## 新しい Supabase に作り直すとき

1. 「Database」→「Extensions」で `pg_cron` と `pg_net` をオンにする
2. 「SQL Editor」で `supabase/schema.sql`、続けて `supabase/pois_jp.sql`（駅と名所）を流す
3. 「Authentication」→「Sign In / Providers」で「Allow anonymous sign-ins」をオンにする（登録の途中だけで使う。匿名のままでは何も使えない）
4. Project URL と Publishable key を `config.js` に入れる
5. `schema.sql` のいちばん下にまとめた、秘密の値を入れる

## しくみ

- **はじめての流れ**：物語 → 輪を長押し → 登録 → ペンネームとID → 使い方 → 友だちをさそう。さそうリンクから来た人は、登録して友だちになってから物語を見る。
- **登録**：年と同意 → メール → 届いた6けたの数字 → パスワード。メールを入れた時点で一時的に匿名でログインし、数字で確かめて本物のアカウントにする。管理人画面で、新しい登録を止められる。
- **ログイン**：メールアドレスとパスワード。忘れた人とまだ決めていない人は、メールの数字で確かめてから、その場で新しいパスワードを決める（数字だけでは入れない）。設定の「アカウント」で、パスワード（前のパスワード → 新しいパスワード）とメールアドレスを変えられる。
- **書きこみ**：すべてデータベースの関数を通す。番・1日1回・1か月の区切り・場所・使えない言葉は、サーバーで確かめる。
- **読みとり**：表ごとの決まり（RLS）で、自分が見てよいものだけ。
- **管理人**：読めるのは、通報された分だけ。2人目からは、管理人画面で作る「管理人の招待の合言葉」で増やす。
- **写真**：だれでも見られる場所には置かない。サーバーが、見てよい人にだけ期限つきのアドレスを出す。一度見た写真は `sw.js` が端末に400枚まで残し、ログアウトで消す。
- **通知**：5分ごとに `_push_enqueue()` が送る分を集め、Edge Function `push` が送る。ウェブ版は Web Push、アプリ版は Apple の通知（APNs）で、届け先のアドレスで分ける。APNs の合い鍵は、Edge Function の Secrets（`APNS_KEY`・`APNS_KEY_ID`・`APNS_TEAM_ID`）に入れる。
- **毎日の片づけ**：日本時間 3:17 に `_tidy()` が、古くなった記録と、どこにも使われていない写真を消す。
