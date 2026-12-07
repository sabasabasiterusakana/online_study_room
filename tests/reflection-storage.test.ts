import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadStudyData, saveManualStudyLog, savePetSpecies, saveLessonReflection, type CloudStudyLog } from "../lib/supabase/study-data";

type Query = { table: string; columns?: string; rows?: Record<string, unknown>[] | Record<string, unknown> };
function fakeClient(handle: (query: Query) => { data?: unknown; error: { code: string } | null }) {
  return { from(table: string) {
    const query: Query = { table };
    const chain = {
      select(columns: string) { query.columns = columns; return chain; },
      eq() { return chain; }, order() { return chain; }, limit() { return chain; }, maybeSingle() { return chain; },
      upsert(rows: Query["rows"]) { query.rows = rows; return chain; },
      update(rows: Query["rows"]) { query.rows = rows; return chain; },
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

test("legacy saves omit duration, AI assessment and growth", async () => {
  const writes: Query[] = [];
  const client = fakeClient(query => { writes.push(query); return { error: null }; });
  await saveManualStudyLog(client, "owner", { ...log, studySeconds: 90 }, false);
  await saveManualStudyLog(client, "owner", log, true);
  assert.deepEqual(writes[0].rows, { id: log.id, user_id: "owner", subject: log.subject, topic: log.topic, body: log.body, saved: true });
  assert.deepEqual(writes[1].rows, { body: log.body, saved: true });
  assert.equal(writes.length, 2);
});

test("pet selection uses the authenticated species RPC", async () => {
  const client = { rpc(name: string, args: unknown) {
    assert.equal(name, "save_pet_species");
    assert.deepEqual(args, { p_species: "cloud" });
    return Promise.resolve({ error: null });
  } } as unknown as SupabaseClient;
  await savePetSpecies(client, "cloud");
});

test("conversation fields and trusted assessment are restored", async () => {
  const client = fakeClient((query) => {
    if (query.table !== "study_logs") return { data: query.table === "pet_progress" ? null : [], error: null };
    return { data: [{ id: log.id, subject: log.subject, topic: log.topic, body: log.body, feedback: "最後の返事", reaction: "最初の反応", question: "質問", answer: "回答", response_source: "openai", assessment: { accuracy: "supported", specificity: "concrete", accuracyReason: "主張の理由", specificityReason: "具体的な内容" }, created_at: log.createdAt, minutes: 1, saved: true }], error: null };
  });
  const result = await loadStudyData(client, "owner");
  assert.equal(result.logs[0].responseSource, "openai");
  assert.equal(result.logs[0].assessment?.specificity, "concrete");
});

test("reflection save forwards the review ID while discarding the browser assessment", async () => {
  const review = { accuracy: "supported", specificity: "concrete", accuracyReason: "Verified", specificityReason: "Example" } as const;
  const client = { rpc(name: string, args?: { p_log: Record<string, unknown> }) {
    if (name === "study_reward_version") return Promise.resolve({ data: 1, error: null });
    assert.equal(args?.p_log.reviewRequestId, "review-1");
    assert.equal(Object.hasOwn(args!.p_log, "assessment"), false);
    return Promise.resolve({ data: { level: 2, experience: 45, experienceGained: 10, levelsGained: 0, assessment: null }, error: null });
  } } as unknown as SupabaseClient;
  assert.equal((await saveLessonReflection(client, { ...log, assessment: review }, "review-1")).assessment, null);
});

test("reflection save requires trusted rewards migration and preserves network errors", async () => {
  const calls: string[] = [];
  const client = { rpc(name: string) { calls.push(name); return Promise.resolve({ data: null, error: { code: "PGRST202" } }); } } as unknown as SupabaseClient;
  await assert.rejects(saveLessonReflection(client,log), { code: "PGRST202" });
  assert.deepEqual(calls,["study_reward_version"]);
  const offline = { code: "NETWORK", message: "offline" };
  const networkClient = { rpc() { return Promise.resolve({ data:null,error:offline }); } } as unknown as SupabaseClient;
  await assert.rejects(saveLessonReflection(networkClient,log), error => error === offline);
});
