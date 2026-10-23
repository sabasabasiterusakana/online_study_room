"use client";

import { useEffect, useMemo } from "react";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { normalizeAvatarAppearance, type AvatarAppearance } from "@manabi/study-core";

type AvatarModelProps = {
  appearance?: AvatarAppearance | null;
  sitting?: boolean;
  accessory?: string | null;
  hairVariant?: "current" | "trial";
};

export function AvatarModel({ appearance, sitting = false, accessory, hairVariant = "current" }: AvatarModelProps) {
  const look = normalizeAvatarAppearance(appearance);
  const overlapsPurchasedAccessory = (look.accessoryStyle === "glasses" && accessory === "avatar-round-glasses")
    || ((look.accessoryStyle === "beanie" || look.accessoryStyle === "cap" || look.accessoryStyle === "headband") && accessory === "avatar-leaf-cap")
    || (look.accessoryStyle === "hairpin" && accessory === "avatar-sun-pin");
  const visibleAccessory = overlapsPurchasedAccessory ? null : accessory;
  return <group>
    {sitting ? <>
      <AvatarTorso appearance={look} centerY={0.79} size={[0.46, 0.42, 0.32]} />
      <mesh position={[0, 1.115, 0]} castShadow><cylinderGeometry args={[0.1, 0.11, 0.18, 6]} /><meshStandardMaterial color={look.skinTone} roughness={1} flatShading /></mesh>
      <AvatarFace appearance={look} y={1.12} />
      <AvatarHair appearance={look} y={1.3} variant={hairVariant} />
      <AvatarStyleAccessory appearance={look} y={1.39} />
      <AvatarAccessory kind={visibleAccessory} y={1.39} />
      {[-1, 1].map((side) => <group key={side}>
        <mesh position={[side * 0.28, 0.83, 0.015]} rotation={[0, 0, side * 0.14]} castShadow><boxGeometry args={[0.15, 0.32, 0.17]} /><meshStandardMaterial color={look.shirtColor} roughness={0.95} flatShading /></mesh>
        <mesh position={[side * 0.19, 0.54, 0.2]} rotation={[0.18, 0, side * 0.08]} castShadow><boxGeometry args={[0.13, 0.2, 0.14]} /><meshStandardMaterial color={look.shirtColor} roughness={0.95} flatShading /></mesh>
        <mesh position={[side * 0.19, 0.43, 0.26]} castShadow><dodecahedronGeometry args={[0.085, 0]} /><meshStandardMaterial color={look.skinTone} roughness={1} flatShading /></mesh>
        <mesh position={[side * 0.15, 0.48, 0.24]} castShadow><boxGeometry args={[0.17, 0.17, 0.39]} /><meshStandardMaterial color="#80644c" roughness={1} flatShading /></mesh>
        <mesh position={[side * 0.15, 0.22, 0.42]} castShadow><boxGeometry args={[0.16, 0.32, 0.15]} /><meshStandardMaterial color="#80644c" roughness={1} flatShading /></mesh>
        <mesh position={[side * 0.15, 0.065, 0.51]} castShadow><boxGeometry args={[0.2, 0.1, 0.29]} /><meshStandardMaterial color="#f1eadb" roughness={1} flatShading /></mesh>
      </group>)}
    </> : <>
      {[-1, 1].map((side) => <group key={side}>
        <mesh position={[side * 0.13, 0.34, 0]} castShadow><cylinderGeometry args={[0.105, 0.12, 0.43, 8]} /><meshStandardMaterial color="#80644c" roughness={1} flatShading /></mesh>
        <mesh position={[side * 0.13, 0.085, 0.085]} castShadow scale={[0.13, 0.085, 0.18]}><dodecahedronGeometry args={[1, 0]} /><meshStandardMaterial color="#f1eadb" roughness={1} flatShading /></mesh>
        <mesh position={[side * 0.255, 0.91, 0]} castShadow><dodecahedronGeometry args={[0.12, 0]} /><meshStandardMaterial color={look.shirtColor} roughness={0.95} flatShading /></mesh>
        <mesh position={[side * 0.285, 0.7, 0.005]} rotation={[0, 0, side * -0.06]} castShadow><cylinderGeometry args={[0.09, 0.085, 0.38, 8]} /><meshStandardMaterial color={look.shirtColor} roughness={0.95} flatShading /></mesh>
        <mesh position={[side * 0.285, 0.48, 0.015]} castShadow><dodecahedronGeometry args={[0.09, 0]} /><meshStandardMaterial color={look.skinTone} roughness={1} flatShading /></mesh>
      </group>)}
      <AvatarTorso appearance={look} centerY={0.79} size={[0.45, 0.48, 0.31]} />
      <mesh position={[0, 1.07, 0]} castShadow><cylinderGeometry args={[0.1, 0.11, 0.18, 6]} /><meshStandardMaterial color={look.skinTone} roughness={1} flatShading /></mesh>
      <AvatarFace appearance={look} y={1.27} />
      <AvatarHair appearance={look} y={1.4} variant={hairVariant} />
      <AvatarStyleAccessory appearance={look} y={1.49} />
      <AvatarAccessory kind={visibleAccessory} y={1.49} />
    </>}
  </group>;
}
function AvatarFace({ appearance, y }: { appearance: AvatarAppearance; y: number }) {
  const shapeScale: [number, number, number] = appearance.faceShape === "round" ? [1.04, 1.02, 0.92] : appearance.faceShape === "square" ? [1.08, 0.98, 0.94] : appearance.faceShape === "long" ? [0.94, 1.14, 0.9] : [1, 1.08, 0.92];
  const eyeSize: [number, number, number] = appearance.eyeStyle === "calm" ? [1.18, 0.66, 0.32] : appearance.eyeStyle === "narrow" ? [1.3, 0.46, 0.32] : [1.04, 0.86, 0.32];
  const faceRadiusX = 0.285 * shapeScale[0];
  const faceRadiusY = 0.285 * shapeScale[1];
  const faceRadiusZ = 0.285 * shapeScale[2];
  const surfaceZ = (x: number, offsetY: number) => faceRadiusZ * Math.sqrt(Math.max(0.12, 1 - (x / faceRadiusX) ** 2 - (offsetY / faceRadiusY) ** 2));
  const eyeY = 0.025;
  const browY = 0.095;
  const mouthY = -0.078;
  return <group>
    <mesh position={[0, y, 0]} castShadow scale={[faceRadiusX * 1.04, faceRadiusY * 1.02, faceRadiusZ]}><dodecahedronGeometry args={[1, 0]} /><meshStandardMaterial color={appearance.skinTone} roughness={0.98} flatShading /></mesh>
    {[-1, 1].map((side) => <mesh key={`ear-${side}`} position={[side * faceRadiusX * 0.9, y - 0.012, 0]} scale={[0.78, 0.92, 0.58]} castShadow><dodecahedronGeometry args={[0.066, 0]} /><meshStandardMaterial color={appearance.skinTone} roughness={0.98} flatShading /></mesh>)}
    {[-1, 1].map((side) => <group key={side}>
      {appearance.browStyle !== "none" && <mesh position={[side * 0.095, y + browY, surfaceZ(side * 0.095, browY) + 0.003]} rotation={[0, 0, appearance.browStyle === "angled" ? side * -0.13 : 0]} scale={[1, appearance.browStyle === "soft" ? 0.2 : 0.16, 0.25]}><sphereGeometry args={[0.035, 7, 4]} /><meshBasicMaterial color="#51463f" /></mesh>}
      <mesh position={[side * 0.095, y + eyeY, surfaceZ(side * 0.095, eyeY) + 0.002]} scale={eyeSize}><sphereGeometry args={[0.027, 8, 6]} /><meshBasicMaterial color="#354039" /></mesh>
      <mesh position={[side * 0.095 - 0.006, y + eyeY + 0.008, surfaceZ(side * 0.095 - 0.006, eyeY + 0.008) + 0.009]}><sphereGeometry args={[0.005, 5, 4]} /><meshBasicMaterial color="#fff9ec" /></mesh>
    </group>)}
    <mesh position={[0, y - 0.028, surfaceZ(0, -0.028) + 0.003]} scale={[0.72, 0.62, 0.42]}><dodecahedronGeometry args={[0.022, 0]} /><meshStandardMaterial color={appearance.skinTone} roughness={1} flatShading /></mesh>
    {appearance.mouthStyle === "open" && <mesh position={[0, y + mouthY, surfaceZ(0, mouthY) + 0.003]} scale={[1, 1.25, 0.8]}><sphereGeometry args={[0.025, 7, 5]} /><meshBasicMaterial color="#8f5e52" /></mesh>}
    {appearance.mouthStyle === "smile" && <mesh position={[0, y + mouthY, surfaceZ(0, mouthY) + 0.004]} rotation={[0, 0, Math.PI]}><torusGeometry args={[0.027, 0.0045, 4, 8, Math.PI]} /><meshBasicMaterial color="#8f5e52" /></mesh>}
    {appearance.mouthStyle === "line" && <mesh position={[0, y + mouthY, surfaceZ(0, mouthY) + 0.005]}><boxGeometry args={[0.055, 0.009, 0.006]} /><meshBasicMaterial color="#8f5e52" /></mesh>}
  </group>;
}

function AvatarTorso({ appearance, centerY, size }: { appearance: AvatarAppearance; centerY: number; size: [number, number, number] }) {
  const shade = (factor: number) => {
    const value = Number.parseInt(appearance.shirtColor.slice(1), 16);
    const channel = (shift: number) => Math.min(255, Math.max(0, Math.round(((value >> shift) & 255) * factor))).toString(16).padStart(2, "0");
    return `#${channel(16)}${channel(8)}${channel(0)}`;
  };
  return <group>
    {appearance.outfitStyle === "hoodie" && <mesh position={[0, centerY + size[1] * 0.46, -0.13]} scale={[0.2, 0.17, 0.1]} castShadow><dodecahedronGeometry args={[1, 0]} /><meshStandardMaterial color={shade(0.84)} roughness={1} flatShading /></mesh>}
    <mesh position={[0, centerY, 0]} scale={size} geometry={avatarTorsoGeometry} castShadow><meshStandardMaterial color={appearance.shirtColor} roughness={0.96} flatShading /></mesh>
    {appearance.outfitStyle === "hoodie" && <>
      <mesh position={[0, centerY - size[1] * 0.18, size[2] * 0.51]}><boxGeometry args={[size[0] * 0.48, size[1] * 0.2, 0.012]} /><meshStandardMaterial color={shade(0.88)} roughness={1} flatShading /></mesh>
      {[-1, 1].map((side) => <mesh key={side} position={[side * 0.035, centerY + size[1] * 0.27, size[2] * 0.51]}><cylinderGeometry args={[0.004, 0.004, size[1] * 0.18, 4]} /><meshStandardMaterial color={shade(0.7)} /></mesh>)}
    </>}
    {appearance.outfitStyle === "sweater" && <mesh position={[0, centerY - size[1] * 0.4, size[2] * 0.505]}><boxGeometry args={[size[0] * 0.98, size[1] * 0.12, 0.012]} /><meshStandardMaterial color={shade(0.86)} roughness={1} flatShading /></mesh>}
    {appearance.outfitStyle === "shirt" && <>
      {[-1, 1].map((side) => <mesh key={side} position={[side * size[0] * 0.12, centerY + size[1] * 0.42, size[2] * 0.52]} rotation={[0, 0, side * -0.22]}><boxGeometry args={[size[0] * 0.22, size[1] * 0.2, 0.012]} /><meshStandardMaterial color={shade(1.16)} roughness={1} flatShading /></mesh>)}
      <mesh position={[0, centerY + size[1] * 0.01, size[2] * 0.515]}><boxGeometry args={[0.012, size[1] * 0.62, 0.012]} /><meshStandardMaterial color={shade(1.12)} roughness={1} /></mesh>
    </>}
    {appearance.outfitStyle === "vest" && <>
      {[-1, 1].map((side) => <mesh key={side} position={[side * size[0] * 0.27, centerY, size[2] * 0.51]} rotation={[0, 0, side * -0.05]}><boxGeometry args={[size[0] * 0.36, size[1] * 0.92, 0.014]} /><meshStandardMaterial color={shade(side < 0 ? 0.8 : 1.15)} roughness={1} flatShading /></mesh>)}
      <mesh position={[0, centerY + size[1] * 0.31, size[2] * 0.54]}><boxGeometry args={[size[0] * 0.12, size[1] * 0.2, 0.018]} /><meshStandardMaterial color={shade(1.2)} roughness={1} flatShading /></mesh>
    </>}
  </group>;
}

const avatarTorsoGeometry = createAvatarTorsoGeometry();

function createAvatarTorsoGeometry() {
  const rings = [
    { y: -0.5, width: 0.35, depth: 0.34 },
    { y: -0.36, width: 0.43, depth: 0.41 },
    { y: -0.04, width: 0.46, depth: 0.44 },
    { y: 0.3, width: 0.5, depth: 0.46 },
    { y: 0.5, width: 0.41, depth: 0.39 },
  ];
  const vertices: number[] = [];
  const indices: number[] = [];
  const sides = 8;
  rings.forEach((ring) => {
    for (let side = 0; side < sides; side += 1) {
      const angle = (side + 0.5) / sides * Math.PI * 2;
      vertices.push(Math.cos(angle) * ring.width, ring.y, Math.sin(angle) * ring.depth);
    }
  });
  for (let ring = 0; ring < rings.length - 1; ring += 1) {
    for (let side = 0; side < sides; side += 1) {
      const current = ring * sides + side;
      const next = ring * sides + (side + 1) % sides;
      const upper = current + sides;
      const upperNext = next + sides;
      indices.push(current, upper, next, next, upper, upperNext);
    }
  }
  const bottomCenter = vertices.length / 3;
  vertices.push(0, rings[0].y, 0);
  const topCenter = vertices.length / 3;
  vertices.push(0, rings[rings.length - 1].y, 0);
  for (let side = 0; side < sides; side += 1) {
    const next = (side + 1) % sides;
    indices.push(bottomCenter, side, next);
    const topStart = (rings.length - 1) * sides;
    indices.push(topCenter, topStart + next, topStart + side);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function AvatarStyleAccessory({ appearance, y }: { appearance: AvatarAppearance; y: number }) {
  const color = appearance.accessoryStyle === "cap" ? appearance.shirtColor : appearance.hairColor;
  if (appearance.accessoryStyle === "glasses") return <group position={[0, y - 0.215, 0.26]}>
    {[-1, 1].map((side) => <mesh key={side} position={[side * 0.095, 0, 0]}><torusGeometry args={[0.052, 0.008, 4, 8]} /><meshStandardMaterial color="#51463f" roughness={0.95} /></mesh>)}
    <mesh position={[0, 0, 0]}><boxGeometry args={[0.04, 0.008, 0.008]} /><meshStandardMaterial color="#51463f" /></mesh>
  </group>;
  if (appearance.accessoryStyle === "beanie") return <group>
    <mesh position={[0, y - 0.08, 0]} scale={[1, 0.85, 1]}><sphereGeometry args={[0.28, 8, 5, 0, Math.PI * 2, 0, 1.8]} /><meshStandardMaterial color={color} roughness={1} flatShading /></mesh>
    <mesh position={[0, y - 0.09, 0.01]}><cylinderGeometry args={[0.26, 0.26, 0.055, 8]} /><meshStandardMaterial color={color} roughness={1} flatShading /></mesh>
  </group>;
  if (appearance.accessoryStyle === "cap") return <group>
    <mesh position={[0, y - 0.06, 0]} scale={[1, 0.78, 1]}><sphereGeometry args={[0.28, 8, 5, 0, Math.PI * 2, 0, 1.75]} /><meshStandardMaterial color={color} roughness={1} flatShading /></mesh>
    <mesh position={[0, y - 0.085, 0.17]} rotation={[-0.08, 0, 0]}><boxGeometry args={[0.32, 0.035, 0.19]} /><meshStandardMaterial color={color} roughness={1} flatShading /></mesh>
  </group>;
  if (appearance.accessoryStyle === "headband") return <mesh position={[0, y - 0.075, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.275, 0.018, 4, 10]} /><meshStandardMaterial color={color} roughness={1} flatShading /></mesh>;
  if (appearance.accessoryStyle === "hairpin") return <group position={[0, y - 0.045, 0.16]} rotation={[0, 0, -0.22]}>
    {[0, 1].map((pin) => <mesh key={pin} position={[0.205, pin * 0.035, 0]}><boxGeometry args={[0.09, 0.012, 0.01]} /><meshStandardMaterial color={pin ? "#d1ad66" : "#ad8791"} roughness={1} /></mesh>)}
  </group>;
  return null;
}

function AvatarHair({ appearance, y, variant }: { appearance: AvatarAppearance; y: number; variant: "current" | "trial" }) {
  const geometry = useMemo(
    () => appearance.hairStyle === "mash"
      ? variant === "trial"
        ? createShortMashTrialGeometry(appearance.fringeStyle)
        : createShortMashGeometry(appearance.fringeStyle)
      : createHairShellGeometry(appearance.hairStyle, appearance.fringeStyle),
    [appearance.hairStyle, appearance.fringeStyle, variant],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} position={[0, y, 0]} castShadow>
    <meshStandardMaterial color={appearance.hairColor} roughness={0.98} flatShading side={2} vertexColors={appearance.hairStyle === "mash" && variant === "trial"} />
  </mesh>;
}

type HairStyle = AvatarAppearance["hairStyle"];
type FringeStyle = AvatarAppearance["fringeStyle"];

function createShortMashTrialGeometry(fringeStyle: FringeStyle) {
  // A modeled bowl-cut shell: one fitted surface with broad sculpted facets.
  // The broken perimeter and shallow flow ridges are part of the mesh itself;
  // no strand-like tubes are attached to the cap.
  const around = 24;
  const rings = 8;
  const centerY = -0.112;
  const radiusX = 0.292;
  const radiusY = 0.292;
  const radiusZ = 0.273;
  const vertices: number[] = [0, centerY + radiusY, 0];
  const colors: number[] = [1.015, 1.015, 1.015];
  const indices: number[] = [];
  const smoothstep = (from: number, to: number, value: number) => {
    const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
    return t * t * (3 - 2 * t);
  };
  const gaussian = (value: number, center: number, width: number) => Math.exp(-(((value - center) / width) ** 2));

  const surfacePoint = (sourceAngle: number, t: number): [number, number, number] => {
    const angle = Math.atan2(Math.sin(sourceAngle), Math.cos(sourceAngle));
    const absAngle = Math.abs(angle);
    const backness = (1 - Math.cos(angle)) * 0.5;
    const rearBlend = smoothstep(0.18, 0.82, backness);
    const frontBlend = 1 - rearBlend;
    const frontWeight = Math.exp(-((absAngle / 0.88) ** 6));
    const sideWeight = gaussian(absAngle, 1.34, 0.43);

    let fringe = 0;
    if (fringeStyle === "natural") {
      fringe = -0.022 * gaussian(angle, -0.34, 0.19)
        - 0.036 * gaussian(angle, -0.09, 0.17)
        - 0.041 * gaussian(angle, 0.19, 0.17)
        - 0.024 * gaussian(angle, 0.43, 0.18);
    } else if (fringeStyle === "split") {
      fringe = 0.01 * gaussian(angle, 0, 0.12)
        - 0.034 * gaussian(angle, -0.31, 0.19)
        - 0.039 * gaussian(angle, 0.31, 0.19);
    } else if (fringeStyle === "straight") {
      fringe = -0.03 - 0.003 * Math.cos(angle * 4);
    } else if (fringeStyle === "side") {
      fringe = -0.042 * gaussian(angle, 0.25, 0.24)
        - 0.019 * gaussian(angle, -0.2, 0.22);
    }

    const frontEdge = (fringeStyle === "none" ? 0.025 : -0.004 + fringe * frontWeight);
    const backEdge = -0.066 - 0.018 * gaussian(absAngle, Math.PI, 0.46);
    const edgeY = frontEdge * frontBlend + backEdge * rearBlend + 0.026 * sideWeight;
    const edgeAngle = Math.acos(Math.max(-0.98, Math.min(0.98, (edgeY - centerY) / radiusY)));
    const theta = edgeAngle * t;
    const crown = Math.sin(theta) ** 2;

    // Three wide, shallow ridges give the shell a modeled flow without adding
    // separate spikes or evenly repeated strands.
    const panel = Math.cos(angle * 3.2 + t * 0.62) * 0.009 * crown;
    const rearVolume = 0.006 * rearBlend * crown;
    const sideTaper = 0.025 * sideWeight * crown;
    const xRadius = radiusX * (1 + 0.012 * rearBlend - sideTaper) + panel;
    const zRadius = radiusZ * (1 + 0.014 * rearBlend - 0.018 * sideWeight) + panel * 0.82;
    const napeDrop = 0.009 * rearBlend * smoothstep(0.72, 1, t);
    const y = centerY + Math.cos(theta) * radiusY - napeDrop + rearVolume * Math.sin(angle * 2);

    return [
      Math.sin(angle) * Math.sin(theta) * xRadius,
      y,
      Math.cos(angle) * Math.sin(theta) * zRadius,
    ];
  };

  const facetShade = (angle: number, t: number) => {
    const mainPlanes = Math.cos(angle * 3.2 + t * 0.62) * 0.026;
    const rearPlane = Math.cos(angle * 2 + 0.25) * 0.014 * smoothstep(0.35, 0.9, (1 - Math.cos(angle)) * 0.5);
    return Math.max(0.94, Math.min(1.07, 1.01 + mainPlanes + rearPlane));
  };

  for (let ring = 1; ring <= rings; ring += 1) {
    const t = ring / rings;
    for (let segment = 0; segment < around; segment += 1) {
      const angle = (segment / around) * Math.PI * 2 - Math.PI;
      vertices.push(...surfacePoint(angle, t));
      const shade = facetShade(angle, t);
      colors.push(shade, shade, shade);
    }
  }

  const firstRing = 1;
  for (let segment = 0; segment < around; segment += 1) {
    const next = (segment + 1) % around;
    indices.push(0, firstRing + segment, firstRing + next);
  }
  for (let ring = 0; ring < rings - 1; ring += 1) {
    const currentRing = 1 + ring * around;
    const nextRing = currentRing + around;
    for (let segment = 0; segment < around; segment += 1) {
      const nextSegment = (segment + 1) % around;
      const current = currentRing + segment;
      const next = currentRing + nextSegment;
      const outer = nextRing + segment;
      const outerNext = nextRing + nextSegment;
      indices.push(current, next, outer, next, outerNext, outer);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function createShortMashGeometry(fringeStyle: FringeStyle) {
  // A compact, scalp-following cut with an uneven fringe line, close temples and a tapered nape.
  const angleSegments = 48;
  const scalpRings = 11;
  const fallRings = 3;
  const centerY = -0.11;
  const radiusX = 0.294;
  const radiusY = 0.295;
  const radiusZ = 0.276;
  const vertices: number[] = [];
  const indices: number[] = [];
  const smoothstep = (from: number, to: number, value: number) => {
    const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
    return t * t * (3 - 2 * t);
  };
  const gaussian = (value: number, center: number, width: number) => Math.exp(-Math.pow((value - center) / width, 2));
  const pointAt = (angle: number, ring: number): [number, number, number] => {
    const backness = (1 - Math.cos(angle)) * 0.5;
    const backWrap = smoothstep(0.08, 0.78, backness);
    const sideWrap = smoothstep(0.2, 0.86, Math.abs(angle));
    const frontWindow = Math.exp(-Math.pow(Math.abs(angle) / 0.78, 6));
    let fringeShape = 0;
    if (fringeStyle === "natural") fringeShape = -0.036 * gaussian(angle, -0.27, 0.17) - 0.046 * gaussian(angle, 0.025, 0.18) - 0.03 * gaussian(angle, 0.31, 0.17);
    else if (fringeStyle === "split") fringeShape = -0.036 * gaussian(angle, -0.29, 0.18) - 0.036 * gaussian(angle, 0.29, 0.18);
    else if (fringeStyle === "straight") fringeShape = -0.034 - 0.003 * Math.cos(angle * 5);
    else if (fringeStyle === "side") fringeShape = -0.043 * gaussian(angle, 0.24, 0.22) - 0.018 * gaussian(angle, -0.18, 0.2);

    // A short mash is clipped around the ear line and follows the occipital bone;
    // two broad nape corners keep the rear outline from reading as a round cap.
    const backEdge = -0.096 - 0.018 * gaussian(Math.abs(angle), Math.PI, 0.38);
    const templeTaper = 0.042 * gaussian(Math.abs(angle), 1.32, 0.34);
    const edgeY = 0.006 + (backEdge - 0.006) * backWrap + fringeShape * frontWindow - templeTaper;
    const thetaEdge = Math.acos(Math.max(-0.98, Math.min(0.98, (edgeY - centerY) / radiusY)));
    let theta: number;
    let fallT = 0;
    if (ring < scalpRings) theta = thetaEdge * ring / (scalpRings - 1);
    else {
      theta = thetaEdge;
      fallT = (ring - scalpRings + 1) / fallRings;
    }

    // Broad flow follows the crown. It stays shallow so it reads as hair direction, not spikes.
    const frontLanes = (gaussian(angle, -0.27, 0.12) + gaussian(angle, 0.025, 0.14) + gaussian(angle, 0.31, 0.12))
      * frontWindow * smoothstep(0.65, 1.35, theta);
    const rearFlow = (0.62 * Math.cos(angle * 3 + 0.35)
      + 0.38 * Math.cos(angle * 5 - 0.2)) * smoothstep(0.3, 0.9, backness);
    const flow = (0.003 + 0.012 * frontLanes + 0.022 * rearFlow) * Math.sin(theta) ** 2;
    const sideTaper = smoothstep(0.5, 1, ring / (scalpRings + fallRings - 1)) * sideWrap;
    const radiusScale = 1 - 0.065 * sideTaper - 0.035 * fallT;
    const x = Math.sin(angle) * Math.sin(theta) * (radiusX * radiusScale + flow);
    const z = Math.cos(angle) * Math.sin(theta) * (radiusZ * radiusScale + flow);
    const napeFall = (0.018 + 0.028 * backness) * sideWrap;
    const y = centerY + Math.cos(theta) * radiusY - napeFall * (fallT - 0.1 * Math.sin(Math.PI * fallT));
    return [x, y, z];
  };

  const totalRings = scalpRings + fallRings;
  for (let ring = 0; ring < totalRings; ring += 1) {
    for (let segment = 0; segment <= angleSegments; segment += 1) {
      const angle = (segment / angleSegments) * Math.PI * 2 - Math.PI;
      vertices.push(...pointAt(angle, ring));
    }
  }
  const locks: { root: [number, number, number]; bend: [number, number, number]; tip: [number, number, number] }[] = fringeStyle === "none" ? []
    : fringeStyle === "split"
      ? [
        { root: [-0.15, 0.12, 0.13], bend: [-0.11, 0.035, 0.245], tip: [-0.095, -0.045, 0.263] },
        { root: [0.13, 0.13, 0.13], bend: [0.12, 0.04, 0.24], tip: [0.1, -0.04, 0.26] },
      ]
      : fringeStyle === "side"
        ? [
          { root: [-0.16, 0.12, 0.13], bend: [-0.07, 0.035, 0.245], tip: [0.005, -0.045, 0.266] },
          { root: [0.015, 0.14, 0.17], bend: [0.09, 0.045, 0.25], tip: [0.16, -0.035, 0.245] },
        ]
        : [
          { root: [-0.18, 0.11, 0.11], bend: [-0.14, 0.035, 0.235], tip: [-0.125, -0.04, 0.255] },
          { root: [-0.04, 0.14, 0.16], bend: [-0.015, 0.045, 0.255], tip: [0.005, -0.05, 0.268] },
          { root: [0.13, 0.12, 0.13], bend: [0.15, 0.035, 0.24], tip: [0.13, -0.035, 0.258] },
        ];
  locks.forEach(({ root, bend, tip }, lockIndex) => {
    const base = vertices.length / 3;
    const lockRings = 5;
    const sections = 8;
    for (let ring = 0; ring < lockRings; ring += 1) {
      const t = ring / (lockRings - 1);
      const u = 1 - t;
      const center: [number, number, number] = [
        u * u * root[0] + 2 * u * t * bend[0] + t * t * tip[0],
        u * u * root[1] + 2 * u * t * bend[1] + t * t * tip[1],
        u * u * root[2] + 2 * u * t * bend[2] + t * t * tip[2],
      ];
      const tangent = [2 * u * (bend[0] - root[0]) + 2 * t * (tip[0] - bend[0]), 2 * u * (bend[1] - root[1]) + 2 * t * (tip[1] - bend[1]), 2 * u * (bend[2] - root[2]) + 2 * t * (tip[2] - bend[2])];
      const tangentLength = Math.hypot(...tangent) || 1;
      const tx = tangent[0] / tangentLength;
      const ty = tangent[1] / tangentLength;
      const tz = tangent[2] / tangentLength;
      const acrossLength = Math.hypot(1 - tx * tx, tx * ty, tx * tz) || 1;
      const ax = (1 - tx * tx) / acrossLength;
      const ay = (-tx * ty) / acrossLength;
      const az = (-tx * tz) / acrossLength;
      const dx = ty * az - tz * ay;
      const dy = tz * ax - tx * az;
      const dz = tx * ay - ty * ax;
      const fullness = ring === 0 || ring === lockRings - 1 ? 0.78 : ring === 1 || ring === lockRings - 2 ? 0.95 : 1;
      const width = (0.03 + 0.024 * Math.sin(Math.PI * t)) * (lockIndex === 1 && fringeStyle === "natural" ? 0.94 : 1) * fullness;
      const depth = (0.013 + 0.006 * Math.sin(Math.PI * t)) * fullness;
      for (let section = 0; section < sections; section += 1) {
        const angle = section / sections * Math.PI * 2;
        const wide = Math.cos(angle) * width;
        const thick = Math.sin(angle) * depth;
        vertices.push(center[0] + ax * wide + dx * thick, center[1] + ay * wide + dy * thick, center[2] + az * wide + dz * thick);
      }
    }
    for (let ring = 0; ring < lockRings - 1; ring += 1) for (let section = 0; section < sections; section += 1) {
      const current = base + ring * sections + section;
      const next = base + ring * sections + (section + 1) % sections;
      indices.push(current, next, current + sections, next, next + sections, current + sections);
    }
    for (let section = 1; section < sections - 1; section += 1) {
      indices.push(base, base + section + 1, base + section);
      const tipBase = base + (lockRings - 1) * sections;
      indices.push(tipBase, tipBase + section, tipBase + section + 1);
    }
  });
  const row = angleSegments + 1;
  for (let ring = 0; ring < totalRings - 1; ring += 1) {
    for (let segment = 0; segment < angleSegments; segment += 1) {
      const current = ring * row + segment;
      const next = current + row;
      indices.push(current, current + 1, next, current + 1, next + 1, next);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute("normal");
  for (let ring = 0; ring < totalRings; ring += 1) {
    const first = ring * row;
    const seam = first + angleSegments;
    normals.setXYZ(seam, normals.getX(first), normals.getY(first), normals.getZ(first));
  }
  geometry.computeBoundingSphere();
  return geometry;
}

function createHairShellGeometry(style: HairStyle, fringeStyle: FringeStyle) {
  // One head-shaped shell defines the silhouette. Its lower edge varies from forehead to nape,
  // then a small number of continuous rings let side/back hair fall by gravity.
  const angleSegments = 32;
  const scalpRings = 10;
  const fallRings = 6;
  const centerY = -0.095;
  const radiusX = 0.294;
  const radiusY = 0.3;
  const radiusZ = 0.276;
  const vertices: number[] = [];
  const indices: number[] = [];
  const smoothstep = (from: number, to: number, value: number) => {
    const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
    return t * t * (3 - 2 * t);
  };
  const fall = style === "long" ? [0.49, 0.56] : style === "semiLong" ? [0.32, 0.37]
    : style === "bob" ? [0.13, 0.17] : style === "mash" ? [0.035, 0.045]
      : style === "center" ? [0.045, 0.065] : style === "curly" ? [0.045, 0.055]
        : style === "fluffy" ? [0.055, 0.07] : [0, 0.015];
  const frontY = fringeStyle === "none" ? 0.055 : style === "center" ? 0.012 : style === "mash" ? -0.035 : -0.025;
  const rearY = style === "long" || style === "semiLong" ? -0.105 : style === "bob" ? -0.115 : -0.12;
  const soft = style === "curly" || style === "fluffy";
  const pointAt = (angle: number, ring: number): [number, number, number] => {
    const backness = (1 - Math.cos(angle)) * 0.5;
    const sideToBack = smoothstep(0.12, 0.92, backness);
    const sideFall = smoothstep(0.28, 0.88, Math.abs(angle));
    const fringeDrop = fringeStyle === "none" ? 0 : 0.012 * Math.exp(-Math.pow(angle / 0.17, 2));
    const softEdge = soft ? (style === "fluffy" ? 0.008 : 0.005) * Math.cos(angle * 4 + 0.45) * smoothstep(0.48, 1.3, Math.abs(angle)) : 0;
    const edgeY = frontY + (rearY - frontY) * sideToBack - fringeDrop
      - 0.008 * Math.exp(-Math.pow((Math.abs(angle) - 0.2) / 0.14, 2)) + softEdge;
    const thetaEdge = Math.acos(Math.max(-0.98, Math.min(0.98, (edgeY - centerY) / radiusY)));
    let x: number;
    let yAt: number;
    let z: number;
    if (ring < scalpRings) {
      const t = ring / (scalpRings - 1);
      const theta = thetaEdge * t;
      const irregularFlow = style === "fluffy" ? 0.007 * Math.cos(angle * 5 + 0.7)
        : style === "curly" ? 0.005 * Math.cos(angle * 4 + 0.4)
          : style === "mash" ? 0.0025 * Math.cos(angle * 3 + 0.2) : 0;
      const crownFlow = (0.0035 * Math.cos(angle * 3 + 0.35) + irregularFlow) * Math.sin(theta) * Math.sin(theta);
      const centerPart = style === "center"
        ? 0.008 * Math.exp(-Math.pow(Math.sin(angle) / 0.11, 2)) * Math.sin(theta) * smoothstep(0.25, 0.8, theta) * (1 - smoothstep(1.35, 1.8, theta))
        : 0;
      x = Math.sin(angle) * Math.sin(theta) * (radiusX + crownFlow - centerPart);
      yAt = centerY + Math.cos(theta) * radiusY;
      z = Math.cos(angle) * Math.sin(theta) * (radiusZ + crownFlow - centerPart);
    } else {
      const t = (ring - scalpRings + 1) / fallRings;
      const theta = thetaEdge;
      const fallDistance = (fall[0] + (fall[1] - fall[0]) * backness) * sideFall;
      const easedFall = t - 0.12 * Math.sin(Math.PI * t);
      const radiusScale = 1 - 0.045 * t;
      const flowRidge = 0.0045 * Math.cos(angle * 3 + 0.35) * sideFall * Math.sin(Math.PI * t);
      x = Math.sin(angle) * Math.sin(theta) * (radiusX * radiusScale + flowRidge);
      yAt = centerY + Math.cos(theta) * radiusY - fallDistance * easedFall;
      z = Math.cos(angle) * Math.sin(theta) * (radiusZ * radiusScale + flowRidge);
    }
    return [x, yAt, z];
  };

  const totalRings = scalpRings + fallRings;
  for (let ring = 0; ring < totalRings; ring += 1) {
    for (let segment = 0; segment <= angleSegments; segment += 1) {
      const angle = (segment / angleSegments) * Math.PI * 2 - Math.PI;
      vertices.push(...pointAt(angle, ring));
    }
  }
  const row = angleSegments + 1;
  for (let ring = 0; ring < totalRings - 1; ring += 1) {
    for (let segment = 0; segment < angleSegments; segment += 1) {
      const current = ring * row + segment;
      const next = current + row;
      indices.push(current, current + 1, next, current + 1, next + 1, next);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute("normal");
  for (let ring = 0; ring < totalRings; ring += 1) {
    const first = ring * row;
    const seam = first + angleSegments;
    normals.setXYZ(seam, normals.getX(first), normals.getY(first), normals.getZ(first));
  }
  geometry.computeBoundingSphere();
  return geometry;
}
function AvatarAccessory({ kind, y }: { kind?: string | null; y: number }) {
  if (kind === "avatar-leaf-cap") return <mesh position={[0, y + 0.035, 0]} rotation={[0, 0, -0.25]}><coneGeometry args={[0.105, 0.23, 5]} /><meshStandardMaterial color="#789768" roughness={0.9} /></mesh>;
  if (kind === "avatar-round-glasses") return <group position={[0, y - 0.23, 0.28]}><mesh position={[-0.085, 0, 0]}><torusGeometry args={[0.065, 0.012, 4, 8]} /><meshStandardMaterial color="#775d42" /></mesh><mesh position={[0.085, 0, 0]}><torusGeometry args={[0.065, 0.012, 4, 8]} /><meshStandardMaterial color="#775d42" /></mesh><mesh position={[0, 0, 0]}><boxGeometry args={[0.04, 0.012, 0.012]} /><meshStandardMaterial color="#775d42" /></mesh></group>;
  if (kind === "avatar-sun-pin") return <mesh position={[-0.22, y - 0.04, 0.08]}><dodecahedronGeometry args={[0.08, 0]} /><meshStandardMaterial color="#dfb85e" roughness={0.9} /></mesh>;
  return null;
}
