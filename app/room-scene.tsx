"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { BufferGeometry, CanvasTexture, Float32BufferAttribute, MOUSE, PerspectiveCamera, Sprite, SpriteMaterial, TOUCH } from "three";
import { type AvatarAppearance } from "@manabi/study-core";
import type { RoomTheme } from "@/lib/room-makeover";
import type { RoomPresence } from "@/lib/supabase/presence";
import { createRoomLayout, reconcileRoomLayout, getRoomCameraDistance, getSeatPose, getSeatAvatarPosition, isRoomLayoutSnapshot, LIBRARY_TABLE_SIZE, type RoomObject, type RoomObjectKind, type SeatPosition, type SeatStyle } from "@/lib/room-layout";
import { createWalkGrid, seatWalkRoute } from "@/lib/seat-walk";
import { AvatarModel } from "./avatar-model";
import { PetModel } from "./pet-model";

type Props = {
  seats: string[];
  selectedSeat: string | null;
  busySeats: string[];
  ownAppearance: AvatarAppearance;
  ownAvatarCosmetic: string | null;
  members: RoomPresence[];
  onOpenMember: (userId: string) => void;
  pets: { seat: string; level: number; species?: "sprout" | "cloud" | "ember"; avatarCosmetic: string | null; petCosmetic: string | null; appearance: AvatarAppearance }[];
  theme: RoomTheme;
  reduceMotion?: boolean;
  onSelectSeat: (seat: string) => void;
};


function getSeatLabel(index: number, style: SeatStyle) {
  const label = style === "sofa" ? "ソファ席" : style === "reading-chair" ? "読書椅子" : style === "cafe-chair" ? "テーブル席" : style.startsWith("library-") ? "閲覧席" : style.startsWith("school-") ? "教室席" : style === "desk" ? "机" : "カウンター席";
  return `${label} ${index + 1}`;
}
const waitingPosition: [number, number, number] = [0, 0, -1.75];
const themeColors: Record<RoomTheme, { background: string; floor: string; wall: string; desk: string; chair: string; rug: string; shelf: string }> = {
  garden: { background: "#e9e8d8", floor: "#d3c4a5", wall: "#f0ead8", desk: "#a77f59", chair: "#87957d", rug: "#c7cdb5", shelf: "#9b7653" },
  library: { background: "#e7e8df", floor: "#c7c5b9", wall: "#ecece3", desk: "#88745e", chair: "#727d70", rug: "#c4c9bc", shelf: "#879184" },
  evening: { background: "#e9eee8", floor: "#c9d1c6", wall: "#eef1e9", desk: "#9b805f", chair: "#7f927f", rug: "#d3ddcf", shelf: "#85947f" },
  cafe: { background: "#eee5d8", floor: "#c7ad8c", wall: "#f3e9da", desk: "#916746", chair: "#798773", rug: "#d9c7ad", shelf: "#76523d" },
  "room-coast": { background: "#dcebea", floor: "#ccb594", wall: "#e2efea", desk: "#9e7555", chair: "#67939a", rug: "#a5c8c5", shelf: "#718f90" },
  "room-stars": { background: "#c9d0dc", floor: "#9299aa", wall: "#69758c", desk: "#8e7666", chair: "#788598", rug: "#9da6b5", shelf: "#555e73" },
  "room-glasshouse": { background: "#e1ecdc", floor: "#c9bba0", wall: "#d4e1cc", desk: "#927657", chair: "#789375", rug: "#afc8a6", shelf: "#67836e" },
  "room-atelier": { background: "#f1e5d9", floor: "#d7bca6", wall: "#f2e4d5", desk: "#aa795b", chair: "#ab7968", rug: "#dac7a5", shelf: "#9a775e" },
  "room-tea": { background: "#e8e6d7", floor: "#c6bf8d", wall: "#e9e4cc", desk: "#896648", chair: "#748366", rug: "#acb58a", shelf: "#826546" },
};

export default function RoomScene({ seats, selectedSeat, busySeats, ownAppearance, ownAvatarCosmetic, members, onOpenMember, pets, theme, reduceMotion = false, onSelectSeat }: Props) {
  const [systemReduceMotion, setSystemReduceMotion] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setSystemReduceMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const reducedMotion = reduceMotion || systemReduceMotion;
  const colors = themeColors[theme];
  const baseLayout = useMemo(() => createRoomLayout(theme, seats.length), [theme, seats.length]);
  const layoutKey = `study-room-layout:real-layout-v13:${theme}:${seats.length}`;
  const [savedLayoutState, setLayout] = useState(baseLayout);
  const [readyLayoutKey, setReadyLayoutKey] = useState("");
  const layout = readyLayoutKey === layoutKey ? savedLayoutState : baseLayout;
  useEffect(() => {
    let nextLayout = baseLayout;
    try {
      const saved = window.localStorage.getItem(layoutKey);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (isRoomLayoutSnapshot(parsed, seats.length)) {
          nextLayout = reconcileRoomLayout(baseLayout, parsed);
        }
      }
    } catch { /* Invalid saved data falls back to the authored layout. */ }
    setLayout(nextLayout);
    setReadyLayoutKey(layoutKey);
  }, [baseLayout, layoutKey, seats.length]);
  useEffect(() => {
    if (readyLayoutKey !== layoutKey) return;
    try { window.localStorage.setItem(layoutKey, JSON.stringify(layout)); } catch { /* Keep the authored room available if storage is unavailable. */ }
  }, [layout, layoutKey, readyLayoutKey]);
  const walkGrid = useMemo(() => createWalkGrid(layout), [layout]);
  const positions = layout.positions;
  const selectedIndex = selectedSeat === null ? -1 : seats.indexOf(selectedSeat);
  const framing = Math.max(layout.width, layout.depth);
  const cameraDistance = framing * 1.5;
  return (
    <div className="room-scene-root">
      <div className="room-canvas-wrap" aria-label="3Dの自習室">
      <Canvas key={layoutKey} frameloop="demand" shadows={false} dpr={[1, 1.25]} camera={{ position: [cameraDistance * 0.72, cameraDistance * 0.88, cameraDistance], fov: seats.length > 4 ? 50 : 34 }} fallback={<div className="room-canvas-loading" role="status">3D表示を利用できません。席一覧から着席できます。</div>}>
        <color attach="background" args={[colors.background]} />
        <ambientLight intensity={theme === "library" ? 1.35 : 1.6} color="#ffffff" />
        <directionalLight position={[-4, 8, 5]} intensity={1.9} color="#fffdf4" />
        <RoomCameraControls width={layout.width} depth={layout.depth} reducedMotion={reducedMotion} />
        <RoomProps theme={theme} width={layout.width} depth={layout.depth} />
        {layout.objects.filter(object => !isSideWallFixture(object)).map((object) => <RoomObjectModel key={object.id} object={object} theme={theme} width={layout.width} depth={layout.depth} />)}
        <SideWall width={layout.width} depth={layout.depth} theme={theme} fixtures={layout.objects.filter(isSideWallFixture)} />
        {positions.map((position, index) => {
          const seat = seats[index];
          if (!seat) return null;
          return <Desk key={seat} seat={seat} label={getSeatLabel(index, layout.seatStyles[index])} position={position} rotation={layout.rotations[index]} theme={theme} seatStyle={layout.seatStyles[index]} selected={selectedSeat === seat} occupied={busySeats.includes(seat)} onClick={() => onSelectSeat(seat)} />;
        })}
        {members.map((member) => {
          const index = seats.indexOf(member.seat_id);
          if (index < 0) return null;
          return <Avatar walkGrid={walkGrid} key={member.user_id} position={positions[index]} rotation={layout.rotations[index]} sitting startsAtTarget reducedMotion={reducedMotion} seatStyle={layout.seatStyles[index]} accessory={member.avatar_cosmetic} appearance={member.avatar_appearance} onOpen={() => onOpenMember(member.user_id)} />;
        })}
        <Avatar walkGrid={walkGrid} position={selectedIndex >= 0 ? positions[selectedIndex] : waitingPosition} rotation={selectedIndex >= 0 ? layout.rotations[selectedIndex] : 0} reducedMotion={reducedMotion} sitting={selectedIndex >= 0} seatStyle={selectedIndex >= 0 ? layout.seatStyles[selectedIndex] : "desk"} accessory={ownAvatarCosmetic} appearance={ownAppearance} />
        {pets.map((pet) => {
          const index = seats.indexOf(pet.seat);
          if (index < 0) return null;
          const rotation = layout.rotations[index];
          const seatCenterZ = getSeatPose(layout.seatStyles[index]).centerZ;
          const avatarX = positions[index][0] + Math.sin(rotation) * seatCenterZ;
          const avatarZ = positions[index][2] + Math.cos(rotation) * seatCenterZ;
          return <PetCompanion key={`pet-${pet.seat}`} level={pet.level} species={pet.species} decoration={pet.petCosmetic} position={[avatarX + Math.cos(rotation) * 0.72 + Math.sin(rotation) * 0.15, 0, avatarZ - Math.sin(rotation) * 0.72 + Math.cos(rotation) * 0.15]} />;
        })}
      </Canvas>
      <button type="button" className="scene-camera-reset" onClick={() => window.dispatchEvent(new Event("room-camera-reset"))}>視点を戻す</button>
      </div>
    </div>
  );
}

function PetCompanion({ position, level, species = "sprout", decoration }: { position: SeatPosition; level: number; species?: "sprout" | "cloud" | "ember"; decoration: string | null }) {
  return <group position={position} scale={0.62}><PetModel level={level} species={species} decoration={decoration} /></group>;
}
function RoomCameraControls({ width, depth, reducedMotion }: { width: number; depth: number; reducedMotion: boolean }) {
  const { camera, gl, invalidate, size } = useThree();
  const controlsRef = useRef<OrbitControls | null>(null);

  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controlsRef.current = controls;
    const distance = getRoomCameraDistance(width, depth, size.width / Math.max(1, size.height), camera instanceof PerspectiveCamera ? camera.fov : 34);
    const directionLength = Math.hypot(0.72, 0.88, 1);
    camera.position.set(distance * 0.72 / directionLength, 0.6 + distance * 0.88 / directionLength, distance / directionLength);
    const onChange = () => invalidate();
    const resetView = () => {
      controls.reset();
      controls.update();
      invalidate();
    };
    controls.target.set(0, 0.6, 0);
    controls.enabled = true;
    controls.saveState();
    controls.enableDamping = !reducedMotion;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.mouseButtons.LEFT = MOUSE.ROTATE;
    controls.mouseButtons.MIDDLE = MOUSE.DOLLY;
    controls.mouseButtons.RIGHT = MOUSE.PAN;
    controls.minDistance = 4.5;
    controls.maxDistance = Math.max(30, distance * 2);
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
      controlsRef.current = null;
    };
  }, [camera, gl.domElement, depth, invalidate, width, size.width, size.height]);

  useEffect(() => {
    if (controlsRef.current) controlsRef.current.enableDamping = !reducedMotion;
    invalidate();
  }, [reducedMotion, invalidate]);

  useFrame(() => { controlsRef.current?.update(); });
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
    <mesh position={[width / 2 - 0.07, 0.035, 0]}><boxGeometry args={[0.14, 0.13, depth]} /><meshStandardMaterial color={colors.shelf} /></mesh>
  </>;
}

function isSideWallFixture(object: RoomObject) {
  return object.id === "wall-clock" || object.id === "notice-board" || object.id === "side-shelf";
}

function SideWall({ width, depth, theme, fixtures }: { width: number; depth: number; theme: RoomTheme; fixtures: RoomObject[] }) {
  const wall = useRef<import("three").Group>(null);
  useFrame(({ camera }) => {
    if (wall.current) wall.current.visible = camera.position.x < width / 2;
  });
  return <group ref={wall}>
    <mesh position={[width / 2 - 0.07, 1.28, 0]}><boxGeometry args={[0.14, 2.8, depth]} /><meshStandardMaterial color={themeColors[theme].wall} /></mesh>
    {fixtures.map(object => <RoomObjectModel key={object.id} object={object} theme={theme} width={width} depth={depth} />)}
  </group>;
}

function RoomObjectModel({ object, theme, width, depth }: { object: RoomObject; theme: RoomTheme; width: number; depth: number }) {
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
  return <group position={object.position} rotation={[0, object.rotation, 0]}>{model}</group>;
}

function SharedLibraryTable({ position, long = false }: { position: SeatPosition; long?: boolean }) {
  const width = long ? 3.1 : LIBRARY_TABLE_SIZE[0];
  return <group>
    <group position={position}>
    <mesh position={[0, 0.78, 0]} castShadow><boxGeometry args={[width, 0.14, long ? 1.55 : LIBRARY_TABLE_SIZE[1]]} /><meshStandardMaterial color="#88745e" /></mesh>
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

function RoomSetWindow({ theme }: { theme: RoomTheme }) {
  const panel = (x: number, y: number, z: number, w: number, h: number, color: string) =>
    <mesh position={[x, y, z]}><boxGeometry args={[w, h, 0.05]} /><meshStandardMaterial color={color} /></mesh>;
  if (theme === "room-coast") return <>{[-1.5, 0, 1.5].map(x => <group key={x} position={[x, 0, 0]}>
    <mesh><circleGeometry args={[0.66, 24]} /><meshBasicMaterial color="#bcdde2" /></mesh>
    <mesh position={[0, 0, 0.02]}><circleGeometry args={[0.66, 24, Math.PI, Math.PI]} /><meshBasicMaterial color="#729ca3" /></mesh>
    <mesh position={[0, 0, 0.045]}><torusGeometry args={[0.69, 0.07, 5, 24]} /><meshStandardMaterial color="#a68155" /></mesh>
    {panel(-0.12, -0.23, 0.035, 0.36, 0.025, "#dbe9db")}
  </group>)}</>;
  if (theme === "room-stars") {
    const stars = [[-1.93,0.35],[-1.2,-0.1],[-0.5,0.48],[0.03,0.15],[0.9,0.38],[1.62,-0.38]];
    return <>{panel(0,0,0,4.8,1.78,"#38445e")}{stars.map(([x,y],i) => {
      const next = stars[i+1];
      return <group key={x}><mesh position={[x,y,0.08]}><octahedronGeometry args={[0.09]} /><meshBasicMaterial color="#f2d99e" /></mesh>
        {next && <mesh position={[(x+next[0])/2,(y+next[1])/2,0.05]} rotation={[0,0,Math.atan2(next[1]-y,next[0]-x)]}><boxGeometry args={[Math.hypot(next[0]-x,next[1]-y),0.024,0.02]} /><meshBasicMaterial color="#aebad3" /></mesh>}
      </group>;
    })}</>;
  }
  if (theme === "room-atelier") return <>{["#ac6954","#be964e","#658c84"].map((paint,i) => <group key={paint} position={[(i-1)*1.35,0,0]} rotation={[0,0,(i-1)*0.045]}>
    {panel(0,0,0,1.13,1.48,"#aa835c")}{panel(0,0,0.06,1.02,1.37,"#f8edce")}
    <mesh position={[0,0.15,0.1]}><circleGeometry args={[0.3, i === 0 ? 3 : i === 1 ? 4 : 20]} /><meshBasicMaterial color={paint} /></mesh>
    {panel(0,-0.38,0.12,0.47,0.05,paint)}
  </group>)}</>;
  const tea = theme === "room-tea";
  const wood = tea ? "#876c50" : "#718a74";
  return <>{panel(0,0,0,4.85,1.8,tea ? "#f1dfba" : "#c1dcd0")}
    {[-2.4,-1.6,-0.8,0,0.8,1.6,2.4].map(x => <group key={x}>{panel(x,0,0.09,0.042,1.8,wood)}</group>)}
    {[-0.88,0,0.88].map(y => <group key={y}>{panel(0,y,0.1,4.85,0.045,wood)}</group>)}
    {tea ? <group position={[1.5,0,0.16]}>{panel(0,0,0,0.67,1.56,"#8a9373")}{panel(0,0,0.05,0.55,1.32,"#f0e6ca")}
      <mesh position={[0,0.17,0.09]}><ringGeometry args={[0.15,0.19,18]} /><meshBasicMaterial color="#595f50" /></mesh></group>
    : [-1.4,0,1.4].map(x => <group key={x} position={[x,-0.75,0.2]}>
      {panel(0,0.55,0,0.04,1.2,"#5e7859")}{[0,1,2,3].map(i => <mesh key={i} position={[i%2 ? 0.14 : -0.14,0.26+i*0.21,0.04]} rotation={[0,0,i%2 ? -0.7 : 0.7]} scale={[0.12,0.28,0.06]}><icosahedronGeometry args={[1,0]} /><meshStandardMaterial color={i%2 ? "#63895f" : "#90a56e"} /></mesh>)}
    </group>)}
  </>;
}

function StudyWallFeature({ theme }: { theme: RoomTheme }) {
  if (theme.startsWith("room-")) return <group position={[0, 1.53, -2.21]}><RoomSetWindow theme={theme} /></group>;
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
  if (theme === "room-tea") return <group>
    {Array.from({length: Math.ceil(width / 1.25) - 1}, (_, i) => <mesh key={i} position={[-width/2+(i+1)*1.25,-0.024,0]}><boxGeometry args={[0.055,0.01,depth]} /><meshStandardMaterial color="#7f8868" /></mesh>)}
    {Array.from({length: Math.ceil(depth / 2.5) - 1}, (_, i) => <mesh key={i} position={[0,-0.023,-depth/2+(i+1)*2.5]}><boxGeometry args={[width,0.01,0.035]} /><meshStandardMaterial color="#8d9373" /></mesh>)}
  </group>;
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

function Desk({ seat, label, position, rotation, theme, seatStyle, selected, occupied, onClick }: { seat: string; label: string; position: [number, number, number]; rotation: number; theme: RoomTheme; seatStyle: SeatStyle; selected: boolean; occupied: boolean; onClick: () => void }) {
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

  const markerZ = getSeatPose(seatStyle).centerZ;
  useEffect(() => () => { document.body.style.cursor = ""; }, []);
  return <group
    position={position}
    rotation={[0, rotation, 0]}
    onClick={(event) => {
      if (event.delta > 5) return;
      event.stopPropagation();
      if (!occupied) onClick();
    }}
    onPointerOver={(event) => { event.stopPropagation(); if (!occupied) { setHovered(true); document.body.style.cursor = "pointer"; } }}
    onPointerOut={() => { setHovered(false); document.body.style.cursor = ""; }}
  >
    {tagSprite && <primitive object={tagSprite} position={[0, 2.02, 0]} scale={[1.42, 0.48, 1]} />}
    {!occupied && !selected && <mesh position={[0, 0.68, markerZ]}><cylinderGeometry args={[0.38, 0.38, 1.34, 20]} /><meshBasicMaterial color="#e5bf42" transparent opacity={hovered ? 0.68 : 0.48} depthWrite={false} /></mesh>}
    {["desk", "school-chair", "school-stool", "reading-chair"].includes(seatStyle) && <>
      <mesh position={[0, 0.78, 0]} castShadow><boxGeometry args={[1.05, 0.12, 0.72]} /><meshStandardMaterial color={selected ? "#d49a70" : hovered && !occupied ? "#bd9870" : colors.desk} emissive={selected ? "#9d552c" : hovered && !occupied ? "#597443" : "#000000"} emissiveIntensity={selected || hovered && !occupied ? 0.14 : 0} /></mesh>
      <mesh position={[0, 0.71, 0.26]}><boxGeometry args={[0.58, 0.13, 0.12]} /><meshStandardMaterial color="#8b6b4c" /></mesh>
      <mesh position={[0, 0.72, 0.33]}><boxGeometry args={[0.16, 0.025, 0.025]} /><meshStandardMaterial color="#d4b77b" /></mesh>
      {[-0.42, 0.42].map((x) => [-0.25, 0.25].map((z) => <mesh key={`${x}-${z}`} position={[x, 0.38, z]} castShadow><boxGeometry args={[0.07, 0.72, 0.07]} /><meshStandardMaterial color="#8a684c" /></mesh>))}
      <mesh position={[0, 0.16, -0.2]}><boxGeometry args={[0.82, 0.055, 0.06]} /><meshStandardMaterial color="#8a684c" /></mesh>
    </>}
    {seatStyle === "sofa" ? <SofaSeat theme={theme} /> : seatStyle.startsWith("library-") ? <group>
      <mesh position={[0, 0.38, 0]} castShadow><boxGeometry args={[seatStyle === "library-bench" ? 0.92 : 0.7, 0.1, 0.62]} /><meshStandardMaterial color={seatStyle === "library-armchair" ? "#71806c" : colors.chair} /></mesh>
      <mesh position={[0, seatStyle === "library-armchair" ? 0.68 : 0.67, 0.26]}><boxGeometry args={[seatStyle === "library-bench" ? 0.92 : 0.7, seatStyle === "library-armchair" ? 0.55 : 0.62, 0.09]} /><meshStandardMaterial color={seatStyle === "library-armchair" ? "#71806c" : colors.chair} /></mesh>
      {seatStyle === "library-armchair" && [-0.38, 0.38].map((x) => <mesh key={x} position={[x, 0.54, 0.02]}><boxGeometry args={[0.1, 0.28, 0.48]} /><meshStandardMaterial color="#71806c" /></mesh>)}
      <mesh position={[0, 0.44, 0.3]}><boxGeometry args={[seatStyle === "library-bench" ? 0.72 : 0.52, 0.035, 0.045]} /><meshStandardMaterial color="#c7b49a" /></mesh>
      {[-0.25, 0.25].flatMap((x) => [-0.22, 0.22].map((z) => <mesh key={`${x}:${z}`} position={[x, 0.18, z]}><boxGeometry args={[0.065, 0.36, 0.065]} /><meshStandardMaterial color={colors.chair} /></mesh>))}
    </group> : seatStyle === "cafe-chair" ? <group>
      <mesh position={[0, 0.38, 0]} castShadow><boxGeometry args={[0.58, 0.09, 0.58]} /><meshStandardMaterial color="#8b7864" /></mesh>
      <mesh position={[0, 0.67, 0.24]}><boxGeometry args={[0.58, 0.58, 0.08]} /><meshStandardMaterial color="#8b7864" /></mesh>
      <mesh position={[0, 0.43, 0]}><boxGeometry args={[0.44, 0.025, 0.44]} /><meshStandardMaterial color="#c7b49a" /></mesh>
      <mesh position={[0, 0.51, 0.24]}><boxGeometry args={[0.43, 0.06, 0.04]} /><meshStandardMaterial color="#c7b49a" /></mesh>
      {[-0.22, 0.22].flatMap((x) => [-0.22, 0.22].map((z) => <mesh key={`${x}:${z}`} position={[x, 0.17, z]}><boxGeometry args={[0.06, 0.34, 0.06]} /><meshStandardMaterial color="#8b7864" /></mesh>))}
    </group> : seatStyle === "cafe-stool" || seatStyle === "cafe-backless-stool" ? <group scale={[1, 0.625, 1]}>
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
      {[-0.22, 0.22].flatMap((x) => [-0.22, 0.22].map((z) => <mesh key={`leg:${x}:${z}`} position={[x, seatStyle === "reading-chair" ? 0.155 : 0.17, 0.72 + z]}><boxGeometry args={[0.06, seatStyle === "reading-chair" ? 0.31 : 0.34, 0.06]} /><meshStandardMaterial color={colors.chair} /></mesh>))}
      <mesh position={[0.22, 0.88, -0.08]} rotation={[0, 0, -0.25]}><boxGeometry args={[0.34, 0.025, 0.23]} /><meshStandardMaterial color="#f1dfb9" /></mesh>
      <mesh position={[0.22, 0.895, -0.08]} rotation={[0, 0, -0.25]}><boxGeometry args={[0.025, 0.009, 0.18]} /><meshBasicMaterial color="#ce9b70" /></mesh>
      <group position={[-0.34, 0.84, -0.12]}>
        <mesh position={[0, 0.05, 0]}><cylinderGeometry args={[0.055, 0.06, 0.1, 8]} /><meshStandardMaterial color="#71846d" /></mesh>
        <mesh position={[0, 0.18, 0]}><cylinderGeometry args={[0.018, 0.018, 0.18, 6]} /><meshStandardMaterial color="#8e795a" /></mesh>
        <mesh position={[0.04, 0.29, 0]} rotation={[0, 0, -0.25]}><coneGeometry args={[0.12, 0.14, 8, 1, true]} /><meshStandardMaterial color="#d2b77f" side={2} /></mesh>
      </group>
    </>}
    {selected && <mesh position={[0, 0.03, markerZ]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.55, 0.61, 32]} /><meshBasicMaterial color="#d47b4f" /></mesh>}
    <mesh position={[0, 0.005, markerZ]}><boxGeometry args={seatStyle === "sofa" ? [1.7, 0.03, 1.4] : [1.05, 0.03, 1.05]} /><meshBasicMaterial transparent opacity={0} /></mesh>
  </group>;
}

function SofaSeat({ theme }: { theme: RoomTheme }) {
  const fabric = theme === "cafe" ? ["#9a7658", "#8a674c", "#73553f"] : theme === "library" ? ["#71806d", "#637260", "#566553"] : theme === "evening" ? ["#7f927f", "#6f826f", "#5e715e"] : ["#8c987b", "#78896e", "#718269"];
  return <group>
    {[-0.5, 0.5].flatMap((x) => [0.45, 0.98].map((z) => <mesh key={`${x}:${z}`} position={[x, 0.095, z]}><boxGeometry args={[0.1, 0.19, 0.1]} /><meshStandardMaterial color="#705740" /></mesh>))}
    <mesh position={[0, 0.29, 0.72]} castShadow><boxGeometry args={[1.38, 0.2, 0.76]} /><meshStandardMaterial color={fabric[0]} /></mesh>
    <mesh position={[0, 0.62, 1.03]}><boxGeometry args={[1.38, 0.62, 0.16]} /><meshStandardMaterial color={fabric[1]} /></mesh>
    {[-0.67, 0.67].map((x) => <mesh key={x} position={[x, 0.47, 0.72]}><boxGeometry args={[0.16, 0.42, 0.78]} /><meshStandardMaterial color={fabric[2]} /></mesh>)}
    <mesh position={[0, 0.405, 0.61]}><boxGeometry args={[1.02, 0.055, 0.52]} /><meshStandardMaterial color="#d1c4a8" /></mesh>
  </group>;
}

function Avatar({ walkGrid, position, rotation = 0, startsAtTarget = false, reducedMotion = false, sitting = false, seatStyle = "desk", accessory, appearance, onOpen }: {
  walkGrid: ReturnType<typeof createWalkGrid>; position: SeatPosition; rotation?: number; startsAtTarget?: boolean; reducedMotion?: boolean; sitting?: boolean;
  seatStyle?: SeatStyle; accessory?: string | null; appearance?: AvatarAppearance | null; onOpen?: () => void;
}) {
  const group = useRef<import("three").Group>(null);
  const target = useMemo(() => sitting ? getSeatAvatarPosition(position, rotation, seatStyle)
    : position, [position, rotation, sitting, seatStyle]);
  const initialPosition = useRef(startsAtTarget ? target : waitingPosition).current;
  const path = useRef<SeatPosition[]>([]);
  const stride = useRef(0);
  const settling = useRef(false);
  const initialRotation = useRef(rotation + Math.PI).current;
  const [arrived, setArrived] = useState(startsAtTarget);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    const avatar = group.current;
    if (!avatar) return;
    settling.current = false;
    if (reducedMotion || avatar.position.distanceToSquared({ x: target[0], y: target[1], z: target[2] }) < 0.0001) {
      avatar.position.set(...target);
      avatar.rotation.y = rotation + Math.PI;
      path.current = [];
      setArrived(true);
      invalidate();
      return;
    }
    path.current = seatWalkRoute(walkGrid, [avatar.position.x, 0, avatar.position.z], target);
    stride.current = 0;
    setArrived(false);
    invalidate();
  }, [invalidate, reducedMotion, rotation, target, walkGrid]);
  useFrame((_, delta) => {
    const avatar = group.current;
    if (!avatar || (!path.current.length && !settling.current)) return;
    const dt = Math.min(delta, 0.05);
    const waypoint = path.current[0] ?? target;
    const dx = waypoint[0] - avatar.position.x, dz = waypoint[2] - avatar.position.z;
    const distance = Math.hypot(dx, dz);
    const facing = settling.current ? rotation + Math.PI : Math.atan2(dx,dz);
    const turn = Math.atan2(Math.sin(facing-avatar.rotation.y), Math.cos(facing-avatar.rotation.y));
    avatar.rotation.y += Math.sign(turn)*Math.min(Math.abs(turn),dt*10);
    if (settling.current) {
      if (Math.abs(turn) < 0.06) {
        avatar.rotation.y = facing;
        avatar.position.set(...target);
        settling.current = false;
        setArrived(true);
      }
    } else {
      const step = Math.min(distance, dt * (Math.abs(turn) > 0.8 ? 0.85 : 2.25));
      if (distance > 0) {
        avatar.position.x += dx/distance*step;
        avatar.position.z += dz/distance*step;
      }
      stride.current += step;
      avatar.position.y = 0.035*Math.abs(Math.sin(stride.current*5));
      if (distance-step < 0.001) {
        path.current.shift();
        settling.current = path.current.length === 0;
      }
    }
    invalidate();
  });
  return <group ref={group} position={initialPosition} rotation={[0, initialRotation, 0]} onClick={onOpen ? (event) => {
    if (event.delta > 5) return;
    event.stopPropagation();
    onOpen();
  } : undefined}>
    <AvatarModel appearance={appearance} sitting={sitting && arrived} walking={!arrived && !reducedMotion} accessory={accessory} />
  </group>;
}
