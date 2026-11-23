"use client";

import { useCallback, useEffect, useState } from "react";

type Report = { id: string; reporter_id: string; reported_user_id: string; room_id: string; category: string; details: string; status: string; created_at: string };
const categoryNames: Record<string, string> = { harassment: "嫌がらせ・迷惑行為", inappropriate_name: "不適切な表示名", privacy: "個人情報の公開", other: "その他" };
const statusNames: Record<string, string> = { new: "未確認", reviewing: "確認中", resolved: "対応済み", dismissed: "対応不要" };

export default function ReportsPage() {
  const [reports, setReports] = useState<Report[]>([]);
  const [message, setMessage] = useState("通報一覧を読み込んでいます…");
  const [busyId, setBusyId] = useState("");
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/moderation/reports", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) { setReports([]); setMessage(response.status === 401 ? "ログインが必要です。ログインしてから開き直してください。" : response.status === 403 ? "このページを閲覧する権限がありません。" : response.status === 503 ? "管理機能が未設定です。環境変数とSupabase設定を確認してください。" : "通報一覧を読み込めませんでした。"); return; }
      setReports(result.reports ?? []);
      setMessage(result.reports?.length ? "" : "現在、通報はありません。");
    } catch { setReports([]); setMessage("通信に失敗しました。時間をおいて再度お試しください。"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function updateStatus(id: string, status: string) {
    setBusyId(id);
    try {
      const response = await fetch("/api/moderation/reports", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status }) });
      if (!response.ok) { setMessage("状態を更新できませんでした。"); return; }
      await load();
    } catch {
      setMessage("通信に失敗し、状態を更新できませんでした。時間をおいて再度お試しください。");
    } finally {
      setBusyId("");
    }
  }

  return <main className="moderation-page"><header><p className="kicker">SAFETY REVIEW</p><h1>通報の確認</h1><p>通報内容はこの管理画面からのみ確認できます。対応状況を更新してください。</p></header>
    {message && <p className="moderation-message" role="status">{message}</p>}
    <div className="moderation-tools"><a href="/">ホームへ</a><button className="quiet-button" disabled={loading || !!busyId} onClick={() => void load()}>{loading ? "読み込み中…" : "再読み込み"}</button></div>
    <div className="moderation-list">{reports.map((report) => <article key={report.id} className="moderation-card"><div className="moderation-card-top"><strong>{categoryNames[report.category] ?? "その他"}</strong><time dateTime={report.created_at}>{new Date(report.created_at).toLocaleString("ja-JP")}</time></div><p>{report.details || "補足はありません"}</p><dl><div><dt>通報者ID</dt><dd>{report.reporter_id}</dd></div><div><dt>対象者ID</dt><dd>{report.reported_user_id}</dd></div><div><dt>ルームID</dt><dd>{report.room_id}</dd></div></dl><div className="moderation-card-actions"><span>状態：{statusNames[report.status] ?? report.status}</span><select aria-label="対応状況" value={report.status} disabled={busyId === report.id} onChange={(event) => void updateStatus(report.id, event.target.value)}>{Object.entries(statusNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></div></article>)}</div>
  </main>;
}
