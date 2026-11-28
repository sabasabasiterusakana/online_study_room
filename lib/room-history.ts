export type RoomVisit = {
  kind: "open" | "solo" | "invite";
  id: string | null;
  name: string;
  capacity: number;
  visitedAt: number;
};

const MAX_VISITS = 6;
const ROOM_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function roomHistoryKey(userId: string | null) {
  return `manabi-room-history-v1:${userId ?? "local"}`;
}

export function parseRoomHistory(raw: string | null): RoomVisit[] {
  try {
    const data: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(data)) return [];
    const seen = new Set<string>();
    return data.filter((entry): entry is RoomVisit => {
      if (!entry || typeof entry !== "object") return false;
      const { kind, id, name, capacity, visitedAt } = entry;
      if (!["open", "solo", "invite"].includes(kind)
        || (kind === "solo" ? id !== null || capacity !== 1 : typeof id !== "string" || !ROOM_ID.test(id) || ![4, 8, 12, 16, 24].includes(capacity))
        || typeof name !== "string" || !name.trim() || name.length > 80
        || typeof visitedAt !== "number" || !Number.isFinite(visitedAt) || visitedAt <= 0) return false;
      const key = `${kind}:${id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, MAX_VISITS).map(({ kind, id, name, capacity, visitedAt }) => ({ kind, id, name, capacity, visitedAt }));
  } catch {
    return [];
  }
}

export function rememberRoom(visits: RoomVisit[], room: Omit<RoomVisit, "visitedAt">): RoomVisit[] {
  return [{ ...room, visitedAt: Date.now() }, ...visits.filter((visit) => visit.kind !== room.kind || visit.id !== room.id)].slice(0, MAX_VISITS);
}
