import { getReflectionExperience, getStudyTimeExperience, type ReflectionAssessment } from "@manabi/study-core";

const accuracyLabels = { supported: "おおむね正確", needs_review: "確認したい点あり", uncertain: "判断保留" };
const specificityLabels = { concrete: "具体的に説明できた", partial: "もう少し詳しくできそう", vague: "具体的な内容を加えてみよう" };

export default function ReflectionAssessmentSummary({ assessment, historical = false, studySeconds = 0 }: { assessment?: ReflectionAssessment | null; historical?: boolean; studySeconds?: number }) {
  return <div className="reflection-assessment">
    {assessment ? <>
      <p><b>正確性：{accuracyLabels[assessment.accuracy]}</b><span>{assessment.accuracyReason}</span></p>
      <p><b>具体性：{specificityLabels[assessment.specificity]}</b><span>{assessment.specificityReason}</span></p>
      <p>{historical ? "保存時の内容XPの目安" : "今回の成長"}：基本10 XP{assessment.accuracy === "supported" ? ` ＋ 正確性15 XP${assessment.specificity === "concrete" ? " ＋ 具体性10 XP" : assessment.specificity === "partial" ? " ＋ 具体性5 XP" : ""}` : "（内容の加点は保留）"}{!historical && ` ＋ 時間${getStudyTimeExperience(studySeconds)} XP`} ＝ {getReflectionExperience(assessment) + (historical ? 0 : getStudyTimeExperience(studySeconds))} XP</p>
      <small>AIによる説明の確認です。成績や能力の判定ではなく、誤りが含まれることもあります。</small>
    </> : !historical && <p>AIの内容確認前でも、保存すると基本の10 XPを受け取れます。時間の分は +{getStudyTimeExperience(studySeconds)} XPです。</p>}
    {!historical && <small>時間XPは休憩を除く勉強5分に1 XP、1回最大30 XP。AIの内容確認とは別の加点です。同じ記録の再保存では増えません。</small>}
  </div>;
}
