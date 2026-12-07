"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/shared";
import { safeInternalPath } from "@/lib/supabase/redirects";

export default function AuthPanel({ nextPath, accountDeleted = false, authError }: { nextPath: string; accountDeleted?: boolean; authError?: string }) {
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState(accountDeleted
    ? "アカウントと保存データを削除しました。ご利用ありがとうございました。"
    : authError === "profile"
      ? "プロフィールを準備できませんでした。Supabaseのデータベース設定を確認してから、もう一度ログインしてください。"
      : authError === "auth"
        ? "ログインを完了できませんでした。もう一度お試しください。"
        : "");

  async function signInWithGoogle() {
    const supabase = createClient();
    if (!supabase) {
      setMessage("Supabaseの接続設定がまだありません。開発ガイドの環境設定を確認してください。");
      return;
    }
    setWorking(true);
    setMessage("");
    const callback = new URL("/auth/callback", window.location.origin);
    callback.searchParams.set("next", safeInternalPath(nextPath));
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: callback.toString(), queryParams: { prompt: "select_account" } },
      });
      if (error) setMessage("ログインを開始できませんでした。SupabaseのGoogle認証設定を確認してください。");
    } catch {
      setMessage("通信できませんでした。接続を確認して、もう一度ログインしてください。");
    } finally { setWorking(false); }
  }

  return <main className="login-page">
    <section className="login-card" aria-labelledby="login-title">
      <Link className="login-brand" href="/" aria-label="まなびあいの森へ戻る"><span className="brand-leaves" aria-hidden="true"><i /><i /><i /></span><span><strong>まなびあいの森</strong><small>STUDY GROVE</small></span></Link>
      <p className="kicker"><i /> YOUR QUIET PLACE TO LEARN</p>
      <h1 id="login-title">今日の一歩を、<br />ここから。</h1>
      <p className="login-copy">ニックネームで参加できます。学習記録はあなたのアカウントに保存されます。</p>
      <button className="google-sign-in" type="button" onClick={signInWithGoogle} disabled={working || !isSupabaseConfigured()}>
        <span aria-hidden="true">G</span>{working ? "Googleへ接続しています…" : "Googleでログイン"}
      </button>
      {!isSupabaseConfigured() && <p className="login-setup-note">Supabaseを接続するとログインできます。今はトップページのデモを利用できます。</p>}
      {message && <p className={accountDeleted ? "login-success" : "login-error"} role={accountDeleted ? "status" : "alert"}>{message}</p>}
      <p className="login-privacy">本名や学校名はプロフィールに表示しません。</p>
      <Link className="login-privacy-link" href="/privacy">プライバシーと安全</Link>
      <Link className="login-back" href="/">{isSupabaseConfigured() ? "ホームへ" : "デモ画面へ戻る"}</Link>
    </section>
  </main>;
}
