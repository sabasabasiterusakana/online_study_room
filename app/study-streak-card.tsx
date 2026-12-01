import type { StudyStreak } from "@manabi/study-core";

export default function StudyStreakCard({ snapshot, error, today, onRetry }: {
  snapshot: StudyStreak | null;
  error: boolean;
  today: string;
  onRetry: () => void;
}) {
  return (
    <section className="home-streak-card" aria-labelledby="home-streak-title">
      <h2 id="home-streak-title">勉強の連続記録</h2>
      {snapshot && <>
        <dl className="home-streak-summary">
          <div><dt>現在の連続記録</dt><dd><strong>{snapshot.days}</strong> 日</dd></div>
          <div><dt>おやすみの葉</dt><dd><strong>{snapshot.leaves}</strong> 枚</dd></div>
        </dl>
        <p>次の節目は{snapshot.nextMilestone}日（あと{snapshot.nextMilestone - snapshot.days}日）</p>
        {snapshot.lastAwardDay === today && <p>節目を達成して、おやすみの葉を1枚受け取りました。</p>}
        {snapshot.lastProtectionDay && <p>前回は{snapshot.lastProtectionDay}に葉を使い、記録がつながりました。</p>}
        <details>
          <summary>連続記録と葉のしくみ</summary>
          <p>日本時間の1日に、学習を合計1分以上記録すると1日分になります。学習日はタイマーを終了した日です。</p>
          <p>7日・14日・30日、その後は30日ごとに葉を1枚受け取ります。休んだ日が終わると葉を1枚使い、記録をつなぎます。次に勉強した日に日数が増えます。</p>
        </details>
      </>}
      {!snapshot && !error && <p role="status">連続記録を読み込み中…</p>}
      {error && <div className="home-streak-error">
        <p role="status">{snapshot ? "更新できませんでした。最後に確認した記録を表示しています。" : "連続記録を読み込めませんでした。"}</p>
        <button className="quiet-button" type="button" onClick={onRetry}>再試行</button>
      </div>}
    </section>
  );
}
