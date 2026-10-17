# まなびの森

スマートフォン中心のオンライン自習室です。Web版を先に作り、後からiOS・Androidのネイティブアプリを追加できる構成で開発します。

企画の全体像、システム構成、データ境界、開発段階は [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md) を参照してください。

Supabaseの環境構築とGoogle OAuth設定は [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md) を参照してください。

## 起動方法

Node.js 20.9 以上を用意し、プロジェクトのルートで次を実行します。

```sh
npm install
npm run dev
```

表示されたローカルURLをブラウザで開きます。

## 試せる機能

- Three.js + React Three Fiberによるブロック調3D自習室で席を選択し、アバターを移動
- 公開ルーム表示、デモ時の招待表示、教科・学習内容の設定
- 自由計測／25分集中＋5分休憩のタイマー
- ペットに学習内容を教える振り返り、経験値と成長表示
- 学習履歴、週／月のグラフ、CSV書き出し、個別記録の削除
- ローカルデモ時のブラウザ保存／Supabase接続時の学習ログ・ペット状態保存

## プロトタイプの範囲

Webアプリは Next.js + TypeScript で、ルーム、タイマー、ペットへの振り返り、学習記録の画面はReactで実装しています。3Dルームは `@react-three/fiber` とThree.jsを使い、座席一覧の代替操作も備えています。`packages/study-core/` はタイマー、学習セッション、ペット成長など、Webと将来のネイティブ版で共有するプラットフォーム非依存のTypeScriptロジックです。

ネイティブ版はExpo + React Nativeを想定します。画面UIは各プラットフォームに合わせて作り、学習ロジック・データ型・APIクライアントを共有します。PWA化は初期範囲に含めません。

SupabaseのGoogle OAuth、学習データ保存、公開ルームのPresence同期を実装しています。現在のローカル環境にはSupabase Project URLとPublishable keyが設定されています。公開設定用の追加migrationはSupabase側への適用後に動作確認が必要です。環境変数がないときは試作用データをブラウザの `localStorage` に保存します。招待ルーム、通報・ブロック、外部AIは未接続です。アカウント削除APIは実装済みですが、動作にはサーバー専用キーが必要です。詳細は [Supabase接続手順](docs/SUPABASE_SETUP.md) を参照してください。

一般公開前には、認証・永続データベース・アクセス制御・未成年者向けプライバシー説明・管理者用通報対応・運用費上限を接続し、`AGENTS.md` の受け入れ基準を満たしてください。
