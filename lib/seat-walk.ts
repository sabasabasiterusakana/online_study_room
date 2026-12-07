import { getRoomObjectRadius, getSeatAvatarPosition, isFloorObject, type RoomLayout, type SeatPosition } from "./room-layout";

// Sample footprints once per layout. Narrow gaps stay traversable for seats
// tucked against a wall, but the route strongly prefers the open floor.
export function createWalkGrid(layout: RoomLayout) {
  const step = 0.26;
  const cols = Math.ceil(layout.width / step), rows = Math.ceil(layout.depth / step);
  const point = (cell: number): SeatPosition => [
    ((cell % cols + 0.5) / cols - 0.5) * layout.width, 0,
    ((Math.floor(cell / cols) + 0.5) / rows - 0.5) * layout.depth,
  ];
  const cost = new Uint8Array(cols * rows);
  function footprint(x: number, z: number, halfWidth: number, halfDepth: number, rotation = 0) {
    const c = Math.cos(rotation), s = Math.sin(rotation);
    for (let i = 0; i < cost.length; i++) {
      const [px,,pz] = point(i);
      const dx = px - x, dz = pz - z;
      const edge = Math.max(Math.abs(dx*c-dz*s) - halfWidth, Math.abs(dx*s+dz*c) - halfDepth);
      if (edge < 0.18) cost[i] = Math.max(cost[i], edge < 0 ? 45 : 5);
    }
  }
  for (const object of layout.objects) {
    if (!isFloorObject(object) || object.kind.endsWith("-shelf")) continue;
    const [x,,z] = object.position;
    if (object.kind === "cafe-counter") footprint(x,z-0.72,1.61,0.32);
    else if (object.kind === "library-table") footprint(x,z,1.175,0.6);
    else {
      const size = getRoomObjectRadius(object.kind);
      footprint(x,z,size*0.83,size*0.83,object.rotation);
    }
  }
  layout.positions.forEach((seat,i) => {
    const style = layout.seatStyles[i], rotation = layout.rotations[i];
    const [x,,z] = getSeatAvatarPosition(seat,rotation,style);
    footprint(x,z,style === "sofa" ? 0.73 : 0.32,0.33,rotation);
    if (["desk","school-chair","school-stool","reading-chair"].includes(style))
      footprint(seat[0],seat[2],0.525,0.36,rotation);
  });
  return { cols, rows, point, cost, width: layout.width, depth: layout.depth };
}

export function seatWalkRoute(grid: ReturnType<typeof createWalkGrid>, start: SeatPosition, target: SeatPosition): SeatPosition[] {
  const { cols, rows, width, depth, point, cost } = grid;
  const cellAt = (p: SeatPosition) => Math.min(rows-1,Math.max(0,Math.floor((p[2]/depth+0.5)*rows)))*cols
    + Math.min(cols-1,Math.max(0,Math.floor((p[0]/width+0.5)*cols)));
  const first = cellAt(start), last = cellAt(target);
  const previous = new Int32Array(cost.length).fill(-1);
  const distance = new Float64Array(cost.length).fill(Infinity);
  const estimate = (cell: number) => Math.hypot(cell%cols-last%cols, Math.floor(cell/cols)-Math.floor(last/cols));
  const pending = new Set([first]);
  distance[first] = 0;
  while (pending.size) {
    let cell = first, best = Infinity;
    for (const next of pending) {
      const score = distance[next] + estimate(next);
      if (score < best) { cell = next; best = score; }
    }
    if (cell === last) break;
    pending.delete(cell);
    const x = cell % cols, z = Math.floor(cell / cols);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if ((!dx && !dz) || x+dx < 0 || x+dx >= cols || z+dz < 0 || z+dz >= rows) continue;
      const next = cell+dx+dz*cols;
      const corner = dx && dz ? Math.min(cost[cell+dx],cost[cell+dz*cols]) : 0;
      const weight = Math.max((cost[cell]+cost[next])/2, corner);
      const candidate = distance[cell] + Math.hypot(dx,dz)*(1+weight);
      if (candidate >= distance[next]) continue;
      previous[next] = cell;
      distance[next] = candidate;
      pending.add(next);
    }
  }
  const cells: number[] = [];
  for (let cell = last; cell !== first && cell !== -1; cell = previous[cell]) cells.push(cell);
  cells.reverse();
  // Only change heading at a corner, not at every grid sample.
  const route = cells.flatMap((cell,i) => i < cells.length-1 && cell-(cells[i-1] ?? first) !== cells[i+1]-cell ? [point(cell)] : []);
  return [...route,target];
}
