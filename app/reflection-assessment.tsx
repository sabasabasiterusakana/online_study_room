import type { ReflectionAssessment } from "@manabi/study-core";

const accuracyLabels = { supported: "おおむね正確", needs_review: "確認したい点あり", uncertain: "判断保留" };
const specificityLabels = { concrete: "具体的に説明できた", partial: "もう少し詳しくできそう", vague: "具体的な内容を加えてみよう" };

export default function ReflectionAssessmentSummary({ assessment }: { assessment?: ReflectionAssessment | null }) {
  if (!assessment) return null;
  return <div className="reflection-assessment">
      <p><b>正確性：{accuracyLabels[assessment.accuracy]}</b><span>{assessment.accuracyReason}</span></p>
      <p><b>具体性：{specificityLabels[assessment.specificity]}</b><span>{assessment.specificityReason}</span></p>
      <small>AIによる説明の確認です。成績や能力の判定ではなく、誤りが含まれることもあります。</small>
  </div>;
}
