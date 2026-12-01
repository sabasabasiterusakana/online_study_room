"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { getPetSpeechStage, type PetProgress, type ReflectionAssessment, type Subject } from "@manabi/study-core";
import PetPortrait from "./pet-portrait";
import ReflectionAssessmentSummary from "./reflection-assessment";
import { parseReflectionReply, reflectionMessages, type ReflectionSource } from "@/lib/reflection";
import { missingStudyMigration } from "@/lib/supabase/study-data";

export type ReflectionDraft = {
  body: string;
  reaction: string;
  question: string;
  answer: string;
  feedback: string;
  responseSource: ReflectionSource;
  assessment: ReflectionAssessment | null;
  reviewRequestId?: string;
};

export default function ReflectionForm({ body, onBodyChange, subject, topic, onSave, pet, nutrition }: {
  body: string;
  onBodyChange: (value: string) => void;
  subject: Subject;
  topic: string;
  onSave: (draft: ReflectionDraft) => Promise<void>;
  pet: Pick<PetProgress, "species" | "level" | "equippedPetCosmetic">;
  nutrition?: number;
}) {
  const petName = { sprout: "まめ", cloud: "くも", ember: "ぽか" }[pet.species];
  const portrait = <PetPortrait species={pet.species} level={pet.level} decoration={pet.equippedPetCosmetic} />;
  const [reaction, setReaction] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState("");
  const [editingBody, setEditingBody] = useState(false);
  const [review, setReview] = useState<{ body: string; answer: string; assessment: ReflectionAssessment; requestId: string } | null>(null);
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
  const transcriptRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const transcript = transcriptRef.current;
    if (transcript) transcript.scrollTop = transcript.scrollHeight;
  }, [question, feedback, error, saveError, busy, saving]);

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
    const requestId = crypto.randomUUID();
    const currentGeneration = ++generation.current;
    requestRef.current = { controller, generation: currentGeneration };
    setBusy(true);
    setError("");
    setRetryStage(stage);
    const timeout = window.setTimeout(() => controller.abort(), 30_000);
    try {
      const response = await fetch("/api/reflection", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ requestId, stage, subject, topic, body: body.trim(), species: pet.species, speechStage: getPetSpeechStage(nutrition ?? 0), ...(stage === "feedback" ? { question, answer: answer.trim() } : {}) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(reflectionMessages[result.error] ?? reflectionMessages.unavailable);
      const reply = parseReflectionReply(result, stage);
      if (!reply) throw new Error(reflectionMessages.unavailable);
      if (!alive.current || generation.current !== currentGeneration) return;
      setReview(reply.assessment ? { body: body.trim(), answer: stage === "feedback" ? answer.trim() : "", assessment: reply.assessment, requestId } : null);
      if (stage === "question") { setReaction(reply.reaction); setQuestion(reply.question); setFeedback(""); setEditingBody(false); }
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
      await onSave({ body: body.trim(), reaction, question, answer: answer.trim(), feedback, responseSource: question || feedback ? "openai" : "manual", assessment, reviewRequestId: assessment ? review?.requestId : undefined });
      if (alive.current) { setReaction(""); setQuestion(""); setAnswer(""); setFeedback(""); setReview(null); }
    } catch (reason) {
      if (alive.current) setSaveError(missingStudyMigration(reason) ? "保存には管理者によるデータベースの更新が必要です。入力は残っています。" : "保存できませんでした。入力は残っています。通信を確認して、もう一度保存してください。");
    } finally {
      savingRef.current = false;
      if (alive.current) setSaving(false);
    }
  }

  function submit(event: FormEvent) { event.preventDefault(); void send(question && !editingBody ? "feedback" : "question"); }

  return <div className="reflection-dialogue">
    <div className="dialogue-stage">
      <div className="dialogue-portrait">{portrait}</div>
      <h2>{petName}</h2>
      <p role="status">{saving ? "おはなしを残しているよ" : busy ? "うん、ちょっと考えてみるね。" : "聞いているよ。"}</p>
    </div>
    <div className="dialogue-notebook">
    <div ref={transcriptRef} className="dialogue-transcript" role="region" aria-label="おはなしの履歴" tabIndex={0}>
    {!question && <div className="dialogue-turn dialogue-pet"><small>{petName}</small><p>今日は{subject}を勉強したんだね。<br />どんなことがわかった？</p></div>}
      {question && <div className="reflection-conversation">
        <div className="dialogue-turn dialogue-you"><small>あなた</small><p>{body}</p><button type="button" className="quiet-button" disabled={busy || saving} onClick={() => setEditingBody(true)}>おはなしを編集</button></div>
        <div className="dialogue-turn dialogue-pet" role="status"><small>{petName}</small><p>{reaction}</p><p>{question}</p></div>
        {feedback && <div className="dialogue-turn dialogue-you"><small>あなた</small><p>{answer}</p></div>}
        {feedback && <div className="dialogue-turn dialogue-pet" role="status"><small>{petName}</small><p>{feedback}</p></div>}
      </div>}
    {assessment && <details className="dialogue-assessment"><summary>説明へのフィードバック</summary><ReflectionAssessmentSummary assessment={assessment} /></details>}
    {error && <div className="reflection-error" role="alert"><p>{error}</p><button type="button" className="quiet-button" disabled={busy || saving} onClick={() => void send(retryStage)}>再試行</button></div>}
    {saveError && <p className="reflection-error" role="alert">{saveError}</p>}
    {(busy || saving) && <p className="reflection-progress" role="status">{saving ? "ふりかえりを保存しています。" : "返事を待たずに、ここまでで保存することもできます。"}</p>}
    </div>
    <form className="dialogue-composer" onSubmit={submit} aria-busy={busy || saving}>
      <div hidden={Boolean(question) && !editingBody}>
        <label className="input-label" htmlFor="reflection">{petName}へのおはなし</label>
        <textarea id="reflection" value={body} maxLength={700} disabled={saving} aria-describedby="reflection-disclosure" onChange={(event) => {
          invalidate(); setReaction(""); setQuestion(""); setAnswer(""); setFeedback(""); setReview(null); onBodyChange(event.target.value);
        }} placeholder="ねえ、今日わかったのはね…" />
      </div>
      <div hidden={!question || editingBody}>
        <label className="input-label" htmlFor="reflection-answer">{petName}へのお返事（任意）</label>
        <textarea id="reflection-answer" value={answer} maxLength={700} disabled={saving} onChange={(event) => { invalidate(); setAnswer(event.target.value); setFeedback(""); }} placeholder="思いついたことを、ひとこと…" />
      </div>
      <div className="dialogue-composer-meta"><span>{question && !editingBody ? answer.length : body.length} / 700</span>{editingBody && question && <button type="button" className="quiet-button" onClick={() => setEditingBody(false)}>返事に戻る</button>}</div>
      <div className="dialogue-actions">
        {(!feedback || editingBody) && <button className="start-button" type="submit" disabled={busy || saving || !(question && !editingBody ? answer.trim() : body.trim())}>{busy ? "考え中…" : question && !editingBody ? "お返事を送る" : `${petName}に話す`}</button>}
        <button type="button" className={feedback ? "start-button" : "quiet-button"} disabled={saving || !body.trim()} onClick={() => void save()}>{saving ? "保存中…" : feedback ? "ふりかえりを保存" : question ? "ここまでで保存" : "AIを使わず保存"}</button>
      </div>
    <p className="ai-disclosure" id="reflection-disclosure"><Link href="/privacy" target="_blank" rel="noopener noreferrer">送信・保存の詳細（別タブ）</Link></p>
    </form>
    </div>
  </div>;
}
