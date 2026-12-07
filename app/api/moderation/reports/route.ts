import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { createClient as createServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";
const statuses = new Set(["new", "reviewing", "resolved", "dismissed"]);
const noStore = { "Cache-Control": "no-store" };

function moderatorIds() {
  return new Set((process.env.MODERATOR_USER_IDS ?? "").split(",").map((value) => value.trim()).filter(Boolean));
}

async function getModerator() {
  const supabase = await createServerSupabase();
  if (!supabase) return { response: Response.json({ error: "not_configured" }, { status: 503, headers: noStore }) };
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { response: Response.json({ error: "unauthenticated" }, { status: 401, headers: noStore }) };
  if (!moderatorIds().has(user.id)) return { response: Response.json({ error: "forbidden" }, { status: 403, headers: noStore }) };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { response: Response.json({ error: "moderation_not_configured" }, { status: 503, headers: noStore }) };
  return { admin: createSupabaseAdmin(url, key, { auth: { autoRefreshToken: false, persistSession: false } }) };
}

export async function GET() {
  const auth = await getModerator();
  if ("response" in auth) return auth.response;
  const { data, error } = await auth.admin.from("room_reports")
    .select("id,reporter_id,reported_user_id,room_id,category,details,status,created_at,updated_at")
    .order("created_at", { ascending: false }).limit(200);
  if (error) return Response.json({ error: "load_failed" }, { status: 500, headers: noStore });
  const subjects = [...new Set(data.flatMap((report) => report.reported_user_id ? [report.reported_user_id] : []))];
  const suspensions = subjects.length
    ? await auth.admin.from("room_suspensions").select("user_id,suspended_until").in("user_id", subjects).gt("suspended_until", new Date().toISOString())
    : { data: [], error: null };
  if (suspensions.error) return Response.json({ error: "load_failed" }, { status: 500, headers: noStore });
  const until = new Map(suspensions.data.map((entry) => [entry.user_id, entry.suspended_until]));
  return Response.json({ reports: data.map((report) => ({ ...report, suspended_until: until.get(report.reported_user_id) ?? null })) }, { headers: noStore });
}

export async function PATCH(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: "invalid_origin" }, { status: 403, headers: noStore });
  const auth = await getModerator();
  if ("response" in auth) return auth.response;
  let body: { id?: unknown; status?: unknown; suspend?: unknown } | null;
  try { body = await request.json(); } catch { return Response.json({ error: "invalid_body" }, { status: 400, headers: noStore }); }
  if (!body || typeof body.id !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(body.id)) {
    return Response.json({ error: "invalid_body" }, { status: 400, headers: noStore });
  }
  if (typeof body.suspend === "boolean" && body.status === undefined) {
    const { error } = await auth.admin.rpc("suspend_reported_room_user", { p_report: body.id, p_suspend: body.suspend });
    if (error) return Response.json({ error: "update_failed" }, { status: error.code === "22023" ? 400 : 500, headers: noStore });
    return Response.json({ updated: true }, { headers: noStore });
  }
  if (typeof body.status !== "string" || !statuses.has(body.status) || body.suspend !== undefined) {
    return Response.json({ error: "invalid_body" }, { status: 400, headers: noStore });
  }
  const { error } = await auth.admin.from("room_reports").update({ status: body.status, updated_at: new Date().toISOString() }).eq("id", body.id);
  if (error) return Response.json({ error: "update_failed" }, { status: 500, headers: noStore });
  return Response.json({ updated: true }, { headers: noStore });
}
