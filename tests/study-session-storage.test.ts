import assert from "node:assert/strict";
import { test } from "node:test";
import { getActiveSessionStorageKey, parseActiveSession, serializeActiveSession } from "../lib/study-session-storage";

test("active timer snapshots restore timestamps and exclude logs/profile/pet", () => {
  const session = { subject: "数学" as const, topic: "比例", roomId: null, roomKind: "solo" as const, roomName: "ひとりの集中室", roomTheme: "garden" as const, capacity: 1, seat: "席 A1", timerMode: "free" as const, timerSeconds: 90, timerRunning: true, timerStartedAt: 1000, timerBreakSeconds: 0, timerBreakStartedAt: null };
  const raw = serializeActiveSession({ ...session, logs: "private", pet: "private" } as typeof session);
  assert.ok(!raw.includes("private"));
  const restored = parseActiveSession(raw, 61_000)!;
  assert.equal(restored.timerSeconds + (61_000 - restored.timerStartedAt!) / 1000, 150);
  assert.equal(parseActiveSession(JSON.stringify({ ...session, timerRunning: false, timerStartedAt: null }), 61_000)?.timerRunning, false);
  assert.equal(parseActiveSession(JSON.stringify({ ...session, timerStartedAt: 99_000 }), 61_000)?.timerRunning, false);
  assert.equal(parseActiveSession(JSON.stringify({ ...session, timerRunning: false, timerStartedAt: null, timerBreakStartedAt: 1000 }),61_000)?.timerBreakStartedAt,1000);
  assert.equal(parseActiveSession("broken"), null);
  assert.equal(parseActiveSession(JSON.stringify({ ...session, timerSeconds: -1 })), null);
  assert.notEqual(getActiveSessionStorageKey("a"),getActiveSessionStorageKey("b"));
});
