# Supabase接続手順

アプリ側にはSupabase Auth、学習データ保存、公開ルームの在室同期を実装しています。実際の接続には、利用者のSupabaseプロジェクトとGoogle OAuth設定が必要です。

## 1. プロジェクトとデータベース

1. Supabaseでプロジェクトを作成します。
2. Supabase DashboardのSQL Editorで、`supabase/migrations/` 内の未適用SQLをファイル名順に実行します。最新は [`20261208000000_sync_study_timers.sql`](../supabase/migrations/20261208000000_sync_study_timers.sql) です。新しいWeb版を公開する前に適用してください。適用済みmigrationを繰り返し実行しないでください。
3. migrationはプロフィール、本人専用の学習ログとペット状態、学習ポイントの台帳と装飾品、4席の公開ルーム、公開設定、検証付き座席予約、招待ルーム、ルーム単位のRealtime権限、通報・ブロック機能を作成します。

学習ログは本人だけが読めます。在室情報は同じ公開ルームの参加者に限って共有し、学習本文はRealtimeへ送信しません。公開ルームへの参加、座席の重複防止、在室情報の更新時刻はDB関数で検証・管理します。

新しいプロフィールの在室共有と学習内容の共有はオフが初期値です。既存プロフィールの保存値を引き継ぎます。

同室チャットと参加者表示の権限更新には、`20261201000003_room_chat.sql` と `20261201000004_secure_room_roster.sql` を適用します。新しいクライアントは、Realtimeでは更新通知だけを送り、チャット本文や参加者の詳細は権限を確認するRPCで読み込みます。チャットは直近24時間の最大50件を表示し、期限を過ぎたデータは送信時に順次削除します。通報時の本文の写しは管理者用の通報記録に保存されます。

### 試用前の学習報酬とタイマーの更新

試用前に [`20261201000007_room_trial_safety.sql`](../supabase/migrations/20261201000007_room_trial_safety.sql) と [`20261201000008_trial_study_limits.sql`](../supabase/migrations/20261201000008_trial_study_limits.sql) を適用します。公開ルームは通報・ブロックを利用できます。チャット、音声通話、同室プロフィールからのフレンド申請は招待ルームに限ります。ルームの定員に応じた席名だけを受け付け、古い無効な着席行を削除します。スリープで在室表示が切れた際は、招待の有効期間中に元の席へ復帰できます。席が埋まっていれば空席を選び直します。

管理者は通報画面から対象アカウントの共有ルーム利用を24時間停止・解除できます。退会や部屋の削除後も通報内容は残り、対応するアカウント・部屋への参照は消えます。ログイン時のサーバータイマーは1回2時間まで、タイマーなしの振り返りは日本時間で1日3件までXPが付きます。4件目以降も振り返りは保存されます。

チャットと参加者表示の更新後、[`20261201000005_trusted_study_rewards.sql`](../supabase/migrations/20261201000005_trusted_study_rewards.sql) と [`20261201000006_server_study_timer.sql`](../supabase/migrations/20261201000006_server_study_timer.sql) を順に適用し、新しいアプリを公開します。AIを使う環境はサーバー専用の `OPENAI_API_KEY` と `SUPABASE_SERVICE_ROLE_KEY` を設定します。AI判定は送信IDと説明・質問・回答等の照合値で紐付け、未使用の判定は24時間以内に1件の振り返りへ保存できます。期限を過ぎた一時データは次回以降の保存時に順次削除されます。

ログイン時の勉強時間はサーバーのタイマーで計測し、休憩を除いた時間からポイントと時間XPを計算します。週間の勉強時間ランキングはこのタイマーの記録を集計します。以前の学習記録は本人の履歴に残り、獲得済みのポイントとXPも引き継ぎます。切り替え前に各自が計測を終了しておくと、端末にだけ開始時刻が残るセッションを避けられます。

### 試用の運営設定

承認済みの運営者名・問い合わせメール・通報担当者の役割を `TRIAL_OPERATOR_NAME`・`TRIAL_CONTACT_EMAIL`・`TRIAL_MODERATOR_ROLES` に設定し、再ビルド後に `/privacy` を確認します。通報を扱うアカウントのSupabase Auth UUIDだけをサーバー専用の `MODERATOR_USER_IDS` に登録します。試用前に担当者と一般参加者の各アカウントで管理画面 `/admin/reports` の権限を確認します。保存期間の設定 `TRIAL_REPORT_RETENTION` は公開用の表示文言です。保存期間を案内する際は、試用運用で実際の削除手順も確定します。

### 自習室の音声通話

同室者へのフレンド申請と音声通話には、`20261201000000_room_friend_requests.sql` から `20261201000002_order_room_voice_signals.sql` までをファイル名順に適用します。音声通話を有効にするWeb環境では、[coturnの共有秘密による認証](https://github.com/coturn/coturn/blob/master/README.turnserver)に対応した中継先の `turn:` または `turns:` URLを `VOICE_TURN_URLS` に、共有秘密を `VOICE_TURN_SECRET` に設定します。どちらもサーバー環境変数に置きます。ブラウザーに渡すのは着席を確認してから発行する期限付き認証情報です。公開前に2利用者でマイクの初期状態、双方向音声、ミュート、退出・ブロック時の切断を確認します。

SQL Editorで `room_voice_allowed(uuid, uuid) does not exist` と `room_voice_send already exists` が出る場合は、送信用関数だけが先に作成されている可能性があります。修正済み [`20261201000001_room_voice.sql`](../supabase/migrations/20261201000001_room_voice.sql) の全体を実行し、続けて [`20261201000002_order_room_voice_signals.sql`](../supabase/migrations/20261201000002_order_room_voice_signals.sql) を実行してください。この2本は既存の音声通話データを保持して再実行できます。その後、同室チャットと参加者表示以降の未適用ファイルを番号順に実行してください。

連続記録のmigrationはWeb版の公開前に適用します。本人の初回取得時に集計開始日を保存し、保存済みの学習ログを使って連続日数とおやすみの葉を集計します。追加の環境変数や定期実行は不要です。アカウント削除時には集計開始日も削除されます。

### 2026-11-19：時間XP・フレンド・競争機能の更新

既存の `20261026000001_reflection_quality.sql` まで適用済みのプロジェクトでは、以下の2本をこの順に実行します。

1. [`20261119000000_time_experience.sql`](../supabase/migrations/20261119000000_time_experience.sql)：既存の内容XP保存を内部関数にし、時間XPと付与日時を同じトランザクションで記録します。休憩を除く保存済み時間5分に1 XP、1記録30 XPまで。過去の記録へ遡及付与せず、再送でも増えません。内部関数をauthenticatedから直接呼ぶ権限は取り消します。
2. [`20261119000001_friends_competition.sql`](../supabase/migrations/20261119000001_friends_competition.sql)：相互承認のフレンド、7日間有効なコード、24時間以内の個別ルーム招待、任意参加の週間順位を追加します。新規テーブルはRLS有効・直接アクセス不可で、本人とフレンド関係・ブロック・同意を検証するRPCからだけ読み書きします。在室共有とランキング参加は初期オフです。

未適用のときは画面へDB更新の案内を表示します。時間XP更新前のクラウド振り返り保存は、付与量の不一致を避けるため保存前に止まり、入力を保持します。先にSQLを適用してから新しいアプリを公開してください。localStorageデモの記録・時間XPはSupabaseなしでも動き、他者とのフレンド機能はログインを案内します。

適用後はテスト用の2アカウントでコード申請→承認→在室共有オン／オフ→招待→空席への入室→ランキング参加／取消→解除・ブロックを確認してください。ひとりの集中室は在室同期の対象外です。時間XPは25分の記録で+5 XP、同じ記録の再保存で+0 XPになることを確認します。学習本文がフレンド向けのRPC結果に含まれないことも確認します。

ランキングは日本時間の月曜0時から日曜までです。勉強時間は休憩を除く記録時間、成長率は今週の獲得XP÷週初めの累計XP（最低100 XP）×100で計算します。表示値が同じ場合は同順位です。自己申告に基づく参考順位で、第三者の学力評価には使いません。新しいXP台帳の付与日時が不明な過去分は今週の成長へ加えません。

今回の環境にはDB更新用の管理接続がないため、SQLの本番適用は未実施です。ローカルPostgres互換DBと固定データのブラウザー検証とは区別してください。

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
- **AI接続：** OpenAI APIのサーバー接続コードを実装済み。`OPENAI_API_KEY` とAI migration適用が必要です。本書末尾の「AIペットの接続」を参照してください。ネイティブアプリ認証は未接続です。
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

## AIペットの接続（2026-10-26）

1. 既存migrationをファイル名順に適用してから、[`20261026000000_ai_reflection.sql`](../supabase/migrations/20261026000000_ai_reflection.sql) の全体をSupabase DashboardのSQL Editorで実行します。会話の保存項目、利用枠、経験値を一度だけ付ける保存関数を追加します。このmigrationにService role keyは不要です。
2. `.env.local` に `OPENAI_API_KEY=発行したキー` と `SUPABASE_SERVICE_ROLE_KEY=サーバー専用キー` を追加します。`NEXT_PUBLIC_` を付けません。公開時はホスティング環境にも設定します。
3. 開発サーバーを再起動し、Googleログイン後、「ふりかえる」で説明 → まめの質問 → 回答 → 最終フィードバック → 保存を試します。回答は省略可能です。
4. 記録を再読み込みし、説明・反応・質問・回答・フィードバックが残ることを確認します。通信失敗後の保存再試行で経験値が二重に増えないことも確認します。

サーバーはOpenAI公式SDKのResponses APIを使い、モデルを `gpt-6-luna`、推論を `none`、`store: false`、出力上限を512トークンに固定しています。モデルの利用権限がない場合はエラーを案内し、自動で別モデルに切り替えません。入力全体（指示・JSON schemaを含む）のUTF-8サイズ上限は12,000バイトです。キーや学習本文をアプリのサーバーログへ出しません。

利用枠は日本時間で1人1日4回、アプリ全体で月1,250回です。質問と回答をそれぞれ1回として数えるため、10人が31日間、毎日2件使う想定は1,240回です。サーバー専用のRPCで枠を確保してからAPIを呼び出します。同時送信、複数のサーバー、再起動でも共通の枠を使います。同じ送信IDは再処理せず、自動再試行・失敗時の返却もしません。

予算計算では1回0.002米ドルを計上し、1,250回で2.50米ドルです。予算用の固定換算1ドル300円と30％の余裕を乗せた見積もりは月975円です。実際の請求は利用量、モデル料金、為替で変わります。このアプリ以外で同じキー／プロジェクトを使った料金は対象外です。料金やモデルを変更する場合は利用枠の計算も見直し、OpenAI側にも予算通知を設定します。

migrationが未適用、APIキー不正、モデル利用不可、上限到達、通信失敗の場合も「AIを使わず保存する」で記録できます。旧DBでは会話用の列を使わず手動記録を保存します。AI会話がある記録は、会話項目を黙って捨てず、保存失敗として入力を残します。

`save_lesson_reflection` は会話保存と経験値更新を一つのDBトランザクションで行います。学習ログごとの付与台帳で再試行時の二重付与を防ぎます。アカウント削除で学習記録と付与台帳を削除し、API利用台帳は利用者IDだけを外して当月の共通枠を維持します。90日超のAPI利用台帳は次回予約時に削除します。

### 確認コマンド

- `npm test`：課金せずにAPIの認証・エラー分岐と、PGliteのPostgresで利用枠・同時送信・重複保存を検証。
- `node --import tsx scripts/check-reflection-connection.mts`：キーを表示せず、モデル情報取得と匿名RPCの権限エラーで接続・migrationの存在を確認。文章生成や枠消費はしません。
- `node scripts/check-reflection-ui.mjs`：ポート9222のEdgeでローカル画面を検証。AI返答は画面確認用の固定データです。未ログインの検証ブラウザを使い、実アカウントの画面では実行しないでください。

2026-10-26の確認結果：設定済みキーによるモデル情報取得は成功。リモートDBのAI migrationは未適用。実アカウントによる有料AI呼び出し・保存・再読み込みは、migration適用とGoogleログイン後に確認が必要です。

## 正確性・具体性による成長への変更

`20261026000000_ai_reflection.sql` の後に、[`20261026000001_reflection_quality.sql`](../supabase/migrations/20261026000001_reflection_quality.sql) の全体をSQL Editorで実行してください。過去のmigrationを編集・再実行する必要はありません。既存の経験値と成長段階は変更しません。

AIの両段階の返答に、`assessment`（accuracy・specificity・accuracyReason・specificityReason）を追加しました。最初の返答では説明、最後の返答では説明と回答を合わせて確認し、回答で訂正した内容を反映します。正確性はモデルの知識と入力からの判断であり、検索や資料照合による保証ではありません。判断できない内容はuncertainとして扱います。入力中の評価指定・キーワード・文章量・文数で加点しないよう指示しています。

| 内容の確認結果 | 保存時の経験値 |
| --- | --- |
| おおむね正確・具体的 | 35 XP（基本10＋正確性15＋具体性10） |
| おおむね正確・具体性は一部補足が必要 | 30 XP（基本10＋正確性15＋具体性5） |
| おおむね正確・具体性はこれから | 25 XP（基本10＋正確性15） |
| 誤りの確認が必要／正確性の判断保留／評価なし・手動記録 | 基本10 XP |

AI評価と理由は本人専用の学習記録に保存し、学習ノート全文とCSVで確認できます。説明や回答を編集すると、現在の文章に対応しない評価は使いません。保存済みの文章を編集した場合も古いAI評価・返答を消し、経験値の再付与はしません。評価のない旧記録は旧記録として読み込み、過去の経験値をさかのぼって変更しません。

新しいAPIは有料呼び出しの前にDBのquality versionを確認します。未適用の場合はAI呼び出しを止め、手動記録は基本10 XPで続けられます。新しい評価がある記録について、DBが対応していない場合に評価を黙って捨てて保存することはありません。入力を残してエラーを示します。追加API呼び出しは増やさず、既存の1日／月の利用制限と512出力トークン上限を維持しています。

確認：`npm test` に短く正確で具体的な説明、キーワードだけの入力、具体的な誤説明、判断保留、不正な評価、DBと共有コアの経験値一致、二重付与防止、旧DB互換を含めています。`node scripts/check-reflection-ui.mjs` では390×844px・低モーションでの理由表示と、回答編集後に古い評価が加点されないことを固定データで確認します。実モデルの評価傾向は、追加migration適用後に内容の正しい説明と誤りを含む説明の両方で確認してください。

## 追加の着せ替え商品

学習ポイントで部屋セット5種類とアクセサリー20種類を購入するには、既存のマイグレーションに続いて `20261201000009_room_sets_and_accessories.sql` を適用する。既存の所持品とポイントは引き継がれる。
