import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { handleReflection, ReflectionFailure, type ReflectionDependencies } from "../lib/server/reflection-service";
import { buildReflectionPayload, reflectionPayloadFits } from "../lib/server/openai-reflection";
import { parseReflectionRequest, parseReflectionReply, type ReflectionRequest } from "../lib/reflection";

const input = (): ReflectionRequest => ({ requestId: randomUUID(), stage: "question", subject: "数学", topic: "比例", body: "比例では、一方が2倍になると、もう一方も2倍になります。" });
const request = (body: unknown, origin = "http://localhost:3000") => new Request("http://localhost:3000/api/reflection", { method: "POST", headers: { origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });
function fixtures(overrides: Partial<ReflectionDependencies> = {}) {
  const calls = { reserve: 0, generate: 0 };
  const deps: ReflectionDependencies = {
    authenticate: async () => true,
    configured: () => true,
    reserve: async () => { calls.reserve++; return "allowed"; },
    validateSize: reflectionPayloadFits,
    storeReview: async () => {},
    generate: async (item) => { calls.generate++; return item.stage === "question" ? { reaction: "関係を説明してくれたね。", question: "例えばどんな数の組があるかな？", feedback: "" } : { reaction: "", question: "", feedback: "具体的な数を使うと関係が伝わるね。" }; },
    ...overrides,
  };
  return { calls, deps };
}

test("both reflection stages return structured replies without caching", async () => {
  const { deps, calls } = fixtures();
  const first = await handleReflection(request(input()), deps);
  const reply = await first.json();
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("Cache-Control"), "no-store");
  assert.equal(reply.source, "openai");
  const second = await handleReflection(request({ ...input(), stage: "feedback", question: reply.question, answer: "例えばxが1、2のとき、yが3、6です。" }), deps);
  assert.equal(second.status, 200);
  assert.ok((await second.json()).feedback);
  assert.deepEqual(calls, { reserve: 2, generate: 2 });
});

test("unauthenticated, wrong origin, unconfigured and invalid requests spend nothing", async () => {
  for (const options of [
    { overrides: { authenticate: async () => false }, payload: input(), origin: undefined, status: 401 },
    { overrides: {}, payload: input(), origin: "https://elsewhere.example", status: 403 },
    { overrides: { configured: () => false }, payload: input(), origin: undefined, status: 503 },
    { overrides: {}, payload: { ...input(), body: "あ".repeat(701) }, origin: undefined, status: 400 },
    { overrides: {}, payload: { ...input(), subject: "invalid" }, origin: undefined, status: 400 },
    { overrides: {}, payload: { ...input(), stage: "feedback", answer: "", question: "?" }, origin: undefined, status: 400 },
    { overrides: {}, payload: { ...input(), body: "あ".repeat(20_000) }, origin: undefined, status: 400 },
  ]) {
    const { deps, calls } = fixtures(options.overrides);
    assert.equal((await handleReflection(request(options.payload, options.origin), deps)).status, options.status);
    assert.deepEqual(calls, { reserve: 0, generate: 0 });
  }
});

test("invalid JSON is rejected before reserving", async () => {
  const { deps, calls } = fixtures();
  const response = await handleReflection(new Request("http://localhost:3000/api/reflection", { method: "POST", headers: { origin: "http://localhost:3000" }, body: "{" }), deps);
  assert.equal(response.status, 400);
  assert.equal(calls.reserve, 0);
});

test("only a validated provider assessment is stored before the API returns success", async () => {
  const assessment = { accuracy: "supported", specificity: "concrete", accuracyReason: "Verified", specificityReason: "Example" } as const;
  const payload = input();
  let stored = false;
  const { deps } = fixtures({
    generate: async () => ({ reaction: "OK", question: "Why?", feedback: "", assessment }),
    storeReview: async (input, reply) => {
      stored = input.requestId === payload.requestId && reply.assessment?.accuracy === "supported";
      throw new Error("database unavailable");
    },
  });
  const response = await handleReflection(request({ ...payload, assessment: { ...assessment, accuracy: "uncertain" } }), deps);
  assert.equal(stored, true);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "unavailable" });
});

test("daily, monthly, duplicate and missing migration never call OpenAI", async () => {
  for (const reason of ["daily_limit", "monthly_limit", "duplicate", "migration_required"] as const) {
    const { deps, calls } = fixtures({ reserve: async () => { if (reason === "migration_required") throw new ReflectionFailure(reason); return reason; } });
    const response = await handleReflection(request(input()), deps);
    assert.equal((await response.json()).error, reason);
    assert.equal(calls.generate, 0);
  }
});

test("timeouts, provider limits, key/model failures are returned without exception text", async () => {
  for (const code of ["timeout", "provider_limit", "key_invalid", "model_unavailable"]) {
    const { deps, calls } = fixtures({ generate: async () => { throw new ReflectionFailure(code); } });
    const response = await handleReflection(request(input()), deps);
    assert.equal((await response.json()).error, code);
    assert.equal(calls.reserve, 1);
  }
  const { deps } = fixtures({ generate: async () => { throw new Error("secret-key and submitted learning text"); } });
  const response = await handleReflection(request(input()), deps);
  assert.deepEqual(await response.json(), { error: "unavailable" });
});

test("empty/refused/incomplete or oversized structured replies are not accepted", () => {
  assert.equal(parseReflectionReply({ reaction: "", question: "", feedback: "" }, "question"), null);
  assert.equal(parseReflectionReply({ reaction: "ok", question: "?".repeat(201), feedback: "" }, "question"), null);
  assert.equal(parseReflectionReply({ reaction: "", question: "more?", feedback: "ok" }, "feedback"), null);
  assert.equal(parseReflectionRequest({ ...input(), requestId: "bad" }), null);
});

test("fixed model, store false, no tools, bounded output and prompt-injection separation", () => {
  const payload = buildReflectionPayload(input());
  assert.equal(payload.model, "gpt-6-luna");
  assert.equal(payload.store, false);
  assert.equal(payload.reasoning.effort, "none");
  assert.equal(payload.service_tier, "default");
  assert.equal(payload.max_output_tokens, 512);
  assert.equal(payload.text.format.strict, true);
  assert.equal("tools" in payload, false);
  assert.ok(reflectionPayloadFits({ ...input(), stage: "feedback", body: "あ".repeat(700), answer: "い".repeat(700), question: "う".repeat(200), topic: "え".repeat(120) }));
  assert.equal(reflectionPayloadFits({ ...input(), body: "あ".repeat(20_000) }), false);
});
