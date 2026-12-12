import { getPetNutrition, getPetSpeechStage, type Subject } from "@manabi/study-core";

const stageLabels = { first: "ことばを覚え中", growing: "少し話せる", fluent: "つながりを話せる" };

export default function PetNutrition({ logs }: { logs: { id: string; subject: Subject; body: string; saved: boolean }[] }) {
  const nutrients = getPetNutrition(logs);
  return <section className="pet-nutrition" aria-labelledby="nutrition-title">
    <h2 id="nutrition-title">学びの栄養</h2>
    <p>おはなしを保存すると教科に応じた栄養が1こ届き、3こ・8こでその教科の話し方が育ちます。</p>
    <ul>{nutrients.map(({ subject, name, count }) => {
      const milestone = count < 3 ? 3 : 8;
      return <li key={subject}>
        <div className="nutrition-summary"><div><span>{subject}</span><b>{name}</b></div><strong>{count}<small>こ</small></strong></div>
        <progress className="learning-progress" value={Math.min(count, milestone)} max={milestone} aria-label={`${subject}の話し方の成長`} />
        <p>{stageLabels[getPetSpeechStage(count)]}{count < milestone && <> · あと{milestone - count}こ</>}</p>
      </li>;
    })}</ul>
    <small>削除した記録は集計に含みません。</small>
  </section>;
}
