import { getPetNutrition, getPetSpeechStage, type Subject } from "@manabi/study-core";

const stageLabels = { first: "ことばを覚え中", growing: "少し話せる", fluent: "つながりを話せる" };

export default function PetNutrition({ logs }: { logs: { id: string; subject: Subject; body: string; saved: boolean }[] }) {
  const nutrients = getPetNutrition(logs);
  return <section className="pet-nutrition" aria-labelledby="nutrition-title">
    <h2 id="nutrition-title">学びの栄養</h2>
    <p>おはなし1件で、教科に応じた栄養1こ。3こ・8こで、その教科の話し方が育ちます。</p>
    <ul>{nutrients.map(({ subject, name, count }) => <li key={subject}><span>{subject}<b>{name}</b><small>{stageLabels[getPetSpeechStage(count)]}</small></span><strong>{count}<small>こ</small></strong></li>)}</ul>
    <small>削除した記録は集計に含みません。</small>
  </section>;
}
