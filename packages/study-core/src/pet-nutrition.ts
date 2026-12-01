import type { Subject } from "./index";

export const subjectNutrition: Record<Subject, string> = {
  数学: "ひらめき", 英語: "ことば", 理科: "はっけん",
  国語: "ものがたり", 社会: "つながり", その他: "好奇心",
};

export function getPetSpeechStage(nutrition: number) {
  if (nutrition >= 8) return "fluent";
  if (nutrition >= 3) return "growing";
  return "first";
}

// Nutrition is a view of saved reflections, so edits/retries never double-award it.
export function getPetNutrition(logs: readonly { id: string; subject: Subject; body: string; saved: boolean }[]) {
  const seen = new Set<string>();
  const totals = Object.fromEntries(Object.keys(subjectNutrition).map((subject) => [subject, 0])) as Record<Subject, number>;
  for (const log of logs) {
    if (!log.saved || !log.body.trim() || seen.has(log.id)) continue;
    seen.add(log.id);
    totals[log.subject]++;
  }
  return (Object.keys(subjectNutrition) as Subject[]).map((subject) => ({ subject, name: subjectNutrition[subject], count: totals[subject] }));
}
