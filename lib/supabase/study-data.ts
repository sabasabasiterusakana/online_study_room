import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizePetProgress, parseReflectionAssessment, type ReflectionAssessment, type LessonReflection, type PetProgress, type StudyRewardTransaction, type Subject } from "@manabi/study-core";

export type CloudStudyLog = {
  id: string;
  subject: Subject;
  topic: string;
  body: string;
  feedback?: string;
  reaction?: string;
  question?: string;
  answer?: string;
  responseSource?: "openai" | "manual";
  assessment?: ReflectionAssessment | null;
  createdAt: string;
  minutes: number;
  studySeconds?: number;
  saved: boolean;
  rewardPending?: boolean;
};

const logColumns = "id,subject,topic,body,feedback,created_at,minutes,study_seconds,saved,reward_points_awarded";
function missingConversationColumns(error: { code?: string } | null) {
  return error?.code === "42703" || error?.code === "PGRST204";
}

async function loadLogs(supabase: SupabaseClient, userId: string) {
  const result = await supabase.from("study_logs").select(`${logColumns},reaction,question,answer,response_source,assessment`).eq("user_id", userId).order("created_at", { ascending: false });
  if (!missingConversationColumns(result.error)) return result;
  const conversationResult = await supabase.from("study_logs").select(`${logColumns},reaction,question,answer,response_source`).eq("user_id", userId).order("created_at", { ascending: false });
  if (!missingConversationColumns(conversationResult.error)) return conversationResult;
  return supabase.from("study_logs").select(logColumns).eq("user_id", userId).order("created_at", { ascending: false });
}

export async function loadStudyData(supabase: SupabaseClient, userId: string) {
  const [logsResult, petResult, transactionsResult] = await Promise.all([
    loadLogs(supabase, userId),
    supabase.from("pet_progress").select("level,experience,points,owned_cosmetics,equipped_avatar_cosmetic,equipped_pet_cosmetic,avatar_appearance,pet_species").eq("user_id", userId).maybeSingle(),
    supabase.from("study_point_transactions").select("id,transaction_type,amount,description,created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
  ]);
  if (logsResult.error) throw logsResult.error;
  if (petResult.error) throw petResult.error;
  if (transactionsResult.error) throw transactionsResult.error;
  const rows = (logsResult.data ?? []) as unknown as Array<{ id: string; subject: string; topic: string; body: string; feedback: string; created_at: string; minutes: number; study_seconds: number; saved: boolean; reward_points_awarded: boolean; reaction?: string; question?: string; answer?: string; response_source?: "openai" | "manual"; assessment?: unknown }>;
  const logs: CloudStudyLog[] = rows.map((log) => ({
    id: log.id,
    subject: log.subject as Subject,
    topic: log.topic,
    body: log.body,
    feedback: log.feedback ?? "",
    reaction: log.reaction ?? "",
    question: log.question ?? "",
    answer: log.answer ?? "",
    responseSource: log.response_source,
    assessment: parseReflectionAssessment(log.assessment),
    createdAt: log.created_at,
    minutes: log.minutes,
    studySeconds: log.study_seconds,
    saved: log.saved,
    rewardPending: log.minutes > 0 && log.reward_points_awarded === false,
  }));
  const transactions: StudyRewardTransaction[] = (transactionsResult.data ?? []).map((transaction) => ({
    id: transaction.id,
    kind: transaction.transaction_type === "study" ? "study" : transaction.transaction_type === "purchase" ? "purchase" : "opening",
    amount: transaction.amount,
    detail: transaction.description,
    createdAt: transaction.created_at,
  }));
  const pet: PetProgress = normalizePetProgress(petResult.data ? {
    species: petResult.data.pet_species,
    level: petResult.data.level,
    experience: petResult.data.experience,
    points: petResult.data.points,
    ownedCosmetics: petResult.data.owned_cosmetics,
    equippedAvatarCosmetic: petResult.data.equipped_avatar_cosmetic,
    equippedPetCosmetic: petResult.data.equipped_pet_cosmetic,
    avatarAppearance: petResult.data.avatar_appearance,
    transactions,
  } : undefined);
  return { logs, pet };
}

export async function saveStudyData(supabase: SupabaseClient, userId: string, logs: CloudStudyLog[], pet: PetProgress, options: { preserveGrowth?: boolean } = {}) {
  if (logs.length) {
    const rows = logs.map((log) => ({
      id: log.id,
      user_id: userId,
      subject: log.subject,
      topic: log.topic,
      body: log.body,
      feedback: log.feedback ?? "",
      reaction: log.reaction ?? "",
      question: log.question ?? "",
      answer: log.answer ?? "",
      response_source: log.responseSource ?? null,
      assessment: log.assessment ?? null,
      created_at: log.createdAt,
      minutes: log.minutes,
      study_seconds: log.studySeconds ?? log.minutes * 60,
      saved: log.saved,
      reward_points_awarded: log.rewardPending !== true,
    }));
    let { error } = await supabase.from("study_logs").upsert(rows, { onConflict: "id" });
    if (missingConversationColumns(error) && !logs.some((log) => log.assessment)) {
      ({ error } = await supabase.from("study_logs").upsert(rows.map(({ assessment, ...conversation }) => conversation), { onConflict: "id" }));
    }
    if (missingConversationColumns(error) && !logs.some((log) => log.reaction || log.question || log.answer || log.responseSource === "openai")) {
      // Keep manual recording available before the AI migration is applied.
      ({ error } = await supabase.from("study_logs").upsert(rows.map(({ assessment, reaction, question, answer, response_source, ...legacy }) => legacy), { onConflict: "id" }));
    }
    if (error) throw error;
  }

  const { error } = await supabase.from("pet_progress").upsert({
    user_id: userId,
    ...(options.preserveGrowth ? {} : { level: pet.level, experience: pet.experience }),
    pet_species: pet.species,
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (error) throw error;
}

export async function saveLessonReflection(supabase: SupabaseClient, log: LessonReflection) {
  const timeVersion = await supabase.rpc("reflection_time_version");
  if (timeVersion.error) {
    if (["PGRST202", "42883"].includes(timeVersion.error.code)) throw new Error("Time XP migration required");
    throw timeVersion.error;
  }
  if (timeVersion.data !== 1) throw new Error("Time XP migration required");
  const quality = await supabase.rpc("reflection_quality_version");
  if (quality.error) throw quality.error;
  if (quality.data !== 1) throw { code: "PGRST202", message: "Quality migration required" };
  const { data, error } = await supabase.rpc("save_lesson_reflection", { p_log: log });
  if (error) throw error;
  if (!data || ![data.level, data.experience, data.experienceGained, data.levelsGained].every((value) => Number.isFinite(value))) throw new Error("Invalid save result");
  return data as { level: number; experience: number; experienceGained: number; levelsGained: number };
}

export async function loadStudyRewards(supabase: SupabaseClient, userId: string) {
  const [petResult, transactionsResult] = await Promise.all([
    supabase.from("pet_progress").select("level,experience,points,owned_cosmetics,equipped_avatar_cosmetic,equipped_pet_cosmetic,avatar_appearance,pet_species").eq("user_id", userId).maybeSingle(),
    supabase.from("study_point_transactions").select("id,transaction_type,amount,description,created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
  ]);
  if (petResult.error) throw petResult.error;
  if (transactionsResult.error) throw transactionsResult.error;
  const transactions: StudyRewardTransaction[] = (transactionsResult.data ?? []).map((transaction) => ({
    id: transaction.id,
    kind: transaction.transaction_type === "study" ? "study" : transaction.transaction_type === "purchase" ? "purchase" : "opening",
    amount: transaction.amount,
    detail: transaction.description,
    createdAt: transaction.created_at,
  }));
  const pet = normalizePetProgress(petResult.data ? {
    species: petResult.data.pet_species,
    level: petResult.data.level,
    experience: petResult.data.experience,
    points: petResult.data.points,
    ownedCosmetics: petResult.data.owned_cosmetics,
    equippedAvatarCosmetic: petResult.data.equipped_avatar_cosmetic,
    equippedPetCosmetic: petResult.data.equipped_pet_cosmetic,
    avatarAppearance: petResult.data.avatar_appearance,
    transactions,
  } : { transactions });
  return {
    points: pet.points,
    ownedCosmetics: pet.ownedCosmetics,
    equippedAvatarCosmetic: pet.equippedAvatarCosmetic,
    equippedPetCosmetic: pet.equippedPetCosmetic,
    avatarAppearance: pet.avatarAppearance,
    transactions: pet.transactions,
  };
}

export async function deleteStudyLog(supabase: SupabaseClient, userId: string, logId: string) {
  const { error } = await supabase.from("study_logs").delete().eq("user_id", userId).eq("id", logId);
  if (error) throw error;
}
