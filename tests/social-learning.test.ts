import assert from "node:assert/strict";
import { test } from "node:test";
import { calculatePetGrowth, getLocalStudyWeek, getStudyTimeExperience, getSubjectDistribution, getTokyoWeekBounds, normalizePetProgress, type Subject } from "../packages/study-core/src/index";

test("time XP is bounded, ignores invalid duration and does not change content assessment", () => {
  for (const [seconds, xp] of [[-5,0],[299,0],[300,1],[1500,5],[9000,30],[86400,30],[Infinity,0],[NaN,0]]) assert.equal(getStudyTimeExperience(seconds), xp);
  assert.equal(calculatePetGrowth(normalizePetProgress(undefined), "説明", null, 1500).experienceGained, 15);
  assert.equal(calculatePetGrowth(normalizePetProgress(undefined), "", null, 1500).experienceGained, 0);
});

test("subject percentages include all six subjects and sum to 100; Tokyo week excludes prior/future records", () => {
  const now = new Date("2026-11-22T14:59:59Z");
  assert.equal(getTokyoWeekBounds(now).start.toISOString(), "2026-11-15T15:00:00.000Z");
  assert.equal(getTokyoWeekBounds(new Date("2026-11-22T15:00:00Z")).start.toISOString(), "2026-11-22T15:00:00.000Z");
  const subjects: Subject[] = ["数学","英語","理科","国語","社会","その他"];
  const logs = subjects.map(subject => ({ subject, createdAt: "2026-11-16T00:00:00Z", minutes: 5, studySeconds: 300 }));
  const data = getSubjectDistribution([...logs, { ...logs[0], createdAt: "2026-11-15T14:59:59Z" }, { ...logs[0], createdAt: "2026-11-22T15:00:00Z" }, { ...logs[0], studySeconds: NaN }], now);
  assert.equal(data.entries.length, 6);
  assert.equal(data.totalSeconds, 1800);
  assert.equal(data.entries.reduce((sum, entry) => sum + entry.percent, 0), 100);
  assert.equal(getSubjectDistribution([], now).totalSeconds, 0);
});

test("weekly totals add exact seconds together and retain legacy minute-only records", () => {
  const monday = new Date(2026, 10, 30, 12);
  const current = { subject: "数学" as const, createdAt: monday.toISOString(), minutes: 2, studySeconds: 90 };
  const legacy = { ...current, minutes: 5, studySeconds: 0 };
  const outsideWeek = { ...legacy, createdAt: new Date(2026, 10, 29, 12).toISOString() };
  const logs = [current, current, legacy, outsideWeek];
  const days = getLocalStudyWeek(logs, monday);
  assert.deepEqual(days.map(day => day.seconds), [480, 0, 0, 0, 0, 0, 0]);
  assert.equal(days[0].sessions, 3);
  const nowInTokyo = new Date("2026-11-30T06:00:00Z");
  assert.equal(getSubjectDistribution([{ ...legacy, createdAt: nowInTokyo.toISOString() }], nowInTokyo).totalSeconds, 300);
});
