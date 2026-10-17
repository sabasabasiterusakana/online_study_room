"use client";

import { useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

type Props = { seats: string[]; enabled: boolean; onEnter: (roomId: string, roomName: string, capacity: number, seat: string) => void };
type CreatedRoom = { room_id: string; invite_code: string; room_name: string; expires_at: string };

export default function InviteRoomPanel({ seats, enabled, onEnter }: Props) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [created, setCreated] = useState<CreatedRoom | null>(null);
  const [seat, setSeat] = useState(seats[0] ?? "A1");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function createRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = createClient();
    if (!supabase || !enabled || busy) return;
    setBusy(true);
    setMessage("");
    const { data, error } = await supabase.rpc("create_invite_room", { requested_name: name.trim() });
    setBusy(false);
    if (error || !data?.[0]) {
      setMessage("部屋を作成できませんでした。設定と通信状態を確認してください。");
      return;
    }
    setCreated(data[0] as CreatedRoom);
    setCode("");
  }

  async function enter(roomCode: string) {
    const supabase = createClient();
    if (!supabase || !enabled || busy) return;
    const normalizedCode = roomCode.replace(/[\s-]/g, "").toUpperCase();
    if (normalizedCode.length !== 24) {
      setMessage("招待コードは24文字です。コードを確認してください。");
      return;
    }
    setBusy(true);
    setMessage("");
    const { data, error } = await supabase.rpc("join_invite_room", { requested_code: normalizedCode, requested_seat: seat });
    setBusy(false);
    if (error || !data?.[0]) {
      const detail = error?.message ?? "";
      setMessage(detail.includes("Seat is occupied") ? "その席は使用中です。別の席を選んでください。" : detail.includes("full") ? "この部屋は満席です。" : "参加できませんでした。コードの期限と通信状態を確認してください。");
      return;
    }
    const joined = data[0] as { room_id: string; room_name: string; capacity: number };
    onEnter(joined.room_id, joined.room_name, joined.capacity, seat);
  }

  async function copyCode(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage("招待コードをコピーしました。");
    } catch {
      setMessage("コピーできませんでした。コードを選択してコピーしてください。");
    }
  }

  return <article className="room-choice-card invite-room-card">
    <div className="room-choice-art invite-room-art" aria-hidden="true"><span>↗</span><i /><i /><b>＋</b></div>
    <p className="kicker">INVITE STUDY ROOM</p>
    <h2>招待ルーム</h2>
    <p>コードを知っている人だけが入れる、4人までの学習部屋です。コードの有効期限は7日間です。</p>
    {!enabled ? <p className="room-choice-note">Googleログインと在室共有設定を有効にすると利用できます。</p> : <>
      <form className="invite-room-form" onSubmit={createRoom}>
        <label htmlFor="invite-room-name">新しい部屋を作る</label>
        <input id="invite-room-name" value={name} maxLength={30} onChange={(event) => setName(event.target.value)} placeholder="部屋の名前" required />
        <button className="invite-create-button" type="submit" disabled={busy}>{busy ? "処理中…" : "招待コードを発行"}</button>
      </form>
      {created && <div className="invite-code-card"><span>招待コード（7日間有効）</span><code>{created.invite_code}</code><button type="button" onClick={() => void copyCode(created.invite_code)}>コードをコピー</button><button type="button" disabled={busy} onClick={() => void enter(created.invite_code)}>この部屋に入る</button></div>}
      <form className="invite-room-form invite-join-form" onSubmit={(event) => { event.preventDefault(); void enter(code); }}>
        <label htmlFor="invite-code">招待コードで参加</label>
        <input id="invite-code" value={code} maxLength={26} autoCapitalize="characters" autoComplete="off" onChange={(event) => setCode(event.target.value)} placeholder="24文字のコード" />
        <label htmlFor="invite-seat">座る席</label>
        <select id="invite-seat" value={seat} onChange={(event) => setSeat(event.target.value)}>{seats.map((option) => <option key={option} value={option}>{option}</option>)}</select>
        <button type="submit" disabled={busy}>{busy ? "参加中…" : "コードを確認して参加"}</button>
      </form>
      {message && <p className="invite-room-message" role="status">{message}</p>}
    </>}
  </article>;
}
