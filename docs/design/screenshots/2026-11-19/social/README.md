# フレンド・週間順位・教科割合・時間XP

2026-11-19。Edgeで390×844px・1440×844px、低モーション、開発用 `?designPreview=1` を使用。

`scripts/check-social-learning-ui.mjs` は実アカウントのない検証ブラウザーでのみ実行します。偽のセッションを検証中に設定し、Supabaseへのfetchをすべて固定応答に置き換えます。実アカウントやDBへの変更、有料AIの呼び出しは行いません。終了時に偽のセッションを除去します。

- `friends-*`：共有設定は初期オフから明示的に変更。申請、在室表示、コード発行、招待、成長率順への切替を確認。すべて「画面確認用」の固定データ。
- `friends-missing-migration-*`：DB機能が未適用の場合の案内・再読み込み。
- `distribution-time-xp-*`：6教科を含む円グラフ、期間・時間・合計100%になる割合。25分の学習で時間XP+5を表示。

横はみ出しなしを両幅で確認。データ権限とXPの正確さは `tests/friends-db.test.ts` と `tests/social-learning.test.ts` で別途検証。本番SupabaseへのSQL適用と実アカウント間での操作は未確認。詳細は `docs/SUPABASE_SETUP.md`。

最終検証：回帰テスト24件成功、本番ビルド成功。ローカル開発サーバーは起動を維持。
