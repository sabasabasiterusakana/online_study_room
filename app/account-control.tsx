"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/shared";

export default function AccountControl() {
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    void supabase.auth.getUser().then(({ data }) => setUser(data.user));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => subscription.unsubscribe();
  }, []);

  async function signOut() {
    const supabase = createClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    setUser(null);
    window.location.href = "/login";
  }

  if (!isSupabaseConfigured()) {
    return <Link className="account-chip" href="/login"><span className="user-monogram">ゆ</span><span><b>ゲスト</b><small>デモモード</small></span><span className="account-menu">↗</span></Link>;
  }

  const nickname = typeof user?.user_metadata?.nickname === "string" ? user.user_metadata.nickname : "まなび手";
  return <button className="account-chip" type="button" onClick={user ? signOut : () => { window.location.href = "/login"; }}>
    <span className="user-monogram">{nickname.slice(0, 1)}</span>
    <span><b>{nickname}</b><small>{user ? "ログアウト" : "ログイン"}</small></span>
    <span className="account-menu">{user ? "···" : "↗"}</span>
  </button>;
}
