"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

const maximumCharacters = 300;
const pollInterval = 3000;
const requestTimeout = 8000;
const timeLabel = new Intl.DateTimeFormat("ja-JP", { timeStyle: "short" });

type Message = { id: string; author_id: string; nickname: string; body: string; created_at: string };
type MessageAction = "report" | "block";

function sendError(error: unknown) {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : null;
  if (code === "P0001") return "少し時間をおいてから送信してください。";
  if (code === "42501") return "参加状態を確認できません。席を選び直してください。";
  return "送信を確認できませんでした。入力は残っています。もう一度お試しください。";
}

export default function RoomChat({ roomId, userId }: { roomId: string; userId: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [readStatus, setReadStatus] = useState<"loading" | "ready" | "unavailable" | "denied" | "migration">("loading");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [reported, setReported] = useState<string[]>([]);
  const requestId = useRef<string | null>(null);
  const refresh = useRef<(() => void) | null>(null);
  const action = useRef<AbortController | null>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const length = Array.from(draft.trim()).length;

  useEffect(() => {
    const client = createClient();
    if (!client) { setReadStatus("unavailable"); return; }
    let disposed = false;
    let timer: number | undefined;
    let read: AbortController | null = null;

    async function load() {
      window.clearTimeout(timer);
      read?.abort();
      const request = new AbortController();
      read = request;
      let pollAgain = true;
      const timeout = window.setTimeout(() => request.abort(), requestTimeout);
      try {
        const { data, error } = await client!.rpc("get_room_chat", { p_room: roomId }).abortSignal(request.signal);
        if (disposed || read !== request) return;
        if (error || !Array.isArray(data)) {
          if (error?.code === "42501") {
            pollAgain = false;
            setMessages([]);
            setReadStatus("denied");
            return;
          }
          if (error?.code === "PGRST202" || error?.code === "42883") {
            pollAgain = false;
            setMessages([]);
            setReadStatus("migration");
            return;
          }
          setReadStatus("unavailable");
        } else {
          setMessages((data as Message[]).slice().reverse());
          setReadStatus("ready");
        }
      } catch {
        if (!disposed && read === request) setReadStatus("unavailable");
      } finally {
        window.clearTimeout(timeout);
        if (pollAgain && !disposed && read === request && !document.hidden) timer = window.setTimeout(reload, pollInterval);
      }
    }

    const reload = () => { if (!document.hidden) void load(); };
    function onBlocked(event: Event) {
      const authorId = (event as CustomEvent<string>).detail;
      setMessages((current) => current.filter((message) => message.author_id !== authorId));
      reload();
    }
    refresh.current = reload;
    document.addEventListener("visibilitychange", reload);
    window.addEventListener("room-author-blocked", onBlocked);
    reload();
    return () => {
      disposed = true;
      refresh.current = null;
      read?.abort();
      action.current?.abort();
      action.current = null;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", reload);
      window.removeEventListener("room-author-blocked", onBlocked);
    };
  }, [roomId]);

  useEffect(() => {
    const container = transcript.current;
    if (container && followLatest.current) container.scrollTop = container.scrollHeight;
  }, [messages]);

  async function performRequest(operation: (signal: AbortSignal) => PromiseLike<unknown>, onSuccess: () => void, getError: (error: unknown) => string) {
    if (action.current) return;
    const request = new AbortController();
    action.current = request;
    setPending(true);
    setNotice("");
    const timeout = window.setTimeout(() => request.abort(), requestTimeout);
    try {
      await operation(request.signal);
      if (action.current !== request) return;
      if (request.signal.aborted) throw new Error("Chat request timed out");
      onSuccess();
    } catch (error) {
      if (action.current === request) setNotice(getError(error));
    } finally {
      window.clearTimeout(timeout);
      if (action.current === request) {
        action.current = null;
        setPending(false);
      }
    }
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const client = createClient();
    if (!client || readStatus !== "ready" || action.current || length < 1 || length > maximumCharacters) return;
    const nonce = requestId.current ??= crypto.randomUUID();
    void performRequest(async (signal) => {
      const { data, error } = await client.rpc("send_room_chat", { p_room: roomId, p_request: nonce, p_body: draft.trim() }).abortSignal(signal);
      if (error || typeof data !== "string") throw error ?? new Error("Missing chat response");
    }, () => {
      requestId.current = null;
      setDraft("");
      followLatest.current = true;
      refresh.current?.();
    }, sendError);
  }

  function moderate(message: Message, operation: MessageAction) {
    const client = createClient();
    if (!client || readStatus !== "ready" || action.current || message.author_id === userId) return;
    if (!window.confirm(operation === "report" ? "このメッセージを通報しますか？" : `${message.nickname}さんをブロックしますか？`)) return;
    void performRequest(async (signal) => {
      const { error } = await client.rpc("moderate_room_chat", { p_room: roomId, p_message: message.id, p_action: operation }).abortSignal(signal);
      if (error) throw error;
    }, () => {
      if (operation === "report") {
        setReported((current) => [...current, message.id]);
        setNotice("メッセージを通報しました。");
      } else {
        window.dispatchEvent(new CustomEvent("room-author-blocked", { detail: message.author_id }));
        window.dispatchEvent(new Event("room-presence-refresh"));
        setNotice("ブロックしました。");
      }
    }, () => "操作を確認できませんでした。時間をおいて再度お試しください。");
  }

  return <div className="room-chat">
    <p className="room-chat-note">同じ部屋の参加者に表示されます。本名・学校名・連絡先は書かないでください。</p>
    {readStatus === "loading" && <p role="status">メッセージを読み込んでいます…</p>}
    {readStatus === "denied" && <p role="status">着席と在室共有を確認してから、もう一度開いてください。</p>}
    {readStatus === "migration" && <p role="status">チャットを使うには管理者によるデータベースの更新が必要です。</p>}
    {readStatus === "unavailable" && <div className="room-chat-status"><p role="status">メッセージを更新できません。</p><button type="button" className="quiet-button" onClick={() => refresh.current?.()}>再読み込み</button></div>}
    {readStatus === "ready" && !messages.length && <p>メッセージはまだありません。</p>}
    {messages.length > 0 && <div className="room-chat-transcript" ref={transcript} role="region" aria-label="部屋のメッセージ" tabIndex={0} onScroll={(event) => {
      const element = event.currentTarget;
      followLatest.current = element.scrollHeight - element.scrollTop - element.clientHeight < 32;
    }}>
      <ul>{messages.map((message) => <li key={message.id}>
        <div className="room-chat-message-meta"><b>{message.nickname}</b><time dateTime={message.created_at}>{timeLabel.format(new Date(message.created_at))}</time></div>
        <p>{message.body}</p>
        {message.author_id !== userId && <details className="room-chat-message-actions">
          <summary>メッセージの操作</summary>
          <button type="button" className="quiet-button" onClick={() => moderate(message, "report")} disabled={pending || readStatus !== "ready" || reported.includes(message.id)}>{reported.includes(message.id) ? "通報済み" : "通報する"}</button>
          <button type="button" className="quiet-button" onClick={() => moderate(message, "block")} disabled={pending || readStatus !== "ready"}>投稿者をブロック</button>
        </details>}
      </li>)}</ul>
    </div>}
    <form className="room-chat-compose" onSubmit={send}>
      <label htmlFor="room-chat-draft">メッセージ</label>
      <textarea id="room-chat-draft" rows={2} value={draft} maxLength={maximumCharacters * 2} disabled={pending} onChange={(event) => { requestId.current = null; setDraft(event.target.value); }} />
      <div><span>{length} / {maximumCharacters}</span><button type="submit" className="start-button" disabled={pending || readStatus !== "ready" || length < 1 || length > maximumCharacters}>送信</button></div>
    </form>
    {notice && <p role="status">{notice}</p>}
  </div>;
}
