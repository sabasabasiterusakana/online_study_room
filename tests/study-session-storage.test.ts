import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveSessionStorageKey, getElapsedTimerSeconds, getRoomSeatOptions, hasActiveTimer, parseActiveSession, serializeActiveSession } from "../lib/study-session-storage";
import { studyTimer } from "../lib/supabase/study-data";

test("active timer snapshots restore timestamps and exclude logs/profile/pet", () => {
  const session = { subject: "数学" as const, topic: "比例", roomId: null, roomKind: "solo" as const, roomName: "ひとりの集中室", roomTheme: "garden" as const, capacity: 1, seat: "席 A1", timerMode: "free" as const, timerSeconds: 90, timerRunning: true, timerStartedAt: 1000, timerBreakSeconds: 0, timerBreakStartedAt: null };
  const raw = serializeActiveSession({ ...session, logs: "private", pet: "private" } as typeof session, "timer-id");
  assert.ok(!raw.includes("private"));
  const restored = parseActiveSession(raw, 61_000)!;
  assert.equal(restored.timerId, "timer-id");
  assert.equal(parseActiveSession(serializeActiveSession(session), 61_000)?.timerId, undefined);
  assert.equal(restored.timerSeconds + (61_000 - restored.timerStartedAt!) / 1000, 150);
  assert.equal(parseActiveSession(JSON.stringify({ ...session, timerRunning: false, timerStartedAt: null }), 61_000)?.timerRunning, false);
  assert.equal(parseActiveSession(JSON.stringify({ ...session, timerStartedAt: 99_000 }), 61_000)?.timerRunning, false);
  assert.equal(parseActiveSession(JSON.stringify({ ...session, timerRunning: false, timerStartedAt: null, timerBreakStartedAt: 1000 }),61_000)?.timerBreakStartedAt,1000);
  assert.equal(parseActiveSession("broken"), null);
  assert.equal(parseActiveSession(JSON.stringify({ ...session, timerSeconds: -1 })), null);
  assert.notEqual(getActiveSessionStorageKey("a"),getActiveSessionStorageKey("b"));
});

test("paused study and manual breaks remain resumable, but completed timers do not", () => {
  const stopped = { timerRunning: false, timerSeconds: 0, timerBreakStartedAt: null, timerBreakSeconds: 0 };
  assert.equal(hasActiveTimer(stopped), false);
  assert.equal(hasActiveTimer({ ...stopped, timerRunning: true }), true);
  assert.equal(hasActiveTimer({ ...stopped, timerSeconds: 90 }), true);
  assert.equal(hasActiveTimer({ ...stopped, timerBreakStartedAt: 1000 }), true);
  assert.equal(hasActiveTimer({ ...stopped, timerBreakSeconds: 30 }), true);
});

test("ending after a delayed request uses current timestamps rather than a stale rendered clock", () => {
  const running = { timerSeconds: 30, timerRunning: true, timerStartedAt: 1000 };
  assert.equal(getElapsedTimerSeconds(running, 61_000), 90);
  assert.equal(getElapsedTimerSeconds(running, 91_000), 120);
  assert.equal(getElapsedTimerSeconds({ ...running, timerRunning: false }, 91_000), 30);
  assert.equal(getElapsedTimerSeconds({ ...running, timerStartedAt: 100_000 }, 91_000), 30);
});

test("restoration canonicalizes legacy seats and never resumes study and a manual break together", () => {
  const session = { subject: "数学", topic: "比例", roomId: "00000000-0000-0000-0000-000000000001", roomKind: "open", roomName: "部屋", roomTheme: "garden", capacity: 4, seat: "窓ぎわ A2", timerMode: "free", timerSeconds: 90, timerRunning: true, timerStartedAt: 1000, timerBreakSeconds: 0, timerBreakStartedAt: 1000 };
  const restored = parseActiveSession(JSON.stringify(session), 61_000)!;
  assert.equal(restored.seat, "席 A2");
  assert.equal(restored.timerRunning, false);
  assert.equal(restored.timerStartedAt, null);
  assert.equal(restored.timerBreakStartedAt, 1000);
  const solo = parseActiveSession(JSON.stringify({ ...session, roomKind: "solo", capacity: 1 }), 61_000)!;
  assert.equal(solo.seat, "S01");
  const pomodoro = parseActiveSession(JSON.stringify({ ...session, timerMode: "pomodoro", timerBreakSeconds: 30 }), 61_000)!;
  assert.equal(pomodoro.timerBreakStartedAt, null);
  assert.equal(pomodoro.timerBreakSeconds, 0);
  assert.equal(pomodoro.timerRunning, true);
  assert.equal(parseActiveSession(JSON.stringify({ ...session, capacity: 1 })), null);
  assert.equal(getRoomSeatOptions(999).length, 0);
});

test("an incomplete server reply does not look like a confirmed stop", async () => {
  const client = (data: unknown) => ({
    rpc: () => ({ abortSignal: () => Promise.resolve({ data, error: null }) }),
  }) as unknown as SupabaseClient;
  await assert.rejects(studyTimer(client({}), "status"), /Invalid timer response/);
  await assert.rejects(studyTimer(client({ timer: { id: "timer", elapsedMs: -1 } }), "status"), /Invalid timer response/);
  await assert.rejects(studyTimer(client({ log: null }), "status"), /Invalid timer response/);
  await assert.rejects(studyTimer(client({ log: {} }), "finish"), /Invalid timer response/);
  const offline = { code: "NETWORK_ERROR" };
  const disconnected = { rpc: () => ({ abortSignal: async () => ({ data: null, error: offline }) }) } as unknown as SupabaseClient;
  await assert.rejects(studyTimer(disconnected, "status"), error => error === offline);
  assert.equal((await studyTimer(client({ timer: null }), "status")).timer, null);
  const timer = { id: "timer", mode: "free", status: "paused", version: 1, elapsedMs: 90_000, phaseAgeMs: 400, subject: "理科", topic: "水溶液", roomId: null };
  assert.deepEqual((await studyTimer(client({ timer }), "status")).timer, timer);
  assert.equal((await studyTimer(client({ log: null }), "finish")).finished, true);
  const receipt = await studyTimer(client({ log: {
    id: "saved-session", subject: "数学", topic: "比例", body: "",
    created_at: "2026-12-02T00:00:00Z", minutes: 2, study_seconds: 90, saved: false,
  } }), "finish");
  assert.equal(receipt.log?.studySeconds, 90);
});
