"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import AccountControl from "./account-control";
import { useRoomPresence } from "./use-room-presence";
import { createClient as createSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/shared";
import { deleteStudyLog, loadStudyData, saveStudyData } from "@/lib/supabase/study-data";
import {
  calculatePetGrowth,
  getPomodoroPhase,
  getSessionMinutes,
  getStudySeconds,
  type LessonReflection,
  type PetProgress,
  type Subject,
  type TimerMode,
} from "@manabi/study-core";

type View = "room" | "pet" | "records";
type RoomKind = "open" | "invite";
type StudyLog = LessonReflection & { minutes: number; saved: boolean };
type AppState = {
  subject: Subject;
  topic: string;
  roomKind: RoomKind;
  capacity: number;
  seat: string;
  timerMode: TimerMode;
  timerSeconds: number;
  timerRunning: boolean;
  timerStartedAt: number | null;
  logs: StudyLog[];
  pet: PetProgress;
};

const STORE_KEY = "manabi-web-v2";
const RoomScene = dynamic(() => import("./room-scene"), {
  ssr: false,
  loading: () => <div className="room-canvas-loading" role="status">自習室を準備しています…</div>,
});
const LEGACY_STORE_KEY = "manabi-no-mori-prototype-v1";
const subjects: Subject[] = ["数学", "英語", "理科", "国語", "社会", "その他"];
const seatOptions = ["窓ぎわ A1", "窓ぎわ A2", "本棚まえ B1", "テーブル C1"];
const subjectAccent: Record<Subject, string> = {
  数学: "#708c68", 英語: "#d49a78", 理科: "#d1b765", 国語: "#92aaa1", 社会: "#aa8991", その他: "#aaa894",
};

const initialState: AppState = {
  subject: "数学", topic: "二次関数のグラフ", roomKind: "open", capacity: 8,
  seat: "窓ぎわ A2", timerMode: "free", timerSeconds: 0, timerRunning: false, timerStartedAt: null,
  logs: [], pet: { level: 2, experience: 35 },
};

function readSavedState(): AppState {
  try {
    const current = localStorage.getItem(STORE_KEY);
    if (current) {
      const parsed = JSON.parse(current) as Partial<AppState>;
      const timerStartedAt = parsed.timerStartedAt ?? null;
      return {
        ...initialState,
        ...parsed,
        logs: (parsed.logs ?? []).filter((log) => !log.id.startsWith("sample-")),
        timerStartedAt,
        timerRunning: Boolean(parsed.timerRunning && timerStartedAt),
      };
    }
    const legacy = localStorage.getItem(LEGACY_STORE_KEY);
    if (legacy) {
      const old = JSON.parse(legacy) as { subject?: Subject; topic?: string; timerSeconds?: number; xp?: number; level?: number; streak?: number; logs?: Array<{ id: string; date: string; subject: Subject; topic: string; text: string; minutes: number; saved: boolean }> };
      return {
        ...initialState,
        subject: old.subject ?? initialState.subject,
        topic: old.topic ?? initialState.topic,
        timerSeconds: old.timerSeconds ?? 0,
        timerRunning: false,
        timerStartedAt: null,
        pet: { level: old.level ?? 2, experience: old.xp ?? 35 },
        logs: old.logs?.map((log) => ({ id: log.id, subject: log.subject, topic: log.topic, body: log.text, createdAt: log.date, minutes: log.minutes, saved: log.saved })) ?? [],
      };
    }
  } catch {
    return initialState;
  }
  return initialState;
}

function dateLabel(date = new Date()) {
  return new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long", day: "numeric", weekday: "short" }).format(date);
}

function clockLabel(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return [hours, minutes, remainder].map((value) => String(value).padStart(2, "0")).join(":");
}

function durationLabel(minutes: number) {
  if (minutes >= 60) return `${Math.floor(minutes / 60)}時間${minutes % 60 ? `${minutes % 60}分` : ""}`;
  return `${minutes}分`;
}

function getStudyStreak(logs: StudyLog[], today = new Date()) {
  const studyDays = new Set(logs.filter((log) => log.minutes > 0).map((log) => {
    const date = new Date(log.createdAt);
    return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  }));
  const cursor = new Date(today);
  cursor.setHours(0, 0, 0, 0);
  const dateKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  if (!studyDays.has(dateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (studyDays.has(dateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function getFeedback(reflection: string, topic: string) {
  const hasExample = /(たとえば|例えば|具体例|例をあげ)/.test(reflection);
  if (reflection.trim().length < 24) return `教えてくれてありがとう。「${topic}」はどんなときに使える考え方なのかな？ ひとつ例を思い出せる？`;
  if (hasExample) return `具体例もつけて説明してくれたから、まめにもイメージできたよ。${topic}の考え方、別の問題でも使えそうかな？`;
  return `自分の言葉で順番に整理できているね。${topic}でいちばん大事だと思ったところを、もう一度教えてくれる？`;
}

export default function StudyApp() {
  const [state, setState] = useState<AppState>(initialState);
  const [view, setView] = useState<View>("room");
  const [reflection, setReflection] = useState("");
  const [feedback, setFeedback] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeKey, setNoticeKey] = useState(0);
  const [showInvite, setShowInvite] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [now, setNow] = useState(new Date());
  const [clockNow, setClockNow] = useState(Date.now());
  const [mounted, setMounted] = useState(false);
  const [cloudUserId, setCloudUserId] = useState<string | null>(null);
  const [cloudReady, setCloudReady] = useState(false);

  useEffect(() => {
    let alive = true;
    const supabase = createSupabaseClient();
    if (!supabase) {
      setState(readSavedState());
      setMounted(true);
    } else {
      void (async () => {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (!alive) return;
        if (authError || !user) {
          setState({ ...initialState, logs: [], timerSeconds: 0 });
          setMounted(true);
          return;
        }
        setCloudUserId(user.id);
        try {
          const cloud = await loadStudyData(supabase, user.id);
          if (!alive) return;
          setState((current) => ({ ...current, logs: cloud.logs, pet: cloud.pet, capacity: 4, timerSeconds: 0, timerRunning: false, timerStartedAt: null }));
          setCloudReady(true);
        } catch {
          if (!alive) return;
          setState((current) => ({ ...current, logs: [], timerSeconds: 0, timerRunning: false, timerStartedAt: null }));
          setNotice("クラウド記録を読み込めません。SupabaseのDB設定を確認してください。");
          setNoticeKey((key) => key + 1);
        } finally {
          if (alive) setMounted(true);
        }
      })();
    }
    const dateTimer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => { alive = false; window.clearInterval(dateTimer); };
  }, []);

  useEffect(() => {
    if (!mounted || isSupabaseConfigured()) return;
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
    catch { setNotice("この端末に保存できませんでした。"); }
  }, [mounted, state]);

  useEffect(() => {
    if (!cloudReady || !cloudUserId) return;
    const supabase = createSupabaseClient();
    if (!supabase) return;
    void saveStudyData(supabase, cloudUserId, state.logs, state.pet).catch(() => {
      setNotice("学習記録をクラウドに保存できませんでした。通信状態を確認してください。");
      setNoticeKey((key) => key + 1);
    });
  }, [cloudReady, cloudUserId, state.logs, state.pet]);

  useEffect(() => {
    if (!state.timerRunning) return;
    const timer = window.setInterval(() => setClockNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [state.timerRunning, state.timerStartedAt]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(""), 2600);
    return () => window.clearTimeout(timeout);
  }, [noticeKey, notice]);

  const weekData = useMemo(() => {
    const today = new Date();
    const monday = new Date(today);
    monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    monday.setHours(0, 0, 0, 0);
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(monday);
      date.setDate(monday.getDate() + index);
      const minutes = state.logs.filter((log) => {
        const logDate = new Date(log.createdAt);
        return logDate.getFullYear() === date.getFullYear() && logDate.getMonth() === date.getMonth() && logDate.getDate() === date.getDate();
      }).reduce((total, log) => total + (log.minutes || 0), 0);
      return { date, minutes, label: ["月", "火", "水", "木", "金", "土", "日"][index] };
    });
  }, [state.logs]);

  const weekMinutes = weekData.reduce((total, day) => total + day.minutes, 0);
  const loggedDays = weekData.filter((day) => day.minutes > 0).length;
  const savedLogs = state.logs.filter((log) => log.saved).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const timerSeconds = state.timerSeconds + (state.timerRunning && state.timerStartedAt
    ? Math.max(0, Math.floor((clockNow - state.timerStartedAt) / 1000))
    : 0);
  const subjectMinutes = subjects.map((subject) => ({
    subject,
    minutes: state.logs.filter((log) => log.subject === subject).reduce((total, log) => total + (log.minutes || 0), 0),
  })).filter((entry) => entry.minutes > 0).sort((a, b) => b.minutes - a.minutes);
  const totalSubjectMinutes = subjectMinutes.reduce((total, entry) => total + entry.minutes, 0);
  const timerPhase = getPomodoroPhase(timerSeconds);
  const breakNow = state.timerMode === "pomodoro" && timerPhase.phase === "break";
  const { members: roomMembers, ownUserId: roomOwnUserId, error: roomPresenceError } = useRoomPresence({
    subject: state.subject,
    topic: state.topic,
    seat: state.seat,
    studying: state.timerRunning,
    elapsedSeconds: timerSeconds,
    enabled: cloudReady && state.roomKind === "open",
  });
  const busySeats = isSupabaseConfigured()
    ? roomMembers.filter((member) => member.user_id !== roomOwnUserId).map((member) => member.seat_id)
    : [];
  const activeLearners = isSupabaseConfigured() && cloudReady
    ? roomMembers.filter((member) => member.is_studying).length
    : Number(state.timerRunning);
  const roomCount = isSupabaseConfigured() && cloudReady ? roomMembers.length : 1;
  const studyStreak = getStudyStreak(state.logs, now);
  const progressPercent = state.timerMode === "pomodoro"
    ? timerPhase.elapsedSeconds / timerPhase.durationSeconds * 100
    : Math.min(100, timerSeconds / 3600 * 100);

  function toast(message: string) {
    setNotice(message);
    setNoticeKey((key) => key + 1);
  }

  function changeView(nextView: View) {
    setView(nextView);
    setFeedback("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function finishSession() {
    const studySeconds = getStudySeconds(timerSeconds, state.timerMode);
    if (studySeconds < 60) {
      setState((current) => ({ ...current, timerSeconds, timerRunning: false, timerStartedAt: null }));
      toast("1分未満だったので、時間を記録せずに終了しました。");
      return;
    }
    const minutes = getSessionMinutes(studySeconds);
    const log: StudyLog = {
      id: crypto.randomUUID(), subject: state.subject, topic: state.topic || "今日の学び",
      body: "", createdAt: new Date().toISOString(), minutes, saved: false,
    };
    setState((current) => ({ ...current, timerRunning: false, timerStartedAt: null, timerSeconds: 0, logs: [log, ...current.logs] }));
    toast(`${durationLabel(minutes)}の学習を記録したよ。おつかれさま！`);
  }

  function submitReflection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = reflection.trim();
    if (!text) { toast("今日わかったことを、ひとこと書いてみよう。"); return; }
    setFeedback(getFeedback(text, state.topic));
  }

  function saveReflection() {
    if (!reflection.trim()) return;
    const growth = calculatePetGrowth(state.pet, reflection);
    const existing = state.logs.find((log) => !log.saved && log.subject === state.subject && log.topic === (state.topic || "今日の学び"));
    const log: StudyLog = existing
      ? { ...existing, body: reflection.trim(), saved: true }
      : { id: crypto.randomUUID(), subject: state.subject, topic: state.topic || "今日の学び", body: reflection.trim(), createdAt: new Date().toISOString(), minutes: 0, saved: true };
    setState((current) => ({
      ...current,
      pet: growth.progress,
      logs: existing ? current.logs.map((item) => item.id === existing.id ? log : item) : [log, ...current.logs],
    }));
    setFeedback("");
    setReflection("");
    if (growth.levelsGained) toast(`まめが成長したよ！ +${growth.experienceGained} XP`);
    else toast(`ふりかえりを保存したよ。まめに +${growth.experienceGained} XP`);
  }

  async function removeLog(logId: string) {
    if (!window.confirm("この学習記録を削除しますか？")) return;
    if (cloudReady && cloudUserId) {
      const supabase = createSupabaseClient();
      if (!supabase) return;
      try { await deleteStudyLog(supabase, cloudUserId, logId); }
      catch {
        toast("記録を削除できませんでした。通信状態を確認してください。");
        return;
      }
    }
    setState((current) => ({ ...current, logs: current.logs.filter((log) => log.id !== logId) }));
    toast("学習記録を削除しました。");
  }

  function exportRecords() {
    const csv = ["日付,教科,内容,学習時間(分),ふりかえり", ...savedLogs.map((log) => [
      new Date(log.createdAt).toLocaleDateString("ja-JP"), log.subject, log.topic, log.minutes, log.body,
    ].map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(","))].join("\n");
    const href = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = href; link.download = "manabi-study-records.csv"; link.click(); URL.revokeObjectURL(href);
  }

  function makeInviteCode() {
    const code = Math.random().toString(36).slice(2, 8).toUpperCase();
    setInviteCode(code);
    setShowInvite(true);
  }

  function selectTimerMode(mode: TimerMode) {
    setState((current) => current.timerRunning ? current : {
      ...current,
      timerMode: mode,
      timerSeconds: current.timerMode === mode ? current.timerSeconds : 0,
      timerStartedAt: null,
    });
  }

  async function copyInviteCode() {
    try { await navigator.clipboard.writeText(inviteCode); toast("招待コードをコピーしました。"); }
    catch { toast(`招待コード：${inviteCode}`); }
  }

  const xpGoal = 100 + Math.max(0, state.pet.level - 2) * 50;
  const levelName = state.pet.level < 3 ? "ふたばのまめ" : state.pet.level < 5 ? "わかばのまめ" : "はなひらくまめ";

  return (
    <div className="study-app">
      <aside className="app-sidebar">
        <a className="app-brand" href="#room" onClick={(event) => { event.preventDefault(); changeView("room"); }}>
          <span className="brand-leaves" aria-hidden="true"><i /><i /><i /></span>
          <span><strong>まなびの森</strong><small>STUDY GROVE</small></span>
        </a>
        <p className="nav-caption">YOUR SPACE</p>
        <nav className="primary-nav" aria-label="メインメニュー">
          <NavButton active={view === "room"} icon="⌂" label="自習室" onClick={() => changeView("room")} />
          <NavButton active={view === "pet"} icon="✳" label="まめの部屋" onClick={() => changeView("pet")} />
          <NavButton active={view === "records"} icon="▥" label="学習の記録" onClick={() => changeView("records")} />
        </nav>
        <div className="sidebar-spacer" />
        <div className="streak-widget"><span className="widget-eyebrow">✳ YOUR RHYTHM</span><div><strong>{studyStreak}</strong><span>日つづけてる</span></div><div className="streak-bars"><i /><i /><i /><i /><i /><i /><i /></div><small>{studyStreak ? <>小さな一歩が、ちゃんと<br />積み重なってるよ。</> : <>今日の学びを記録すると<br />ここに続けた日数が育つよ。</>}</small></div>
        <AccountControl />
      </aside>

      <main className="app-main">
        <header className="app-topbar"><div className="breadcrumbs"><span>まなびの森</span><i>/</i><b>{view === "room" ? "自習室" : view === "pet" ? "まめの部屋" : "学習の記録"}</b></div><div className="topbar-tools"><span>{mounted ? dateLabel(now) : ""}</span><button aria-label="使い方" onClick={() => toast("席を選び、タイマーを始めて、終わったらまめに学びを教えよう。")}>?</button><span className="topbar-user">ゆ</span></div></header>

        {view === "room" && <section className="content-view" aria-labelledby="room-title">
          <div className="page-title-row"><div><p className="kicker"><i /> A LITTLE FOCUS, TOGETHER</p><h1 id="room-title">今日も、ここから。</h1><p className="page-subtitle">誰かの集中が、あなたの一歩になる。</p></div><button className="quiet-button invite-action" onClick={makeInviteCode} disabled={isSupabaseConfigured()} title={isSupabaseConfigured() ? "招待ルームは準備中です" : undefined}><span>↗</span> {isSupabaseConfigured() ? "招待ルーム準備中" : "友だちを招待"}</button></div>
          <div className="room-toolbar"><div className="segmented-control" role="tablist" aria-label="ルームの種類"><button className={state.roomKind === "open" ? "selected" : ""} onClick={() => setState((current) => ({ ...current, roomKind: "open" }))}><i className="green-dot" />みんなの部屋</button><button className={state.roomKind === "invite" ? "selected" : ""} onClick={() => setState((current) => ({ ...current, roomKind: "invite" }))} disabled={isSupabaseConfigured()} title={isSupabaseConfigured() ? "招待ルームは準備中です" : undefined}><i className="orange-dot" />招待ルーム</button></div>{isSupabaseConfigured() ? <span className="capacity-select">定員 <b>4</b> 人</span> : <label className="capacity-select">定員<select value={state.capacity} onChange={(event) => setState((current) => ({ ...current, capacity: Number(event.target.value) }))}>{[4, 8, 12, 16, 24].map((capacity) => <option key={capacity} value={capacity}>{capacity}</option>)}</select>人</label>}</div>
          <div className="room-grid">
            <section className="room-card" aria-label="自習室の座席">
              <div className="room-scene-head"><span className={`live-label ${!isSupabaseConfigured() ? "demo-label" : ""}`}><i />{!isSupabaseConfigured() ? "LOCAL DEMO" : state.roomKind === "open" ? "ROOM IS OPEN" : "INVITE ROOM"}</span><span className="scene-weather">☀　{roomCount} / {isSupabaseConfigured() ? 4 : state.capacity}人が参加</span></div>
              <RoomScene seats={seatOptions} selectedSeat={state.seat} busySeats={busySeats} onSelectSeat={(seat) => { setState((current) => ({ ...current, seat })); toast(`${seat}に移動しました。`); }} />
              <div className="room-legend"><span><i className="green-dot" />勉強中 <b>{activeLearners}</b></span><span><i className="empty-dot" />空席 <b>{Math.max(0, (isSupabaseConfigured() ? 4 : state.capacity) - roomCount)}</b></span><span className="selected-seat-label">選択中：{state.seat}</span></div>
              {roomPresenceError && <p className="room-presence-error" role="status">{roomPresenceError}</p>}
            </section>

            <section className="session-card" aria-label="学習セッション">
              <div className="session-card-heading"><div><p className="kicker">YOUR SESSION</p><h2>今日の勉強</h2></div><span>01 / 03</span></div>
              <label className="input-label" htmlFor="subject">今日取り組むこと</label><div className="subject-control"><span>{state.subject === "数学" ? "∑" : state.subject === "英語" ? "A" : "✳"}</span><select id="subject" value={state.subject} onChange={(event) => setState((current) => ({ ...current, subject: event.target.value as Subject }))}>{subjects.map((subject) => <option key={subject}>{subject}</option>)}</select></div>
              <label className="topic-input"><span>#</span><input value={state.topic} maxLength={32} onChange={(event) => setState((current) => ({ ...current, topic: event.target.value }))} aria-label="学習内容タグ" /></label>
              <div className="timer-panel"><div className="timer-switch"><button className={state.timerMode === "free" ? "active" : ""} onClick={() => selectTimerMode("free")} disabled={state.timerRunning}>自由計測</button><button className={state.timerMode === "pomodoro" ? "active" : ""} onClick={() => selectTimerMode("pomodoro")} disabled={state.timerRunning}>ポモドーロ</button></div><div className="timer-clock" aria-live="off">{clockLabel(state.timerMode === "pomodoro" ? timerPhase.remainingSeconds : timerSeconds)}</div><div className="timer-track"><span style={{ width: `${progressPercent}%` }} /></div><p>{breakNow ? "ひと休みの時間。目を休めよう。" : state.timerRunning ? "いい集中。自分のペースで続けよう。" : state.timerMode === "pomodoro" ? "25分の集中と、5分のひと休み。" : "自分のペースで、はじめよう。"}</p><div className="timer-controls">{!state.timerRunning ? <><button className="start-button" onClick={() => setState((current) => ({ ...current, timerRunning: true, timerStartedAt: Date.now() }))}><span>▶</span>{timerSeconds ? "勉強を再開" : "勉強をはじめる"}</button>{timerSeconds > 0 && <button className="timer-icon-button finish" aria-label="勉強を終了" onClick={finishSession}>■</button>}</> : <><button className="timer-icon-button" aria-label="一時停止" onClick={() => setState((current) => ({ ...current, timerSeconds, timerRunning: false, timerStartedAt: null }))}>Ⅱ</button><button className="timer-icon-button finish" aria-label="勉強を終了" onClick={finishSession}>■</button></>}</div></div>
              <div className="session-nudge"><span>✳</span><p>終わったら、まめに今日の学びを教えてあげよう。</p><button onClick={() => changeView("pet")}>まめのところへ →</button></div><small className="privacy-line">♢ 学習内容は同じ部屋の参加者だけに表示されます</small>
            </section>
          </div>
          <div className="room-lower-grid"><section className="people-card"><div className="subcard-heading"><b>いっしょに勉強中</b><span>{roomMembers.length ? `${roomMembers.length}人が参加中` : "この部屋の仲間"}</span></div><div className="people-row">{roomMembers.length ? roomMembers.slice(0, 6).map((member, index) => <Person key={member.user_id} avatar={member.nickname.slice(0, 1)} name={member.nickname} subject={`${member.subject}${member.topic ? ` · ${member.topic}` : ""}`} tone={["peach", "blue", "green"][index % 3]} />) : isSupabaseConfigured() ? <p className="room-empty-presence">公開ルームに参加すると、ここに仲間が表示されます。</p> : <Person avatar="ゆ" name="あなた" subject={`${state.subject} · ${state.timerRunning ? "勉強中" : "はじめる準備中"}`} tone="green" />}</div></section><aside className="little-quote"><span>“</span><p>わからないところが、<br /><b>わかる</b>に変わる時間。</p><small>今日の小さな目標で大丈夫。</small><i>✳</i></aside></div>
        </section>}

        {view === "pet" && <section className="content-view" aria-labelledby="pet-title">
          <div className="page-title-row pet-heading"><div><p className="kicker"><i className="peach-kicker" /> YOUR LITTLE LEARNER</p><h1 id="pet-title">まめに、教えてみよう。</h1><p className="page-subtitle">自分の言葉にすると、学びがもっと根をはる。</p></div><span className="today-count">今日のふりかえり　<b>{state.logs.filter((log) => log.saved && new Date(log.createdAt).toDateString() === new Date().toDateString()).length}</b>回</span></div>
          <div className="pet-grid"><section className="pet-card"><div className="pet-card-heading"><span>GROWING WITH YOU</span><span>···</span></div><PetGarden level={state.pet.level} /><div className="pet-level-line"><span><small>LEVEL {String(state.pet.level).padStart(2, "0")}</small><b>{levelName}</b></span><span>{state.pet.experience} / {xpGoal} XP</span></div><div className="experience-track"><span style={{ width: `${Math.min(100, state.pet.experience / xpGoal * 100)}%` }} /></div><div className="experience-caption">あと {xpGoal - state.pet.experience} XP で芽がひらく <b>✳</b></div></section>
            <section className="reflection-card"><div className="reflection-title"><div><p className="kicker">TEACH & REMEMBER</p><h2>今日の学びを教える</h2></div><small>STEP 01 — 03</small></div><p className="reflection-intro">うまく書かなくて大丈夫。まめに話すように、今日わかったことを自分の言葉で書いてみよう。</p><div className="reflection-context"><span>∑</span><b>{state.subject}</b><small>{state.topic || "今日の学び"}</small><button onClick={() => changeView("room")}>変更</button></div><form onSubmit={submitReflection}><label className="input-label" htmlFor="reflection">まめへのおはなし</label><textarea id="reflection" value={reflection} maxLength={700} onChange={(event) => setReflection(event.target.value)} placeholder="たとえば、「二次関数のグラフは、x²の係数が正だと上に開く放物線になる。係数が大きいほど細くなるんだよ」みたいに…" /><div className="reflection-meta"><span>ひとことでも大丈夫だよ</span><span>{reflection.length} / 700</span></div><button className="start-button reflect-button" type="submit">✳　まめに教える <b>→</b></button></form><p className="ai-disclosure">✳　この試作では入力内容を外部AIへ送信せず、デモの質問を表示します。</p>{feedback && <div className="feedback-card" role="status"><span className="feedback-face">ま</span><div><small>まめからのひとこと</small><p>{feedback}</p><button onClick={saveReflection}>ふりかえりを保存する →</button></div></div>}</section></div>
          <div className="pet-lower-grid"><div className="growth-note"><span>✿</span><p><small>GROWTH NOTE</small><br />まめは勉強時間の長さじゃなくて、<b>きみが教えてくれたこと</b>で育つよ。</p></div><button className="history-shortcut" onClick={() => changeView("records")}><span>▥</span><b>これまでの学びを見る</b><i>↗</i></button></div>
        </section>}

        {view === "records" && <section className="content-view" aria-labelledby="records-title">
          <div className="page-title-row"><div><p className="kicker"><i className="gold-kicker" /> YOUR LITTLE STEPS</p><h1 id="records-title">ちゃんと、積み重なってる。</h1><p className="page-subtitle">昨日までのきみが、今日のきみをつくってる。</p></div><button className="quiet-button" onClick={exportRecords}>記録を書き出す　↓</button></div>
          <div className="stat-grid"><StatCard label="今週の学習" value={weekMinutes} unit="分" caption="今週の学びの時間" tone="green" symbol="✿" /><StatCard label="学習した日" value={loggedDays} unit="日" caption="つづけることが力になる" tone="peach" symbol="☼" /><StatCard label="まめに教えたこと" value={savedLogs.filter((log) => !!log.body).length} unit="回" caption="自分の言葉でふりかえり" tone="lilac" symbol="✳" /></div>
          <div className="record-grid"><section className="chart-card"><div className="subcard-heading"><div><p className="kicker">STUDY RHYTHM</p><h2>学習のリズム</h2></div><span>今週</span></div><div className="chart-total">{durationLabel(weekMinutes)} <small>の学習を記録</small></div><div className="weekly-chart" role="img" aria-label="今週の曜日ごとの学習時間"><div className="chart-grid-lines"><span>90分</span><i /><span>60分</span><i /><span>30分</span><i /><span>0</span></div><div className="chart-column-list">{weekData.map((day) => <div className={`chart-column ${day.date.toDateString() === new Date().toDateString() ? "is-today" : ""}`} key={day.label} title={`${day.label}曜日：${day.minutes}分`}><span className="chart-value">{day.minutes ? `${day.minutes}分` : ""}</span><div className="column-track"><i style={{ height: `${Math.min(100, day.minutes / Math.max(30, ...weekData.map((entry) => entry.minutes)) * 100)}%` }} /></div><small>{day.label}</small></div>)}</div></div><div className="chart-legend"><i />勉強した時間 <span>きょうの積み重ねも、ここに増えていく</span></div></section>
            <section className="subject-chart-card"><div className="subcard-heading"><div><p className="kicker">WHAT YOU LEARN</p><h2>教科のバランス</h2></div><span>今週</span></div><div className="donut-wrap"><div className="donut-graph" style={{ background: donutGradient(subjectMinutes, totalSubjectMinutes) }}><div><b>{totalSubjectMinutes}</b><small>MIN</small></div></div><div className="subject-list">{subjectMinutes.length ? subjectMinutes.slice(0, 5).map(({ subject, minutes }) => <div key={subject}><i style={{ background: subjectAccent[subject] }} /><span>{subject}</span><b>{Math.round(minutes / totalSubjectMinutes * 100)}%</b></div>) : <p>学習を始めると、ここに記録されるよ。</p>}</div></div><div className="chart-encouragement">いろんな学びの芽が育ってるね <span>✿</span></div></section></div>
          <section className="history-card"><div className="subcard-heading"><div><p className="kicker">LITTLE MOMENTS</p><h2>学びのノート</h2></div><span>{savedLogs.length}件</span></div>{savedLogs.length ? <div className="history-list">{savedLogs.map((log) => <article className="history-entry" key={log.id}><div className="history-date"><b>{new Date(log.createdAt).getDate()}</b><small>{new Date(log.createdAt).getMonth() + 1}/{["日", "月", "火", "水", "木", "金", "土"][new Date(log.createdAt).getDay()]}</small></div><div className="history-description"><b>{log.topic}</b><span>{log.subject}{log.body ? ` · ${log.body.slice(0, 72)}${log.body.length > 72 ? "…" : ""}` : " · 学習セッション"}</span></div><span className="history-duration">{log.minutes ? durationLabel(log.minutes) : "ふりかえり"}</span><button className="delete-log" onClick={() => removeLog(log.id)} aria-label={`${log.topic}の記録を削除`}>×</button></article>)}</div> : <div className="empty-records"><span>✿</span><p>ここに、きみの学びが並んでいくよ。</p><button onClick={() => changeView("room")}>自習室へもどる →</button></div>}</section>
        </section>}

        <footer className="app-footer"><span>MADE FOR LITTLE STEPS　<b>✳</b></span><span>きみのペースを応援しています。</span></footer>
      </main>

      <nav className="mobile-tabs" aria-label="モバイルナビゲーション"><NavButton active={view === "room"} icon="⌂" label="自習室" onClick={() => changeView("room")} /><NavButton active={view === "pet"} icon="✳" label="まめ" onClick={() => changeView("pet")} /><NavButton active={view === "records"} icon="▥" label="記録" onClick={() => changeView("records")} /></nav>
      {notice && <div className="toast-message" role="status" key={noticeKey}>{notice}</div>}
      {showInvite && <div className="modal-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setShowInvite(false); }}><section className="invite-modal" role="dialog" aria-modal="true" aria-labelledby="invite-title"><button className="modal-close" onClick={() => setShowInvite(false)} aria-label="閉じる">×</button><span className="modal-flower">✳</span><p className="kicker">MAKE A LITTLE ROOM</p><h2 id="invite-title">友だちを自習室に招待</h2><p>この招待コードを友だちに共有してね。</p><strong className="invite-code">{inviteCode}</strong><small>招待ルームの実参加機能は準備中です。このコードで参加者を追加することはできません。</small><button className="start-button" onClick={copyInviteCode}>コードをコピー</button></section></div>}
    </div>
  );
}

function NavButton({ active, icon, label, onClick }: { active: boolean; icon: string; label: string; onClick: () => void }) {
  return <button className={`nav-item ${active ? "active" : ""}`} onClick={onClick} aria-current={active ? "page" : undefined}><span>{icon}</span><b>{label}</b></button>;
}

function Person({ avatar, name, subject, tone }: { avatar: string; name: string; subject: string; tone: string }) {
  return <div className="person-item"><span className={`person-avatar ${tone}`}>{avatar}</span><span><b>{name}</b><small>{subject}</small></span><i /></div>;
}

function PetGarden({ level }: { level: number }) {
  return <div className={`pet-garden ${level >= 3 ? "blooming" : ""}`}><span className="garden-sun" /><i className="garden-cloud cloud-left" /><i className="garden-cloud cloud-right" /><span className="garden-hill hill-back" /><span className="garden-hill hill-front" /><div className="garden-pet" aria-label="まめ"><i className="pet-leaf leaf-left" /><i className="pet-leaf leaf-right" /><div className="pet-body"><i className="pet-eye eye-left" /><i className="pet-eye eye-right" /><i className="pet-cheek cheek-left" /><i className="pet-cheek cheek-right" /><b /></div><span className="pet-shadow" /></div><span className="garden-name"><b>まめ</b><small>きみの学びから生まれた子</small></span><i className="garden-grass grass-left" /><i className="garden-grass grass-right" /></div>;
}

function StatCard({ label, value, unit, caption, tone, symbol }: { label: string; value: number; unit: string; caption: string; tone: string; symbol: string }) {
  return <article className={`stat-card ${tone}`}><span>{label}</span><strong>{value}<small>{unit}</small></strong><p>{caption}</p><i>{symbol}</i></article>;
}

function donutGradient(entries: Array<{ subject: Subject; minutes: number }>, total: number) {
  if (!total) return "conic-gradient(#e5e1d5 0 100%)";
  let accumulated = 0;
  const slices = entries.map(({ subject, minutes }) => {
    const start = accumulated / total * 100;
    accumulated += minutes;
    return `${subjectAccent[subject]} ${start}% ${accumulated / total * 100}%`;
  });
  return `conic-gradient(${slices.join(", ")})`;
}
