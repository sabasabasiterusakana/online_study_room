export type RoomTheme = "garden" | "library" | "evening" | "cafe";

export const roomMakeoverOptions: ReadonlyArray<{
  value: RoomTheme;
  label: string;
  description: string;
  icon: string;
}> = [
  { value: "garden", label: "家の机", description: "植物とソファのある、やわらかな部屋", icon: "⌂" },
  { value: "library", label: "図書室", description: "本棚と閲覧机の、静かな部屋", icon: "▤" },
  { value: "evening", label: "教室", description: "黒板に向かって集中できる部屋", icon: "▥" },
  { value: "cafe", label: "カフェ", description: "カウンターと小さな机のある部屋", icon: "☕" },
];

export function parseRoomTheme(value: unknown): RoomTheme | null {
  return roomMakeoverOptions.some((option) => option.value === value) ? value as RoomTheme : null;
}

export function getRoomMakeoverStorageKey(userId: string | null) {
  return `manabi-room-makeover-v1:${userId ?? "local"}`;
}

export function readRoomMakeoverTheme(storage: Pick<Storage, "getItem"> | (() => Pick<Storage, "getItem">), key: string): RoomTheme | null {
  try {
    const source = typeof storage === "function" ? storage() : storage;
    return parseRoomTheme(source.getItem(key));
  } catch {
    return null;
  }
}
