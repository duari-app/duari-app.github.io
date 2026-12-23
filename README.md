# Duari（交換日記）

1日1ページ。相手が書くまで、次は開けない交換日記。

- 画面：GitHub Pages（このリポジトリの `index.html` / `app.js`）
- データ・ログイン・写真：Supabase（`supabase/schema.sql`）

## はじめの準備（1回だけ）

### 1. Supabase
1. https://supabase.com で「Start your project」→ GitHub でログイン
2. 「New project」：名前 `duari`、Region は `Northeast Asia (Tokyo)`、Database Password は自動で作られたものを控えておく
3. 左のメニュー「SQL Editor」→ `supabase/schema.sql` の中身を全部貼って「Run」
4. 左のメニュー「Authentication」→「Sign In / Providers」→「Allow anonymous sign-ins」をオン →「Save changes」（アカウントをつくるときの確認メールの流れで使う。匿名のままでは何も使えない）
5. 「Project Settings」→「API Keys」：Project URL と Publishable key（または anon public key）を `config.js` に入れる

### 2. GitHub Pages
1. リポジトリの「Settings」→「Pages」
2. 「Source」を `Deploy from a branch`、Branch を `main` / `/(root)` にして「Save」
3. 数分で `https://<ユーザー名>.github.io/duari/` が開けるようになる

### 3. 管理人になる
アプリを開いてペンネームを決めたら、右上のプロフィール →「わたしが管理人になる」。最初に押した1人だけが管理人になれます。
2人目からは、管理人が管理人画面の「管理人」で「管理人の招待の合言葉」（1回だけ・24時間）をつくって渡し、もらった人がプロフィール右上の歯車→「アカウント」のいちばん下の「管理人の招待の合言葉を入れる」に入れると管理人になります。権限は同じで、最初の管理人は外せません。

## しくみのメモ
- ログイン：はじめにメール＋パスワードのアカウントをつくるか、ログインするまで使えない（2026-12-20）。つくるときは、押した時点で一時的に匿名ログインし、メールの6けたの数字（email_change）で確かめてからパスワードを決める。匿名のままのユーザーは、REST・関数（pre-request の check_request）・各表とStorage（restrictive policy duari_require_account）のどれも使えない。前から匿名で使っていた人は、アカウントをつくると同じidのまま記録が引き継がれる。
- 書き込みはすべて Supabase 側の関数（`write_page` など）を通す。番・1日1回・1か月の区切り・配達時間・場所の判定はサーバーで確かめる。
- 読み取りは RLS（行ごとの決まり）で、自分のノートだけ。配達中（8時間後）の日記は、届くまで相手からは見えない。
- 写真は Storage の `photos`（非公開）。アイコンは `avatars/{自分のid}/`、日記の写真は `pages/{ノートのid}/{自分のid}/`。知らない人モードだけの相手には、アイコン写真を見せない。
- 一度見た写真は `sw.js` が端末に残し（400枚まで）、次からは通信しない。ログアウトで消える。
- 通知：5分ごとに pg_cron が `_push_enqueue()` で送る分を `push_queue` に入れ、Edge Function `push` が少しずつ取り出して送る。
- 場所に置く日記：ノートの場所は `diary_places`（公開範囲 `visibility` は今は `members` のみ）。近くにいると確かめた記録は `place_presence`（30分有効）。ブラウザの位置情報は ごまかせるので、厳密な判定ではない。

## 作り直しのとき
`supabase/schema.sql` は何度実行しても大丈夫なように書いてあります。テーブルの形を変えたときは、変更分を SQL Editor で実行します。
