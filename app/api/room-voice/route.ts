import { createHmac } from "node:crypto";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  const room = new URL(request.url).searchParams.get("room");
  if (!room || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(room)) return json({ error: "invalid_room" }, 400);
  const urls = (process.env.VOICE_TURN_URLS ?? "").split(",").map((url) => url.trim()).filter(Boolean);
  const secret = process.env.VOICE_TURN_SECRET;
  if (!secret || !urls.length || urls.some((url) => !/^turns?:/i.test(url))) return json({ error: "not_configured" }, 503);
  const supabase = await createClient();
  if (!supabase) return json({ error: "not_configured" }, 503);
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return json({ error: "unauthenticated" }, 401);
  const member = await supabase.rpc("room_voice_authorized", { p_room: room });
  if (member.error || member.data !== true) return json({ error: "not_available" }, 403);
  const username = `${Math.floor(Date.now() / 1000) + 3600}:${data.user.id}`;
  const credential = createHmac("sha1", secret).update(username).digest("base64");
  return json({ urls, username, credential });
}
