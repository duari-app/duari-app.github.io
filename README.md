# Duari（交換日記）

1日1ページ。相手が書くまで、次は開けない交換日記。

- 画面：GitHub Pages（このリポジトリの `index.html` / `app.js`）
- データ・ログイン・写真：Supabase（`supabase/schema.sql`）

## はじめの準備（1回だけ）

### 1. Supabase
1. https://supabase.com で「Start your project」→ GitHub でログイン
2. 「New project」：名前 `duari`、Region は `Northeast Asia (Tokyo)`、Database Password は自動で作られたものを控えておく
3. 左のメニュー「SQL Editor」→ `supabase/schema.sql` の中身を全部貼って「Run」
4. 左のメニュー「Authentication」→「Sign In / Providers」→「Allow anonymous sign-ins」をオン →「Save changes」
5. 「Project Settings」→「API Keys」：Project URL と Publishable key（または anon public key）を `config.js` に入れる

### 2. GitHub Pages
1. リポジトリの「Settings」→「Pages」
2. 「Source」を `Deploy from a branch`、Branch を `main` / `/(root)` にして「Save」
3. 数分で `https://<ユーザー名>.github.io/duari/` が開けるようになる

### 3. 管理人になる
アプリを開いてペンネームを決めたら、右上のプロフィール →「わたしが管理人になる」。最初に押した1人だけが管理人になれます。

## しくみのメモ
- ログイン：はじめて開いたときに自動で「匿名ログイン」。メールを登録すると、ほかの端末でも同じノートを開ける（メール送信は Supabase の無料の送信機能を使うので、送れる相手と回数に制限がある。本格的に使うときは「Authentication → Emails → SMTP Settings」で送信サービスを設定する）。
- 書き込みはすべて Supabase 側の関数（`write_page` など）を通す。番・1日1回・1か月の区切り・配達時間・場所の判定はサーバーで確かめる。
- 読み取りは RLS（行ごとの決まり）で、自分のノートだけ。配達中（8時間後）の日記は、届くまで相手からは見えない。
- 写真は Storage の `photos`（非公開）。アイコンは `avatars/{自分のid}/`、日記の写真は `pages/{ノートのid}/{自分のid}/`。知らない人モードだけの相手には、アイコン写真を見せない。
- 場所に置く日記：ノートの場所は `diary_places`（公開範囲 `visibility` は今は `members` のみ）。近くにいると確かめた記録は `place_presence`（30分有効）。ブラウザの位置情報は ごまかせるので、厳密な判定ではない。

## 作り直しのとき
`supabase/schema.sql` は何度実行しても大丈夫なように書いてあります。テーブルの形を変えたときは、変更分を SQL Editor で実行します。
