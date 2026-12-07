import { studyCosmetics, defaultAvatarAppearance, normalizeAvatarAppearance, type AvatarAppearance } from "@manabi/study-core";

export type RoomPresence = {
  user_id: string;
  nickname: string;
  subject: string;
  topic: string;
  seat_id: string;
  is_studying: boolean;
  elapsed_minutes: number;
  today_study_minutes: number | null;
  pet_level: number;
  pet_species: "sprout" | "cloud" | "ember";
  avatar_cosmetic: string | null;
  pet_cosmetic: string | null;
  avatar_appearance: AvatarAppearance;
  share_study_details: boolean;
};

const subjects = ["数学", "英語", "理科", "国語", "社会", "その他"];
const avatarCosmetics = studyCosmetics.filter(item => item.category === "avatar").map(item => item.id);
const petCosmetics = studyCosmetics.filter(item => item.category === "pet").map(item => item.id);

export function sanitizePresence(value: unknown): RoomPresence | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (typeof item.user_id !== "string" || item.user_id.length > 64 ||
    typeof item.seat_id !== "string" || item.seat_id.length < 1 || item.seat_id.length > 20) return null;
  const nickname = typeof item.nickname === "string" ? item.nickname.trim().slice(0, 16) : "";
  const shareStudyDetails = item.share_study_details === true;
  const subject = shareStudyDetails && typeof item.subject === "string" && subjects.includes(item.subject) ? item.subject : "その他";
  const topic = shareStudyDetails && typeof item.topic === "string" ? item.topic.slice(0, 32) : "";
  const elapsed = shareStudyDetails && typeof item.elapsed_minutes === "number" && Number.isFinite(item.elapsed_minutes)
    ? Math.min(999_999, Math.max(0, Math.floor(item.elapsed_minutes)))
    : 0;
  const todayStudy = shareStudyDetails && typeof item.today_study_minutes === "number" && Number.isFinite(item.today_study_minutes)
    ? Math.min(999_999, Math.max(0, Math.floor(item.today_study_minutes)))
    : null;
  const petLevel = typeof item.pet_level === "number" && Number.isFinite(item.pet_level)
    ? Math.min(20, Math.max(1, Math.floor(item.pet_level)))
    : 1;
  const avatarCosmetic = typeof item.avatar_cosmetic === "string" && avatarCosmetics.includes(item.avatar_cosmetic) ? item.avatar_cosmetic : null;
  const petCosmetic = typeof item.pet_cosmetic === "string" && petCosmetics.includes(item.pet_cosmetic) ? item.pet_cosmetic : null;
  return {
    user_id: item.user_id,
    nickname: nickname || "まなび手",
    subject,
    topic,
    seat_id: item.seat_id,
    is_studying: item.is_studying === true,
    elapsed_minutes: elapsed,
    today_study_minutes: todayStudy,
    pet_level: petLevel,
    pet_species: item.pet_species === "cloud" || item.pet_species === "ember" ? item.pet_species : "sprout",
    avatar_cosmetic: avatarCosmetic,
    pet_cosmetic: petCosmetic,
    avatar_appearance: normalizeAvatarAppearance(item.avatar_appearance ?? defaultAvatarAppearance),
    share_study_details: shareStudyDetails,
  };
}
