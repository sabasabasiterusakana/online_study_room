"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/shared";
import { inviteRoomError, isOccupiedSeat, normalizeInviteCode } from "@/lib/invite-room";

type Dashboard = {
  preferences: { presence: boolean; competition: boolean };
  friends: { id: string; nickname: string; inRoom: boolean | null; studying: boolean | null }[];
  requests: { id: string; nickname: string; incoming: boolean }[];
  invitations: { id: string; nickname: string; roomName: string; expiresAt: string }[];
};
type Standing = { id: string; nickname: string; minutes: number; experience: number; growthRate: number; timeRank: number; growthRank: number };
type Enter = (roomId: string, name: string, capacity: number, seat: string) => void;
const seats = ["席 A1", "席 A2", "席 B1", "席 B2"];
const friendTabs = [{ id: "list", label: "フレンド" }, { id: "add", label: "追加・申請" }, { id: "ranking", label: "ランキング" }] as const;

function socialError(reason: unknown) {
  const error = reason as { code?: string; message?: string };
  if (error?.code === "ROOM_JOIN") return error.message ?? "参加できませんでした。";
  if (["PGRST202", "42P01", "42883", "42703"].includes(error?.code ?? "")) return "フレンド機能のDB更新が必要です。管理者が更新を適用した後に再読み込みしてください。";
  if (/Invalid friend code/.test(error?.message ?? "")) return "コードが違うか期限切れ、または自分のコードです。相手から新しいコードを受け取ってください。";
  if (/Request already exists/.test(error?.message ?? "")) return "申請済み、登録済み、または辞退・解除後の待機中です。解除後は1日たってから新しいコードで申請してください。";
  if (/limit|Please wait/i.test(error?.message ?? "")) return "利用回数の上限です。時間をおいてもう一度お試しください（コード再発行は1分後）。";
  if (/unavailable/.test(error?.message ?? "")) return "この申請・招待は現在利用できません。再読み込みして確認してください。";
  return "通信またはログインを確認し、もう一度お試しください。";
}

export default function FriendsPanel({ enabled, canInvite, onEnter, onBeforeEnter, onBrowseRooms, standalone = false, roomPicker = false }: { enabled: boolean; canInvite: boolean; onEnter: Enter; onBeforeEnter?: () => boolean; onBrowseRooms?: () => void; standalone?: boolean; roomPicker?: boolean }) {
  const configured = isSupabaseConfigured();
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [entries, setEntries] = useState<Standing[]>([]);
  const [weekStart, setWeekStart] = useState("");
  const [rankingError, setRankingError] = useState("");
  const [metric, setMetric] = useState<"time" | "growth">("time");
  const [code, setCode] = useState("");
  const [ownCode, setOwnCode] = useState("");
  const [hostRoom, setHostRoom] = useState<{ id: string; code: string; name: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [tab, setTab] = useState<(typeof friendTabs)[number]["id"]>("list");
  const busyRef = useRef(false);
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    const client = createClient();
    if (!client || !enabled) return;
    const request = ++generation.current;
    setLoading(true);
    try {
      const [social, competition] = await Promise.allSettled([
        client.rpc("get_friend_dashboard").abortSignal(AbortSignal.timeout(8000)),
        roomPicker ? Promise.resolve({ data: { entries: [], weekStart: "" }, error: null })
          : client.rpc("get_friend_competition").abortSignal(AbortSignal.timeout(8000)),
      ]);
      if (request !== generation.current) return;
      if (social.status === "rejected") throw social.reason;
      if (social.value.error || !social.value.data) throw social.value.error ?? new Error("Missing friends");
      setDashboard(social.value.data as Dashboard);
      setError("");

      const standings = competition.status === "fulfilled" && !competition.value.error ? competition.value.data : null;
      if (!Array.isArray(standings?.entries)) {
        setRankingError("ランキングを読み込めませんでした。時間をおいて再読み込みしてください。");
        setEntries([]);
        setWeekStart("");
      } else {
        setRankingError("");
        setEntries(standings.entries as Standing[]);
        setWeekStart(typeof standings.weekStart === "string" && Number.isFinite(Date.parse(standings.weekStart)) ? standings.weekStart : "");
      }
    } catch (reason) {
      if (request === generation.current) { setError(socialError(reason)); setDashboard(null); setEntries([]); }
    } finally { if (request === generation.current) setLoading(false); }
  }, [enabled, roomPicker]);

  useEffect(() => {
    if (!enabled) { setDashboard(null); setEntries([]); setOwnCode(""); setHostRoom(null); return; }
    void refresh();
    const timer = window.setInterval(() => { if (!document.hidden && !busyRef.current) void refresh(); }, 30_000);
    return () => { generation.current++; window.clearInterval(timer); };
  }, [enabled, refresh]);

  async function perform(work: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setMessage(""); setError("");
    try { await work(); await refresh(); }
    catch (reason) { setError(socialError(reason)); }
    finally { busyRef.current = false; setBusy(false); }
  }
  async function action(name: string, values: Record<string, unknown> = {}) {
    const client = createClient();
    if (!client) throw new Error("Not signed in");
    const result = await client.rpc("friend_action", { p_action: name, ...values });
    if (result.error) throw result.error;
    return result.data;
  }
  function changePreference(key: "presence" | "competition", value: boolean) {
    if (!dashboard) return;
    void perform(async () => {
      const next = { ...dashboard.preferences, [key]: value };
      await action("preferences", { p_presence: next.presence, p_competition: next.competition });
      setMessage("共有設定を保存しました。");
    });
  }
  async function join(invitation?: string) {
    const client = createClient();
    if (!client || (!invitation && !hostRoom)) return;
    if (onBeforeEnter && !onBeforeEnter()) return;
    for (const seat of seats) {
      const result = invitation
        ? await client.rpc("join_friend_room", { p_invitation: invitation, p_seat: seat })
        : await client.rpc("join_invite_room", { requested_code: hostRoom!.code, requested_seat: seat });
      if (result.error && isOccupiedSeat(result.error)) continue;
      if (result.error) throw { code: "ROOM_JOIN", message: /Invitation unavailable/.test(result.error.message) ? "この招待は利用できません。再読み込みして確認してください。" : inviteRoomError(result.error) };
      if (!result.data?.[0]) throw new Error("Room unavailable");
      const room = result.data[0]; onEnter(room.room_id, room.room_name, room.capacity, seat); return;
    }
    throw new Error("Room unavailable");
  }
  const standings = [...entries].sort((a, b) => metric === "time" ? a.timeRank - b.timeRank : a.growthRank - b.growthRank);
  const date = (value: string) => new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", month: "numeric", day: "numeric" }).format(new Date(value));
  function showAddTab() {
    setTab("add");
    document.getElementById("friend-tab-add")?.focus();
  }

  if (!enabled && roomPicker) return null;

  return <section className={`friends-panel ${roomPicker ? "is-room-picker" : ""}`} aria-labelledby="friends-heading" aria-busy={busy || loading}>
    <div className="social-heading">{standalone ? <h1 id="friends-heading">フレンド</h1> : <h2 id="friends-heading">{roomPicker ? "フレンドと勉強する" : "フレンド"}</h2>}{enabled && <button className="quiet-button" disabled={busy || loading} onClick={() => void refresh()}>{loading ? "読み込み中…" : "再読み込み"}</button>}</div>
    {!enabled ? <div className="friend-empty friend-guest">
      <span className="feature-symbol" aria-hidden="true">♧</span>
      <div><h2>フレンドと勉強する</h2>
        <p>{configured ? "ログインすると、フレンド申請や部屋への招待ができます。" : "デモではフレンド申請や招待は利用できません。"}</p></div>
      {configured ? <Link className="start-button" href="/login">ログインする</Link> : onBrowseRooms && <button type="button" className="start-button" onClick={onBrowseRooms}>自習室を選ぶ</button>}
    </div> : <>
      {error && <p className="social-error" role="alert">{error}</p>}
      {message && <p className="friend-feedback" role="status">{message}</p>}
      {loading && !dashboard && <p role="status">フレンドを読み込んでいます…</p>}
      {dashboard && <>
        {!roomPicker && <div className="friend-overview"><span>フレンド <b>{dashboard.friends.length}人</b></span><span>在室が見えるフレンド <b>{dashboard.friends.filter(friend => friend.inRoom === true).length}人</b></span></div>}
        {!roomPicker && <div className="friend-tabs" role="tablist" aria-label="フレンドの表示内容">{friendTabs.map((item, index) => <button key={item.id} type="button" role="tab" id={`friend-tab-${item.id}`} aria-controls={`friend-panel-${item.id}`} aria-selected={tab === item.id} tabIndex={tab === item.id ? 0 : -1} onClick={() => setTab(item.id)} onKeyDown={event => {
          let next = index;
          if (event.key === "ArrowRight") next = (index + 1) % friendTabs.length;
          else if (event.key === "ArrowLeft") next = (index + friendTabs.length - 1) % friendTabs.length;
          else if (event.key === "Home") next = 0;
          else if (event.key === "End") next = friendTabs.length - 1;
          else return;
          event.preventDefault(); setTab(friendTabs[next].id); document.getElementById(`friend-tab-${friendTabs[next].id}`)?.focus();
        }}>{item.label}{item.id === "add" && dashboard.requests.some(request => request.incoming) && <span className="friend-tab-count" aria-label={`${dashboard.requests.filter(request => request.incoming).length}件の申請`}>{dashboard.requests.filter(request => request.incoming).length}</span>}</button>)}</div>}
        {!roomPicker && <details className="friend-sharing"><summary>共有設定<span>在室状態・ランキングへの参加</span></summary>
        <fieldset className="social-preferences"><legend>フレンドへの共有</legend>
          <label><input type="checkbox" checked={dashboard.preferences.presence} disabled={busy} onChange={e => changePreference("presence", e.target.checked)} /><span>自習室にいるか・勉強中かをフレンドに表示する</span></label>
          <small>アカウント設定の在室共有も有効な場合だけ表示します。部屋名・教科・学習本文は共有しません。ひとりの集中室は対象外です。</small>
          <label><input type="checkbox" checked={dashboard.preferences.competition} disabled={busy} onChange={e => changePreference("competition", e.target.checked)} /><span>フレンドとの週間ランキングに参加する</span></label>
          <small>参加したフレンドに今週の勉強時間・成長率・獲得XPを共有します。いつでも参加をやめられます。</small>
        </fieldset>
        </details>}
        <div id="friend-panel-list" className="friend-tab-panel" role={roomPicker ? undefined : "tabpanel"} aria-labelledby={roomPicker ? undefined : "friend-tab-list"} hidden={!roomPicker && tab !== "list"} tabIndex={0}>
        {dashboard.invitations.length > 0 && <section id="friend-invitations" className="friend-section friend-invitations"><div className="friend-section-heading"><h3>届いた招待</h3><span>{dashboard.invitations.length}件</span></div><ul className="social-list">{dashboard.invitations.map(invitation => <li key={invitation.id}><b>{invitation.nickname}からの招待</b><span>{invitation.roomName} · {date(invitation.expiresAt)}まで</span><div><button className="start-button" disabled={busy || !canInvite} onClick={() => void perform(() => join(invitation.id))}>空いている席で参加</button><button className="quiet-button" disabled={busy} onClick={() => void perform(async () => { await action("dismiss", { p_target: invitation.id }); })}>辞退</button></div></li>)}</ul></section>}
        <section id="friend-list" className="friend-section"><div className="friend-section-heading"><h3>フレンド一覧</h3><span>{dashboard.friends.length}人</span></div>{dashboard.friends.length ? <ul className="social-list">{dashboard.friends.map(friend => <li key={friend.id}><div className="friend-person"><span className="friend-avatar" aria-hidden="true">{Array.from(friend.nickname)[0] || "人"}</span><b>{friend.nickname}</b></div><span className={`friend-presence ${friend.inRoom ? "is-online" : ""}`}>{friend.inRoom === null ? "在室状態は非公開" : friend.studying ? "自習室で勉強中" : friend.inRoom ? "自習室にいます" : "在室の共有なし"}</span><div><button className="start-button" disabled={busy || !canInvite} onClick={() => void perform(async () => {
          const client = createClient()!;
          let room = hostRoom;
          if (!room) { const result = await client.rpc("create_invite_room", { requested_name: "フレンドの自習室" }); if (result.error) throw result.error; const created = result.data?.[0]; if (!created) throw new Error("Room unavailable"); room = { id: created.room_id, code: created.invite_code, name: created.room_name }; setHostRoom(room); }
          await action("invite", { p_target: friend.id, p_room: room.id }); setMessage("部屋への招待を送りました。下のボタンから自分も入室できます。");
        })}>部屋に招待</button>{!roomPicker && <details className="friend-manage"><summary aria-label={`${friend.nickname}の管理`}>管理</summary><div><button className="quiet-button" disabled={busy} onClick={() => { if (window.confirm(`${friend.nickname}とのフレンド登録を解除しますか？`)) void perform(async () => { await action("remove", { p_target: friend.id }); }); }}>解除</button><button className="quiet-button" disabled={busy} onClick={() => { if (window.confirm(`${friend.nickname}をブロックし、フレンド登録を解除しますか？`)) void perform(async () => { await action("block", { p_target: friend.id }); }); }}>ブロック</button></div></details>}</div></li>)}</ul> : <div className="friend-empty"><b>フレンドはまだいません</b><p>{roomPicker ? "登録したフレンドがここに表示されます。" : "コードを交換して、知っている相手とつながれます。"}</p>{!roomPicker && <button type="button" className="start-button" onClick={showAddTab}>フレンドを追加する</button>}</div>}</section>
        {!canInvite && <p>部屋への招待・入室にはアカウント設定の在室共有を有効にしてください。</p>}
        {hostRoom && <button className="start-button" disabled={busy || !canInvite} onClick={() => void perform(() => join())}>招待した部屋に入る</button>}
        </div>
        {!roomPicker && <div id="friend-panel-add" className="friend-tab-panel" role="tabpanel" aria-labelledby="friend-tab-add" hidden={tab !== "add"} tabIndex={0}>
        {dashboard.requests.length > 0 && <section className="friend-section"><h3>フレンド申請</h3><ul className="social-list">{dashboard.requests.map(request => <li key={request.id}><b>{request.nickname}</b><span>{request.incoming ? "あなたへの申請" : "承認待ち"}</span><div>{request.incoming && <button className="start-button" disabled={busy} onClick={() => void perform(async () => { await action("accept", { p_target: request.id }); setMessage("フレンドになりました。"); })}>承認する</button>}<button className="quiet-button" disabled={busy} onClick={() => void perform(async () => { await action("decline", { p_target: request.id }); setMessage("申請を取り消しました。"); })}>{request.incoming ? "辞退する" : "申請を取り消す"}</button></div></li>)}</ul></section>}
        <section className="friend-section friend-add-code"><h3>自分のコードを伝える</h3><p>知っている相手にコードを送り、申請を待ちましょう。</p><div className="social-code"><button className="quiet-button" disabled={busy} onClick={() => void perform(async () => { const result = await action("code"); setOwnCode(result.code); setMessage("新しいコードを発行しました。以前のコードは無効です。"); })}>フレンドコードを発行</button>
          {ownCode && <><code>{ownCode}</code><small>7日間有効。知っている相手にだけ伝えてください。</small><button className="quiet-button" onClick={() => void navigator.clipboard.writeText(ownCode).then(() => setMessage("コピーしました。"), () => setMessage("コードを選択してコピーしてください。"))}>コードをコピー</button></>}
        </div>
        </section><section className="friend-section"><h3>相手のコードで追加する</h3><p>申請後、相手が承認するとフレンドになります。</p><form className="social-request" onSubmit={event => { event.preventDefault(); void perform(async () => { await action("request", { p_code: normalizeInviteCode(code) }); setCode(""); setMessage("申請しました。相手の承認を待っています。"); }); }}><label htmlFor="friend-code">相手のフレンドコード</label><input id="friend-code" value={code} onChange={e => setCode(e.target.value)} autoComplete="off" spellCheck={false} maxLength={100} required /><button className="start-button" disabled={busy || !code.trim()}>フレンド申請</button></form></section>

        </div>}
        {!roomPicker && <div id="friend-panel-ranking" className="friend-tab-panel" role="tabpanel" aria-labelledby="friend-tab-ranking" hidden={tab !== "ranking"} tabIndex={0}>
        <section className="friend-competition" aria-labelledby="competition-heading"><h3 id="competition-heading">今週のフレンドランキング</h3><p>日本時間・月曜0時から日曜まで{weekStart && `（${date(weekStart)}開始）`}。記録された勉強時間と振り返りの経験値で集計します。</p>
          {!dashboard.preferences.competition ? <p>「共有設定」から週間ランキングへの参加を選べます。</p> : rankingError ? <p className="social-error" role="status">{rankingError}</p> : <>
            <div className="social-metrics" role="group" aria-label="順位の基準"><button aria-pressed={metric === "time"} onClick={() => setMetric("time")}>勉強時間</button><button aria-pressed={metric === "growth"} onClick={() => setMetric("growth")}>ペットの成長率</button></div>
            {standings.length ? <ol className="social-standings">{standings.map(row => <li key={row.id}><strong>{metric === "time" ? row.timeRank : row.growthRank}位</strong><b>{row.nickname}</b><span>{metric === "time" ? `${row.minutes}分` : `${row.growthRate}%`}<small>今週 +{row.experience} XP</small></span></li>)}</ol> : <p>参加中の記録はまだありません。</p>}
          </>}
        </section>
        </div>}

      </>}
    </>}
  </section>;
}
