"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { subjectNutrition, type PetProgress, type ReflectionAssessment, type Subject } from "@manabi/study-core";
import PetPortrait from "./pet-portrait";
import ReflectionAssessmentSummary from "./reflection-assessment";
import { parseReflectionReply, reflectionMessages, type ReflectionSource } from "@/lib/reflection";

export type ReflectionDraft = {
  body: string;
  reaction: string;
  question: string;
  answer: string;
  feedback: string;
  responseSource: ReflectionSource;
  assessment: ReflectionAssessment | null;
};

export default function ReflectionForm({ body, onBodyChange, subject, topic, onSave, pet, studySeconds = 0 }: {
  body: string;
  onBodyChange: (value: string) => void;
  subject: Subject;
  topic: string;
  onSave: (draft: ReflectionDraft) => Promise<void>;
  pet: Pick<PetProgress, "species" | "level" | "equippedPetCosmetic">;
  studySeconds?: number;
}) {
  const petName = { sprout: "まめ", cloud: "くも", ember: "ぽか" }[pet.species];
  const portrait = <PetPortrait species={pet.species} level={pet.level} decoration={pet.equippedPetCosmetic} />;
  const [reaction, setReaction] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState("");
  const [review, setReview] = useState<{ body: string; answer: string; assessment: ReflectionAssessment } | null>(null);
  const assessment = review?.body === body.trim() && review.answer === answer.trim() ? review.assessment : null;
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [retryStage, setRetryStage] = useState<"question" | "feedback">("question");
  const requestRef = useRef<{ controller: AbortController; generation: number } | null>(null);
  const generation = useRef(0);
  const savingRef = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; generation.current++; requestRef.current?.controller.abort(); };
  }, []);

  function invalidate() {
    generation.current++;
    requestRef.current?.controller.abort();
    requestRef.current = null;
    setBusy(false);
    setError("");
    setSaveError("");
  }

  async function send(stage: "question" | "feedback") {
    if (requestRef.current || savingRef.current || !body.trim() || (stage === "feedback" && !answer.trim())) return;
    const controller = new AbortController();
    const currentGeneration = ++generation.current;
    requestRef.current = { controller, generation: currentGeneration };
    setBusy(true);
    setError("");
    setRetryStage(stage);
    const timeout = window.setTimeout(() => controller.abort(), 30_000);
    try {
      const response = await fetch("/api/reflection", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ requestId: crypto.randomUUID(), stage, subject, topic, body: body.trim(), ...(stage === "feedback" ? { question, answer: answer.trim() } : {}) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(reflectionMessages[result.error] ?? reflectionMessages.unavailable);
      const reply = parseReflectionReply(result, stage);
      if (!reply) throw new Error(reflectionMessages.unavailable);
      if (!alive.current || generation.current !== currentGeneration) return;
      setReview(reply.assessment ? { body: body.trim(), answer: stage === "feedback" ? answer.trim() : "", assessment: reply.assessment } : null);
      if (stage === "question") { setReaction(reply.reaction); setQuestion(reply.question); setFeedback(""); }
      else setFeedback(reply.feedback);
    } catch (reason) {
      if (!alive.current || generation.current !== currentGeneration) return;
      setError(controller.signal.aborted ? reflectionMessages.timeout : reason instanceof Error ? reason.message : reflectionMessages.unavailable);
    } finally {
      window.clearTimeout(timeout);
      if (alive.current && generation.current === currentGeneration) { requestRef.current = null; setBusy(false); }
    }
  }

  async function save() {
    if (!body.trim() || savingRef.current) return;
    invalidate();
    savingRef.current = true;
    setSaving(true);
    try {
      await onSave({ body: body.trim(), reaction, question, answer: answer.trim(), feedback, responseSource: question || feedback ? "openai" : "manual", assessment });
      if (alive.current) { setReaction(""); setQuestion(""); setAnswer(""); setFeedback(""); setReview(null); }
    } catch (reason) {
      if (alive.current) setSaveError(reason instanceof Error && reason.message === "Time XP migration required" ? "時間XPのサーバー更新が必要です。管理者がDB更新を適用してから再保存してください。入力は残っています。" : "保存できませんでした。入力は残っています。通信を確認して、もう一度保存してください。");
    } finally {
      savingRef.current = false;
      if (alive.current) setSaving(false);
    }
  }

  function submit(event: FormEvent) { event.preventDefault(); void send(question ? "feedback" : "question"); }

  return <>
    <div className="pet-listener"><div className="pet-listener-portrait">{portrait}</div><div><small>{petName}</small><p>{busy ? "うん、ちょっと考えてみるね。" : question ? "教えてくれてありがとう。一緒に考えよう。" : `今日は${subject}を勉強したんだね。どんなことがわかった？`}</p></div></div>
    <p className="nutrition-preview">このおはなしを保存すると「{subjectNutrition[subject]}」の栄養が1つ届きます。</p>
    <p className="ai-disclosure" id="reflection-disclosure">送信すると教科・学習内容・おはなし・質問へのお返事をOpenAIへ送ります。本名や学校名は書かないでください。<Link href="/privacy" target="_blank" rel="noopener noreferrer">送信・保存の詳細（別タブ）</Link></p>
    <form onSubmit={submit} aria-busy={busy || saving}>
      <label className="input-label" htmlFor="reflection">{petName}へのおはなし</label>
      <textarea id="reflection" value={body} maxLength={700} disabled={saving} aria-describedby="reflection-disclosure" onChange={(event) => {
        invalidate(); setReaction(""); setQuestion(""); setAnswer(""); setFeedback(""); setReview(null); onBodyChange(event.target.value);
      }} placeholder="ねえ、今日わかったのはね…" />
      <div className="reflection-meta"><span>{body.length} / 700</span></div>
      {!question && <button className="start-button reflect-button" type="submit" disabled={busy || saving || !body.trim()}>{busy ? `${petName}が考えています…` : `${petName}に話す`}</button>}
      {question && <div className="reflection-conversation">
        <div className="feedback-card" role="status"><span className="pet-reply-portrait" aria-hidden="true">{portrait}</span><div><small>{petName}</small><p>{reaction}</p><p>{question}</p></div></div>
        <label className="input-label" htmlFor="reflection-answer">質問へのお返事（省略できます）</label>
        <textarea id="reflection-answer" value={answer} maxLength={700} disabled={saving} onChange={(event) => { invalidate(); setAnswer(event.target.value); setFeedback(""); }} placeholder="思いついたことを、ひとこと書いてみよう。" />
        <div className="reflection-meta"><span>{answer.length} / 700</span></div>
        {!feedback && <button className="start-button reflect-button" type="submit" disabled={busy || saving || !answer.trim()}>{busy ? `${petName}が考えています…` : "お返事を送る"}</button>}
        {feedback && <div className="feedback-card" role="status"><span className="pet-reply-portrait" aria-hidden="true">{portrait}</span><div><small>{petName}</small><p>{feedback}</p></div></div>}
      </div>}
    </form>
    <ReflectionAssessmentSummary assessment={assessment} studySeconds={studySeconds} />
    {error && <div className="reflection-error" role="alert"><p>{error}</p><button type="button" className="quiet-button" disabled={busy || saving} onClick={() => void send(retryStage)}>再試行</button></div>}
    {saveError && <p className="reflection-error" role="alert">{saveError}</p>}
    <div className="reflection-save-actions"><button type="button" className={feedback ? "start-button" : "quiet-button"} disabled={saving || !body.trim()} onClick={() => void save()}>{saving ? "保存中…" : feedback ? "ふりかえりを保存する →" : question ? "ここまでで保存する" : "AIを使わず保存する"}</button></div>
    {(busy || saving) && <p className="reflection-progress" role="status">{saving ? "ふりかえりを保存しています。" : "返事を待たずに、ここまでで保存することもできます。"}</p>}
  </>;
}
