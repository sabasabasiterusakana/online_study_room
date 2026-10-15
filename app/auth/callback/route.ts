import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

function safeNextPath(value: string | null) {
  return value?.startsWith("/") && !value.startsWith("//") ? value : "/";
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const nextPath = safeNextPath(url.searchParams.get("next"));
  const supabase = await createClient();
  if (!code || !supabase) {
    return NextResponse.redirect(new URL("/login?error=auth", url.origin));
  }

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(new URL("/login?error=auth", url.origin));
  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    const { data: profile } = await supabase.from("profiles").select("user_id").eq("user_id", user.id).maybeSingle();
    if (!profile) {
      await supabase.from("profiles").insert({ user_id: user.id, nickname: "まなび手" });
    }
  }
  return NextResponse.redirect(new URL(nextPath, url.origin));
}
