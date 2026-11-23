import assert from "node:assert/strict";
import { test } from "node:test";
import { getPetNutrition, type Subject } from "../packages/study-core/src/index";
import { inviteRoomError, normalizeInviteCode, isOccupiedSeat } from "../lib/invite-room";

test("nutrition uses saved explanations, deduplicates retries and follows edits/deletions", () => {
  const log = { id: "one", subject: "数学" as Subject, body: "比例がわかった", saved: true };
  const result = getPetNutrition([log, log, { ...log, id: "empty", body: " " }, { ...log, id: "draft", saved: false }, { ...log, id: "english", subject: "英語" }]);
  assert.equal(result.find(n => n.subject === "数学")?.count, 1);
  assert.equal(result.find(n => n.subject === "英語")?.count, 1);
  assert.notEqual(result[0].name, result[1].name);
  assert.equal(getPetNutrition([{ ...log, subject: "理科" }]).find(n => n.subject === "数学")?.count, 0);
  assert.ok(getPetNutrition([]).every(n => n.count === 0));
});

test("invite codes accept pasted spacing, full-width letters and hyphens", () => {
  assert.equal(normalizeInviteCode(" ａｂｃｄ−１２３４ abcd-1234 abcd1234\n"), "ABCD1234ABCD1234ABCD1234");
  assert.match(inviteRoomError({ code: "PGRST202" }), /DB更新/);
  assert.match(inviteRoomError({ message: "Presence sharing is disabled" }), /在室共有/);
  assert.match(inviteRoomError({ message: "Invite code is invalid or expired" }), /有効期限/);
  assert.ok(isOccupiedSeat({ code: "23505", message: 'duplicate key value violates unique constraint "room_members_room_id_seat_id_key"' }));
  assert.ok(!isOccupiedSeat({ code: "23505", message: 'duplicate key value violates unique constraint "room_members_pkey"' }));
});
