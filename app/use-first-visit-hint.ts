"use client";

import { useEffect, useRef, useState } from "react";

export type FirstVisitStep = "home" | "room" | "reflection";

export function useFirstVisitHint(scope: string | null, step: FirstVisitStep | null, eligible: boolean) {
  const key = scope && step ? `manabi-first-visit-v1:${scope}:${step}` : null;
  const shown = useRef(new Set<string>());
  const [activeKey, setActiveKey] = useState<string | null>(null);
  useEffect(() => {
    if (activeKey && activeKey !== key) setActiveKey(null);
    if (!key || !eligible || shown.current.has(key)) return;
    shown.current.add(key);
    try {
      if (localStorage.getItem(key) === "seen") return;
      localStorage.setItem(key, "seen");
    } catch { /* Remember the hint in memory when browser storage is unavailable. */ }
    setActiveKey(key);
  }, [activeKey, eligible, key]);

  return {
    visible: Boolean(key && activeKey === key && eligible),
    dismiss: () => setActiveKey(null),
  };
}
