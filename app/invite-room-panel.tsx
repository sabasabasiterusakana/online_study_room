"use client";

import { useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { inviteRoomError, isOccupiedSeat, normalizeInviteCode } from "@/lib/invite-room";

type Props = { seats: string[]; enabled: boolean; onOpenSettings: () => void; onBeforeEnter?: () => boolean; onEnter: (roomId: string, roomName: string, capacity: number, seat: string) => void };
type CreatedRoom = { room_id: string; invite_code: string; room_name: string; expires_at: string };

export default function InviteRoomPanel({ seats, enabled, onEnter, onOpenSettings, onBeforeEnter }: Props) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [created, setCreated] = useState<CreatedRoom | null>(null);
  const [seat, setSeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function createRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = createClient();
    if (!supabase || !enabled || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await supabase.rpc("create_invite_room", { requested_name: name.trim() });
      if (error || !data?.[0]) { setMessage(inviteRoomError(error)); return; }
      setCreated(data[0] as CreatedRoom);
    } catch { setMessage("通信できませんでした。接続を確認して、もう一度部屋を作成してください。"); }
    finally { setBusy(false); }
  }

  async function enter(roomCode: string) {
    const supabase = createClient();
    if (!supabase || !enabled || busy) return;
    const normalizedCode = normalizeInviteCode(roomCode);
    if (!/^[0-9A-F]{24}$/.test(normalizedCode)) {
      setMessage("招待コードは24文字です。コードを確認してください。");
      return;
    }
    if (onBeforeEnter && !onBeforeEnter()) return;
    setBusy(true);
    setMessage("");
    try {
      for (const candidate of seat ? [seat] : seats) {
        const { data, error } = await supabase.rpc("join_invite_room", { requested_code: normalizedCode, requested_seat: candidate });
        if (error && !seat && isOccupiedSeat(error)) continue;
        if (error || !data?.[0]) { setMessage(inviteRoomError(error)); return; }
        const joined = data[0] as { room_id: string; room_name: string; capacity: number };
        onEnter(joined.room_id, joined.room_name, joined.capacity, candidate);
        return;
      }
      setMessage("空いている席がありません。友達が退室してから再試行してください。");
    } catch { setMessage("通信できませんでした。接続を確認して、もう一度参加してください。"); }
    finally { setBusy(false); }
  }

  async function copyCode(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage("招待コードをコピーしました。");
    } catch {
      setMessage("コピーできませんでした。コードを選択してコピーしてください。");
    }
  }

  return <div className="invite-room-workspace" aria-busy={busy}>
    {!enabled ? <section className="lobby-invite-card invite-room-unavailable"><span className="feature-symbol" aria-hidden="true">♧</span><h2>友だちルームを使うには</h2><p>ログインと、アカウント設定の「在室共有」が必要です。共有する内容を確認してから有効にしてください。</p><button className="quiet-button" type="button" onClick={onOpenSettings}>公開範囲を確認する</button></section> : <>
      {message && <p className="invite-room-message" role="status">{message}</p>}
      <section className="lobby-invite-card"><h2>コードで参加する</h2><p>友だちから届いた招待コードを入力してください。</p>
      <form className="invite-room-form invite-join-form" onSubmit={(event) => { event.preventDefault(); void enter(code); }}>
        <label htmlFor="invite-code">招待コード</label>
        <input id="invite-code" value={code} maxLength={100} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(event) => setCode(event.target.value)} placeholder="24文字のコード" required />
        <label htmlFor="invite-seat">座る席</label>
        <select id="invite-seat" value={seat} onChange={(event) => setSeat(event.target.value)}><option value="">空いている席に座る</option>{seats.map((option) => <option key={option} value={option}>{option}</option>)}</select>
        <button className="invite-join-button" type="submit" disabled={busy}>{busy ? "参加中…" : "このコードで参加する"}</button>
      </form>
      </section>
      <section className="lobby-invite-card"><h2>部屋を作って招待する</h2><p>部屋を作ると、7日間有効な招待コードが届きます。</p>
      <form className="invite-room-form" onSubmit={createRoom}>
        <label htmlFor="invite-room-name">部屋の名前</label>
        <input id="invite-room-name" value={name} maxLength={30} onChange={(event) => setName(event.target.value)} placeholder="例：放課後の勉強部屋" required />
        <button className="invite-create-button" type="submit" disabled={busy}>{busy ? "処理中…" : "部屋を作る"}</button>
      </form>
      {created && <div className="invite-code-card"><span>招待コード（7日間有効）</span><code>{created.invite_code}</code><small>知っている相手にだけ伝えてください。</small><button type="button" onClick={() => void copyCode(created.invite_code)}>コードをコピー</button><button type="button" disabled={busy} onClick={() => void enter(created.invite_code)}>この部屋に入る</button></div>}
      </section>
    </>}
  </div>;
}
