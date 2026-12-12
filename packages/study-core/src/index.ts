export const subjects = ["数学", "英語", "理科", "国語", "社会", "その他"] as const;
export type Subject = typeof subjects[number];
export { subjectNutrition, getPetNutrition, getPetSpeechStage } from "./pet-nutrition";
export { formatTokyoDay, getTokyoDay, getTokyoMidnight, getStudyDays, getStreakStartDay, getStudyStreak, type StudyStreak, type StreakPetMood } from "./study-streak";
export { getLocalStudyWeek, getRecordedStudySeconds, getTokyoWeekBounds, getSubjectDistribution } from "./study-statistics";

export type TimerMode = "free" | "pomodoro";

export type SessionStatus = "active" | "paused" | "completed";

export interface StudySession {
  id: string;
  userId: string;
  roomId: string;
  subject: Subject;
  topic: string;
  startedAt: string;
  endedAt?: string;
  durationSeconds: number;
  status: SessionStatus;
}

export interface LessonReflection {
  id: string;
  sessionId?: string;
  subject: Subject;
  topic: string;
  body: string;
  createdAt: string;
  feedback?: string;
  reaction?: string;
  question?: string;
  answer?: string;
  responseSource?: "openai" | "manual";
  assessment?: ReflectionAssessment | null;
}

export type ReflectionAssessment = {
  accuracy: "supported" | "needs_review" | "uncertain";
  specificity: "concrete" | "partial" | "vague";
  accuracyReason: string;
  specificityReason: string;
};

export function parseReflectionAssessment(value: unknown): ReflectionAssessment | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (!["supported", "needs_review", "uncertain"].includes(String(item.accuracy))
    || !["concrete", "partial", "vague"].includes(String(item.specificity))
    || typeof item.accuracyReason !== "string" || !item.accuracyReason.trim() || item.accuracyReason.length > 120
    || typeof item.specificityReason !== "string" || !item.specificityReason.trim() || item.specificityReason.length > 120) return null;
  return { accuracy: item.accuracy as ReflectionAssessment["accuracy"], specificity: item.specificity as ReflectionAssessment["specificity"], accuracyReason: item.accuracyReason.trim(), specificityReason: item.specificityReason.trim() };
}

export function getReflectionExperience(assessment?: ReflectionAssessment | null) {
  const checked = parseReflectionAssessment(assessment);
  // Concrete misinformation and uncertain claims must not earn a quality bonus.
  return 10 + (checked?.accuracy === "supported" ? 15 + (checked.specificity === "concrete" ? 10 : checked.specificity === "partial" ? 5 : 0) : 0);
}

export function getStudyTimeExperience(studySeconds = 0) {
  return Number.isFinite(studySeconds) ? Math.min(30, Math.max(0, Math.floor(studySeconds / 300))) : 0;
}

export interface PetProgress {
  species: PetSpecies;
  level: number;
  experience: number;
  points: number;
  ownedCosmetics: string[];
  equippedAvatarCosmetic: string | null;
  equippedPetCosmetic: string | null;
  transactions: StudyRewardTransaction[];
  avatarAppearance: AvatarAppearance;
}

export type PetSpecies = "sprout" | "cloud" | "ember";
export const petSpecies = [
  { value: "sprout", label: "まめ", description: "葉っぱが育つ植物の子" },
  { value: "cloud", label: "くも", description: "耳としっぽが育つ雲の子" },
  { value: "ember", label: "ぽか", description: "炎のたてがみが育つ火の子" },
] as const;

export type AvatarHairStyle = "short" | "mash" | "center" | "bob" | "semiLong" | "long" | "curly" | "fluffy";
export type AvatarFringeStyle = "natural" | "straight" | "split" | "side" | "none";
export type AvatarEyeStyle = "round" | "calm" | "narrow";
export type AvatarBrowStyle = "soft" | "straight" | "angled" | "none";
export type AvatarMouthStyle = "smile" | "line" | "open" | "none";
export type AvatarFaceShape = "soft" | "round" | "square" | "long";
export type AvatarOutfitStyle = "tee" | "hoodie" | "sweater" | "shirt" | "vest";
export type AvatarAccessoryStyle = "none" | "glasses" | "beanie" | "headband" | "hairpin" | "cap";
export type AvatarAppearance = {
  skinTone: string;
  shirtColor: string;
  hairColor: string;
  hairStyle: AvatarHairStyle;
  fringeStyle: AvatarFringeStyle;
  eyeStyle: AvatarEyeStyle;
  browStyle: AvatarBrowStyle;
  mouthStyle: AvatarMouthStyle;
  faceShape: AvatarFaceShape;
  outfitStyle: AvatarOutfitStyle;
  accessoryStyle: AvatarAccessoryStyle;
};

export const avatarSkinTones = [
  { label: "明るい", value: "#f4d1b5" },
  { label: "ナチュラル", value: "#e9b995" },
  { label: "あたたかい", value: "#c98767" },
  { label: "深みのある", value: "#875a46" },
] as const;
export const avatarShirtColors = [
  { label: "テラコッタ", value: "#d49a78" },
  { label: "セージ", value: "#8b9e83" },
  { label: "マスタード", value: "#d1ad66" },
  { label: "ブルーグレー", value: "#8498a1" },
  { label: "ローズ", value: "#ad8791" },
  { label: "ラベンダーグレー", value: "#756c89" },
] as const;
export const avatarHairColors = [
  { label: "こげ茶", value: "#4e4137" },
  { label: "栗色", value: "#78543b" },
  { label: "ハニー", value: "#d2a45d" },
  { label: "オリーブ", value: "#667b59" },
] as const;
export const avatarHairStyles: { label: string; value: AvatarHairStyle }[] = [
  { label: "ショート", value: "short" },
  { label: "マッシュ", value: "mash" },
  { label: "センター分け", value: "center" },
  { label: "ボブ", value: "bob" },
  { label: "セミロング", value: "semiLong" },
  { label: "ロング", value: "long" },
  { label: "くせ毛", value: "curly" },
  { label: "ふんわり", value: "fluffy" },
];
export const avatarFringeStyles: { label: string; value: AvatarFringeStyle }[] = [
  { label: "自然", value: "natural" }, { label: "まっすぐ", value: "straight" },
  { label: "分ける", value: "split" }, { label: "ななめ", value: "side" }, { label: "前髪なし", value: "none" },
];
export const avatarEyeStyles: { label: string; value: AvatarEyeStyle }[] = [
  { label: "まるい", value: "round" }, { label: "やさしい", value: "calm" }, { label: "すっきり", value: "narrow" },
];
export const avatarBrowStyles: { label: string; value: AvatarBrowStyle }[] = [
  { label: "やわらか", value: "soft" }, { label: "まっすぐ", value: "straight" }, { label: "きりっと", value: "angled" }, { label: "なし", value: "none" },
];
export const avatarMouthStyles: { label: string; value: AvatarMouthStyle }[] = [
  { label: "にっこり", value: "smile" }, { label: "シンプル", value: "line" }, { label: "おしゃべり", value: "open" }, { label: "なし", value: "none" },
];
export const avatarFaceShapes: { label: string; value: AvatarFaceShape }[] = [
  { label: "やわらか", value: "soft" }, { label: "まる", value: "round" }, { label: "しっかり", value: "square" }, { label: "すらり", value: "long" },
];
export const avatarOutfitStyles: { label: string; value: AvatarOutfitStyle }[] = [
  { label: "Tシャツ", value: "tee" }, { label: "パーカー", value: "hoodie" }, { label: "セーター", value: "sweater" }, { label: "シャツ", value: "shirt" }, { label: "ベスト", value: "vest" },
];
export const avatarAccessoryStyles: { label: string; value: AvatarAccessoryStyle }[] = [
  { label: "なし", value: "none" }, { label: "めがね", value: "glasses" }, { label: "ニット帽", value: "beanie" },
  { label: "ヘアバンド", value: "headband" }, { label: "ヘアピン", value: "hairpin" }, { label: "キャップ", value: "cap" },
];
export const defaultAvatarAppearance: AvatarAppearance = {
  skinTone: "#e9b995",
  shirtColor: "#d49a78",
  hairColor: "#4e4137",
  hairStyle: "short",
  fringeStyle: "natural",
  eyeStyle: "round",
  browStyle: "soft",
  mouthStyle: "smile",
  faceShape: "soft",
  outfitStyle: "tee",
  accessoryStyle: "none",
};

export function normalizeAvatarAppearance(value: unknown): AvatarAppearance {
  const item = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return {
    skinTone: avatarSkinTones.some((color) => color.value === item.skinTone) ? item.skinTone as string : defaultAvatarAppearance.skinTone,
    shirtColor: avatarShirtColors.some((color) => color.value === item.shirtColor) ? item.shirtColor as string : defaultAvatarAppearance.shirtColor,
    hairColor: avatarHairColors.some((color) => color.value === item.hairColor) ? item.hairColor as string : defaultAvatarAppearance.hairColor,
    hairStyle: avatarHairStyles.some((style) => style.value === item.hairStyle) ? item.hairStyle as AvatarHairStyle : defaultAvatarAppearance.hairStyle,
    fringeStyle: avatarFringeStyles.some((style) => style.value === item.fringeStyle) ? item.fringeStyle as AvatarFringeStyle : defaultAvatarAppearance.fringeStyle,
    eyeStyle: avatarEyeStyles.some((style) => style.value === item.eyeStyle) ? item.eyeStyle as AvatarEyeStyle : defaultAvatarAppearance.eyeStyle,
    browStyle: avatarBrowStyles.some((style) => style.value === item.browStyle) ? item.browStyle as AvatarBrowStyle : defaultAvatarAppearance.browStyle,
    mouthStyle: avatarMouthStyles.some((style) => style.value === item.mouthStyle) ? item.mouthStyle as AvatarMouthStyle : defaultAvatarAppearance.mouthStyle,
    faceShape: avatarFaceShapes.some((style) => style.value === item.faceShape) ? item.faceShape as AvatarFaceShape : defaultAvatarAppearance.faceShape,
    outfitStyle: avatarOutfitStyles.some((style) => style.value === item.outfitStyle) ? item.outfitStyle as AvatarOutfitStyle : defaultAvatarAppearance.outfitStyle,
    accessoryStyle: avatarAccessoryStyles.some((style) => style.value === item.accessoryStyle) ? item.accessoryStyle as AvatarAccessoryStyle : defaultAvatarAppearance.accessoryStyle,
  };
}

export interface StudyRewardTransaction {
  id: string;
  kind: "study" | "purchase" | "opening";
  amount: number;
  detail: string;
  createdAt: string;
}

export type CosmeticCategory = "avatar" | "pet" | "room";
export interface StudyCosmetic {
  id: string;
  category: CosmeticCategory;
  name: string;
  description: string;
  price: number;
  icon: string;
}

export const studyCosmetics: StudyCosmetic[] = [
  { id: "avatar-leaf-cap", category: "avatar", name: "わかばのぼうし", description: "小さな葉っぱをちょこんと飾る", price: 30, icon: "♧" },
  { id: "avatar-round-glasses", category: "avatar", name: "まるめがね", description: "勉強のおともに、やさしい丸めがね", price: 45, icon: "◎" },
  { id: "avatar-sun-pin", category: "avatar", name: "おひさまピン", description: "あたたかな色のヘアピン", price: 55, icon: "☼" },
  { id: "pet-flower-crown", category: "pet", name: "花かんむり", description: "まめの頭に小さな花が咲く", price: 30, icon: "✿" },
  { id: "pet-coral-scarf", category: "pet", name: "さんご色のスカーフ", description: "首もとを彩るやわらかなスカーフ", price: 45, icon: "〰" },
  { id: "pet-golden-sprout", category: "pet", name: "金色の新芽", description: "育ったまめに似合う金色の芽", price: 55, icon: "✳" },
  { id: "avatar-ink-beret", category: "avatar", name: "インク色のベレー", description: "紺のフェルトに小さなつまみ", price: 55, icon: "●" },
  { id: "avatar-straw-hat", category: "avatar", name: "麦わら帽子", description: "広いつばに若草色のリボン", price: 65, icon: "☀" },
  { id: "avatar-acorn-cap", category: "avatar", name: "どんぐり帽", description: "茶色い帽子に木の軸をひとつ", price: 50, icon: "♧" },
  { id: "avatar-cat-ears", category: "avatar", name: "ねこの耳飾り", description: "左右に並ぶ三角の耳", price: 60, icon: "△" },
  { id: "avatar-headphones", category: "avatar", name: "森色ヘッドホン", description: "深緑のイヤーパッドで耳を包む", price: 70, icon: "♫" },
  { id: "avatar-cherry-clip", category: "avatar", name: "さくらんぼクリップ", description: "赤い実がふたつ揺れる髪飾り", price: 35, icon: "🍒" },
  { id: "avatar-pencil-clip", category: "avatar", name: "えんぴつピン", description: "黄色いミニえんぴつを髪に留める", price: 35, icon: "✎" },
  { id: "avatar-blue-bow", category: "avatar", name: "空色リボン", description: "サイドを飾る水色の蝶結び", price: 40, icon: "🎀" },
  { id: "avatar-daisy", category: "avatar", name: "ひなぎくの髪留め", description: "白い花びらと黄色の花芯", price: 45, icon: "✿" },
  { id: "avatar-crystal", category: "avatar", name: "水晶の髪飾り", description: "青緑の小さな結晶を重ねる", price: 50, icon: "◇" },
  { id: "pet-bowtie", category: "pet", name: "蝶ネクタイ", description: "紺色の蝶結びでおめかし", price: 35, icon: "🎀" },
  { id: "pet-kerchief", category: "pet", name: "山吹の三角巾", description: "胸元に山吹色の三角スカーフ", price: 40, icon: "▽" },
  { id: "pet-bell", category: "pet", name: "すずの首輪", description: "赤い首輪に金のすず", price: 45, icon: "🔔" },
  { id: "pet-satchel", category: "pet", name: "旅のかばん", description: "斜めがけの小さな革かばん", price: 60, icon: "▣" },
  { id: "pet-medal", category: "pet", name: "星のメダル", description: "リボンから下がる金の星", price: 50, icon: "★" },
  { id: "pet-paper-hat", category: "pet", name: "折り紙かぶと", description: "折り目が見える青いかぶと", price: 55, icon: "△" },
  { id: "pet-berry", category: "pet", name: "木いちご飾り", description: "葉っぱに寄り添う赤い木の実", price: 35, icon: "🍓" },
  { id: "pet-sailor", category: "pet", name: "水兵のえり", description: "白い線の入った藍色のえり", price: 45, icon: "⚓" },
  { id: "pet-crown", category: "pet", name: "小さな王冠", description: "三つの山と緑の宝石", price: 70, icon: "♕" },
  { id: "pet-butterfly", category: "pet", name: "ちょうちょ飾り", description: "頭にとまった藤色のちょう", price: 50, icon: "🦋" },
  { id: "room-coast", category: "room", name: "海辺の読書室", description: "丸窓から海を望む木の部屋", price: 80, icon: "⚓" },
  { id: "room-stars", category: "room", name: "星見の書斎", description: "夜空に星座を描いた観測室", price: 100, icon: "✦" },
  { id: "room-glasshouse", category: "room", name: "植物標本室", description: "格子窓と葉の標本が並ぶ温室", price: 75, icon: "❧" },
  { id: "room-atelier", category: "room", name: "絵描きのアトリエ", description: "色見本とキャンバスのある工房", price: 85, icon: "🎨" },
  { id: "room-tea", category: "room", name: "庭の茶室", description: "障子越しの光と畳の自習室", price: 90, icon: "🍵" },
];

export function normalizePetProgress(value: Partial<PetProgress> | null | undefined): PetProgress {
  const ownedCosmetics = Array.isArray(value?.ownedCosmetics)
    ? [...new Set(value.ownedCosmetics.filter((id): id is string => typeof id === "string" && studyCosmetics.some((item) => item.id === id)))]
    : [];
  const equippedAvatarCosmetic = ownedCosmetics.includes(value?.equippedAvatarCosmetic ?? "") && studyCosmetics.some((item) => item.id === value?.equippedAvatarCosmetic && item.category === "avatar")
    ? value!.equippedAvatarCosmetic!
    : null;
  const equippedPetCosmetic = ownedCosmetics.includes(value?.equippedPetCosmetic ?? "") && studyCosmetics.some((item) => item.id === value?.equippedPetCosmetic && item.category === "pet")
    ? value!.equippedPetCosmetic!
    : null;
  return {
    species: (["sprout", "cloud", "ember"] as const).includes(value?.species as PetSpecies) ? value!.species! : "sprout",
    level: Math.max(1, Math.floor(value?.level ?? 2)),
    experience: Math.max(0, Math.floor(value?.experience ?? 35)),
    points: Math.max(0, Math.floor(value?.points ?? 0)),
    ownedCosmetics,
    equippedAvatarCosmetic,
    equippedPetCosmetic,
    avatarAppearance: normalizeAvatarAppearance(value?.avatarAppearance),
    transactions: Array.isArray(value?.transactions) ? value.transactions.filter((entry): entry is StudyRewardTransaction =>
      Boolean(entry) && typeof entry.id === "string" &&
      (entry.kind === "study" || entry.kind === "purchase" || entry.kind === "opening") &&
      typeof entry.amount === "number" && Number.isFinite(entry.amount) &&
      typeof entry.detail === "string" && typeof entry.createdAt === "string",
    ).slice(0, 50) : [],
  };
}

export function getStudyPoints(studySeconds: number): number {
  return Number.isFinite(studySeconds) ? Math.floor(Math.max(0, studySeconds) / 60) : 0;
}

export interface PetGrowthResult {
  progress: PetProgress;
  experienceGained: number;
  levelsGained: number;
}

export interface PomodoroPhase {
  phase: "focus" | "break";
  elapsedSeconds: number;
  durationSeconds: number;
  remainingSeconds: number;
}

const FOCUS_SECONDS = 25 * 60;
const BREAK_SECONDS = 5 * 60;

export function getSessionMinutes(durationSeconds: number): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return 0;
  return Math.max(1, Math.round(durationSeconds / 60));
}

/** Returns focused study seconds, excluding scheduled breaks in Pomodoro mode. */
export function getStudySeconds(totalSeconds: number, mode: TimerMode): number {
  const safeSeconds = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  if (mode === "free") return safeSeconds;
  const cycleSeconds = FOCUS_SECONDS + BREAK_SECONDS;
  const completeCycles = Math.floor(safeSeconds / cycleSeconds);
  const cyclePosition = safeSeconds % cycleSeconds;
  return completeCycles * FOCUS_SECONDS + Math.min(cyclePosition, FOCUS_SECONDS);
}

export function getPomodoroPhase(totalSeconds: number): PomodoroPhase {
  const safeSeconds = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  const cycleSeconds = FOCUS_SECONDS + BREAK_SECONDS;
  const cyclePosition = safeSeconds % cycleSeconds;
  const isBreak = cyclePosition >= FOCUS_SECONDS;
  const durationSeconds = isBreak ? BREAK_SECONDS : FOCUS_SECONDS;
  const elapsedSeconds = isBreak ? cyclePosition - FOCUS_SECONDS : cyclePosition;

  return {
    phase: isBreak ? "break" : "focus",
    elapsedSeconds,
    durationSeconds,
    remainingSeconds: durationSeconds - elapsedSeconds,
  };
}

export function getExperienceToNextLevel(level: number): number {
  return 100 + Math.max(0, level - 2) * 50;
}

/**
 * Awards a small, bounded amount for explaining a concept in the learner's own words.
 * Accuracy and specificity come from the AI's content assessment. Keywords,
 * sentence count and text length never earn bonuses. Unassessed records earn 10 XP.
 */
export function calculatePetGrowth(
  current: PetProgress,
  reflection: string,
  assessment?: ReflectionAssessment | null,
  studySeconds = 0,
): PetGrowthResult {
  const text = reflection.trim();
  if (!text) return { progress: current, experienceGained: 0, levelsGained: 0 };

  const experienceGained = getReflectionExperience(assessment) + getStudyTimeExperience(studySeconds);

  let level = Math.max(1, current.level);
  let experience = Math.max(0, current.experience) + experienceGained;
  let levelsGained = 0;
  let threshold = getExperienceToNextLevel(level);

  while (experience >= threshold) {
    experience -= threshold;
    level += 1;
    levelsGained += 1;
    threshold = getExperienceToNextLevel(level);
  }

  return {
    progress: { ...current, level, experience },
    experienceGained,
    levelsGained,
  };
}
