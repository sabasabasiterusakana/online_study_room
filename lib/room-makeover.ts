import { studyCosmetics } from "@manabi/study-core";

export type BaseRoomTheme = "garden" | "library" | "evening" | "cafe";

const roomFloorPlans = {
  "room-coast": "cafe", "room-stars": "library", "room-glasshouse": "garden",
  "room-atelier": "evening", "room-tea": "garden",
} as const satisfies Record<string, BaseRoomTheme>;
export type RoomTheme = BaseRoomTheme | keyof typeof roomFloorPlans;

export function getRoomFloorPlan(theme: RoomTheme): BaseRoomTheme {
  return isPurchasedRoomTheme(theme) ? roomFloorPlans[theme] : theme;
}

export function isPurchasedRoomTheme(value: string): value is keyof typeof roomFloorPlans {
  return Object.hasOwn(roomFloorPlans, value);
}

export const roomMakeoverOptions: ReadonlyArray<{
  value: RoomTheme;
  label: string;
  description: string;
  icon: string;
  price?: number;
}> = [
  { value: "garden", label: "家の机", description: "植物とソファのある、やわらかな部屋", icon: "⌂" },
  { value: "library", label: "図書室", description: "本棚と閲覧机の、静かな部屋", icon: "▤" },
  { value: "evening", label: "教室", description: "黒板に向かって集中できる部屋", icon: "▥" },
  { value: "cafe", label: "カフェ", description: "カウンターと小さな机のある部屋", icon: "☕" },
  ...studyCosmetics.flatMap(item => isPurchasedRoomTheme(item.id)
    ? [{ value: item.id, label: item.name, description: item.description, icon: item.icon, price: item.price }] : []),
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
