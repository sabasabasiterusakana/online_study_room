"use client";

import { useMemo, useEffect } from "react";
import { ExtrudeGeometry, Shape } from "three";
import { petParts, petStage, petAccessoryParts, type PetSpecies } from "@/lib/pet-visual";

function Facet({ points, color, detail = false, body = false, offset = 0 }: { points: number[][]; color: string; detail?: boolean; body?: boolean; offset?: number }) {
  const geometry = useMemo(() => {
    const shape = new Shape();
    points.forEach(([x,y], index) => index ? shape.lineTo(x / 100, (53-y) / 100) : shape.moveTo(x / 100, (53-y) / 100));
    shape.closePath();
    const depth = detail ? .012 : body ? .36 : .18;
    const geometry = new ExtrudeGeometry(shape, { depth, steps: 1, bevelEnabled: !detail, bevelSegments: 1, bevelSize: body ? .04 : .025, bevelThickness: body ? .04 : .025, curveSegments: 1 });
    geometry.translate(0,0, detail ? .228+offset : -depth/2);
    return geometry;
  }, [points, detail, body, offset]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry}><meshStandardMaterial color={color} flatShading roughness={1} metalness={0} /></mesh>;
}

export function PetModel({ level, species = "sprout", decoration = null }: { level: number; species?: PetSpecies; decoration?: string | null }) {
  const stage = petStage(level);
  const parts = useMemo(() => petParts(species, level), [species, level]);
  const accessories = useMemo(() => petAccessoryParts(species, decoration), [species, decoration]);
  // Broad flat front keeps every facial feature clear of bevels for all species.
  const faceZ = species === "ember" ? .258 : .236;
  return <group scale={stage === 0 ? .9 : stage === 1 ? 1 : 1.06}>
    {parts.map((part,index) => <Facet key={`${species}-${index}`} points={part.points} color={part.color} detail={part.layer === "detail"} body={part.layer === "body"} />)}
    {[-1,1].map(side => <mesh key={side} position={[side*.125,.42,faceZ]} scale={[.024,.038,.009]}><sphereGeometry args={[1,8,6]} /><meshBasicMaterial color="#354738" /></mesh>)}
    {[-1,1].map(side => <mesh key={`mouth-${side}`} position={[side*.018,.296,faceZ]} rotation={[0,0,-side*.65]}><boxGeometry args={[.012,.043,.012]} /><meshBasicMaterial color="#59634b" /></mesh>)}
    {stage===2 && species==="sprout" && <group position={[.01,1.19,.14]}>{[0,1,2,3,4].map(i => <mesh key={i} position={[Math.sin(i*Math.PI*.4)*.055,Math.cos(i*Math.PI*.4)*.055,0]}><sphereGeometry args={[.043,5,3]} /><meshStandardMaterial color="#f1d69b" flatShading roughness={1} /></mesh>)}<mesh position={[0,0,.03]}><sphereGeometry args={[.032,6,4]} /><meshStandardMaterial color="#b48145" roughness={1} flatShading /></mesh></group>}
    {accessories.map((part,index) => <Facet key={`${decoration}-${index}`} points={part.points} color={part.color} detail offset={.045+index*.004} />)}
  </group>;
}
