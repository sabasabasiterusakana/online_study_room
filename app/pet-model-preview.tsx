"use client";

import { useLayoutEffect, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { studyCosmetics } from "@manabi/study-core";
import { OrthographicCamera } from "three";
import { PetModel } from "./pet-model";
import PetPortrait from "./pet-portrait";
import type { PetSpecies } from "@/lib/pet-visual";

const speciesNames = { sprout: "まめ", cloud: "くも", ember: "ぽか" } satisfies Record<PetSpecies, string>;
const speciesList = Object.keys(speciesNames) as PetSpecies[];
const accessories = studyCosmetics.filter(item => item.category === "pet");
const views = [
  ["正面", 0],
  ["斜め", Math.PI / 4],
  ["横", Math.PI / 2],
  ["後ろ", Math.PI],
] as const;

function FramePetModels() {
  const { camera, size, invalidate } = useThree();
  useLayoutEffect(() => {
    if (!(camera instanceof OrthographicCamera)) return;
    camera.zoom = Math.min(size.width / 3.8, size.height / 2);
    camera.lookAt(0, 0.8, 0);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size.width, size.height, invalidate]);
  return null;
}

export default function PetModelPreview() {
  const [level, setLevel] = useState(1);
  const [yaw, setYaw] = useState(0);
  const [decoration, setDecoration] = useState<string | null>(null);
  return <main className="pet-model-review">
    <a href="/?designPreview=1">← アプリへ</a>
    <h1>ペットの3Dプレビュー</h1>
    <div className="pet-review-controls" role="group" aria-label="成長段階">
      {[1, 5, 10].map(value => <button type="button" key={value} aria-pressed={level === value} onClick={() => setLevel(value)}>
        レベル{value}
      </button>)}
    </div>
    <div className="pet-review-controls" role="group" aria-label="見る角度">
      {views.map(([label, angle]) => <button type="button" key={label} aria-pressed={yaw === angle} onClick={() => setYaw(angle)}>
        {label}
      </button>)}
    </div>
    <label className="pet-review-controls pet-review-accessory">
      <span>アクセサリー</span>
      <select value={decoration ?? ""} onChange={event => setDecoration(event.target.value || null)}>
        <option value="">飾りなし</option>
        {accessories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
    <div className="pet-review-canvas" role="img" aria-label="まめ・くも・ぽかの3D表示">
      <Canvas frameloop="demand" dpr={[1, 1.5]} orthographic camera={{ position: [0, 0.8, 5] }}
        fallback={<p>3Dを表示できません。下のイラストで姿を確認できます。</p>}>
        <FramePetModels />
        <color attach="background" args={["#efeee4"]} />
        <ambientLight intensity={1.6} />
        <directionalLight position={[-3, 5, 5]} intensity={2.3} />
        <directionalLight position={[3, 2, -4]} intensity={0.5} />
        {speciesList.map((species, index) => <group key={species} position={[(index - 1) * 1.25, 0, 0]} rotation={[0, yaw, 0]}>
          <PetModel species={species} level={level} decoration={decoration} />
        </group>)}
      </Canvas>
    </div>
    <div className="pet-review-portraits">
      {speciesList.map(species => <figure key={species}>
        <div className="pet-garden pet-display"><PetPortrait species={species} level={level} decoration={decoration} /></div>
        <figcaption>{speciesNames[species]}</figcaption>
      </figure>)}
    </div>
  </main>;
}
