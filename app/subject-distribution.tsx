import { getSubjectDistribution, type Subject } from "@manabi/study-core";

const colors: Record<Subject, string> = { 数学: "#355e49", 英語: "#ac563a", 理科: "#99751d", 国語: "#407985", 社会: "#865b75", その他: "#6b7564" };

export default function SubjectDistribution({ logs, now }: { logs: { subject: Subject; createdAt: string; minutes: number; studySeconds?: number }[]; now: Date }) {
  const data = getSubjectDistribution(logs, now);
  let cursor = 0;
  const segments = data.entries.map(entry => { const start = cursor; cursor += entry.seconds / data.totalSeconds * 100; return `${colors[entry.subject]} ${start}% ${cursor}%`; });
  const date = (at: Date) => new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", month: "numeric", day: "numeric" }).format(at);
  return <section className="subject-chart-card subject-distribution" aria-labelledby="subject-distribution-title">
    <div className="subcard-heading"><div><h2 id="subject-distribution-title">勉強した教科の割合</h2></div><span>{date(data.start)}〜{date(new Date(+data.end - 1))}</span></div>
    <p>今週の記録・休憩を除く（日本時間）</p>
    {data.totalSeconds ? <div className="subject-distribution-body"><div className="subject-distribution-pie" role="img" aria-label={data.entries.map(entry => `${entry.subject}${entry.percent}%`).join("、")} style={{ background: `conic-gradient(${segments.join(",")})` }}><div><b>{Math.floor(data.totalSeconds / 60)}</b><span>分</span></div></div>
      <ul>{data.entries.map(entry => <li key={entry.subject}><i aria-hidden="true" style={{ background: colors[entry.subject] }} /><b>{entry.subject}</b><span>{Math.floor(entry.seconds / 60)}分</span><strong>{entry.percent}%</strong></li>)}</ul></div> : <p className="subject-distribution-empty">まだ今週の学習記録はありません。勉強を終了して時間を記録すると表示されます。</p>}
  </section>;
}
