import type { LessonReflection } from "@manabi/study-core";

export function exportStudyRecords(logs: readonly (LessonReflection & { minutes: number })[]) {
  const headings = ["日付", "教科", "内容", "学習時間(分)", "ふりかえり", "ペットの反応", "質問", "回答", "フィードバック", "応答元", "正確性", "正確性の理由", "具体性", "具体性の理由"];
  const rows = logs.map(log => [
    new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo" }).format(new Date(log.createdAt)),
    log.subject, log.topic, log.minutes, log.body, log.reaction, log.question, log.answer,
    log.feedback, log.responseSource, log.assessment?.accuracy, log.assessment?.accuracyReason,
    log.assessment?.specificity, log.assessment?.specificityReason,
  ]);
  const cell = (value: unknown) => {
    const text = String(value ?? "");
    // Treat learning text as text when opened in a spreadsheet, including formulas.
    return `"${(/^[\s]*[=+@-]/u.test(text) ? "'" + text : text).replaceAll('"', '""')}"`;
  };
  return "\uFEFF" + [headings, ...rows].map(row => row.map(cell).join(",")).join("\r\n");
}
