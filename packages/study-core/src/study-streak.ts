const dayMilliseconds = 86_400_000;
const tokyoOffsetMilliseconds = 9 * 3_600_000;

export type StreakPetMood = "awake" | "drowsy" | "asleep";

export type StudyStreak = {
  days: number;
  nextMilestone: number;
  leaves: number;
  lastAwardDay: string | null;
  lastProtectionDay: string | null;
  petMood: StreakPetMood;
};

type StudyDuration = { createdAt: string; minutes: number; studySeconds?: number };

export function getTokyoDay(timestamp: number) {
  return Math.floor((timestamp + tokyoOffsetMilliseconds) / dayMilliseconds);
}

export function getTokyoMidnight(day: number) {
  return day * dayMilliseconds - tokyoOffsetMilliseconds;
}

export function formatTokyoDay(day: number) {
  return new Date(day * dayMilliseconds).toISOString().slice(0, 10);
}

export function getStudyDays(logs: readonly StudyDuration[], today: number) {
  const secondsByDay = new Map<number, number>();
  for (const log of logs) {
    const day = getTokyoDay(Date.parse(log.createdAt));
    // Old rows may have the DB default of zero seconds and real minutes.
    const seconds = log.studySeconds || log.minutes * 60;
    if (Number.isFinite(day) && day <= today && Number.isFinite(seconds) && seconds > 0) {
      secondsByDay.set(day, (secondsByDay.get(day) ?? 0) + seconds);
    }
  }
  return [...secondsByDay.entries()]
    .filter(([, seconds]) => seconds >= 60)
    .map(([day]) => day)
    .sort((first, second) => first - second);
}

export function getStreakStartDay(studyDays: readonly number[], today: number) {
  let index = studyDays.length - 1;
  if (index < 0 || studyDays[index] < today - 1) return today;
  while (index > 0 && studyDays[index - 1] === studyDays[index] - 1) index--;
  return studyDays[index];
}

export function getStudyStreak(studyDays: readonly number[], startDay: number, today: number): StudyStreak {
  let days = 0;
  let leaves = 0;
  let missedDays = 0;
  let lastStudyDay: number | null = null;
  let lastAwardDay: string | null = null;
  let lastProtectionDay: string | null = null;

  function settleGap(nextDay: number) {
    if (lastStudyDay === null) return;
    const gap = nextDay - lastStudyDay - 1;
    const protectedDays = Math.min(leaves, gap);
    leaves -= protectedDays;
    if (protectedDays > 0) lastProtectionDay = formatTokyoDay(lastStudyDay + protectedDays);
    missedDays = gap - protectedDays;
    if (missedDays > 0) days = 0;
  }

  for (const day of studyDays) {
    if (day < startDay || day > today) continue;
    settleGap(day);
    lastStudyDay = day;
    missedDays = 0;
    days++;
    if (days === 7 || days === 14 || days % 30 === 0) {
      leaves++;
      lastAwardDay = formatTokyoDay(day);
    }
  }
  // Today's missing record is settled only when the day closes.
  if (lastStudyDay !== today) settleGap(today);

  return {
    days,
    nextMilestone: days < 7 ? 7 : days < 14 ? 14 : (Math.floor(days / 30) + 1) * 30,
    leaves,
    lastAwardDay,
    lastProtectionDay,
    petMood: missedDays >= 3 ? "asleep" : missedDays > 0 ? "drowsy" : "awake",
  };
}
