# Supabase接続手順

アプリ側にはSupabase Auth、学習データ保存、公開ルームの在室同期を実装しています。実際の接続には、利用者のSupabaseプロジェクトとGoogle OAuth設定が必要です。

## 1. プロジェクトとデータベース

1. Supabaseでプロジェクトを作成します。
2. Supabase DashboardのSQL Editorで、[`supabase/migrations/20261016000000_initial_schema.sql`](../supabase/migrations/20261016000000_initial_schema.sql) の内容を実行します。
3. migrationはプロフィール、本人専用の学習ログとペット状態、4席の公開ルームと座席予約、Realtime Presence用のRLSを作成します。

学習ログは本人だけが読めます。在室情報は同じ公開ルームの参加者に限って共有し、学習本文はRealtimeへ送信しません。公開ルームへの参加と座席の重複防止はDB関数で処理します。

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
```

Publishable keyはブラウザに配布される公開用キーです。Secret keyや旧service_role keyは設定しないでください。`.env.local` はGit管理対象外です。
`NEXT_PUBLIC_` で始まる値はNext.jsのビルド時にクライアントコードへ反映されるため、本番ビルドを行う前にホスティング環境にも設定してください。

## 4. 起動と確認

```sh
npm run dev
```

`http://localhost:3000/login` からGoogleログインし、学習記録を作成・再読み込みして保存を確認します。別のログインユーザーを公開ルームに参加させ、参加者表示と席の重複防止を確認します。

Supabaseの環境変数が無い場合は、これまで通りローカルデモが起動します。変数を設定すると、ログインしていない利用者はログイン画面へ移動します。

## 接続範囲

- **接続コードあり：** Google OAuthのPKCE callback、Cookie session refresh、本人専用の学習ログ／ペット状態の保存・削除、公開ルームの参加・座席予約・Presence。
- **Supabaseプロジェクト設定後に実動作確認：** OAuth provider、RLS migration、RealtimeのPresence policies。
- **未接続：** 招待ルームの発行・参加、通報とブロック、アカウント削除、ネイティブアプリ認証。現在の招待ルームUIはデモです。

SupabaseのSSR clientは公式の[`@supabase/ssr`手順](https://supabase.com/docs/guides/auth/server-side/creating-a-client)に沿ってCookie sessionを使います。公開データはRLSで保護し、Secret keyをクライアント側で使いません。
