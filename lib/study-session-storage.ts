export const ACTIVE_SESSION_KEY_PREFIX = "manabi-active-session-v1:";

export function getActiveSessionStorageKey(userId: string) {
  return `${ACTIVE_SESSION_KEY_PREFIX}${userId}`;
}

type ActiveSession = {
  subject: import("@manabi/study-core").Subject; topic: string;
  roomId: string | null; roomName: string; roomKind: "open" | "invite" | "solo";
  roomTheme: "garden" | "library" | "evening" | "cafe"; capacity: number; seat: string;
  timerMode: import("@manabi/study-core").TimerMode;
  timerSeconds: number; timerRunning: boolean; timerStartedAt: number | null;
  timerBreakSeconds: number; timerBreakStartedAt: number | null;
};

export function parseActiveSession(raw: string | null, now = Date.now()): ActiveSession | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as ActiveSession;
    if (!s || !["数学", "英語", "理科", "国語", "社会", "その他"].includes(s.subject)
      || !["open", "invite", "solo"].includes(s.roomKind) || !["garden", "library", "evening", "cafe"].includes(s.roomTheme)
      || !["free", "pomodoro"].includes(s.timerMode) || ![1, 4, 8, 12, 16, 24].includes(s.capacity)
      || typeof s.topic !== "string" || s.topic.length > 32 || typeof s.roomName !== "string" || s.roomName.length > 80
      || typeof s.seat !== "string" || s.seat.length > 20
      || (s.roomKind !== "solo" && (typeof s.roomId !== "string" || !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(s.roomId)))
      || !Number.isFinite(s.timerSeconds) || s.timerSeconds < 0 || s.timerSeconds > 604800
      || !Number.isFinite(s.timerBreakSeconds) || s.timerBreakSeconds < 0 || s.timerBreakSeconds > 604800) return null;
    const validStart = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0 && value <= now;
    return {
      subject: s.subject, topic: s.topic, roomId: s.roomKind === "solo" ? null : s.roomId,
      roomName: s.roomName, roomKind: s.roomKind, roomTheme: s.roomTheme, capacity: s.roomKind === "solo" ? 1 : s.capacity, seat: s.seat,
      timerMode: s.timerMode, timerSeconds: s.timerSeconds,
      timerRunning: s.timerRunning === true && validStart(s.timerStartedAt), timerStartedAt: s.timerRunning === true && validStart(s.timerStartedAt) ? s.timerStartedAt : null,
      timerBreakSeconds: s.timerBreakSeconds, timerBreakStartedAt: validStart(s.timerBreakStartedAt) ? s.timerBreakStartedAt : null,
    };
  } catch { return null; }
}

export function serializeActiveSession(s: ActiveSession) {
  // Explicitly pick session fields; never put logs, pet state or personal profile here.
  return JSON.stringify({ subject: s.subject, topic: s.topic, roomId: s.roomId, roomName: s.roomName,
    roomKind: s.roomKind, roomTheme: s.roomTheme, capacity: s.capacity, seat: s.seat,
    timerMode: s.timerMode, timerSeconds: s.timerSeconds, timerRunning: s.timerRunning,
    timerStartedAt: s.timerStartedAt, timerBreakSeconds: s.timerBreakSeconds, timerBreakStartedAt: s.timerBreakStartedAt });
}
