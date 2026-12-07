import type { Subject } from "./index";

type RecordedStudy = { createdAt: string; minutes: number; studySeconds?: number };

export function getRecordedStudySeconds(log: Pick<RecordedStudy, "minutes" | "studySeconds">) {
  // Older logs can have zero in the seconds column and a saved minute count.
  const seconds = log.studySeconds === undefined || log.studySeconds === 0 ? log.minutes * 60 : log.studySeconds;
  return Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
}

export function getLocalStudyWeek(logs: readonly RecordedStudy[], now: Date) {
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  monday.setHours(0, 0, 0, 0);
  const days = ["月", "火", "水", "木", "金", "土", "日"].map((label, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return { date, label, seconds: 0, sessions: 0 };
  });
  const byDate = new Map(days.map(day => [day.date.toDateString(), day]));
  for (const log of logs) {
    const day = byDate.get(new Date(log.createdAt).toDateString());
    const seconds = getRecordedStudySeconds(log);
    if (!day || seconds === 0) continue;
    day.seconds += seconds;
    day.sessions++;
  }
  return days;
}

export function getTokyoWeekBounds(now = new Date()) {
  const shifted = new Date(now.getTime() + 9 * 3600_000);
  const midnight = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate());
  const start = midnight - ((shifted.getUTCDay() + 6) % 7) * 86400_000 - 9 * 3600_000;
  return { start: new Date(start), end: new Date(start + 7 * 86400_000) };
}

export function getSubjectDistribution(logs: readonly (RecordedStudy & { subject: Subject })[], now = new Date()) {
  const { start, end } = getTokyoWeekBounds(now);
  const subjects: Subject[] = ["数学", "英語", "理科", "国語", "社会", "その他"];
  const seconds = new Map<Subject, number>(subjects.map(subject => [subject, 0]));
  for (const log of logs) {
    const at = new Date(log.createdAt).getTime();
    const value = getRecordedStudySeconds(log);
    if (at < +start || at >= +end || !Number.isFinite(at) || !Number.isFinite(value) || value <= 0 || !seconds.has(log.subject)) continue;
    seconds.set(log.subject, seconds.get(log.subject)! + Math.min(86400, value));
  }
  const total = [...seconds.values()].reduce((sum, value) => sum + value, 0);
  const entries = subjects.map(subject => ({ subject, seconds: seconds.get(subject)!, percent: total ? Math.floor(seconds.get(subject)! * 100 / total) : 0 }));
  // Largest remainders keep the displayed percentages at 100, including all six subjects.
  const remainder = total ? 100 - entries.reduce((sum, entry) => sum + entry.percent, 0) : 0;
  [...entries].sort((a, b) => (b.seconds * 100 / total - b.percent) - (a.seconds * 100 / total - a.percent)).slice(0, remainder).forEach(entry => entry.percent++);
  return { entries: entries.filter(entry => entry.seconds > 0), totalSeconds: total, start, end };
}
