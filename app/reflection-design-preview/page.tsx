import { notFound } from "next/navigation";
import PetPortrait from "../pet-portrait";
import styles from "./preview.module.css";

const concepts = [
  { id: "a", title: "向かい合う", description: "ペットを大きく正面に。一度に一つの問いと入力だけを見せ、ふたりの時間に集中する。", label: "おすすめ", className: styles.face },
  { id: "b", title: "同じ机で話す", description: "机の向こうでペットが聞く。自習室の温かさを引き継ぎ、勉強の続きとして話す。", label: "空間を感じる", className: styles.desk },
  { id: "c", title: "会話ノート", description: "ペットの顔を見ながら、ふたりの言葉を読み返す。対面感と会話の流れを両立する。", label: "読み返しやすい", className: styles.notebook },
];

export default function ReflectionDesignPreview() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <main className={styles.page}>
    <header className={styles.header}>
      <a href="/?designPreview=1">← アプリへ</a>
      <p>振り返りのデザイン比較</p>
      <h1>ペットと、ふたりで話す。</h1>
      <p>同じペット・同じ色で、距離感の違う3案。表示は固定見本で、AIへの送信・保存はしません。</p>
      <nav aria-label="比較案"><a href="#a">A 向かい合う</a><a href="#b">B 同じ机で話す</a><a href="#c">C 会話ノート</a></nav>
    </header>
    <div className={styles.grid}>{concepts.map(concept => <section className={styles.concept} id={concept.id} key={concept.id} aria-labelledby={`title-${concept.id}`}>
      <div className={styles.caption}><span>{concept.id.toUpperCase()} / {concept.label}</span><h2 id={`title-${concept.id}`}>{concept.title}</h2><p>{concept.description}</p></div>
      <div className={`${styles.screen} ${concept.className}`}>
        <div className={styles.topbar}><span>← ふりかえる</span><span>数学 · 二次関数</span></div>
        <div className={styles.stage}>
          {concept.id === "b" && <div className={styles.window} aria-hidden="true"><i /><i /><i /><i /></div>}
          <div className={styles.pet}><PetPortrait species="sprout" level={2} /></div>
          <span className={styles.petName}>まめ</span>
          {concept.id === "b" && <div className={styles.table} aria-hidden="true"><span /></div>}
        </div>
        <div className={styles.dialogue}>
          {concept.id === "c" && <div className={styles.previous}><small>あなた</small><p>グラフを動かすと、頂点もいっしょに動くんだ。</p></div>}
          <div className={styles.words}><small>まめ</small><p>なるほど、頂点に注目したんだね。</p><p>右に動かすと、式はどう変わるのかな？</p></div>
        </div>
        <div className={styles.composer}>
          <label htmlFor={`answer-${concept.id}`}>まめへのお返事</label>
          <textarea id={`answer-${concept.id}`} placeholder="思いついたことを、ひとこと…" readOnly aria-describedby="mock-note" />
          <div className={styles.composerActions}><span>0 / 700</span><button type="button" disabled>お返事を送る →</button></div>
          <div className={styles.secondary}><span>ここまでで保存する</span><span>送信・保存の詳細 ↗</span></div>
        </div>
      </div>
      <p className={styles.scope}>{concept.id === "a" ? "過去の会話は開閉式へ。ペットと今の言葉を主役に。" : concept.id === "b" ? "背景は静止。机・窓は既存のブロック調から。" : "会話を縦に残す。入力中もペットの顔が見える配置。"}</p>
    </section>)}</div>
    <footer id="mock-note" className={styles.footer}>比較用の静止モックです。採用後は、手動保存・再試行・入力保持・低モーションを維持します。色とペットの造形は共通、画面の配置だけを比較しています。</footer>
  </main>;
}
