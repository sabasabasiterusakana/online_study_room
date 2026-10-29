import { createClient } from "@/lib/supabase/server";
import { generateReflection, reflectionPayloadFits } from "@/lib/server/openai-reflection";
import { handleReflection, ReflectionFailure } from "@/lib/server/reflection-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await createClient();
  return handleReflection(request, {
    authenticate: async () => {
      if (!supabase) return false;
      const { data, error } = await supabase.auth.getUser();
      return !error && Boolean(data.user);
    },
    configured: () => Boolean(process.env.OPENAI_API_KEY?.trim()),
    validateSize: reflectionPayloadFits,
    reserve: async (requestId) => {
      if (!supabase) throw new ReflectionFailure("unauthenticated", 401);
      const quality = await supabase.rpc("reflection_quality_version");
      if (quality.error) {
        if (["PGRST202", "42883", "42P01", "PGRST205", "42703"].includes(quality.error.code)) throw new ReflectionFailure("migration_required");
        throw new ReflectionFailure("unavailable");
      }
      if (quality.data !== 1) throw new ReflectionFailure("migration_required");
      const { data, error } = await supabase.rpc("reserve_reflection_call", { p_request_id: requestId });
      if (error) {
        if (["PGRST202", "42883", "42P01", "PGRST205", "42703"].includes(error.code)) throw new ReflectionFailure("migration_required");
        throw new ReflectionFailure("unavailable");
      }
      if (!["allowed", "duplicate", "daily_limit", "monthly_limit"].includes(data)) throw new ReflectionFailure("unavailable");
      return data as "allowed" | "duplicate" | "daily_limit" | "monthly_limit";
    },
    generate: generateReflection,
  });
}
