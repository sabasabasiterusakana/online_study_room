"use client";

import { useEffect, useMemo, useState, type FormEvent, type KeyboardEvent } from "react";
import dynamic from "next/dynamic";
import AccountControl, { type AccountPreferences } from "./account-control";
import InviteRoomPanel from "./invite-room-panel";
import { useRoomPresence } from "./use-room-presence";
import { createClient as createSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/shared";
import { PUBLIC_ROOM_ID } from "@/lib/supabase/rooms";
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

type View = "lobby" | "room" | "pet" | "records";
type RoomKind = "open" | "solo" | "invite";
type RoomTheme = "garden" | "library" | "evening" | "cafe";
const validRoomThemes: RoomTheme[] = ["garden", "library", "evening", "cafe"];
type StudyLog = LessonReflection & { minutes: number; saved: boolean };
type AppState = {
  subject: Subject;
  topic: string;
  roomKind: RoomKind;
  roomId: string | null;
  roomName: string;
  capacity: number;
  roomTheme: RoomTheme;
  seat: string;
  timerMode: TimerMode;
  timerSeconds: number;
  timerRunning: boolean;
  timerStartedAt: number | null;
  logs: StudyLog[];
  pet: PetProgress;
};

const STORE_KEY = "manabi-web-v2";
const DAILY_GOAL_KEY = "manabi-daily-goal-v1";
const dailyGoalOptions = [15, 30, 45, 60, 90, 120] as const;
const RoomScene = dynamic(() => import("./room-scene"), {
  ssr: false,
  loading: () => <div className="room-canvas-loading" role="status">自習室を準備しています…</div>,
});
const LEGACY_STORE_KEY = "manabi-no-mori-prototype-v1";
const subjects: Subject[] = ["数学", "英語", "理科", "国語", "社会", "その他"];
type PublicRoomOption = { id: string; capacity: 4 | 8 | 12 | 16 | 24; theme: RoomTheme; name: string; note: string };
const capacityOptions = [4, 8, 12, 16, 24] as const;
const publicRoomOptions: Record<PublicRoomOption["capacity"], PublicRoomOption[]> = {
  4: [
    { id: PUBLIC_ROOM_ID, capacity: 4, theme: "garden", name: "自宅の学習コーナー", note: "壁沿いの机とソファを分けた小さな学習角" },
    { id: "00000000-0000-0000-0000-000000000002", capacity: 4, theme: "library", name: "図書館の閲覧テーブル", note: "長机をはさんで向かい合う" },
    { id: "00000000-0000-0000-0000-000000000003", capacity: 4, theme: "cafe", name: "近所のカフェ", note: "カウンターと小さな2人テーブル" },
  ],
  8: [
    { id: "00000000-0000-0000-0000-000000000011", capacity: 8, theme: "garden", name: "自宅の学習コーナー", note: "左右の壁机と前方のラウンジ席" },
    { id: "00000000-0000-0000-0000-000000000012", capacity: 8, theme: "evening", name: "学校の教室", note: "黒板に向かう2列の机と中央通路" },
    { id: "00000000-0000-0000-0000-000000000013", capacity: 8, theme: "cafe", name: "近所のカフェ", note: "壁沿いカウンターと中央の4人テーブル" },
  ],
  12: [
    { id: "00000000-0000-0000-0000-000000000041", capacity: 12, theme: "garden", name: "リビングの学習コーナー", note: "壁際の机とソファの小さな島が並ぶ" },
    { id: "00000000-0000-0000-0000-000000000042", capacity: 12, theme: "library", name: "図書館の閲覧スペース", note: "閲覧机と一人掛け席が通路を挟んで並ぶ" },
    { id: "00000000-0000-0000-0000-000000000043", capacity: 12, theme: "cafe", name: "街角カフェ", note: "カウンターと小さなテーブル席が分かれている" },
  ],
  16: [
    { id: "00000000-0000-0000-0000-000000000021", capacity: 16, theme: "library", name: "図書館の閲覧テーブル", note: "4台の共有閲覧テーブルを離して配置" },
    { id: "00000000-0000-0000-0000-000000000022", capacity: 16, theme: "evening", name: "学校の教室", note: "黒板に向かう前後4列" },
    { id: "00000000-0000-0000-0000-000000000023", capacity: 16, theme: "cafe", name: "近所のカフェ", note: "離した2本のカウンターと中央の共同テーブル" },
  ],
  24: [
    { id: "00000000-0000-0000-0000-000000000031", capacity: 24, theme: "garden", name: "自宅の学習コーナー", note: "奥の個別机と手前のラウンジ席" },
    { id: "00000000-0000-0000-0000-000000000032", capacity: 24, theme: "library", name: "図書館の閲覧テーブル", note: "3台の長机を前後に離して配置" },
    { id: "00000000-0000-0000-0000-000000000033", capacity: 24, theme: "evening", name: "学校の教室", note: "黒板に向かう前後6列" },
  ],
};
const subjectAccent: Record<Subject, string> = {
  数学: "#708c68", 英語: "#d49a78", 理科: "#d1b765", 国語: "#92aaa1", 社会: "#aa8991", その他: "#aaa894",
};

const initialState: AppState = {
  subject: "数学", topic: "二次関数のグラフ", roomKind: "open", roomId: PUBLIC_ROOM_ID, roomName: "みんなの自習室", capacity: 4, roomTheme: "garden",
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
        roomTheme: validRoomThemes.includes(parsed.roomTheme as RoomTheme) ? parsed.roomTheme as RoomTheme : initialState.roomTheme,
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
  const [selectedCapacity, setSelectedCapacity] = useState<PublicRoomOption["capacity"]>(4);
  const [roomLobbyMode, setRoomLobbyMode] = useState<"public" | "invite" | "solo">("public");
  const [accountPreferences, setAccountPreferences] = useState<AccountPreferences | null>(null);
  const [view, setView] = useState<View>("lobby");
  const [seatChosen, setSeatChosen] = useState(false);
  const [seatPickerOpen, setSeatPickerOpen] = useState(false);
  const [timerPanelOpen, setTimerPanelOpen] = useState(false);
  const [roomPanelTab, setRoomPanelTab] = useState<"settings" | "help">("settings");
  const [reflection, setReflection] = useState("");
  const [reflectionLogId, setReflectionLogId] = useState<string | null>(null);
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [editingLogBody, setEditingLogBody] = useState("");
  const [feedback, setFeedback] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeKey, setNoticeKey] = useState(0);
  const [now, setNow] = useState(new Date());
  const [clockNow, setClockNow] = useState(Date.now());
  const [mounted, setMounted] = useState(false);
  const [cloudUserId, setCloudUserId] = useState<string | null>(null);
  const [cloudReady, setCloudReady] = useState(false);
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState<number>(60);
  const seatOptions = useMemo(() => state.capacity === 4
    ? ["席 A1", "席 A2", "席 B1", "席 B2"]
    : Array.from({ length: state.capacity }, (_, index) => `S${String(index + 1).padStart(2, "0")}`), [state.capacity]);

  useEffect(() => {
    let alive = true;
    const supabase = createSupabaseClient();
    if (!supabase) {
      const savedState = readSavedState();
      setState(savedState);
      if (savedState.timerRunning) {
        setSeatChosen(true);
        setView("room");
      }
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
    try {
      const savedGoal = Number(localStorage.getItem(DAILY_GOAL_KEY));
      if (dailyGoalOptions.includes(savedGoal as (typeof dailyGoalOptions)[number])) setDailyGoalMinutes(savedGoal);
    } catch { /* Keep the default if browser storage is unavailable. */ }
  }, []);

  useEffect(() => {
    if (!mounted) return;
    try { localStorage.setItem(DAILY_GOAL_KEY, String(dailyGoalMinutes)); }
    catch { /* The goal remains usable for this visit even without storage. */ }
  }, [dailyGoalMinutes, mounted]);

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
    const today = new Date(now);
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
  }, [state.logs, now.toDateString()]);

  const weekMinutes = weekData.reduce((total, day) => total + day.minutes, 0);
  const loggedDays = weekData.filter((day) => day.minutes > 0).length;
  const savedLogs = state.logs.filter((log) => log.saved).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const pendingReflectionLogs = state.logs.filter((log) => !log.saved && log.minutes > 0).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const activeReflectionLog = pendingReflectionLogs.find((log) => log.id === reflectionLogId) ?? pendingReflectionLogs[0] ?? null;
  const timerSeconds = state.timerSeconds + (state.timerRunning && state.timerStartedAt
    ? Math.max(0, Math.floor((clockNow - state.timerStartedAt) / 1000))
    : 0);
  const todayStudyMinutes = weekData.find((day) => day.date.toDateString() === now.toDateString())?.minutes ?? 0;
  const todayStudySeconds = todayStudyMinutes * 60 + getStudySeconds(timerSeconds, state.timerMode);
  const dailyGoalProgress = Math.min(100, todayStudySeconds / (dailyGoalMinutes * 60) * 100);
  const minutesUntilGoal = Math.max(0, Math.ceil((dailyGoalMinutes * 60 - todayStudySeconds) / 60));
  const subjectMinutes = subjects.map((subject) => ({
    subject,
    minutes: state.logs.filter((log) => log.subject === subject).reduce((total, log) => total + (log.minutes || 0), 0),
  })).filter((entry) => entry.minutes > 0).sort((a, b) => b.minutes - a.minutes);
  const totalSubjectMinutes = subjectMinutes.reduce((total, entry) => total + entry.minutes, 0);
  const timerPhase = getPomodoroPhase(timerSeconds);
  const breakNow = state.timerMode === "pomodoro" && timerPhase.phase === "break";
  const { members: roomMembers, ownUserId: roomOwnUserId, error: roomPresenceError } = useRoomPresence({
    roomId: state.roomId ?? PUBLIC_ROOM_ID,
    roomVisibility: state.roomKind === "invite" ? "invite" : "public",
    subject: state.subject,
    topic: state.topic,
    seat: state.seat,
    studying: state.timerRunning,
    elapsedSeconds: timerSeconds,
    nickname: accountPreferences?.nickname ?? "まなび仲間",
    sharePresence: accountPreferences?.sharePresence ?? false,
    shareStudyDetails: accountPreferences?.shareStudyDetails ?? false,
    enabled: view === "room" && cloudReady && state.roomKind !== "solo" && seatChosen && accountPreferences?.sharePresence === true,
    onSeatRejected: (seat) => {
      if (seat) setState((current) => ({ ...current, seat }));
      else setNotice("在室状態を同期できませんでした。席の選択は維持します。通信を確認し、必要なら再読み込みしてください。");
    },
  });
  const busySeats = isSupabaseConfigured()
    ? state.roomKind === "solo" ? [] : roomMembers.filter((member) => member.user_id !== roomOwnUserId).map((member) => member.seat_id)
    : [];
  const activeLearners = state.roomKind === "solo" ? Number(state.timerRunning) : isSupabaseConfigured() && cloudReady
    ? roomMembers.filter((member) => member.is_studying).length
    : Number(state.timerRunning);
  const roomCount = state.roomKind === "solo" ? 1 : isSupabaseConfigured() && cloudReady ? roomMembers.length : 1;
  const studyStreak = getStudyStreak(state.logs, now);
  const progressPercent = state.timerMode === "pomodoro"
    ? timerPhase.elapsedSeconds / timerPhase.durationSeconds * 100
    : Math.min(100, timerSeconds / 3600 * 100);

  function toast(message: string) {
    setNotice(message);
    setNoticeKey((key) => key + 1);
  }

  function handleRoomTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, current: "public" | "invite" | "solo") {
    const modes = ["public", "invite", "solo"] as const;
    const currentIndex = modes.indexOf(current);
    const nextIndex = event.key === "ArrowRight" ? (currentIndex + 1) % modes.length
      : event.key === "ArrowLeft" ? (currentIndex - 1 + modes.length) % modes.length
        : event.key === "Home" ? 0
          : event.key === "End" ? modes.length - 1
            : -1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const nextMode = modes[nextIndex];
    setRoomLobbyMode(nextMode);
    document.getElementById(`${nextMode}-room-tab`)?.focus();
  }

  function changeView(nextView: View) {
    setView(nextView);
    setFeedback("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function enterPublicRoom(option: PublicRoomOption) {
    setState((current) => ({ ...current, roomKind: "open", roomId: option.id, roomName: `${option.name}・${option.capacity}人`, capacity: option.capacity, roomTheme: option.theme }));
    setSelectedCapacity(option.capacity);
    setSeatChosen(false);
    setSeatPickerOpen(false);
    setTimerPanelOpen(false);
    setView("room");
  }

  function enterSoloRoom() {
    setState((current) => ({ ...current, roomKind: "solo", roomId: null, roomName: "ひとりの集中室", capacity: 1 }));
    setSeatChosen(false);
    setSeatPickerOpen(false);
    setTimerPanelOpen(false);
    setView("room");
  }

  function leaveRoom() {
    if (state.timerRunning) {
      if (!window.confirm("勉強中です。タイマーを終了して部屋を出ますか？\n\n終了すると、ここまでの勉強時間を記録します。")) return;
      finishSession();
    }
    setSeatChosen(false);
    setSeatPickerOpen(false);
    setTimerPanelOpen(false);
    setView("lobby");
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
    setReflectionLogId(log.id);
    setState((current) => ({ ...current, timerRunning: false, timerStartedAt: null, timerSeconds: 0, logs: [log, ...current.logs] }));
    toast(`${durationLabel(minutes)}の学習を記録したよ。おつかれさま！`);
  }

  function selectRoomSeat(seat: string) {
    if (busySeats.includes(seat)) {
      toast("この席は使用中です。別の席を選んでね。");
      return;
    }
    setState((current) => ({ ...current, seat }));
    setSeatChosen(true);
    setSeatPickerOpen(false);
    setRoomPanelTab("settings");
    setTimerPanelOpen(true);
  }

  function submitReflection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = reflection.trim();
    if (!text) { toast("今日わかったことを、ひとこと書いてみよう。"); return; }
    setFeedback(getFeedback(text, activeReflectionLog?.topic ?? state.topic));
  }

  function saveReflection() {
    if (!reflection.trim()) return;
    const growth = calculatePetGrowth(state.pet, reflection);
    const existing = activeReflectionLog;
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
    setReflectionLogId(null);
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

  function saveLogEdit(logId: string) {
    setState((current) => ({ ...current, logs: current.logs.map((log) => log.id === logId ? { ...log, body: editingLogBody.trim() } : log) }));
    setEditingLogId(null);
    setEditingLogBody("");
    toast("振り返りを保存しました。");
  }

  function exportRecords() {
    const csv = ["日付,教科,内容,学習時間(分),ふりかえり", ...savedLogs.map((log) => [
      new Date(log.createdAt).toLocaleDateString("ja-JP"), log.subject, log.topic, log.minutes, log.body,
    ].map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(","))].join("\n");
    const href = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = href; link.download = "manabi-study-records.csv"; link.click(); URL.revokeObjectURL(href);
  }

  function selectTimerMode(mode: TimerMode) {
    setState((current) => current.timerRunning ? current : {
      ...current,
      timerMode: mode,
      timerSeconds: current.timerMode === mode ? current.timerSeconds : 0,
      timerStartedAt: null,
    });
  }

  const xpGoal = 100 + Math.max(0, state.pet.level - 2) * 50;
  const levelName = state.pet.level < 3 ? "ふたばのまめ" : state.pet.level < 5 ? "わかばのまめ" : "はなひらくまめ";

  return (
    <div className={`study-app ${view === "room" ? "is-immersive" : ""}`}>
      <aside className="app-sidebar">
        <a className="app-brand" href="#lobby" onClick={(event) => { event.preventDefault(); changeView("lobby"); }}>
          <span className="brand-leaves" aria-hidden="true"><i /><i /><i /></span>
          <span><strong>まなびの森</strong><small>STUDY GROVE</small></span>
        </a>
        <p className="nav-caption">YOUR SPACE</p>
        <nav className="primary-nav" aria-label="メインメニュー">
          <NavButton active={view === "room" || view === "lobby"} icon="⌂" label="部屋" onClick={() => changeView("lobby")} />
          <NavButton active={view === "pet"} icon="✳" label="まめの部屋" onClick={() => changeView("pet")} />
          <NavButton active={view === "records"} icon="▥" label="学習の記録" onClick={() => changeView("records")} />
        </nav>
        <div className="sidebar-spacer" />
        <div className="streak-widget"><span className="widget-eyebrow">✳ YOUR RHYTHM</span><div><strong>{studyStreak}</strong><span>日つづけてる</span></div><div className="streak-bars" aria-label="今週の学習日"><>{weekData.map((day) => { const activeToday = day.date.toDateString() === now.toDateString() && getStudySeconds(timerSeconds, state.timerMode) > 0; return <i key={day.label} className={day.minutes > 0 || activeToday ? "is-active" : ""} title={`${day.label}曜日 ${day.minutes}分`} />; })}</></div><small>{studyStreak ? <>小さな一歩が、ちゃんと<br />積み重なってるよ。</> : <>今日の学びを記録すると<br />ここに続けた日数が育つよ。</>}</small></div>
        <AccountControl onPreferencesChange={setAccountPreferences} activeRoomId={view === "room" && state.roomKind !== "solo" ? state.roomId : null} />
      </aside>

      <main className="app-main">
        <header className="app-topbar"><div className="breadcrumbs"><span>まなびの森</span><i>/</i><b>{view === "room" ? state.roomName : view === "lobby" ? "部屋を選ぶ" : view === "pet" ? "まめの部屋" : "学習の記録"}</b></div><div className="topbar-tools"><span>{mounted ? dateLabel(now) : ""}</span><button aria-label="使い方" onClick={() => toast("部屋を選び、空いている席を選んでから勉強を始めよう。")}>?</button><span className="topbar-user">ゆ</span></div></header>

        {view === "lobby" && <section className="content-view room-lobby" aria-labelledby="lobby-title">
          <div className="page-title-row"><div><p className="kicker"><i /> A LITTLE FOCUS, TOGETHER</p><h1 id="lobby-title">どの部屋で勉強する？</h1><p className="page-subtitle">みんなの部屋、友だちとの部屋、ひとりの集中室から選べるよ。</p></div></div>
          <div className="room-type-tabs" role="tablist" aria-label="部屋の種類">
            <button type="button" role="tab" id="public-room-tab" aria-controls="public-room-panel" aria-selected={roomLobbyMode === "public"} tabIndex={roomLobbyMode === "public" ? 0 : -1} className={roomLobbyMode === "public" ? "is-active" : ""} onKeyDown={(event) => handleRoomTabKeyDown(event, "public")} onClick={() => setRoomLobbyMode("public")}><b>みんなの部屋</b><small>知らない人とも勉強できる</small></button>
            <button type="button" role="tab" id="invite-room-tab" aria-controls="invite-room-panel" aria-selected={roomLobbyMode === "invite"} tabIndex={roomLobbyMode === "invite" ? 0 : -1} className={roomLobbyMode === "invite" ? "is-active" : ""} onKeyDown={(event) => handleRoomTabKeyDown(event, "invite")} onClick={() => setRoomLobbyMode("invite")}><b>友だちルーム</b><small>招待コードで一緒に勉強</small></button>
            <button type="button" role="tab" id="solo-room-tab" aria-controls="solo-room-panel" aria-selected={roomLobbyMode === "solo"} tabIndex={roomLobbyMode === "solo" ? 0 : -1} className={roomLobbyMode === "solo" ? "is-active" : ""} onKeyDown={(event) => handleRoomTabKeyDown(event, "solo")} onClick={() => setRoomLobbyMode("solo")}><b>ひとりで勉強</b><small>在室を共有せず集中</small></button>
          </div>
          {roomLobbyMode === "public" ? <>
            <div id="public-room-panel" role="tabpanel" aria-labelledby="public-room-tab"><section className="capacity-picker" aria-label="部屋の定員を選ぶ"><span>何人で使う？</span><div role="group" aria-label="部屋の人数">{capacityOptions.map((capacity) => <button type="button" key={capacity} className={selectedCapacity === capacity ? "is-selected" : ""} aria-pressed={selectedCapacity === capacity} onClick={() => setSelectedCapacity(capacity)}>{capacity}人</button>)}</div></section>
            <div className="room-choice-grid capacity-room-grid">
              {publicRoomOptions[selectedCapacity].map((room) => <article className="room-choice-card" key={room.id}>
                <div className={`room-choice-art is-${room.theme}`}><span>{room.theme === "cafe" ? "☕" : room.theme === "library" ? "▤" : room.theme === "evening" ? "▥" : "⌂"}</span><i /><i /><b>{room.capacity}</b></div>
                <p className="kicker">{room.capacity} SEATS · OPEN ROOM</p><h2>{room.name}</h2><p>{room.note}。知らない人も利用する公開ルームです。空いている席を選んで勉強できます。</p>
                <ul><li>{room.capacity}人まで利用</li><li>チャットなしで静かに集中</li></ul><button className="start-button" onClick={() => enterPublicRoom(room)}>みんなの部屋に入る <b>→</b></button>
              </article>)}
            </div>
            </div>
          </> : roomLobbyMode === "invite" ? <div id="invite-room-panel" role="tabpanel" aria-labelledby="invite-room-tab" className="invite-room-section"><div><p className="kicker">PRIVATE STUDY ROOM</p><h2>友だちと使う部屋</h2><p>部屋を作って招待コードを共有するか、友だちから届いたコードで参加できます。</p></div><InviteRoomPanel seats={["席 A1", "席 A2", "席 B1", "席 B2"]} enabled={isSupabaseConfigured() && Boolean(cloudUserId) && accountPreferences?.sharePresence === true} onEnter={(roomId, roomName, capacity, seat) => { setState((current) => ({ ...current, roomKind: "invite", roomId, roomName, capacity, roomTheme: "garden", seat })); setSeatChosen(true); setRoomPanelTab("settings"); setTimerPanelOpen(true); setView("room"); }} /></div> : <div id="solo-room-panel" role="tabpanel" aria-labelledby="solo-room-tab" className="solo-room-panel"><article className="room-choice-card solo-room-card solo-room-choice"><div className="room-choice-art"><span>☼</span><i /><i /><b>1</b></div><p className="kicker">QUIET CORNER</p><h2>ひとりで勉強</h2><p>ほかの人には在室状態を共有せず、自分のペースで集中できます。</p><button className="quiet-button" onClick={enterSoloRoom}>ひとりの集中室へ <b>→</b></button></article></div>}
        </section>}

        {view === "room" && <section className="immersive-room" aria-label={state.roomName}>
          <div className="immersive-room-top"><button type="button" className="room-exit-button" onClick={leaveRoom} aria-label="部屋を出る">← <span>部屋一覧</span></button><div className="room-status"><i />{state.roomKind === "solo" ? "ひとりの集中室" : `${roomCount} / ${state.capacity}人`}</div><button type="button" className="room-top-help" onClick={() => { setRoomPanelTab("help"); setTimerPanelOpen(true); }} aria-label="操作方法">?</button></div>
          <div className="immersive-room-scene"><RoomScene seats={seatOptions} selectedSeat={seatChosen ? state.seat : null} busySeats={busySeats} theme={state.roomTheme} onSelectSeat={selectRoomSeat} /></div>
          {!seatChosen && <div className="room-seat-prompt"><span>緑の「空席」札が座れる場所だよ</span><small>札か家具をタップするか、一覧から席を選べます。</small><button type="button" aria-expanded={seatPickerOpen} aria-controls="room-seat-picker" onClick={() => setSeatPickerOpen((open) => !open)}>{seatPickerOpen ? "席一覧を閉じる" : "席を一覧から選ぶ"}</button></div>}
          <section className="room-seat-picker" id="room-seat-picker" aria-label="席を選ぶ" hidden={!seatPickerOpen || seatChosen}><div className="room-seat-picker-heading"><strong>座る席を選んでね</strong><span>{busySeats.length}席 使用中</span></div><div className="room-seat-picker-list">{seatOptions.map((seat) => { const occupied = busySeats.includes(seat); return <button type="button" key={seat} disabled={occupied} aria-label={occupied ? `${seat}、使用中` : `${seat}を選ぶ`} onClick={() => selectRoomSeat(seat)}><span>{seat}</span><small>{occupied ? "使用中" : "空席"}</small></button>; })}</div></section>
          {seatChosen && !timerPanelOpen && !state.timerRunning && <div className="room-selected-seat" role="status">席についたよ · {state.seat}</div>}
          {state.timerRunning && !timerPanelOpen && <button type="button" className="room-live-timer" onClick={() => { setRoomPanelTab("settings"); setTimerPanelOpen(true); }} aria-label={`タイマー ${clockLabel(state.timerMode === "pomodoro" ? timerPhase.remainingSeconds : timerSeconds)}。タップして操作`}><span className="timer-running-dot" />{clockLabel(state.timerMode === "pomodoro" ? timerPhase.remainingSeconds : timerSeconds)}</button>}
          {timerPanelOpen && <section className="room-bottom-sheet" aria-label={roomPanelTab === "settings" ? "学習設定" : "操作方法"}>
            <div className="room-sheet-grip" aria-hidden="true" />
            <div className="room-sheet-heading"><div><p className="kicker">{roomPanelTab === "settings" ? "YOUR SESSION" : "HOW TO USE"}</p><h2>{roomPanelTab === "settings" ? (seatChosen ? "今日の勉強" : "席を選んでね") : "この部屋の使い方"}</h2></div><button type="button" onClick={() => setTimerPanelOpen(false)} aria-label="パネルを閉じる">×</button></div>
            {roomPanelTab === "settings" ? seatChosen ? <>
              <div className="room-session-fields"><label><span>教科</span><select value={state.subject} onChange={(event) => setState((current) => ({ ...current, subject: event.target.value as Subject }))} disabled={state.timerRunning}>{subjects.map((subject) => <option key={subject}>{subject}</option>)}</select></label><label><span>学習内容</span><input value={state.topic} maxLength={32} onChange={(event) => setState((current) => ({ ...current, topic: event.target.value }))} disabled={state.timerRunning} /></label></div>
              <div className="room-timer-settings"><div className="timer-switch"><button className={state.timerMode === "free" ? "active" : ""} onClick={() => selectTimerMode("free")} disabled={state.timerRunning}>自由計測</button><button className={state.timerMode === "pomodoro" ? "active" : ""} onClick={() => selectTimerMode("pomodoro")} disabled={state.timerRunning}>ポモドーロ</button></div><div className="timer-clock" aria-live="off">{clockLabel(state.timerMode === "pomodoro" ? timerPhase.remainingSeconds : timerSeconds)}</div><p>{breakNow ? "ひと休みの時間。目を休めよう。" : state.timerRunning ? "いい集中。自分のペースで続けよう。" : state.timerMode === "pomodoro" ? "25分の集中と、5分のひと休み。" : "準備ができたら、勉強を始めよう。"}</p><div className="room-timer-actions">{!state.timerRunning ? <><button className="start-button" onClick={() => { setState((current) => ({ ...current, timerRunning: true, timerStartedAt: Date.now() })); setTimerPanelOpen(false); }}><span>▶</span>{timerSeconds ? "勉強を再開" : "勉強をはじめる"}</button>{timerSeconds > 0 && <button className="quiet-button" onClick={finishSession}>記録して終了</button>}</> : <><button className="quiet-button" onClick={() => setState((current) => ({ ...current, timerSeconds, timerRunning: false, timerStartedAt: null }))}>一時停止</button><button className="quiet-button" onClick={finishSession}>勉強を終了</button></>}</div></div>
            </> : <p className="room-sheet-note">3Dの部屋にある空いている席をタップしてね。座るとタイマー設定が開きます。</p> : <ol className="room-help-steps"><li><b>席を選ぶ</b><span>空いている椅子やソファをタップすると座れます。</span></li><li><b>タイマーを始める</b><span>教科と勉強内容を決めて、開始ボタンを押します。</span></li><li><b>終わったら記録</b><span>タイマーを終了して、学んだことをまめに教えよう。</span></li></ol>}
          </section>}
          <nav className="room-bottom-tabs" aria-label="部屋の操作"><button type="button" onClick={() => { setRoomPanelTab("settings"); setTimerPanelOpen(true); }} disabled={!seatChosen}><span>◷</span><b>タイマー</b></button><button type="button" onClick={() => { setRoomPanelTab("help"); setTimerPanelOpen(true); }}><span>?</span><b>操作方法</b></button><button type="button" onClick={() => { setView("pet"); setTimerPanelOpen(false); }}><span>✳</span><b>まめ</b></button></nav>
        </section>}

        {view === "pet" && <section className="content-view" aria-labelledby="pet-title">
          <div className="page-title-row pet-heading"><div><p className="kicker"><i className="peach-kicker" /> YOUR LITTLE LEARNER</p><h1 id="pet-title">まめに、教えてみよう。</h1><p className="page-subtitle">自分の言葉にすると、学びがもっと根をはる。</p></div><span className="today-count">今日のふりかえり　<b>{state.logs.filter((log) => log.saved && new Date(log.createdAt).toDateString() === new Date().toDateString()).length}</b>回</span></div>
          {pendingReflectionLogs.length > 0 && <section className="pending-reflections" aria-labelledby="pending-reflections-title"><div><p className="kicker">READY TO LOOK BACK</p><h2 id="pending-reflections-title">学習したことを振り返ろう</h2><p>記録したセッションを選ぶと、その教科と内容に結びつけて保存できます。</p></div><div className="pending-reflection-list">{pendingReflectionLogs.map((log) => <button type="button" key={log.id} aria-pressed={activeReflectionLog?.id === log.id} className={activeReflectionLog?.id === log.id ? "is-active" : ""} onClick={() => { if (reflection.trim() && !window.confirm("入力中の文章を消して、別の学習記録に切り替えますか？")) return; setReflectionLogId(log.id); setReflection(""); setFeedback(""); }}><span><b>{log.subject}</b><small>{log.topic}</small></span><strong>{durationLabel(log.minutes)}</strong></button>)}</div></section>}
          <div className="pet-grid"><section className="pet-card"><div className="pet-card-heading"><span>GROWING WITH YOU</span><span>···</span></div><PetGarden level={state.pet.level} /><div className="pet-level-line"><span><small>LEVEL {String(state.pet.level).padStart(2, "0")}</small><b>{levelName}</b></span><span>{state.pet.experience} / {xpGoal} XP</span></div><div className="experience-track"><span style={{ width: `${Math.min(100, state.pet.experience / xpGoal * 100)}%` }} /></div><div className="experience-caption">あと {xpGoal - state.pet.experience} XP で芽がひらく <b>✳</b></div></section>
            <section className="reflection-card"><div className="reflection-title"><div><p className="kicker">TEACH & REMEMBER</p><h2>今日の学びを教える</h2></div><small>STEP 01 — 03</small></div><p className="reflection-intro">うまく書かなくて大丈夫。まめに話すように、今日わかったことを自分の言葉で書いてみよう。</p><div className="reflection-context"><span>∑</span><b>{activeReflectionLog?.subject ?? state.subject}</b><small>{activeReflectionLog?.topic ?? (state.topic || "今日の学び")}</small><button onClick={() => changeView("room")}>変更</button></div><form onSubmit={submitReflection}><label className="input-label" htmlFor="reflection">まめへのおはなし</label><textarea id="reflection" value={reflection} maxLength={700} onChange={(event) => setReflection(event.target.value)} placeholder="たとえば、「二次関数のグラフは、x²の係数が正だと上に開く放物線になる。係数が大きいほど細くなるんだよ」みたいに…" /><div className="reflection-meta"><span>ひとことでも大丈夫だよ</span><span>{reflection.length} / 700</span></div><button className="start-button reflect-button" type="submit">✳　まめに教える <b>→</b></button></form><p className="ai-disclosure">✳　この試作では入力内容を外部AIへ送信せず、デモの質問を表示します。</p>{feedback && <div className="feedback-card" role="status"><span className="feedback-face">ま</span><div><small>まめからのひとこと</small><p>{feedback}</p><button onClick={saveReflection}>ふりかえりを保存する →</button></div></div>}</section></div>
          <div className="pet-lower-grid"><div className="growth-note"><span>✿</span><p><small>GROWTH NOTE</small><br />まめは勉強時間の長さじゃなくて、<b>きみが教えてくれたこと</b>で育つよ。</p></div><button className="history-shortcut" onClick={() => changeView("records")}><span>▥</span><b>これまでの学びを見る</b><i>↗</i></button></div>
        </section>}

        {view === "records" && <section className="content-view" aria-labelledby="records-title">
          <div className="page-title-row"><div><p className="kicker"><i className="gold-kicker" /> YOUR LITTLE STEPS</p><h1 id="records-title">ちゃんと、積み重なってる。</h1><p className="page-subtitle">昨日までのきみが、今日のきみをつくってる。</p></div><button className="quiet-button" onClick={exportRecords}>記録を書き出す　↓</button></div>
          <div className="stat-grid"><StatCard label="今週の学習" value={weekMinutes} unit="分" caption="今週の学びの時間" tone="green" symbol="✿" /><StatCard label="学習した日" value={loggedDays} unit="日" caption="つづけることが力になる" tone="peach" symbol="☼" /><StatCard label="まめに教えたこと" value={savedLogs.filter((log) => !!log.body).length} unit="回" caption="自分の言葉でふりかえり" tone="lilac" symbol="✳" /></div>
          <section className="daily-goal-card" aria-labelledby="daily-goal-title">
            <div className="daily-goal-heading"><p className="kicker">A SMALL STEP FOR TODAY</p><h2 id="daily-goal-title">今日の学習目標</h2></div>
            <label className="daily-goal-select">1日の目標<select value={dailyGoalMinutes} onChange={(event) => setDailyGoalMinutes(Number(event.target.value))} aria-label="1日の学習目標を選ぶ">{dailyGoalOptions.map((minutes) => <option key={minutes} value={minutes}>{minutes}分</option>)}</select></label>
            <div className="daily-goal-track" role="progressbar" aria-label="今日の目標の進み具合" aria-valuemin={0} aria-valuemax={dailyGoalMinutes} aria-valuenow={Math.min(dailyGoalMinutes, Math.floor(todayStudySeconds / 60))} aria-valuetext={`${durationLabel(Math.floor(todayStudySeconds / 60))} / ${dailyGoalMinutes}分`}><span style={{ width: `${dailyGoalProgress}%` }} /></div>
            <div className="daily-goal-summary"><b>{durationLabel(Math.floor(todayStudySeconds / 60))} <small>/ {dailyGoalMinutes}分</small></b><span>{minutesUntilGoal === 0 ? "今日の目標に届いたね" : `あと${minutesUntilGoal}分で達成`}</span></div>
            <p className="daily-goal-note">タイマー中の勉強時間も反映 · 目標はこの端末に保存</p>
          </section>
          <div className="record-grid"><section className="chart-card"><div className="subcard-heading"><div><p className="kicker">STUDY RHYTHM</p><h2>学習のリズム</h2></div><span>今週</span></div><div className="chart-total">{durationLabel(weekMinutes)} <small>の学習を記録</small></div><div className="weekly-chart" role="img" aria-label="今週の曜日ごとの学習時間"><div className="chart-grid-lines"><span>90分</span><i /><span>60分</span><i /><span>30分</span><i /><span>0</span></div><div className="chart-column-list">{weekData.map((day) => <div className={`chart-column ${day.date.toDateString() === new Date().toDateString() ? "is-today" : ""}`} key={day.label} title={`${day.label}曜日：${day.minutes}分`}><span className="chart-value">{day.minutes ? `${day.minutes}分` : ""}</span><div className="column-track"><i style={{ height: `${Math.min(100, day.minutes / Math.max(30, ...weekData.map((entry) => entry.minutes)) * 100)}%` }} /></div><small>{day.label}</small></div>)}</div></div><div className="chart-legend"><i />勉強した時間 <span>きょうの積み重ねも、ここに増えていく</span></div></section>
            <section className="subject-chart-card"><div className="subcard-heading"><div><p className="kicker">WHAT YOU LEARN</p><h2>教科のバランス</h2></div><span>今週</span></div><div className="donut-wrap"><div className="donut-graph" style={{ background: donutGradient(subjectMinutes, totalSubjectMinutes) }}><div><b>{totalSubjectMinutes}</b><small>MIN</small></div></div><div className="subject-list">{subjectMinutes.length ? subjectMinutes.slice(0, 5).map(({ subject, minutes }) => <div key={subject}><i style={{ background: subjectAccent[subject] }} /><span>{subject}</span><b>{Math.round(minutes / totalSubjectMinutes * 100)}%</b></div>) : <p>学習を始めると、ここに記録されるよ。</p>}</div></div><div className="chart-encouragement">いろんな学びの芽が育ってるね <span>✿</span></div></section></div>
          <section className="history-card">
            <div className="subcard-heading"><div><p className="kicker">LITTLE MOMENTS</p><h2>学びのノート</h2></div><span>{savedLogs.length}件</span></div>
            {savedLogs.length ? <div className="history-list">{savedLogs.map((log) => <article className="history-entry" key={log.id}>
              <div className="history-date"><b>{new Date(log.createdAt).getDate()}</b><small>{new Date(log.createdAt).getMonth() + 1}/{["日", "月", "火", "水", "木", "金", "土"][new Date(log.createdAt).getDay()]}</small></div>
              <div className="history-description">{editingLogId === log.id ? <>
                <b>{log.topic}</b><textarea className="history-edit-input" aria-label="振り返りを編集" value={editingLogBody} maxLength={700} onChange={(event) => setEditingLogBody(event.target.value)} />
                <div className="history-edit-actions"><button type="button" onClick={() => saveLogEdit(log.id)}>保存</button><button type="button" onClick={() => { setEditingLogId(null); setEditingLogBody(""); }}>キャンセル</button></div>
              </> : <>
                <b>{log.topic}</b><span>{log.subject}{log.body ? ` · ${log.body.slice(0, 72)}${log.body.length > 72 ? "…" : ""}` : " · 学習セッション"}</span>
                {log.body && <details className="history-reflection-detail"><summary>振り返り全文</summary><p>{log.body}</p>{log.feedback && <><b>まめからの返事</b><p>{log.feedback}</p></>}</details>}
                <button type="button" className="edit-log" aria-label="振り返りを編集" onClick={() => { setEditingLogId(log.id); setEditingLogBody(log.body); }}>振り返りを編集</button>
              </>}</div>
              <span className="history-duration">{log.minutes ? durationLabel(log.minutes) : "ふりかえり"}</span><button className="delete-log" onClick={() => removeLog(log.id)} aria-label={`${log.topic}の記録を削除`}>×</button>
            </article>)}</div> : <div className="empty-records"><span>✿</span><p>ここに、きみの学びが並んでいくよ。</p><button onClick={() => changeView("room")}>自習室へもどる →</button></div>}
          </section>
        </section>}

        <footer className="app-footer"><span>MADE FOR LITTLE STEPS　<b>✳</b></span><span>きみのペースを応援しています。</span></footer>
      </main>

      <nav className="mobile-tabs" aria-label="モバイルナビゲーション"><NavButton active={view === "room" || view === "lobby"} icon="⌂" label="部屋" onClick={() => changeView("lobby")} /><NavButton active={view === "pet"} icon="✳" label="まめ" onClick={() => changeView("pet")} /><NavButton active={view === "records"} icon="▥" label="記録" onClick={() => changeView("records")} /></nav>
      {notice && <div className="toast-message" role="status" key={noticeKey}>{notice}</div>}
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
