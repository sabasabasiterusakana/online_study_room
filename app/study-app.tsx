"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import dynamic from "next/dynamic";
import AccountControl, { type AccountPreferences } from "./account-control";
import InviteRoomPanel from "./invite-room-panel";
import FriendsPanel from "./friends-panel";
import LearningHelp from "./learning-help";
import RoomSceneBoundary from "./room-scene-boundary";
import RoomMemberProfile from "./room-member-profile";
import RoomVoice from "./room-voice";
import RoomChat from "./room-chat";
import SubjectDistribution from "./subject-distribution";
import { exportStudyRecords } from "@/lib/study-record-export";
import { getActiveSessionStorageKey, getElapsedTimerSeconds, getRoomSeatOptions, hasActiveTimer, parseActiveSession, serializeActiveSession } from "@/lib/study-session-storage";
import { parseWeeklyGoal, readWeeklyGoal } from "@/lib/weekly-goal-storage";
import { parseRoomHistory, rememberRoom, roomHistoryKey, type RoomVisit } from "@/lib/room-history";
import { getRoomMakeoverStorageKey, isPurchasedRoomTheme, parseRoomTheme, readRoomMakeoverTheme, roomMakeoverOptions, type RoomTheme } from "@/lib/room-makeover";
import PetPortrait, { petMoodLabels } from "./pet-portrait";
import StudyStreakCard from "./study-streak-card";
import { useFirstVisitHint, type FirstVisitStep } from "./use-first-visit-hint";
import { useStudyStreak } from "./use-study-streak";
import PetNutrition from "./pet-nutrition";
import ReflectionForm, { type ReflectionDraft } from "./reflection-form";
import ReflectionAssessmentSummary from "./reflection-assessment";
import { useRoomPresence } from "./use-room-presence";
import { createClient as createSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/shared";
import { PUBLIC_ROOM_ID } from "@/lib/supabase/rooms";
import { deleteStudyLog, loadStudyData, loadStudyLog, loadStudyRewards, missingStudyMigration, saveManualStudyLog, savePetSpecies, saveLessonReflection, studyTimer, type ServerTimer } from "@/lib/supabase/study-data";
import {
  calculatePetGrowth,
  getStudyPoints,
  getPetNutrition,
  getPomodoroPhase,
  getLocalStudyWeek,
  getRecordedStudySeconds,
  getSessionMinutes,
  getStudySeconds,
  normalizePetProgress,
  avatarAccessoryStyles,
  avatarBrowStyles,
  avatarEyeStyles,
  avatarFaceShapes,
  avatarFringeStyles,
  avatarHairColors,
  avatarHairStyles,
  avatarMouthStyles,
  avatarOutfitStyles,
  avatarShirtColors,
  avatarSkinTones,
  defaultAvatarAppearance,
  getTokyoDay,
  petSpecies,
  studyCosmetics,
  type AvatarAppearance,
  type LessonReflection,
  type PetProgress,
  type StreakPetMood,
  type Subject,
  subjects,
  type TimerMode,
} from "@manabi/study-core";

type View = "home" | "lobby" | "room" | "complete" | "pet" | "records" | "character" | "settings" | "friends";
const recordSections = [["history", "学習ノート"], ["insights", "学習グラフ"], ["talk", "おはなし"]] as const;
const roomLobbyTabs = [
  { id: "public", label: "みんなの部屋", detail: "公開ルーム", icon: "▤" },
  { id: "invite", label: "友だちルーム", detail: "招待制", icon: "♧" },
  { id: "solo", label: "ひとりで勉強", detail: "在室非公開", icon: "⌂" },
  { id: "recent", label: "最近入った部屋", detail: "入室履歴", icon: "↶" },
] as const;
type RoomLobbyMode = (typeof roomLobbyTabs)[number]["id"];
type RoomKind = "open" | "solo" | "invite";
type StudyLog = LessonReflection & { minutes: number; studySeconds?: number; saved: boolean };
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
  timerBreakSeconds: number;
  timerBreakStartedAt: number | null;
  logs: StudyLog[];
  pet: PetProgress;
};

const STORE_KEY = "manabi-web-v3";
const PREVIOUS_STORE_KEY = "manabi-web-v2";
const WEEKLY_GOAL_KEY = "manabi-weekly-goal-v1";
const REDUCE_MOTION_KEY = "manabi-reduce-motion-v1";
const DEFAULT_TIMER_MODE_KEY = "manabi-default-timer-mode-v1";
const FREE_BREAK_SECONDS = 5 * 60;
const weeklyGoalOptions = [30, 60, 120, 180, 300, 420, 600] as const;
const initialStudyBadgeMinutes = [30, 60, 120, 180, 240, 300, 420, 600, 900, 1200, 1500, 1800, 2400, 3000, 3600, 4500, 6000, 7500, 9000, 12000, 15000, 18000, 24000, 30000, 36000, 42000, 48000, 54000, 60000] as const;
const RoomScene = dynamic(() => import("./room-scene"), {
  ssr: false,
  loading: () => <div className="room-canvas-loading" role="status">自習室を準備しています…</div>,
});
const AvatarPreview = dynamic(() => import("./avatar-preview"), {
  ssr: false,
  loading: () => <div className="shared-avatar-fallback" role="status">3Dプレビューを準備しています…</div>,
});
const LEGACY_STORE_KEY = "manabi-no-mori-prototype-v1";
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

function getRoomDefaultTheme(roomKind: RoomKind, roomId: string | null): RoomTheme {
  if (roomKind === "open" && roomId) {
    for (const rooms of Object.values(publicRoomOptions)) {
      const room = rooms.find((option) => option.id === roomId);
      if (room) return room.theme;
    }
  }
  return "garden";
}

function timerDisplay(timer: ServerTimer | null) {
  const now = Date.now();
  const running = timer?.status === "running";
  const elapsedMs = Math.min(7_200_000, (timer?.elapsedMs ?? 0) + (running ? timer.phaseAgeMs : 0));
  return {
    timerSeconds: Math.floor(elapsedMs / 1000), timerRunning: running,
    timerStartedAt: running ? now - elapsedMs % 1000 : null,
    timerBreakSeconds: 0, timerBreakStartedAt: timer?.status === "break" && timer.phaseAgeMs < FREE_BREAK_SECONDS * 1000 ? now - timer.phaseAgeMs : null,
  };
}

function activeTimerDetails(timer: ServerTimer) {
  return { timerMode: timer.mode, subject: timer.subject ?? "その他", topic: timer.topic ?? "今日の学び" } as const;
}

const soloTimerRoom = {
  roomKind: "solo", roomId: null, roomName: "ひとりの集中室", capacity: 1, seat: getRoomSeatOptions(1)[0], roomTheme: "garden",
} as const;

const initialState: AppState = {
  subject: "数学", topic: "二次関数のグラフ", roomKind: "open", roomId: PUBLIC_ROOM_ID, roomName: "みんなの自習室", capacity: 4, roomTheme: "garden",
  seat: "席 A1", timerMode: "free", timerSeconds: 0, timerRunning: false, timerStartedAt: null, timerBreakSeconds: 0, timerBreakStartedAt: null,
  logs: [], pet: normalizePetProgress({ level: 2, experience: 35 }),
};

function readSavedState(): AppState {
  try {
    const current = localStorage.getItem(STORE_KEY);
    const previous = current ? null : localStorage.getItem(PREVIOUS_STORE_KEY);
    const saved = current ?? previous;
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<AppState>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return initialState;
      const savedPet = !current && parsed.pet?.avatarAppearance?.hairStyle === "long"
        ? { ...parsed.pet, avatarAppearance: { ...parsed.pet.avatarAppearance, hairStyle: "semiLong" as const } }
        : parsed.pet;
      const session = parseActiveSession(JSON.stringify({ ...initialState, ...parsed }));
      return {
        ...initialState,
        ...session,
        pet: normalizePetProgress(savedPet),
        roomTheme: parseRoomTheme(parsed.roomTheme) ?? initialState.roomTheme,
        logs: Array.isArray(parsed.logs) ? parsed.logs.filter((log) => log && typeof log.id === "string" && !log.id.startsWith("sample-")
          && subjects.includes(log.subject) && typeof log.body === "string" && typeof log.topic === "string"
          && Number.isFinite(log.minutes) && log.minutes >= 0 && typeof log.createdAt === "string" && Number.isFinite(Date.parse(log.createdAt))
          && (log.studySeconds === undefined || Number.isFinite(log.studySeconds) && log.studySeconds >= 0)) : [],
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
        pet: normalizePetProgress({ level: old.level ?? 2, experience: old.xp ?? 35 }),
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

function studyDurationLabel(log: Pick<StudyLog, "minutes" | "studySeconds">) {
  const seconds = Math.floor(getRecordedStudySeconds(log));
  const remainder = seconds % 60;
  return `${durationLabel(Math.floor(seconds / 60))}${remainder ? `${remainder}秒` : ""}`;
}

export default function StudyApp() {
  const [state, setState] = useState<AppState>(initialState);
  const stateRef = useRef(state);
  stateRef.current = state;
  const reflectionSavingRef = useRef(false);
  const [reflectionSaving, setReflectionSaving] = useState(false);
  const reflectionFormSnapshotRef = useRef("");
  const reflectionDraftIdRef = useRef<{ target: string; id: string; createdAt: string } | null>(null);
  const cloudSaveQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  function queueCloudSave<T,>(operation: () => Promise<T>): Promise<T> {
    const task = cloudSaveQueueRef.current.catch(() => {}).then(operation);
    cloudSaveQueueRef.current = task.catch(() => {});
    return task;
  }
  const finishingSessionRef = useRef(false);
  const serverTimerRef = useRef<ServerTimer | null>(null);
  const startRequestRef = useRef<string | null>(null);
  const [timerSaving, setTimerSaving] = useState(false);
  const timerSavingRef = useRef(false);
  const serverTimerStatusKnown = useRef(false);
  const [timerSyncError, setTimerSyncError] = useState("");
  const timerRevisionRef = useRef(0);
  const refreshTimerRef = useRef<(() => void) | null>(null);
  const cloudSessionRef = useRef<ReturnType<typeof parseActiveSession>>(null);
  const pendingTimerLogIds = useRef(new Set<string>()).current;
  const [selectedCapacity, setSelectedCapacity] = useState<PublicRoomOption["capacity"]>(4);
  const [roomLobbyMode, setRoomLobbyMode] = useState<RoomLobbyMode>("public");
  const focusInviteCodeRef = useRef(false);
  const [accountPreferences, setAccountPreferences] = useState<AccountPreferences | null>(null);
  const [view, setView] = useState<View>("home");
  const viewRef = useRef(view);
  viewRef.current = view;
  const [recordSection, setRecordSection] = useState<(typeof recordSections)[number][0]>("history");
  const [reflectionReceipt, setReflectionReceipt] = useState<{ gainedXp: number; level: number; grew: boolean; dailyLimitReached: boolean } | null>(null);
  const [sessionSummary, setSessionSummary] = useState<{ subject: Subject; topic: string; log: StudyLog | null } | null>(null);
  const [timerFinishFailed, setTimerFinishFailed] = useState(false);
  const summaryHeadingRef = useRef<HTMLHeadingElement>(null);
  const receiptHeadingRef = useRef<HTMLElement>(null);
  const historyHeadingRef = useRef<HTMLHeadingElement>(null);
  const petSettingsRef = useRef<HTMLDetailsElement>(null);
  const openPetSettingsRef = useRef(false);
  useEffect(() => {
    if (view === "complete") summaryHeadingRef.current?.focus();
  }, [view]);
  useEffect(() => {
    if (recordSection === "history" && reflectionReceipt) receiptHeadingRef.current?.focus();
  }, [recordSection, reflectionReceipt]);
  const talkFrameRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (view !== "records" || recordSection !== "talk") return;
    const viewport = window.visualViewport;
    const frame = talkFrameRef.current;
    const resize = () => {
      frame?.style.setProperty("--talk-height", `${viewport?.height ?? window.innerHeight}px`);
      frame?.style.setProperty("--talk-top", `${viewport?.offsetTop ?? 0}px`);
      if (frame) frame.dataset.talkKeyboard = String((viewport?.height ?? window.innerHeight) < window.innerHeight - 150);
    };
    resize();
    viewport?.addEventListener("resize", resize);
    viewport?.addEventListener("scroll", resize);
    window.addEventListener("resize", resize);
    return () => {
      viewport?.removeEventListener("resize", resize);
      viewport?.removeEventListener("scroll", resize);
      window.removeEventListener("resize", resize);
      frame?.style.removeProperty("--talk-height");
      frame?.style.removeProperty("--talk-top");
      if (frame) delete frame.dataset.talkKeyboard;
    };
  }, [view, recordSection]);
  const [seatChosen, setSeatChosen] = useState(false);
  const [seatPickerOpen, setSeatPickerOpen] = useState(false);
  const openSeatPickerRef = useRef<HTMLButtonElement>(null);
  const closeSeatPickerRef = useRef<HTMLButtonElement>(null);
  const changeSeatRef = useRef<HTMLButtonElement>(null);
  const startTimerButtonRef = useRef<HTMLButtonElement>(null);
  const [timerPanelOpen, setTimerPanelOpen] = useState(false);
  const [roomPanelTab, setRoomPanelTab] = useState<"settings" | "makeover" | "chat">("settings");
  const [savedRoomMakeover, setRoomMakeoverTheme] = useState<RoomTheme | null>(null);
  const canUseRoomTheme = (theme: RoomTheme | null) => theme && (!isPurchasedRoomTheme(theme) || state.pet.ownedCosmetics.includes(theme));
  const roomMakeoverTheme = canUseRoomTheme(savedRoomMakeover) ? savedRoomMakeover : null;
  const appliedRoomTheme = canUseRoomTheme(state.roomTheme) ? state.roomTheme : getRoomDefaultTheme(state.roomKind, state.roomId);
  const [roomMakeoverDraft, setRoomMakeoverDraft] = useState<RoomTheme>(initialState.roomTheme);
  const roomMakeoverSelectRef = useRef<HTMLSelectElement>(null);
  const roomMakeoverButtonRef = useRef<HTMLButtonElement>(null);
  const [roomOpen, setRoomOpen] = useState(false);
  const [recentRooms, setRecentRooms] = useState<RoomVisit[]>([]);
  const [historyLoadedKey, setHistoryLoadedKey] = useState<string | null>(null);
  const [reflection, setReflection] = useState("");
  const [reflectionSubjectChoice, setReflectionSubjectChoice] = useState<Subject | null>(null);
  const [reflectionLogId, setReflectionLogId] = useState<string | null | undefined>(undefined);
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [editingLogBody, setEditingLogBody] = useState("");
  const [editingSaving, setEditingSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeKey, setNoticeKey] = useState(0);
  const [now, setNow] = useState(new Date());
  const [clockNow, setClockNow] = useState(Date.now());
  const [mounted, setMounted] = useState(false);
  const [cloudUserId, setCloudUserId] = useState<string | null>(null);
  const [cloudReady, setCloudReady] = useState(false);
  const [demoStreakLogs, setDemoStreakLogs] = useState<StudyLog[] | null>(null);
  const streak = useStudyStreak(cloudUserId, demoStreakLogs, view === "records" && recordSection === "insights");
  const streakAuthFailed = mounted && isSupabaseConfigured() && !cloudUserId;
  const [weeklyGoalMinutes, setWeeklyGoalMinutes] = useState<number | null>(null);
  const [weeklyGoalEditorOpen, setWeeklyGoalEditorOpen] = useState(false);
  const [quickStarting, setQuickStarting] = useState(false);
  const quickStartAttemptRef = useRef<{ cancelled: boolean } | null>(null);
  const sharedRoomRef = useRef<string | null>(null);
  const [roomProfileId, setRoomProfileId] = useState<string | null>(null);
  const [recordQuery, setRecordQuery] = useState("");
  const [recordSubject, setRecordSubject] = useState<Subject | "すべて">("すべて");
  const [customGoalHours, setCustomGoalHours] = useState("3");
  const lastCustomGoalRef = useRef<{ key: string; minutes: number } | null>(null);
  const weeklyGoalStorageKey = `${WEEKLY_GOAL_KEY}:${cloudUserId ?? "local"}`;
  const customGoalStorageKey = `${weeklyGoalStorageKey}:custom`;
  const [shopCategory, setShopCategory] = useState<"all" | "avatar" | "pet" | "room">("all");
  const [cosmeticActionPending, setCosmeticActionPending] = useState(false);
  const [avatarDraft, setAvatarDraft] = useState<AvatarAppearance>(defaultAvatarAppearance);
  const [avatarSavePending, setAvatarSavePending] = useState(false);
  const [avatarCategory, setAvatarCategory] = useState<"overall" | "hair" | "face" | "style">("overall");
  const [reduceMotion, setReduceMotion] = useState(false);
  const [defaultTimerMode, setDefaultTimerMode] = useState<TimerMode>("free");
  const [presenceNoticeDismissed, setPresenceNoticeDismissed] = useState(false);
  const presenceSharingOff = Boolean(cloudUserId && accountPreferences?.sharePresence === false);
  const homeStudyButtonRef = useRef<HTMLButtonElement>(null);
  const settingsHeadingRef = useRef<HTMLHeadingElement>(null);
  const focusPresenceSettingRef = useRef(false);
  const seatOptions = useMemo(() => getRoomSeatOptions(state.capacity), [state.capacity]);

  useEffect(() => {
    if ((view !== "lobby" || roomLobbyMode !== "public") && quickStartAttemptRef.current) quickStartAttemptRef.current.cancelled = true;
  }, [view, roomLobbyMode]);

  useEffect(() => {
    if (view !== "settings") return;
    if (openPetSettingsRef.current) {
      openPetSettingsRef.current = false;
      const details = petSettingsRef.current;
      if (details) {
        details.open = true;
        details.querySelector("summary")?.focus();
      }
    } else if (focusPresenceSettingRef.current) {
      focusPresenceSettingRef.current = false;
      const checkbox = document.getElementById("profile-share-presence");
      (checkbox ?? settingsHeadingRef.current)?.focus();
    } else {
      settingsHeadingRef.current?.focus({ preventScroll: true });
    }
  }, [view]);

  useEffect(() => {
    let alive = true;
    let preferredMode: TimerMode = initialState.timerMode;
    try {
      setReduceMotion(localStorage.getItem(REDUCE_MOTION_KEY) === "true");
      const savedMode = localStorage.getItem(DEFAULT_TIMER_MODE_KEY);
      if (savedMode === "free" || savedMode === "pomodoro") preferredMode = savedMode;
    } catch { /* Preferences remain available for this visit if storage is unavailable. */ }
    setDefaultTimerMode(preferredMode);
    const supabase = createSupabaseClient();
    if (!supabase) {
      const savedState = readSavedState();
      setState(hasActiveTimer(savedState) ? savedState : { ...savedState, timerMode: preferredMode });
      setDemoStreakLogs(savedState.logs);
      try {
        setWeeklyGoalMinutes(readWeeklyGoal(() => localStorage, `${WEEKLY_GOAL_KEY}:local`));
        setRoomMakeoverTheme(readRoomMakeoverTheme(() => localStorage, getRoomMakeoverStorageKey(null)));
      } catch { /* The goal can still be chosen for this visit. */ }
      if (hasActiveTimer(savedState)) {
        setSeatChosen(true);
        setRoomOpen(true);
      }
      setMounted(true);
    } else {
      void (async () => {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (!alive) return;
        if (authError || !user) {
          setState({ ...initialState, timerMode: preferredMode });
          setRoomMakeoverTheme(readRoomMakeoverTheme(() => localStorage, getRoomMakeoverStorageKey(null)));
          setMounted(true);
          return;
        }
        setCloudUserId(user.id);
        setRoomMakeoverTheme(readRoomMakeoverTheme(() => localStorage, getRoomMakeoverStorageKey(user.id)));
        try { cloudSessionRef.current = parseActiveSession(localStorage.getItem(getActiveSessionStorageKey(user.id))); }
        catch { /* Cloud records remain usable when browser storage is disabled. */ }
        const [records, timerStatus, goal] = await Promise.allSettled([
          loadStudyData(supabase, user.id),
          studyTimer(supabase, "status").catch(error => {
            if (missingStudyMigration(error)) throw error;
            return studyTimer(supabase, "status");
          }),
          supabase.from("study_preferences").select("weekly_goal_minutes").eq("user_id", user.id).maybeSingle(),
        ]);
        if (!alive) return;

        const timer = timerStatus.status === "fulfilled" ? timerStatus.value.timer : null;
        const session = cloudSessionRef.current;
        serverTimerStatusKnown.current = timerStatus.status === "fulfilled";
        serverTimerRef.current = timer;
        setClockNow(Date.now());
        if (timer) {
          setSeatChosen(true);
          setRoomOpen(true);
        }

        const goalKey = `${WEEKLY_GOAL_KEY}:${user.id}`;
        const goalLoaded = goal.status === "fulfilled" && !goal.value.error;
        setWeeklyGoalMinutes(goalLoaded && goal.value.data
          ? parseWeeklyGoal(goal.value.data.weekly_goal_minutes)
          : readWeeklyGoal(() => localStorage, goalKey));
        setState(current => ({
          ...current,
          ...(timer ? session?.timerId === timer.id && session.roomId === timer.roomId ? session : soloTimerRoom : {}),
          ...timerDisplay(timer),
          ...(timer ? activeTimerDetails(timer) : { timerMode: preferredMode }),
          ...(records.status === "fulfilled" ? { logs: records.value.logs, pet: records.value.pet } : {}),
        }));
        setCloudReady(records.status === "fulfilled");
        if (timerStatus.status === "rejected") {
          setTimerSyncError(missingStudyMigration(timerStatus.reason)
            ? "タイマーを使うには、管理者によるデータベースの更新が必要です。"
            : "タイマーの状態を確認できませんでした。通信を確認して、もう一度試してください。");
        } else if (records.status === "rejected") {
          toast("クラウド記録を読み込めませんでした。通信を確認して、再読み込みしてください。");
        } else if (session && hasActiveTimer(session) && !timer) {
          toast("前のタイマーはサーバーで終了しています。学習記録を確認してください。");
        } else if (!goalLoaded) {
          toast("週間目標をクラウドから読み込めませんでした。");
        }
        setMounted(true);
      })().catch(() => {
        if (!alive) return;
        setNotice("ログイン状態を確認できませんでした。通信を確認し、再読み込みしてください。");
        setNoticeKey((key) => key + 1);
        setMounted(true);
      });
    }
    const dateTimer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => { alive = false; window.clearInterval(dateTimer); };
  }, []);

  useEffect(() => {
    if (!mounted || isSupabaseConfigured()) return;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
      setDemoStreakLogs(state.logs);
    }
    catch { setNotice("この端末に保存できませんでした。"); }
  }, [mounted, state]);

  useEffect(() => {
    if (!mounted || !cloudUserId || !serverTimerStatusKnown.current) return;
    try {
      const key = getActiveSessionStorageKey(cloudUserId);
      if (serverTimerRef.current) localStorage.setItem(key, serializeActiveSession(state, serverTimerRef.current.id));
      else localStorage.removeItem(key);
    } catch { setNotice("タイマーの状態をこの端末に保存できません。画面を閉じる前に学習を終了してください。"); setNoticeKey(key => key + 1); }
  }, [mounted, cloudUserId, state]);

  useEffect(() => {
    if (!mounted || !cloudUserId) return;
    const client = createSupabaseClient();
    if (!client) return;
    const userId = cloudUserId;
    let alive = true;
    let syncing = false;
    let refreshRequested = false;

    async function refreshTimer() {
      if (!alive || timerSavingRef.current) return;
      if (syncing) {
        refreshRequested = true;
        return;
      }
      syncing = true;
      const revision = timerRevisionRef.current;
      try {
        const { timer } = await studyTimer(client!, "status");
        if (!alive || revision !== timerRevisionRef.current || timerSavingRef.current) return;
        const previous = serverTimerRef.current;
        const session = cloudSessionRef.current;
        const previousId = previous?.id ?? session?.timerId;
        const statusWasKnown = serverTimerStatusKnown.current;
        cloudSessionRef.current = null;
        serverTimerStatusKnown.current = true;
        serverTimerRef.current = timer;
        setTimerSyncError("");
        if (startRequestRef.current === timer?.id) startRequestRef.current = null;
        if (previousId && previousId !== timer?.id) pendingTimerLogIds.add(previousId);
        if (timer && previous?.id !== timer.id) {
          setSeatChosen(true);
          setRoomOpen(true);
          setRoomProfileId(null);
          setSeatPickerOpen(false);
          setRoomPanelTab("settings");
        }
        if (timer || previous || !statusWasKnown) {
          setClockNow(Date.now());
          setState(current => ({
            ...current,
            ...(timer && previous?.id !== timer.id
              ? session?.timerId === timer.id && session.roomId === timer.roomId ? session : soloTimerRoom
              : {}),
            ...timerDisplay(timer),
            ...(timer ? activeTimerDetails(timer) : {}),
          }));
        }
      } catch (error) {
        if (!alive || revision !== timerRevisionRef.current) return;
        setTimerSyncError(missingStudyMigration(error)
          ? "タイマーを使うには、管理者によるデータベースの更新が必要です。"
          : "タイマーの状態を確認できませんでした。通信を確認して、もう一度試してください。");
      } finally {
        syncing = false;
        if (refreshRequested) {
          refreshRequested = false;
          void refreshTimer();
        }
      }
      for (const id of [...pendingTimerLogIds]) {
        pendingTimerLogIds.delete(id);
        try {
          await queueCloudSave(async () => {
            const log = await loadStudyLog(client!, userId, id);
            if (alive && log) setState(current => ({
              ...current,
              logs: current.logs.some(item => item.id === log.id) ? current.logs : [log, ...current.logs],
            }));
          });
        } catch {
          if (alive) pendingTimerLogIds.add(id);
        }
      }
    }

    const refreshVisibleTimer = () => { if (!document.hidden) void refreshTimer(); };
    refreshTimerRef.current = refreshVisibleTimer;
    const channel = client.channel(`study-timer:${userId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "study_timers", filter: `user_id=eq.${userId}` }, refreshVisibleTimer)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "study_timers", filter: `user_id=eq.${userId}` }, refreshVisibleTimer)
      .subscribe(status => { if (status === "SUBSCRIBED") refreshVisibleTimer(); });
    document.addEventListener("visibilitychange", refreshVisibleTimer);
    window.addEventListener("online", refreshVisibleTimer);
    window.addEventListener("focus", refreshVisibleTimer);
    const poll = window.setInterval(refreshVisibleTimer, 15_000);
    refreshVisibleTimer();
    return () => {
      alive = false;
      refreshTimerRef.current = null;
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", refreshVisibleTimer);
      window.removeEventListener("online", refreshVisibleTimer);
      window.removeEventListener("focus", refreshVisibleTimer);
      void client.removeChannel(channel);
    };
  }, [mounted, cloudUserId, pendingTimerLogIds]);

  useEffect(() => {
    if (!state.timerRunning && state.timerBreakStartedAt === null) return;
    const timer = window.setInterval(() => setClockNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [state.timerRunning, state.timerStartedAt, state.timerBreakStartedAt]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(""), 2600);
    return () => window.clearTimeout(timeout);
  }, [noticeKey, notice]);

  const weekData = useMemo(() => getLocalStudyWeek(state.logs, now), [state.logs, now]);
  const recordedWeekSeconds = weekData.reduce((total, day) => total + day.seconds, 0);
  const weekMinutes = Math.floor(recordedWeekSeconds / 60);
  const loggedDays = weekData.filter(day => day.sessions > 0).length;
  const recordedLogs = state.logs.filter(log => log.saved || getRecordedStudySeconds(log) > 0).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const filteredLogs = recordedLogs.filter((log) => {
    const query = recordQuery.trim().toLocaleLowerCase("ja-JP");
    const matchesQuery = !query || `${log.subject} ${log.topic} ${log.body} ${log.reaction ?? ""} ${log.question ?? ""} ${log.answer ?? ""} ${log.feedback ?? ""}`.toLocaleLowerCase("ja-JP").includes(query);
    return matchesQuery && (recordSubject === "すべて" || log.subject === recordSubject);
  });
  const pendingReflectionLogs = recordedLogs.filter(log => !log.saved);
  const activeReflectionLog = (reflectionLogId === undefined ? pendingReflectionLogs[0] : pendingReflectionLogs.find((log) => log.id === reflectionLogId)) ?? null;
  const todayReflectionSaved = recordedLogs.some(log => log.saved && Boolean(log.body) && getTokyoDay(Date.parse(log.createdAt)) === getTokyoDay(now.getTime()));
  const reflectionSubject = activeReflectionLog?.subject ?? reflectionSubjectChoice ?? state.subject;
  const reflectionTopic = activeReflectionLog?.topic ?? ((reflectionSubject === state.subject && state.topic) || "今日の学び");
  reflectionFormSnapshotRef.current = JSON.stringify([view, activeReflectionLog?.id, reflectionSubject, reflectionTopic, reflection]);
  const displayedTimerSeconds = getElapsedTimerSeconds(state, clockNow);
  const timerSeconds = serverTimerRef.current ? Math.min(7_200, displayedTimerSeconds) : displayedTimerSeconds;
  const today = weekData.find(day => day.date.toDateString() === now.toDateString());
  const inProgressSeconds = getStudySeconds(timerSeconds, state.timerMode);
  const todayStudySeconds = (today?.seconds ?? 0) + inProgressSeconds;
  const todayStudyTotalMinutes = Math.floor(todayStudySeconds / 60);
  const weekStudySeconds = recordedWeekSeconds + inProgressSeconds;
  const weeklyGoalProgress = weeklyGoalMinutes ? Math.min(100, weekStudySeconds / (weeklyGoalMinutes * 60) * 100) : 0;
  const minutesUntilWeeklyGoal = weeklyGoalMinutes ? Math.max(0, Math.ceil((weeklyGoalMinutes * 60 - weekStudySeconds) / 60)) : 0;
  const todaySessionCount = (today?.sessions ?? 0) + Number(serverTimerRef.current !== null || hasActiveTimer(state));
  const totalStudyMinutes = Math.floor((state.logs.reduce((sum, log) => sum + getRecordedStudySeconds(log), 0) + inProgressSeconds) / 60);
  const nextBadgeMinutes = totalStudyMinutes < 60000
    ? initialStudyBadgeMinutes.find((minutes) => minutes > totalStudyMinutes) ?? 60000
    : (Math.floor((totalStudyMinutes - 60000) / 15000) + 1) * 15000 + 60000;
  const studyBadgeMilestones: number[] = [...initialStudyBadgeMinutes];
  for (let milestone = 75000; milestone <= totalStudyMinutes; milestone += 15000) studyBadgeMilestones.push(milestone);
  const timerPhase = getPomodoroPhase(timerSeconds);
  const breakNow = state.timerMode === "pomodoro" && timerPhase.phase === "break";
  const manualBreakNow = state.timerMode === "free" && state.timerBreakStartedAt !== null;
  const manualBreakElapsedSeconds = state.timerBreakSeconds + (manualBreakNow ? Math.max(0, Math.floor((clockNow - state.timerBreakStartedAt!) / 1000)) : 0);
  const manualBreakRemainingSeconds = Math.max(0, FREE_BREAK_SECONDS - manualBreakElapsedSeconds);
  const activeStudySession = Boolean(serverTimerRef.current) || hasActiveTimer(state);
  const canReturnToRoom = roomOpen || activeStudySession;
  const hintScope = mounted ? cloudUserId ?? (isSupabaseConfigured() ? null : "local") : null;
  const hintStep: FirstVisitStep | null = view === "home" || view === "room" ? view
    : view === "records" && recordSection === "talk" ? "reflection" : null;
  const roomSeatPromptVisible = !seatChosen && !seatPickerOpen && !timerPanelOpen;
  const hint = useFirstVisitHint(hintScope, hintStep,
    hintStep === "home" ? !activeStudySession && pendingReflectionLogs.length === 0
      : hintStep === "room" ? !activeStudySession && (roomSeatPromptVisible || (seatChosen && timerPanelOpen && roomPanelTab === "settings"))
      : hintStep === "reflection" && !reflection.trim());
  sharedRoomRef.current = canReturnToRoom && cloudReady && state.roomKind !== "solo" && seatChosen && accountPreferences?.sharePresence === true
    ? state.roomId
    : null;
  const { members: roomMembers, busySeats: occupiedRoomSeats, ownUserId: roomOwnUserId, error: roomPresenceError } = useRoomPresence({
    roomId: state.roomId ?? PUBLIC_ROOM_ID,
    roomVisibility: state.roomKind === "invite" ? "invite" : "public",
    subject: serverTimerRef.current && serverTimerRef.current.roomId !== state.roomId ? "その他" : state.subject,
    topic: serverTimerRef.current && serverTimerRef.current.roomId !== state.roomId ? "" : state.topic,
    seat: state.seat,
    timerRevision: serverTimerRef.current ? serverTimerRef.current.id + ":" + serverTimerRef.current.version : "",
    petLevel: state.pet.level,
    avatarCosmetic: state.pet.equippedAvatarCosmetic,
    petCosmetic: state.pet.equippedPetCosmetic,
    avatarAppearance: state.pet.avatarAppearance,
    nickname: accountPreferences?.nickname ?? "まなび仲間",
    sharePresence: accountPreferences?.sharePresence ?? false,
    shareStudyDetails: accountPreferences?.shareStudyDetails ?? false,
    enabled: canReturnToRoom && cloudReady && state.roomKind !== "solo" && seatChosen && accountPreferences?.sharePresence === true,
    onSeatRejected: (seat) => {
      if (seat) setState((current) => ({ ...current, seat }));
      else {
        setSeatChosen(false);
        setNotice("席を確保できませんでした。部屋に戻り、空いている席を選び直してください。タイマーは維持しています。");
        setNoticeKey((key) => key + 1);
      }
    },
  });
  const busySeats = state.roomKind === "solo" ? [] : occupiedRoomSeats;
  const activeLearners = state.roomKind === "solo" ? Number(state.timerRunning) : isSupabaseConfigured() && cloudReady
    ? roomMembers.filter((member) => member.is_studying).length
    : Number(state.timerRunning);
  const otherRoomMembers = roomMembers.filter((member) => member.user_id !== roomOwnUserId);
  const roomProfile = otherRoomMembers.find((member) => member.user_id === roomProfileId);
  const petNutrition = useMemo(() => getPetNutrition(state.logs), [state.logs]);
  const roomCount = Math.min(state.capacity, Math.max(busySeats.length, otherRoomMembers.length) + 1);
  const roomPets = [
    ...(seatChosen ? [{ seat: state.seat, level: state.pet.level, species: state.pet.species, petCosmetic: state.pet.equippedPetCosmetic, avatarCosmetic: state.pet.equippedAvatarCosmetic, appearance: state.pet.avatarAppearance }] : []),
    ...otherRoomMembers.map((member) => ({ seat: member.seat_id, level: member.pet_level, species: member.pet_species, petCosmetic: member.pet_cosmetic, avatarCosmetic: member.avatar_cosmetic, appearance: member.avatar_appearance })),
  ];
  const progressPercent = state.timerMode === "pomodoro"
    ? timerPhase.elapsedSeconds / timerPhase.durationSeconds * 100
    : Math.min(100, timerSeconds / 3600 * 100);

  useEffect(() => {
    if (!manualBreakNow || manualBreakRemainingSeconds > 0) return;
    setState((current) => current.timerBreakStartedAt === null
      ? current
      : { ...current, timerBreakSeconds: 0, timerBreakStartedAt: null });
    toast("5分休憩が終わったよ。準備ができたら勉強を再開しよう。");
  }, [manualBreakNow, manualBreakRemainingSeconds]);

  function toast(message: string) {
    setNotice(message);
    setNoticeKey((key) => key + 1);
  }

  function handleRoomTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, current: RoomLobbyMode) {
    const currentIndex = roomLobbyTabs.findIndex((tab) => tab.id === current);
    const nextIndex = event.key === "ArrowRight" ? (currentIndex + 1) % roomLobbyTabs.length
      : event.key === "ArrowLeft" ? (currentIndex - 1 + roomLobbyTabs.length) % roomLobbyTabs.length
        : event.key === "Home" ? 0
          : event.key === "End" ? roomLobbyTabs.length - 1
            : -1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const nextMode = roomLobbyTabs[nextIndex].id;
    setRoomLobbyMode(nextMode);
    document.getElementById(`${nextMode}-room-tab`)?.focus();
  }

  function handleRecordTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, current: "talk" | "insights" | "history") {
    const index = recordSections.findIndex(([section]) => section === current);
    const count = recordSections.length;
    const nextIndex = event.key === "ArrowRight" ? (index + 1) % count : event.key === "ArrowLeft" ? (index + count - 1) % count : event.key === "Home" ? 0 : event.key === "End" ? count - 1 : -1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const [section] = recordSections[nextIndex];
    setRecordSection(section);
    document.getElementById(`record-${section}-tab`)?.focus();
  }

  function changeView(nextView: View) {
    setView(nextView);
    if (nextView !== "records") setReflectionReceipt(null);
    const motionDisabled = reduceMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: motionDisabled ? "instant" : "smooth" });
  }

  function openRecords() {
    setRecordSection("history");
    changeView("records");
  }

  function openReflection(logId: string | null) {
    if (logId !== (activeReflectionLog?.id ?? null) && reflection.trim()) {
      if (!window.confirm("入力中の文章を消して、別の学習記録に切り替えますか？")) return;
      setReflection("");
      setReflectionSubjectChoice(null);
    }
    setReflectionLogId(logId);
    setRecordSection("talk");
    changeView("records");
  }

  function openPresenceSettings() {
    focusPresenceSettingRef.current = true;
    setView("settings");
  }

  function openPetSettings() {
    openPetSettingsRef.current = true;
    changeView("settings");
  }

  useEffect(() => {
    if (!mounted) return;
    const key = roomHistoryKey(cloudUserId);
    try { setRecentRooms(parseRoomHistory(localStorage.getItem(key))); }
    catch { setRecentRooms([]); }
    setHistoryLoadedKey(key);
  }, [mounted, cloudUserId]);

  function rememberRoomVisit(room: Omit<RoomVisit, "visitedAt">) {
    const next = rememberRoom(historyLoadedKey === roomHistoryKey(cloudUserId) ? recentRooms : [], room);
    setRecentRooms(next);
    try { localStorage.setItem(roomHistoryKey(cloudUserId), JSON.stringify(next)); }
    catch { toast("入室履歴を端末に保存できませんでした。今回はこの画面で確認できます。"); }
  }

  useEffect(() => {
    if (!focusInviteCodeRef.current || roomLobbyMode !== "invite") return;
    focusInviteCodeRef.current = false;
    document.querySelector<HTMLElement>("#invite-room-panel #invite-code, #invite-room-panel .lobby-invite-card > button")?.focus();
  }, [roomLobbyMode]);

  function renderRecentRooms() {
    const key = roomHistoryKey(cloudUserId);
    if (historyLoadedKey !== key) return <p role="status">入室履歴を読み込んでいます。</p>;
    if (!recentRooms.length) return <p>まだ入室履歴はありません。</p>;
    return <ul>{recentRooms.map((visit) => <li key={`${visit.kind}:${visit.id}`}>
      <div><b>{visit.name}</b><small>{visit.kind === "solo" ? "ひとりで勉強" : visit.kind === "invite" ? "友だちルーム・招待コードで再参加" : `みんなの部屋・定員 ${visit.capacity}人`}</small></div>
      {visit.kind === "invite" ? <button type="button" className="quiet-button" onClick={() => {
        focusInviteCodeRef.current = true;
        setRoomLobbyMode("invite");
      }}>コードを入力</button>
        : <button type="button" className="quiet-button" onClick={() => {
            if (visit.kind === "solo") { enterSoloRoom(); return; }
            const room = Object.values(publicRoomOptions).flat().find((option) => option.id === visit.id);
            if (room) enterPublicRoom(room);
            else toast("この部屋は現在選べません。");
          }}>もう一度入る</button>}
    </li>)}</ul>;
  }

  function clearRoomHistory() {
    try { localStorage.removeItem(roomHistoryKey(cloudUserId)); }
    catch { toast("履歴を端末から消せませんでした。ブラウザーの保存設定を確認してください。"); return; }
    setRecentRooms([]);
    toast("入室履歴を消しました。");
  }

  function returnToRoom() {
    setRoomPanelTab("settings");
    setSeatPickerOpen(false);
    setTimerPanelOpen(seatChosen && !state.timerRunning && !manualBreakNow);
    setRoomOpen(true);
    changeView("room");
  }

  function confirmRoomEntry() {
    if (timerSavingRef.current) return false;
    return !activeStudySession || window.confirm("別の部屋に移動しますか？\n\n入室に成功すると、今のタイマーを終了して勉強時間を記録します。");
  }

  async function prepareRoomEntry() {
    if (!confirmRoomEntry()) return false;
    return !activeStudySession || await finishSession();
  }

  async function prepareSignOut() {
    if (reflectionSavingRef.current || editingSaving || timerSavingRef.current) return false;
    await cloudSaveQueueRef.current;
    return true;
  }

  function updateDefaultTimerMode(mode: TimerMode) {
    setDefaultTimerMode(mode);
    setState(current => serverTimerRef.current || hasActiveTimer(current) ? current : { ...current, timerMode: mode });
    try { localStorage.setItem(DEFAULT_TIMER_MODE_KEY, mode); }
    catch { toast("いつものタイマーを端末に保存できませんでした。この画面では選んだ方式を使えます。"); }
  }

  function updateReduceMotion(enabled: boolean) {
    setReduceMotion(enabled);
    try { localStorage.setItem(REDUCE_MOTION_KEY, String(enabled)); }
    catch { toast("表示設定を端末に保存できませんでした。この画面では設定が反映されます。"); }
  }

  function openCharacterMaker() {
    setAvatarDraft(state.pet.avatarAppearance);
    setAvatarCategory("overall");
    changeView("character");
  }

  function rememberCustomGoal(minutes: number) {
    lastCustomGoalRef.current = { key: customGoalStorageKey, minutes };
    try { localStorage.setItem(customGoalStorageKey, String(minutes)); }
    catch { /* Keep the custom value available for this visit. */ }
  }

  function toggleWeeklyGoalEditor() {
    if (!weeklyGoalEditorOpen) {
      const remembered = lastCustomGoalRef.current?.key === customGoalStorageKey
        ? lastCustomGoalRef.current.minutes
        : readWeeklyGoal(() => localStorage, customGoalStorageKey);
      // Older saves stored only the active goal. A value outside the presets came from the custom form.
      const legacyCustom = weeklyGoalMinutes !== null && !weeklyGoalOptions.some((option) => option === weeklyGoalMinutes)
        ? weeklyGoalMinutes
        : null;
      if (remembered === null && legacyCustom !== null) rememberCustomGoal(legacyCustom);
      setCustomGoalHours(String((remembered ?? legacyCustom ?? 180) / 60));
    }
    setWeeklyGoalEditorOpen(!weeklyGoalEditorOpen);
  }

  async function saveWeeklyGoal(minutes: number | null, rememberAsCustom = false) {
    if (minutes !== null && parseWeeklyGoal(minutes) === null) {
      toast("目標は15分単位で設定してください。");
      return;
    }
    if (rememberAsCustom && minutes !== null) rememberCustomGoal(minutes);
    setWeeklyGoalMinutes(minutes);
    setWeeklyGoalEditorOpen(false);
    try {
      localStorage.setItem(weeklyGoalStorageKey, minutes === null ? "none" : String(minutes));
    } catch { /* The selected goal remains available for this visit. */ }
    if (!isSupabaseConfigured() || !cloudUserId) return;
    const supabase = createSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase.from("study_preferences").upsert({ user_id: cloudUserId, weekly_goal_minutes: minutes, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) toast("目標はこの端末に保存しました。クラウド保存には最新の目標設定migrationが必要です。");
  }

  async function saveAvatarAppearance() {
    setAvatarSavePending(true);
    try {
      if (isSupabaseConfigured()) {
        const supabase = createSupabaseClient();
        if (!supabase || !cloudReady || !cloudUserId) throw new Error("まだ保存の準備ができていません。");
        const { error } = await supabase.rpc("save_avatar_appearance", { requested_appearance: avatarDraft });
        if (error) throw error;
      }
      setState((current) => ({ ...current, pet: { ...current.pet, avatarAppearance: avatarDraft } }));
      toast("キャラクターの見た目を保存しました。");
    } catch {
      toast("見た目を保存できませんでした。最新のSupabase migrationと通信状態を確認してください。");
    } finally {
      setAvatarSavePending(false);
    }
  }

  useEffect(() => {
    if (view === "room" && timerPanelOpen && roomPanelTab === "makeover") {
      roomMakeoverSelectRef.current?.focus({ preventScroll: true });
    }
  }, [view, timerPanelOpen, roomPanelTab]);

  function openRoomMakeover() {
    setRoomMakeoverDraft(appliedRoomTheme);
    setSeatPickerOpen(false);
    setRoomPanelTab("makeover");
    setTimerPanelOpen(true);
  }

  function closeRoomPanel() {
    setTimerPanelOpen(false);
    if (roomPanelTab === "makeover") roomMakeoverButtonRef.current?.focus({ preventScroll: true });
  }

  function showRoomTimer() {
    setSeatPickerOpen(false);
    setRoomPanelTab("settings");
    setTimerPanelOpen(true);
  }

  function applyRoomMakeover(theme: RoomTheme) {
    setRoomMakeoverDraft(theme);
    setRoomMakeoverTheme(theme);
    setState((current) => ({ ...current, roomTheme: theme }));
    try {
      localStorage.setItem(getRoomMakeoverStorageKey(cloudUserId), theme);
      toast(`${roomMakeoverOptions.find((option) => option.value === theme)?.label ?? "部屋"}のセットを保存しました。`);
    } catch {
      toast("衣替えをこの端末に保存できませんでした。この画面では変更を使えます。");
    }
  }

  function resetRoomMakeover() {
    const defaultTheme = getRoomDefaultTheme(state.roomKind, state.roomId);
    setRoomMakeoverTheme(null);
    setRoomMakeoverDraft(defaultTheme);
    setState((current) => ({ ...current, roomTheme: defaultTheme }));
    try {
      localStorage.removeItem(getRoomMakeoverStorageKey(cloudUserId));
      toast("この部屋の標準セットに戻しました。");
    } catch {
      toast("標準セットに戻しましたが、端末の保存設定は更新できませんでした。");
    }
  }

  async function enterPublicRoom(option: PublicRoomOption, seat?: string) {
    if (!await prepareRoomEntry()) return;
    setState((current) => ({ ...current, roomKind: "open", roomId: option.id, roomName: `${option.name}・${option.capacity}人`, capacity: option.capacity, roomTheme: roomMakeoverTheme ?? option.theme, timerMode: defaultTimerMode, seat: seat ?? current.seat }));
    setSelectedCapacity(option.capacity);
    setRoomProfileId(null);
    setSeatChosen(Boolean(seat));
    setSeatPickerOpen(false);
    setRoomPanelTab("settings");
    setTimerPanelOpen(Boolean(seat));
    setRoomOpen(true);
    rememberRoomVisit({ kind: "open", id: option.id, name: option.name, capacity: option.capacity });
    setView("room");
  }

  async function startInAvailableRoom() {
    if (activeStudySession) { returnToRoom(); return; }
    if (quickStartAttemptRef.current) return;
    hint.dismiss();
    const rooms = publicRoomOptions[4].filter((room) => room.id !== sharedRoomRef.current);
    for (let index = rooms.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1));
      [rooms[index], rooms[other]] = [rooms[other], rooms[index]];
    }
    const seats = getRoomSeatOptions(4);
    const client = createSupabaseClient();
    if (client && (!cloudReady || !accountPreferences)) {
      enterSoloRoom(true);
      return;
    }
    if (!client || !accountPreferences?.sharePresence) {
      enterPublicRoom(rooms[0], seats[0]);
      return;
    }
    const attempt = { cancelled: false };
    quickStartAttemptRef.current = attempt;
    const cancelled = () => attempt.cancelled || viewRef.current !== "lobby";
    setQuickStarting(true);
    try {
      for (const room of rooms) {
        const args = { target_room_id: room.id };
        const occupied = await client.rpc("get_public_room_seats", args);
        if (cancelled()) return;
        if (occupied.error) continue;
        const taken = new Set((occupied.data as { seat_id: string }[] | null)?.map(({ seat_id }) => seat_id));
        for (const seat of seats.filter((candidate) => !taken.has(candidate))) {
          const { error } = await client.rpc("join_public_room", { ...args, requested_seat: seat });
          if (cancelled()) {
            if (!error && sharedRoomRef.current !== room.id) await client.rpc("leave_room", args);
            return;
          }
          if (error) continue;
          await enterPublicRoom(room, seat);
          return;
        }
      }
    } catch { /* The private room below is still available. */ }
    finally { quickStartAttemptRef.current = null; setQuickStarting(false); }
    if (!cancelled()) {
      enterSoloRoom(true);
      toast("空席を確保できなかったため、ひとりの集中室を開きました。");
    }
  }

  async function enterFriendRoom(roomId: string, roomName: string, capacity: number, seat: string) {
    if (activeStudySession && !await finishSession()) {
      if (sharedRoomRef.current !== roomId) await createSupabaseClient()?.rpc("leave_room", { target_room_id: roomId });
      return;
    }
    setState(current => ({ ...current, roomKind: "invite", roomId, roomName, capacity, roomTheme: roomMakeoverTheme ?? "garden", timerMode: defaultTimerMode, seat }));
    setSeatChosen(true);
    setRoomProfileId(null);
    setSeatPickerOpen(false);
    setRoomPanelTab("settings");
    setTimerPanelOpen(true);
    setRoomOpen(true);
    rememberRoomVisit({ kind: "invite", id: roomId, name: roomName, capacity });
    setView("room");
  }

  async function enterSoloRoom(readyToStudy = false) {
    if (!await prepareRoomEntry()) return;
    setState((current) => ({ ...current, roomKind: "solo", roomId: null, roomName: "ひとりの集中室", capacity: 1, roomTheme: roomMakeoverTheme ?? "garden", timerMode: defaultTimerMode, seat: readyToStudy ? getRoomSeatOptions(1)[0] : current.seat }));
    setSeatChosen(readyToStudy);
    setRoomProfileId(null);
    setSeatPickerOpen(false);
    setRoomPanelTab("settings");
    setTimerPanelOpen(readyToStudy);
    setRoomOpen(true);
    rememberRoomVisit({ kind: "solo", id: null, name: "ひとりの集中室", capacity: 1 });
    setView("room");
  }

  async function leaveRoom() {
    if (timerSavingRef.current) return;
    if (activeStudySession) {
      if (!window.confirm("勉強中です。タイマーを終了して部屋を出ますか？\n\n終了すると、ここまでの勉強時間を記録します。")) return;
      if (!await finishSession()) return;
    }
    setRoomProfileId(null);
    setSeatChosen(false);
    setSeatPickerOpen(false);
    setTimerPanelOpen(false);
    setRoomOpen(false);
    setView("lobby");
  }

  async function updateCloudTimer(action: "start" | "resume" | "pause" | "break" | "finish") {
    const client = createSupabaseClient();
    if (!client || !mounted || !cloudUserId || timerSavingRef.current) return null;
    if (!serverTimerStatusKnown.current) {
      refreshTimerRef.current?.();
      return null;
    }
    timerSavingRef.current = true;
    timerRevisionRef.current++;
    setTimerSaving(true);
    try {
      const current = stateRef.current;
      const timer = serverTimerRef.current;
      const requestedId = action === "start" ? startRequestRef.current ??= crypto.randomUUID() : timer?.id;
      const result = await studyTimer(client, action, {
        p_id: requestedId,
        p_version: timer?.version,
        p_mode: action === "start" ? current.timerMode : undefined,
        p_subject: action === "start" ? current.subject : undefined,
        p_topic: action === "start" ? current.topic : undefined,
        p_room_id: action === "start" ? sharedRoomRef.current ?? undefined : undefined,
      });
      if (action === "start") startRequestRef.current = null;
      const changedOnAnotherDevice = result.timer && result.timer.id !== requestedId;
      if (timer && timer.id !== result.timer?.id && !result.finished) pendingTimerLogIds.add(timer.id);
      if (changedOnAnotherDevice) {
        setSeatChosen(true);
        setRoomOpen(true);
        setRoomProfileId(null);
        setSeatPickerOpen(false);
        setRoomPanelTab("settings");
      }
      serverTimerRef.current = result.timer;
      setTimerSyncError("");
      setClockNow(Date.now());
      setState(previous => ({
        ...previous,
        ...(changedOnAnotherDevice ? soloTimerRoom : {}),
        ...timerDisplay(result.timer),
        ...(result.timer ? activeTimerDetails(result.timer) : {}),
      }));
      if (action === "finish" && !result.finished) {
        toast("別の画面でタイマーの状態が変わりました。確認してから、もう一度終了してください。");
        return null;
      }
      return result;
    } catch (error) {
      toast(missingStudyMigration(error) ? "タイマーを使うには、管理者によるデータベースの更新が必要です。" : "タイマーの状態を保存できませんでした。通信を確認して、もう一度試してください。");
      return null;
    } finally {
      timerSavingRef.current = false;
      setTimerSaving(false);
      refreshTimerRef.current?.();
    }
  }

  async function startStudyTimer() {
    hint.dismiss();
    setTimerFinishFailed(false);
    if (isSupabaseConfigured()) {
      const result = await updateCloudTimer(serverTimerRef.current ? "resume" : "start");
      if (result?.timer?.status !== "running") return;
    } else {
      setState((current) => ({ ...current, timerRunning: true, timerStartedAt: Date.now() }));
    }
    setTimerPanelOpen(false);
  }

  async function finishSession(showSummary = false) {
    if (finishingSessionRef.current || timerSavingRef.current) return false;
    finishingSessionRef.current = true;
    setTimerFinishFailed(false);
    try {
      const current = stateRef.current;
      const client = createSupabaseClient();
      let log: StudyLog | null;
      if (client) {
        const result = await updateCloudTimer("finish");
        if (!result) { setTimerFinishFailed(true); return false; }
        log = result.log;
      } else {
        if (!hasActiveTimer(current)) return false;
        const studySeconds = getStudySeconds(getElapsedTimerSeconds(current), current.timerMode);
        log = studySeconds < 60 ? null : {
          id: crypto.randomUUID(), subject: current.subject, topic: current.topic || "今日の学び", body: "",
          createdAt: new Date().toISOString(), minutes: getSessionMinutes(studySeconds), studySeconds, saved: false,
        };
        const points = log ? getStudyPoints(log.studySeconds ?? 0) : 0;
        const next = { ...current, ...timerDisplay(null) };
        if (log) {
          next.logs = [log, ...current.logs];
          next.pet = { ...current.pet, points: current.pet.points + points,
            transactions: [{ id: crypto.randomUUID(), kind: "study" as const, amount: points, detail: "学習記録のポイント", createdAt: log.createdAt }, ...current.pet.transactions].slice(0, 50),
          };
        }
        try { localStorage.setItem(STORE_KEY, JSON.stringify(next)); }
        catch { setTimerFinishFailed(true); toast("この端末に保存できませんでした。タイマーを確認し、もう一度終了してください。"); return false; }
        stateRef.current = next;
        setState(next);
      }
      if (log) {
        const saved = log;
        const points = getStudyPoints(saved.studySeconds ?? 0);
        if (client) setState((previous) => ({ ...previous, logs: previous.logs.some((item) => item.id === saved.id) ? previous.logs : [saved, ...previous.logs] }));
        if (client && cloudUserId) {
          streak.refresh();
          void loadStudyRewards(client, cloudUserId).then((rewards) => {
            setState((previous) => ({ ...previous, pet: { ...previous.pet, ...rewards } }));
          }).catch(() => toast("勉強時間とポイントは記録されました。残高は再読み込み後に確認できます。"));
        }
        if (!showSummary) toast(`${studyDurationLabel(saved)}の学習を記録。 ${points}ポイントを受け取ったよ！`);
      } else if (!showSummary) {
        toast("1分未満だったので、時間を記録せずに終了しました。");
      }
      if (showSummary) {
        setNotice("");
        setSessionSummary({ subject: log?.subject ?? current.subject, topic: log?.topic ?? current.topic, log });
        changeView("complete");
      }
      return true;
    } finally {
      finishingSessionRef.current = false;
    }
  }

  function pauseStudyTimer() {
    if (isSupabaseConfigured()) return void updateCloudTimer("pause");
    setState((current) => ({ ...current, timerSeconds: getElapsedTimerSeconds(current), timerRunning: false, timerStartedAt: null }));
  }

  function startFreeBreak() {
    const current = stateRef.current;
    if (current.timerMode !== "free" || !current.timerRunning) return;
    if (isSupabaseConfigured()) return void updateCloudTimer("break");
    const now = Date.now();
    setState((latest) => ({ ...latest, timerSeconds: getElapsedTimerSeconds(current, now), timerRunning: false, timerStartedAt: null, timerBreakSeconds: 0, timerBreakStartedAt: now }));
  }

  async function finishFreeBreak() {
    if (isSupabaseConfigured()) {
      const result = await updateCloudTimer("pause");
      if (result?.timer?.status !== "paused") return;
    } else {
      setState((current) => ({ ...current, timerBreakSeconds: 0, timerBreakStartedAt: null }));
    }
    toast("休憩を終えたよ。勉強を再開できるよ。");
  }

  useEffect(() => {
    if (view === "room" && seatPickerOpen) closeSeatPickerRef.current?.focus({ preventScroll: true });
  }, [view, seatPickerOpen]);

  function closeSeatPicker() {
    setSeatPickerOpen(false);
    if (seatChosen) showRoomTimer();
    requestAnimationFrame(() => (seatChosen ? changeSeatRef : openSeatPickerRef).current?.focus({ preventScroll: true }));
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
    setTimerPanelOpen(!seatChosen);
    if (!seatChosen) requestAnimationFrame(() => startTimerButtonRef.current?.focus({ preventScroll: true }));
  }

  async function saveReflection(draft: ReflectionDraft) {
    if (reflectionSavingRef.current) throw new Error("Save in progress");
    reflectionSavingRef.current = true;
    setReflectionSaving(true);
    const formSnapshot = reflectionFormSnapshotRef.current;
    const existing = activeReflectionLog;
    const target = existing?.id ?? `${reflectionSubject}:${reflectionTopic}`;
    if (reflectionDraftIdRef.current?.target !== target) reflectionDraftIdRef.current = { target, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
    const identity = reflectionDraftIdRef.current;
    const { reviewRequestId, ...content } = draft;
    let log: StudyLog = existing
      ? { ...existing, ...content, saved: true }
      : { id: identity.id, subject: reflectionSubject, topic: reflectionTopic, ...content, createdAt: identity.createdAt, minutes: 0, saved: true };
    try {
      await cloudSaveQueueRef.current;
      const base = stateRef.current;
      const growth = calculatePetGrowth(base.pet, `${draft.body}\n${draft.answer}`, draft.assessment, existing ? getRecordedStudySeconds(existing) : 0);
      let result: { level: number; experience: number; experienceGained: number; levelsGained: number; dailyXpLimitReached?: boolean } = { level: growth.progress.level, experience: growth.progress.experience, experienceGained: growth.experienceGained, levelsGained: growth.levelsGained };
      if (isSupabaseConfigured()) {
        const supabase = createSupabaseClient();
        if (!supabase || !cloudReady || !cloudUserId) throw new Error("Not signed in");
        result = await queueCloudSave(async () => {
          try {
            const saved = await saveLessonReflection(supabase, log, reviewRequestId);
            log = { ...log, assessment: saved.assessment };
            return saved;
          }
          catch (error) {
            if (!missingStudyMigration(error) || draft.responseSource !== "manual") throw error;
            await saveManualStudyLog(supabase, cloudUserId, log, Boolean(existing));
            return { level: base.pet.level, experience: base.pet.experience, experienceGained: 0, levelsGained: 0 };
          }
        });
        streak.refresh();
      } else {
        const next = { ...base, logs: existing ? base.logs.map((item) => item.id === log.id ? log : item) : [log, ...base.logs], pet: growth.progress };
        localStorage.setItem(STORE_KEY, JSON.stringify(next));
      }
      setState((current) => ({
        ...current,
        pet: { ...current.pet, level: result.level, experience: result.experience },
        logs: current.logs.some((item) => item.id === log.id) ? current.logs.map((item) => item.id === log.id ? log : item) : [log, ...current.logs],
      }));
      if (reflectionFormSnapshotRef.current === formSnapshot) {
        setReflection("");
        setReflectionLogId(undefined);
        setReflectionSubjectChoice(null);
        setNotice("");
        setReflectionReceipt({ gainedXp: result.experienceGained, level: result.level, grew: result.levelsGained > 0, dailyLimitReached: Boolean(result.dailyXpLimitReached) });
        setRecordSection("history");
      } else {
        toast(result.levelsGained ? "ふりかえりを保存しました。ペットが成長しました。" : "ふりかえりを保存しました。");
      }
      if (reflectionDraftIdRef.current === identity) reflectionDraftIdRef.current = null;
    } finally { reflectionSavingRef.current = false; setReflectionSaving(false); }
  }

  async function removeLog(logId: string) {
    if (!window.confirm("この学習記録を削除しますか？")) return;
    if (isSupabaseConfigured()) {
      const supabase = createSupabaseClient();
      if (!supabase || !cloudUserId) {
        toast("記録を削除するにはログインしてください。");
        return;
      }
      try {
        await queueCloudSave(async () => {
          await deleteStudyLog(supabase, cloudUserId, logId);
        });
        streak.refresh();
      }
      catch {
        toast("記録を削除できませんでした。通信状態を確認してください。");
        return;
      }
    }
    setState((current) => ({ ...current, logs: current.logs.filter((log) => log.id !== logId) }));
    toast("学習記録を削除しました。");
  }

  async function saveLogEdit(logId: string) {
    if (editingSaving) return;
    const original = stateRef.current.logs.find(log => log.id === logId);
    if (!original) return;
    const updated: StudyLog = { ...original, body: editingLogBody.trim(), reaction: "", question: "", answer: "", feedback: "", responseSource: "manual", assessment: null };
    setEditingSaving(true);
    try {
      if (isSupabaseConfigured()) {
        const client = createSupabaseClient();
        if (!client || !cloudReady || !cloudUserId) throw new Error("Not signed in");
        await queueCloudSave(async () => {
          const { error } = await client.rpc("edit_study_reflection", { p_id: logId, p_body: updated.body });
          if (error) throw error;
        });
        streak.refresh();
      } else {
        const current = stateRef.current;
        localStorage.setItem(STORE_KEY, JSON.stringify({ ...current, logs: current.logs.map(log => log.id === logId ? updated : log) }));
      }
      setState(current => ({ ...current, logs: current.logs.map(log => log.id === logId ? updated : log) }));
      setEditingLogId(null);
      setEditingLogBody("");
      toast("振り返りを書き直して保存しました。");
    } catch { toast("保存できませんでした。入力は残っています。接続を確認して再保存してください。"); }
    finally { setEditingSaving(false); }
  }

  function exportRecords() {
    const csv = exportStudyRecords(recordedLogs);
    const href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = href; link.download = "manabi-study-records.csv"; link.click(); URL.revokeObjectURL(href);
  }

  function selectTimerMode(mode: TimerMode) {
    setState((current) => hasActiveTimer(current) ? current : {
      ...current,
      timerMode: mode,
      timerSeconds: current.timerMode === mode ? current.timerSeconds : 0,
      timerStartedAt: null,
      timerBreakSeconds: 0,
      timerBreakStartedAt: null,
    });
  }

  async function purchaseOrEquipCosmetic(id: string) {
    const item = studyCosmetics.find((cosmetic) => cosmetic.id === id);
    if (!item) return;
    const owned = state.pet.ownedCosmetics.includes(id);
    const roomSet = isPurchasedRoomTheme(id) ? id : null;
    const slot = item.category === "avatar" ? "equippedAvatarCosmetic" : "equippedPetCosmetic";
    const currentlyEquipped = roomSet ? roomMakeoverTheme === roomSet : state.pet[slot] === id;
    if (cosmeticActionPending) return;
    if (roomSet && owned) {
      if (currentlyEquipped) resetRoomMakeover();
      else applyRoomMakeover(roomSet);
      return;
    }
    if (!owned && state.pet.points < item.price) {
      toast(`あと${item.price - state.pet.points}ポイントで買えます。`);
      return;
    }
    if (isSupabaseConfigured()) {
      const supabase = createSupabaseClient();
      if (!supabase || !cloudReady || !cloudUserId) {
        toast("ポイントを読み込めません。接続を確認して、もう一度開いてください。");
        return;
      }
      setCosmeticActionPending(true);
      try {
        const { error } = owned
          ? await supabase.rpc("equip_study_cosmetic", { cosmetic_category: item.category, cosmetic_id: currentlyEquipped ? null : id })
          : await supabase.rpc("purchase_study_cosmetic", { cosmetic_id: id });
        if (error) throw error;
        const rewards = await loadStudyRewards(supabase, cloudUserId);
        setState(current => ({ ...current, pet: { ...current.pet, ...rewards } }));
      } catch (error) {
        const message = error && typeof error === "object" && "message" in error ? String(error.message) : "";
        toast(message.includes("Insufficient points") ? "ポイントが足りません。残高を確認してください。" : "保存結果を確認できません。再読み込みして所持品を確認してください。");
        return;
      } finally {
        setCosmeticActionPending(false);
      }
    } else {
      setState(current => {
        const pet = { ...current.pet };
        if (!owned) {
          if (pet.ownedCosmetics.includes(id) || pet.points < item.price) return current;
          pet.points -= item.price;
          pet.ownedCosmetics = [...pet.ownedCosmetics, id];
          pet.transactions = [{ id: crypto.randomUUID(), kind: "purchase" as const, amount: -item.price,
            detail: `${item.name}を購入`, createdAt: new Date().toISOString() }, ...pet.transactions].slice(0, 50);
        }
        if (!roomSet) pet[slot] = currentlyEquipped ? null : id;
        return { ...current, pet };
      });
    }
    if (roomSet) applyRoomMakeover(roomSet);
    else toast(currentlyEquipped ? `${item.name}を外しました。` : `${item.name}を${owned ? "装着" : "購入して装着"}しました。`);
  }

  const xpGoal = 100 + Math.max(0, state.pet.level - 2) * 50;
  const levelName = state.pet.level < 3 ? "ふたばのまめ" : state.pet.level < 5 ? "わかばのまめ" : "はなひらくまめ";
  const avatarDraftChanged = avatarDraft.skinTone !== state.pet.avatarAppearance.skinTone
    || avatarDraft.shirtColor !== state.pet.avatarAppearance.shirtColor
    || avatarDraft.hairColor !== state.pet.avatarAppearance.hairColor
    || avatarDraft.hairStyle !== state.pet.avatarAppearance.hairStyle
    || avatarDraft.fringeStyle !== state.pet.avatarAppearance.fringeStyle
    || avatarDraft.eyeStyle !== state.pet.avatarAppearance.eyeStyle
    || avatarDraft.browStyle !== state.pet.avatarAppearance.browStyle
    || avatarDraft.mouthStyle !== state.pet.avatarAppearance.mouthStyle
    || avatarDraft.faceShape !== state.pet.avatarAppearance.faceShape
    || avatarDraft.outfitStyle !== state.pet.avatarAppearance.outfitStyle
    || avatarDraft.accessoryStyle !== state.pet.avatarAppearance.accessoryStyle;

  async function choosePetSpecies(species: PetProgress["species"]) {
    try {
      const client = createSupabaseClient();
      if (client) {
        if (!cloudUserId || !cloudReady) return;
        await queueCloudSave(() => savePetSpecies(client, species));
      }
      setState((current) => ({ ...current, pet: { ...current.pet, species } }));
    } catch { toast("ペットの種類を保存できませんでした。通信を確認して、もう一度試してください。"); }
  }

  const petSpeciesSettings = <fieldset className="pet-species-picker"><legend>まめの種類</legend>{petSpecies.map((pet) => <button type="button" key={pet.value} aria-pressed={state.pet.species === pet.value} className={state.pet.species === pet.value ? "is-selected" : ""} onClick={() => void choosePetSpecies(pet.value)}><b>{pet.label}</b><small>{pet.description}</small></button>)}</fieldset>;
  const cosmeticShop = (
          <section className="cosmetic-shop" aria-labelledby="cosmetic-shop-title">
            <div className="cosmetic-shop-heading"><div><h2 id="cosmetic-shop-title">着せ替えショップ</h2></div><strong aria-label={`${state.pet.points}ポイント`}>✳ {state.pet.points}<small> pt</small></strong></div>
            <div className="cosmetic-shop-toolbar"><div className="cosmetic-filters" role="group" aria-label="装飾品の種類">
              {([["all", "すべて"], ["avatar", "アバター"], ["pet", "ペット"], ["room", "部屋"]] as const).map(([category, label]) => <button type="button" aria-pressed={shopCategory === category} className={shopCategory === category ? "is-active" : ""} key={category} onClick={() => setShopCategory(category)}>{label}</button>)}
            </div></div>
            <div className="cosmetic-shop-grid">{studyCosmetics.filter((item) => shopCategory === "all" || item.category === shopCategory).map((item) => {
              const owned = state.pet.ownedCosmetics.includes(item.id);
              const equipped = item.category === "room" ? roomMakeoverTheme === item.id : (item.category === "avatar" ? state.pet.equippedAvatarCosmetic : state.pet.equippedPetCosmetic) === item.id;
              return <article className={`cosmetic-item ${owned ? "is-owned" : ""}`} key={item.id}>
                <div className={`cosmetic-preview is-${item.category}`} aria-hidden="true">{item.icon}</div>
                <div className="cosmetic-item-copy"><small>{item.category === "avatar" ? "アバター" : item.category === "room" ? "部屋" : "ペット"}</small><b>{item.name}</b><span>{item.description}</span></div>
                <button type="button" className={equipped ? "is-equipped" : ""} disabled={cosmeticActionPending} onClick={() => void purchaseOrEquipCosmetic(item.id)} aria-pressed={equipped}>
                  {equipped ? (item.category === "room" ? "使用中 · 戻す" : "装着中 · 外す") : owned ? (item.category === "room" ? "この部屋を使う" : "身につける") : `購入 · ${item.price} pt`}
                </button>
              </article>;
            })}</div>
            <div className="reward-history"><div className="reward-history-heading"><b>ポイントの記録</b><small>最近の5件</small></div>{state.pet.transactions.length ? <ul>{state.pet.transactions.slice(0, 5).map((transaction) => <li key={transaction.id}><span className={`reward-kind is-${transaction.kind}`}>{transaction.kind === "study" ? "学習" : transaction.kind === "purchase" ? "購入" : "引継"}</span><span>{transaction.detail}</span><time dateTime={transaction.createdAt}>{new Intl.DateTimeFormat("ja-JP", { month: "numeric", day: "numeric" }).format(new Date(transaction.createdAt))}</time><b className={transaction.amount < 0 ? "is-spent" : ""}>{transaction.amount > 0 ? "+" : ""}{transaction.amount} pt</b></li>)}</ul> : <p>ポイント履歴はありません。</p>}</div>
          </section>
  );
  const draftRoomOption = roomMakeoverOptions.find(option => option.value === roomMakeoverDraft);
  const draftToBuy = draftRoomOption?.price && !state.pet.ownedCosmetics.includes(roomMakeoverDraft) ? draftRoomOption : null;
  const roomMakeoverActions = (
    <div className="room-makeover-actions">
      <button type="button" className="quiet-button" onClick={resetRoomMakeover}
        disabled={cosmeticActionPending || (!roomMakeoverTheme && roomMakeoverDraft === appliedRoomTheme)}>標準に戻す</button>
      <button type="button" className="start-button"
        onClick={() => draftToBuy ? void purchaseOrEquipCosmetic(draftToBuy.value) : applyRoomMakeover(roomMakeoverDraft)}
        disabled={cosmeticActionPending || roomMakeoverDraft === appliedRoomTheme}>
        {cosmeticActionPending ? "保存中…" : draftToBuy ? `購入 · ${draftToBuy.price} pt` : roomMakeoverDraft === appliedRoomTheme ? "使用中" : "このセットを使う"}
      </button>
    </div>
  );
  const roomClockText = clockLabel(manualBreakNow ? manualBreakRemainingSeconds : state.timerMode === "pomodoro" ? timerPhase.remainingSeconds : timerSeconds);
  const liveClock = activeStudySession || manualBreakNow;
  const timerStateLabel = timerSaving ? "更新中" : manualBreakNow ? "休憩中" : state.timerRunning ? (breakNow ? "休憩中" : "計測中") : activeStudySession ? "一時停止中" : "計測前";
  const timerShortcutLabel = `${timerStateLabel} ${roomClockText}。タイマーを開く`;
  const petName = petSpecies.find(pet => pet.value === state.pet.species)?.label ?? "ペット";
  const latestReflection = pendingReflectionLogs[0];
  const reflectionIsNext = !activeStudySession && Boolean(latestReflection);
  const completionPoints = sessionSummary?.log ? getStudyPoints(getRecordedStudySeconds(sessionSummary.log)) : 0;

  return (
    <div ref={talkFrameRef} className={`study-app ${view === "room" ? "is-immersive" : ""} ${view === "records" && recordSection === "talk" ? "is-talk-screen" : ""} ${reduceMotion ? "is-reduced-motion" : ""}`}>
      <aside className="app-sidebar">
        <a className="app-brand" href="#home" onClick={(event) => { event.preventDefault(); changeView("home"); }}>
          <span className="brand-leaves" aria-hidden="true"><i /><i /><i /></span>
          <span><strong>まなびあいの森</strong></span>
        </a>

        <nav className="primary-nav" aria-label="メインメニュー">
          <NavButton active={view === "home"} icon="⌂" label="今日" onClick={() => changeView("home")} />
          <NavButton active={view === "room" || view === "lobby" || view === "complete"} icon="◷" label="自習室" onClick={() => changeView("lobby")} />
          <NavButton active={view === "records"} icon="▤" label="記録" onClick={openRecords} />
          <NavButton active={view === "friends"} icon="♧" label="フレンド" onClick={() => changeView("friends")} />
          <NavButton active={view === "pet"} icon="✳" label="ペット" onClick={() => changeView("pet")} />
        </nav>
      </aside>

      <main className="app-main">
        <header className="app-topbar">
          <div className="breadcrumbs"><span>まなびあいの森</span><i>/</i><b>{view === "room" ? state.roomName : view === "lobby" ? "部屋を選ぶ" : view === "complete" ? "勉強の結果" : view === "home" ? "今日" : view === "pet" ? "ペット" : view === "friends" ? "フレンド" : view === "character" ? "キャラ" : view === "settings" ? "設定" : "記録"}</b></div>
          <div className="topbar-tools"><span>{mounted ? dateLabel(now) : ""}</span>
            <button type="button" className="settings-entry" aria-current={view === "settings" ? "page" : undefined} onClick={() => changeView("settings")}><span aria-hidden="true">⚙</span>設定</button>
          </div>
        </header>

        {timerSyncError && view !== "room" && <div className="room-return-bar" role="status"><span>{timerSyncError}</span><button type="button" className="quiet-button" onClick={() => refreshTimerRef.current?.()}>再確認</button></div>}
        {view !== "room" && view !== "complete" && view !== "home" && canReturnToRoom && <section className="room-return-bar" aria-label="入っていた部屋に戻る"><div><small>{activeStudySession ? timerStateLabel : "入っていた部屋"}</small><strong>{state.roomName}</strong>{activeStudySession && <span>{roomClockText}</span>}</div><button type="button" className="quiet-button" onClick={returnToRoom}>← 部屋に戻る</button></section>}

        {view === "friends" && <section className="content-view friends-view" aria-label="フレンド"><FriendsPanel standalone enabled={Boolean(cloudUserId)} canInvite={Boolean(cloudUserId) && accountPreferences?.sharePresence === true} onEnter={enterFriendRoom} onBeforeEnter={confirmRoomEntry} onBrowseRooms={() => changeView("lobby")} /></section>}

        <section hidden={view !== "settings"} className="content-view settings-page" aria-labelledby="settings-title">
          <div className="page-title-row"><div><h1 id="settings-title" ref={settingsHeadingRef} tabIndex={-1}>設定</h1></div></div>
          <nav className="screen-jump-links" aria-label="設定の項目">
            <a href="#settings-account-title">アカウント・公開範囲</a><a href="#settings-study-title">タイマー</a>
            <a href="#settings-accessibility-title">表示と操作</a><a href="#settings-customization">見た目</a>
          </nav>
          <div className="settings-layout">
            <AccountControl active={view === "settings"} onPreferencesChange={setAccountPreferences} onBeforeSignOut={prepareSignOut} activeRoomId={canReturnToRoom && state.roomKind !== "solo" ? state.roomId : null} />
            {view === "settings" && <div className="settings-preferences">
              <section className="settings-group" aria-labelledby="settings-study-title"><div className="settings-group-heading"><span aria-hidden="true">◷</span><div><h2 id="settings-study-title">勉強の設定</h2></div></div><fieldset className="settings-choice-list"><legend>いつものタイマー</legend><label><input type="radio" name="default-timer-mode" checked={defaultTimerMode === "free"} onChange={() => updateDefaultTimerMode("free")} /><span><b>自由計測</b><small>自分のペースで時間を計ります。</small></span></label><label><input type="radio" name="default-timer-mode" checked={defaultTimerMode === "pomodoro"} onChange={() => updateDefaultTimerMode("pomodoro")} /><span><b>ポモドーロ</b><small>25分の集中と5分の休憩をくり返します。</small></span></label></fieldset></section>
              <section className="settings-group settings-display-group" aria-labelledby="settings-accessibility-title"><div className="settings-group-heading"><span aria-hidden="true">◌</span><div><h2 id="settings-accessibility-title">表示とアクセシビリティ</h2></div></div><label className="settings-toggle-row"><span><b>アニメーションを減らす</b><small>画面やグラフの動きを控えめにします。</small></span><input type="checkbox" checked={reduceMotion} onChange={event => updateReduceMotion(event.target.checked)} /></label><p className="settings-footnote">端末側で「視差効果を減らす」が有効な場合も、対応する動きを自動で抑えます。</p></section>
              <details ref={petSettingsRef} className="settings-group settings-pet-details" id="settings-customization"><summary>ペットと着せ替え</summary>{petSpeciesSettings}{cosmeticShop}</details>
              <details className="settings-group settings-room-details" onToggle={(event) => {
                if (event.currentTarget.open) setRoomMakeoverDraft(appliedRoomTheme);
              }}>
                <summary>部屋の衣替え</summary>
                <div className="room-makeover-panel">
                  <fieldset className="room-makeover-grid">
                    <legend className="sr-only">部屋セット</legend>
                    {roomMakeoverOptions.map(option => <label className={`room-makeover-choice is-${option.value}`} key={option.value}>
                      <input className="sr-only" type="radio" name="room-makeover" value={option.value}
                        checked={roomMakeoverDraft === option.value} onChange={() => setRoomMakeoverDraft(option.value)} />
                      <span className="room-makeover-thumb" aria-hidden="true"><i /><i /><b>{option.icon}</b></span>
                      <span><b>{option.label}</b><small>{option.description}</small>
                        {option.price && <small>{state.pet.ownedCosmetics.includes(option.value) ? "所持" : `${option.price} pt`}</small>}
                      </span>
                    </label>)}
                  </fieldset>
                  <p className="room-makeover-privacy">所持 {state.pet.points} pt · 自分の画面だけに反映</p>
                  {roomMakeoverActions}
                  {canReturnToRoom && <button type="button" className="quiet-button" onClick={() => {
                    setSeatPickerOpen(false);
                    setRoomPanelTab("makeover");
                    setTimerPanelOpen(true);
                    changeView("room");
                  }}>部屋で試す</button>}
                </div>
              </details>
              <details className="settings-group settings-appearance-details"><summary>見た目と履歴</summary><button type="button" className="settings-action-row" onClick={openCharacterMaker}><span>キャラメイク</span><strong aria-hidden="true">→</strong></button><button type="button" className="settings-action-row" disabled={!recentRooms.length} onClick={clearRoomHistory}><span>入室履歴を消す</span><strong aria-hidden="true">×</strong></button></details>
              <details className="settings-group settings-about-group"><summary>使い方</summary><ol className="settings-help-steps"><li>部屋に入り、空席を選ぶ。</li><li>教科を選び、タイマーを開始。</li><li>終了後、ペットに話して記録。</li></ol><LearningHelp /><p className="settings-footnote">視点移動はドラッグ、拡大はピンチで操作します。</p><p className="settings-footnote">部屋では在室状態を共有できます。チャットは着席後に部屋の操作から開けます。音声通話は参加者一覧から参加を選べます。</p></details>
            </div>}
          </div>
        </section>

        {view === "home" && <section className="content-view home-dashboard learning-home" aria-labelledby="home-title">
          <header className="learning-home-header">
            <h1 id="home-title">今日の学習</h1>
            <div className="learning-day-total"><span>今日の勉強</span><strong>{durationLabel(todayStudyTotalMinutes)}</strong><span>{todaySessionCount}回</span></div>
          </header>
          <section className="home-next-action" aria-labelledby="home-next-title">
            <div>
              <h2 id="home-next-title">次の操作</h2>
              {activeStudySession && <p>{state.roomName} · {timerStateLabel} <strong>{roomClockText}</strong></p>}
              {reflectionIsNext && latestReflection && <p>{latestReflection.subject} · {latestReflection.topic} <span>振り返り待ち {pendingReflectionLogs.length}件</span></p>}
            </div>
            <button ref={homeStudyButtonRef} type="button" className="start-button" disabled={!mounted} onClick={() => {
              if (activeStudySession) returnToRoom();
              else if (reflectionIsNext && latestReflection) openReflection(latestReflection.id);
              else { hint.dismiss(); changeView("lobby"); }
            }}>{activeStudySession ? "タイマーに戻る" : reflectionIsNext ? "ふりかえる" : "勉強をはじめる"} <span aria-hidden="true">→</span></button>
            {hint.visible && <FirstVisitHint onDismiss={() => { hint.dismiss(); homeStudyButtonRef.current?.focus({ preventScroll: true }); }}>
              部屋に入ってから、席と教科を選べます。
            </FirstVisitHint>}
          </section>
          <ol className="learning-route" aria-label="今日の学習の流れ">
            {(reflectionIsNext || (!activeStudySession && todaySessionCount > 0)) && <LearningRouteStep icon="◷" title="勉強する" done={todaySessionCount > 0}>
              {reflectionIsNext && <button type="button" className="quiet-button" onClick={() => changeView("lobby")}>新しく勉強する <span aria-hidden="true">→</span></button>}
            </LearningRouteStep>}
            {!reflectionIsNext && <LearningRouteStep icon="↺" title="ふりかえる" done={todayReflectionSaved && !latestReflection}>
              <button type="button" className="quiet-button" onClick={() => openReflection(latestReflection?.id ?? null)}>
                {latestReflection ? `振り返り待ち ${pendingReflectionLogs.length}件` : "ペットに話す"} <span aria-hidden="true">→</span>
              </button>
            </LearningRouteStep>}
            <LearningRouteStep icon="✳" title="成長を見る">
              <div className="learning-route-pet">
                <PetGarden level={state.pet.level} species={state.pet.species} decoration={state.pet.equippedPetCosmetic} mood={streak.snapshot?.petMood} />
                <div><b>レベル {state.pet.level}</b><p>{state.pet.experience} / {xpGoal} XP</p>
                  <progress className="learning-progress" value={Math.min(state.pet.experience, xpGoal)} max={xpGoal} aria-label="ペットの成長" /></div>
              </div>
              <button type="button" className="quiet-button" onClick={() => changeView("pet")}>ペットを見る <span aria-hidden="true">→</span></button>
            </LearningRouteStep>
          </ol>
          {presenceSharingOff && !presenceNoticeDismissed && <PresenceSharingNotice onSettings={openPresenceSettings} onDismiss={() => {
            setPresenceNoticeDismissed(true);
            homeStudyButtonRef.current?.focus();
          }} />}
        </section>}

        {view === "lobby" && <section className="content-view room-lobby" aria-labelledby="lobby-title">
          <div className="page-title-row"><div><h1 id="lobby-title">部屋を選ぶ</h1></div></div>
          <div className="room-type-tabs" role="tablist" aria-label="部屋の種類">
            {roomLobbyTabs.map(({ id, label, detail, icon }) => <button type="button" role="tab" key={id} id={`${id}-room-tab`} aria-controls={`${id}-room-panel`} aria-selected={roomLobbyMode === id} tabIndex={roomLobbyMode === id ? 0 : -1} className={roomLobbyMode === id ? "is-active" : ""} onKeyDown={(event) => handleRoomTabKeyDown(event, id)} onClick={() => setRoomLobbyMode(id)}>
              <span className="room-type-icon" aria-hidden="true">{icon}</span><span><b>{label}</b><small>{detail}</small></span>
            </button>)}
          </div>
          <>
            <div id="public-room-panel" role="tabpanel" aria-labelledby="public-room-tab" hidden={roomLobbyMode !== "public"} tabIndex={0}>
            {presenceSharingOff && <PresenceSharingNotice onSettings={openPresenceSettings} />}
            {!activeStudySession && <button type="button" className="quiet-button room-quick-entry" disabled={!mounted || quickStarting} onClick={() => void startInAvailableRoom()}>{quickStarting ? "空席を確認中…" : "空席のある部屋におまかせで入る"}</button>}
            <details className="capacity-disclosure">
              <summary>部屋の定員 <strong>{selectedCapacity}人</strong></summary>
              <div className="capacity-picker" role="group" aria-label="部屋の定員">{capacityOptions.map((capacity) => <button type="button" key={capacity} aria-pressed={selectedCapacity === capacity} onClick={() => setSelectedCapacity(capacity)}>{capacity}人</button>)}</div>
            </details>
            <div className="room-choice-grid capacity-room-grid">
              {publicRoomOptions[selectedCapacity].map((room) => <article className="room-choice-card" key={room.id}>
                <div className="room-choice-art" style={{ backgroundImage: `url(/room-previews/${room.theme}-${room.capacity}.webp)` }} aria-hidden="true" />
                <h3>{room.name}</h3><p>{room.note}</p>
                <span className="room-card-capacity">定員 {room.capacity}人</span>
                <button className="start-button" aria-label={`${room.name}に入る`} disabled={quickStarting} onClick={() => enterPublicRoom(room)}>この部屋に入る <b aria-hidden="true">→</b></button>
              </article>)}
            </div>
            </div>
          </><div id="invite-room-panel" role="tabpanel" aria-labelledby="invite-room-tab" hidden={roomLobbyMode !== "invite"} tabIndex={0} className="invite-room-section">{roomLobbyMode === "invite" && <FriendsPanel roomPicker enabled={Boolean(cloudUserId)} canInvite={Boolean(cloudUserId) && accountPreferences?.sharePresence === true} onEnter={enterFriendRoom} onBeforeEnter={confirmRoomEntry} />}<InviteRoomPanel onOpenSettings={openPresenceSettings} seats={["席 A1", "席 A2", "席 B1", "席 B2"]} enabled={isSupabaseConfigured() && Boolean(cloudUserId) && accountPreferences?.sharePresence === true} onEnter={enterFriendRoom} onBeforeEnter={confirmRoomEntry} /></div>
          <div id="solo-room-panel" role="tabpanel" aria-labelledby="solo-room-tab" hidden={roomLobbyMode !== "solo"} tabIndex={0} className="solo-room-panel">
            <article className="room-choice-card solo-room-card solo-room-choice">
              <div className="room-choice-art" aria-hidden="true" />
              <h2>ひとりの集中室</h2><p>在室状態はほかの人に表示されません。</p>
              <span className="lobby-capacity-label">自分だけ・1席</span>
              <button className="start-button" onClick={() => enterSoloRoom()}>ひとりの集中室へ <b aria-hidden="true">→</b></button>
            </article>
          </div>
          <div id="recent-room-panel" role="tabpanel" aria-labelledby="recent-room-tab" hidden={roomLobbyMode !== "recent"} tabIndex={0} className="recent-rooms">{renderRecentRooms()}</div>
        </section>}

        {view === "complete" && sessionSummary && <section className="content-view study-completion" aria-labelledby="study-completion-title">
          <h1 id="study-completion-title" ref={summaryHeadingRef} tabIndex={-1}>勉強を終えました</h1>
          <div className="completion-card">
            <p className="completion-subject">{sessionSummary.subject}{sessionSummary.topic && <> · {sessionSummary.topic}</>}</p>
            {sessionSummary.log ? <>
              <p><strong className="completion-duration">{studyDurationLabel(sessionSummary.log)}</strong></p>
              <p className="completion-saved"><span aria-hidden="true">✓</span> 学習時間を記録しました{completionPoints > 0 && <> · +{completionPoints}ポイント</>}</p>
            </> : <p>1分未満のため、時間の記録はありません。学んだことは振り返りに残せます。</p>}
          </div>
          <div className="completion-actions">
            <button type="button" className="start-button" onClick={() => openReflection(sessionSummary.log?.id ?? null)}>ペットに話す <span aria-hidden="true">→</span></button>
            <button type="button" className="quiet-button" onClick={() => changeView("home")}>今日に戻る</button>
          </div>
        </section>}

        {view === "room" && <section className="immersive-room" aria-label={state.roomName}>
          <div className="immersive-room-top"><button type="button" className="room-exit-button" onClick={leaveRoom} aria-label="部屋を出る">← <span>部屋一覧</span></button>{state.roomKind === "solo" ? <div className="room-status"><i />ひとりの集中室</div> : presenceSharingOff ? <div className="room-status">在室非公開 · 個人学習</div> : <details className="room-members-menu" onToggle={(event) => { if (event.currentTarget.open) window.dispatchEvent(new Event("room-presence-refresh")); }}><summary className="room-status room-members-trigger">参加者 {roomCount} / {state.capacity}人 <span aria-hidden="true">▾</span></summary><div className="room-members-popover"><b>部屋のみんな · 今日の勉強時間</b>{otherRoomMembers.length ? <ul>{otherRoomMembers.map((member) => <li key={member.user_id}><div><button type="button" className="quiet-button room-profile-trigger" onClick={() => setRoomProfileId(member.user_id)}>{member.nickname}のプロフィール</button><small>{member.seat_id}</small></div><p>{member.is_studying ? "勉強中" : "在室中"}</p><span>{member.today_study_minutes === null ? "今日の勉強時間は非公開" : `今日 ${durationLabel(member.today_study_minutes)}`}</span></li>)}</ul> : <p className="room-members-empty">{cloudReady && !roomOwnUserId ? "着席すると、同じ部屋の参加者を確認できます。" : "ほかの参加者はいません。"}</p>}{roomPresenceError && <p role="status">{roomPresenceError}</p>}{state.roomKind === "invite" && roomOwnUserId && state.roomId && <RoomVoice key={state.roomId} roomId={state.roomId} />}</div></details>}</div>
          {roomProfile && state.roomId && <RoomMemberProfile key={roomProfile.user_id} member={roomProfile} roomId={state.roomId} allowFriendRequest={state.roomKind === "invite"} onClose={() => setRoomProfileId(null)} />}
          <div className="immersive-room-scene"><RoomSceneBoundary><RoomScene reduceMotion={reduceMotion} seats={seatOptions} selectedSeat={seatChosen ? state.seat : null} busySeats={busySeats} members={otherRoomMembers} onOpenMember={setRoomProfileId} ownAppearance={state.pet.avatarAppearance} ownAvatarCosmetic={state.pet.equippedAvatarCosmetic} pets={roomPets} theme={timerPanelOpen && roomPanelTab === "makeover" ? roomMakeoverDraft : appliedRoomTheme} onSelectSeat={selectRoomSeat} /></RoomSceneBoundary></div>
          {roomSeatPromptVisible && <div className="room-seat-prompt">
            {hint.visible && <FirstVisitHint onDismiss={() => { hint.dismiss(); openSeatPickerRef.current?.focus({ preventScroll: true }); }}>
              空席を選ぶと、タイマーが開きます。
            </FirstVisitHint>}
            <button type="button" ref={openSeatPickerRef} aria-controls="room-seat-picker" onClick={() => setSeatPickerOpen(true)}>席を一覧から選ぶ</button>
          </div>}
          <section className="room-seat-picker" id="room-seat-picker" aria-label="席を選ぶ" hidden={!seatPickerOpen}><div className="room-seat-picker-heading"><strong>座る席を選んでね</strong><span>{busySeats.length}席 使用中</span><button type="button" ref={closeSeatPickerRef} className="quiet-button room-seat-picker-close" onClick={closeSeatPicker}>閉じる</button></div><div className="room-seat-picker-list">{seatOptions.map((seat) => { const occupied = busySeats.includes(seat); const selected = seatChosen && state.seat === seat; return <button type="button" key={seat} disabled={occupied} aria-pressed={selected} aria-label={occupied ? `${seat}、使用中` : `${seat}を選ぶ`} onClick={() => selectRoomSeat(seat)}><span>{seat}</span><small>{selected ? "自分の席" : occupied ? "使用中" : "空席"}</small></button>; })}</div></section>
          {seatChosen && !timerPanelOpen && !seatPickerOpen && !liveClock && <div className="room-selected-seat" role="status">選んだ席 · {state.seat}</div>}
          {liveClock && !timerPanelOpen && <button type="button" className="room-live-timer" onClick={showRoomTimer} aria-label={timerShortcutLabel}>
            <span className="timer-phase-label">{timerStateLabel}</span>{roomClockText}
          </button>}
          {timerPanelOpen && <section className={`room-bottom-sheet${roomPanelTab === "chat" ? " room-chat-sheet" : roomPanelTab === "makeover" ? " room-makeover-sheet" : ""}`}
            aria-labelledby="room-sheet-title">
            <div className="room-sheet-heading">
              <h2 id="room-sheet-title">{roomPanelTab === "chat" ? "部屋のチャット" : roomPanelTab === "settings" ? "タイマー" : "部屋の衣替え"}</h2>
              {liveClock && roomPanelTab !== "settings" && <button type="button" className="room-sheet-timer" onClick={showRoomTimer} aria-label={timerShortcutLabel}>
                <span>{timerStateLabel}</span>{roomClockText}
              </button>}
              <button type="button" onClick={closeRoomPanel} aria-label="パネルを閉じる">×</button>
            </div>
            {roomPanelTab === "chat" ? (state.roomKind === "invite" && state.roomId && roomOwnUserId && sharedRoomRef.current === state.roomId ? <RoomChat key={state.roomId + roomOwnUserId} roomId={state.roomId} userId={roomOwnUserId} /> : <p className="room-sheet-note">チャットを使うには、在室共有をオンにして着席してください。</p>) : roomPanelTab === "settings" ? seatChosen ? <>
              {hint.visible && <FirstVisitHint onDismiss={() => { hint.dismiss(); startTimerButtonRef.current?.focus({ preventScroll: true }); }}>
                タイマーで「勉強をはじめる」を押すと、計測が始まります。
              </FirstVisitHint>}
              <button type="button" ref={changeSeatRef} className="quiet-button room-change-seat" onClick={() => { setTimerPanelOpen(false); setSeatPickerOpen(true); }}>席を選び直す</button>
              {timerSyncError && <div className="room-sheet-note" role="status"><span>{timerSyncError}</span> <button type="button" className="quiet-button" onClick={() => refreshTimerRef.current?.()}>再確認</button></div>}
              {activeStudySession ? (
                <p className="room-timer-summary">{state.subject}{state.topic && ` · ${state.topic}`} · {state.timerMode === "free" ? "自由計測" : "ポモドーロ"}</p>
              ) : <>
                <div className="room-session-fields">
                  <label><span>教科</span><select value={state.subject} onChange={(event) => setState((current) => ({ ...current, subject: event.target.value as Subject }))} disabled={timerSaving}>{subjects.map((subject) => <option key={subject}>{subject}</option>)}</select></label>
                  <label><span>学習内容</span><input value={state.topic} maxLength={32} onChange={(event) => setState((current) => ({ ...current, topic: event.target.value }))} disabled={timerSaving} /></label>
                </div>
                <div className="timer-switch" role="group" aria-label="計測方法">
                  <button type="button" className={state.timerMode === "free" ? "active" : ""} aria-pressed={state.timerMode === "free"} onClick={() => selectTimerMode("free")} disabled={timerSaving}>自由計測</button>
                  <button type="button" className={state.timerMode === "pomodoro" ? "active" : ""} aria-pressed={state.timerMode === "pomodoro"} onClick={() => selectTimerMode("pomodoro")} disabled={timerSaving}>ポモドーロ</button>
                </div>
              </>}
              <div className="room-timer-settings">
                <p className="room-timer-state" role="status">{timerStateLabel}{timerStateLabel === "一時停止中" && breakNow ? " · 休憩" : ""}</p>
                {timerFinishFailed && <p className="room-finish-error" role="alert">終了を確認できませんでした。タイマーの状態を確認して、もう一度お試しください。</p>}
                <div className="timer-clock" aria-live="off">{roomClockText}</div>
                {(state.timerMode === "pomodoro" || manualBreakNow) && <div className={`pomodoro-progress ${breakNow || manualBreakNow ? "is-break" : ""}`}
                  role="progressbar" aria-label={breakNow || manualBreakNow ? "5分休憩の進み具合" : "25分集中の進み具合"} aria-valuemin={0}
                  aria-valuemax={manualBreakNow ? FREE_BREAK_SECONDS : timerPhase.durationSeconds}
                  aria-valuenow={manualBreakNow ? Math.min(FREE_BREAK_SECONDS, manualBreakElapsedSeconds) : timerPhase.elapsedSeconds}>
                  <span style={{ width: `${manualBreakNow ? Math.min(100, manualBreakElapsedSeconds / FREE_BREAK_SECONDS * 100) : progressPercent}%` }} />
                </div>}
                {manualBreakNow ? <p>休憩時間は勉強時間に含みません。</p> : state.timerMode === "pomodoro" && !activeStudySession ? <p>集中25分・休憩5分</p> : null}
                <div className="room-timer-actions">
                  {manualBreakNow ? (
                    <button type="button" className="start-button" disabled={timerSaving} onClick={finishFreeBreak}>{manualBreakRemainingSeconds === 0 ? "勉強へ戻る" : "休憩を終える"}</button>
                  ) : state.timerRunning ? (
                    <button type="button" className="quiet-button" disabled={timerSaving} onClick={pauseStudyTimer}>一時停止</button>
                  ) : (
                    <button type="button" ref={startTimerButtonRef} className="start-button" disabled={timerSaving || !mounted || (isSupabaseConfigured() && !cloudUserId)} onClick={startStudyTimer}>
                      <span aria-hidden="true">▶</span>{activeStudySession ? (breakNow ? "休憩を再開" : "勉強を再開") : "勉強をはじめる"}
                    </button>
                  )}
                  {!manualBreakNow && state.timerRunning && state.timerMode === "free" && timerSeconds >= 60 && <button type="button" className="quiet-button" disabled={timerSaving} onClick={startFreeBreak}>5分休憩</button>}
                  {(activeStudySession || manualBreakNow) && <button type="button" className="quiet-button" disabled={timerSaving} onClick={() => void finishSession(true)}>終了して記録</button>}
                </div>
              </div>
            </> : <p className="room-sheet-note">空席を選ぶとタイマーが開きます。</p> : <div className="room-makeover-panel">
              <label className="room-makeover-select">
                <span>部屋セット</span>
                <select ref={roomMakeoverSelectRef} value={roomMakeoverDraft} onChange={event => setRoomMakeoverDraft(event.target.value as RoomTheme)}>
                  {roomMakeoverOptions.map(option => <option key={option.value} value={option.value}>
                    {option.label}{option.price ? state.pet.ownedCosmetics.includes(option.value) ? " · 所持" : ` · ${option.price} pt` : ""}
                  </option>)}
                </select>
              </label>
              <p className="room-makeover-privacy">所持 {state.pet.points} pt · 自分の画面だけに反映</p>
              {roomMakeoverActions}
            </div>}
          </section>}
          <nav className="room-bottom-tabs" aria-label="部屋の操作">
            <button type="button" aria-pressed={timerPanelOpen && roomPanelTab === "settings" && seatChosen}
              onClick={showRoomTimer} disabled={!seatChosen}><span aria-hidden="true">◷</span><b>タイマー</b></button>
            <button type="button" ref={roomMakeoverButtonRef} aria-pressed={timerPanelOpen && roomPanelTab === "makeover"}
              onClick={openRoomMakeover}><span aria-hidden="true">⌂</span><b>衣替え</b></button>
            {state.roomKind === "invite" && isSupabaseConfigured() && <button type="button" aria-pressed={timerPanelOpen && roomPanelTab === "chat"}
              onClick={() => { setRoomPanelTab("chat"); setSeatPickerOpen(false); setTimerPanelOpen(true); }}><span aria-hidden="true">▤</span><b>チャット</b></button>}
            <button type="button" onClick={() => changeView("settings")}><span aria-hidden="true">⚙</span><b>設定</b></button>
          </nav>
        </section>}

        {view === "pet" && <section className="content-view pet-page" aria-labelledby="pet-title">
          <div className="page-title-row pet-heading"><h1 id="pet-title">ペット</h1></div>
          <section className="pet-card pet-growth-overview" aria-labelledby="pet-growth-title">
            <div className="pet-growth-stage"><PetGarden level={state.pet.level} species={state.pet.species} decoration={state.pet.equippedPetCosmetic} mood={streak.snapshot?.petMood} /></div>
            <div className="pet-growth-content">
              <h2 id="pet-growth-title">{petName}の成長</h2>
              <p className="pet-growth-level"><strong>レベル {state.pet.level}</strong><span>{levelName}</span></p>
              <div className="pet-growth-track"><label htmlFor="pet-growth-xp">成長までの経験値</label><span>{state.pet.experience} / {xpGoal} XP</span></div>
              <progress id="pet-growth-xp" className="learning-progress" value={Math.min(state.pet.experience, xpGoal)} max={xpGoal} />
              <p className="pet-growth-next">あと {Math.max(0, xpGoal - state.pet.experience)} XPで成長</p>
              <div className="pet-growth-actions">
                <button type="button" className="start-button" onClick={() => openReflection(pendingReflectionLogs[0]?.id ?? null)}>学んだことを話す</button>
                <button type="button" className="quiet-button" onClick={openPetSettings}>着せ替え</button>
              </div>
            </div>
          </section>
          <PetNutrition logs={state.logs} />

        </section>}

        {view === "character" && <section className="content-view character-maker" aria-labelledby="character-title">
          <div className="page-title-row"><div><h1 id="character-title">キャラメイク</h1></div></div>
          <div className="character-maker-grid">
            <section className="avatar-preview-card" aria-label="アバターのプレビュー">
              <div className="subcard-heading"><div><h2>プレビュー</h2></div><span className={`avatar-save-state ${avatarDraftChanged ? "is-editing" : ""}`} role="status">{avatarDraftChanged ? "編集中" : "保存済み"}</span></div>
              <div className="avatar-preview-stage">
                <RoomSceneBoundary fallback={<p className="shared-avatar-fallback" role="status">3Dプレビューを表示できません。見た目の選択と保存は使えます。</p>}>
                  <AvatarPreview appearance={avatarDraft} accessory={state.pet.equippedAvatarCosmetic} />
                </RoomSceneBoundary>
              </div>
              <div className="avatar-preview-summary"><span>髪型 <b>{avatarHairStyles.find((style) => style.value === avatarDraft.hairStyle)?.label}</b></span><span>服 <i style={{ backgroundColor: avatarDraft.shirtColor }} /><b>{avatarShirtColors.find((color) => color.value === avatarDraft.shirtColor)?.label}</b></span></div></section>
            <section className="appearance-controls" aria-label="キャラクターの見た目を設定">
              <nav className="character-category-nav" aria-label="編集する項目">
                {([
                  ["overall", "全体"],
                  ["hair", "髪"],
                  ["face", "顔"],
                  ["style", "服・小物"],
                ] as const).map(([category, label]) => <button key={category} type="button" aria-pressed={avatarCategory === category} className={avatarCategory === category ? "is-current" : ""} onClick={() => setAvatarCategory(category)}>{label}</button>)}
              </nav>
              <div className="character-category-content" key={avatarCategory}>
                {avatarCategory === "overall" && <>
                  <h2>全体</h2>
                  <AppearancePalette title="肌の色" options={avatarSkinTones} selected={avatarDraft.skinTone} onSelect={(value) => setAvatarDraft((current) => ({ ...current, skinTone: value }))} />
                  <AppearanceChoices title="輪郭" options={avatarFaceShapes} selected={avatarDraft.faceShape} onSelect={(value) => setAvatarDraft((current) => ({ ...current, faceShape: value }))} />
                </>}
                {avatarCategory === "hair" && <>
                  <h2>髪</h2>
                  <AppearanceChoices title="髪型" options={avatarHairStyles} selected={avatarDraft.hairStyle} onSelect={(value) => setAvatarDraft((current) => ({ ...current, hairStyle: value }))} />
                  <AppearanceChoices title="前髪" options={avatarFringeStyles} selected={avatarDraft.fringeStyle} onSelect={(value) => setAvatarDraft((current) => ({ ...current, fringeStyle: value }))} />
                  <AppearancePalette title="髪の色" options={avatarHairColors} selected={avatarDraft.hairColor} onSelect={(value) => setAvatarDraft((current) => ({ ...current, hairColor: value }))} />
                </>}
                {avatarCategory === "face" && <>
                  <h2>顔</h2>
                  <AppearanceChoices title="目" options={avatarEyeStyles} selected={avatarDraft.eyeStyle} onSelect={(value) => setAvatarDraft((current) => ({ ...current, eyeStyle: value }))} />
                  <AppearanceChoices title="眉" options={avatarBrowStyles} selected={avatarDraft.browStyle} onSelect={(value) => setAvatarDraft((current) => ({ ...current, browStyle: value }))} />
                  <AppearanceChoices title="口" options={avatarMouthStyles} selected={avatarDraft.mouthStyle} onSelect={(value) => setAvatarDraft((current) => ({ ...current, mouthStyle: value }))} />
                </>}
                {avatarCategory === "style" && <>
                  <h2>服・小物</h2>
                  <AppearanceChoices title="服装" options={avatarOutfitStyles} selected={avatarDraft.outfitStyle} onSelect={(value) => setAvatarDraft((current) => ({ ...current, outfitStyle: value }))} />
                  <AppearancePalette title="服の色" options={avatarShirtColors} selected={avatarDraft.shirtColor} onSelect={(value) => setAvatarDraft((current) => ({ ...current, shirtColor: value }))} />
                  <AppearanceChoices title="アクセサリー" options={avatarAccessoryStyles} selected={avatarDraft.accessoryStyle} onSelect={(value) => setAvatarDraft((current) => ({ ...current, accessoryStyle: value }))} />
                </>}
              </div>
              <div className="appearance-actions"><button type="button" className="start-button" disabled={avatarSavePending || !avatarDraftChanged || (isSupabaseConfigured() && !cloudReady)} onClick={() => void saveAvatarAppearance()}>{avatarSavePending ? "保存中…" : "変更を保存"}</button><button type="button" className="quiet-button" onClick={() => setAvatarDraft(defaultAvatarAppearance)}>初期状態に戻す</button></div>
              <p className="appearance-privacy">保存した見た目は、在室中に同じ部屋の参加者に表示されます。</p>
            </section>
          </div>
        </section>}

        {view === "records" && <section className="content-view records-view" aria-labelledby="records-title">
          <div className="page-title-row"><div><h1 id="records-title">{recordSection === "talk" ? "ふりかえる" : "学習の記録"}</h1></div></div>
          <nav className="record-section-tabs" role="tablist" aria-label="学習の記録と振り返り">
            {recordSections.map(([section, label]) => <button type="button" key={section} id={`record-${section}-tab`} role="tab" aria-selected={recordSection === section} aria-controls={`record-${section}-panel`} tabIndex={recordSection === section ? 0 : -1} onKeyDown={event => handleRecordTabKeyDown(event, section)} onClick={() => setRecordSection(section)}>{label}{section === "talk" && pendingReflectionLogs.length > 0 && <span className="record-pending-count" aria-label={`${pendingReflectionLogs.length}件のおはなし待ち`}>{pendingReflectionLogs.length}</span>}</button>)}
          </nav>
          <div id="record-talk-panel" className="record-section-panel" role="tabpanel" aria-labelledby="record-talk-tab" hidden={recordSection !== "talk"}>
          {(pendingReflectionLogs.length > 1 || (pendingReflectionLogs.length > 0 && !activeReflectionLog)) && <label className="dialogue-session-picker"><span>振り返る学習</span><select value={activeReflectionLog?.id ?? ""} disabled={reflectionSaving} onChange={event => openReflection(event.target.value || null)}><option value="">学習記録を選ばずに書く</option>{pendingReflectionLogs.map(log => <option key={log.id} value={log.id}>{log.subject} · {log.topic} · {studyDurationLabel(log)}</option>)}</select></label>}

          <section className="reflection-card reflection-notebook" aria-label="ペットとのおはなし">
            <div className="reflection-context">
              {activeReflectionLog ? <b>{reflectionSubject}</b> : <label className="reflection-subject-choice">
                教科<select value={reflectionSubject} disabled={reflectionSaving} onChange={event => setReflectionSubjectChoice(event.target.value as Subject)}>
                  {subjects.map(subject => <option key={subject}>{subject}</option>)}
                </select>
              </label>}
              <small>{reflectionTopic}</small>
            </div>
            {hint.visible && <FirstVisitHint onDismiss={() => {
              hint.dismiss();
              document.getElementById("record-talk-tab")?.focus({ preventScroll: true });
            }}>
              今日わかったことを、自分の言葉でひとつ書いてみましょう。
            </FirstVisitHint>}
            <ReflectionForm key={`${activeReflectionLog?.id ?? "standalone"}:${reflectionSubject}:${reflectionTopic}`}
              pet={state.pet} body={reflection} onBodyChange={body => { if (body.trim()) hint.dismiss(); setReflection(body); }} subject={reflectionSubject} topic={reflectionTopic}
              onSave={saveReflection} nutrition={petNutrition.find(entry => entry.subject === reflectionSubject)?.count} />
          </section>
          </div>
          <div id="record-insights-panel" className="record-section-panel" role="tabpanel" aria-labelledby="record-insights-tab" hidden={recordSection !== "insights"}>
            <section className="weekly-goal-card" aria-labelledby="weekly-goal-title"><div className="weekly-goal-heading"><div><h2 id="weekly-goal-title">今週の目標</h2></div><button type="button" className="quiet-button" aria-expanded={weeklyGoalEditorOpen} disabled={!mounted} onClick={toggleWeeklyGoalEditor}>{weeklyGoalEditorOpen ? "閉じる" : weeklyGoalMinutes ? "目標を変更" : "目標を選ぶ"}</button></div>
            {weeklyGoalMinutes ? <><div className="weekly-goal-summary"><strong>{durationLabel(Math.floor(weekStudySeconds / 60))}</strong><span>/ {durationLabel(weeklyGoalMinutes)} · {minutesUntilWeeklyGoal ? `あと${durationLabel(minutesUntilWeeklyGoal)}` : "目標達成"} · {Math.round(weeklyGoalProgress)}%</span></div><div className="goal-progress-track" role="progressbar" aria-label="週間目標の進み具合" aria-valuemin={0} aria-valuemax={weeklyGoalMinutes} aria-valuenow={Math.min(weeklyGoalMinutes, Math.floor(weekStudySeconds / 60))}><span style={{ width: `${weeklyGoalProgress}%` }} /></div></> : null}
            {weeklyGoalEditorOpen && <div className="weekly-goal-editor"><div className="weekly-goal-presets" role="group" aria-label="週間目標のプリセット">{weeklyGoalOptions.map((minutes) => <button type="button" key={minutes} onClick={() => void saveWeeklyGoal(minutes)}>{durationLabel(minutes)}</button>)}</div><form onSubmit={(event) => { event.preventDefault(); void saveWeeklyGoal(Number(customGoalHours) * 60, true); }}><label htmlFor="custom-weekly-goal">自分で設定（15分単位）</label><div><input id="custom-weekly-goal" type="number" min="0.25" max="168" step="0.25" value={customGoalHours} onChange={(event) => setCustomGoalHours(event.target.value)} /><span>時間 / 週</span><button className="quiet-button" type="submit">保存</button></div></form><button type="button" className="goal-skip-button" onClick={() => void saveWeeklyGoal(null)}>今は設定しない</button></div>}
            </section>
          <StudyStreakCard snapshot={streak.snapshot} today={streak.today} error={streak.error || streakAuthFailed} onRetry={streakAuthFailed ? () => window.location.reload() : streak.refresh} />
          <p className="record-period-note">時間・日数は今週、おはなしの数は累計です。</p>
          <div className="stat-grid"><StatCard label="今週の学習" value={weekMinutes} unit="分" tone="green" symbol="✿" /><StatCard label="学習した日" value={loggedDays} unit="日" tone="peach" symbol="☼" /><StatCard label="おはなし" value={recordedLogs.filter(log => log.saved && !!log.body).length} unit="回" tone="lilac" symbol="✳" /></div>
          <div className="record-grid"><section className="chart-card">
            <div className="subcard-heading"><div><h2>学習のリズム</h2></div><span>今週</span></div>
            <div className="chart-total">{durationLabel(weekMinutes)} <small>の学習を記録</small></div>
            <WeeklyStudyChart days={weekData.map(day => ({ ...day, minutes: Math.floor(day.seconds / 60) }))} today={now} />
            <div className="chart-legend"><i />勉強した時間</div>
          </section>
            <SubjectDistribution logs={state.logs} now={now} /></div>
          <details className="study-badges"><summary>学習時間バッジ · {studyBadgeMilestones.filter((minutes) => totalStudyMinutes >= minutes).length}個達成</summary><div className="study-badge-list">{studyBadgeMilestones.map((minutes) => <span className={totalStudyMinutes >= minutes ? "is-earned" : ""} key={minutes} aria-label={`${durationLabel(minutes)}の学習バッジ${totalStudyMinutes >= minutes ? "達成済み" : "未達成"}`}>✳ {durationLabel(minutes)}</span>)}{nextBadgeMinutes > 60000 && <span>✳ {durationLabel(nextBadgeMinutes)} · 次</span>}</div></details>
          </div>
          <div id="record-history-panel" className="record-section-panel" role="tabpanel" aria-labelledby="record-history-tab" hidden={recordSection !== "history"}>
          {recordSection === "history" && reflectionReceipt && <div className="reflection-receipt">
            <div className="reflection-receipt-pet" aria-hidden="true"><PetPortrait level={reflectionReceipt.level} species={state.pet.species} decoration={state.pet.equippedPetCosmetic} /></div>
            <div><strong ref={receiptHeadingRef} tabIndex={-1}>ふりかえりを保存しました</strong>
              {reflectionReceipt.gainedXp > 0 && <p>ふりかえりで +{reflectionReceipt.gainedXp} XP{reflectionReceipt.grew ? ` · レベル${reflectionReceipt.level}に成長` : ""}</p>}
              {reflectionReceipt.dailyLimitReached && <p>タイマーなしの記録に付く今日のXPは上限に達しました。</p>}
            </div>
            <div className="reflection-receipt-actions">
              <button type="button" className="start-button" onClick={() => { setReflectionReceipt(null); historyHeadingRef.current?.focus(); }}>記録を見る</button>
              <button type="button" className="quiet-button" onClick={() => changeView("home")}>今日に戻る</button>
            </div>
          </div>}
          <section className="history-card">
            <div className="subcard-heading"><div><h2 ref={historyHeadingRef} tabIndex={-1}>学びのノート</h2><span>{recordedLogs.length}件</span></div><button type="button" className="quiet-button records-export-button" onClick={exportRecords}>記録を書き出す　↓</button></div>
            {recordedLogs.length > 0 && <div className="record-filters"><label>記録を検索<input type="search" value={recordQuery} onChange={(event) => setRecordQuery(event.target.value)} placeholder="教科・内容・振り返り" /></label><label>教科<select value={recordSubject} onChange={(event) => setRecordSubject(event.target.value as Subject | "すべて")}><option value="すべて">すべて</option>{["数学", "英語", "理科", "国語", "社会", "その他"].map((subject) => <option key={subject}>{subject}</option>)}</select></label></div>}
            {filteredLogs.length ? <div className="history-list">{filteredLogs.map((log) => <article className="history-entry" key={log.id}>
              <time className="history-date" dateTime={log.createdAt}>{new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", month: "long", day: "numeric", weekday: "short" }).format(new Date(log.createdAt))}</time>
              <div className="history-description">{editingLogId === log.id ? <>
                <b>{log.topic}</b><textarea className="history-edit-input" aria-label="振り返りを編集" value={editingLogBody} disabled={editingSaving} maxLength={700} onChange={(event) => setEditingLogBody(event.target.value)} />
                <div className="history-edit-actions"><button type="button" disabled={editingSaving} onClick={() => void saveLogEdit(log.id)}>{editingSaving ? "保存中…" : "保存"}</button><button type="button" disabled={editingSaving} onClick={() => { setEditingLogId(null); setEditingLogBody(""); }}>キャンセル</button></div>
              </> : <>
                <b>{log.topic}</b><span>{log.subject}{log.body ? ` · ${log.body.slice(0, 72)}${log.body.length > 72 ? "…" : ""}` : log.saved ? " · 学習セッション" : " · 振り返り待ち"}</span>
                {log.body && <details className="history-reflection-detail"><summary>振り返り全文</summary><p>{log.body}</p>{log.reaction && <p>{log.reaction}</p>}{log.question && <><b>まめからの質問</b><p>{log.question}</p></>}{log.answer && <><b>質問へのお返事</b><p>{log.answer}</p></>}{log.feedback && <><b>まめからの返事</b><p>{log.feedback}</p></>}{log.assessment && <ReflectionAssessmentSummary assessment={log.assessment} />}{log.responseSource && <small>{log.responseSource === "openai" ? "OpenAIの返事を含む記録" : "AIを使わない記録"}</small>}</details>}
                {log.saved ? <button type="button" className="edit-log" aria-label="振り返りを編集" onClick={() => { setEditingLogId(log.id); setEditingLogBody(log.body); }}>振り返りを編集</button>
                  : <button type="button" className="quiet-button history-reflect-button" aria-label={`${log.topic}をふりかえる`} disabled={reflectionSaving} onClick={() => openReflection(log.id)}>ふりかえる</button>}
              </>}</div>
              <span className="history-duration">{log.minutes ? studyDurationLabel(log) : "ふりかえり"}</span><button className="delete-log" disabled={editingSaving} onClick={() => removeLog(log.id)} aria-label={`${log.topic}の記録を削除`}>削除</button>
            </article>)}</div> : recordedLogs.length ? <div className="empty-records"><p>条件に合う記録はありません。</p><button onClick={() => { setRecordQuery(""); setRecordSubject("すべて"); }}>検索条件をクリア</button></div> : <div className="empty-records"><span>✿</span><p>まだ学習記録はありません。</p><button onClick={() => canReturnToRoom ? returnToRoom() : changeView("lobby")}>{canReturnToRoom ? "自習室へ戻る" : "自習室を選ぶ"} →</button></div>}
          </section>
          </div>
        </section>}


      </main>

      <nav className="mobile-tabs" aria-label="モバイルナビゲーション"><NavButton active={view === "home"} icon="⌂" label="今日" onClick={() => changeView("home")} /><NavButton active={view === "room" || view === "lobby" || view === "complete"} icon="◷" label="自習室" onClick={() => changeView("lobby")} /><NavButton active={view === "records"} icon="▤" label="記録" onClick={openRecords} /><NavButton active={view === "friends"} icon="♧" label="フレンド" onClick={() => changeView("friends")} /><NavButton active={view === "pet"} icon="✳" label="ペット" onClick={() => changeView("pet")} /></nav>
      {notice && <div className="toast-message" role="status" key={noticeKey}>{notice}</div>}
    </div>
  );
}

function LearningRouteStep({ icon, title, done = false, children }: { icon: string; title: string; done?: boolean; children?: ReactNode }) {
  return <li className="learning-route-step">
    <span className="learning-route-marker" aria-hidden="true">{done ? "✓" : icon}</span>
    <div className="learning-route-panel">
      <div className="learning-route-caption"><h2>{title}</h2>{done && <span>完了済み</span>}</div>
      {children}
    </div>
  </li>;
}

function NavButton({ active, icon, label, onClick }: { active: boolean; icon: string; label: string; onClick: () => void }) {
  return <button className={`nav-item ${active ? "active" : ""}`} onClick={onClick} aria-label={label} title={label} aria-current={active ? "page" : undefined}><span aria-hidden="true">{icon}</span><b>{label}</b></button>;
}

function AppearancePalette({ title, options, selected, onSelect }: { title: string; options: readonly { label: string; value: string }[]; selected: string; onSelect: (value: string) => void }) {
  return <fieldset className="appearance-choice"><legend>{title}</legend><div className="appearance-swatches">{options.map((option) => <button type="button" key={option.value} className={selected === option.value ? "is-selected" : ""} aria-label={option.label} aria-pressed={selected === option.value} title={option.label} onClick={() => onSelect(option.value)}><i style={{ backgroundColor: option.value }} /><span>{option.label}</span></button>)}</div></fieldset>;
}

function AppearanceChoices<T extends string>({ title, options, selected, onSelect }: { title: string; options: readonly { label: string; value: T }[]; selected: T; onSelect: (value: T) => void }) {
  return <fieldset className="appearance-choice"><legend>{title}</legend><div>{options.map((option) => <button key={option.value} type="button" className={selected === option.value ? "is-selected" : ""} aria-pressed={selected === option.value} onClick={() => onSelect(option.value)}>{option.label}</button>)}</div></fieldset>;
}

function Person({ avatar, name, subject, tone }: { avatar: string; name: string; subject: string; tone: string }) {
  return <div className="person-item"><span className={`person-avatar ${tone}`}>{avatar}</span><span><b>{name}</b><small>{subject}</small></span><i /></div>;
}

function FirstVisitHint({ children, onDismiss }: { children: string; onDismiss: () => void }) {
  return <aside className="first-visit-hint" aria-label="初回ヒント">
    <p>{children}</p>
    <button type="button" onClick={onDismiss} aria-label="初回ヒントを閉じる">×</button>
  </aside>;
}

function PresenceSharingNotice({ onSettings, onDismiss }: { onSettings: () => void; onDismiss?: () => void }) {
  return <section className="presence-sharing-notice" aria-label="在室状態の共有">
    <div>
      <h2>在室状態の共有はオフです</h2>
      <p>みんなと勉強したいときは、共有をオンにすると同じ部屋の人に在室や学習中の状態が伝わります。ひとりで勉強するときはオフのままで使えます。</p>
    </div>
    <div className="presence-sharing-notice-actions">
      <button type="button" className="quiet-button" onClick={onSettings}>共有設定を開く</button>
      {onDismiss && <button type="button" className="quiet-button" onClick={onDismiss}>閉じる</button>}
    </div>
  </section>;
}

function PetGarden({ level, species = "sprout", decoration = null, mood }: { level: number; species?: "sprout" | "cloud" | "ember"; decoration?: string | null; mood?: StreakPetMood }) {
  return <div className={`pet-garden pet-display pet-${species}`}><PetPortrait level={level} species={species} decoration={decoration} mood={mood} /></div>;
}
function WeeklyStudyChart({ days, today, showEmpty = false }: {
  days: { date: Date; label: string; minutes: number }[];
  today: Date;
  showEmpty?: boolean;
}) {
  const largestDay = Math.max(0, ...days.map(day => day.minutes));
  const interval = Math.max(30, Math.ceil(largestDay / 90) * 30);
  const scale = interval * 3;
  const summary = days.map(day => `${day.label}曜日 ${day.minutes}分`).join("、");
  return <div className="weekly-chart" role="img" aria-label={`今週の日ごとの学習時間。${summary}`}>
    <div className="chart-grid-lines" aria-hidden="true">
      {[scale, interval * 2, interval, 0].map(tick => <span key={tick}>{tick ? `${tick}分` : "0"}</span>)}
      <i /><i /><i />
    </div>
    <div className="chart-column-list" aria-hidden="true">
      {days.map(day => <div key={day.label} className={`chart-column${day.date.toDateString() === today.toDateString() ? " is-today" : ""}`}
        title={`${day.label}曜日：${day.minutes}分`}>
        <span className="chart-value">{day.minutes ? `${day.minutes}分` : ""}</span>
        <div className="column-track"><i style={{ height: `${day.minutes / scale * 100}%` }} /></div><small>{day.label}</small>
      </div>)}
    </div>
    {showEmpty && !largestDay && <p className="weekly-chart-empty-note">今週の学習記録はありません。</p>}
  </div>;
}

function StatCard({ label, value, unit, tone, symbol }: { label: string; value: number; unit: string; tone: string; symbol: string }) {
  return <article className={`stat-card ${tone}`}><span>{label}</span><strong>{value}<small>{unit}</small></strong><i>{symbol}</i></article>;
}
