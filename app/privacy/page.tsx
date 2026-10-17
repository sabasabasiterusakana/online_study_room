import Link from "next/link";

export default function PrivacyPage() {
  return <main className="privacy-page">
    <Link className="privacy-back" href="/login">← ログインへ戻る</Link>
    <header><p className="kicker">YOUR PRIVACY, YOUR PACE</p><h1>プライバシーと安全</h1><p>この試作で扱う情報と、ほかの利用者に見える情報を説明します。</p></header>
    <section><h2>保存する情報</h2><ul><li>Googleログインに必要な認証情報と、設定したニックネーム</li><li>自習室の席、在室状態、公開を選んだ教科・学習タグ</li><li>自分の学習時間、振り返り、ペットの成長記録</li><li>送信した通報と、自分が設定したブロック</li></ul></section>
    <section><h2>ほかの利用者に見える情報</h2><p>公開ルームでは、ニックネーム、席、在室・学習状態が参加者に表示されます。教科と学習タグはアカウント設定で公開を選べます。学習の振り返り本文や過去の記録は共有しません。</p></section>
    <section><h2>学習内容とAI</h2><p>現在の試作では、ペットへの説明文を外部AIへ送信せず、画面内のデモ応答を表示します。AI接続を開始する場合は、送信先・利用目的・保存方法を事前に説明し、画面表示も更新します。</p></section>
    <section><h2>通報・ブロック</h2><p>通報内容は管理担当者だけが確認できます。ブロックすると、公開ルーム内でお互いの参加者情報を表示しません。通報の確認・対応には管理者設定が必要です。</p></section>
    <section><h2>記録の削除</h2><p>学習記録は記録一覧から個別に削除できます。アカウントと関連データの削除機能は、サーバー側設定が有効な場合にアカウント設定から利用できます。</p></section>
    <aside><strong>公開前に運営者情報と問い合わせ先、各データの保存期間、通報の対応手順を確定し、この案内に反映します。</strong></aside>
  </main>;
}
