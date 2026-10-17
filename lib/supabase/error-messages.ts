export function getStudyDataLoadErrorMessage(error: unknown) {
  const code = getSupabaseErrorCode(error);

  if (code === "PGRST204" || code === "42703") {
    return "学習記録のDB項目が不足しています。Supabase SQL Editorで最新のstudy_log_feedback migrationを実行してください。";
  }
  if (code === "PGRST205" || code === "42P01") {
    return "学習記録のテーブルがありません。Supabase SQL Editorでmigrationsをファイル名順に実行してください。";
  }
  if (code === "42501" || code === "PGRST301" || code === "401") {
    return "DBの読み取り権限を確認できません。Googleログインをやり直し、SupabaseのRLS migrationが適用済みか確認してください。";
  }
  if (error instanceof TypeError) {
    return "Supabaseへ通信できません。ネットワークとProject URLを確認してください。";
  }

  return code
    ? `クラウド記録を読み込めません（Supabaseエラー ${code}）。接続設定とDB migrationを確認してください。`
    : "クラウド記録を読み込めません。接続設定と通信状態を確認してください。";
}

function getSupabaseErrorCode(error: unknown) {
  if (!error || typeof error !== "object" || !("code" in error)) return "";
  const code = error.code;
  return typeof code === "string" ? code : "";
}
