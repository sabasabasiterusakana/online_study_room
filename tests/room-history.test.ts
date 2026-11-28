import assert from "node:assert/strict";
import { test } from "node:test";
import { parseRoomHistory, rememberRoom, roomHistoryKey, type RoomVisit } from "../lib/room-history";

const visit: RoomVisit = { kind: "open", id: "00000000-0000-0000-0000-000000000002", name: "図書館", capacity: 4, visitedAt: 1234 };

test("room history rejects malformed entries and never restores invitation credentials or learning text", () => {
  const raw = JSON.stringify([
    { ...visit, kind: "invite", invitationCode: "PRIVATE", body: "private study text" },
    { ...visit, id: "not-a-room-id" },
    { ...visit, capacity: 999 },
    { ...visit, name: "x".repeat(81) },
    { ...visit, visitedAt: -1 },
    null,
  ]);
  assert.deepEqual(parseRoomHistory(raw), [{ ...visit, kind: "invite" }]);
  assert.deepEqual(parseRoomHistory("invalid JSON"), []);
  assert.deepEqual(parseRoomHistory('{"kind":"solo"}'), []);
  assert.notEqual(roomHistoryKey("student-a"), roomHistoryKey("student-b"));
  assert.notEqual(roomHistoryKey(null), roomHistoryKey("student-a"));
});

test("revisiting a room promotes it without duplication and retains at most six rooms", () => {
  const visits = Array.from({ length: 8 }, (_, i) => ({ ...visit, id: `00000000-0000-0000-0000-00000000000${i}` }));
  const history = rememberRoom(visits, visits[3]);
  assert.equal(history.length, 6);
  assert.equal(history[0].id, visits[3].id);
  assert.equal(history.filter((entry) => entry.id === visits[3].id).length, 1);
  assert.equal(parseRoomHistory(JSON.stringify(visits)).length, 6);
});
