# A「森のノート」適用後の確認

2026-11-19、Edgeで390×844px・1440×844px、低モーション、開発専用 `?designPreview=1`・未ログインの状態で確認。

- `home-*`：深緑の開始ボタン、学びの流れ、ペット成長の入口、週間目標、グラフの順序。開始ボタンは48px以上。開始→部屋一覧、成長→栄養一覧の遷移を確認。
- `nutrition-*`：6種類の栄養一覧。
- `lobby-*`・`reflection-*`・`avatar-*`・`settings-*`：共通面・文字・主要操作の配色、横はみ出しなしを確認。
- `concepts-*`・`concept-conversations-*`：採用元の比較案を再撮影。

再現：`node scripts/check-core-flow-ui.mjs`（開発サーバーと非表示Edgeの9222ポートが必要）。`scripts/check-reflection-ui.mjs` でもキーボード操作、固定応答の2段階会話、二重送信防止、入力保持を再確認。AIの実呼び出し・本番認証済みデータの保存・おはなし待ちの実データ表示は未検証。

同時にNext.jsを16.4.1から16.4.6へ更新。既存のReact／React DOM 19.3.1を依存条件にも明記し、package-lockを更新。公式リリース：[16.4.5の修正](https://github.com/vercel/next.js/releases/tag/v16.4.5)、[16.4.6](https://github.com/vercel/next.js/releases/tag/v16.4.6)。`npm audit --json` は脆弱性0件、回帰テスト20件成功、本番ビルド成功、既知の脆弱性警告なし。公開環境への反映はデプロイが必要。
