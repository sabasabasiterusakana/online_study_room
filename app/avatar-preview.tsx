"use client";

import { useRef, useState, type PointerEvent } from "react";
import { Canvas } from "@react-three/fiber";
import { Color } from "three";
import type { AvatarAppearance } from "@manabi/study-core";
import { AvatarModel } from "./avatar-model";

const views = [
  { label: "正面", yaw: 0, pitch: 0 },
  { label: "斜め", yaw: Math.PI / 4, pitch: 0 },
  { label: "左側", yaw: Math.PI / 2, pitch: 0 },
  { label: "後ろ", yaw: Math.PI, pitch: 0 },
  { label: "右側", yaw: -Math.PI / 2, pitch: 0 },
  { label: "斜め上", yaw: Math.PI / 4, pitch: -0.2 },
] as const;

export default function AvatarPreview({ appearance, accessory }: { appearance: AvatarAppearance; accessory?: string | null }) {
  const [rotation, setRotation] = useState({ yaw: 0, pitch: 0 });
  const [previewMode, setPreviewMode] = useState<"selected" | "mashTrial">("selected");
  const drag = useRef<{ id: number; x: number; y: number; rotation: { yaw: number; pitch: number } } | null>(null);
  const previewAppearance = previewMode === "mashTrial" ? { ...appearance, hairStyle: "mash" as const } : appearance;

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, rotation };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || drag.current.id !== event.pointerId) return;
    setRotation({
      yaw: drag.current.rotation.yaw + (event.clientX - drag.current.x) * 0.012,
      pitch: Math.max(-0.42, Math.min(0.22, drag.current.rotation.pitch - (event.clientY - drag.current.y) * 0.008)),
    });
  };
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  return <div className="shared-avatar-preview" aria-label="アバタープレビュー">
    <div className="shared-avatar-canvas" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}>
      <Canvas
        frameloop="demand"
        dpr={[1, 1.25]}
        camera={{ position: [0, 0.86, 3.8], fov: 36 }}
        fallback={<div className="shared-avatar-fallback" role="status">この端末では3Dプレビューを表示できません。選択した内容は保存できます。</div>}
        onCreated={({ scene, camera }) => { scene.background = new Color("#e8eadc"); camera.lookAt(0, 0.86, 0); }}
      >
        <ambientLight intensity={1.25} />
        <directionalLight position={[-2.5, 4, 4]} intensity={2.1} />
        <directionalLight position={[2, 2, -3]} intensity={0.65} />
        <group rotation={[rotation.pitch, rotation.yaw, 0]}>
          <AvatarModel appearance={previewAppearance} accessory={accessory} hairVariant={previewMode === "mashTrial" ? "trial" : "current"} />
        </group>
      </Canvas>
      <span className="shared-avatar-drag-hint" aria-hidden="true">ドラッグで回転</span>
    </div>
    <div className="shared-avatar-design-switch" role="group" aria-label="選択中の髪型とモデル試作の比較">
      <span>プレビュー</span>
      <button type="button" aria-pressed={previewMode === "selected"} onClick={() => setPreviewMode("selected")}>選択中</button>
      <button type="button" aria-pressed={previewMode === "mashTrial"} onClick={() => setPreviewMode("mashTrial")}>モデル試作</button>
    </div>
    <div className="shared-avatar-views" role="group" aria-label="プレビューの向き">
      {views.map((view) => <button type="button" key={view.label} aria-pressed={Math.abs(rotation.yaw - view.yaw) < 0.04 && Math.abs(rotation.pitch - view.pitch) < 0.04} onClick={() => setRotation({ yaw: view.yaw, pitch: view.pitch })}>{view.label}</button>)}
    </div>
  </div>;
}
