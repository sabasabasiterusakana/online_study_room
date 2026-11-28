import { getPetNutrition, type Subject } from "@manabi/study-core";

export default function PetNutrition({ logs }: { logs: { id: string; subject: Subject; body: string; saved: boolean }[] }) {
  const nutrients = getPetNutrition(logs);
  return <section className="pet-nutrition" aria-labelledby="nutrition-title">
    <h2 id="nutrition-title">学びの栄養</h2>
    <p>おはなし1件で、教科に応じた栄養1こ。</p>
    <ul>{nutrients.map(({ subject, name, count }) => <li key={subject}><span>{subject}<b>{name}</b></span><strong>{count}<small>こ</small></strong></li>)}</ul>
    <small>削除した記録は集計に含みません。</small>
  </section>;
}
