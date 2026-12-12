"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/shared";
import { safeInternalPath } from "@/lib/supabase/redirects";
import PetPortrait from "../pet-portrait";

export default function AuthPanel({ nextPath, accountDeleted = false, authError }: { nextPath: string; accountDeleted?: boolean; authError?: string }) {
  const configured = isSupabaseConfigured();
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
      <Link className="login-brand" href="/" aria-label="まなびあいの森へ戻る"><span className="brand-leaves" aria-hidden="true"><i /><i /><i /></span><strong>まなびあいの森</strong></Link>
      <div className="login-welcome">
        <PetPortrait level={1} />
        <div><h1 id="login-title">{configured ? "ログイン" : "デモを試す"}</h1><p className="login-copy">{configured ? "ニックネームで参加できます。学習記録は自分のアカウントに保存されます。" : "自習室・学習記録・ペットを、この端末で試せます。"}</p></div>
      </div>
      {configured ? <button className="google-sign-in" type="button" onClick={signInWithGoogle} disabled={working}>
        <span aria-hidden="true">G</span>{working ? "Googleへ接続しています…" : "Googleでログイン"}
      </button> : <Link className="google-sign-in" href="/">デモを開く</Link>}
      {message && <p className={accountDeleted ? "login-success" : "login-error"} role={accountDeleted ? "status" : "alert"}>{message}</p>}
      <p className="login-privacy">本名や学校名はプロフィールに表示しません。</p>
      <Link className="login-privacy-link" href="/privacy">プライバシーと安全</Link>
      {configured && <Link className="login-back" href="/">ホームへ</Link>}
    </section>
  </main>;
}
