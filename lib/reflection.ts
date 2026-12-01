import { parseReflectionAssessment, type PetProgress, type ReflectionAssessment, type Subject } from "@manabi/study-core";

export type ReflectionSource = "openai" | "manual";
export type ReflectionRequest = {
  requestId: string;
  stage: "question" | "feedback";
  subject: Subject;
  topic: string;
  body: string;
  question?: string;
  answer?: string;
  species?: PetProgress["species"];
  speechStage?: "first" | "growing" | "fluent";
};
export type ReflectionReply = { reaction: string; question: string; feedback: string; assessment?: ReflectionAssessment | null };
export const reflectionMessages: Record<string, string> = {
  unauthenticated: "AIを使うにはログインしてください。入力はそのまま残っています。",
  not_configured: "AIの接続設定がありません。AIを使わずに保存できます。",
  migration_required: "AIを使うには、管理者によるデータベースの更新が必要です。AIを使わずに保存できます。",
  daily_limit: "今日のAI利用上限に達しました。明日また使えます。今はAIを使わずに保存できます。",
  monthly_limit: "今月のAI利用上限に達しました。来月また使えます。今はAIを使わずに保存できます。",
  duplicate: "この送信はすでに受け付けました。返事が届かない場合は再試行するか、AIを使わずに保存してください。",
  invalid_input: "入力内容を確認してください。説明と回答はそれぞれ700文字までです。",
  invalid_origin: "送信元を確認できません。ページを開き直してください。",
  key_invalid: "AIのAPIキーを確認できません。管理者が設定を確認するまで、AIを使わずに保存できます。",
  model_unavailable: "設定されたAIモデルを利用できません。管理者がモデルの利用権限を確認してください。",
  provider_limit: "AI側の利用枠が不足しています。時間をおくか、AIを使わずに保存してください。",
  timeout: "AIの返事に時間がかかっています。再試行するか、AIを使わずに保存できます。",
  unavailable: "AIの返事を受け取れませんでした。再試行するか、AIを使わずに保存できます。",
};

export function parseReflectionRequest(value: unknown): ReflectionRequest | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  const subjects = ["数学", "英語", "理科", "国語", "社会", "その他"];
  if (typeof item.requestId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.requestId)
    || (item.stage !== "question" && item.stage !== "feedback")
    || typeof item.subject !== "string" || !subjects.includes(item.subject)
    || typeof item.topic !== "string" || item.topic.length > 120
    || typeof item.body !== "string" || !item.body.trim() || item.body.length > 700) return null;
  const species = item.species === "cloud" || item.species === "ember" ? item.species : "sprout";
  const speechStage = item.speechStage === "growing" || item.speechStage === "fluent" ? item.speechStage : "first";
  const base = { requestId: item.requestId, stage: item.stage, subject: item.subject as Subject, topic: item.topic.trim(), body: item.body.trim(), species, speechStage } satisfies ReflectionRequest;
  if (item.stage === "feedback") {
    if (typeof item.question !== "string" || !item.question.trim() || item.question.length > 200
      || typeof item.answer !== "string" || !item.answer.trim() || item.answer.length > 700) return null;
    return { ...base, stage: "feedback", question: item.question.trim(), answer: item.answer.trim() };
  }
  return { ...base, stage: "question" };
}

export function parseReflectionReply(value: unknown, stage: ReflectionRequest["stage"]): ReflectionReply | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (typeof item.reaction !== "string" || item.reaction.length > 200
    || typeof item.question !== "string" || item.question.length > 200
    || typeof item.feedback !== "string" || item.feedback.length > 400) return null;
  if (stage === "question" ? !item.reaction.trim() || !item.question.trim() || item.feedback !== "" : !item.feedback.trim() || item.question !== "") return null;
  const assessment = item.assessment == null ? null : parseReflectionAssessment(item.assessment);
  if (item.assessment != null && !assessment) return null;
  return { reaction: item.reaction.trim(), question: item.question.trim(), feedback: item.feedback.trim(), assessment };
}
