"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import type { Mesh } from "three";

type Props = {
  seats: string[];
  selectedSeat: string;
  busySeats: string[];
  onSelectSeat: (seat: string) => void;
};

const positions: [number, number, number][] = [
  [-2.05, 0, 1.05], [-0.72, 0, 1.05], [0.72, 0, 1.05], [2.05, 0, 1.05],
];

export default function RoomScene({ seats, selectedSeat, busySeats, onSelectSeat }: Props) {
  return (
    <div className="room-scene-root">
      <div className="room-canvas-wrap" aria-label="3Dの自習室">
      <Canvas shadows dpr={[1, 1.5]} camera={{ position: [5.5, 6.5, 8], fov: 34 }} fallback={<div className="room-canvas-loading">3D表示を使えません。下の座席ボタンから選べます。</div>}>
        <color attach="background" args={["#e9e8d8"]} />
        <ambientLight intensity={1.6} />
        <directionalLight position={[-4, 8, 5]} intensity={2.1} castShadow shadow-mapSize={[512, 512]} />
        <RoomProps />
        {positions.map((position, index) => {
          const seat = seats[index];
          if (!seat) return null;
          return <Desk key={seat} position={position} selected={selectedSeat === seat} occupied={busySeats.includes(seat)} onClick={() => onSelectSeat(seat)} />;
        })}
        {positions.map((position, index) => busySeats.includes(seats[index]) && seats[index] !== selectedSeat
          ? <Avatar key={`member-${seats[index]}`} position={position} color={index % 2 ? "#d0a66f" : "#8b9e83"} />
          : null)}
        <Avatar position={positions[Math.max(0, seats.indexOf(selectedSeat))]} color="#d49a78" />
      </Canvas>
      <div className="scene-instruction">机を選ぶとアバターが席へ移動します</div>
      </div>
      <div className="scene-seat-controls" role="group" aria-label="座席を選択">
        {seats.map((seat) => <button key={seat} type="button" disabled={busySeats.includes(seat)} aria-pressed={selectedSeat === seat} onClick={() => onSelectSeat(seat)}>{seat} · {busySeats.includes(seat) ? "利用中" : "空席"}</button>)}
      </div>
    </div>
  );
}

function RoomProps() {
  return <>
    <mesh position={[0, -0.18, 0]} receiveShadow><boxGeometry args={[6.6, 0.3, 4.8]} /><meshStandardMaterial color="#d3c4a5" /></mesh>
    <mesh position={[0, 1.28, -2.28]}><boxGeometry args={[6.6, 2.8, 0.18]} /><meshStandardMaterial color="#f0ead8" /></mesh>
    <mesh position={[-1.8, 1.55, -2.16]}><boxGeometry args={[1.65, 1.12, 0.08]} /><meshStandardMaterial color="#a9c8bd" /></mesh>
    <mesh position={[-1.8, 1.55, -2.105]}><boxGeometry args={[0.08, 1.2, 0.04]} /><meshStandardMaterial color="#f5e8d0" /></mesh>
    <mesh position={[-1.8, 1.55, -2.1]}><boxGeometry args={[1.72, 0.07, 0.04]} /><meshStandardMaterial color="#f5e8d0" /></mesh>
    <mesh position={[1.55, 1.05, -2.02]}><boxGeometry args={[1.5, 0.12, 0.34]} /><meshStandardMaterial color="#9b7653" /></mesh>
    {[0, 1, 2].map((i) => <mesh key={i} position={[1.05 + i * 0.48, 1.31, -2.05]}><boxGeometry args={[0.24, 0.4 + (i % 2) * 0.1, 0.2]} /><meshStandardMaterial color={i === 1 ? "#d59a6b" : "#819574"} /></mesh>)}
    <Plant position={[-2.8, 0, -1.55]} /><Plant position={[2.85, 0, -1.65]} />
    <mesh position={[0, 0.005, 0.05]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[1.05, 32]} /><meshStandardMaterial color="#c7cdb5" /></mesh>
  </>;
}

function Plant({ position }: { position: [number, number, number] }) {
  return <group position={position}>
    <mesh position={[0, 0.16, 0]} castShadow><cylinderGeometry args={[0.22, 0.28, 0.32, 6]} /><meshStandardMaterial color="#c58362" /></mesh>
    {[0, 1, 2, 3].map((n) => <mesh key={n} position={[Math.cos(n * 1.57) * 0.15, 0.65 + (n % 2) * 0.12, Math.sin(n * 1.57) * 0.15]} rotation={[0.2, n, -0.35]}><dodecahedronGeometry args={[0.23, 0]} /><meshStandardMaterial color={n % 2 ? "#748e69" : "#91a47b"} /></mesh>)}
  </group>;
}

function Desk({ position, selected, occupied, onClick }: { position: [number, number, number]; selected: boolean; occupied: boolean; onClick: () => void }) {
  return <group position={position} onClick={(event) => { event.stopPropagation(); if (!occupied) onClick(); }}>
    <mesh position={[0, 0.78, 0]} castShadow><boxGeometry args={[1.05, 0.12, 0.72]} /><meshStandardMaterial color={selected ? "#d49a70" : "#a77f59"} emissive={selected ? "#9d552c" : "#000000"} emissiveIntensity={selected ? 0.14 : 0} /></mesh>
    {[-0.42, 0.42].map((x) => [-0.25, 0.25].map((z) => <mesh key={`${x}-${z}`} position={[x, 0.38, z]} castShadow><boxGeometry args={[0.07, 0.72, 0.07]} /><meshStandardMaterial color="#8a684c" /></mesh>))}
    <mesh position={[0, 0.38, 0.72]} castShadow><boxGeometry args={[0.62, 0.08, 0.62]} /><meshStandardMaterial color="#87957d" /></mesh>
    <mesh position={[0, 0.66, 0.98]}><boxGeometry args={[0.62, 0.62, 0.08]} /><meshStandardMaterial color="#87957d" /></mesh>
    <mesh position={[0.22, 0.88, -0.08]} rotation={[0, 0, -0.25]}><boxGeometry args={[0.34, 0.025, 0.23]} /><meshStandardMaterial color="#f1dfb9" /></mesh>
    {selected && <mesh position={[0, 0.03, 0.03]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.55, 0.61, 32]} /><meshBasicMaterial color="#d47b4f" /></mesh>}
    <mesh position={[0, 0.005, 0]} onClick={(event) => { event.stopPropagation(); if (!occupied) onClick(); }}><boxGeometry args={[1.35, 0.03, 1.6]} /><meshBasicMaterial transparent opacity={0} /></mesh>
  </group>;
}

function Avatar({ position, color }: { position: [number, number, number]; color: string }) {
  const group = useRef<import("three").Group>(null);
  const target = useMemo(() => [position[0], 0, position[2] + 0.85] as const, [position]);
  useFrame((_, delta) => {
    if (!group.current) return;
    group.current.position.x += (target[0] - group.current.position.x) * Math.min(1, delta * 3.5);
    group.current.position.z += (target[2] - group.current.position.z) * Math.min(1, delta * 3.5);
  });
  return <group ref={group} position={[target[0], 0, target[2]]}>
    <mesh position={[0, 0.53, 0]} castShadow><boxGeometry args={[0.42, 0.52, 0.34]} /><meshStandardMaterial color={color} /></mesh>
    <mesh position={[0, 1.02, 0]} castShadow><dodecahedronGeometry args={[0.3, 0]} /><meshStandardMaterial color="#e9b995" /></mesh>
    <mesh position={[-0.1, 1.04, 0.265]}><sphereGeometry args={[0.025, 8, 8]} /><meshBasicMaterial color="#3e4940" /></mesh>
    <mesh position={[0.1, 1.04, 0.265]}><sphereGeometry args={[0.025, 8, 8]} /><meshBasicMaterial color="#3e4940" /></mesh>
  </group>;
}
