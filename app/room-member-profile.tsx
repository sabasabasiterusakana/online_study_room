"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createClient } from "@/lib/supabase/client";
import type { RoomPresence } from "@/lib/supabase/presence";
import { useDialogFocus } from "./use-dialog-focus";
import RoomSafetyActions from "./room-safety-actions";

export default function RoomMemberProfile({ member, roomId, allowFriendRequest, onClose }: { member: RoomPresence; roomId: string; allowFriendRequest: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLElement>(null);
  const [request, setRequest] = useState<"idle" | "sending" | "sent" | "existing" | "error">("idle");
  useDialogFocus(true, dialog, onClose);

  async function requestFriend() {
    const client = createClient();
    if (!allowFriendRequest || !client || request === "sending") return;
    setRequest("sending");
    try {
      const { data, error } = await client.rpc("request_room_friend", { p_room: roomId, p_target: member.user_id });
      if (error || (data !== "requested" && data !== "existing")) throw error ?? new Error("Unknown request status");
      setRequest(data === "requested" ? "sent" : "existing");
    } catch { setRequest("error"); }
  }

  return createPortal(<div className="room-safety-backdrop" onClick={(event) => { if (event.currentTarget === event.target) onClose(); }}>
    <section ref={dialog} className="room-safety-dialog" role="dialog" aria-modal="true" aria-labelledby="room-member-name">
      <button className="room-safety-close" type="button" onClick={onClose} aria-label="閉じる">×</button>
      <h2 id="room-member-name">{member.nickname}</h2>
      <dl className="room-member-facts">
        <div><dt>席</dt><dd>{member.seat_id}</dd></div>
        <div><dt>在室状態</dt><dd>{member.is_studying ? "勉強中" : "在室中"}</dd></div>
        {member.share_study_details && <><div><dt>教科</dt><dd>{member.subject}</dd></div>{member.topic && <div><dt>学習内容</dt><dd>{member.topic}</dd></div>}</>}
      </dl>
      {allowFriendRequest && <><button type="button" className="start-button" disabled={request === "sending" || request === "sent" || request === "existing"} onClick={() => void requestFriend()}>
        {request === "sending" ? "送信中…" : "フレンド申請を送る"}
      </button>
      {request === "sent" && <p role="status">フレンド申請を送りました。</p>}
      {request === "existing" && <p role="status">フレンド画面で申請や登録状況を確認できます。</p>}
      {request === "error" && <p role="alert">申請できませんでした。同じ部屋にいることを確認し、もう一度お試しください。</p>}</>}
      <RoomSafetyActions userId={member.user_id} nickname={member.nickname} roomId={roomId} />
    </section>
  </div>, document.body);
}
