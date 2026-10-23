# Supabase接続手順

アプリ側にはSupabase Auth、学習データ保存、公開ルームの在室同期を実装しています。実際の接続には、利用者のSupabaseプロジェクトとGoogle OAuth設定が必要です。

## 1. プロジェクトとデータベース

1. Supabaseでプロジェクトを作成します。
2. Supabase DashboardのSQL Editorで、`supabase/migrations/` 内のSQLをファイル名順にすべて実行します。最新は [`20261023000000_avatar_semilong_hair.sql`](../supabase/migrations/20261023000000_avatar_semilong_hair.sql) です。
3. migrationはプロフィール、本人専用の学習ログとペット状態、学習ポイントの台帳と装飾品、4席の公開ルーム、公開設定、検証付き座席予約、招待ルーム、ルーム単位のRealtime権限、通報・ブロック機能を作成します。

学習ログは本人だけが読めます。在室情報は同じ公開ルームの参加者に限って共有し、学習本文はRealtimeへ送信しません。公開ルームへの参加、座席の重複防止、在室情報の更新時刻はDB関数で検証・管理します。

## 2. Googleログイン

1. Google Cloud ConsoleでOAuthクライアントを作り、SupabaseのAuthentication → Providers → Googleに設定します。Google側の承認済みリダイレクトURIにはSupabase Dashboardに表示される `https://<project-ref>.supabase.co/auth/v1/callback` を登録します。
2. Supabase Authentication → URL ConfigurationでSite URLを `http://localhost:3000` にし、Redirect URLsに `http://localhost:3000/auth/callback` を追加します。
3. 本番環境を使うときは、本番ドメインのコールバックURLも追加します。

Google OAuthのクライアントシークレットはSupabase Dashboardにだけ設定し、リポジトリやブラウザに置かないでください。

## 3. 環境変数

SupabaseのProject URLとPublishable keyをProject Settings → API Keysから確認し、プロジェクト直下に `.env.local` を作成します。

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SERVICE_ROLE_KEY=your-server-only-secret-key
```

Publishable keyはブラウザに配布される公開用キーです。`SUPABASE_SERVICE_ROLE_KEY` はサーバー側のアカウント削除APIだけが使うSecret keyまたは旧service_role keyです。`NEXT_PUBLIC_` を付けず、ブラウザコードへ渡さないでください。アカウント削除を有効にするときだけ `.env.local` とホスティング環境に設定します。`.env.local` はGit管理対象外です。
`NEXT_PUBLIC_` で始まる値はNext.jsのビルド時にクライアントコードへ反映されるため、本番ビルドを行う前にホスティング環境にも設定してください。

## 4. 起動と確認

```sh
npm run dev
```

`http://localhost:3000/login` からGoogleログインし、学習記録を作成・再読み込みして保存を確認します。別のログインユーザーを公開ルームに参加させ、参加者表示と席の重複防止を確認します。

Supabaseの環境変数が無い場合は、これまで通りローカルデモが起動します。変数を設定すると、ログインしていない利用者はログイン画面へ移動します。

## 接続範囲

- **接続コードあり：** Google OAuthのPKCE callback、Cookie session refresh、本人専用の学習ログ／ペット状態の保存・削除、公開ルームの参加・座席予約・Presence、認証済みアカウントのサーバー側削除API。
- **公開設定：** 表示名、在室状態、教科と学習内容タグの共有範囲をプロフィールに保存します。在室をオフにすると公開ルームへ参加せず、学習内容タグをオフにすると参加者には非公開表示になります。
- **Supabaseプロジェクト設定後に実動作確認：** OAuth provider、RLS migration、RealtimeのPresence policies。
- **コード実装済み・環境設定と実動作確認が必要：** 招待ルーム、通報・ブロック、管理者向け通報確認、アカウント削除API。公開運用前にmigration適用、サーバー専用キー・管理者ID設定、認証済みテストアカウントでの確認が必要です。
- **未接続：** ネイティブアプリ認証と外部AI API。AIペットは現在デモ応答です。
- **学習ポイントと装飾品：** 1分の学習記録につき1ポイントを付与します。重複付与を防ぐ台帳を使い、残高変更と購入をDB関数で処理します。装着中の見た目は同室の参加者へRealtimeで共有されます。利用前に最新migrationを適用してください。

SupabaseのSSR clientは公式の[`@supabase/ssr`手順](https://supabase.com/docs/guides/auth/server-side/creating-a-client)に沿ってCookie sessionを使います。公開データはRLSで保護し、Secret keyをクライアント側で使いません。

## Additional public-release setup

Apply migrations in filename order through `20261023000000_avatar_semilong_hair.sql`. The invite-room migration adds invite room creation and joining, 4-person capacity, 7-day invite codes, room-scoped Realtime presence policies, and report/block support for invite rooms. The seat-cleanup migration clears expired participant rows when a user changes seats, so abandoned seats can be reused. The study-log-feedback migration stores the pet's feedback with each study log. The reward migrations add the wallet, cosmetic state, an owner-readable transaction history, and database functions for idempotent study rewards and atomic purchases. The avatar migrations add saved appearance choices and validate hair, face, clothing, and accessory options. The latest hair migration preserves users' previous long style as semi-long and enables the new long style. Only a digest of each invite code is stored. The code is shown once when created, so share it privately.

The participant report body is not readable by authenticated clients. The moderator API requires the server-only `SUPABASE_SERVICE_ROLE_KEY` and `MODERATOR_USER_IDS` (comma-separated Supabase Auth UUIDs). The moderator page is at `/admin/reports`.

Before launch, verify invite creation, joining, expiry, occupied seats, report submission and status updates, block/unblock behavior, account deletion, and privacy settings using authenticated test accounts. Do not put the service key in a `NEXT_PUBLIC_` variable.
# 週間目標の保存

ホームの週間目標をログインユーザーごとに保存するには、Supabase SQL Editorで次のmigrationを実行してください。

`supabase/migrations/20261024000000_weekly_study_goals.sql`

`study_preferences` は本人の行だけ読み書きできるRLSを有効にしています。migrationを適用するまでは、選んだ目標はブラウザーのユーザー別ローカル保存に残り、クラウド保存ができないことを画面で案内します。
# まめの種類をクラウド保存するには、`supabase/migrations/20261025000000_pet_species.sql` をSQL Editorで実行してください。
