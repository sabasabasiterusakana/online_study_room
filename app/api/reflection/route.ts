import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { generateReflection, reflectionPayloadFits } from "@/lib/server/openai-reflection";
import { handleReflection, ReflectionFailure } from "@/lib/server/reflection-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await createClient();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const admin = supabaseUrl && serviceKey
    ? createAdminClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } }) : null;
  let userId: string | undefined;
  return handleReflection(request, {
    authenticate: async () => {
      if (!supabase) return false;
      const { data, error } = await supabase.auth.getUser();
      userId = error ? undefined : data.user?.id;
      return Boolean(userId);
    },
    configured: () => Boolean(process.env.OPENAI_API_KEY?.trim() && supabaseUrl && serviceKey),
    validateSize: reflectionPayloadFits,
    reserve: async (requestId) => {
      if (!supabase || !userId) throw new ReflectionFailure("unauthenticated", 401);
      if (!admin) throw new ReflectionFailure("not_configured");
      const quality = await supabase.rpc("study_reward_version");
      if (quality.error) {
        if (["PGRST202", "42883", "42P01", "PGRST205", "42703"].includes(quality.error.code)) throw new ReflectionFailure("migration_required");
        throw new ReflectionFailure("unavailable");
      }
      if (quality.data !== 1) throw new ReflectionFailure("migration_required");
      const { data, error } = await admin.rpc("reserve_trial_reflection_call", { p_user: userId, p_request_id: requestId });
      if (error) {
        if (["PGRST202", "42883", "42P01", "PGRST205", "42703"].includes(error.code)) throw new ReflectionFailure("migration_required");
        throw new ReflectionFailure("unavailable");
      }
      if (!["allowed", "duplicate", "daily_limit", "monthly_limit"].includes(data)) throw new ReflectionFailure("unavailable");
      return data as "allowed" | "duplicate" | "daily_limit" | "monthly_limit";
    },
    generate: generateReflection,
    storeReview: async (input, reply) => {
      if (!admin || !userId) throw new ReflectionFailure("unavailable");
      const { error } = await admin.rpc("store_reflection_review", {
        p_user: userId,
        p_request: input.requestId,
        p_log: {
          subject: input.subject, topic: input.topic, body: input.body,
          question: input.stage === "question" ? reply.question : input.question,
          answer: input.answer ?? "",
        },
        p_assessment: reply.assessment,
      });
      if (error) throw new ReflectionFailure("unavailable");
    },
  });
}
