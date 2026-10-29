# 正確性・具体性による振り返りの成長

確認日：2026-10-26。Edge、390×844px、低モーション設定。

画像は `scripts/check-reflection-ui.mjs` の固定応答で撮影したものです。実AIの判断結果ではありません。

- `reflection-question-mobile.png`：初回の質問と、正確性・具体性の理由、30 XPの内訳。
- `reflection-feedback-mobile.png`：回答後の最終フィードバックと35 XPの内訳。
- `reflection-save-error-mobile.png`：未ログインの検証ブラウザで保存に失敗しても入力と評価を保持。
- `reflection-ai-error-mobile.png`：AI利用枠エラー時の手動保存と基本10 XPの案内。

確認済み：横はみ出しなし、キーボードでの説明欄への移動、二重送信防止、遅い返答の無効化。回答を編集すると前の評価が加点に使われず、基本10 XPの案内に戻ることを確認しました。API側では未認証リクエストが401で拒否されます。有料APIへの送信は行っていません。
