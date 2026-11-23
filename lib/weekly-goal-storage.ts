export function parseWeeklyGoal(value: unknown): number | null {
  if (value === null || value === undefined || value === "none" || value === "") return null;
  const minutes = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isInteger(minutes) && minutes >= 15 && minutes <= 10080 && minutes % 15 === 0 ? minutes : null;
}

export function readWeeklyGoal(source: Pick<Storage, "getItem"> | (() => Pick<Storage, "getItem">), key: string): number | null {
  try {
    const storage = typeof source === "function" ? source() : source;
    return parseWeeklyGoal(storage.getItem(key));
  }
  catch { return null; }
}
