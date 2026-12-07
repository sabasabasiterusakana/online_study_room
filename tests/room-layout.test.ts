import assert from "node:assert/strict";
import { test } from "node:test";
import { createRoomLayout, getRoomCameraDistance, getSeatAvatarPosition, getSeatPose, getRoomObjectRadius, isFloorObject, isRoomLayoutSnapshot, reconcileRoomLayout, LIBRARY_TABLE_SIZE } from "../lib/room-layout";

import { roomMakeoverOptions } from "../lib/room-makeover";
import { createWalkGrid, seatWalkRoute } from "../lib/seat-walk";

test("all room sets and capacities produce complete finite layouts, including solo makeovers", () => {
  for (const { value: theme } of roomMakeoverOptions) for (const count of [1, 4, 8, 12, 16, 24]) {
    const layout = createRoomLayout(theme, count);
    assert.equal(layout.positions.length, count, `${theme}/${count}`);
    assert.ok(isRoomLayoutSnapshot(layout, count), `${theme}/${count} valid snapshot`);
    const centers = layout.positions.map((position, i) => getSeatAvatarPosition(position, layout.rotations[i], layout.seatStyles[i]));
    assert.equal(new Set(centers.map((p) => p.map((n) => n.toFixed(3)).join(":"))).size, count);
    for (const [x, , z] of centers) {
      assert.ok(Math.abs(x) < layout.width / 2 && Math.abs(z) < layout.depth / 2, `${theme}/${count} seat inside walls`);
    }
    if (theme === "library") assert.ok(layout.tables.length > 0);
    if (theme === "cafe") assert.ok(layout.tables.length + layout.counters.length > 0);
  }
});

test("library chairs clear every shared table, not only the four-seat layout", () => {
  for (const count of [1, 4, 8, 12, 16, 24]) {
    const layout = createRoomLayout("library", count);
    layout.positions.forEach(([x, , z], index) => {
      if (!layout.seatStyles[index].startsWith("library-")) return;
      for (const [tx, , tz] of layout.tables) {
        const dx = Math.max(0, Math.abs(x - tx) - LIBRARY_TABLE_SIZE[0] / 2);
        const dz = Math.max(0, Math.abs(z - tz) - LIBRARY_TABLE_SIZE[1] / 2);
        assert.ok(Math.hypot(dx, dz) >= 0.39, `${count} seats: chair ${index + 1} intersects table`);
      }
    });
  }
});

test("cafe chairs and stools align avatars with their real seat center and height", () => {
  assert.deepEqual(getSeatAvatarPosition([2, 0, 3], 0, "cafe-chair").filter((_, i) => i !== 1), [2, 3]);
  const stool = getSeatPose("cafe-stool");
  assert.ok(stool.height < 0.91 && stool.height > 0.5, "stool must stay below the counter top");
  assert.ok(Math.abs(0.43 + stool.avatarY - stool.height) < 0.001);
  const rotated = getSeatAvatarPosition([2, 0, 3], Math.PI / 2, "sofa");
  assert.ok(Math.abs(rotated[0] - 2.72) < 0.001);
  assert.ok(Math.abs(rotated[2] - 3) < 0.001);
});

test("corrupt cached layouts cannot send missing vectors or invalid dimensions to the renderer", () => {
  const layout = createRoomLayout("library", 4);
  assert.equal(isRoomLayoutSnapshot({ ...layout, positions: [null, null, null, null] }, 4), false);
  assert.equal(isRoomLayoutSnapshot({ ...layout, width: -1 }, 4), false);
  assert.equal(isRoomLayoutSnapshot({ ...layout, rotations: [NaN, 0, 0, 0] }, 4), false);
  assert.equal(isRoomLayoutSnapshot({ ...layout, objects: [null] }, 4), false);
  assert.equal(isRoomLayoutSnapshot({ ...layout, objects: [layout.objects[0], layout.objects[0]] }, 4), false);
  assert.equal(isRoomLayoutSnapshot(layout, 8), false);
});

test("cached layouts cannot replace authored walls, tables, seats or introduce extra furniture", () => {
  const base = createRoomLayout("library", 4);
  const cached = structuredClone(base);
  cached.width = 50;
  cached.positions[0] = [20, 0, 20];
  cached.objects.find((object) => object.id === "table-0")!.position = [20, 0, 20];
  cached.objects.push({ id: "unexpected", kind: "library-table", position: [0, 0, 0], rotation: 0 });
  const result = reconcileRoomLayout(base, cached);
  assert.equal(result.width, base.width);
  assert.deepEqual(result.positions, base.positions);
  assert.deepEqual(result.objects.find((object) => object.id === "table-0"), base.objects.find((object) => object.id === "table-0"));
  assert.equal(result.objects.some((object) => object.id === "unexpected"), false);
  assert.deepEqual(reconcileRoomLayout(base, result), result, "reloading must not shuffle furniture");
});

test("floor details clear actual seated avatars as well as desk anchors", () => {
  for (const { value: theme } of roomMakeoverOptions) for (const count of [1, 4, 8, 12, 16, 24]) {
    const layout = createRoomLayout(theme, count);
    const details = layout.objects.filter((object) => isFloorObject(object) && !object.id.startsWith("table-") && !object.id.startsWith("counter-") && !["back-shelf", "side-shelf"].includes(object.kind));
    for (const object of details) layout.positions.forEach((position, index) => {
      const avatar = getSeatAvatarPosition(position, layout.rotations[index], layout.seatStyles[index]);
      const clearance = getRoomObjectRadius(object.kind) + (layout.seatStyles[index] === "sofa" ? 1 : 0.8);
      assert.ok(Math.hypot(avatar[0] - object.position[0], avatar[2] - object.position[2]) >= clearance - 0.001, `${theme}/${count}: furniture intersects seat ${index}`);
    });
  }
});

test("portrait cameras frame more widely than landscape and scale to larger rooms", () => {
  assert.ok(getRoomCameraDistance(9.4, 7.6, 390 / 844, 34) > getRoomCameraDistance(9.4, 7.6, 1440 / 844, 34));
  assert.ok(getRoomCameraDistance(16.4, 14.6, 390 / 844, 50) > getRoomCameraDistance(9.4, 7.6, 390 / 844, 50));
});

test("all room corners project inside the camera at portrait and landscape aspect ratios", async () => {
  const { PerspectiveCamera, Vector3 } = await import("three");
  for (const count of [1, 4, 8, 12, 16, 24]) for (const aspect of [360 / 844, 390 / 844, 1440 / 844]) {
    const layout = createRoomLayout("library", count), fov = count > 4 ? 50 : 34;
    const camera = new PerspectiveCamera(fov, aspect, 0.1, 1000);
    const distance = getRoomCameraDistance(layout.width, layout.depth, aspect, fov);
    camera.position.copy(new Vector3(0.72, 0.88, 1).normalize().multiplyScalar(distance).add(new Vector3(0, 0.6, 0)));
    camera.lookAt(0, 0.6, 0);
    camera.updateMatrixWorld();
    for (const x of [-layout.width / 2, layout.width / 2]) for (const y of [-0.18, 2.8]) for (const z of [-layout.depth / 2, layout.depth / 2]) {
      const point = new Vector3(x, y, z).project(camera);
      assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1, `${count}/${aspect}: room clipped`);
    }
  }
});

test("walking between library seats goes around the reading table", () => {
  const grid = createWalkGrid({ width: 6, depth: 5, positions: [], rotations: [], seatStyles: [], tables: [[0,0,0]], counters: [],
    objects: [{ id: "table", kind: "library-table", position: [0,0,0], rotation: 0 }] });
  const target: [number,number,number] = [0,0,1.6];
  const route = seatWalkRoute(grid,[0,0,-1.6],target);
  assert.deepEqual(route.at(-1), target);
  assert.ok(route.some(([x]) => Math.abs(x) > 1.175));
  let from = [0,0,-1.6];
  for (const corner of route) {
    for (let i=0; i<=20; i++) {
      const t=i/20, x=from[0]+(corner[0]-from[0])*t, z=from[2]+(corner[2]-from[2])*t;
      assert.ok(Math.abs(x)>1.175 || Math.abs(z)>0.6);
    }
    from = corner;
  }
});
