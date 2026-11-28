import assert from "node:assert/strict";
import { test } from "node:test";
import { createSerialTaskQueue } from "../lib/serial-task-queue";

test("seat changes and room cleanup finish before re-entry even with delayed requests", async () => {
  const queue = createSerialTaskQueue(), events: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const move = queue(async () => { events.push("move-start"); await gate; events.push("move-finish"); });
  const leave = queue(async () => { events.push("leave"); });
  const join = queue(async () => { events.push("join"); });
  await Promise.resolve();
  assert.deepEqual(events, ["move-start"]);
  release();
  await Promise.all([move, leave, join]);
  assert.deepEqual(events, ["move-start", "move-finish", "leave", "join"]);
});

test("a failed request does not poison subsequent cleanup or the next join", async () => {
  const queue = createSerialTaskQueue();
  await assert.rejects(queue(async () => { throw new Error("offline"); }), /offline/);
  assert.equal(await queue(async () => "cleaned"), "cleaned");
  assert.equal(await queue(async () => "joined"), "joined");
});
