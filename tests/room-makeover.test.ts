import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getRoomMakeoverStorageKey,
  parseRoomTheme,
  readRoomMakeoverTheme,
  roomMakeoverOptions,
} from "../lib/room-makeover";

test("room makeover accepts the four original sets and five shop sets", () => {
  assert.deepEqual(roomMakeoverOptions.map((option) => option.value), ["garden", "library", "evening", "cafe", "room-coast", "room-stars", "room-glasshouse", "room-atelier", "room-tea"]);
  for (const {value} of roomMakeoverOptions) assert.equal(parseRoomTheme(value), value);
  for (const value of [null, undefined, "", "seasonal", 1, {}, true]) assert.equal(parseRoomTheme(value), null);
});

test("room makeover storage is scoped and tolerates unavailable storage", () => {
  assert.equal(getRoomMakeoverStorageKey(null), "manabi-room-makeover-v1:local");
  assert.equal(getRoomMakeoverStorageKey("student-1"), "manabi-room-makeover-v1:student-1");
  assert.equal(readRoomMakeoverTheme({ getItem: () => "cafe" }, "theme"), "cafe");
  assert.equal(readRoomMakeoverTheme({ getItem: () => "unknown" }, "theme"), null);
  assert.equal(readRoomMakeoverTheme({ getItem() { throw new Error("Storage disabled"); } }, "theme"), null);
  assert.equal(readRoomMakeoverTheme(() => { throw new Error("Storage getter disabled"); }, "theme"), null);
  assert.equal(readRoomMakeoverTheme(() => ({ getItem: () => "library" }), "theme"), "library");
});
