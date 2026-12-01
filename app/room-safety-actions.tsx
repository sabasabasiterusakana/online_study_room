"use client";

import { useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { createClient } from "@/lib/supabase/client";
import { useDialogFocus } from "./use-dialog-focus";

type Props = { userId: string; nickname: string; roomId: string };

export default function RoomSafetyActions({ userId, nickname, roomId }: Props) {
  const [open, setOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [category, setCategory] = useState("other");
  const [details, setDetails] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef<HTMLElement | null>(null);
  useDialogFocus(reportOpen, dialogRef, () => { if (!busy) setReportOpen(false); });

  async function report(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = createClient();
    if (!supabase || busy) return;
    setBusy(true);
    const { error } = await supabase.rpc("submit_room_report", {
      target_user_id: userId,
      target_room_id: roomId,
      report_category: category,
      report_details: details.trim(),
    });
    setBusy(false);
    if (error) { setMessage("通報を送信できませんでした。時間をおいて再度お試しください。"); return; }
    setMessage("通報を受け付けました。確認後、必要な対応を行います。");
    setReportOpen(false);
  }

  async function block() {
    const supabase = createClient();
    if (!supabase || busy) return;
    setBusy(true);
    const { error } = await supabase.rpc("block_room_member", { target_user_id: userId });
    setBusy(false);
    if (error) { setMessage("ブロックできませんでした。時間をおいて再度お試しください。"); return; }
    window.dispatchEvent(new Event("room-presence-refresh"));
    window.dispatchEvent(new CustomEvent("room-author-blocked", { detail: userId }));
    setMessage(`${nickname}さんをブロックしました。この部屋ではお互いの表示が隠れます。`);
    setOpen(false);
  }

  return <div className="room-safety-actions">
    <button type="button" className="room-safety-trigger" aria-expanded={open} onClick={() => setOpen((value) => !value)}>安全設定</button>
    {open && <div className="room-safety-menu">
      <button type="button" onClick={() => { setReportOpen(true); setMessage(""); }}>この利用者を通報</button>
      <button type="button" onClick={() => void block()} disabled={busy}>この利用者をブロック</button>
    </div>}
    {reportOpen && createPortal(<div className="room-safety-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setReportOpen(false); }}>
      <section ref={dialogRef} className="room-safety-dialog" role="dialog" aria-modal="true" aria-labelledby="room-report-title">
        <button type="button" className="room-safety-close" aria-label="閉じる" onClick={() => setReportOpen(false)}>×</button>
        <p className="kicker">SAFETY</p><h2 id="room-report-title">利用者を通報</h2>
        <p>{nickname}さんについて、該当する内容を選んでください。通報内容は管理担当者のみ確認できます。</p>
        <form onSubmit={report}>
          <label>通報の理由<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="harassment">嫌がらせ・迷惑行為</option><option value="inappropriate_name">不適切な表示名</option><option value="privacy">個人情報の公開</option><option value="other">その他</option></select></label>
          <label>補足（任意）<textarea value={details} maxLength={500} onChange={(event) => setDetails(event.target.value)} rows={4} placeholder="状況を簡潔に記入してください" /></label>
          <small>{details.length} / 500文字</small>
          <button type="submit" disabled={busy}>{busy ? "送信中…" : "通報を送信"}</button>
        </form>
      </section>
    </div>, document.body)}
    {message && <p className="room-safety-message" role="status">{message}</p>}
  </div>;
}
