"use client";

import { useCallback, useEffect, useState } from "react";

type Report = { id: string; reporter_id: string | null; reported_user_id: string | null; room_id: string | null; category: string; details: string; status: string; created_at: string; suspended_until: string | null };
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

  async function updateReport(id: string, change: { status: string } | { suspend: boolean }) {
    setBusyId(id);
    try {
      const response = await fetch("/api/moderation/reports", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...change }) });
      if (!response.ok) { setMessage("状態を更新できませんでした。"); return; }
      await load();
    } catch {
      setMessage("通信に失敗し、状態を更新できませんでした。時間をおいて再度お試しください。");
    } finally {
      setBusyId("");
    }
  }

  return <main className="moderation-page" aria-labelledby="moderation-title"><header><h1 id="moderation-title">通報の確認</h1><p>通報内容を確認し、対応状況を更新できます。</p></header>
    <div className="moderation-tools"><a href="/">ホームへ</a><button className="quiet-button" disabled={loading || !!busyId} onClick={() => void load()}>{loading ? "読み込み中…" : "再読み込み"}</button></div>
    {message && <p className="moderation-message" role="status">{message}</p>}
    <div className="moderation-list" aria-busy={loading}>{reports.map((report) => <article key={report.id} className="moderation-card"><div className="moderation-card-top"><h2>{categoryNames[report.category] ?? "その他"}</h2><time dateTime={report.created_at}>{new Date(report.created_at).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })}</time></div><p>{report.details || "補足はありません"}</p><dl><div><dt>通報者ID</dt><dd>{report.reporter_id ?? "退会済み"}</dd></div><div><dt>対象者ID</dt><dd>{report.reported_user_id ?? "退会済み"}</dd></div><div><dt>ルームID</dt><dd>{report.room_id ?? "削除済み"}</dd></div></dl><div className="moderation-card-actions"><span>状態：{statusNames[report.status] ?? report.status}</span><select aria-label="対応状況" value={report.status} disabled={busyId === report.id} onChange={(event) => void updateReport(report.id, { status: event.target.value })}>{Object.entries(statusNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select>
      {report.reported_user_id && <button type="button" className="quiet-button" disabled={!!busyId} onClick={() => {
        const suspend = !report.suspended_until;
        if (window.confirm(suspend ? "対象者の共有ルーム利用を24時間停止しますか？" : "対象者の共有ルーム利用停止を解除しますか？")) {
          void updateReport(report.id, { suspend });
        }
      }}>{report.suspended_until ? "利用停止を解除" : "共有ルーム利用を24時間停止"}</button>}
      {report.suspended_until && <small>停止期限 {new Date(report.suspended_until).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })}</small>}
    </div></article>)}</div>
  </main>;
}
