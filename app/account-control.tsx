"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/shared";
import { getActiveSessionStorageKey } from "@/lib/study-session-storage";
import { PUBLIC_ROOM_ID } from "@/lib/supabase/rooms";

export type AccountPreferences = {
  nickname: string;
  sharePresence: boolean;
  shareStudyDetails: boolean;
};

const defaultPreferences: AccountPreferences = {
  nickname: "まなび手",
  sharePresence: false,
  shareStudyDetails: false,
};

export default function AccountControl({ active, onPreferencesChange, onBeforeSignOut, activeRoomId }: {
  active: boolean;
  onPreferencesChange: (preferences: AccountPreferences | null) => void;
  onBeforeSignOut?: () => Promise<boolean>;
  activeRoomId?: string | null;
}) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [draft, setDraft] = useState(defaultPreferences);
  const [profileReady, setProfileReady] = useState(false);
  const [accountDeletion, setAccountDeletion] = useState<"loading" | "ready" | "unavailable">("loading");
  const [profileError, setProfileError] = useState("");
  const [pendingAction, setPendingAction] = useState<"save" | "signOut" | "delete" | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const [accountError, setAccountError] = useState("");

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    let alive = true;
    let authStateChanged = false;
    void supabase.auth.getUser().then(({ data }) => {
      if (alive && !authStateChanged) setUser(data.user);
      if (alive) setAuthReady(true);
    }).catch(() => {
      if (alive && !authStateChanged) setUser(null);
      if (alive) setAuthReady(true);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      authStateChanged = true;
      setUser(session?.user ?? null);
      setAuthReady(true);
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    let alive = true;
    setSaveFeedback(null);
    setAccountError("");
    if (!user) {
      setProfileReady(false);
      setProfileError("");
      onPreferencesChange(null);
      return () => { alive = false; };
    }
    const supabase = createClient();
    if (!supabase) return () => { alive = false; };
    setProfileReady(false);
    setProfileError("");
    void (async () => {
      try {
        const { data, error } = await supabase.from("profiles").select("nickname,share_presence,share_study_details").eq("user_id", user.id).maybeSingle();
        if (!alive) return;
        if (error) throw error;
        const next: AccountPreferences = {
          nickname: data?.nickname || defaultPreferences.nickname,
          sharePresence: data?.share_presence ?? defaultPreferences.sharePresence,
          shareStudyDetails: data?.share_study_details ?? defaultPreferences.shareStudyDetails,
        };
        setDraft(next);
        setProfileReady(true);
        onPreferencesChange(next);
      } catch {
        if (alive) setProfileError("公開設定を読み込めません。通信状態またはデータベース設定を確認してください。");
      }
    })();
    return () => { alive = false; };
  }, [user?.id, onPreferencesChange]);

  useEffect(() => {
    if (!user || !active) return;
    const controller = new AbortController();
    setAccountDeletion("loading");
    void fetch("/api/account", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result = await response.json().catch(() => ({})) as { enabled?: boolean };
        if (!controller.signal.aborted) setAccountDeletion(response.ok && result.enabled ? "ready" : "unavailable");
      })
      .catch(() => { if (!controller.signal.aborted) setAccountDeletion("unavailable"); });
    return () => controller.abort();
  }, [user?.id, active]);

  async function savePreferences(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingAction) return;
    const nickname = draft.nickname.trim();
    if (!nickname || nickname.length > 16) {
      setSaveFeedback({ text: "表示名は1〜16文字で入力してください。", error: true });
      return;
    }
    const supabase = createClient();
    if (!supabase || !user) return;
    setPendingAction("save");
    setSaveFeedback(null);
    const updated = { ...draft, nickname };
    try {
      const { error } = await supabase.from("profiles").upsert({
        user_id: user.id,
        nickname,
        share_presence: updated.sharePresence,
        share_study_details: updated.shareStudyDetails,
        updated_at: new Date().toISOString(),
      }, { onConflict: "user_id" });
      if (error) throw error;
    } catch {
      setSaveFeedback({ text: "設定を保存できませんでした。通信状態とデータベース更新を確認してください。", error: true });
      return;
    } finally {
      setPendingAction(null);
    }
    setDraft(updated);
    onPreferencesChange(updated);
    setSaveFeedback({ text: "設定を保存しました。" });
  }

  async function signOut() {
    const supabase = createClient();
    if (!supabase || !user || pendingAction) return;
    setPendingAction("signOut");
    setAccountError("");
    if (onBeforeSignOut && !await onBeforeSignOut()) {
      setAccountError("学習記録を同期できなかったため、ログアウトを中止しました。接続を確認して、もう一度お試しください。");
      setPendingAction(null);
      return;
    }
    try {
      const key = getActiveSessionStorageKey(user.id);
      const raw = localStorage.getItem(key);
      if (raw) {
        const session = JSON.parse(raw) as { timerSeconds?: unknown; timerRunning?: unknown; timerStartedAt?: unknown };
        if (typeof session.timerSeconds === "number" && Number.isFinite(session.timerSeconds) && session.timerSeconds >= 0 &&
          session.timerRunning === true && typeof session.timerStartedAt === "number" && Number.isFinite(session.timerStartedAt)) {
          localStorage.setItem(key, JSON.stringify({
            ...session,
            timerSeconds: session.timerSeconds + Math.max(0, Math.floor((Date.now() - session.timerStartedAt) / 1000)),
            timerRunning: false,
            timerStartedAt: null,
          }));
        }
      }
    } catch { /* Keep logout available if the local timer snapshot is unavailable. */ }
    try { await supabase.rpc("leave_room", { target_room_id: activeRoomId ?? PUBLIC_ROOM_ID }); }
    catch { /* Keep logout available if room cleanup cannot reach Supabase. */ }
    try {
      const { error } = await supabase.auth.signOut();
      if (error) { setAccountError("ログアウトできませんでした。もう一度お試しください。"); return; }
      setUser(null);
      window.location.href = "/login";
    } catch {
      setAccountError("通信できないためログアウトできませんでした。接続を確認して、もう一度お試しください。");
    } finally {
      setPendingAction(null);
    }
  }

  async function deleteAccount() {
    if (!user || pendingAction || accountDeletion !== "ready" || !window.confirm("アカウントと保存した学習記録・ペットの状態を削除します。この操作は取り消せません。削除を続けますか？")) return;
    setPendingAction("delete");
    setAccountError("");
    try {
      const response = await fetch("/api/account", { method: "DELETE", cache: "no-store" });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) {
        setAccountError(result.error === "deletion_not_configured"
          ? "アカウント削除のサーバー設定がまだ完了していません。管理者にお問い合わせください。"
          : "アカウントを削除できませんでした。通信状態を確認して、もう一度お試しください。");
        return;
      }
      try { localStorage.removeItem(getActiveSessionStorageKey(user.id)); }
      catch { /* The account is already deleted; finish the local redirect. */ }
      const supabase = createClient();
      if (supabase) {
        try { await supabase.auth.signOut({ scope: "local" }); }
        catch { /* The account is already deleted; finish the local redirect. */ }
      }
      setUser(null);
      window.location.replace("/login?deleted=1");
    } catch {
      setAccountError("アカウントを削除できませんでした。通信状態を確認して、もう一度お試しください。");
    } finally {
      setPendingAction(null);
    }
  }

  if (!active) return null;
  const configured = isSupabaseConfigured();
  const busy = pendingAction !== null;
  return <section className="settings-group settings-account-group" aria-labelledby="settings-account-title">
    <div className="settings-group-heading"><h2 id="settings-account-title">アカウントとプライバシー</h2></div>
    {user ? <>
      <dl className="account-identity">
        <div><dt>ログイン方法</dt><dd>{user.app_metadata.provider === "google" ? "Google" : "外部アカウント"}</dd></div>
        <div><dt>メールアドレス</dt><dd>{user.email || "取得できません"}</dd></div>
      </dl>
      {profileError ? <p className="profile-settings-error" role="alert">{profileError}</p>
        : !profileReady ? <p className="profile-settings-loading" role="status">設定を読み込んでいます…</p>
        : <form onSubmit={savePreferences} onChange={() => setSaveFeedback(null)}>
          <label className="input-label" htmlFor="profile-nickname">自習室で使う表示名</label>
          <input id="profile-nickname" className="profile-nickname-input" value={draft.nickname} maxLength={16} disabled={busy} onChange={(event) => setDraft((current) => ({ ...current, nickname: event.target.value }))} />
          <fieldset className="privacy-options" disabled={busy}>
            <legend>自習室で共有する情報</legend>
            <label><input id="profile-share-presence" type="checkbox" checked={draft.sharePresence} onChange={(event) => setDraft((current) => ({ ...current, sharePresence: event.target.checked }))} /><span><b>在室状態を表示する</b><small>オンにすると、同じ部屋の参加者に表示名・席・在室や学習中の状態が見えます。</small></span></label>
            <label className={!draft.sharePresence ? "is-disabled" : ""}><input type="checkbox" checked={draft.shareStudyDetails} disabled={!draft.sharePresence} onChange={(event) => setDraft((current) => ({ ...current, shareStudyDetails: event.target.checked }))} /><span><b>教科・学習内容・今日の勉強時間を表示する</b><small>オフの場合、教科・内容・今日の合計時間を参加者に表示しません。</small></span></label>
          </fieldset>
          <p className="profile-settings-note">学習の振り返りと過去の記録は、他の参加者には共有されません。</p>
          <div className="profile-settings-actions"><button className="start-button" type="submit" disabled={busy}>{pendingAction === "save" ? "保存中…" : "公開設定を保存"}</button></div>
          {saveFeedback && <p className={saveFeedback.error ? "profile-settings-error" : "profile-settings-success"} role={saveFeedback.error ? "alert" : "status"}>{saveFeedback.text}</p>}
        </form>}
      <BlockedUsers key={user.id} />
    </> : configured && !authReady ? <p className="profile-settings-loading" role="status">ログイン状態を確認しています…</p>
      : <div className="settings-account-guest">
          <p>{configured ? "ログインすると、表示名や公開設定を変更できます。" : "この端末で利用中"}</p>
          <a className="settings-action-row" href="/login"><span><b>ログイン</b></span><strong aria-hidden="true">→</strong></a>
        </div>}
    <a className="settings-action-row" href="/privacy"><span><b>プライバシーについて</b><small>保存する情報と公開範囲を確認できます。</small></span><strong aria-hidden="true">↗</strong></a>
    {user && <div className="profile-settings-footer">
      <button className="sign-out-button" type="button" onClick={signOut} disabled={busy}>{pendingAction === "signOut" ? "ログアウト中…" : "ログアウト"}</button>
      <div className="account-delete-area">
        <div>
          <p>アカウントと学習記録を削除できます。削除した記録は元に戻せません。</p>
          {accountDeletion !== "ready" && <p className="account-delete-status" role="status">{accountDeletion === "loading" ? "削除機能を確認しています…" : "削除機能は現在利用できません。管理者にお問い合わせください。"}</p>}
        </div>
        <button className="delete-account-button" type="button" onClick={deleteAccount} disabled={busy || accountDeletion !== "ready"}>{pendingAction === "delete" ? "削除中…" : "アカウントを削除"}</button>
      </div>
      {accountError && <p className="profile-settings-error" role="alert">{accountError}</p>}
    </div>}
  </section>;
}

function BlockedUsers() {
  const [users, setUsers] = useState<Array<{ user_id: string; nickname: string }>>([]);
  const [message, setMessage] = useState("ブロック中の利用者を確認しています…");
  useEffect(() => {
    let alive = true;
    const supabase = createClient();
    if (!supabase) return;
    void Promise.resolve(supabase.rpc("get_blocked_users")).then(({ data, error }) => {
      if (!alive) return;
      if (error) { setMessage("ブロック一覧を読み込めませんでした。"); return; }
      const rows = (data ?? []) as Array<{ user_id: string; nickname: string }>;
      setUsers(rows);
      setMessage(rows.length ? "" : "ブロック中の利用者はいません。");
    }).catch(() => { if (alive) setMessage("ブロック一覧を読み込めませんでした。"); });
    return () => { alive = false; };
  }, []);
  async function unblock(userId: string) {
    const supabase = createClient();
    if (!supabase) return;
    const { error } = await supabase.rpc("unblock_user", { target_user_id: userId });
    if (error) { setMessage("ブロックを解除できませんでした。"); return; }
    setUsers((current) => current.filter((user) => user.user_id !== userId));
    setMessage("ブロックを解除しました。");
    window.dispatchEvent(new Event("room-presence-refresh"));
  }
  return <section className="blocked-users" aria-labelledby="blocked-users-title"><h3 id="blocked-users-title">ブロック中の利用者</h3>{message && <p role="status">{message}</p>}{users.map((user) => <div key={user.user_id}><span>{user.nickname}</span><button type="button" onClick={() => void unblock(user.user_id)}>解除</button></div>)}</section>;
}
