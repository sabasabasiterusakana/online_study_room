import type { SupabaseClient } from "@supabase/supabase-js";
import type { PetProgress, Subject } from "@manabi/study-core";

export type CloudStudyLog = {
  id: string;
  subject: Subject;
  topic: string;
  body: string;
  feedback?: string;
  createdAt: string;
  minutes: number;
  saved: boolean;
};

export async function loadStudyData(supabase: SupabaseClient, userId: string) {
  const [logsResult, petResult] = await Promise.all([
    supabase.from("study_logs").select("id,subject,topic,body,feedback,created_at,minutes,saved").eq("user_id", userId).order("created_at", { ascending: false }),
    supabase.from("pet_progress").select("level,experience").eq("user_id", userId).maybeSingle(),
  ]);
  if (logsResult.error) throw logsResult.error;
  if (petResult.error) throw petResult.error;
  const logs: CloudStudyLog[] = (logsResult.data ?? []).map((log) => ({
    id: log.id,
    subject: log.subject as Subject,
    topic: log.topic,
    body: log.body,
    feedback: log.feedback ?? "",
    createdAt: log.created_at,
    minutes: log.minutes,
    saved: log.saved,
  }));
  const pet: PetProgress = petResult.data
    ? { level: petResult.data.level, experience: petResult.data.experience }
    : { level: 2, experience: 35 };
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
      saved: log.saved,
    })), { onConflict: "id" });
    if (error) throw error;
  }

  const { error } = await supabase.from("pet_progress").upsert({ user_id: userId, ...pet, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw error;
}

export async function deleteStudyLog(supabase: SupabaseClient, userId: string, logId: string) {
  const { error } = await supabase.from("study_logs").delete().eq("user_id", userId).eq("id", logId);
  if (error) throw error;
}
