import { getPetNutrition, type Subject } from "@manabi/study-core";

export default function PetNutrition({ logs }: { logs: { id: string; subject: Subject; body: string; saved: boolean }[] }) {
  const nutrients = getPetNutrition(logs);
  return <section className="pet-nutrition" aria-labelledby="nutrition-title">
    <h2 id="nutrition-title">学びの栄養</h2>
    <p>教科によって、届く栄養が変わります。おはなしを保存すると1つ届きます。</p>
    <ul>{nutrients.map(({ subject, name, count }) => <li key={subject}><span>{subject}<b>{name}</b></span><strong>{count}<small>こ</small></strong></li>)}</ul>
    <small>どの教科も同じように成長につながります。記録を削除すると、その分の栄養も表示から外れます。</small>
  </section>;
}
