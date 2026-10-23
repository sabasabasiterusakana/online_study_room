# キャラメイク画面の確認

認証情報を使わない隔離ローカルデモで、カテゴリ編集を確認した。

| 画面幅 | 状態 | 撮影 |
| --- | --- | --- |
| 390px | キャラメイク初期表示。プレビュー、4カテゴリ、選択中の項目が表示され、横はみ出しなし。 | [`mobile/12-character-maker.png`](mobile/12-character-maker.png) |
| 390px | 「髪」カテゴリを選択。髪型・前髪などの項目へ切り替わる。 | [`mobile/12-character-maker-hair.png`](mobile/12-character-maker-hair.png) |
| 1440px | 左にプレビュー、右にカテゴリと設定を表示。 | [`desktop/12-character-maker.png`](desktop/12-character-maker.png) |

カテゴリ切替で設定内容が変わること、390pxで `scrollWidth` が画面幅を超えないことを確認した。実アカウントでのSupabase保存はこの撮影では実行していない。保存処理自体は既存のRPCを維持している。
