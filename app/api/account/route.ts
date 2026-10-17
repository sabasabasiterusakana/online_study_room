import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { createClient as createServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

function respond(error: string, status: number) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  const supabase = await createServerSupabase();
  if (!supabase) return respond("not_configured", 503);

  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return respond("unauthenticated", 401);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return Response.json({ enabled: false }, { headers: { "Cache-Control": "no-store" } });
  }

  try {
    const admin = createSupabaseAdmin(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { error } = await admin.auth.admin.getUserById(user.id);
    return Response.json(
      { enabled: !error },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ enabled: false }, { headers: { "Cache-Control": "no-store" } });
  }
}

export async function DELETE(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return respond("invalid_origin", 403);

  const supabase = await createServerSupabase();
  if (!supabase) return respond("not_configured", 503);

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return respond("unauthenticated", 401);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) return respond("deletion_not_configured", 503);

  const admin = createSupabaseAdmin(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return respond("deletion_failed", 500);

  return Response.json({ deleted: true }, { headers: { "Cache-Control": "no-store" } });
}
