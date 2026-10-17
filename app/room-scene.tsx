"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CanvasTexture, MOUSE, Plane, Raycaster, Sprite, SpriteMaterial, TOUCH, Vector2, Vector3 } from "three";

export type RoomTheme = "garden" | "library" | "evening" | "cafe";

type Props = {
  seats: string[];
  selectedSeat: string | null;
  busySeats: string[];
  theme: RoomTheme;
  onSelectSeat: (seat: string) => void;
};

type SeatPosition = [number, number, number];
type SeatStyle = "desk" | "sofa" | "reading-chair" | "library-chair" | "library-armchair" | "library-bench" | "cafe-stool" | "cafe-backless-stool" | "cafe-chair" | "school-chair" | "school-stool";
type EditorTool = "select" | "move" | "rotate";
type RoomObjectKind = "pod-rug" | "library-table" | "garden-table" | "evening-table" | "cafe-table" | "cafe-counter" | "plant" | "planter" | "wall-feature" | "back-shelf" | "side-shelf" | "floor-lamp" | "side-table" | "book-cart" | "storage-cabinet" | "notebook" | "book-stack" | "open-book" | "mug" | "pencil-cup" | "desk-lamp" | "table-clock" | "small-plant" | "water-bottle" | "tablet" | "paper-stack" | "eraser" | "sticky-notes" | "headphones" | "globe" | "water-dispenser" | "coat-rack" | "umbrella-stand" | "wall-clock" | "notice-board" | "framed-art" | "menu-sign" | "tissue-box" | "napkin-holder" | "low-bookcase" | "rolling-whiteboard" | "recycling-station" | "magazine-rack" | "coffee-station" | "shoe-cubby" | "filing-cabinet" | "mobile-drawer" | "printer" | "paper-shredder" | "room-divider" | "bag-rack" | "plant-stand" | "book-return-bin" | "dictionary-stand" | "reading-screen" | "wall-sconce" | "charging-dock" | "stationery-tray" | "calculator";
type RoomObject = { id: string; kind: RoomObjectKind; position: SeatPosition; rotation: number; footprint?: [number, number] };
type SeatSpot = readonly [x: number, z: number, rotation: number, style: SeatStyle];
type RoomLayout = { positions: SeatPosition[]; rotations: number[]; seatStyles: SeatStyle[]; width: number; depth: number; tables: SeatPosition[]; counters: SeatPosition[]; objects: RoomObject[] };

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

function getRoomObjectRadius(kind: RoomObjectKind) {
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

function isFloorObject(object: RoomObject) {
  return object.kind !== "pod-rug" && object.kind !== "wall-feature" && object.position[1] <= 0.22;
}

function findNearbyClearPosition(origin: [number, number], canPlace: (x: number, z: number) => boolean, maxDistance = 2.1): [number, number] | null {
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

function findOpenRoomPosition(width: number, depth: number, canPlace: (x: number, z: number) => boolean): [number, number] | null {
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

function getSeatWalkPaths(layout: Pick<RoomLayout, "positions" | "rotations" | "seatStyles" | "width" | "depth">) {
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

function blocksSeatWalkPath(x: number, z: number, kind: RoomObjectKind, layout: Pick<RoomLayout, "positions" | "rotations" | "seatStyles" | "width" | "depth">, paths = getSeatWalkPaths(layout)) {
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

function createClusteredRoomLayout(theme: RoomTheme, count: number): RoomLayout | null {
  if (![4, 8, 12, 16, 24].includes(count)) return null;
  const dimensions = count === 4 ? [9.4, 7.6] : count === 8 ? [11.8, 10.2] : count === 12 ? [14, 12] : count === 16 ? [15.2, 13.2] : [16.4, 14.6];
  const [width, depth] = dimensions;
  const tableKind: RoomObjectKind = theme === "library" ? "library-table" : theme === "garden" ? "garden-table" : theme === "evening" ? "evening-table" : "cafe-table";
  const plans: Record<RoomTheme, Record<number, RoomCluster[]>> = {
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
          : [[-0.82, 0, -Math.PI / 2], [0.82, 0, Math.PI / 2]];
    for (const [x, z, rotation] of offsets) addSeat(cluster, x, z, rotation, style);
    if (isCafe || isLibrary || kind === "stool-four") tables.push([cluster.x, 0, cluster.z]);
  }
  const base = makeRoomLayout(width, depth, seats, tables, counters);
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

function createRoomLayout(theme: RoomTheme, count: number): RoomLayout {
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
  const tabletopSets: Record<RoomTheme, RoomObjectKind[]> = {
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
  const floorPlans: Record<RoomTheme, Array<{ x: number; z: number; kind: RoomObjectKind; rotation?: number }>> = {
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
    if (base.positions.some(([sx, , sz], index) => Math.hypot(sx - x, sz - z) < radius + (base.seatStyles[index] === "sofa" ? 1.0 : 0.8))) return false;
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
  return { ...base, objects, tables: [], counters: [] };
}

function getLegacyScatterKeys(width: number, depth: number) {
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

function getSeatLabel(theme: RoomTheme, index: number, style: SeatStyle) {
  const label = style === "sofa" ? "ソファ席" : style === "reading-chair" ? "読書椅子" : style === "cafe-chair" ? "テーブル席" : theme === "garden" ? "机" : theme === "library" ? "閲覧席" : theme === "evening" ? "教室席" : "カウンター";
  return `${label} ${index + 1}`;
}
const waitingPosition: [number, number, number] = [0, 0, -1.75];
const themeColors: Record<RoomTheme, { background: string; floor: string; wall: string; desk: string; chair: string; rug: string; shelf: string }> = {
  garden: { background: "#e9e8d8", floor: "#d3c4a5", wall: "#f0ead8", desk: "#a77f59", chair: "#87957d", rug: "#c7cdb5", shelf: "#9b7653" },
  library: { background: "#e7e8df", floor: "#c7c5b9", wall: "#ecece3", desk: "#88745e", chair: "#727d70", rug: "#c4c9bc", shelf: "#879184" },
  evening: { background: "#e9eee8", floor: "#c9d1c6", wall: "#eef1e9", desk: "#9b805f", chair: "#7f927f", rug: "#d3ddcf", shelf: "#85947f" },
  cafe: { background: "#eee5d8", floor: "#c7ad8c", wall: "#f3e9da", desk: "#916746", chair: "#798773", rug: "#d9c7ad", shelf: "#76523d" },
};

export default function RoomScene({ seats, selectedSeat, busySeats, theme, onSelectSeat }: Props) {
  const colors = themeColors[theme];
  const baseLayout = useMemo(() => createRoomLayout(theme, seats.length), [theme, seats.length]);
  const layoutKey = `study-room-layout:real-layout-v12:${theme}:${seats.length}`;
  const [layout, setLayout] = useState(baseLayout);
  const [layoutSaveStatus, setLayoutSaveStatus] = useState<"loading" | "saved" | "error">("loading");
  const [readyLayoutKey, setReadyLayoutKey] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorTool, setEditorTool] = useState<EditorTool>("select");
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingObjectId, setEditingObjectId] = useState<string | null>(null);
  const [layoutCopied, setLayoutCopied] = useState(false);
  const selectedTargetRef = useRef<string | null>(null);
  const activeTransformRef = useRef<string | null>(null);
  const lastPointerXRef = useRef(0);
  useEffect(() => {
    let nextLayout = baseLayout;
    try {
      const previousKeys = ["real-layout-v11", "real-layout-v10", "real-layout-v9", "real-layout-v8", "real-layout-v7", "real-layout-v6", "real-layout-v5", "real-layout-v4"].map((version) => layoutKey.replace("real-layout-v12", version));
      const savedKey = window.localStorage.getItem(layoutKey) ? layoutKey : previousKeys.find((key) => window.localStorage.getItem(key));
      const saved = savedKey ? window.localStorage.getItem(savedKey) : null;
      if (saved) {
        const parsed = JSON.parse(saved) as RoomLayout;
        if (parsed.positions?.length === seats.length && parsed.rotations?.length === seats.length && parsed.seatStyles?.length === seats.length) {
          const savedObjects = Array.isArray(parsed.objects) ? parsed.objects : baseLayout.objects;
          const savedLayout = { ...baseLayout, ...parsed };
          const savedWalkPaths = getSeatWalkPaths(savedLayout);
          const isGeneratedFloorDetail = (object: RoomObject) => object.id.startsWith("room-detail-");
          const oldScatterPositions = savedKey !== layoutKey ? getLegacyScatterKeys(savedLayout.width, savedLayout.depth) : new Set<string>();
          const isOldGeneratedScatter = (object: RoomObject) => isGeneratedFloorDetail(object) && oldScatterPositions.has(`${object.position[0].toFixed(2)}:${object.position[2].toFixed(2)}`);
          const currentRugIds = new Set(baseLayout.objects.filter((object) => object.kind === "pod-rug").map((object) => object.id));
          const isObsoleteGeneratedRug = (object: RoomObject) => object.id.startsWith("cluster-rug-") && !currentRugIds.has(object.id);
          const retainedObjects = savedObjects.filter((object) => !isOldGeneratedScatter(object) && !isObsoleteGeneratedRug(object));
          const isFixedSurface = (object: RoomObject) => object.id.startsWith("table-") || object.id.startsWith("counter-") || object.kind === "back-shelf" || object.kind === "side-shelf";
          const movableObjects = retainedObjects.filter((object) => !isFixedSurface(object) && (isGeneratedFloorDetail(object) || isFloorObject(object)));
          const staticObjects = retainedObjects.filter((object) => !movableObjects.includes(object));
          const canPlaceDetail = (object: RoomObject, position: SeatPosition, placedObjects: RoomObject[]) => {
            const [x, , z] = position;
            const radius = getRoomObjectRadius(object.kind);
            if (blocksSeatWalkPath(x, z, object.kind, savedLayout, savedWalkPaths)) return false;
            if (Math.abs(x) > savedLayout.width / 2 - radius - 0.12 || Math.abs(z) > savedLayout.depth / 2 - radius - 0.12) return false;
            if (savedLayout.positions.some(([sx, , sz], index) => Math.hypot(sx - x, sz - z) < radius + (savedLayout.seatStyles[index] === "sofa" ? 1.0 : 0.8))) return false;
            if ((savedLayout.tables ?? []).some(([tx, , tz]) => Math.hypot(tx - x, tz - z) < radius + (theme === "library" ? 1.25 : 0.9))) return false;
            if ((savedLayout.counters ?? []).some(([cx, , cz]) => Math.hypot(cx - x, cz - z) < radius + 1.45)) return false;
            return placedObjects.every((other) => !isFloorObject(other) || Math.hypot(other.position[0] - x, other.position[2] - z) > radius + getRoomObjectRadius(other.kind) + 0.12);
          };
          const findDetailPlacement = (object: RoomObject, placedObjects: RoomObject[]) => {
            const canPlace = (x: number, z: number) => canPlaceDetail(object, [x, object.position[1], z], placedObjects);
            return findNearbyClearPosition([object.position[0], object.position[2]], canPlace)
              ?? findOpenRoomPosition(savedLayout.width, savedLayout.depth, canPlace);
          };
          const normalizedObjects: RoomObject[] = [];
          for (const object of movableObjects) {
            const placement = findDetailPlacement(object, [...staticObjects, ...normalizedObjects]);
            if (placement) normalizedObjects.push({ ...object, position: [placement[0], object.position[1], placement[1]] });
          }
          const existingIds = new Set([...staticObjects, ...normalizedObjects].map((object) => object.id));
          const newDetails: RoomObject[] = [];
          for (const object of baseLayout.objects) {
            if (existingIds.has(object.id) || !/^(room-detail-|table-detail-|counter-detail-|wall-clock$|notice-board$|wall-sconce-)/.test(object.id)) continue;
            if (object.id.startsWith("room-detail-")) {
              const placement = findDetailPlacement(object, [...staticObjects, ...normalizedObjects, ...newDetails]);
              if (!placement) continue;
              newDetails.push({ ...object, position: [placement[0], object.position[1], placement[1]] });
              continue;
            }
            newDetails.push(object);
          }
          nextLayout = { ...baseLayout, ...parsed, objects: [...staticObjects, ...normalizedObjects, ...newDetails] };
        }
      }
    } catch { /* Invalid saved data falls back to the authored layout. */ }
    setLayout(nextLayout);
    setReadyLayoutKey(layoutKey);
    setLayoutSaveStatus("saved");
  }, [baseLayout, layoutKey, seats.length]);
  useEffect(() => {
    if (readyLayoutKey !== layoutKey) return;
    try { window.localStorage.setItem(layoutKey, JSON.stringify(layout)); setLayoutSaveStatus("saved"); } catch { setLayoutSaveStatus("error"); }
  }, [layout, layoutKey, readyLayoutKey]);
  const selectSeat = (index: number) => {
    activeTransformRef.current = null;
    selectedTargetRef.current = `seat:${index}`;
    setEditingIndex(index);
    setEditingObjectId(null);
  };
  const selectRoomObject = (id: string) => {
    activeTransformRef.current = null;
    selectedTargetRef.current = `object:${id}`;
    setEditingIndex(null);
    setEditingObjectId(id);
  };
  const beginFurnitureDrag = (index: number, clientX: number) => {
    selectSeat(index);
    activeTransformRef.current = `seat:${index}`;
    lastPointerXRef.current = clientX;
  };
  const beginRoomObjectTransform = (id: string, clientX: number) => {
    selectRoomObject(id);
    activeTransformRef.current = `object:${id}`;
    lastPointerXRef.current = clientX;
  };
  const moveFurniture = useCallback((target: string, x: number, z: number) => {
    if (target.startsWith("seat:")) {
      const index = Number(target.slice(5));
      setLayout((current) => ({ ...current, positions: current.positions.map((position, seatIndex) => seatIndex === index ? [x, 0, z] : position) }));
    } else {
      const id = target.slice(7);
      setLayout((current) => {
        const movingObject = current.objects.find((object) => object.id === id);
        if (!movingObject) return current;
        if (isFloorObject(movingObject)) {
          const radius = getRoomObjectRadius(movingObject.kind);
          const overlapsAnotherObject = current.objects.some((other) => other.id !== id && isFloorObject(other)
            && Math.hypot(other.position[0] - x, other.position[2] - z) < radius + getRoomObjectRadius(other.kind) + 0.12);
          if (overlapsAnotherObject) return current;
        }
        return { ...current, objects: current.objects.map((object) => object.id === id ? { ...object, position: [x, object.position[1], z] } : object) };
      });
    }
  }, []);
  const rotateSelected = useCallback((amount: number) => {
    const target = selectedTargetRef.current;
    if (!target) return;
    if (target.startsWith("seat:")) {
      const index = Number(target.slice(5));
      setLayout((current) => ({ ...current, rotations: current.rotations.map((value, seatIndex) => seatIndex === index ? value + amount : value) }));
    } else {
      const id = target.slice(7);
      setLayout((current) => ({ ...current, objects: current.objects.map((object) => object.id === id ? { ...object, rotation: object.rotation + amount } : object) }));
    }
  }, []);
  const nudgeSelected = useCallback((x: number, z: number) => {
    const target = selectedTargetRef.current;
    if (!target) return;
    const position = target.startsWith("seat:") ? layout.positions[Number(target.slice(5))] : layout.objects.find((object) => object.id === target.slice(7))?.position;
    if (!position) return;
    moveFurniture(target, Math.max(-layout.width / 2 + 0.8, Math.min(layout.width / 2 - 0.8, position[0] + x)), Math.max(-layout.depth / 2 + 0.8, Math.min(layout.depth / 2 - 0.8, position[2] + z)));
  }, [layout, moveFurniture]);
  const keyboardActionsRef = useRef({ nudgeSelected, rotateSelected });
  keyboardActionsRef.current = { nudgeSelected, rotateSelected };
  const resetLayout = () => {
    activeTransformRef.current = null;
    selectedTargetRef.current = null;
    activeTransformRef.current = null;
    setEditingIndex(null);
    setEditingObjectId(null);
    setLayout(baseLayout);
    try { window.localStorage.removeItem(layoutKey); } catch { /* No action needed. */ }
  };
  const copyLayout = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(layout, null, 2));
      setLayoutCopied(true);
      window.setTimeout(() => setLayoutCopied(false), 1800);
    } catch { setLayoutCopied(false); }
  };
  useEffect(() => {
    if (!editorOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && ["INPUT", "SELECT", "TEXTAREA"].includes(event.target.tagName)) return;
      const key = event.key.toLowerCase();
      if (key === "g") { event.preventDefault(); setEditorTool("move"); }
      else if (key === "r") { event.preventDefault(); setEditorTool("rotate"); }
      else if (key === "escape") { setEditorTool("select"); activeTransformRef.current = null; }
      else if (selectedTargetRef.current !== null && key === "arrowleft") { event.preventDefault(); keyboardActionsRef.current.nudgeSelected(-0.25, 0); }
      else if (selectedTargetRef.current !== null && key === "arrowright") { event.preventDefault(); keyboardActionsRef.current.nudgeSelected(0.25, 0); }
      else if (selectedTargetRef.current !== null && key === "arrowup") { event.preventDefault(); keyboardActionsRef.current.nudgeSelected(0, -0.25); }
      else if (selectedTargetRef.current !== null && key === "arrowdown") { event.preventDefault(); keyboardActionsRef.current.nudgeSelected(0, 0.25); }
      else if (selectedTargetRef.current !== null && key === "q") { event.preventDefault(); keyboardActionsRef.current.rotateSelected(-Math.PI / 12); }
      else if (selectedTargetRef.current !== null && key === "e") { event.preventDefault(); keyboardActionsRef.current.rotateSelected(Math.PI / 12); }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [editorOpen]);
  const styleOptions: SeatStyle[] = theme === "library" ? ["library-chair", "library-armchair", "library-bench", "sofa"] : theme === "cafe" ? ["cafe-stool", "cafe-backless-stool", "cafe-chair", "sofa"] : ["desk", "reading-chair", "school-chair", "school-stool", "sofa"];
  const styleNames: Record<SeatStyle, string> = { desk: "机", sofa: "ソファ", "reading-chair": "読書椅子", "library-chair": "図書椅子", "library-armchair": "肘掛け椅子", "library-bench": "ベンチ", "cafe-stool": "背もたれ付きスツール", "cafe-backless-stool": "背もたれなしスツール", "cafe-chair": "カフェ椅子", "school-chair": "学習椅子", "school-stool": "スツール" };
  const objectNames: Record<RoomObjectKind, string> = { "pod-rug": "グループラグ", "library-table": "図書室テーブル", "garden-table": "ローテーブル", "evening-table": "学習テーブル", "cafe-table": "カフェテーブル", "cafe-counter": "カウンター", plant: "観葉植物", planter: "プランター", "wall-feature": "壁面ディスプレイ", "back-shelf": "奥の棚", "side-shelf": "横の棚", "floor-lamp": "フロアランプ", "side-table": "サイドテーブル", "book-cart": "本のワゴン", "storage-cabinet": "収納棚", notebook: "ノート", "book-stack": "本の束", "open-book": "開いた本", mug: "マグカップ", "pencil-cup": "ペン立て", "desk-lamp": "デスクライト", "table-clock": "置き時計", "small-plant": "卓上植物", "water-bottle": "水筒", tablet: "タブレット", "paper-stack": "プリント", eraser: "消しゴム", "sticky-notes": "付箋", headphones: "ヘッドホン", globe: "地球儀", "water-dispenser": "給水器", "coat-rack": "コート掛け", "umbrella-stand": "傘立て", "wall-clock": "壁掛け時計", "notice-board": "掲示板", "framed-art": "額入り風景", "menu-sign": "案内ボード", "tissue-box": "ティッシュ箱", "napkin-holder": "ナプキン立て", "low-bookcase": "低い本棚", "rolling-whiteboard": "移動式ホワイトボード", "recycling-station": "分別ボックス", "magazine-rack": "雑誌ラック", "coffee-station": "給茶台", "shoe-cubby": "靴・スリッパ棚", "filing-cabinet": "ファイルキャビネット", "mobile-drawer": "キャスター付き引き出し", printer: "プリンター", "paper-shredder": "シュレッダー", "room-divider": "間仕切りパネル", "bag-rack": "荷物掛け", "plant-stand": "植木台", "book-return-bin": "返却ボックス", "dictionary-stand": "辞書スタンド", "reading-screen": "卓上目隠しパネル", "wall-sconce": "壁付け照明", "charging-dock": "充電台", "stationery-tray": "文具トレー", calculator: "電卓" };
  const positions = layout.positions;
  const framing = Math.max(layout.width, layout.depth);
  const cameraDistance = framing * 1.5;
  return (
    <div className="room-scene-root">
      <div className="room-canvas-wrap" aria-label="3Dの自習室">
      <Canvas frameloop="demand" shadows={false} dpr={[1, 1.25]} camera={{ position: [cameraDistance * 0.72, cameraDistance * 0.88, cameraDistance], fov: seats.length > 4 ? 50 : 34 }} fallback={<div className="room-canvas-loading" role="status">この端末では3D表示を利用できません。別の端末またはブラウザでお試しください。</div>}>
        <color attach="background" args={[colors.background]} />
        <ambientLight intensity={theme === "library" ? 1.35 : 1.6} color="#ffffff" />
        <directionalLight position={[-4, 8, 5]} intensity={1.9} color="#fffdf4" />
        <RoomCameraControls width={layout.width} depth={layout.depth} editorOpen={editorOpen} activeTransformRef={activeTransformRef} />
        <RoomLayoutDragController enabled={editorOpen} tool={editorTool} activeTransformRef={activeTransformRef} lastPointerXRef={lastPointerXRef} width={layout.width} depth={layout.depth} onMove={moveFurniture} onRotate={rotateSelected} />
        <RoomProps theme={theme} width={layout.width} depth={layout.depth} />
        {layout.objects.map((object) => <RoomObjectModel key={object.id} object={object} theme={theme} width={layout.width} depth={layout.depth} selected={editingObjectId === object.id} editorActive={editorOpen} editorTool={editorTool} onSelect={() => selectRoomObject(object.id)} onTransformStart={(clientX) => beginRoomObjectTransform(object.id, clientX)} />)}
        {positions.map((position, index) => {
          const seat = seats[index];
          if (!seat) return null;
          return <Desk key={seat} seat={seat} label={getSeatLabel(theme, index, layout.seatStyles[index])} position={position} rotation={layout.rotations[index]} theme={theme} seatStyle={layout.seatStyles[index]} selected={selectedSeat === seat || editingIndex === index} occupied={busySeats.includes(seat)} editorActive={editorOpen} onEditPointerDown={(clientX) => beginFurnitureDrag(index, clientX)} editorTool={editorTool} onEditSelect={() => selectSeat(index)} onClick={() => onSelectSeat(seat)} />;
        })}
        {positions.map((position, index) => busySeats.includes(seats[index]) && seats[index] !== selectedSeat
          ? <Avatar key={`member-${seats[index]}`} position={position} rotation={layout.rotations[index]} sitting seatStyle={layout.seatStyles[index]} color={index % 2 ? "#d0a66f" : "#8b9e83"} />
          : null)}
        <Avatar position={selectedSeat ? positions[Math.max(0, seats.indexOf(selectedSeat))] : waitingPosition} rotation={selectedSeat ? layout.rotations[Math.max(0, seats.indexOf(selectedSeat))] : 0} sitting={selectedSeat !== null} seatStyle={selectedSeat ? layout.seatStyles[Math.max(0, seats.indexOf(selectedSeat))] : "desk"} color="#d49a78" />
      </Canvas>
      <button type="button" className="scene-camera-reset" onClick={() => window.dispatchEvent(new Event("room-camera-reset"))}>視点を戻す</button>
      <div className="scene-instruction">{editorOpen ? "選択: タップ · 移動: G · 回転: R · 視点: 中ボタンで回転 / 右ボタンで移動" : "空席をタップして着席 · ドラッグで視点移動 · ピンチで拡大"}</div>
      </div>
      <div className={`room-layout-editor ${editorOpen ? "is-open" : ""}`}>
        {!editorOpen ? <button type="button" className="layout-editor-trigger" onClick={() => setEditorOpen(true)}>✎ 部屋を編集</button> : <section className="layout-editor-panel" aria-label="部屋のレイアウト編集">
          <div className="layout-editor-heading"><div><b>部屋のレイアウト</b><small>{editorTool === "select" ? "選択モード" : editorTool === "move" ? "移動モード · ドラッグ" : "回転モード · 横にドラッグ"}</small></div><button type="button" onClick={() => { activeTransformRef.current = null; setEditingIndex(null); setEditingObjectId(null); selectedTargetRef.current = null; setEditorOpen(false); }}>閉じる</button></div>
          <div className="layout-editor-tools" role="toolbar" aria-label="編集ツール"><button type="button" className={editorTool === "select" ? "active" : ""} onClick={() => { activeTransformRef.current = null; setEditorTool("select"); }}>選択 <kbd>Esc</kbd></button><button type="button" className={editorTool === "move" ? "active" : ""} onClick={() => setEditorTool("move")}>移動 <kbd>G</kbd></button><button type="button" className={editorTool === "rotate" ? "active" : ""} onClick={() => setEditorTool("rotate")}>回転 <kbd>R</kbd></button></div>
          <p className="layout-editor-section-label">席</p>
          <div className="layout-editor-seat-list" aria-label="編集する席を選ぶ">{seats.map((seat, index) => <button type="button" key={seat} className={editingIndex === index ? "active" : ""} disabled={busySeats.includes(seat)} onClick={() => selectSeat(index)} aria-label={`${index + 1}番の席を編集`}>{index + 1}</button>)}</div>
          <p className="layout-editor-section-label">部屋のオブジェクト</p>
          <div className="layout-editor-object-list">{layout.objects.map((object) => <button type="button" key={object.id} className={editingObjectId === object.id ? "active" : ""} onClick={() => selectRoomObject(object.id)}>{objectNames[object.kind]}</button>)}</div>
          {editingIndex !== null ? <div className="layout-editor-controls">
            <label>席の家具<select value={layout.seatStyles[editingIndex]} onChange={(event) => setLayout((current) => ({ ...current, seatStyles: current.seatStyles.map((style, index) => index === editingIndex ? event.target.value as SeatStyle : style) }))}>{styleOptions.map((style) => <option key={style} value={style}>{styleNames[style]}</option>)}</select></label>
            <div className="layout-editor-actions"><button type="button" onClick={() => rotateSelected(-Math.PI / 4)}>↶ 45°</button><button type="button" onClick={() => rotateSelected(Math.PI / 4)}>↷ 45°</button><button type="button" onClick={copyLayout}>{layoutCopied ? "コピー済み" : "配置をコピー"}</button><button type="button" className="layout-reset" onClick={resetLayout}>初期配置</button></div>
          </div> : editingObjectId !== null ? <div className="layout-editor-controls"><p className="layout-editor-note">{objectNames[layout.objects.find((object) => object.id === editingObjectId)?.kind ?? "wall-feature"]}を移動・回転できます。</p><div className="layout-editor-actions"><button type="button" onClick={() => rotateSelected(-Math.PI / 4)}>↶ 45°</button><button type="button" onClick={() => rotateSelected(Math.PI / 4)}>↷ 45°</button><button type="button" onClick={copyLayout}>{layoutCopied ? "コピー済み" : "配置をコピー"}</button><button type="button" className="layout-reset" onClick={resetLayout}>初期配置</button></div></div> : <p className="layout-editor-note">席かオブジェクトを選択してください。移動・回転ツールで編集できます。</p>}
          <p className={`layout-editor-saved is-${layoutSaveStatus}`}>{layoutSaveStatus === "saved" ? "保存済み · この端末に保存" : layoutSaveStatus === "error" ? "保存できません · ブラウザの保存設定を確認" : "保存状態を確認中"}</p>
        </section>}
      </div>
    </div>
  );
}

function RoomLayoutDragController({ enabled, tool, activeTransformRef, lastPointerXRef, width, depth, onMove, onRotate }: { enabled: boolean; tool: EditorTool; activeTransformRef: { current: string | null }; lastPointerXRef: { current: number }; width: number; depth: number; onMove: (target: string, x: number, z: number) => void; onRotate: (amount: number) => void }) {
  const { camera, gl, invalidate } = useThree();
  const raycaster = useMemo(() => new Raycaster(), []);
  const pointer = useMemo(() => new Vector2(), []);
  const plane = useMemo(() => new Plane(new Vector3(0, 1, 0), 0), []);
  const hit = useMemo(() => new Vector3(), []);
  useEffect(() => {
    if (!enabled) return;
    const handleMove = (event: PointerEvent) => {
      const target = activeTransformRef.current;
      if (target === null) return;
      if (tool === "rotate") {
        const deltaX = event.clientX - lastPointerXRef.current;
        lastPointerXRef.current = event.clientX;
        if (deltaX) onRotate(deltaX * 0.012);
        return;
      }
      if (tool !== "move") return;
      const bounds = gl.domElement.getBoundingClientRect();
      pointer.set(((event.clientX - bounds.left) / bounds.width) * 2 - 1, -((event.clientY - bounds.top) / bounds.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      if (!raycaster.ray.intersectPlane(plane, hit)) return;
      onMove(target, Math.max(-width / 2 + 0.8, Math.min(width / 2 - 0.8, hit.x)), Math.max(-depth / 2 + 0.8, Math.min(depth / 2 - 0.8, hit.z)));
    };
    const handleUp = () => { activeTransformRef.current = null; document.body.style.cursor = ""; invalidate(); };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, [activeTransformRef, camera, depth, enabled, gl, hit, invalidate, lastPointerXRef, onMove, onRotate, plane, pointer, raycaster, tool, width]);
  return null;
}

function RoomCameraControls({ width, depth, editorOpen, activeTransformRef }: { width: number; depth: number; editorOpen: boolean; activeTransformRef: { current: string | null } }) {
  const { camera, gl, invalidate } = useThree();
  const controls = useMemo(() => new OrbitControls(camera, gl.domElement), [camera, gl.domElement]);

  useEffect(() => {
    const onChange = () => invalidate();
    const resetView = () => {
      controls.reset();
      controls.update();
      invalidate();
    };
    controls.target.set(0, 0.6, 0);
    controls.enabled = !editorOpen;
    controls.saveState();
    controls.enableDamping = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.mouseButtons.LEFT = editorOpen ? null : MOUSE.ROTATE;
    controls.mouseButtons.MIDDLE = editorOpen ? MOUSE.ROTATE : MOUSE.DOLLY;
    controls.mouseButtons.RIGHT = MOUSE.PAN;
    controls.minDistance = 4.5;
    controls.maxDistance = Math.max(30, Math.max(width, depth) * 2.5);
    controls.minPolarAngle = 0.48;
    controls.maxPolarAngle = 1.28;
    controls.touches.ONE = TOUCH.ROTATE;
    controls.touches.TWO = TOUCH.DOLLY_PAN;
    controls.addEventListener("change", onChange);
    window.addEventListener("room-camera-reset", resetView);
    controls.update();
    invalidate();
    return () => {
      controls.removeEventListener("change", onChange);
      window.removeEventListener("room-camera-reset", resetView);
      controls.dispose();
    };
  }, [controls, depth, editorOpen, invalidate, width]);

  useFrame(() => { controls.enabled = !editorOpen && activeTransformRef.current === null; controls.update(); });
  return null;
}

function RoomProps({ theme, width, depth }: { theme: RoomTheme; width: number; depth: number }) {
  const colors = themeColors[theme];
  const backZ = -depth / 2 + 0.07;
  return <>
    {/* Room shell: floor + two perpendicular walls only. No ceiling or third wall. */}
    <mesh position={[0, -0.18, 0]} receiveShadow><boxGeometry args={[width, 0.3, depth]} /><meshStandardMaterial color={colors.floor} /></mesh>
    <FloorDetails theme={theme} width={width} depth={depth} />
    <mesh position={[0, 1.28, backZ]}><boxGeometry args={[width, 2.8, 0.14]} /><meshStandardMaterial color={colors.wall} /></mesh>
    <mesh position={[width / 2 - 0.07, 1.28, 0]}><boxGeometry args={[0.14, 2.8, depth]} /><meshStandardMaterial color={colors.wall} /></mesh>
  </>;
}

function RoomObjectModel({ object, theme, width, depth, selected, editorActive, editorTool, onSelect, onTransformStart }: { object: RoomObject; theme: RoomTheme; width: number; depth: number; selected: boolean; editorActive: boolean; editorTool: EditorTool; onSelect: () => void; onTransformStart: (clientX: number) => void }) {
  const colors = themeColors[theme];
  const model = object.kind === "pod-rug" ? <group>
    <mesh position={[0, 0.018, 0]} receiveShadow><boxGeometry args={[object.footprint?.[0] ?? 2.8, 0.035, object.footprint?.[1] ?? 2.8]} /><meshStandardMaterial color={colors.rug} /></mesh>
    <mesh position={[0, 0.037, 0]}><boxGeometry args={[(object.footprint?.[0] ?? 2.8) - 0.14, 0.006, (object.footprint?.[1] ?? 2.8) - 0.14]} /><meshStandardMaterial color={theme === "cafe" ? "#c7ae8f" : theme === "library" ? "#b9c1b4" : "#d3d2bd"} /></mesh>
  </group>
    : object.kind === "library-table" ? <SharedLibraryTable position={[0, 0, 0]} />
    : object.kind === "garden-table" ? <HomeCoffeeTable position={[0, 0, 0]} />
      : object.kind === "evening-table" ? <EveningPodTable position={[0, 0, 0]} />
        : object.kind === "cafe-table" ? <CafeTable position={[0, 0, 0]} />
          : object.kind === "cafe-counter" ? <CafeCounter position={[0, 0, 0]} />
            : object.kind === "plant" ? <Plant position={[0, 0, 0]} />
              : object.kind === "planter" ? <Planter position={[0, 0, 0]} />
              : object.kind === "wall-feature" ? <StudyWallFeature theme={theme} />
                  : object.kind === "back-shelf" ? <mesh><boxGeometry args={[width - 0.18, 0.16, 0.06]} /><meshStandardMaterial color={colors.shelf} /></mesh>
                    : object.kind === "side-shelf" ? <mesh><boxGeometry args={[0.06, 0.16, depth - 0.25]} /><meshStandardMaterial color={colors.shelf} /></mesh>
                      : object.kind === "floor-lamp" ? <FloorLamp theme={theme} />
                        : object.kind === "side-table" ? <SmallSideTable theme={theme} />
                          : object.kind === "book-cart" ? <BookCart theme={theme} />
                            : object.kind === "storage-cabinet" ? <StorageCabinet theme={theme} />
                              : <RoomDetailModel object={object} theme={theme} />;
  return <group position={object.position} rotation={[0, object.rotation, 0]} onPointerDown={(event) => {
    if (!editorActive) return;
    event.stopPropagation();
    onSelect();
    if (editorTool !== "select") onTransformStart(event.clientX);
  }} onClick={(event) => { if (editorActive) { event.stopPropagation(); onSelect(); } }} onPointerOver={() => { if (editorActive) document.body.style.cursor = editorTool === "move" ? "grab" : editorTool === "rotate" ? "ew-resize" : "pointer"; }} onPointerOut={() => { if (editorActive) document.body.style.cursor = ""; }}>
    {model}
    {editorActive && selected && editorTool === "move" && <group position={[0, 0.1, 0]}>
      <mesh position={[0.55, 0, 0]} rotation={[0, 0, -Math.PI / 2]}><cylinderGeometry args={[0.035, 0.035, 0.9, 8]} /><meshBasicMaterial color="#c95d46" /></mesh>
      <mesh position={[1.08, 0, 0]} rotation={[0, 0, -Math.PI / 2]}><coneGeometry args={[0.13, 0.26, 8]} /><meshBasicMaterial color="#c95d46" /></mesh>
      <mesh position={[0, 0, 0.55]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.035, 0.035, 0.9, 8]} /><meshBasicMaterial color="#4f87a0" /></mesh>
      <mesh position={[0, 0, 1.08]} rotation={[Math.PI / 2, 0, 0]}><coneGeometry args={[0.13, 0.26, 8]} /><meshBasicMaterial color="#4f87a0" /></mesh>
    </group>}
    {editorActive && selected && editorTool === "rotate" && <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}><torusGeometry args={[1, 0.035, 8, 36]} /><meshBasicMaterial color="#c28745" /></mesh>}
  </group>;
}

function SharedLibraryTable({ position, long = false }: { position: SeatPosition; long?: boolean }) {
  const width = long ? 3.1 : 2.35;
  return <group>
    <group position={position}>
    <mesh position={[0, 0.78, 0]} castShadow><boxGeometry args={[width, 0.14, long ? 1.55 : 1.2]} /><meshStandardMaterial color="#88745e" /></mesh>
    {[-width / 2 + 0.16, width / 2 - 0.16].map((x) => [-0.55, 0.55].map((z) => <mesh key={`${x}-${z}`} position={[x, 0.38, z]}><boxGeometry args={[0.1, 0.72, 0.1]} /><meshStandardMaterial color="#75634f" /></mesh>))}
    <mesh position={[0, 0.12, 0]}><boxGeometry args={[width - 0.25, 0.1, 0.98]} /><meshStandardMaterial color="#75634f" /></mesh>
    </group>
  </group>;
}

function HomeCoffeeTable({ position }: { position: SeatPosition }) {
  return <group position={position}>
    <mesh position={[0, 0.38, 0]} castShadow><boxGeometry args={[1.15, 0.12, 0.72]} /><meshStandardMaterial color="#a77f59" /></mesh>
    {[-0.43, 0.43].map((x) => [-0.23, 0.23].map((z) => <mesh key={`${x}-${z}`} position={[x, 0.18, z]}><boxGeometry args={[0.08, 0.38, 0.08]} /><meshStandardMaterial color="#8a684c" /></mesh>))}
    <mesh position={[0, 0.46, 0]}><boxGeometry args={[0.38, 0.025, 0.23]} /><meshStandardMaterial color="#e3d1ad" /></mesh>
  </group>;
}

function EveningPodTable({ position, long = false }: { position: SeatPosition; long?: boolean }) {
  const width = long ? 2.1 : 1.45;
  const depth = long ? 1.0 : 0.86;
  return <group position={position}>
    <mesh position={[0, 0.72, 0]} castShadow><boxGeometry args={[width, 0.12, depth]} /><meshStandardMaterial color="#9b805f" /></mesh>
    {[-width / 2 + 0.12, width / 2 - 0.12].map((x) => [-depth / 2 + 0.12, depth / 2 - 0.12].map((z) => <mesh key={`${x}-${z}`} position={[x, 0.36, z]}><boxGeometry args={[0.09, 0.68, 0.09]} /><meshStandardMaterial color="#75634f" /></mesh>))}
    <mesh position={[0, 0.12, 0]}><boxGeometry args={[width - 0.3, 0.08, depth - 0.3]} /><meshStandardMaterial color="#75634f" /></mesh>
  </group>;
}

function CafeTable({ position, long = false }: { position: SeatPosition; long?: boolean }) {
  if (long) return <group position={position}>
    <mesh position={[0, 0.76, 0]} castShadow><boxGeometry args={[2.8, 0.12, 1.1]} /><meshStandardMaterial color="#916746" /></mesh>
    {[-0.9, 0.9].map((x) => <mesh key={x} position={[x, 0.38, 0]}><boxGeometry args={[0.12, 0.72, 0.85]} /><meshStandardMaterial color="#76523d" /></mesh>)}
  </group>;
  return <group position={position}>
    <mesh position={[0, 0.72, 0]} castShadow><cylinderGeometry args={[0.65, 0.65, 0.1, 20]} /><meshStandardMaterial color="#916746" /></mesh>
    <mesh position={[0, 0.38, 0]}><cylinderGeometry args={[0.11, 0.16, 0.62, 10]} /><meshStandardMaterial color="#76523d" /></mesh>
    <mesh position={[0, 0.09, 0]}><cylinderGeometry args={[0.36, 0.36, 0.08, 16]} /><meshStandardMaterial color="#76523d" /></mesh>
  </group>;
}

function StudyWallFeature({ theme }: { theme: RoomTheme }) {
  if (theme === "library") return <group>
    <mesh position={[0, 1.57, -2.275]}><boxGeometry args={[4.9, 1.9, 0.045]} /><meshStandardMaterial color="#a9977d" /></mesh>
    <mesh position={[0, 1.57, -2.245]}><boxGeometry args={[4.72, 1.72, 0.025]} /><meshStandardMaterial color="#736b53" /></mesh>
    {[0.82, 1.43, 2.04].map((y) => <group key={y}>
      <mesh position={[0, y, -2.19]}><boxGeometry args={[4.82, 0.075, 0.16]} /><meshStandardMaterial color="#8b765e" /></mesh>
      {Array.from({ length: 14 }, (_, index) => <mesh key={index} position={[-2.12 + index * 0.32, y + 0.2 + (index % 3) * 0.025, -2.15]} rotation={[0, 0, ((index % 3) - 1) * 0.035]}><boxGeometry args={[0.22, 0.32 + (index % 2) * 0.08, 0.11]} /><meshStandardMaterial color={["#8b9a80", "#c0a178", "#ad8066", "#7f9290", "#d2bd91"][(index + Math.round(y)) % 5]} /></mesh>)}
    </group>)}
    {[-2.35, 2.35].map((x) => <mesh key={x} position={[x, 1.57, -2.14]}><boxGeometry args={[0.08, 1.85, 0.15]} /><meshStandardMaterial color="#8b765e" /></mesh>)}
  </group>;
  if (theme === "cafe") return <group>
    <mesh position={[-2.2, 1.62, -2.265]}><boxGeometry args={[1.25, 1.45, 0.06]} /><meshStandardMaterial color="#69513e" /></mesh>
    <mesh position={[-2.2, 1.62, -2.225]}><boxGeometry args={[1.08, 1.28, 0.025]} /><meshStandardMaterial color="#485446" /></mesh>
    {[1.98, 1.7, 1.42, 1.14].map((y, i) => <mesh key={y} position={[-2.2, y, -2.205]}><boxGeometry args={[i === 0 ? 0.42 : 0.72 - (i % 2) * 0.12, 0.035, 0.018]} /><meshBasicMaterial color="#e7d5b6" /></mesh>)}
    <mesh position={[1.3, 1.62, -2.265]}><boxGeometry args={[1.45, 1.5, 0.055]} /><meshStandardMaterial color="#d9c7ad" transparent opacity={0.68} /></mesh>
    {[0.62, 1.3, 1.98].map((x) => <mesh key={x} position={[x, 1.62, -2.22]}><boxGeometry args={[0.055, 1.56, 0.075]} /><meshStandardMaterial color="#916746" /></mesh>)}
    {[-1, 1].map((side) => <mesh key={side} position={[1.3, 1.62 + side * 0.75, -2.22]}><boxGeometry args={[1.5, 0.055, 0.075]} /><meshStandardMaterial color="#916746" /></mesh>)}
  </group>;
  if (theme === "evening") return <group>
    <mesh position={[0, 1.53, -2.265]}><boxGeometry args={[4.85, 1.72, 0.06]} /><meshStandardMaterial color="#826f53" /></mesh>
    <mesh position={[0, 1.53, -2.225]}><boxGeometry args={[4.62, 1.49, 0.025]} /><meshStandardMaterial color="#eef0df" /></mesh>
    <mesh position={[0, 0.72, -2.19]}><boxGeometry args={[4.9, 0.08, 0.18]} /><meshStandardMaterial color="#927858" /></mesh>
    {[-1.55, -0.75, 0.1, 0.95, 1.65].map((x, index) => <mesh key={x} position={[x, 1.58 - (index % 2) * 0.24, -2.2]}><boxGeometry args={[0.055, 0.035, 0.018]} /><meshBasicMaterial color={["#899c79", "#d09a71", "#c0ae78"][index % 3]} /></mesh>)}
    <mesh position={[2.75, 2.08, -2.26]}><circleGeometry args={[0.3, 16]} /><meshStandardMaterial color="#bd9e6e" /></mesh>
    <mesh position={[2.75, 2.08, -2.235]}><circleGeometry args={[0.24, 16]} /><meshStandardMaterial color="#f2eddd" /></mesh>
    <mesh position={[2.75, 2.08, -2.21]}><boxGeometry args={[0.018, 0.32, 0.016]} /><meshBasicMaterial color="#63705f" /></mesh>
  </group>;
  const width = theme === "garden" ? 3.2 : 5.2;
  return <group>
    <mesh position={[0, 1.55, -2.265]}><boxGeometry args={[width, 1.8, 0.055]} /><meshStandardMaterial color={theme === "garden" ? "#b7cbb3" : "#cbd9c6"} transparent opacity={0.6} /></mesh>
    {[-width / 2, 0, width / 2].map((x) => <mesh key={x} position={[x, 1.55, -2.22]}><boxGeometry args={[0.065, 1.88, 0.08]} /><meshStandardMaterial color={theme === "garden" ? "#91a47b" : "#a9b7a3"} /></mesh>)}
    {[-1, 1].map((y) => <mesh key={y} position={[0, 1.55 + y * 0.9, -2.22]}><boxGeometry args={[width + 0.08, 0.065, 0.08]} /><meshStandardMaterial color={theme === "garden" ? "#91a47b" : "#a9b7a3"} /></mesh>)}
    {theme === "garden" && <>
      <mesh position={[0, 0.58, -2.17]}><boxGeometry args={[3.35, 0.09, 0.18]} /><meshStandardMaterial color="#9b7653" /></mesh>
      {[-1.82, 1.82].map((x) => <group key={x} position={[x, 1.5, -2.18]}>
        <mesh position={[0, 0, 0]}><boxGeometry args={[0.28, 1.7, 0.035]} /><meshStandardMaterial color="#d8c4a8" transparent opacity={0.78} /></mesh>
        <mesh position={[Math.sign(x) * 0.09, 0, 0.015]}><boxGeometry args={[0.035, 1.7, 0.045]} /><meshStandardMaterial color="#b39b7a" /></mesh>
      </group>)}
    </>}
  </group>;
}

function CafeCounter({ position }: { position: SeatPosition }) {
  return <group position={position}>
    {/* カウンター天板は空け、学習中の物を置かない。 */}
    <mesh position={[0, 0.83, -0.72]} castShadow><boxGeometry args={[3.2, 0.16, 0.62]} /><meshStandardMaterial color="#916746" /></mesh>
    <mesh position={[0, 0.735, -0.405]}><boxGeometry args={[3.22, 0.035, 0.025]} /><meshStandardMaterial color="#d0a875" /></mesh>
    {[-1.58, 1.58].map((x) => <mesh key={`end-${x}`} position={[x, 0.83, -0.72]}><boxGeometry args={[0.035, 0.16, 0.64]} /><meshStandardMaterial color="#c19668" /></mesh>)}
    <mesh position={[0, 0.35, -0.72]}><boxGeometry args={[3.02, 0.68, 0.48]} /><meshStandardMaterial color="#76523d" /></mesh>
    <mesh position={[0, 0.72, -0.46]}><boxGeometry args={[3.02, 0.065, 0.08]} /><meshStandardMaterial color="#b8895e" /></mesh>
    {[-1.05, 0, 1.05].map((x) => <group key={x}>
      <mesh position={[x, 0.38, -0.468]}><boxGeometry args={[0.88, 0.46, 0.026]} /><meshStandardMaterial color="#9b704e" /></mesh>
      <mesh position={[x, 0.38, -0.448]}><boxGeometry args={[0.74, 0.32, 0.018]} /><meshStandardMaterial color="#805b40" /></mesh>
      <mesh position={[x - 0.42, 0.38, -0.435]}><boxGeometry args={[0.035, 0.5, 0.025]} /><meshStandardMaterial color="#c09363" /></mesh>
      <mesh position={[x + 0.42, 0.38, -0.435]}><boxGeometry args={[0.035, 0.5, 0.025]} /><meshStandardMaterial color="#c09363" /></mesh>
    </group>)}
    <mesh position={[0, 0.055, -0.455]}><boxGeometry args={[3.02, 0.11, 0.08]} /><meshStandardMaterial color="#5f4938" /></mesh>
    <mesh position={[0, 0.12, -0.41]}><boxGeometry args={[2.85, 0.035, 0.035]} /><meshStandardMaterial color="#bd9163" /></mesh>
    {[-1.35, -0.68, 0, 0.68, 1.35].map((x) => <mesh key={x} position={[x, 0.35, -0.465]}><boxGeometry args={[0.035, 0.55, 0.035]} /><meshStandardMaterial color="#a27652" /></mesh>)}
  </group>;
}

function FloorDetails({ theme, width, depth }: { theme: RoomTheme; width: number; depth: number }) {
  const seam = theme === "garden" ? "#b9aa8c" : theme === "library" ? "#b5b3a8" : "#b5c0b1";
  if (theme === "cafe") return <group>
    {Array.from({ length: Math.floor(width / 0.9) }, (_, i) => -width / 2 + (i + 1) * 0.9).map((x) => <mesh key={`x-${x}`} position={[x, -0.024, 0]}><boxGeometry args={[0.018, 0.008, depth - 0.3]} /><meshBasicMaterial color="#ae9578" /></mesh>)}
    {Array.from({ length: Math.floor(depth / 0.9) }, (_, i) => -depth / 2 + (i + 1) * 0.9).map((z) => <mesh key={`z-${z}`} position={[0, -0.023, z]}><boxGeometry args={[width - 0.3, 0.008, 0.018]} /><meshBasicMaterial color="#ae9578" /></mesh>)}
  </group>;
  return <group>
    {Array.from({ length: Math.floor(depth / 0.55) }, (_, i) => -depth / 2 + (i + 1) * 0.55).map((z) => <mesh key={z} position={[0, -0.024, z]}><boxGeometry args={[width - 0.3, 0.008, 0.018]} /><meshBasicMaterial color={seam} /></mesh>)}
    {Array.from({ length: Math.floor(width / 1.35) }, (_, i) => -width / 2 + (i + 1) * 1.35).map((x) => <mesh key={`joint-${x}`} position={[x, -0.023, 0]}><boxGeometry args={[0.016, 0.008, 0.54]} /><meshBasicMaterial color={seam} /></mesh>)}
  </group>;
}

function RoomDetailModel({ object, theme }: { object: RoomObject; theme: RoomTheme }) {
  const kind = object.kind;
  const paper = theme === "cafe" ? "#efe3cf" : "#f1eddf";
  const wood = theme === "cafe" ? "#8a6040" : theme === "library" ? "#806f58" : "#917a58";
  if (kind === "room-divider" || kind === "reading-screen") return <group>
    <mesh position={[0, kind === "room-divider" ? 0.88 : 0.42, 0]} castShadow><boxGeometry args={[kind === "room-divider" ? 1.4 : 1.12, kind === "room-divider" ? 1.72 : 0.82, 0.12]} /><meshStandardMaterial color={kind === "room-divider" ? (theme === "cafe" ? "#917762" : "#87917d") : "#c8c2ae"} /></mesh>
    <mesh position={[0, kind === "room-divider" ? 0.88 : 0.42, 0.07]}><boxGeometry args={[kind === "room-divider" ? 1.25 : 0.97, kind === "room-divider" ? 1.56 : 0.66, 0.025]} /><meshStandardMaterial color={kind === "room-divider" ? "#b8b39d" : "#e2ddce"} /></mesh>
    {[-0.53, 0.53].map((x) => <mesh key={x} position={[x, 0.09, 0]}><boxGeometry args={[0.12, 0.18, 0.44]} /><meshStandardMaterial color="#746b58" /></mesh>)}
  </group>;
  if (kind === "shoe-cubby" || kind === "filing-cabinet" || kind === "mobile-drawer") return <group>
    <mesh position={[0, kind === "shoe-cubby" ? 0.36 : 0.44, 0]} castShadow><boxGeometry args={[kind === "filing-cabinet" ? 0.76 : 0.88, kind === "shoe-cubby" ? 0.68 : 0.84, 0.55]} /><meshStandardMaterial color={kind === "filing-cabinet" ? "#85877c" : wood} /></mesh>
    {Array.from({ length: kind === "shoe-cubby" ? 2 : 3 }, (_, row) => <group key={row}>
      <mesh position={[0, 0.18 + row * 0.21, 0.285]}><boxGeometry args={[kind === "filing-cabinet" ? 0.66 : 0.78, 0.18, 0.025]} /><meshStandardMaterial color={kind === "filing-cabinet" ? "#a7a69a" : "#a98b67"} /></mesh>
      <mesh position={[0, 0.18 + row * 0.21, 0.31]}><boxGeometry args={[0.16, 0.025, 0.025]} /><meshStandardMaterial color="#6e695d" /></mesh>
    </group>)}
    {kind === "shoe-cubby" && <>
      {[-0.2, 0.2].map((x, index) => <mesh key={x} position={[x, 0.18, 0.13]} rotation={[0, 0, index ? -0.08 : 0.08]}><boxGeometry args={[0.28, 0.09, 0.34]} /><meshStandardMaterial color={index ? "#8d6e56" : "#6e6759"} /></mesh>)}
      <mesh position={[0, 0.76, 0]}><boxGeometry args={[0.94, 0.06, 0.6]} /><meshStandardMaterial color="#b99a71" /></mesh>
    </>}
    {kind === "mobile-drawer" && [-0.29, 0.29].map((x) => <mesh key={x} position={[x, 0.055, 0]}><cylinderGeometry args={[0.055, 0.055, 0.08, 8]} /><meshStandardMaterial color="#5d5c55" /></mesh>)}
  </group>;
  if (kind === "printer" || kind === "paper-shredder") return <group>
    {kind === "printer" ? <>
      <mesh position={[0, 0.22, 0]} castShadow><boxGeometry args={[0.64, 0.42, 0.5]} /><meshStandardMaterial color="#d5d2c6" /></mesh>
      <mesh position={[0, 0.42, 0.19]}><boxGeometry args={[0.42, 0.045, 0.12]} /><meshStandardMaterial color="#777b72" /></mesh>
      <mesh position={[0, 0.48, -0.1]} rotation={[-0.12, 0, 0]}><boxGeometry args={[0.32, 0.018, 0.26]} /><meshStandardMaterial color="#f1eddf" /></mesh>
      <mesh position={[0.24, 0.3, 0.26]}><sphereGeometry args={[0.025, 8, 6]} /><meshStandardMaterial color="#84967a" /></mesh>
    </> : <>
      <mesh position={[0, 0.32, 0]} castShadow><boxGeometry args={[0.4, 0.62, 0.42]} /><meshStandardMaterial color="#a49b83" /></mesh>
      <mesh position={[0, 0.64, 0]}><boxGeometry args={[0.34, 0.035, 0.32]} /><meshStandardMaterial color="#625f57" /></mesh>
      <mesh position={[0, 0.55, 0.22]}><boxGeometry args={[0.22, 0.045, 0.015]} /><meshStandardMaterial color="#575953" /></mesh>
      {[-0.11, 0.11].map((x) => <mesh key={x} position={[x, 0.04, 0]}><boxGeometry args={[0.07, 0.08, 0.34]} /><meshStandardMaterial color="#615a4f" /></mesh>)}
    </>}
  </group>;
  if (kind === "bag-rack") return <group>
    <mesh position={[0, 0.88, 0]}><boxGeometry args={[1.1, 0.09, 0.12]} /><meshStandardMaterial color={wood} /></mesh>
    {[-0.44, 0, 0.44].map((x) => <group key={x}>
      <mesh position={[x, 0.47, 0]}><boxGeometry args={[0.07, 0.86, 0.07]} /><meshStandardMaterial color={wood} /></mesh>
      <mesh position={[x, 0.07, 0]}><boxGeometry args={[0.26, 0.1, 0.38]} /><meshStandardMaterial color="#70685a" /></mesh>
    </group>)}
    <mesh position={[-0.22, 0.63, 0.2]} rotation={[0, 0, -0.08]}><boxGeometry args={[0.3, 0.48, 0.18]} /><meshStandardMaterial color="#87927d" /></mesh>
  </group>;
  if (kind === "plant-stand") return <group>
    <mesh position={[0, 0.48, 0]}><cylinderGeometry args={[0.045, 0.05, 0.9, 8]} /><meshStandardMaterial color={wood} /></mesh>
    {[0.2, 0.58, 0.92].map((y, index) => <group key={y} position={[index % 2 ? 0.13 : -0.13, y, 0]}>
      <mesh position={[0, 0, 0]}><cylinderGeometry args={[0.21, 0.17, 0.08, 8]} /><meshStandardMaterial color="#9b7653" /></mesh>
      <mesh position={[0, 0.14, 0]}><dodecahedronGeometry args={[0.16, 0]} /><meshStandardMaterial color={index % 2 ? "#80966e" : "#9eaa79"} /></mesh>
    </group>)}
    <mesh position={[0, 0.08, 0]}><cylinderGeometry args={[0.27, 0.3, 0.12, 8]} /><meshStandardMaterial color={wood} /></mesh>
  </group>;
  if (kind === "book-return-bin") return <group>
    <mesh position={[0, 0.4, 0]} castShadow><boxGeometry args={[0.82, 0.76, 0.58]} /><meshStandardMaterial color={wood} /></mesh>
    <mesh position={[0, 0.81, 0]}><boxGeometry args={[0.88, 0.08, 0.62]} /><meshStandardMaterial color="#b69a70" /></mesh>
    <mesh position={[0, 0.86, 0.08]}><boxGeometry args={[0.44, 0.025, 0.13]} /><meshStandardMaterial color="#655b4c" /></mesh>
    <mesh position={[0, 0.58, 0.3]}><boxGeometry args={[0.56, 0.22, 0.025]} /><meshStandardMaterial color="#d7c7a5" /></mesh>
    <mesh position={[0, 0.58, 0.32]}><boxGeometry args={[0.35, 0.035, 0.012]} /><meshBasicMaterial color="#6f7669" /></mesh>
  </group>;
  if (kind === "dictionary-stand") return <group>
    <mesh position={[0, 0.52, 0]}><boxGeometry args={[0.12, 1.0, 0.12]} /><meshStandardMaterial color={wood} /></mesh>
    <mesh position={[0, 0.96, -0.02]} rotation={[0.22, 0, 0]}><boxGeometry args={[0.78, 0.1, 0.64]} /><meshStandardMaterial color={wood} /></mesh>
    <mesh position={[0, 1.04, -0.02]} rotation={[0.22, 0, 0]}><boxGeometry args={[0.64, 0.12, 0.48]} /><meshStandardMaterial color="#b58c63" /></mesh>
    <mesh position={[0, 1.12, -0.02]} rotation={[0.22, 0, 0]}><boxGeometry args={[0.56, 0.035, 0.4]} /><meshStandardMaterial color="#e9dfc8" /></mesh>
    <mesh position={[0, 0.08, 0]}><boxGeometry args={[0.56, 0.1, 0.46]} /><meshStandardMaterial color={wood} /></mesh>
  </group>;
  if (kind === "wall-sconce") return <group>
    <mesh position={[0, 0, 0.02]}><boxGeometry args={[0.24, 0.32, 0.08]} /><meshStandardMaterial color={wood} /></mesh>
    <mesh position={[0, -0.12, 0.12]} rotation={[0.2, 0, 0]}><cylinderGeometry args={[0.14, 0.22, 0.28, 8, 1, true]} /><meshStandardMaterial color="#e5d5b2" side={2} /></mesh>
    <mesh position={[0, -0.06, 0.14]}><sphereGeometry args={[0.075, 8, 6]} /><meshStandardMaterial color="#e6c97c" emissive="#a9854d" emissiveIntensity={0.12} /></mesh>
  </group>;
  if (kind === "charging-dock" || kind === "stationery-tray" || kind === "calculator") return <group>
    {kind === "charging-dock" ? <>
      <mesh position={[0, 0.04, 0]}><boxGeometry args={[0.34, 0.07, 0.28]} /><meshStandardMaterial color="#625f57" /></mesh>
      <mesh position={[0, 0.2, -0.03]} rotation={[-0.14, 0, 0]}><boxGeometry args={[0.2, 0.28, 0.035]} /><meshStandardMaterial color="#74877d" /></mesh>
      <mesh position={[0.14, 0.08, 0.08]}><cylinderGeometry args={[0.025, 0.025, 0.06, 8]} /><meshStandardMaterial color="#c2a875" /></mesh>
    </> : kind === "stationery-tray" ? <>
      <mesh position={[0, 0.035, 0]}><boxGeometry args={[0.42, 0.06, 0.3]} /><meshStandardMaterial color="#9b8c73" /></mesh>
      {[-0.12, 0, 0.12].map((x, index) => <mesh key={x} position={[x, 0.08, 0]} rotation={[0, 0, index - 1 ? 0.05 : 0]}><boxGeometry args={[0.08, 0.03, 0.2]} /><meshStandardMaterial color={["#d0b77e", "#87947e", "#bf8568"][index]} /></mesh>)}
      <mesh position={[0, 0.1, -0.08]}><boxGeometry args={[0.3, 0.025, 0.05]} /><meshStandardMaterial color="#e8dfcc" /></mesh>
    </> : <>
      <mesh position={[0, 0.035, 0]} rotation={[0.1, 0, -0.08]}><boxGeometry args={[0.32, 0.06, 0.2]} /><meshStandardMaterial color="#68746b" /></mesh>
      {Array.from({ length: 9 }, (_, index) => <mesh key={index} position={[-0.1 + (index % 3) * 0.1, 0.073, -0.05 + Math.floor(index / 3) * 0.05]}><boxGeometry args={[0.045, 0.012, 0.03]} /><meshStandardMaterial color="#d4c8ae" /></mesh>)}
    </>}
  </group>;
  if (kind === "low-bookcase") return <group>
    <mesh position={[0, 0.48, 0]} castShadow><boxGeometry args={[1.35, 0.92, 0.48]} /><meshStandardMaterial color={wood} /></mesh>
    <mesh position={[0, 0.48, 0.25]}><boxGeometry args={[1.28, 0.78, 0.035]} /><meshStandardMaterial color="#a68e6c" /></mesh>
    {[0.18, 0.48, 0.78].map((y) => <mesh key={y} position={[0, y, 0.015]}><boxGeometry args={[1.28, 0.045, 0.5]} /><meshStandardMaterial color="#705d49" /></mesh>)}
    {Array.from({ length: 12 }, (_, index) => <mesh key={index} position={[-0.54 + (index % 6) * 0.2, 0.31 + Math.floor(index / 6) * 0.3, -0.12]} rotation={[0, 0, (index % 3 - 1) * 0.035]}><boxGeometry args={[0.12, 0.23 + (index % 2) * 0.05, 0.22]} /><meshStandardMaterial color={["#8e7059", "#859276", "#bda879", "#788887"][(index + Math.floor(index / 4)) % 4]} /></mesh>)}
  </group>;
  if (kind === "rolling-whiteboard") return <group>
    <mesh position={[0, 1.18, 0]} castShadow><boxGeometry args={[1.15, 1.45, 0.09]} /><meshStandardMaterial color="#786d5b" /></mesh>
    <mesh position={[0, 1.18, 0.06]}><boxGeometry args={[1.04, 1.32, 0.035]} /><meshStandardMaterial color="#e9e8dc" /></mesh>
    {[-0.3, -0.08, 0.16, 0.34].map((y, index) => <mesh key={y} position={[-0.08, 1.22 + y, 0.084]}><boxGeometry args={[0.58 - (index % 2) * 0.12, 0.025, 0.008]} /><meshBasicMaterial color={index === 1 ? "#879b83" : "#a99e83"} /></mesh>)}
    <mesh position={[0, 0.42, 0.12]}><boxGeometry args={[0.72, 0.06, 0.16]} /><meshStandardMaterial color="#88745e" /></mesh>
    {[-0.4, 0.4].map((x) => <group key={x}>
      <mesh position={[x, 0.55, 0]}><boxGeometry args={[0.055, 1.0, 0.055]} /><meshStandardMaterial color="#88745e" /></mesh>
      <mesh position={[x, 0.07, 0]}><cylinderGeometry args={[0.075, 0.075, 0.08, 8]} /><meshStandardMaterial color="#5e625a" /></mesh>
    </group>)}
  </group>;
  if (kind === "recycling-station") return <group>
    {[[-0.38, "#87977b"], [0, "#708994"], [0.38, "#b39065"]].map(([x, color]) => <group key={String(x)} position={[Number(x), 0, 0]}>
      <mesh position={[0, 0.35, 0]}><boxGeometry args={[0.34, 0.68, 0.42]} /><meshStandardMaterial color={String(color)} /></mesh>
      <mesh position={[0, 0.72, 0]}><boxGeometry args={[0.38, 0.07, 0.46]} /><meshStandardMaterial color="#6e695d" /></mesh>
      <mesh position={[0, 0.77, 0]}><boxGeometry args={[0.16, 0.025, 0.2]} /><meshStandardMaterial color="#d6cfbd" /></mesh>
      <mesh position={[0, 0.45, 0.22]}><boxGeometry args={[0.22, 0.15, 0.02]} /><meshStandardMaterial color="#e7e1d2" /></mesh>
    </group>)}
  </group>;
  if (kind === "magazine-rack") return <group>
    <mesh position={[0, 0.4, 0]}><boxGeometry args={[0.78, 0.08, 0.42]} /><meshStandardMaterial color={wood} /></mesh>
    {[-0.28, 0.28].map((x) => <mesh key={x} position={[x, 0.73, 0]}><boxGeometry args={[0.06, 0.64, 0.42]} /><meshStandardMaterial color={wood} /></mesh>)}
    {[-0.18, 0, 0.18].map((x, index) => <group key={x} position={[x, 0.73, 0.03]} rotation={[0, 0, -0.12]}>
      <mesh position={[0, 0.06, 0]}><boxGeometry args={[0.2, 0.48, 0.025]} /><meshStandardMaterial color={["#87947e", "#bd8c67", "#82949b"][index]} /></mesh>
      <mesh position={[0, 0.04, 0.02]}><boxGeometry args={[0.12, 0.025, 0.008]} /><meshBasicMaterial color="#eee5d1" /></mesh>
    </group>)}
  </group>;
  if (kind === "coffee-station") return <group>
    <mesh position={[0, 0.47, 0]} castShadow><boxGeometry args={[1.35, 0.9, 0.62]} /><meshStandardMaterial color={wood} /></mesh>
    <mesh position={[0, 0.94, 0]}><boxGeometry args={[1.42, 0.08, 0.68]} /><meshStandardMaterial color="#c4a77d" /></mesh>
    <mesh position={[0, 0.4, 0.32]}><boxGeometry args={[1.18, 0.56, 0.035]} /><meshStandardMaterial color="#74563e" /></mesh>
    {[-0.37, 0, 0.37].map((x, index) => <group key={x} position={[x, 1.02, 0]}>
      <mesh position={[0, 0.12, 0]}><cylinderGeometry args={[0.12, 0.12, 0.22, 10]} /><meshStandardMaterial color={["#9d7658", "#8a927c", "#b79d69"][index]} /></mesh>
      <mesh position={[0, 0.24, 0]}><cylinderGeometry args={[0.13, 0.13, 0.025, 10]} /><meshStandardMaterial color="#e3d8c3" /></mesh>
    </group>)}
    <mesh position={[0.55, 1.02, -0.18]}><boxGeometry args={[0.28, 0.28, 0.24]} /><meshStandardMaterial color="#6d756d" /></mesh>
  </group>;
  if (kind === "notebook" || kind === "paper-stack" || kind === "sticky-notes" || kind === "eraser") {
    const pages = kind === "paper-stack" ? 5 : kind === "sticky-notes" ? 4 : 1;
    const cover = kind === "notebook" ? "#829078" : kind === "sticky-notes" ? "#d4aa62" : kind === "eraser" ? "#d9927a" : paper;
    return <group>
      {Array.from({ length: pages }, (_, index) => <mesh key={index} position={[index * 0.012, 0.018 + index * 0.009, index * -0.01]} rotation={[0, 0, kind === "notebook" ? -0.08 : 0]}><boxGeometry args={[kind === "eraser" ? 0.24 : 0.36, 0.025, kind === "eraser" ? 0.13 : 0.25]} /><meshStandardMaterial color={index === pages - 1 ? cover : paper} /></mesh>)}
      {kind === "notebook" && <mesh position={[0.01, 0.039, -0.008]} rotation={[0, 0, -0.08]}><boxGeometry args={[0.018, 0.003, 0.2]} /><meshBasicMaterial color="#c9b997" /></mesh>}
      {kind === "sticky-notes" && <mesh position={[0.03, 0.06, 0.03]}><boxGeometry args={[0.025, 0.004, 0.12]} /><meshBasicMaterial color="#87977d" /></mesh>}
    </group>;
  }
  if (kind === "book-stack" || kind === "open-book") return <group>
    {kind === "book-stack" ? <>
      {[-0.02, 0.04, 0.1].map((y, index) => <mesh key={y} position={[index % 2 ? 0.025 : -0.015, y, index % 2 ? 0.015 : -0.01]} rotation={[0, 0, index % 2 ? 0.035 : -0.025]}><boxGeometry args={[0.42, 0.07, 0.28]} /><meshStandardMaterial color={["#a87358", "#7b8b74", "#c2a875"][index]} /></mesh>)}
      <mesh position={[0, 0.15, 0]}><boxGeometry args={[0.36, 0.035, 0.24]} /><meshStandardMaterial color={paper} /></mesh>
    </> : <>
      <mesh position={[-0.11, 0.02, 0]} rotation={[0, 0, -0.05]}><boxGeometry args={[0.23, 0.035, 0.3]} /><meshStandardMaterial color={paper} /></mesh>
      <mesh position={[0.11, 0.02, 0]} rotation={[0, 0, 0.05]}><boxGeometry args={[0.23, 0.035, 0.3]} /><meshStandardMaterial color={paper} /></mesh>
      <mesh position={[0, 0.04, 0]}><boxGeometry args={[0.018, 0.012, 0.3]} /><meshStandardMaterial color="#bda987" /></mesh>
      {[-0.14, -0.08, -0.02, 0.04, 0.1].map((z) => <mesh key={z} position={[-0.1, 0.041, z]}><boxGeometry args={[0.12, 0.002, 0.006]} /><meshBasicMaterial color="#9d9a85" /></mesh>)}
    </>}
  </group>;
  if (kind === "mug" || kind === "tissue-box" || kind === "napkin-holder") return <group>
    {kind === "mug" ? <>
      <mesh position={[0, 0.09, 0]}><cylinderGeometry args={[0.095, 0.08, 0.18, 12, 1, true]} /><meshStandardMaterial color="#f0e7d5" side={2} /></mesh>
      <mesh position={[0, 0.18, 0]}><cylinderGeometry args={[0.095, 0.095, 0.018, 12]} /><meshStandardMaterial color="#8c7254" /></mesh>
      <mesh position={[0.11, 0.1, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.055, 0.018, 6, 12]} /><meshStandardMaterial color="#f0e7d5" /></mesh>
    </> : kind === "tissue-box" ? <>
      <mesh position={[0, 0.1, 0]}><boxGeometry args={[0.34, 0.2, 0.25]} /><meshStandardMaterial color="#d7c7a5" /></mesh>
      <mesh position={[0, 0.21, 0]} rotation={[0, 0, -0.12]}><boxGeometry args={[0.11, 0.025, 0.16]} /><meshStandardMaterial color="#f3eee2" /></mesh>
      <mesh position={[0.015, 0.27, 0.02]} rotation={[0, 0, 0.14]}><boxGeometry args={[0.12, 0.09, 0.09]} /><meshStandardMaterial color="#f7f3e9" /></mesh>
    </> : <>
      <mesh position={[0, 0.08, 0]}><boxGeometry args={[0.28, 0.16, 0.12]} /><meshStandardMaterial color={wood} /></mesh>
      {[-0.045, 0, 0.045].map((x) => <mesh key={x} position={[x, 0.2, 0]}><boxGeometry args={[0.04, 0.12, 0.012]} /><meshStandardMaterial color={paper} /></mesh>)}
    </>}
  </group>;
  if (kind === "pencil-cup" || kind === "water-bottle") return <group>
    {kind === "pencil-cup" ? <>
      <mesh position={[0, 0.14, 0]}><cylinderGeometry args={[0.13, 0.12, 0.28, 10]} /><meshStandardMaterial color="#ad9871" /></mesh>
      {[-0.07, 0, 0.07].map((x, index) => <mesh key={x} position={[x, 0.36 + (index % 2) * 0.04, 0]} rotation={[0, 0, (index - 1) * 0.08]}><cylinderGeometry args={[0.014, 0.014, 0.36, 5]} /><meshStandardMaterial color={["#bf765a", "#657d73", "#c49b57"][index]} /></mesh>)}
    </> : <>
      <mesh position={[0, 0.17, 0]}><cylinderGeometry args={[0.09, 0.11, 0.34, 10]} /><meshStandardMaterial color="#88a2a0" transparent opacity={0.82} /></mesh>
      <mesh position={[0, 0.36, 0]}><cylinderGeometry args={[0.07, 0.07, 0.055, 8]} /><meshStandardMaterial color="#d1b979" /></mesh>
      <mesh position={[0, 0.4, 0]}><cylinderGeometry args={[0.06, 0.06, 0.035, 8]} /><meshStandardMaterial color="#8d7652" /></mesh>
    </>}
  </group>;
  if (kind === "desk-lamp") return <group>
    <mesh position={[0, 0.025, 0]}><cylinderGeometry args={[0.15, 0.17, 0.05, 10]} /><meshStandardMaterial color={wood} /></mesh>
    <mesh position={[0.04, 0.18, 0]} rotation={[0, 0, -0.38]}><cylinderGeometry args={[0.025, 0.035, 0.28, 7]} /><meshStandardMaterial color={wood} /></mesh>
    <mesh position={[0.14, 0.34, 0]} rotation={[0, 0, -0.55]}><cylinderGeometry args={[0.11, 0.17, 0.2, 8, 1, true]} /><meshStandardMaterial color="#e3d2aa" side={2} /></mesh>
    <mesh position={[0.14, 0.24, 0]}><sphereGeometry args={[0.045, 8, 6]} /><meshStandardMaterial color="#e1c275" /></mesh>
  </group>;
  if (kind === "table-clock" || kind === "wall-clock") return <group>
    <mesh position={[0, kind === "wall-clock" ? 0 : 0.3, -0.015]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[kind === "wall-clock" ? 0.38 : 0.2, kind === "wall-clock" ? 0.38 : 0.2, 0.1, 16]} /><meshStandardMaterial color={wood} /></mesh>
    <mesh position={[0, kind === "wall-clock" ? 0 : 0.3, 0.04]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[kind === "wall-clock" ? 0.32 : 0.15, kind === "wall-clock" ? 0.32 : 0.15, 0.025, 16]} /><meshStandardMaterial color="#eee6d4" /></mesh>
    <mesh position={[0, (kind === "wall-clock" ? 0 : 0.3) + 0.04, 0.06]} rotation={[0, 0, 0.35]}><boxGeometry args={[0.018, kind === "wall-clock" ? 0.23 : 0.11, 0.012]} /><meshStandardMaterial color="#665b4b" /></mesh>
    <mesh position={[0.07, (kind === "wall-clock" ? 0 : 0.3) - 0.02, 0.065]} rotation={[0, 0, -0.5]}><boxGeometry args={[kind === "wall-clock" ? 0.16 : 0.09, 0.014, 0.012]} /><meshStandardMaterial color="#665b4b" /></mesh>
    {kind === "table-clock" && <mesh position={[0, 0.11, 0.07]} rotation={[0.3, 0, 0]}><boxGeometry args={[0.2, 0.1, 0.035]} /><meshStandardMaterial color={wood} /></mesh>}
  </group>;
  if (kind === "small-plant") return <group>
    <mesh position={[0, 0.09, 0]}><cylinderGeometry args={[0.12, 0.09, 0.18, 8]} /><meshStandardMaterial color="#b88162" /></mesh>
    {[-0.11, 0, 0.11].map((x, index) => <mesh key={x} position={[x, 0.27 + (index === 1 ? 0.08 : 0), 0]} rotation={[0, 0, (index - 1) * 0.3]}><dodecahedronGeometry args={[0.12, 0]} /><meshStandardMaterial color={index % 2 ? "#829471" : "#9aa77e"} /></mesh>)}
  </group>;
  if (kind === "tablet" || kind === "headphones") return kind === "tablet" ? <group>
    <mesh position={[0, 0.045, 0]} rotation={[0.12, 0, -0.08]}><boxGeometry args={[0.44, 0.035, 0.3]} /><meshStandardMaterial color="#5f625b" /></mesh>
    <mesh position={[0, 0.066, 0.002]} rotation={[0.12, 0, -0.08]}><boxGeometry args={[0.39, 0.008, 0.25]} /><meshStandardMaterial color="#9cae9d" /></mesh>
    <mesh position={[0, 0.072, 0.002]} rotation={[0.12, 0, -0.08]}><boxGeometry args={[0.24, 0.002, 0.012]} /><meshBasicMaterial color="#e3ddc9" /></mesh>
  </group> : <group>
    <mesh position={[0, 0.19, 0]} rotation={[0, 0, Math.PI / 2]}><torusGeometry args={[0.18, 0.035, 8, 20, Math.PI]} /><meshStandardMaterial color="#5a5d58" /></mesh>
    {[-0.18, 0.18].map((x) => <mesh key={x} position={[x, 0.1, 0]}><boxGeometry args={[0.1, 0.14, 0.06]} /><meshStandardMaterial color="#737a70" /></mesh>)}
  </group>;
  if (kind === "globe") return <group>
    <mesh position={[0, 0.25, 0]}><sphereGeometry args={[0.2, 12, 10]} /><meshStandardMaterial color="#78928c" /></mesh>
    <mesh position={[0, 0.25, 0.012]} rotation={[0.2, 0.4, 0.2]}><boxGeometry args={[0.16, 0.09, 0.012]} /><meshStandardMaterial color="#b6a775" /></mesh>
    <mesh position={[0, 0.06, 0]}><cylinderGeometry args={[0.1, 0.14, 0.07, 10]} /><meshStandardMaterial color={wood} /></mesh>
    <mesh position={[0, 0.17, 0]} rotation={[0, 0, 0.4]}><cylinderGeometry args={[0.014, 0.014, 0.3, 6]} /><meshStandardMaterial color={wood} /></mesh>
  </group>;
  if (kind === "water-dispenser") return <group>
    <mesh position={[0, 0.58, 0]} castShadow><boxGeometry args={[0.52, 1.05, 0.48]} /><meshStandardMaterial color="#e4dfd1" /></mesh>
    <mesh position={[0, 0.68, 0.25]}><boxGeometry args={[0.38, 0.28, 0.035]} /><meshStandardMaterial color="#b9c3b8" /></mesh>
    <mesh position={[-0.1, 0.48, 0.28]}><cylinderGeometry args={[0.035, 0.035, 0.08, 8]} /><meshStandardMaterial color="#78908a" /></mesh>
    <mesh position={[0.1, 0.48, 0.28]}><cylinderGeometry args={[0.035, 0.035, 0.08, 8]} /><meshStandardMaterial color="#bd8068" /></mesh>
    <mesh position={[0, 1.22, 0]}><cylinderGeometry args={[0.2, 0.22, 0.32, 10]} /><meshStandardMaterial color="#a7c0bc" transparent opacity={0.75} /></mesh>
    <mesh position={[0, 1.39, 0]}><cylinderGeometry args={[0.09, 0.09, 0.08, 10]} /><meshStandardMaterial color="#e4dfd1" /></mesh>
  </group>;
  if (kind === "coat-rack") return <group>
    <mesh position={[0, 0.92, 0]}><cylinderGeometry args={[0.045, 0.07, 1.8, 8]} /><meshStandardMaterial color={wood} /></mesh>
    <mesh position={[0, 0.08, 0]}><cylinderGeometry args={[0.27, 0.3, 0.12, 10]} /><meshStandardMaterial color={wood} /></mesh>
    {[0, 1, 2, 3].map((i) => <mesh key={i} position={[Math.cos(i * Math.PI / 2) * 0.28, 1.62, Math.sin(i * Math.PI / 2) * 0.28]} rotation={[0, i * Math.PI / 2, 0]}><boxGeometry args={[0.42, 0.045, 0.045]} /><meshStandardMaterial color="#806c50" /></mesh>)}
    <mesh position={[0.08, 1.36, 0.06]} rotation={[0, 0, -0.16]}><boxGeometry args={[0.26, 0.38, 0.08]} /><meshStandardMaterial color="#87947e" /></mesh>
  </group>;
  if (kind === "umbrella-stand") return <group>
    <mesh position={[0, 0.25, 0]}><cylinderGeometry args={[0.24, 0.2, 0.5, 10, 1, true]} /><meshStandardMaterial color="#827b68" side={2} /></mesh>
    {[-0.09, 0, 0.09].map((x, index) => <group key={x} position={[x, 0, 0]}>
      <mesh position={[0, 0.62, 0]}><cylinderGeometry args={[0.016, 0.016, 0.95, 6]} /><meshStandardMaterial color={["#9d705a", "#768774", "#c0a36c"][index]} /></mesh>
      <mesh position={[0, 1.03, 0]}><coneGeometry args={[0.17, 0.22, 8]} /><meshStandardMaterial color={["#9d705a", "#768774", "#c0a36c"][index]} /></mesh>
    </group>)}
  </group>;
  if (kind === "menu-sign" && object.position[1] < 1.2) return <group>
    <mesh position={[0, 0.16, -0.05]}><boxGeometry args={[0.045, 0.32, 0.045]} /><meshStandardMaterial color={wood} /></mesh>
    <mesh position={[0, 0.3, 0]} rotation={[-0.12, 0, 0]}><boxGeometry args={[0.42, 0.38, 0.045]} /><meshStandardMaterial color="#34473d" /></mesh>
    {[-0.08, 0, 0.08].map((y, index) => <mesh key={y} position={[0, 0.3 + y, 0.03]}><boxGeometry args={[0.2 - index * 0.025, 0.018, 0.01]} /><meshBasicMaterial color="#e4d4b8" /></mesh>)}
  </group>;
  if (kind === "notice-board" || kind === "framed-art" || kind === "menu-sign") return <group>
    <mesh position={[0, 0, -0.02]}><boxGeometry args={[kind === "menu-sign" ? 0.78 : 1.05, kind === "framed-art" ? 0.68 : 0.76, 0.08]} /><meshStandardMaterial color={kind === "menu-sign" ? "#6c5140" : "#927c5c"} /></mesh>
    <mesh position={[0, 0, 0.03]}><boxGeometry args={[kind === "menu-sign" ? 0.68 : 0.95, 0.58, 0.025]} /><meshStandardMaterial color={kind === "notice-board" ? "#b58c63" : kind === "framed-art" ? "#d6ddc9" : "#34473d"} /></mesh>
    {[-0.16, -0.04, 0.08, 0.2].map((y, index) => <mesh key={y} position={[0, y, 0.05]}><boxGeometry args={[0.48 - (index % 2) * 0.08, 0.025, 0.012]} /><meshBasicMaterial color={kind === "menu-sign" ? "#e4d4b8" : index % 2 ? "#748c78" : "#eee5d1"} /></mesh>)}
    {kind === "framed-art" && <>
      <mesh position={[0, -0.12, 0.05]}><coneGeometry args={[0.24, 0.3, 4]} /><meshStandardMaterial color="#91a77d" /></mesh>
      <mesh position={[0, -0.21, 0.06]}><boxGeometry args={[0.84, 0.12, 0.012]} /><meshStandardMaterial color="#d4c9a7" /></mesh>
    </>}
  </group>;
  return null;
}

function FloorLamp({ theme }: { theme: RoomTheme }) {
  const finish = theme === "cafe" ? "#76523d" : theme === "library" ? "#6d6658" : "#806c50";
  const shade = theme === "evening" ? "#e8d9ae" : "#e9dfc8";
  return <group>
    <mesh position={[0, 0.07, 0]}><cylinderGeometry args={[0.25, 0.3, 0.12, 10]} /><meshStandardMaterial color={finish} /></mesh>
    <mesh position={[0, 0.78, 0]}><cylinderGeometry args={[0.035, 0.055, 1.35, 8]} /><meshStandardMaterial color={finish} /></mesh>
    <mesh position={[0, 1.47, 0]}><cylinderGeometry args={[0.28, 0.42, 0.42, 8, 1, true]} /><meshStandardMaterial color={shade} side={2} /></mesh>
    <mesh position={[0, 1.25, 0]}><sphereGeometry args={[0.12, 8, 6]} /><meshStandardMaterial color="#e5c77e" emissive="#ad8850" emissiveIntensity={0.14} /></mesh>
  </group>;
}

function SmallSideTable({ theme }: { theme: RoomTheme }) {
  const wood = theme === "cafe" ? "#916746" : theme === "library" ? "#88745e" : "#a77f59";
  return <group>
    <mesh position={[0, 0.48, 0]} castShadow><cylinderGeometry args={[0.42, 0.42, 0.1, 12]} /><meshStandardMaterial color={wood} /></mesh>
    <mesh position={[0, 0.25, 0]}><cylinderGeometry args={[0.09, 0.12, 0.42, 8]} /><meshStandardMaterial color={wood} /></mesh>
    <mesh position={[0, 0.055, 0]}><cylinderGeometry args={[0.28, 0.28, 0.07, 12]} /><meshStandardMaterial color={wood} /></mesh>
    <mesh position={[-0.12, 0.55, 0.02]} rotation={[0, 0, -0.06]}><boxGeometry args={[0.2, 0.035, 0.15]} /><meshStandardMaterial color="#d0b77e" /></mesh>
    <mesh position={[0.16, 0.58, -0.1]}><cylinderGeometry args={[0.075, 0.075, 0.12, 10]} /><meshStandardMaterial color="#f0e7d5" /></mesh>
  </group>;
}

function BookCart({ theme }: { theme: RoomTheme }) {
  const frame = theme === "cafe" ? "#76523d" : "#806c50";
  const bookColors = ["#a96f55", "#879478", "#d1b987", "#6f8180"];
  return <group>
    {[0.2, 0.72].map((y) => <group key={y}>
      <mesh position={[0, y, 0]} castShadow><boxGeometry args={[0.76, 0.07, 0.44]} /><meshStandardMaterial color={frame} /></mesh>
      {[-0.31, 0.31].map((x) => <mesh key={x} position={[x, y + 0.06, 0]}><boxGeometry args={[0.035, 0.16, 0.42]} /><meshStandardMaterial color={frame} /></mesh>)}
      {bookColors.slice(0, 3).map((color, index) => <mesh key={color} position={[-0.2 + index * 0.17, y + 0.19, 0.01]} rotation={[0, 0, index === 1 ? 0.06 : 0]}><boxGeometry args={[0.13, 0.22 + (index % 2) * 0.04, 0.24]} /><meshStandardMaterial color={color} /></mesh>)}
    </group>)}
    {[-0.28, 0.28].map((x) => [-0.13, 0.13].map((z) => <mesh key={`${x}-${z}`} position={[x, 0.07, z]}><cylinderGeometry args={[0.055, 0.055, 0.08, 8]} /><meshStandardMaterial color="#5d5a50" /></mesh>))}
    <mesh position={[0.39, 0.52, 0]}><boxGeometry args={[0.035, 0.75, 0.035]} /><meshStandardMaterial color={frame} /></mesh>
  </group>;
}

function StorageCabinet({ theme }: { theme: RoomTheme }) {
  const wood = theme === "library" ? "#88745e" : theme === "cafe" ? "#76523d" : "#9b805f";
  return <group>
    <mesh position={[0, 0.45, 0]} castShadow><boxGeometry args={[0.9, 0.78, 0.52]} /><meshStandardMaterial color={wood} /></mesh>
    <mesh position={[0, 0.86, 0]}><boxGeometry args={[0.96, 0.07, 0.58]} /><meshStandardMaterial color={theme === "garden" ? "#b4a17f" : "#b8895e"} /></mesh>
    {[-0.21, 0.21].map((x) => <group key={x}>
      <mesh position={[x, 0.49, 0.267]}><boxGeometry args={[0.39, 0.55, 0.025]} /><meshStandardMaterial color={theme === "library" ? "#9b8b70" : "#ad8b68"} /></mesh>
      <mesh position={[x + (x < 0 ? 0.13 : -0.13), 0.51, 0.29]}><sphereGeometry args={[0.025, 8, 6]} /><meshStandardMaterial color="#d8c7a7" /></mesh>
    </group>)}
    {[-0.3, 0.3].map((x) => <mesh key={x} position={[x, 0.055, 0]}><boxGeometry args={[0.08, 0.11, 0.42]} /><meshStandardMaterial color="#604b39" /></mesh>)}
  </group>;
}

function Planter({ position }: { position: [number, number, number] }) {
  return <group position={position}>
    <mesh position={[0, 0.18, 0]}><boxGeometry args={[0.72, 0.36, 0.62]} /><meshStandardMaterial color="#b88162" /></mesh>
    <mesh position={[0, 0.4, 0]}><boxGeometry args={[0.62, 0.08, 0.52]} /><meshStandardMaterial color="#657651" /></mesh>
    {[-1, 0, 1].map((i) => <mesh key={i} position={[i * 0.2, 0.62 + (Math.abs(i) % 2) * 0.1, 0]}><dodecahedronGeometry args={[0.2, 0]} /><meshStandardMaterial color={i ? "#80966e" : "#9eaa79"} /></mesh>)}
  </group>;
}

function Plant({ position }: { position: [number, number, number] }) {
  return <group position={position}>
    <mesh position={[0, 0.16, 0]} castShadow><cylinderGeometry args={[0.22, 0.28, 0.32, 6]} /><meshStandardMaterial color="#c58362" /></mesh>
    <mesh position={[0, 0.33, 0]}><cylinderGeometry args={[0.225, 0.225, 0.045, 6]} /><meshStandardMaterial color="#d69a70" /></mesh>
    <mesh position={[0, 0.37, 0]}><cylinderGeometry args={[0.18, 0.18, 0.025, 6]} /><meshStandardMaterial color="#5c6849" /></mesh>
    {[0, 1, 2, 3, 4, 5].map((n) => <mesh key={n} position={[Math.cos(n * 1.047) * 0.16, 0.62 + (n % 2) * 0.12, Math.sin(n * 1.047) * 0.16]} rotation={[0.2, n, -0.35]}><dodecahedronGeometry args={[0.2, 0]} /><meshStandardMaterial color={n % 2 ? "#748e69" : "#91a47b"} /></mesh>)}
  </group>;
}

function Desk({ seat, label, position, rotation, theme, seatStyle, selected, occupied, editorActive, editorTool, onEditPointerDown, onEditSelect, onClick }: { seat: string; label: string; position: [number, number, number]; rotation: number; theme: RoomTheme; seatStyle: SeatStyle; selected: boolean; occupied: boolean; editorActive: boolean; editorTool: EditorTool; onEditPointerDown: (clientX: number) => void; onEditSelect: () => void; onClick: () => void }) {
  const colors = themeColors[theme];
  const [hovered, setHovered] = useState(false);
  const status = occupied ? "利用中" : selected ? "着席中" : "空席 / 座れる";
  const tagTexture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 384;
    canvas.height = 128;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = occupied ? "#6d716a" : selected ? "#a85f43" : hovered ? "#365d3b" : "#456b43";
    context.beginPath();
    context.roundRect(4, 4, 376, 120, 24);
    context.fill();
    context.fillStyle = "#fffdf5";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = "bold 31px sans-serif";
    context.fillText(label, 192, 40, 350);
    context.font = "bold 25px sans-serif";
    context.fillText(status, 192, 88, 350);
    const texture = new CanvasTexture(canvas);
    texture.anisotropy = 4;
    return texture;
  }, [hovered, occupied, label, selected, status]);
  const tagSprite = useMemo(() => {
    if (!tagTexture) return null;
    return new Sprite(new SpriteMaterial({ map: tagTexture, transparent: true, depthTest: false, sizeAttenuation: true }));
  }, [tagTexture]);

  useEffect(() => () => {
    tagTexture?.dispose();
    tagSprite?.material.dispose();
  }, [tagTexture, tagSprite]);

  const markerZ = theme === "library" && seatStyle !== "sofa" ? 0 : 0.72;
  return <group
    position={position}
    rotation={[0, rotation, 0]}
    onClick={(event) => { event.stopPropagation(); if (!occupied) { if (editorActive) onEditSelect(); else onClick(); } }}
    onPointerDown={(event) => { if (editorActive && !occupied) { event.stopPropagation(); onEditSelect(); if (editorTool !== "select") { onEditPointerDown(event.clientX); document.body.style.cursor = editorTool === "move" ? "grabbing" : "ew-resize"; } } }}
    onPointerOver={(event) => { event.stopPropagation(); if (!occupied) { setHovered(true); document.body.style.cursor = editorActive ? "grab" : "pointer"; } }}
    onPointerOut={() => { setHovered(false); document.body.style.cursor = ""; }}
  >
    {tagSprite && <primitive object={tagSprite} position={[0, 2.02, 0]} scale={[1.42, 0.48, 1]} />}
    {!occupied && !selected && !editorActive && <mesh position={[0, 0.68, markerZ]}><cylinderGeometry args={[0.38, 0.38, 1.34, 20]} /><meshBasicMaterial color="#e5bf42" transparent opacity={hovered ? 0.68 : 0.48} depthWrite={false} /></mesh>}
    {theme !== "cafe" && theme !== "library" && seatStyle !== "sofa" && <>
      <mesh position={[0, 0.78, 0]} castShadow><boxGeometry args={[1.05, 0.12, 0.72]} /><meshStandardMaterial color={selected ? "#d49a70" : hovered && !occupied ? "#bd9870" : colors.desk} emissive={selected ? "#9d552c" : hovered && !occupied ? "#597443" : "#000000"} emissiveIntensity={selected || hovered && !occupied ? 0.14 : 0} /></mesh>
      <mesh position={[0, 0.71, 0.26]}><boxGeometry args={[0.58, 0.13, 0.12]} /><meshStandardMaterial color="#8b6b4c" /></mesh>
      <mesh position={[0, 0.72, 0.33]}><boxGeometry args={[0.16, 0.025, 0.025]} /><meshStandardMaterial color="#d4b77b" /></mesh>
      {[-0.42, 0.42].map((x) => [-0.25, 0.25].map((z) => <mesh key={`${x}-${z}`} position={[x, 0.38, z]} castShadow><boxGeometry args={[0.07, 0.72, 0.07]} /><meshStandardMaterial color="#8a684c" /></mesh>))}
      <mesh position={[0, 0.16, -0.2]}><boxGeometry args={[0.82, 0.055, 0.06]} /><meshStandardMaterial color="#8a684c" /></mesh>
    </>}
    {seatStyle === "sofa" ? <SofaSeat theme={theme} /> : theme === "library" ? <group>
      <mesh position={[0, 0.38, 0]} castShadow><boxGeometry args={[seatStyle === "library-bench" ? 0.92 : 0.7, 0.1, 0.62]} /><meshStandardMaterial color={seatStyle === "library-armchair" ? "#71806c" : colors.chair} /></mesh>
      <mesh position={[0, seatStyle === "library-armchair" ? 0.68 : 0.67, 0.26]}><boxGeometry args={[seatStyle === "library-bench" ? 0.92 : 0.7, seatStyle === "library-armchair" ? 0.55 : 0.62, 0.09]} /><meshStandardMaterial color={seatStyle === "library-armchair" ? "#71806c" : colors.chair} /></mesh>
      {seatStyle === "library-armchair" && [-0.38, 0.38].map((x) => <mesh key={x} position={[x, 0.54, 0.02]}><boxGeometry args={[0.1, 0.28, 0.48]} /><meshStandardMaterial color="#71806c" /></mesh>)}
      <mesh position={[0, 0.44, 0.3]}><boxGeometry args={[seatStyle === "library-bench" ? 0.72 : 0.52, 0.035, 0.045]} /><meshStandardMaterial color="#c7b49a" /></mesh>
    </group> : theme === "cafe" && seatStyle === "cafe-chair" ? <group>
      <mesh position={[0, 0.38, 0]} castShadow><boxGeometry args={[0.58, 0.09, 0.58]} /><meshStandardMaterial color="#8b7864" /></mesh>
      <mesh position={[0, 0.67, 0.24]}><boxGeometry args={[0.58, 0.58, 0.08]} /><meshStandardMaterial color="#8b7864" /></mesh>
      <mesh position={[0, 0.43, 0]}><boxGeometry args={[0.44, 0.025, 0.44]} /><meshStandardMaterial color="#c7b49a" /></mesh>
      <mesh position={[0, 0.51, 0.24]}><boxGeometry args={[0.43, 0.06, 0.04]} /><meshStandardMaterial color="#c7b49a" /></mesh>
    </group> : theme === "cafe" ? <group>
      <mesh position={[0, 0.52, 0.72]}><cylinderGeometry args={[0.13, 0.16, 0.74, 10]} /><meshStandardMaterial color="#80593e" /></mesh>
      <mesh position={[0, 0.16, 0.72]}><cylinderGeometry args={[0.28, 0.28, 0.08, 12]} /><meshStandardMaterial color="#80593e" /></mesh>
      <mesh position={[0, 0.38, 0.72]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.22, 0.025, 6, 16]} /><meshStandardMaterial color="#b8895e" /></mesh>
      <mesh position={[0, 0.9, 0.72]}><cylinderGeometry args={[0.31, 0.31, 0.1, 12]} /><meshStandardMaterial color={colors.chair} /></mesh>
      <mesh position={[0, 0.96, 0.72]}><cylinderGeometry args={[0.25, 0.25, 0.025, 12]} /><meshStandardMaterial color="#c7b49a" /></mesh>
      <mesh position={[0, 0.84, 0.72]}><cylinderGeometry args={[0.075, 0.075, 0.045, 10]} /><meshStandardMaterial color="#b8895e" /></mesh>
      {seatStyle === "cafe-stool" && <mesh position={[0, 1.15, 1.0]}><boxGeometry args={[0.55, 0.42, 0.09]} /><meshStandardMaterial color="#916746" /></mesh>}
    </group> : <>
      {seatStyle === "reading-chair" ? <group>
        <mesh position={[0, 0.38, 0.72]} castShadow><boxGeometry args={[0.76, 0.14, 0.7]} /><meshStandardMaterial color="#b67c61" /></mesh>
        <mesh position={[0, 0.72, 0.98]}><boxGeometry args={[0.76, 0.68, 0.13]} /><meshStandardMaterial color="#a86f58" /></mesh>
        {[-0.39, 0.39].map((x) => <mesh key={x} position={[x, 0.56, 0.72]}><boxGeometry args={[0.12, 0.36, 0.68]} /><meshStandardMaterial color="#9c674f" /></mesh>)}
        <mesh position={[0, 0.46, 0.72]}><boxGeometry args={[0.54, 0.04, 0.52]} /><meshStandardMaterial color="#d0a184" /></mesh>
      </group> : <>
        {seatStyle === "school-stool" ? <mesh position={[0, 0.4, 0.72]} castShadow><cylinderGeometry args={[0.3, 0.25, 0.1, 10]} /><meshStandardMaterial color="#728274" /></mesh> : <>
          <mesh position={[0, 0.38, 0.72]} castShadow><boxGeometry args={[0.62, 0.08, 0.62]} /><meshStandardMaterial color={colors.chair} /></mesh>
          <mesh position={[0, 0.66, 0.98]}><boxGeometry args={[0.62, 0.62, 0.08]} /><meshStandardMaterial color={colors.chair} /></mesh>
        </>}
        <mesh position={[0, 0.43, 0.72]}><boxGeometry args={[0.48, 0.025, 0.48]} /><meshStandardMaterial color="#c7b49a" /></mesh>
        {seatStyle !== "school-stool" && <mesh position={[0, 0.49, 0.98]}><boxGeometry args={[0.48, 0.08, 0.045]} /><meshStandardMaterial color="#c7b49a" /></mesh>}
      </>}
      <mesh position={[0.22, 0.88, -0.08]} rotation={[0, 0, -0.25]}><boxGeometry args={[0.34, 0.025, 0.23]} /><meshStandardMaterial color="#f1dfb9" /></mesh>
      <mesh position={[0.22, 0.895, -0.08]} rotation={[0, 0, -0.25]}><boxGeometry args={[0.025, 0.009, 0.18]} /><meshBasicMaterial color="#ce9b70" /></mesh>
      <group position={[-0.34, 0.84, -0.12]}>
        <mesh position={[0, 0.05, 0]}><cylinderGeometry args={[0.055, 0.06, 0.1, 8]} /><meshStandardMaterial color="#71846d" /></mesh>
        <mesh position={[0, 0.18, 0]}><cylinderGeometry args={[0.018, 0.018, 0.18, 6]} /><meshStandardMaterial color="#8e795a" /></mesh>
        <mesh position={[0.04, 0.29, 0]} rotation={[0, 0, -0.25]}><coneGeometry args={[0.12, 0.14, 8, 1, true]} /><meshStandardMaterial color="#d2b77f" side={2} /></mesh>
      </group>
    </>}
    {selected && <mesh position={[0, 0.03, 0.03]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.55, 0.61, 32]} /><meshBasicMaterial color="#d47b4f" /></mesh>}
    {editorActive && selected && editorTool === "move" && <group position={[0, 0.1, 0]}>
      <mesh position={[0.45, 0, 0]} rotation={[0, 0, -Math.PI / 2]}><cylinderGeometry args={[0.035, 0.035, 0.72, 8]} /><meshBasicMaterial color="#c95d46" /></mesh>
      <mesh position={[0.9, 0, 0]} rotation={[0, 0, -Math.PI / 2]}><coneGeometry args={[0.11, 0.22, 8]} /><meshBasicMaterial color="#c95d46" /></mesh>
      <mesh position={[0, 0, 0.45]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.035, 0.035, 0.72, 8]} /><meshBasicMaterial color="#4f87a0" /></mesh>
      <mesh position={[0, 0, 0.9]} rotation={[Math.PI / 2, 0, 0]}><coneGeometry args={[0.11, 0.22, 8]} /><meshBasicMaterial color="#4f87a0" /></mesh>
    </group>}
    {editorActive && selected && editorTool === "rotate" && <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}><torusGeometry args={[0.88, 0.035, 8, 36]} /><meshBasicMaterial color="#c28745" /></mesh>}
    <mesh position={[0, 0.005, theme === "library" && seatStyle !== "sofa" ? 0 : 0.35]}><boxGeometry args={seatStyle === "sofa" ? [1.7, 0.03, 2.1] : theme === "library" ? [1.05, 0.03, 1.05] : [1.6, 0.03, 2.05]} /><meshBasicMaterial transparent opacity={0} /></mesh>
  </group>;
}

function SofaSeat({ theme }: { theme: RoomTheme }) {
  const fabric = theme === "cafe" ? ["#9a7658", "#8a674c", "#73553f"] : theme === "library" ? ["#71806d", "#637260", "#566553"] : theme === "evening" ? ["#7f927f", "#6f826f", "#5e715e"] : ["#8c987b", "#78896e", "#718269"];
  return <group>
    <mesh position={[0, 0.29, 0.72]} castShadow><boxGeometry args={[1.38, 0.2, 0.76]} /><meshStandardMaterial color={fabric[0]} /></mesh>
    <mesh position={[0, 0.62, 1.03]}><boxGeometry args={[1.38, 0.62, 0.16]} /><meshStandardMaterial color={fabric[1]} /></mesh>
    {[-0.67, 0.67].map((x) => <mesh key={x} position={[x, 0.47, 0.72]}><boxGeometry args={[0.16, 0.42, 0.78]} /><meshStandardMaterial color={fabric[2]} /></mesh>)}
    <mesh position={[0, 0.405, 0.61]}><boxGeometry args={[1.02, 0.055, 0.52]} /><meshStandardMaterial color="#d1c4a8" /></mesh>
  </group>;
}

function Avatar({ position, rotation = 0, offset = true, sitting = false, seatStyle = "desk", color }: { position: [number, number, number]; rotation?: number; offset?: boolean; sitting?: boolean; seatStyle?: SeatStyle; color: string }) {
  const group = useRef<import("three").Group>(null);
  const initialPosition = useRef([0, 0, -0.9] as const).current;
  const seatCenterZ = seatStyle === "library-chair" || seatStyle === "library-armchair" || seatStyle === "library-bench" ? 0 : 0.72;
  const target = useMemo(() => [position[0] + (sitting ? Math.sin(rotation) * seatCenterZ : offset ? Math.sin(rotation) * 0.85 : 0), 0, position[2] + (sitting ? Math.cos(rotation) * seatCenterZ : offset ? Math.cos(rotation) * 0.85 : 0)] as const, [position, rotation, offset, sitting, seatCenterZ]);
  const targetRef = useRef(target);
  const movingRef = useRef(false);
  const [arrived, setArrived] = useState(false);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    targetRef.current = target;
    movingRef.current = true;
    setArrived(false);
    invalidate();
  }, [invalidate, target]);

  useFrame((_, delta) => {
    if (!group.current || !movingRef.current) return;
    const nextTarget = targetRef.current;
    const step = Math.min(1, delta * 3.5);
    group.current.position.x += (nextTarget[0] - group.current.position.x) * step;
    group.current.position.z += (nextTarget[2] - group.current.position.z) * step;
    const distance = Math.hypot(nextTarget[0] - group.current.position.x, nextTarget[2] - group.current.position.z);
    if (distance < 0.01) {
      group.current.position.x = nextTarget[0];
      group.current.position.z = nextTarget[2];
      movingRef.current = false;
      setArrived(true);
      return;
    }
    invalidate();
  });
  return <group ref={group} position={initialPosition} rotation={[0, rotation + Math.PI, 0]}>
    {sitting && arrived ? <>
      <mesh position={[0, 0.76, 0]} castShadow><boxGeometry args={[0.42, 0.38, 0.34]} /><meshStandardMaterial color={color} /></mesh>
      <mesh position={[0, 1.12, 0]} castShadow><dodecahedronGeometry args={[0.27, 0]} /><meshStandardMaterial color="#e9b995" /></mesh>
      <mesh position={[-0.1, 1.14, 0.24]}><sphereGeometry args={[0.023, 8, 8]} /><meshBasicMaterial color="#3e4940" /></mesh>
      <mesh position={[0.1, 1.14, 0.24]}><sphereGeometry args={[0.023, 8, 8]} /><meshBasicMaterial color="#3e4940" /></mesh>
      {[-0.12, 0.12].map((x) => <group key={x}>
        <mesh position={[x, 0.47, 0.13]} castShadow><boxGeometry args={[0.16, 0.14, 0.4]} /><meshStandardMaterial color={color} /></mesh>
        <mesh position={[x, 0.22, 0.37]} castShadow><boxGeometry args={[0.14, 0.34, 0.14]} /><meshStandardMaterial color={color} /></mesh>
        <mesh position={[x, 0.055, 0.48]}><boxGeometry args={[0.18, 0.08, 0.26]} /><meshStandardMaterial color="#80644c" /></mesh>
      </group>)}
      {[-0.25, 0.25].map((x) => <mesh key={x} position={[x, 0.7, -0.03]} rotation={[0, 0, x < 0 ? -0.1 : 0.1]}><boxGeometry args={[0.11, 0.32, 0.14]} /><meshStandardMaterial color={color} /></mesh>)}
    </> : <>
    <mesh position={[0, 0.53, 0]} castShadow><boxGeometry args={[0.42, 0.52, 0.34]} /><meshStandardMaterial color={color} /></mesh>
    <mesh position={[0, 1.02, 0]} castShadow><dodecahedronGeometry args={[0.3, 0]} /><meshStandardMaterial color="#e9b995" /></mesh>
    <mesh position={[-0.1, 1.04, 0.265]}><sphereGeometry args={[0.025, 8, 8]} /><meshBasicMaterial color="#3e4940" /></mesh>
    <mesh position={[0.1, 1.04, 0.265]}><sphereGeometry args={[0.025, 8, 8]} /><meshBasicMaterial color="#3e4940" /></mesh>
    </>}
  </group>;
}
