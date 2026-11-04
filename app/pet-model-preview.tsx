"use client";

import { useState } from "react";
import { Canvas } from "@react-three/fiber";
import { PetModel } from "./pet-model";
import PetPortrait from "./pet-portrait";
import type { PetSpecies } from "@/lib/pet-visual";

const speciesList: PetSpecies[] = ["sprout", "cloud", "ember"];
export default function PetModelPreview() {
  const [level,setLevel] = useState(1), [yaw,setYaw] = useState(0), [decoration,setDecoration] = useState<string | null>(null);
  return <main className="pet-model-review"><a href="/?designPreview=1">← アプリへ</a><h1>ローポリの相棒</h1><p>本番と同じモデルです。成長段階・角度・着せ替えを確認できます。</p>
    <div className="pet-review-controls" role="group" aria-label="成長段階">{[1,5,10].map(value=><button key={value} aria-pressed={level===value} onClick={()=>setLevel(value)}>レベル{value}</button>)}</div>
    <div className="pet-review-controls" role="group" aria-label="見る角度">{[["正面",0],["斜め",Math.PI/4],["横",Math.PI/2],["後ろ",Math.PI]].map(([label,value])=><button key={label} aria-pressed={yaw===value} onClick={()=>setYaw(Number(value))}>{label}</button>)}<select aria-label="着せ替え" value={decoration ?? ""} onChange={event=>setDecoration(event.target.value || null)}><option value="">飾りなし</option><option value="pet-flower-crown">花かんむり</option><option value="pet-coral-scarf">スカーフ</option><option value="pet-golden-sprout">金の芽</option></select></div>
    <div className="pet-review-canvas" role="img" aria-label="まめ・くも・ぽかの3D表示"><Canvas frameloop="demand" dpr={[1,1.5]} orthographic camera={{position:[0,1.9,5],zoom:90}} fallback={<p>3Dを表示できません。下のイラストで姿を確認できます。</p>}><color attach="background" args={["#efeee4"]} /><ambientLight intensity={1.6} /><directionalLight position={[-3,5,5]} intensity={2.3} /><directionalLight position={[3,2,-4]} intensity={.5} />{speciesList.map((species,index)=><group key={species} position={[(index-1)*1.25,0,0]} rotation={[0,yaw,0]}><PetModel species={species} level={level} decoration={decoration} /></group>)}</Canvas></div>
    <div className="pet-review-portraits">{speciesList.map(species=><figure key={species}><div className="pet-garden pet-display"><PetPortrait species={species} level={level} decoration={decoration} /></div><figcaption>{{sprout:"まめ",cloud:"くも",ember:"ぽか"}[species]}</figcaption></figure>)}</div>
  </main>;
}
