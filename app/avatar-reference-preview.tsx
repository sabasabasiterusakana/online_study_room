"use client";

import { useRef, useState, type PointerEvent } from "react";
import { Canvas } from "@react-three/fiber";
import { Color } from "three";
import { AvatarReferenceModel } from "./avatar-reference-model";

const views = [
  { label: "正面", yaw: 0 },
  { label: "斜め", yaw: Math.PI / 4 },
  { label: "横", yaw: Math.PI / 2 },
  { label: "後ろ", yaw: Math.PI },
] as const;

export default function AvatarReferencePreview() {
  const [yaw, setYaw] = useState(0);
  const drag = useRef<{ pointerId: number; startX: number; startYaw: number } | null>(null);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, startX: event.clientX, startYaw: yaw };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    setYaw(drag.current.startYaw + (event.clientX - drag.current.startX) * 0.012);
  };
  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  return (
    <main className="avatar-reference-page">
      <header className="avatar-reference-heading">
        <a href="/?designPreview=1" className="avatar-reference-back">← キャラメイクへ</a>
        <p className="avatar-reference-eyebrow">3Dモデル試作</p>
        <h1>ブロック調アバター</h1>
        <p>添付画像の頭身・面取り・配色を参考にした、保存されない単体プレビューです。</p>
      </header>
      <section className="avatar-reference-panel" aria-label="アバターモデルの確認">
        <div
          className="avatar-reference-canvas"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          aria-label="ドラッグで回転できる3Dアバター"
        >
          <Canvas
            dpr={[1, 1.5]}
            orthographic
            camera={{ position: [0, 1.1, 4.6], zoom: 180 }}
            shadows
            fallback={<div className="avatar-reference-fallback" role="status">この端末では3D表示を利用できません。</div>}
            onCreated={({ scene, camera }) => {
              scene.background = new Color("#eee9dc");
              camera.lookAt(0, 1.1, 0);
            }}
          >
            <ambientLight intensity={1.1} />
            <directionalLight position={[-3, 5, 4]} intensity={2.1} castShadow shadow-mapSize-width={512} shadow-mapSize-height={512} />
            <directionalLight position={[2, 3, -3]} intensity={0.55} />
            <group rotation={[0, yaw, 0]}>
              <AvatarReferenceModel />
            </group>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
              <planeGeometry args={[8, 8]} />
              <shadowMaterial opacity={0.13} />
            </mesh>
          </Canvas>
          <span className="avatar-reference-drag-hint" aria-hidden="true">ドラッグで回転</span>
        </div>
        <nav className="avatar-reference-views" aria-label="アバターの向き">
          {views.map((view) => (
            <button type="button" key={view.label} aria-pressed={Math.abs(Math.sin((yaw - view.yaw) / 2)) < 0.025} onClick={() => setYaw(view.yaw)}>
              {view.label}
            </button>
          ))}
        </nav>
      </section>
      <p className="avatar-reference-note">確認用プレビュー · 既存アバター設定や自習室の表示には反映しません</p>
    </main>
  );
}
