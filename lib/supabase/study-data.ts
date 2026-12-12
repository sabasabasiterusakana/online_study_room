import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizePetProgress, parseReflectionAssessment, subjects, type ReflectionAssessment, type LessonReflection, type PetProgress, type StudyRewardTransaction, type Subject, type TimerMode } from "@manabi/study-core";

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
};

const logColumns = "id,subject,topic,body,feedback,created_at,minutes,study_seconds,saved";
function missingConversationColumns(error: { code?: string } | null) {
  return error?.code === "42703" || error?.code === "PGRST204";
}

async function loadLogs(supabase: SupabaseClient, userId: string, logId?: string) {
  const query = (columns: string) => {
    const logs = supabase.from("study_logs").select(columns).eq("user_id", userId).order("created_at", { ascending: false });
    return logId ? logs.eq("id", logId) : logs;
  };
  const result = await query(`${logColumns},reaction,question,answer,response_source,assessment`);
  if (!missingConversationColumns(result.error)) return result;
  const conversationResult = await query(`${logColumns},reaction,question,answer,response_source`);
  if (!missingConversationColumns(conversationResult.error)) return conversationResult;
  return query(logColumns);
}

function parseStudyLog(log: unknown): CloudStudyLog {
  const row = log as { id: string; subject: Subject; topic: string; body: string; feedback?: string; created_at: string; minutes: number; study_seconds: number; saved: boolean; reaction?: string; question?: string; answer?: string; response_source?: "openai" | "manual"; assessment?: unknown };
  return {
    id: row.id, subject: row.subject, topic: row.topic, body: row.body, createdAt: row.created_at,
    minutes: row.minutes, studySeconds: row.study_seconds, saved: row.saved,
    feedback: row.feedback ?? "", reaction: row.reaction ?? "", question: row.question ?? "", answer: row.answer ?? "",
    responseSource: row.response_source, assessment: parseReflectionAssessment(row.assessment),
  };
}

export async function loadStudyLog(supabase: SupabaseClient, userId: string, logId: string) {
  const { data, error } = await loadLogs(supabase, userId, logId);
  if (error) throw error;
  return data?.length ? parseStudyLog(data[0]) : null;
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
  const logs = (logsResult.data ?? []).map(parseStudyLog);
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

export function missingStudyMigration(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error
    && (error.code === "PGRST202" || error.code === "42883");
}

export async function saveManualStudyLog(supabase: SupabaseClient, userId: string, log: CloudStudyLog, existing: boolean) {
  const { error } = existing
    ? await supabase.from("study_logs").update({ body: log.body, saved: true }).eq("id", log.id).eq("user_id", userId)
    : await supabase.from("study_logs").upsert({
      id: log.id, user_id: userId, subject: log.subject, topic: log.topic, body: log.body, saved: true,
    }, { onConflict: "id", ignoreDuplicates: true });
  if (error) throw error;
}

export async function savePetSpecies(supabase: SupabaseClient, species: PetProgress["species"]) {
  const { error } = await supabase.rpc("save_pet_species", { p_species: species });
  if (error) throw error;
}

export async function saveLessonReflection(supabase: SupabaseClient, log: LessonReflection, reviewRequestId?: string) {
  const version = await supabase.rpc("study_reward_version");
  if (version.error) throw version.error;
  if (version.data !== 1) throw { code: "PGRST202" };
  const { id, subject, topic, body, feedback, reaction, question, answer, responseSource } = log;
  const { data, error } = await supabase.rpc("save_lesson_reflection", { p_log: {
    id, subject, topic, body, feedback, reaction, question, answer, responseSource, reviewRequestId,
  } });
  if (error) throw error;
  if (!data || ![data.level, data.experience, data.experienceGained, data.levelsGained].every(Number.isFinite)) throw new Error("Invalid save result");
  return { level: Number(data.level), experience: Number(data.experience), experienceGained: Number(data.experienceGained),
    levelsGained: Number(data.levelsGained), assessment: parseReflectionAssessment(data.assessment),
    dailyXpLimitReached: data.dailyXpLimitReached === true };
}

export type ServerTimer = {
  id: string; mode: TimerMode; status: "running" | "paused" | "break"; version: number; elapsedMs: number; phaseAgeMs: number;
  subject: Subject | null; topic: string | null; roomId: string | null;
};

function isServerTimer(value: unknown): value is ServerTimer {
  if (!value || typeof value !== "object") return false;
  const timer = value as Partial<ServerTimer>;
  return typeof timer.id === "string" && timer.id.length > 0
    && (timer.mode === "free" || timer.mode === "pomodoro")
    && (timer.status === "running" || timer.status === "paused" || timer.status === "break")
    && (timer.subject === null || (timer.subject !== undefined && subjects.includes(timer.subject)))
    && (timer.topic === null || typeof timer.topic === "string")
    && (timer.roomId === null || typeof timer.roomId === "string")
    && [timer.version, timer.elapsedMs, timer.phaseAgeMs].every(number => typeof number === "number" && Number.isSafeInteger(number) && number >= 0);
}

export async function studyTimer(supabase: SupabaseClient, action: "status" | "start" | "resume" | "pause" | "break" | "finish", args: {
  p_id?: string; p_version?: number; p_mode?: TimerMode; p_subject?: Subject; p_topic?: string; p_room_id?: string;
} = {}) {
  const { data, error } = await supabase.rpc("study_timer_v2", { p_action: action, ...args }).abortSignal(AbortSignal.timeout(8000));
  if (error) throw error;
  const hasTimer = data && Object.hasOwn(data, "timer");
  const finished = action === "finish" && data && Object.hasOwn(data, "log");
  if ((!hasTimer && !finished) || (hasTimer && data.timer !== null && !isServerTimer(data.timer))) {
    throw new Error("Invalid timer response");
  }
  const timer: ServerTimer | null = hasTimer ? data.timer : null;
  const row = finished ? data.log : null;
  if (row !== null && (
    typeof row?.id !== "string" || typeof row.subject !== "string" || typeof row.topic !== "string"
    || typeof row.body !== "string" || !Number.isFinite(Date.parse(row.created_at))
    || !Number.isSafeInteger(row.minutes) || row.minutes < 1
    || !Number.isSafeInteger(row.study_seconds) || row.study_seconds < 60 || typeof row.saved !== "boolean"
  )) {
    throw new Error("Invalid timer response");
  }
  const log = row ? parseStudyLog(row) : null;
  return { timer, log, finished: Boolean(finished) };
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
