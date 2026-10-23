import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizePetProgress, type PetProgress, type StudyRewardTransaction, type Subject } from "@manabi/study-core";

export type CloudStudyLog = {
  id: string;
  subject: Subject;
  topic: string;
  body: string;
  feedback?: string;
  createdAt: string;
  minutes: number;
  studySeconds?: number;
  saved: boolean;
  rewardPending?: boolean;
};

export async function loadStudyData(supabase: SupabaseClient, userId: string) {
  const [logsResult, petResult, transactionsResult] = await Promise.all([
    supabase.from("study_logs").select("id,subject,topic,body,feedback,created_at,minutes,study_seconds,saved,reward_points_awarded").eq("user_id", userId).order("created_at", { ascending: false }),
    supabase.from("pet_progress").select("level,experience,points,owned_cosmetics,equipped_avatar_cosmetic,equipped_pet_cosmetic,avatar_appearance,pet_species").eq("user_id", userId).maybeSingle(),
    supabase.from("study_point_transactions").select("id,transaction_type,amount,description,created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
  ]);
  if (logsResult.error) throw logsResult.error;
  if (petResult.error) throw petResult.error;
  if (transactionsResult.error) throw transactionsResult.error;
  const logs: CloudStudyLog[] = (logsResult.data ?? []).map((log) => ({
    id: log.id,
    subject: log.subject as Subject,
    topic: log.topic,
    body: log.body,
    feedback: log.feedback ?? "",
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

export async function saveStudyData(supabase: SupabaseClient, userId: string, logs: CloudStudyLog[], pet: PetProgress) {
  if (logs.length) {
    const { error } = await supabase.from("study_logs").upsert(logs.map((log) => ({
      id: log.id,
      user_id: userId,
      subject: log.subject,
      topic: log.topic,
      body: log.body,
      feedback: log.feedback ?? "",
      created_at: log.createdAt,
      minutes: log.minutes,
      study_seconds: log.studySeconds ?? log.minutes * 60,
      saved: log.saved,
      reward_points_awarded: log.rewardPending !== true,
    })), { onConflict: "id" });
    if (error) throw error;
  }

  const { error } = await supabase.from("pet_progress").upsert({
    user_id: userId,
    level: pet.level,
    experience: pet.experience,
    pet_species: pet.species,
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (error) throw error;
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
