import assert from "node:assert/strict";
import { test } from "node:test";
import { calculatePetGrowth, getReflectionExperience, normalizePetProgress, parseReflectionAssessment, type ReflectionAssessment } from "../packages/study-core/src/index";
import { parseReflectionReply } from "../lib/reflection";
import { buildReflectionPayload } from "../lib/server/openai-reflection";

const assessment: ReflectionAssessment = { accuracy: "supported", specificity: "concrete", accuracyReason: "比例の関係が正しく説明されています。", specificityReason: "数値を使って対応を示しています。" };
test("quality XP uses accuracy and specificity independently, never keywords/length", () => {
  assert.equal(getReflectionExperience(assessment), 35);
  assert.equal(getReflectionExperience({ ...assessment, specificity: "partial" }), 30);
  assert.equal(getReflectionExperience({ ...assessment, specificity: "vague" }), 25);
  for (const accuracy of ["needs_review", "uncertain"] as const) {
    assert.equal(getReflectionExperience({ ...assessment, accuracy }), 10);
  }
  assert.equal(getReflectionExperience(null), 10);
  const pet = normalizePetProgress(undefined);
  assert.equal(calculatePetGrowth(pet, "2+2=4", assessment).experienceGained, 35);
  assert.equal(calculatePetGrowth(pet, "例えば。だから。関係。具体例。理由。".repeat(20)).experienceGained, 10);
  assert.equal(calculatePetGrowth(pet, "太陽は地球を回っています。", { ...assessment, accuracy: "needs_review" }).experienceGained, 10);
  assert.equal(calculatePetGrowth(pet, "").experienceGained, 0);
});

test("malformed, invented or empty-reason assessment cannot award a bonus", () => {
  assert.equal(parseReflectionAssessment({ ...assessment, accuracy: "100点" }), null);
  assert.equal(parseReflectionAssessment({ ...assessment, accuracyReason: " " }), null);
  assert.equal(parseReflectionAssessment({ ...assessment, specificityReason: "a".repeat(121) }), null);
  assert.equal(parseReflectionReply({ reaction: "ありがとう", question: "例は？", feedback: "", assessment: { accuracy: "supported" } }, "question"), null);
});

test("both-stage output schema requires content assessment and reasons", () => {
  const payload = buildReflectionPayload({ requestId: "unused", stage: "question", subject: "数学", topic: "加法", body: "2+2=4です。" });
  assert.ok(payload.text.format.schema.required.includes("assessment"));
  assert.deepEqual(payload.text.format.schema.properties.assessment.required, ["accuracy", "specificity", "accuracyReason", "specificityReason"]);
  assert.match(payload.instructions, /キーワードの有無では評価しない/);
  assert.match(payload.instructions, /訂正後を評価する/);
});
