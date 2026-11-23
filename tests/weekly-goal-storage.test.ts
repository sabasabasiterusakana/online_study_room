import assert from "node:assert/strict";
import { test } from "node:test";
import { parseWeeklyGoal, readWeeklyGoal } from "../lib/weekly-goal-storage";

test("weekly goals tolerate disabled storage and reject invalid cached values", () => {
  assert.equal(readWeeklyGoal({ getItem() { throw new Error("Storage disabled"); } }, "goal"), null);
  assert.equal(readWeeklyGoal(() => { throw new Error("Storage getter blocked"); }, "goal"), null);
  for (const value of [null,undefined,"none","", "NaN", "Infinity", -15, 16, 10095, {}, true]) assert.equal(parseWeeklyGoal(value),null);
  for (const value of ["15", 180, "10080"]) assert.equal(parseWeeklyGoal(value),Number(value));
});
