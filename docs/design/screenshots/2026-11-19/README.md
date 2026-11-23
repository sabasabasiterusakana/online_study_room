# 2026-11-19 表示・操作確認

Edgeの非表示ブラウザー、開発専用 `?designPreview=1`、未ログインの固定・ローカル状態で確認。実アカウントの変更・有料AI呼び出しは行っていない。

- `reflection-question-mobile.png`：390×844px。ペット、栄養の予告、説明と質問。AIは画面確認用固定応答。
- `reflection-feedback-mobile.png`：任意回答後の固定フィードバック。
- `reflection-save-error-mobile.png`：認証なしの保存失敗で入力を保持。
- `reflection-ai-error-mobile.png`：AI利用不可時も入力を保持し、手動保存が可能。
- `nutrition-390.png`・`nutrition-1440.png`：6教科の栄養、データなしの0表示。集計・重複排除・教科編集・削除は単体テストで確認。
- `concepts-390.png`・`concepts-1440.png`：色と配置の3案。固定データの比較用で、製品配色への適用は未確定。
- `concept-conversations-390.png`・`concept-conversations-1440.png`：各案のおはなし画面。

`scripts/check-reflection-ui.mjs` で低モーション・キーボードフォーカス・2段階応答・二重送信・遅延応答破棄・保存失敗時の入力保持を確認。`scripts/check-core-flow-ui.mjs` で390px・1440pxの栄養と3案・会話への切替、横はみ出しなしを確認。全体配色の選択後に実画面を再確認する。

友達ルームはローカルPostgres互換DBで作成、2人の参加、席の衝突、期限切れをテストした。本番Supabaseでの認証済み参加は未確認。汎用エラーの原因をこの試験だけで断定していない。追加migrationは不要だが、既存の `20261017000003_invite_rooms.sql` が本番へ適用済みである必要がある。

`npm run build` 成功、`node --import tsx --test tests/*.test.ts` 20件成功。既存のNext.js 16.4.1についてビルド側がセキュリティ更新を案内している。今回依存関係の更新は行っていない。
