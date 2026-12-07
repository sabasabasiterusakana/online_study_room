# まなびあいの森 — プロジェクト概要

## 1. 企画の要約

**仲間と集中し、学びをペットの成長に変えるオンライン自習室。**

3Dの自習室で他の人の学習中の気配を感じながら勉強し、学習後にAIペットへ学んだことを自分の言葉で説明する。学習時間だけでなく、説明と振り返りも記録し、その積み重ねをペットの成長として見える形にする。

### 解決したいこと

- 自宅では勉強を始めにくく、集中が続きにくい。
- 一人で勉強すると仲間の存在を感じにくい。
- 勉強時間だけでは、理解や成長を実感しづらい。
- 学んだ内容を整理して振り返る機会が少ない。

## 2. 対象と体験の柱

主な利用者は中学生・高校生。中高生を含む全年齢を対象にし、ニックネームを基本に個人情報を求めない。

1. **一緒に勉強する** — 公開または招待制の部屋に入り、席と学習内容を選んで学習する。
2. **学んだことを説明する** — 学習後にペットへ説明し、質問や反応を手がかりに理解を整理する。
3. **積み重ねを振り返る** — セッション、説明、教科のバランスを記録し、ペットの成長とともに確認する。

時間の長さを競わせず、学習者のペースと、説明して振り返る行為を応援する。

## 3. 主要な利用フロー

```mermaid
flowchart LR
  A[登録・ログイン] --> B[公開ルーム / 招待ルーム]
  B --> C[教科・内容・席を選ぶ]
  C --> D[タイマーで学習]
  D --> E[ペットへ説明]
  E --> F[質問・振り返り]
  F --> G[記録保存・経験値]
  G --> H[ペット成長・学習履歴]
```

### 画面領域

- **自習室：** ルーム種別、定員、在室者、席選択、教科・内容、自由計測またはポモドーロ。
- **ペット：** 学習内容の入力、AIの質問・反応、評価理由、経験値と成長演出。
- **記録：** 日別セッション、説明内容、学習リズムのグラフ、教科の内訳、CSV出力、個別削除。
- **安全・プロフィール：** ニックネーム、公開範囲、ブロック、通報、アカウントとデータ削除。

## 4. 機能の全体像

| 領域 | 主な責務 | 現在の状態 |
|---|---|---|
| Webアプリ | ルーム、学習タイマー、ペット、学習記録の利用画面 | Next.js + TypeScript。未接続時はブラウザ内保存。認証時の進行中タイマーはユーザー単位で端末に保存し、再訪時に部屋と計測状態を復元 |
| 共有学習コア | セッション時間、ポモドーロ状態、ペット成長計算、共有型 | `packages/study-core` に初期実装 |
| 認証・プロフィール | Googleログイン、表示名、アバター、設定 | Supabase AuthのPKCE callbackと表示名・公開設定を実装済み。公開設定は追加migrationの適用後に実動作を再確認 |
| ルーム同期 | ルーム参加、席、在室・学習状態の同期 | Supabase Realtime Presenceと公開ルーム座席予約を実装。公開範囲migrationの適用後に再確認 |
| 学習データ | セッション、振り返り、ペット状態の永続化 | Supabase読み書きとRLS migrationを実装・保存確認済み。未接続時は `localStorage` デモ |
| AIペット | 学習への質問、応答、説明を助けるフィードバック | OpenAI接続・DB利用枠・任意の回答・会話保存を実装済み。AI migrationの実DB適用と認証済み動作確認が必要 |
| 安全運用 | 通報・ブロック・管理者対応、データ削除 | 接続コードとmigrationを実装済み。Supabaseへのmigration適用、管理者ID・Secret key設定、実動作確認が必要 |
| ネイティブアプリ | iOS・Android向け画面、通知等の端末機能 | 後続段階。Expo + React Nativeを想定 |

## 5. 技術とシステムの大枠

```mermaid
flowchart TB
  subgraph clients[利用者アプリ]
    web[Web: Next.js + TypeScript]
    native[将来: Expo + React Native]
  end
  shared[共有コア: 学習ルール・データ型・APIクライアント]
  auth[認証・アクセス制御]
  db[(学習記録・ペット・プロフィールDB)]
  realtime[ルーム在室・状態同期]
  ai[AIペット用サーバー処理]
  admin[通報・管理者対応]
  web --> shared
  native -. 後から接続 .-> shared
  shared --> auth
  auth --> db
  auth --> realtime
  shared --> ai
  auth --> admin
```

- Webを先に作り、通常のレスポンシブWebとして公開する。初期版はPWAにしない。
- 将来のネイティブ版はExpo + React Nativeで作る。学習ルール・型・APIクライアントを共有し、Webとネイティブの画面UIはそれぞれ最適化する。
- 3DルームはThree.js + React Three Fiberで実装する。スマートフォン向けに低ポリゴン・低解像度設定とし、座席一覧などの代替操作も用意して3Dだけに主要操作を依存させない。
- Supabase Auth・Postgres・Realtimeを使用する。本人専用データとルーム共有情報をRLSで分け、ブラウザにはPublishable keyだけを配置する。
- AI APIはサーバー側から呼び出し、APIキーや学習本文をクライアント・ルーム参加者へ漏らさない。月額利用上限は1,000円。上限到達時も手動記録を続けられるようにする。

## 6. データの境界と安全方針

- ルーム内に表示する情報は、ニックネーム、教科、学習内容タグ、学習経過時間。現在同じ部屋にいる参加者だけが閲覧する。
- 学習本文、AIとの振り返り、過去の履歴は本人だけが閲覧する。
- 本名、学校名、住所、連絡先などをプロフィールに要求しない。
- 自由なチャットは初期対象外。招待ルームは招待コードで参加する。
- 通報は管理者へ届き、確認・対応できる運用を一般公開前に用意する。ブロック後は対象者の情報を相互に表示しない。
- 個別の学習記録削除とアカウント削除を提供する。AIへ送る情報、保存内容、削除方法を利用者に説明する。
- AIの返答は学習補助であり、成績・能力の断定や懲罰に使わない。誤りの可能性があるときは確認を促す。

## 7. 開発ロードマップ

### A. Webの体験を固める（進行中）

- Next.jsの画面、レスポンシブな自習室、タイマー、ペット振り返り、記録を整える。
- 学習・ペットロジックを共有コアへ寄せ、ブラウザ保存の復元や失敗状態を整える。
- 3Dルームを段階的に改善し、低性能端末向けの座席一覧を保つ。席選択、選択席へのアバター移動、キーボード用の座席ボタンまで実装済み。ローカルデモでは架空の参加者を表示せず、実際の学習記録から継続日数を計算する。

### B. Webで使えるMVPにする

- Googleログイン、サーバー側プロフィール・学習記録・ペット状態保存、個別削除を接続する。
- 公開ルームと招待コードルーム、在室・学習状態のリアルタイム同期、ルーム単位のアクセス制御を実装済み。Supabase migration適用後に実アカウントで確認する。
- 通報・ブロック・管理者対応、プライバシー案内、AI利用上限を公開前要件として完成させる。

### C. 学習支援と運用を改善する

- サーバー経由のAI質問・反応を導入し、AIが使えない場合は簡易応答・手動記録へ切り替える。
- 利用者の声、学習継続、振り返り利用率、操作性、端末性能を見て改善する。
- ペット・アバターのカスタマイズや成長演出を追加する。

### D. ネイティブ版を追加する

- Expo + React NativeでiOS・Androidの画面と端末機能を追加する。
- 共有コアと同じ認証・API・データを利用し、画面UIはネイティブ操作に合わせて再構成する。
- 3D描画、通知、アプリストア配布を端末ごとに検証する。

## 8. デザイン原則

- ブロック調の温かい自習室と、植物・学習道具・ペットから派生したサービス固有の視覚表現を使う。
- 汎用的な「AIサービス風」装飾にしない。学習に集中できる余白と落ち着いた配色を優先する。
- アニメーションは席への移動、記録の積み上がり、ペットの反応・成長など、状態や進捗が分かる場面で使う。
- 動きは短く、スキップ可能にする。`prefers-reduced-motion` を尊重し、数値・凡例・説明は静止画面でも理解できるようにする。
- 勉強中の画面は低刺激に保ち、ランキングや他者比較で競わせない。

## 9. 成功の見方

- 初回利用から学習開始まで迷わず進めるか。
- 週あたりの学習セッション数、継続日数、振り返り記録率が改善するか。
- 記録を後日見返す人がいるか。
- 集中しやすさ、操作の分かりやすさ、安全性の評価が得られるか。
- 読み込み時間、端末別フレームレート、通信・保存エラーを把握できるか。

滞在時間だけを成功指標にせず、学習を始めやすく、振り返りを続けやすいことを重視する。

## Current implementation status

Implemented: Next.js and TypeScript web app, mobile-oriented study room, seat selection, timer, study logs and pet progress persistence, Google authentication, profile visibility preferences, participant report/block flows, moderator report API and page.

Required before public use: apply all migrations through 20261018000001 in order; configure moderator server environment; verify invite room access, reporting, and blocking with authenticated users. The privacy page is a prototype notice and still needs operator identity, contact information, retention periods, and the moderation response process.

2026-10-26: External AI reflection code is implemented using the server-side OpenAI Responses API with gpt-6-luna, authentication, database-backed limits, an optional answer to one question, and atomic conversation/XP saving. Apply `20261026000000_ai_reflection.sql` before use. Model access was confirmed without inference; authenticated end-to-end use remains unverified until the migration is applied. Manual recording remains available without AI. Invite rooms support 4 participants and codes expire after 7 days; user testing and database migration application are still required.
