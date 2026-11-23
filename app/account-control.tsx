"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/shared";
import { getActiveSessionStorageKey } from "@/lib/study-session-storage";
import { PUBLIC_ROOM_ID } from "@/lib/supabase/rooms";
import { useDialogFocus } from "./use-dialog-focus";

export type AccountPreferences = {
  nickname: string;
  sharePresence: boolean;
  shareStudyDetails: boolean;
};

const defaultPreferences: AccountPreferences = {
  nickname: "まなび手",
  sharePresence: true,
  shareStudyDetails: true,
};

export default function AccountControl({ onPreferencesChange, onBeforeSignOut, activeRoomId, openRequest = 0 }: {
  onPreferencesChange: (preferences: AccountPreferences | null) => void;
  onBeforeSignOut?: () => Promise<boolean>;
  activeRoomId?: string | null;
  openRequest?: number;
}) {
  const [user, setUser] = useState<User | null>(null);
  const handledOpenRequest = useRef(0);
  const [authReady, setAuthReady] = useState(false);
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [draft, setDraft] = useState(defaultPreferences);
  const [profileReady, setProfileReady] = useState(false);
  const [accountDeletion, setAccountDeletion] = useState<"loading" | "ready" | "unavailable">("loading");
  const [profileError, setProfileError] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const dialogRef = useRef<HTMLElement | null>(null);
  useDialogFocus(open, dialogRef, () => { if (!saving) setOpen(false); });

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
    if (openRequest === 0 || openRequest <= handledOpenRequest.current || !authReady) return;
    handledOpenRequest.current = openRequest;
    if (!user) { window.location.href = "/login"; return; }
    setDraft(preferences);
    setMessage("");
    setOpen(true);
  }, [openRequest, authReady, user, preferences]);

  useEffect(() => {
    let alive = true;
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
          sharePresence: data?.share_presence ?? true,
          shareStudyDetails: data?.share_study_details ?? true,
        };
        setPreferences(next);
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
    let alive = true;
    if (!user) {
      setAccountDeletion("loading");
      return () => { alive = false; };
    }
    setAccountDeletion("loading");
    void fetch("/api/account", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json().catch(() => ({})) as { enabled?: boolean };
        if (alive) setAccountDeletion(response.ok && result.enabled ? "ready" : "unavailable");
      })
      .catch(() => { if (alive) setAccountDeletion("unavailable"); });
    return () => { alive = false; };
  }, [user?.id]);

  function openSettings() {
    if (!user) { window.location.href = "/login"; return; }
    setDraft(preferences);
    setMessage("");
    setOpen(true);
  }

  async function savePreferences(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nickname = draft.nickname.trim();
    if (!nickname || nickname.length > 16) {
      setMessage("表示名は1〜16文字で入力してください。");
      return;
    }
    const supabase = createClient();
    if (!supabase || !user) return;
    setSaving(true);
    setMessage("");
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
      setMessage("設定を保存できませんでした。通信状態とデータベース更新を確認してください。");
      return;
    } finally {
      setSaving(false);
    }
    setPreferences(updated);
    setDraft(updated);
    onPreferencesChange(updated);
    setOpen(false);
  }

  async function signOut() {
    const supabase = createClient();
    if (!supabase || !user) return;
    setSaving(true);
    if (onBeforeSignOut && !await onBeforeSignOut()) {
      setMessage("学習記録を同期できなかったため、ログアウトを中止しました。接続を確認して、もう一度お試しください。");
      setSaving(false);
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
      if (error) { setMessage("ログアウトできませんでした。もう一度お試しください。"); return; }
      setUser(null);
      setOpen(false);
      window.location.href = "/login";
    } catch {
      setMessage("通信できないためログアウトできませんでした。接続を確認して、もう一度お試しください。");
    } finally {
      setSaving(false);
    }
  }

  async function deleteAccount() {
    if (!user || accountDeletion !== "ready" || !window.confirm("アカウントと保存した学習記録・ペットの状態を削除します。この操作は取り消せません。削除を続けますか？")) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/account", { method: "DELETE", cache: "no-store" });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) {
        setMessage(result.error === "deletion_not_configured"
          ? "アカウント削除のサーバー設定がまだ完了していません。管理者にお問い合わせください。"
          : "アカウントを削除できませんでした。通信状態を確認して、もう一度お試しください。");
        setSaving(false);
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
      setOpen(false);
      window.location.replace("/login?deleted=1");
    } catch {
      setMessage("アカウントを削除できませんでした。通信状態を確認して、もう一度お試しください。");
      setSaving(false);
    }
  }

  if (!isSupabaseConfigured()) {
    return <a className="topbar-user account-settings-trigger" href="/login" aria-label="ログイン">ゆ</a>;
  }

  const nickname = user ? preferences.nickname : "ログイン";
  return <>
    <button className="topbar-user account-settings-trigger" type="button" onClick={openSettings} aria-label={`アカウント設定：${nickname}`} title={nickname}>
      {user ? nickname.slice(0, 1) : "↗"}
    </button>
    {open && createPortal(<div className="modal-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section ref={dialogRef} className="profile-settings-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-settings-title">
        <button className="modal-close" type="button" onClick={() => setOpen(false)} aria-label="閉じる">×</button>
        <span className="modal-flower">✿</span>
        <h2 id="profile-settings-title">アカウントと公開設定</h2>
        <dl className="account-identity"><div><dt>ログイン方法</dt><dd>{user?.app_metadata.provider === "google" ? "Google" : "外部アカウント"}</dd></div><div><dt>メールアドレス</dt><dd>{user?.email || "取得できません"}</dd></div></dl>
        {profileError ? <p className="profile-settings-error" role="alert">{profileError}</p> : !profileReady ? <p className="profile-settings-loading" role="status">設定を読み込んでいます…</p> : <form onSubmit={savePreferences}>
          <label className="input-label" htmlFor="profile-nickname">自習室で使う表示名</label>
          <input id="profile-nickname" className="profile-nickname-input" value={draft.nickname} maxLength={16} onChange={(event) => setDraft((current) => ({ ...current, nickname: event.target.value }))} />
          <fieldset className="privacy-options">
            <legend>自習室で共有する情報</legend>
            <label><input type="checkbox" checked={draft.sharePresence} onChange={(event) => setDraft((current) => ({ ...current, sharePresence: event.target.checked }))} /><span><b>在室状態を表示する</b><small>オフにすると部屋には参加せず、個人学習として使います。</small></span></label>
            <label className={!draft.sharePresence ? "is-disabled" : ""}><input type="checkbox" checked={draft.shareStudyDetails} disabled={!draft.sharePresence} onChange={(event) => setDraft((current) => ({ ...current, shareStudyDetails: event.target.checked }))} /><span><b>教科・学習内容・今日の勉強時間を表示する</b><small>オフの場合、教科・内容・今日の合計時間を参加者に表示しません。</small></span></label>
          </fieldset>
          <p className="profile-settings-note">学習の振り返りと過去の記録は、他の参加者には共有されません。</p>
          <div className="profile-settings-actions"><button className="start-button" type="submit" disabled={saving}>{saving ? "保存中…" : "設定を保存"}</button></div>
        </form>}
        {profileReady && <BlockedUsers />}
        {message && <p className="profile-settings-error" role="alert">{message}</p>}
        <div className="profile-settings-footer">
          <button className="sign-out-button" type="button" onClick={signOut} disabled={saving}>ログアウト</button>
          <div className="account-delete-area"><div><p>アカウントと学習記録を削除できます。削除した記録は元に戻せません。</p>{accountDeletion !== "ready" && <p className="account-delete-status" role="status">{accountDeletion === "loading" ? "削除機能を確認しています…" : "削除機能は現在利用できません。管理者にお問い合わせください。"}</p>}</div><button className="delete-account-button" type="button" onClick={deleteAccount} disabled={saving || accountDeletion !== "ready"}>{saving ? "処理中…" : accountDeletion === "loading" ? "確認中…" : accountDeletion === "unavailable" ? "利用できません" : "アカウントを削除"}</button></div>
        </div>
      </section>
    </div>, document.body)}
  </>;
}

function BlockedUsers() {
  const [users, setUsers] = useState<Array<{ user_id: string; nickname: string }>>([]);
  const [message, setMessage] = useState("ブロック中の利用者を確認しています…");
  useEffect(() => {
    let alive = true;
    const supabase = createClient();
    if (!supabase) return;
    void supabase.rpc("get_blocked_users").then(({ data, error }) => {
      if (!alive) return;
      if (error) { setMessage("ブロック一覧を読み込めませんでした。"); return; }
      const rows = (data ?? []) as Array<{ user_id: string; nickname: string }>;
      setUsers(rows);
      setMessage(rows.length ? "" : "ブロック中の利用者はいません。");
    });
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
