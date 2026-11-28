import Link from "next/link";

export default function LearningHelp() {
  return <><details className="learning-help">
    <summary>成長・XPのしくみ</summary>
    <ul>
      <li>振り返りの保存で基本10 XP。AIを使わない保存でも受け取れます。</li>
      <li>説明がおおむね正確なら15 XPを加算。その場合、具体性に応じてさらに5〜10 XPを加算します。判断できない内容は加点を保留します。</li>
      <li>休憩を除く学習5分につき1 XP、1記録あたり最大30 XPを加算します。</li>
      <li>同じ記録を保存し直しても、XPやポイントを重複して受け取ることはありません。</li>
    </ul>
    <p>ランキングの成長率は、今週獲得したXP ÷ 週初めの累計XP（最低100 XP）×100。同じ値は同順位です。</p>
    <p>着せ替え用のポイントは学習1分につき1ポイント。休憩は含みません。</p>
    <p>おはなしを保存すると、勉強した教科に対応する栄養が1つ届きます。</p>
    <p>AIの確認は説明を助けるためのもので、成績や能力の判定ではありません。</p>
  </details>
  <details className="learning-help">
    <summary>おはなしの送信・保存</summary>
    <p>送信すると教科・学習内容・おはなし・質問へのお返事をOpenAIへ送ります。本名や学校名は書かないでください。</p>
    <p>「AIを使わず保存する」ではAIへの送信は行いません。保存した記録は本人だけが確認でき、後から削除できます。</p>
    <p><Link href="/privacy" target="_blank" rel="noopener noreferrer">送信・保存の詳細（別タブ）</Link></p>
  </details></>;
}
