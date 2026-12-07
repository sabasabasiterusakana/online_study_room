import { getRoomFloorPlan, type BaseRoomTheme, type RoomTheme } from "./room-makeover";

export type SeatPosition = [number, number, number];
export type SeatStyle = "desk" | "sofa" | "reading-chair" | "library-chair" | "library-armchair" | "library-bench" | "cafe-stool" | "cafe-backless-stool" | "cafe-chair" | "school-chair" | "school-stool";
export type RoomObjectKind = "pod-rug" | "library-table" | "garden-table" | "evening-table" | "cafe-table" | "cafe-counter" | "plant" | "planter" | "wall-feature" | "back-shelf" | "side-shelf" | "floor-lamp" | "side-table" | "book-cart" | "storage-cabinet" | "notebook" | "book-stack" | "open-book" | "mug" | "pencil-cup" | "desk-lamp" | "table-clock" | "small-plant" | "water-bottle" | "tablet" | "paper-stack" | "eraser" | "sticky-notes" | "headphones" | "globe" | "water-dispenser" | "coat-rack" | "umbrella-stand" | "wall-clock" | "notice-board" | "framed-art" | "menu-sign" | "tissue-box" | "napkin-holder" | "low-bookcase" | "rolling-whiteboard" | "recycling-station" | "magazine-rack" | "coffee-station" | "shoe-cubby" | "filing-cabinet" | "mobile-drawer" | "printer" | "paper-shredder" | "room-divider" | "bag-rack" | "plant-stand" | "book-return-bin" | "dictionary-stand" | "reading-screen" | "wall-sconce" | "charging-dock" | "stationery-tray" | "calculator";
export type RoomObject = { id: string; kind: RoomObjectKind; position: SeatPosition; rotation: number; footprint?: [number, number] };
type SeatSpot = readonly [x: number, z: number, rotation: number, style: SeatStyle];
export type RoomLayout = { positions: SeatPosition[]; rotations: number[]; seatStyles: SeatStyle[]; width: number; depth: number; tables: SeatPosition[]; counters: SeatPosition[]; objects: RoomObject[] };

export const LIBRARY_TABLE_SIZE = [2.35, 1.2] as const;
const librarySeats: SeatStyle[] = ["library-chair", "library-armchair", "library-bench"];
const seatStyles: SeatStyle[] = ["desk", "sofa", "reading-chair", ...librarySeats, "cafe-stool", "cafe-backless-stool", "cafe-chair", "school-chair", "school-stool"];

export function getSeatPose(style: SeatStyle) {
  const centered = librarySeats.includes(style) || style === "cafe-chair";
  const height = style === "cafe-stool" || style === "cafe-backless-stool" ? 0.9725 * 0.625
    : style === "sofa" ? 0.4325 : style === "reading-chair" ? 0.48
      : style === "school-stool" ? 0.45 : librarySeats.includes(style) ? 0.43 : 0.4425;
  return { centerZ: centered ? 0 : 0.72, height, avatarY: Math.max(0, height - 0.43) };
}

export function getSeatAvatarPosition(position: SeatPosition, rotation: number, style: SeatStyle): SeatPosition {
  const pose = getSeatPose(style);
  return [position[0] + Math.sin(rotation) * pose.centerZ, position[1] + pose.avatarY, position[2] + Math.cos(rotation) * pose.centerZ];
}

export function getRoomCameraDistance(width: number, depth: number, aspect: number, fov: number) {
  const length = Math.hypot(0.72, 0.88, 1);
  const direction = [0.72 / length, 0.88 / length, 1 / length];
  const horizontal = Math.hypot(direction[0], direction[2]);
  const right = [direction[2] / horizontal, 0, -direction[0] / horizontal];
  const up = [direction[1] * right[2], direction[2] * right[0] - direction[0] * right[2], -direction[1] * right[0]];
  const tanY = Math.tan(fov * Math.PI / 360), tanX = tanY * Math.max(0.1, aspect);
  let distance = 4.5;
  for (const x of [-width / 2, width / 2]) for (const y of [-0.78, 2.2]) for (const z of [-depth / 2, depth / 2]) {
    const along = x * direction[0] + y * direction[1] + z * direction[2];
    distance = Math.max(distance, along + Math.abs(x * right[0] + z * right[2]) / tanX,
      along + Math.abs(x * up[0] + y * up[1] + z * up[2]) / tanY);
  }
  return distance * 1.1;
}

export function isRoomLayoutSnapshot(value: unknown, count: number): value is RoomLayout {
  if (!value || typeof value !== "object") return false;
  const layout = value as RoomLayout;
  const vector = (v: unknown): v is SeatPosition => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 60);
  const points = (v: unknown): v is SeatPosition[] => Array.isArray(v) && v.length <= 100 && v.every(vector);
  return typeof layout.width === "number" && layout.width >= 2 && layout.width <= 60
    && typeof layout.depth === "number" && layout.depth >= 2 && layout.depth <= 60
    && points(layout.positions) && layout.positions.length === count
    && Array.isArray(layout.rotations) && layout.rotations.length === count && layout.rotations.every((n) => typeof n === "number" && Number.isFinite(n))
    && Array.isArray(layout.seatStyles) && layout.seatStyles.length === count && layout.seatStyles.every((s) => seatStyles.includes(s))
    && points(layout.tables) && points(layout.counters)
    && Array.isArray(layout.objects) && layout.objects.length <= 300 && new Set(layout.objects.map((o) => o?.id)).size === layout.objects.length
    && layout.objects.every((o) => o && typeof o.id === "string" && o.id.length > 0 && o.id.length <= 100
      && typeof o.kind === "string" && o.kind.length > 0 && vector(o.position) && typeof o.rotation === "number" && Number.isFinite(o.rotation)
      && (o.footprint === undefined || Array.isArray(o.footprint) && o.footprint.length === 2 && o.footprint.every((n) => typeof n === "number" && n > 0 && n <= 60)));
}

// Seat furniture faces local -Z; its back and the standing avatar position sit toward +Z.
const spot = (x: number, z: number, rotation: number, style: SeatStyle): SeatSpot => [x, z, rotation, style];
function makeRoomLayout(width: number, depth: number, spots: SeatSpot[], tables: SeatPosition[] = [], counters: SeatPosition[] = []): RoomLayout {
  return {
    positions: spots.map(([x, z]) => [x, 0, z]),
    rotations: spots.map(([, , rotation]) => rotation),
    seatStyles: spots.map(([, , , style]) => style),
    width, depth, tables, counters, objects: [],
  };
}

export function getRoomObjectRadius(kind: RoomObjectKind) {
  const radii: Partial<Record<RoomObjectKind, number>> = {
    plant: 0.42, planter: 0.58, "floor-lamp": 0.36, "side-table": 0.5, "book-cart": 0.55, "storage-cabinet": 0.62,
    "water-dispenser": 0.42, "coat-rack": 0.4, "umbrella-stand": 0.36, "low-bookcase": 0.78, "rolling-whiteboard": 0.62,
    "recycling-station": 0.58, "magazine-rack": 0.5, "coffee-station": 0.72, "shoe-cubby": 0.58, "filing-cabinet": 0.52,
    "mobile-drawer": 0.42, printer: 0.34, "paper-shredder": 0.32, "room-divider": 0.78, "bag-rack": 0.5, "plant-stand": 0.45,
    "book-return-bin": 0.48, "dictionary-stand": 0.46, "reading-screen": 0.6, "wall-sconce": 0.16, "charging-dock": 0.2,
    "stationery-tray": 0.25, calculator: 0.2, "library-table": 1.2, "garden-table": 0.72, "evening-table": 1.16,
    "cafe-table": 0.68, "cafe-counter": 1.55, "back-shelf": 0.4, "side-shelf": 0.4,
  };
  return radii[kind] ?? 0.32;
}

export function isFloorObject(object: RoomObject) {
  return object.kind !== "pod-rug" && object.kind !== "wall-feature" && object.position[1] <= 0.22;
}

function clearsSeatFootprints(x: number, z: number, radius: number, layout: RoomLayout) {
  return layout.positions.every((position, index) => {
    const avatar = getSeatAvatarPosition(position, layout.rotations[index], layout.seatStyles[index]);
    const clearance = radius + (layout.seatStyles[index] === "sofa" ? 1 : 0.8);
    return Math.hypot(position[0] - x, position[2] - z) >= clearance
      && Math.hypot(avatar[0] - x, avatar[2] - z) >= clearance;
  });
}

/** Cached details may retain their positions; authored geometry and room bounds always win. */
export function reconcileRoomLayout(base: RoomLayout, cached: RoomLayout): RoomLayout {
  const fixed = (object: RoomObject) => object.id.startsWith("table-") || object.id.startsWith("counter-") || object.kind === "back-shelf" || object.kind === "side-shelf" || !isFloorObject(object);
  const objects = base.objects.filter(fixed);
  const paths = getSeatWalkPaths(base);
  for (const original of base.objects.filter((object) => !fixed(object))) {
    const candidate = cached.objects.find((object) => object.id === original.id && object.kind === original.kind) ?? original;
    const radius = getRoomObjectRadius(original.kind);
    const canPlace = (x: number, z: number) => Math.abs(x) <= base.width / 2 - radius - 0.12
      && Math.abs(z) <= base.depth / 2 - radius - 0.12
      && !blocksSeatWalkPath(x, z, original.kind, base, paths)
      && clearsSeatFootprints(x, z, radius, base)
      && objects.every((other) => !isFloorObject(other) || Math.hypot(other.position[0] - x, other.position[2] - z) >= radius + getRoomObjectRadius(other.kind) + 0.12);
    const placement = findNearbyClearPosition([candidate.position[0], candidate.position[2]], canPlace)
      ?? findOpenRoomPosition(base.width, base.depth, canPlace);
    if (placement) objects.push({ ...original, position: [placement[0], original.position[1], placement[1]] });
  }
  return { ...base, objects };
}

export function findNearbyClearPosition(origin: [number, number], canPlace: (x: number, z: number) => boolean, maxDistance = 2.1): [number, number] | null {
  if (canPlace(origin[0], origin[1])) return origin;
  const step = 0.4;
  for (let distance = step; distance <= maxDistance; distance += step) {
    const steps = Math.max(8, Math.ceil((Math.PI * 2 * distance) / step));
    for (let index = 0; index < steps; index += 1) {
      const angle = (index / steps) * Math.PI * 2;
      const x = origin[0] + Math.cos(angle) * distance;
      const z = origin[1] + Math.sin(angle) * distance;
      if (canPlace(x, z)) return [x, z];
    }
  }
  return null;
}

export function findOpenRoomPosition(width: number, depth: number, canPlace: (x: number, z: number) => boolean): [number, number] | null {
  const margin = 0.65;
  const step = 0.5;
  const left = -width / 2 + margin;
  const right = width / 2 - margin;
  const back = -depth / 2 + margin;
  const front = depth / 2 - margin;
  for (let z = back; z <= front; z += step) {
    if (canPlace(left, z)) return [left, z];
    if (canPlace(right, z)) return [right, z];
  }
  for (let x = left + step; x < right; x += step) {
    if (canPlace(x, back)) return [x, back];
    if (canPlace(x, front)) return [x, front];
  }
  for (let z = back + step; z < front; z += step) {
    for (let x = left + step; x < right; x += step) {
      if (canPlace(x, z)) return [x, z];
    }
  }
  return null;
}

export function getSeatWalkPaths(layout: Pick<RoomLayout, "positions" | "rotations" | "seatStyles" | "width" | "depth">) {
  const paths: Array<[[number, number], [number, number]]> = [
    [[0, -layout.depth / 2], [0, layout.depth / 2]],
    [[-layout.width / 2, 0], [layout.width / 2, 0]],
  ];
  layout.positions.forEach(([x, , z], index) => {
    const rotation = layout.rotations[index] ?? 0;
    const style = layout.seatStyles[index];
    const exitDistance = style === "library-chair" || style === "library-armchair" || style === "library-bench" ? 0.95 : 1.55;
    const exit: [number, number] = [x + Math.sin(rotation) * exitDistance, z + Math.cos(rotation) * exitDistance];
    const junction: [number, number] = Math.abs(exit[0]) < Math.abs(exit[1]) ? [0, exit[1]] : [exit[0], 0];
    paths.push([exit, junction]);
  });
  return paths;
}

function distanceToWalkPath(x: number, z: number, path: [[number, number], [number, number]]) {
  const [[ax, az], [bx, bz]] = path;
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSquared = dx * dx + dz * dz;
  const amount = lengthSquared ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSquared)) : 0;
  return Math.hypot(x - (ax + amount * dx), z - (az + amount * dz));
}

export function blocksSeatWalkPath(x: number, z: number, kind: RoomObjectKind, layout: Pick<RoomLayout, "positions" | "rotations" | "seatStyles" | "width" | "depth">, paths = getSeatWalkPaths(layout)) {
  const clearance = getRoomObjectRadius(kind) + 0.42;
  return paths.some((path) => distanceToWalkPath(x, z, path) < clearance);
}

// Each public room has its own hand-placed seat plan. Positions are authored per seat,
// rather than copied from a repeating four-seat module.
const roomLayouts: Record<string, RoomLayout> = {
  "garden-4": makeRoomLayout(6.6, 4.8, [
    spot(-1.75, -0.82, 0, "desk"), spot(-0.45, -0.82, 0, "desk"),
    spot(1.8, -0.32, Math.PI / 2, "sofa"), spot(2.0, 1.2, 1.0, "reading-chair"),
  ], [[0.95, 0, 0.35]]),
  "library-4": makeRoomLayout(6.6, 5.4, [
    spot(-0.95, -0.92, Math.PI, "library-chair"), spot(0.58, -0.92, Math.PI, "library-armchair"),
    spot(-0.62, 0.92, 0, "sofa"), spot(1.0, 0.92, 0, "library-chair"),
  ], [[0, 0, 0]]),
  "cafe-4": makeRoomLayout(7.6, 6.6, [
    spot(-2.6, -1.28, 0, "cafe-stool"), spot(-1.2, -1.28, 0, "cafe-backless-stool"),
    spot(1.1, 1.35, -Math.PI / 2, "cafe-chair"), spot(2.65, 1.35, Math.PI / 2, "sofa"),
  ], [[1.75, 0, 1.35]], [[-0.5, 0, 0]]),
  "garden-8": makeRoomLayout(10.4, 9.4, [
    // A three-desk workbench, a three-sofa lounge, and a paired reading nook.
    spot(-2.7, -2.8, 0, "desk"), spot(0, -2.8, 0, "desk"), spot(2.7, -2.8, 0, "desk"),
    spot(-2.0, 1.45, 0, "sofa"), spot(0, 1.45, 0, "sofa"), spot(2.0, 1.45, 0, "sofa"),
    spot(-1.1, 3.25, 0, "reading-chair"), spot(1.1, 3.25, 0, "reading-chair"),
  ], [[0, 0, 2.15]]),
  "evening-8": makeRoomLayout(7.6, 8.8, [
    // A compact study table group sits opposite a paired sofa nook and two-chair perch.
    spot(-2.35, -2.5, 0, "school-chair"), spot(-0.8, -2.5, 0, "school-chair"),
    spot(0.8, -2.5, 0, "school-chair"), spot(2.35, -2.5, 0, "school-chair"),
    spot(-2.0, 1.0, 0, "sofa"), spot(-0.25, 1.0, 0, "sofa"),
    spot(1.1, 2.85, 0, "school-chair"), spot(2.65, 2.85, 0, "school-chair"),
  ]),
  "cafe-8": makeRoomLayout(9.2, 8.6, [
    spot(-2.1, -1.55, 0, "cafe-stool"), spot(-0.7, -1.55, 0, "cafe-backless-stool"),
    spot(0.7, -1.55, 0, "cafe-stool"), spot(2.1, -1.55, 0, "cafe-backless-stool"),
    spot(-1.85, 1.45, -Math.PI / 2, "sofa"), spot(1.85, 1.45, Math.PI / 2, "sofa"),
    spot(-0.72, 2.85, 0, "cafe-chair"), spot(0.72, 2.85, 0, "cafe-chair"),
  ], [[0, 0, 1.45]], [[0, 0, -0.35]]),
  "library-16": makeRoomLayout(11.8, 9.8, [
    // Four distinct four-seat study islands; each island keeps one chair family.
    spot(-3.78, -3.12, Math.PI, "library-chair"), spot(-2.22, -3.12, Math.PI, "library-chair"), spot(-3.78, -1.28, 0, "library-chair"), spot(-2.22, -1.28, 0, "library-chair"),
    spot(2.22, -2.62, Math.PI, "library-armchair"), spot(3.78, -2.62, Math.PI, "library-armchair"), spot(2.22, -0.78, 0, "library-armchair"), spot(3.78, -0.78, 0, "library-armchair"),
    spot(-3.78, 1.38, Math.PI, "library-chair"), spot(-2.22, 1.38, Math.PI, "library-chair"), spot(-3.78, 3.22, 0, "library-chair"), spot(-2.22, 3.22, 0, "library-chair"),
    spot(2.22, 1.18, Math.PI, "library-chair"), spot(3.78, 1.18, Math.PI, "library-chair"), spot(2.22, 3.02, 0, "library-chair"), spot(3.78, 3.02, 0, "library-chair"),
  ], [[-3, 0, -2.2], [3, 0, -1.7], [-3, 0, 2.3], [3, 0, 2.1]]),
  "evening-16": makeRoomLayout(11.8, 14.4, [
    // Two sofa-led end lounges flank two orderly school-chair wings.
    spot(-3.1, -4.6, Math.PI, "sofa"), spot(-1.05, -4.6, Math.PI, "sofa"), spot(1.05, -4.6, Math.PI, "school-chair"), spot(3.1, -4.6, Math.PI, "school-chair"),
    spot(-4.35, -2.3, -Math.PI / 2, "school-chair"), spot(-4.35, -0.7, -Math.PI / 2, "school-chair"), spot(-4.35, 0.9, -Math.PI / 2, "school-chair"), spot(-4.35, 2.5, -Math.PI / 2, "school-chair"),
    spot(4.35, -2.3, Math.PI / 2, "school-chair"), spot(4.35, -0.7, Math.PI / 2, "school-chair"), spot(4.35, 0.9, Math.PI / 2, "school-chair"), spot(4.35, 2.5, Math.PI / 2, "school-chair"),
    spot(-3.1, 4.3, 0, "sofa"), spot(-1.05, 4.3, 0, "sofa"), spot(1.05, 4.3, 0, "school-chair"), spot(3.1, 4.3, 0, "school-chair"),
  ]),
  "cafe-16": makeRoomLayout(14.8, 10.8, [
    spot(-6.0, -2.75, 0, "cafe-stool"), spot(-4.6, -2.75, 0, "cafe-backless-stool"), spot(-3.2, -2.75, 0, "cafe-stool"), spot(-1.8, -2.75, 0, "cafe-backless-stool"),
    spot(1.8, -1.75, 0, "cafe-stool"), spot(3.2, -1.75, 0, "cafe-backless-stool"), spot(4.6, -1.75, 0, "cafe-stool"), spot(6.0, -1.75, 0, "cafe-backless-stool"),
    // A four-sofa lounge faces a separate four-chair communal table.
    spot(-2.55, 0.05, Math.PI, "sofa"), spot(-0.85, 0.05, Math.PI, "sofa"), spot(0.85, 0.05, Math.PI, "sofa"), spot(2.55, 0.05, Math.PI, "sofa"),
    spot(-2.55, 2.65, 0, "cafe-chair"), spot(-0.85, 2.65, 0, "cafe-chair"), spot(0.85, 2.65, 0, "cafe-chair"), spot(2.55, 2.65, 0, "cafe-chair"),
  ], [[0, 0, 1.35]], [[-3.9, 0, -1.55], [3.9, 0, -0.55]]),
  "garden-24": makeRoomLayout(15.4, 19.2, [
    // A large study wing on the left faces a three-group sofa lounge on the right.
    spot(-5.1, -4.25, 0, "desk"), spot(-3.4, -4.25, 0, "desk"), spot(-1.7, -4.25, 0, "desk"), spot(0, -4.25, 0, "desk"),
    spot(-5.1, -2.15, 0, "desk"), spot(-3.4, -2.15, 0, "desk"), spot(-1.7, -2.15, 0, "desk"), spot(0, -2.15, 0, "desk"),
    spot(-5.45, 0.1, -Math.PI / 2, "desk"), spot(-5.45, 1.9, -Math.PI / 2, "desk"), spot(-5.45, 3.7, -Math.PI / 2, "desk"), spot(-5.45, 5.5, -Math.PI / 2, "desk"),
    spot(1.8, -5.6, -Math.PI / 2, "sofa"), spot(5.4, -5.6, Math.PI / 2, "sofa"), spot(3.6, -7.1, Math.PI, "sofa"), spot(3.6, -4.1, 0, "sofa"),
    spot(1.8, 0, -Math.PI / 2, "sofa"), spot(5.4, 0, Math.PI / 2, "sofa"), spot(3.6, -1.5, Math.PI, "sofa"), spot(3.6, 1.5, 0, "sofa"),
    spot(1.8, 5.6, -Math.PI / 2, "sofa"), spot(5.4, 5.6, Math.PI / 2, "sofa"), spot(3.6, 4.1, Math.PI, "sofa"), spot(3.6, 7.1, 0, "sofa"),
  ], [[3.6, 0, -5.6], [3.6, 0, 0], [3.6, 0, 5.6]]),
  "library-24": makeRoomLayout(11.6, 17.6, [
    // Three eight-seat islands: quiet chair rows, a full sofa lounge, then quiet chair rows.
    spot(-3.1, -6.2, Math.PI, "library-chair"), spot(-1.4, -6.2, Math.PI, "library-chair"), spot(0.3, -6.2, Math.PI, "library-chair"), spot(2.0, -6.2, Math.PI, "library-chair"),
    spot(-3.1, -3.8, 0, "library-chair"), spot(-1.4, -3.8, 0, "library-chair"), spot(0.3, -3.8, 0, "library-chair"), spot(2.0, -3.8, 0, "library-chair"),
    spot(-2.2, -1.2, Math.PI, "sofa"), spot(-0.5, -1.2, Math.PI, "sofa"), spot(1.2, -1.2, Math.PI, "sofa"), spot(2.9, -1.2, Math.PI, "sofa"),
    spot(-2.2, 1.2, 0, "sofa"), spot(-0.5, 1.2, 0, "sofa"), spot(1.2, 1.2, 0, "sofa"), spot(2.9, 1.2, 0, "sofa"),
    spot(-2.75, 3.8, Math.PI, "library-chair"), spot(-1.05, 3.8, Math.PI, "library-chair"), spot(0.65, 3.8, Math.PI, "library-chair"), spot(2.35, 3.8, Math.PI, "library-chair"),
    spot(-2.75, 6.2, 0, "library-chair"), spot(-1.05, 6.2, 0, "library-chair"), spot(0.65, 6.2, 0, "library-chair"), spot(2.35, 6.2, 0, "library-chair"),
  ], [[-0.55, 0, -5], [0.35, 0, 0], [-0.2, 0, 5]]),
  "evening-24": makeRoomLayout(10.8, 14.8, [
    // Four group tables form a diagonal commons with a broad central walkway.
    spot(-3.75, -5.45, Math.PI, "school-chair"), spot(-2.8, -5.45, Math.PI, "school-chair"), spot(-1.85, -5.45, Math.PI, "school-stool"),
    spot(-3.75, -2.75, 0, "school-chair"), spot(-2.8, -2.75, 0, "school-chair"), spot(-1.85, -2.75, 0, "school-chair"),
    spot(1.75, -3.35, Math.PI, "school-stool"), spot(2.7, -3.35, Math.PI, "school-chair"), spot(3.65, -3.35, Math.PI, "school-chair"),
    spot(1.75, -0.65, 0, "school-chair"), spot(2.7, -0.65, 0, "school-chair"), spot(3.65, -0.65, 0, "school-stool"),
    spot(-3.35, 0.35, Math.PI, "school-chair"), spot(-2.4, 0.35, Math.PI, "school-stool"), spot(-1.45, 0.35, Math.PI, "school-chair"),
    spot(-3.35, 3.05, 0, "school-chair"), spot(-2.4, 3.05, 0, "school-chair"), spot(-1.45, 3.05, 0, "school-chair"),
    spot(1.55, 2.95, Math.PI, "school-chair"), spot(2.5, 2.95, Math.PI, "school-chair"), spot(3.45, 2.95, Math.PI, "school-stool"),
    spot(1.55, 5.65, 0, "school-chair"), spot(2.5, 5.65, 0, "school-stool"), spot(3.45, 5.65, 0, "school-chair"),
  ], [
    [-2.8, 0, -4.1], [2.7, 0, -2.0], [-2.4, 0, 1.7], [2.5, 0, 4.3],
  ]),
};

type ClusterKind = "desk-pair" | "desk-four" | "classroom-four" | "library-pair" | "library-four" | "armchair-pair" | "armchair-four" | "bench-four" | "school-pair" | "school-four" | "stool-four" | "sofa-pair" | "sofa-four" | "cafe-pair" | "cafe-four" | "counter-pair" | "counter-four";
type ClusterForm = "row" | "facing" | "offset" | "around" | "staggered" | "side-lounge";
type RoomCluster = { x: number; z: number; kind: ClusterKind; form?: ClusterForm; rotation?: number };

function createClusteredRoomLayout(theme: BaseRoomTheme, count: number): RoomLayout | null {
  if (count === 1) {
    if (theme === "library") return makeRoomLayout(6.6, 4.8, [spot(0, 1, 0, "library-chair")], [[0, 0, 0]]);
    if (theme === "cafe") return makeRoomLayout(6.6, 4.8, [spot(0, -0.3, 0, "cafe-stool")], [], [[0, 0, 0.35]]);
    return makeRoomLayout(6.6, 4.8, [spot(0, -0.3, 0, theme === "evening" ? "school-chair" : "desk")]);
  }
  if (![4, 8, 12, 16, 24].includes(count)) return null;
  const dimensions = count === 4 ? [9.4, 7.6] : count === 8 ? [11.8, 10.2] : count === 12 ? [14, 12] : count === 16 ? [15.2, 13.2] : [16.4, 14.6];
  const [width, depth] = dimensions;
  const tableKind: RoomObjectKind = theme === "library" ? "library-table" : theme === "garden" ? "garden-table" : theme === "evening" ? "evening-table" : "cafe-table";
  const plans: Record<BaseRoomTheme, Record<number, RoomCluster[]>> = {
    garden: {
      4: [{ x: -2.25, z: -0.3, kind: "desk-pair" }, { x: 2.2, z: 0.35, kind: "sofa-pair" }],
      8: [{ x: -2.8, z: -2.5, kind: "desk-pair", form: "row" }, { x: 2.8, z: -2.5, kind: "desk-pair", form: "offset" }, { x: -2.7, z: 2.5, kind: "sofa-pair", form: "facing" }, { x: 2.7, z: 2.5, kind: "sofa-pair", form: "row" }],
      12: [{ x: -3.9, z: -2.8, kind: "desk-four", form: "row" }, { x: 3.8, z: -2.3, kind: "sofa-four", form: "side-lounge" }, { x: -0.3, z: 3.0, kind: "armchair-four", form: "around" }],
      16: [{ x: -3.65, z: -2.9, kind: "desk-four", form: "around" }, { x: 3.65, z: -2.9, kind: "desk-four", form: "staggered" }, { x: -3.65, z: 2.9, kind: "sofa-four", form: "around" }, { x: 3.65, z: 2.9, kind: "sofa-four", form: "side-lounge" }],
      24: [{ x: -4.25, z: -3.6, kind: "desk-four", form: "around" }, { x: 0, z: -3.45, kind: "desk-four", form: "staggered" }, { x: 4.25, z: -3.6, kind: "desk-four", form: "row" }, { x: -4.25, z: 3.6, kind: "sofa-four", form: "side-lounge" }, { x: 0, z: 3.45, kind: "sofa-four", form: "around" }, { x: 4.25, z: 3.6, kind: "sofa-four", form: "staggered" }],
    },
    library: {
      4: [{ x: -2.2, z: 0, kind: "library-pair" }, { x: 2.2, z: 0.2, kind: "sofa-pair" }],
      8: [{ x: -2.8, z: -2.45, kind: "library-pair", form: "facing" }, { x: 2.8, z: -2.45, kind: "armchair-pair", form: "row" }, { x: -2.7, z: 2.45, kind: "sofa-pair", form: "row" }, { x: 2.7, z: 2.45, kind: "sofa-pair", form: "facing" }],
      12: [{ x: -3.9, z: -2.9, kind: "library-four", form: "row" }, { x: 3.7, z: -2.5, kind: "armchair-four", form: "around" }, { x: 1.0, z: 3.0, kind: "sofa-four", form: "side-lounge" }],
      16: [{ x: -3.65, z: -2.9, kind: "library-four", form: "around" }, { x: 3.65, z: -2.9, kind: "armchair-four", form: "staggered" }, { x: -3.65, z: 2.9, kind: "sofa-four", form: "around" }, { x: 3.65, z: 2.9, kind: "sofa-four", form: "side-lounge" }],
      24: [{ x: -4.25, z: -3.6, kind: "library-four", form: "row" }, { x: 0, z: -3.45, kind: "armchair-four", form: "around" }, { x: 4.25, z: -3.6, kind: "bench-four", form: "staggered" }, { x: -4.25, z: 3.6, kind: "sofa-four", form: "side-lounge" }, { x: 0, z: 3.45, kind: "sofa-four", form: "around" }, { x: 4.25, z: 3.6, kind: "sofa-four", form: "staggered" }],
    },
    evening: {
      4: [{ x: -1.5, z: -0.3, kind: "school-pair", form: "row" }, { x: 1.5, z: -0.3, kind: "school-pair", form: "row" }],
      8: [{ x: -2.8, z: -1.8, kind: "school-pair", form: "row" }, { x: 2.8, z: -1.8, kind: "school-pair", form: "row" }, { x: -2.8, z: 1.8, kind: "school-pair", form: "row" }, { x: 2.8, z: 1.8, kind: "school-pair", form: "row" }],
      12: [{ x: -3.25, z: -3.0, kind: "school-pair", form: "row" }, { x: 3.25, z: -3.0, kind: "school-pair", form: "row" }, { x: -3.25, z: 0, kind: "school-pair", form: "row" }, { x: 3.25, z: 0, kind: "school-pair", form: "row" }, { x: -3.25, z: 3.0, kind: "school-pair", form: "row" }, { x: 3.25, z: 3.0, kind: "school-pair", form: "row" }],
      16: [{ x: -3.6, z: -4.1, kind: "school-pair", form: "row" }, { x: 3.6, z: -4.1, kind: "school-pair", form: "row" }, { x: -3.6, z: -1.4, kind: "school-pair", form: "row" }, { x: 3.6, z: -1.4, kind: "school-pair", form: "row" }, { x: -3.6, z: 1.4, kind: "school-pair", form: "row" }, { x: 3.6, z: 1.4, kind: "school-pair", form: "row" }, { x: -3.6, z: 4.1, kind: "school-pair", form: "row" }, { x: 3.6, z: 4.1, kind: "school-pair", form: "row" }],
      24: [-5.1, -3.05, -1.0, 1.0, 3.05, 5.1].flatMap((z) => [{ x: -4.2, z, kind: "school-pair" as const, form: "row" as const }, { x: 4.2, z, kind: "school-pair" as const, form: "row" as const }]),
    },
    cafe: {
      4: [{ x: -2.2, z: -0.3, kind: "counter-pair" }, { x: 2.15, z: 0.25, kind: "cafe-pair" }],
      8: [{ x: -2.8, z: -2.5, kind: "counter-pair", form: "row" }, { x: 2.8, z: -2.5, kind: "cafe-pair", form: "facing" }, { x: -2.7, z: 2.5, kind: "cafe-pair", form: "row" }, { x: 2.7, z: 2.5, kind: "sofa-pair", form: "facing" }],
      12: [{ x: -3.9, z: -2.6, kind: "counter-four", form: "row" }, { x: 0.1, z: -2.8, kind: "cafe-four", form: "around" }, { x: 3.7, z: 2.7, kind: "sofa-four", form: "side-lounge" }],
      16: [{ x: -3.65, z: -4.2, kind: "counter-four", form: "row" }, { x: 3.65, z: -2.9, kind: "cafe-four", form: "staggered" }, { x: -3.65, z: 2.9, kind: "cafe-four", form: "around" }, { x: 3.65, z: 2.9, kind: "sofa-four", form: "side-lounge" }],
      24: [{ x: -4.25, z: -3.6, kind: "counter-four", form: "row" }, { x: 0, z: -3.45, kind: "cafe-four", form: "around" }, { x: 4.25, z: -3.6, kind: "cafe-four", form: "staggered" }, { x: -4.25, z: 3.6, kind: "cafe-four", form: "row" }, { x: 0, z: 3.45, kind: "sofa-four", form: "side-lounge" }, { x: 4.25, z: 3.6, kind: "sofa-four", form: "staggered" }],
    },
  };
  const seats: SeatSpot[] = [];
  const tables: SeatPosition[] = [];
  const counters: SeatPosition[] = [];
  const addSeat = (cluster: RoomCluster, x: number, z: number, rotation: number, style: SeatStyle) => {
    const angle = cluster.rotation ?? 0;
    const worldX = cluster.x + x * Math.cos(angle) - z * Math.sin(angle);
    const worldZ = cluster.z + x * Math.sin(angle) + z * Math.cos(angle);
    seats.push(spot(worldX, worldZ, angle + rotation, style));
  };
  for (const cluster of plans[theme][count]) {
    const kind = cluster.kind;
    if (kind === "desk-pair" || kind === "desk-four" || kind === "classroom-four") {
      const rowOffsets = kind === "desk-pair"
        ? cluster.form === "facing" ? [[0, -0.82, Math.PI], [0, 0.82, 0]] : cluster.form === "offset" ? [[-0.78, -0.35, 0], [0.78, 0.35, 0]] : [[-0.62, 0, 0], [0.62, 0, 0]]
        : kind === "classroom-four" ? cluster.form === "staggered" ? [[-0.72, -0.72, 0], [0.82, -0.72, 0], [-0.95, 0.82, 0], [0.58, 0.82, 0]] : [[-0.72, -0.72, 0], [0.72, -0.72, 0], [-0.72, 0.72, 0], [0.72, 0.72, 0]]
        : cluster.form === "around" ? [[0, -1.2, Math.PI], [1.2, 0, Math.PI / 2], [0, 1.2, 0], [-1.2, 0, -Math.PI / 2]]
          : cluster.form === "staggered" ? [[-0.88, -0.78, Math.PI], [0.72, -0.78, Math.PI], [-0.56, 0.88, 0], [0.96, 0.88, 0]]
            : [[-0.68, -0.72, Math.PI], [0.68, -0.72, Math.PI], [-0.68, 0.72, 0], [0.68, 0.72, 0]];
      for (const [x, z, rotation] of rowOffsets) addSeat(cluster, x, z, rotation, "desk");
      if (kind === "classroom-four") continue;
      continue;
    }
    if (kind === "sofa-pair" || kind === "sofa-four") {
      const sofaOffsets = kind === "sofa-pair"
        ? cluster.form === "row" ? [[-0.88, 0, 0], [0.88, 0, 0]] : cluster.form === "offset" ? [[-0.82, -0.55, Math.PI / 8], [0.82, 0.55, -Math.PI / 8]] : [[-1.05, 0, -Math.PI / 2], [1.05, 0, Math.PI / 2]]
        : cluster.form === "around" ? [[0, -1.2, Math.PI], [1.2, 0, Math.PI / 2], [0, 1.2, 0], [-1.2, 0, -Math.PI / 2]]
          : cluster.form === "side-lounge" ? [[-1.05, -0.75, -Math.PI / 2], [-1.05, 0.75, -Math.PI / 2], [1.05, -0.75, Math.PI / 2], [1.05, 0.75, Math.PI / 2]]
            : cluster.form === "staggered" ? [[-0.95, -0.85, Math.PI], [0.85, -0.85, Math.PI], [-0.6, 0.95, 0], [1.05, 0.95, 0]]
              : [[-0.9, -0.92, Math.PI], [0.9, -0.92, Math.PI], [-0.9, 0.92, 0], [0.9, 0.92, 0]];
      for (const [x, z, rotation] of sofaOffsets) addSeat(cluster, x, z, rotation, "sofa");
      tables.push([cluster.x, 0, cluster.z]);
      continue;
    }
    if (kind === "counter-pair" || kind === "counter-four") {
      const counterOffsets = kind === "counter-pair" ? [-0.62, 0.62] : [-1.05, -0.35, 0.35, 1.05];
      for (const x of counterOffsets) addSeat(cluster, x, 0, 0, "cafe-stool");
      counters.push([cluster.x, 0, cluster.z + 0.65]);
      continue;
    }
    const isCafe = kind === "cafe-pair" || kind === "cafe-four";
    const isLibrary = kind.startsWith("library") || kind.startsWith("armchair") || kind.startsWith("bench");
    const style: SeatStyle = isCafe ? "cafe-chair" : kind.startsWith("armchair") ? "library-armchair" : kind.startsWith("bench") ? "library-bench" : kind === "stool-four" ? "school-stool" : isLibrary ? "library-chair" : "school-chair";
    const isFour = kind.endsWith("four");
    const offsets = isFour
      ? cluster.form === "around" ? [[0, -1.18, Math.PI], [1.18, 0, Math.PI / 2], [0, 1.18, 0], [-1.18, 0, -Math.PI / 2]]
        : cluster.form === "staggered" ? [[-0.94, -0.94, Math.PI], [0.56, -0.78, Math.PI], [-0.6, 0.94, 0], [0.94, 0.78, 0]]
          : [[-0.72, -1.05, Math.PI], [0.72, -1.05, Math.PI], [-0.72, 1.05, 0], [0.72, 1.05, 0]]
      : kind === "school-pair" && cluster.form === "row" ? [[-0.62, 0, 0], [0.62, 0, 0]]
      : cluster.form === "facing" ? [[0, -0.84, Math.PI], [0, 0.84, 0]]
        : cluster.form === "offset" ? [[-0.78, -0.52, Math.PI / 2], [0.78, 0.52, -Math.PI / 2]]
          : kind === "library-pair" ? [[-1.58, 0, -Math.PI / 2], [1.58, 0, Math.PI / 2]]
            : [[-0.82, 0, -Math.PI / 2], [0.82, 0, Math.PI / 2]];
    for (const [x, z, rotation] of offsets) addSeat(cluster, x, z, rotation, style);
    if (isCafe || isLibrary || kind === "stool-four") tables.push([cluster.x, 0, cluster.z]);
  }
  const base = makeRoomLayout(width, depth, seats, tables, counters);
  if (theme === "library") base.positions = base.positions.map((position, index) => {
    if (!librarySeats.includes(base.seatStyles[index])) return position;
    const table = tables.reduce<SeatPosition | null>((nearest, candidate) => !nearest || Math.hypot(position[0] - candidate[0], position[2] - candidate[2]) < Math.hypot(position[0] - nearest[0], position[2] - nearest[2]) ? candidate : nearest, null);
    if (!table) return position;
    const x = Math.sin(base.rotations[index]), z = Math.cos(base.rotations[index]);
    const required = Math.abs(x) * LIBRARY_TABLE_SIZE[0] / 2 + Math.abs(z) * LIBRARY_TABLE_SIZE[1] / 2 + 0.4;
    const clearance = (position[0] - table[0]) * x + (position[2] - table[2]) * z;
    const shift = Math.max(0, required - clearance);
    return [position[0] + x * shift, position[1], position[2] + z * shift];
  });
  // Rugs define lounge zones; desk rows and cafe tables stay on the hard floor.
  const rugs: RoomObject[] = plans[theme][count].flatMap((cluster, index) => cluster.kind.startsWith("sofa") ? [{
    id: `cluster-rug-${index}`,
    kind: "pod-rug",
    position: [cluster.x, 0.012, cluster.z],
    rotation: cluster.rotation ?? 0,
    footprint: cluster.kind.endsWith("four") ? [3.8, 3.8] : [2.8, 2.8],
  }] : []);
  return { ...base, objects: rugs };
}

export function createRoomLayout(selectedTheme: RoomTheme, count: number): RoomLayout {
  const theme = getRoomFloorPlan(selectedTheme);
  const planned = createClusteredRoomLayout(theme, count) ?? roomLayouts[`${theme}-${count}`];
  const base = planned ?? makeRoomLayout(6.6, 4.8, Array.from({ length: Math.max(1, Math.min(count, 4)) }, (_, index) => spot(-1.5 + index, 0, 0, theme === "library" ? "library-chair" : theme === "cafe" ? "cafe-stool" : "desk")));
  const backZ = -base.depth / 2 + 0.07;
  const tableKind: RoomObjectKind = theme === "library" ? "library-table" : theme === "garden" ? "garden-table" : theme === "evening" ? "evening-table" : "cafe-table";
  const objects: RoomObject[] = [
    ...base.objects,
    ...base.tables.map((position, index) => ({ id: `table-${index}`, kind: tableKind, position: [...position] as SeatPosition, rotation: 0 })),
    ...base.counters.map((position, index) => ({ id: `counter-${index}`, kind: "cafe-counter" as const, position: [...position] as SeatPosition, rotation: 0 })),
  ];
  if (theme === "garden") objects.push(
    { id: "plant-0", kind: "plant", position: [-base.width / 2 + 0.55, 0, backZ + 0.55], rotation: 0 },
    { id: "plant-1", kind: "plant", position: [base.width / 2 - 0.65, 0, backZ + 0.55], rotation: 0 },
    { id: "planter-0", kind: "planter", position: [-base.width / 2 + 0.55, 0, base.depth / 2 - 0.75], rotation: 0 },
  );
  if (theme === "evening") objects.push({ id: "plant-0", kind: "plant", position: [-base.width / 2 + 0.55, 0, backZ + 0.55], rotation: 0 });
  objects.push({ id: "wall-feature", kind: "wall-feature", position: [0, 0, backZ + 2.36], rotation: 0 });
  objects.push(
    { id: "back-shelf", kind: "back-shelf", position: [0, 0.12, backZ + 0.09], rotation: 0 },
    { id: "side-shelf", kind: "side-shelf", position: [base.width / 2 - 0.16, 0.12, 0], rotation: 0 },
  );
  // Give each shared surface a few small, useful objects so table tops do not look bare.
  const tableHeight = theme === "garden" ? 0.46 : theme === "library" ? 0.86 : theme === "evening" ? 0.78 : 0.77;
  const tabletopSets: Record<BaseRoomTheme, RoomObjectKind[]> = {
    garden: ["open-book", "mug", "small-plant", "notebook", "water-bottle", "charging-dock"],
    library: ["book-stack", "table-clock", "notebook", "headphones", "globe", "mug", "stationery-tray"],
    evening: ["notebook", "pencil-cup", "table-clock", "water-bottle", "sticky-notes", "eraser", "calculator", "stationery-tray", "printer"],
    cafe: ["mug", "napkin-holder", "tissue-box", "menu-sign", "book-stack", "charging-dock"],
  };
  base.tables.forEach(([x, , z], tableIndex) => {
    const set = tabletopSets[theme];
    const first = set[(tableIndex * 2) % set.length];
    const second = set[(tableIndex * 2 + 1) % set.length];
    const compactCafeTable = theme === "cafe";
    objects.push({ id: `table-detail-${tableIndex}-a`, kind: first, position: [x - 0.22, tableHeight, z + 0.06], rotation: tableIndex % 2 ? -0.16 : 0.12 });
    if (!compactCafeTable) objects.push({ id: `table-detail-${tableIndex}-b`, kind: second, position: [x + 0.24, tableHeight, z - 0.08], rotation: tableIndex % 2 ? 0.12 : -0.1 });
  });
  if (theme === "cafe") base.counters.forEach(([x, , z], index) => {
    objects.push({ id: `counter-detail-${index}-cup`, kind: "mug", position: [x - 0.75, 0.88, z - 0.67], rotation: 0 });
    objects.push({ id: `counter-detail-${index}-napkins`, kind: "napkin-holder", position: [x + 0.72, 0.88, z - 0.67], rotation: 0 });
  });
  // A clock and a small notice board use the two existing walls without adding a ceiling or third wall.
  objects.push(
    { id: "wall-clock", kind: "wall-clock", position: [base.width / 2 - 0.17, 2.0, -base.depth / 2 + 1.35], rotation: -Math.PI / 2 },
    { id: "notice-board", kind: theme === "cafe" ? "menu-sign" : theme === "garden" ? "framed-art" : "notice-board", position: [base.width / 2 - 0.17, 1.45, base.depth / 2 - 0.95], rotation: -Math.PI / 2 },
    { id: "wall-sconce-left", kind: "wall-sconce", position: [-base.width / 2 + 0.22, 2.15, backZ + 0.08], rotation: 0 },
    { id: "wall-sconce-right", kind: "wall-sconce", position: [base.width / 2 - 0.22, 2.15, backZ + 0.08], rotation: 0 },
  );
  // Place only room-specific support furniture near natural perimeter zones.
  // Leave the entry, counter queue, seat approaches, and main aisle open.
  const left = -base.width / 2 + 1.15;
  const right = base.width / 2 - 1.15;
  const back = -base.depth / 2 + 1.15;
  const front = base.depth / 2 - 1.15;
  const sideBack = -base.depth * 0.27;
  const sideFront = base.depth * 0.27;
  const floorPlans: Record<BaseRoomTheme, Array<{ x: number; z: number; kind: RoomObjectKind; rotation?: number }>> = {
    garden: [
      { x: left, z: back, kind: "plant" }, { x: right, z: back + 0.35, kind: "low-bookcase" },
      { x: left + 0.25, z: front, kind: "shoe-cubby" }, { x: right, z: front - 0.3, kind: "floor-lamp" },
      { x: left, z: sideBack, kind: "book-cart" }, { x: right, z: sideFront, kind: "side-table" },
      { x: left + 0.25, z: sideFront, kind: "bag-rack" }, { x: right - 0.2, z: sideBack, kind: "plant-stand" },
      { x: left, z: -base.depth * 0.08, kind: "water-dispenser" }, { x: right, z: base.depth * 0.08, kind: "storage-cabinet" },
      { x: left + 0.2, z: -base.depth * 0.36, kind: "plant" }, { x: right - 0.2, z: base.depth * 0.37, kind: "umbrella-stand" },
    ],
    library: [
      { x: left, z: back, kind: "low-bookcase" }, { x: right, z: back, kind: "low-bookcase" },
      { x: left + 0.2, z: front, kind: "book-return-bin" }, { x: right, z: front - 0.25, kind: "book-cart" },
      { x: left, z: sideBack, kind: "magazine-rack" }, { x: right, z: sideFront, kind: "dictionary-stand" },
      { x: left + 0.25, z: sideFront, kind: "bag-rack" }, { x: right - 0.2, z: sideBack, kind: "water-dispenser" },
      { x: left, z: -base.depth * 0.08, kind: "filing-cabinet" }, { x: right, z: base.depth * 0.08, kind: "plant-stand" },
      { x: left + 0.2, z: -base.depth * 0.36, kind: "book-cart" }, { x: right - 0.2, z: base.depth * 0.37, kind: "recycling-station" },
    ],
    evening: [
      { x: left, z: back, kind: "storage-cabinet" }, { x: right, z: back, kind: "filing-cabinet" },
      { x: left + 0.2, z: front, kind: "bag-rack" }, { x: right, z: front - 0.25, kind: "shoe-cubby" },
      { x: left, z: sideBack, kind: "mobile-drawer" }, { x: right, z: sideFront, kind: "recycling-station" },
      { x: left + 0.25, z: sideFront, kind: "coat-rack" }, { x: right - 0.2, z: sideBack, kind: "printer" },
      { x: left, z: -base.depth * 0.08, kind: "rolling-whiteboard" }, { x: right, z: base.depth * 0.08, kind: "water-dispenser" },
      { x: left + 0.2, z: -base.depth * 0.36, kind: "mobile-drawer" }, { x: right - 0.2, z: base.depth * 0.37, kind: "plant-stand" },
    ],
    cafe: [
      { x: left, z: back, kind: "plant-stand" }, { x: right, z: back, kind: "magazine-rack" },
      { x: left + 0.2, z: front, kind: "bag-rack" }, { x: right, z: front - 0.25, kind: "plant" },
      { x: left, z: sideBack, kind: "coffee-station" }, { x: right, z: sideFront, kind: "side-table" },
      { x: left + 0.25, z: sideFront, kind: "umbrella-stand" }, { x: right - 0.2, z: sideBack, kind: "recycling-station" },
      { x: left, z: -base.depth * 0.08, kind: "plant" }, { x: right, z: base.depth * 0.08, kind: "bag-rack" },
      { x: left + 0.2, z: -base.depth * 0.36, kind: "water-dispenser" }, { x: right - 0.2, z: base.depth * 0.37, kind: "magazine-rack" },
    ],
  };
  const floorAnchors = floorPlans[theme];
  const maxDecor = count <= 4 ? 4 : count <= 8 ? 6 : count <= 12 ? 8 : count <= 16 ? 10 : 12;
  const objectRadius = getRoomObjectRadius;
  const walkPaths = getSeatWalkPaths(base);
  const isClear = (x: number, z: number, kind: RoomObjectKind) => {
    const radius = objectRadius(kind);
    if (Math.abs(x) > base.width / 2 - radius - 0.12 || Math.abs(z) > base.depth / 2 - radius - 0.12) return false;
    if (blocksSeatWalkPath(x, z, kind, base, walkPaths)) return false;
    if (!clearsSeatFootprints(x, z, radius, base)) return false;
    if (base.tables.some(([tx, , tz]) => Math.hypot(tx - x, tz - z) < radius + (theme === "library" ? 1.25 : 0.9))) return false;
    if (base.counters.some(([cx, , cz]) => Math.hypot(cx - x, cz - z) < radius + 1.45)) return false;
    return objects.every((object) => {
      if (!isFloorObject(object)) return true;
      return Math.hypot(object.position[0] - x, object.position[2] - z) > radius + objectRadius(object.kind) + 0.12;
    });
  };
  let decorAdded = 0;
  floorAnchors.forEach(({ x, z, kind, rotation = 0 }, index) => {
    if (decorAdded >= maxDecor) return;
    const canPlace = (candidateX: number, candidateZ: number) => isClear(candidateX, candidateZ, kind);
    const placement = findNearbyClearPosition([x, z], canPlace) ?? findOpenRoomPosition(base.width, base.depth, canPlace);
    if (!placement) return;
    objects.push({ id: `room-detail-${index}`, kind, position: [placement[0], 0, placement[1]], rotation });
    decorAdded += 1;
  });
  return { ...base, objects };
}

export function getLegacyScatterKeys(width: number, depth: number) {
  const points: SeatPosition[] = [
    [-width / 2 + 0.78, 0, -depth / 2 + 1.15], [-width / 2 + 0.78, 0, depth / 2 - 1.05],
    [width / 2 - 1.0, 0, depth / 2 - 1.05], [-width / 2 + 1.8, 0, depth / 2 - 0.78],
    [width / 2 - 1.15, 0, -depth / 2 + 1.35], [-width / 2 + 1.15, 0, -depth / 2 + 2.75],
    [width / 2 - 1.15, 0, depth / 2 - 2.8], [-width / 2 + 1.15, 0, depth / 2 - 2.65],
  ];
  for (let x = -width / 2 + 0.95; x <= width / 2 - 0.9; x += 0.9) points.push([x, 0, depth / 2 - 0.82]);
  for (let z = -depth / 2 + 0.95; z <= depth / 2 - 0.9; z += 0.9) points.push([-width / 2 + 0.82, 0, z]);
  const step = 0.72;
  for (let x = -width / 2 + 0.75; x <= width / 2 - 0.75; x += step) {
    for (let z = -depth / 2 + 0.75; z <= depth / 2 - 0.75; z += step) points.push([x, 0, z], [x + step / 2, 0, z + step / 2]);
  }
  return new Set(points.map(([x, , z]) => `${x.toFixed(2)}:${z.toFixed(2)}`));
}
