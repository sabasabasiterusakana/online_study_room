import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizePetProgress } from "../packages/study-core/src/index";
import { loadStudyData, saveStudyData, saveLessonReflection, type CloudStudyLog } from "../lib/supabase/study-data";

type Query = { table: string; columns?: string; rows?: Record<string, unknown>[] | Record<string, unknown> };
function fakeClient(handle: (query: Query) => { data?: unknown; error: { code: string } | null }) {
  return { from(table: string) {
    const query: Query = { table };
    const chain = {
      select(columns: string) { query.columns = columns; return chain; },
      eq() { return chain; }, order() { return chain; }, limit() { return chain; }, maybeSingle() { return chain; },
      upsert(rows: Query["rows"]) { query.rows = rows; return chain; },
      then(resolve: (value: unknown) => unknown) { return Promise.resolve(handle(query)).then(resolve); },
    };
    return chain;
  } } as unknown as SupabaseClient;
}
const log: CloudStudyLog = { id: "log-1", subject: "数学", topic: "比例", body: "自分の言葉で説明しました。", minutes: 1, createdAt: "2026-10-26T00:00:00Z", saved: true, responseSource: "manual" };

test("old DB loads old records without conversation columns", async () => {
  const columns: string[] = [];
  const client = fakeClient((query) => {
    if (query.table !== "study_logs") return { data: query.table === "pet_progress" ? null : [], error: null };
    columns.push(query.columns!);
    if (query.columns!.includes("reaction")) return { error: { code: "42703" } };
    return { data: [{ id: log.id, subject: log.subject, topic: log.topic, body: log.body, feedback: "以前の返事", minutes: 1, created_at: log.createdAt, saved: true }], error: null };
  });
  const result = await loadStudyData(client, "owner");
  assert.equal(result.logs[0].feedback, "以前の返事");
  assert.equal(result.logs[0].answer, "");
  assert.equal(columns.length, 3);
});

test("old DB manual save retries the legacy columns", async () => {
  const attempts: Query[] = [];
  const client = fakeClient((query) => {
    attempts.push(query);
    if (query.table === "study_logs" && Array.isArray(query.rows) && "reaction" in query.rows[0]) return { error: { code: "PGRST204" } };
    return { error: null };
  });
  await saveStudyData(client, "owner", [log], normalizePetProgress(undefined));
  const writes = attempts.filter((query) => query.table === "study_logs");
  assert.equal(writes.length, 3);
  assert.equal("reaction" in (writes[2].rows as Record<string, unknown>[])[0], false);
});

test("AI conversations are never silently discarded on an old DB", async () => {
  let attempts = 0;
  const client = fakeClient(() => { attempts++; return { error: { code: "PGRST204" } }; });
  await assert.rejects(saveStudyData(client, "owner", [{ ...log, responseSource: "openai", question: "例を教えて？" }], normalizePetProgress(undefined)));
  assert.equal(attempts, 2);
});

test("conversation fields are restored and sent back on saves", async () => {
  let saved: Record<string, unknown> | undefined;
  const client = fakeClient((query) => {
    if (query.rows) {
      if (query.table === "study_logs") saved = (query.rows as Record<string, unknown>[])[0];
      return { error: null };
    }
    if (query.table !== "study_logs") return { data: query.table === "pet_progress" ? null : [], error: null };
    return { data: [{ id: log.id, subject: log.subject, topic: log.topic, body: log.body, feedback: "最後の返事", reaction: "最初の反応", question: "質問", answer: "回答", response_source: "openai", assessment: { accuracy: "supported", specificity: "concrete", accuracyReason: "主張の理由", specificityReason: "具体的な内容" }, created_at: log.createdAt, minutes: 1, saved: true }], error: null };
  });
  const result = await loadStudyData(client, "owner");
  await saveStudyData(client, "owner", result.logs, result.pet);
  assert.equal(saved?.answer, "回答");
  assert.equal(saved?.question, "質問");
  assert.equal(saved?.feedback, "最後の返事");
  assert.equal(saved?.response_source, "openai");
  assert.deepEqual(saved?.assessment, result.logs[0].assessment);
});

test("background persistence never overwrites reflection XP", async () => {
  let savedPet: Record<string, unknown> | undefined;
  const client = fakeClient((query) => { if (query.table === "pet_progress") savedPet = query.rows as Record<string, unknown>; return { error: null }; });
  await saveStudyData(client, "owner", [], normalizePetProgress(undefined), { preserveGrowth: true });
  assert.equal("level" in savedPet!, false);
  assert.equal("experience" in savedPet!, false);
  assert.equal(savedPet?.user_id, "owner");
});

test("quality assessment is not silently discarded when its migration is missing", async () => {
  let attempts = 0;
  const client = fakeClient(() => { attempts++; return { error: { code: "PGRST204" } }; });
  await assert.rejects(saveStudyData(client, "owner", [{ ...log, responseSource: "openai", assessment: { accuracy: "supported", specificity: "concrete", accuracyReason: "内容の理由", specificityReason: "具体性の理由" } }], normalizePetProgress(undefined)));
  assert.equal(attempts, 1);
});

test("reflection save checks time-XP migration and preserves network errors", async () => {
  const calls: string[] = [];
  const client = { rpc(name: string) { calls.push(name); return Promise.resolve({ data: null, error: { code: "PGRST202" } }); } } as unknown as SupabaseClient;
  await assert.rejects(saveLessonReflection(client,log), /Time XP migration required/);
  assert.deepEqual(calls,["reflection_time_version"]);
  const offline = { code: "NETWORK", message: "offline" };
  const networkClient = { rpc() { return Promise.resolve({ data:null,error:offline }); } } as unknown as SupabaseClient;
  await assert.rejects(saveLessonReflection(networkClient,log), error => error === offline);
});
