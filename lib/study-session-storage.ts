import { parseRoomTheme, type RoomTheme } from "./room-makeover";

export const ACTIVE_SESSION_KEY_PREFIX = "manabi-active-session-v1:";

export function getActiveSessionStorageKey(userId: string) {
  return `${ACTIVE_SESSION_KEY_PREFIX}${userId}`;
}

export function getRoomSeatOptions(capacity: number): string[] {
  if (![1, 4, 8, 12, 16, 24].includes(capacity)) return [];
  return capacity === 4 ? ["席 A1", "席 A2", "席 B1", "席 B2"]
    : Array.from({ length: capacity }, (_, index) => `S${String(index + 1).padStart(2, "0")}`);
}

type ActiveSession = {
  timerId?: string;
  subject: import("@manabi/study-core").Subject; topic: string;
  roomId: string | null; roomName: string; roomKind: "open" | "invite" | "solo";
  roomTheme: RoomTheme; capacity: number; seat: string;
  timerMode: import("@manabi/study-core").TimerMode;
  timerSeconds: number; timerRunning: boolean; timerStartedAt: number | null;
  timerBreakSeconds: number; timerBreakStartedAt: number | null;
};

export function hasActiveTimer(session: Pick<ActiveSession, "timerRunning" | "timerSeconds" | "timerBreakStartedAt" | "timerBreakSeconds">) {
  return session.timerRunning || session.timerSeconds > 0 || session.timerBreakStartedAt !== null || session.timerBreakSeconds > 0;
}

export function getElapsedTimerSeconds(session: Pick<ActiveSession, "timerSeconds" | "timerRunning" | "timerStartedAt">, now = Date.now()) {
  return session.timerSeconds + (session.timerRunning && session.timerStartedAt !== null
    ? Math.max(0, Math.floor((now - session.timerStartedAt) / 1000)) : 0);
}

export function parseActiveSession(raw: string | null, now = Date.now()): ActiveSession | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as ActiveSession;
    if (!s || !["数学", "英語", "理科", "国語", "社会", "その他"].includes(s.subject)
      || !["open", "invite", "solo"].includes(s.roomKind) || !parseRoomTheme(s.roomTheme)
      || !["free", "pomodoro"].includes(s.timerMode) || ![1, 4, 8, 12, 16, 24].includes(s.capacity)
      || typeof s.topic !== "string" || s.topic.length > 32 || typeof s.roomName !== "string" || s.roomName.length > 80
      || typeof s.seat !== "string" || s.seat.length > 20
      || (s.roomKind !== "solo" && (typeof s.roomId !== "string" || !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(s.roomId)))
      || (s.roomKind !== "solo" && s.capacity === 1)
      || !Number.isFinite(s.timerSeconds) || s.timerSeconds < 0 || s.timerSeconds > 604800
      || !Number.isFinite(s.timerBreakSeconds) || s.timerBreakSeconds < 0 || s.timerBreakSeconds > 604800) return null;
    const validStart = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0 && value <= now;
    const capacity = s.roomKind === "solo" ? 1 : s.capacity;
    const seats = getRoomSeatOptions(capacity);
    const legacySeat = capacity === 4 ? s.seat.match(/([AB][12])$/)?.[1] : null;
    const seat = seats.includes(s.seat) ? s.seat : legacySeat ? `席 ${legacySeat}` : seats[0];
    const breakStartedAt = s.timerMode === "free" && validStart(s.timerBreakStartedAt) ? s.timerBreakStartedAt : null;
    const running = s.timerRunning === true && validStart(s.timerStartedAt) && breakStartedAt === null;
    return {
      ...(typeof s.timerId === "string" ? { timerId: s.timerId } : {}),
      subject: s.subject, topic: s.topic, roomId: s.roomKind === "solo" ? null : s.roomId,
      roomName: s.roomName, roomKind: s.roomKind, roomTheme: s.roomTheme, capacity, seat,
      timerMode: s.timerMode, timerSeconds: s.timerSeconds,
      timerRunning: running, timerStartedAt: running ? s.timerStartedAt : null,
      timerBreakSeconds: s.timerMode === "free" ? s.timerBreakSeconds : 0, timerBreakStartedAt: breakStartedAt,
    };
  } catch { return null; }
}

export function serializeActiveSession(s: ActiveSession, timerId?: string) {
  // Explicitly pick session fields; never put logs, pet state or personal profile here.
  return JSON.stringify({ timerId, subject: s.subject, topic: s.topic, roomId: s.roomId, roomName: s.roomName,
    roomKind: s.roomKind, roomTheme: s.roomTheme, capacity: s.capacity, seat: s.seat,
    timerMode: s.timerMode, timerSeconds: s.timerSeconds, timerRunning: s.timerRunning,
    timerStartedAt: s.timerStartedAt, timerBreakSeconds: s.timerBreakSeconds, timerBreakStartedAt: s.timerBreakStartedAt });
}
