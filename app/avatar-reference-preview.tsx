"use client";

import { useRef, useState, type PointerEvent } from "react";
import { Canvas } from "@react-three/fiber";
import { Color } from "three";
import { avatarHairStyles, type AvatarAppearance, type AvatarHairStyle } from "@manabi/study-core";
import { LowPolyAvatar } from "./avatar-model";

/** Colors from the reference image; they sit outside the saved palette, so LowPolyAvatar is used directly. */
const referenceLook: AvatarAppearance = {
  skinTone: "#f1d5b3",
  shirtColor: "#f3f1ec",
  hairColor: "#8b5f47",
  hairStyle: "short",
  fringeStyle: "natural",
  eyeStyle: "round",
  browStyle: "soft",
  mouthStyle: "line",
  faceShape: "soft",
  outfitStyle: "shirt",
  accessoryStyle: "none",
};

const views = [
  { label: "正面", yaw: 0 },
  { label: "斜め", yaw: Math.PI / 4 },
  { label: "横", yaw: Math.PI / 2 },
  { label: "後ろ", yaw: Math.PI },
] as const;

export default function AvatarReferencePreview() {
  const [yaw, setYaw] = useState(0);
  const [hairStyle, setHairStyle] = useState<AvatarHairStyle>("short");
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
        <p>参考画像の配色で表示する比較用プレビューです。造形は本番のアバターと同じコードを使い、保存はされません。</p>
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
            <hemisphereLight args={["#fffaf0", "#b9a88f", 1.35]} />
            <directionalLight position={[-2.5, 4.5, 4.5]} intensity={2.2} castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024} shadow-bias={-0.0006} shadow-normalBias={0.02} />
            <directionalLight position={[2.5, 2, 3]} intensity={0.6} />
            <directionalLight position={[2, 3, -3]} intensity={0.5} />
            <group rotation={[0, yaw, 0]}>
              <LowPolyAvatar look={{ ...referenceLook, hairStyle }} />
            </group>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
              <planeGeometry args={[8, 8]} />
              <shadowMaterial opacity={0.13} />
            </mesh>
          </Canvas>
          <span className="avatar-reference-drag-hint" aria-hidden="true">ドラッグで回転</span>
        </div>
        <div className="avatar-reference-hair" role="group" aria-labelledby="avatar-reference-hair-label">
          <p id="avatar-reference-hair-label">髪型</p>
          <div className="avatar-reference-views">
            {avatarHairStyles.map((style) => (
              <button type="button" key={style.value} aria-pressed={hairStyle === style.value} onClick={() => setHairStyle(style.value)}>
                {style.label}
              </button>
            ))}
          </div>
        </div>
        <nav className="avatar-reference-views" aria-label="アバターの向き">
          {views.map((view) => (
            <button type="button" key={view.label} aria-pressed={Math.abs(Math.sin((yaw - view.yaw) / 2)) < 0.025} onClick={() => setYaw(view.yaw)}>
              {view.label}
            </button>
          ))}
        </nav>
      </section>
      <p className="avatar-reference-note">確認用プレビュー · ここでの切り替えは保存されません</p>
    </main>
  );
}
