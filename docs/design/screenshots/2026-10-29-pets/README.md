# ペットの比較モック

- 対象：`public/pet-visual-concepts.html`（本番画面とは独立した比較用SVG）
- 判断：D-025。比較後にB「ローポリの置き物」を採用し、本番へ適用。
- `desktop-stage-0.png`：1440px、はじめの姿。
- `desktop-stage-1.png`：1440px、レベル5。
- `desktop-stage-2.png`：1440px、レベル10。
- `mobile.png`：390×844px、はじめの姿、全ページ。
- 確認：`node scripts/check-pet-concepts.mjs`。3案の描画、成長切替、390pxの横はみ出しなし。デスクトップ画像を目視確認。
- 最初の確認はログイン画面へのリダイレクトで失敗。開発用designPreviewパラメーターを指定して再確認し成功。
- 外部通信・AI生成画像は使用しない。SVGにアニメーションはない。

## B案の実装確認

- `model-level-1/5/10.png`：本番と同じ3Dモデル、各成長段階。
- `model-angle/side/back.png`：斜め・横・後ろ。
- `model-pet-flower-crown/pet-coral-scarf/pet-golden-sprout.png`：各着せ替え。
- `home-pet.png`：ホームの小さい表示。
- `pet-page-sprout/cloud/ember.png`：まめ画面の3種類。
- `room-pet.png`：自習室で着席後、パネルを閉じた状態。
- `room-pet-desktop.png`：1440pxでの自習室。
- スクリプト：`node scripts/check-pet-model.mjs`。390×844px・低モーションで検証し、実行時例外なし。モデルの主要角度・着せ替えと本番のまめ画面を目視確認。実機での検証は未実施。
