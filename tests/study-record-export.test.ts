import assert from "node:assert/strict";
import { test } from "node:test";
import { exportStudyRecords } from "../lib/study-record-export";

test("record CSV has matching headers, real BOM/newlines, escaping and safe text cells", () => {
  const csv = exportStudyRecords([{ id: "test", subject: "数学", topic: '=HYPERLINK("example")', body: '一行目,"説明"\n二行目', minutes: 25, createdAt: "2026-11-19T00:00:00Z", assessment: { accuracy: "supported", specificity: "concrete", accuracyReason: "理由", specificityReason: "具体例" } }]);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  const header = csv.slice(1).split("\r\n")[0];
  assert.equal(header.split(",").length, 14);
  assert.ok(csv.includes('"正確性の理由"'));
  assert.ok(csv.includes('"\'=HYPERLINK(""example"")"'));
  assert.ok(csv.includes('"一行目,""説明""\n二行目"'));
  assert.ok(!csv.includes("\\uFEFF"));
  assert.equal(exportStudyRecords([]).split("\r\n").length, 1);
  const session = exportStudyRecords([{ id: "timed", subject: "理科", topic: "水溶液", body: "", minutes: 12, createdAt: "2026-11-19T00:00:00Z" }]);
  assert.match(session.split("\r\n")[1], /"理科","水溶液","12",""/);
});
