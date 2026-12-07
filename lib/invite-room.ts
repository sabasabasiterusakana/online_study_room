export function normalizeInviteCode(value: string) {
  return value.normalize("NFKC").replace(/[\s\-‐‑–—−]/gu, "").toUpperCase();
}

export function isOccupiedSeat(error: { code?: string; message?: string }) {
  return error.message?.includes("Seat is occupied") || (error.code === "23505" && error.message?.includes("room_members_room_id_seat_id_key"));
}

export function inviteRoomError(error: { code?: string; message?: string } | null) {
  const detail = error?.message ?? "";
  if (isOccupiedSeat(error ?? {})) return "その席は使用中です。「空いている席に座る」か別の席を選んでください。";
  if (detail.includes("Room is full")) return "この部屋は満席です。友達が退室してから、もう一度参加してください。";
  if (/invalid or expired|Invalid invite code/.test(detail)) return "コードが違うか、有効期限が切れています。友達に新しい招待コードを発行してもらってください。";
  if (/Authentication required|JWT|not authenticated/i.test(detail) || error?.code === "PGRST301") return "ログインの有効期限が切れています。ログインし直してから参加してください。";
  if (detail.includes("Presence sharing is disabled")) return "在室共有が無効です。アカウント設定で在室共有を有効にしてから参加してください。";
  if (detail.includes("Room access suspended")) return "共有ルームの利用は一時停止中です。";
  if (["PGRST202", "42883", "42P01", "42703"].includes(error?.code ?? "")) return "友達ルームのサーバー設定が完了していません。管理者が招待ルームのDB更新を適用した後に再試行してください。";
  if (/fetch|network|timeout/i.test(detail)) return "通信できませんでした。接続を確認して、もう一度参加してください。";
  return `参加できませんでした。もう一度お試しください。続く場合は管理者へエラー番号 ${error?.code ?? "応答なし"} を伝えてください。`;
}
