export type Subject = "数学" | "英語" | "理科" | "国語" | "社会" | "その他";

export type TimerMode = "free" | "pomodoro";

export type SessionStatus = "active" | "paused" | "completed";

export interface StudySession {
  id: string;
  userId: string;
  roomId: string;
  subject: Subject;
  topic: string;
  startedAt: string;
  endedAt?: string;
  durationSeconds: number;
  status: SessionStatus;
}

export interface LessonReflection {
  id: string;
  sessionId?: string;
  subject: Subject;
  topic: string;
  body: string;
  createdAt: string;
  feedback?: string;
}

export interface PetProgress {
  level: number;
  experience: number;
}

export interface PetGrowthResult {
  progress: PetProgress;
  experienceGained: number;
  levelsGained: number;
}

export interface PomodoroPhase {
  phase: "focus" | "break";
  elapsedSeconds: number;
  durationSeconds: number;
  remainingSeconds: number;
}

const FOCUS_SECONDS = 25 * 60;
const BREAK_SECONDS = 5 * 60;

export function getSessionMinutes(durationSeconds: number): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return 0;
  return Math.max(1, Math.round(durationSeconds / 60));
}

/** Returns focused study seconds, excluding scheduled breaks in Pomodoro mode. */
export function getStudySeconds(totalSeconds: number, mode: TimerMode): number {
  const safeSeconds = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  if (mode === "free") return safeSeconds;
  const cycleSeconds = FOCUS_SECONDS + BREAK_SECONDS;
  const completeCycles = Math.floor(safeSeconds / cycleSeconds);
  const cyclePosition = safeSeconds % cycleSeconds;
  return completeCycles * FOCUS_SECONDS + Math.min(cyclePosition, FOCUS_SECONDS);
}

export function getPomodoroPhase(totalSeconds: number): PomodoroPhase {
  const safeSeconds = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  const cycleSeconds = FOCUS_SECONDS + BREAK_SECONDS;
  const cyclePosition = safeSeconds % cycleSeconds;
  const isBreak = cyclePosition >= FOCUS_SECONDS;
  const durationSeconds = isBreak ? BREAK_SECONDS : FOCUS_SECONDS;
  const elapsedSeconds = isBreak ? cyclePosition - FOCUS_SECONDS : cyclePosition;

  return {
    phase: isBreak ? "break" : "focus",
    elapsedSeconds,
    durationSeconds,
    remainingSeconds: durationSeconds - elapsedSeconds,
  };
}

export function getExperienceToNextLevel(level: number): number {
  return 100 + Math.max(0, level - 2) * 50;
}

/**
 * Awards a small, bounded amount for explaining a concept in the learner's own words.
 * Specific examples and relationships count as reflection cues; response length alone
 * cannot determine the reward.
 */
export function calculatePetGrowth(
  current: PetProgress,
  reflection: string,
): PetGrowthResult {
  const text = reflection.trim();
  if (!text) return { progress: current, experienceGained: 0, levelsGained: 0 };

  const hasExample = /(たとえば|例えば|例をあげ|具体例)/.test(text);
  const hasReasoning = /(だから|なぜなら|理由|つまり|比べると|関係)/.test(text);
  const hasMultipleThoughts = text.split(/[。！？\n]/).filter((part) => part.trim()).length > 1;
  const experienceGained = Math.min(
    35,
    10 + (hasExample ? 10 : 0) + (hasReasoning ? 8 : 0) + (hasMultipleThoughts ? 7 : 0),
  );

  let level = Math.max(1, current.level);
  let experience = Math.max(0, current.experience) + experienceGained;
  let levelsGained = 0;
  let threshold = getExperienceToNextLevel(level);

  while (experience >= threshold) {
    experience -= threshold;
    level += 1;
    levelsGained += 1;
    threshold = getExperienceToNextLevel(level);
  }

  return {
    progress: { level, experience },
    experienceGained,
    levelsGained,
  };
}
