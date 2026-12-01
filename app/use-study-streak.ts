"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatTokyoDay, getStreakStartDay, getStudyDays, getStudyStreak, getTokyoDay, getTokyoMidnight, type StudyStreak } from "@manabi/study-core";
import { createClient } from "@/lib/supabase/client";

const demoStartKey = "manabi-study-streak-start-v1";
type CloudResult = { userId: string; snapshot: StudyStreak | null; error: boolean };

export function useStudyStreak(
  userId: string | null,
  demoLogs: Parameters<typeof getStudyDays>[0] | null,
  isHome: boolean,
) {
  const [today, setToday] = useState(() => getTokyoDay(Date.now()));
  const [refreshCount, setRefreshCount] = useState(0);
  const [cloudResult, setCloudResult] = useState<CloudResult | null>(null);
  const [demoStart, setDemoStart] = useState<number | null>(null);
  const demoStartRef = useRef<number | null>(null);
  const refresh = useCallback(() => {
    setToday(getTokyoDay(Date.now()));
    setRefreshCount((count) => count + 1);
  }, []);

  useEffect(() => {
    let timeout: number;
    function scheduleMidnight() {
      const now = Date.now();
      const day = getTokyoDay(now);
      setToday(day);
      timeout = window.setTimeout(scheduleMidnight, getTokyoMidnight(day + 1) - now);
    }
    function onVisibilityChange() {
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(timeout);
      scheduleMidnight();
      refresh();
    }
    scheduleMidnight();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [refresh]);

  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    if (!supabase) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const { data, error } = await supabase.rpc("get_study_streak").abortSignal(controller.signal);
        if (error || !data) throw error ?? new Error("Study streak snapshot missing");
        if (!controller.signal.aborted) setCloudResult({ userId, snapshot: data as StudyStreak, error: false });
      } catch {
        if (!controller.signal.aborted) {
          setCloudResult((current) => ({
            userId, snapshot: current?.userId === userId ? current.snapshot : null, error: true,
          }));
        }
      }
    };
    void load();
    return () => controller.abort();
  }, [userId, today, refreshCount, isHome]);

  const demoDays = useMemo(() => demoLogs && getStudyDays(demoLogs, today), [demoLogs, today]);
  useEffect(() => {
    if (!demoDays || demoStartRef.current !== null) return;
    let start = getStreakStartDay(demoDays, today);
    try {
      const saved = localStorage.getItem(demoStartKey);
      if (saved !== null && /^-?\d+$/.test(saved) && Number.isSafeInteger(Number(saved))) start = Number(saved);
      else localStorage.setItem(demoStartKey, String(start));
    } catch { /* Keep the start for this visit when browser storage is unavailable. */ }
    demoStartRef.current = start;
    setDemoStart(start);
  }, [demoDays, today]);

  const demoSnapshot = useMemo(() => demoDays && demoStart !== null
    ? getStudyStreak(demoDays, demoStart, today)
    : null, [demoDays, demoStart, today]);
  const cloud = cloudResult?.userId === userId ? cloudResult : null;
  return {
    snapshot: userId ? cloud?.snapshot ?? null : demoSnapshot,
    error: cloud?.error ?? false,
    today: formatTokyoDay(today),
    refresh,
  };
}
