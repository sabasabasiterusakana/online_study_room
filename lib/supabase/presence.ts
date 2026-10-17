export type RoomPresence = {
  user_id: string;
  nickname: string;
  subject: string;
  topic: string;
  seat_id: string;
  is_studying: boolean;
  elapsed_minutes: number;
  share_study_details: boolean;
};

const subjects = ["数学", "英語", "理科", "国語", "社会", "その他"];

export function sanitizePresence(value: unknown): RoomPresence | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (typeof item.user_id !== "string" || item.user_id.length > 64 ||
    typeof item.seat_id !== "string" || item.seat_id.length < 1 || item.seat_id.length > 20) return null;
  const nickname = typeof item.nickname === "string" ? item.nickname.trim().slice(0, 16) : "";
  const shareStudyDetails = item.share_study_details === true;
  const subject = shareStudyDetails && typeof item.subject === "string" && subjects.includes(item.subject) ? item.subject : "その他";
  const topic = shareStudyDetails && typeof item.topic === "string" ? item.topic.slice(0, 32) : "";
  const elapsed = typeof item.elapsed_minutes === "number" && Number.isFinite(item.elapsed_minutes)
    ? Math.min(999_999, Math.max(0, Math.floor(item.elapsed_minutes)))
    : 0;
  return {
    user_id: item.user_id,
    nickname: nickname || "まなび手",
    subject,
    topic,
    seat_id: item.seat_id,
    is_studying: item.is_studying === true,
    elapsed_minutes: elapsed,
    share_study_details: shareStudyDetails,
  };
}
