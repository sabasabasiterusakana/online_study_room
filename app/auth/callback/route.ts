import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeInternalPath } from "@/lib/supabase/redirects";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const nextPath = safeInternalPath(url.searchParams.get("next"));
  const supabase = await createClient();
  if (!code || !supabase) {
    return NextResponse.redirect(new URL("/login?error=auth", url.origin));
  }

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(new URL("/login?error=auth", url.origin));
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return NextResponse.redirect(new URL("/login?error=auth", url.origin));

  const { data: profile, error: profileError } = await supabase.from("profiles").select("user_id").eq("user_id", user.id).maybeSingle();
  if (profileError) return NextResponse.redirect(new URL("/login?error=profile", url.origin));
  if (!profile) {
    const { error: insertError } = await supabase.from("profiles").upsert({
      user_id: user.id,
      nickname: "まなび手",
      share_presence: false,
      share_study_details: false,
    }, { onConflict: "user_id", ignoreDuplicates: true });
    if (insertError) return NextResponse.redirect(new URL("/login?error=profile", url.origin));
  }
  return NextResponse.redirect(new URL(nextPath, url.origin));
}
