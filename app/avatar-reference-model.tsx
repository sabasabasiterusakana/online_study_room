"use client";

import { useEffect, useMemo } from "react";
import { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { AvatarHairStyle } from "@manabi/study-core";

const palette = {
  skin: "#f1d5b3",
  skinShade: "#e8c49e",
  hair: "#8b5f47",
  eye: "#2e2f33",
  shirt: "#f3f1ec",
  strap: "#5d3c2c",
  trousers: "#5180b3",
  cuff: "#46719f",
  shoe: "#6a4532",
} as const;

// Matte flat-shaded materials are shared by every part of the same color.
const materials = new Map<string, MeshStandardMaterial>();
function material(color: string) {
  let shared = materials.get(color);
  if (!shared) {
    shared = new MeshStandardMaterial({ color, roughness: 0.92, flatShading: true });
    materials.set(color, shared);
  }
  return shared;
}

type Vec3 = [number, number, number];

function Part({ children, color, position, rotation, scale }: { children: React.ReactNode; color: string; position?: Vec3; rotation?: Vec3; scale?: Vec3 }) {
  return <mesh material={material(color)} position={position} rotation={rotation} scale={scale} castShadow receiveShadow>{children}</mesh>;
}

function useDisposable<T extends BufferGeometry>(create: () => T, deps: unknown[]) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const geometry = useMemo(create, deps);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return geometry;
}

function RoundedBox({ args }: { args: [number, number, number, number, number] }) {
  const geometry = useDisposable(() => new RoundedBoxGeometry(...args), args);
  return <primitive object={geometry} attach="geometry" />;
}

const HEAD_Y = 1.56;

/** Standalone reference study: a faceted low-poly student figure, built from code only. */
export function AvatarReferenceModel({ hairStyle = "short" }: { hairStyle?: AvatarHairStyle }) {
  const head = useDisposable(createHeadGeometry, []);
  const hair = useDisposable(() => createHairGeometry(hairStyle), [hairStyle]);
  const torso = useDisposable(() => createTaperedPrism(8, [[-0.23, 0.25, 0.17], [0, 0.27, 0.19], [0.17, 0.29, 0.2], [0.23, 0.22, 0.16]]), []);
  return (
    <group>
      {/* shoes, ankles and rolled-up trousers */}
      {([-1, 1] as const).map((side) => (
        <group key={side} position={[side * 0.135, 0, 0]} rotation={[0, side * 0.12, 0]}>
          <Part color={palette.shoe} position={[0, 0.06, 0.04]}><RoundedBox args={[0.2, 0.12, 0.3, 1, 0.04]} /></Part>
          <Part color={palette.skin} position={[0, 0.15, 0]}><cylinderGeometry args={[0.07, 0.075, 0.08, 6]} /></Part>
          <Part color={palette.cuff} position={[0, 0.215, 0]}><cylinderGeometry args={[0.135, 0.13, 0.1, 8, 1, false, Math.PI / 8]} /></Part>
          <Part color={palette.trousers} position={[0, 0.41, 0]} rotation={[0, 0, side * -0.05]}><cylinderGeometry args={[0.13, 0.12, 0.32, 8, 1, false, Math.PI / 8]} /></Part>
        </group>
      ))}
      <Part color={palette.trousers} position={[0, 0.58, 0]} scale={[1, 1, 0.74]}><cylinderGeometry args={[0.26, 0.27, 0.12, 8, 1, false, Math.PI / 8]} /></Part>

      {/* shirt, V-neck and collar */}
      <mesh geometry={torso} material={material(palette.shirt)} position={[0, 0.88, 0]} castShadow receiveShadow />
      <mesh position={[0, 1.06, 0.205]} material={material(palette.skinShade)}>
        <coneGeometry args={[0.065, 0.13, 3]} />
      </mesh>
      {([-1, 1] as const).map((side) => (
        <Part key={side} color={palette.shirt} position={[side * 0.065, 1.07, 0.2]} rotation={[0.3, 0, side * 0.55]}><boxGeometry args={[0.11, 0.06, 0.025]} /></Part>
      ))}

      {/* suspenders front and back, joined by a waistband */}
      <Part color={palette.strap} position={[0, 0.665, 0]} scale={[1, 1, 0.76]}><cylinderGeometry args={[0.262, 0.262, 0.05, 8, 1, false, Math.PI / 8]} /></Part>
      {([-1, 1] as const).map((side) => (
        <group key={side}>
          <Part color={palette.strap} position={[side * 0.13, 0.87, 0.2]} rotation={[0.04, 0, side * 0.05]}><boxGeometry args={[0.07, 0.42, 0.03]} /></Part>
          <Part color={palette.strap} position={[side * 0.11, 0.87, -0.2]} rotation={[-0.04, 0, side * -0.14]}><boxGeometry args={[0.07, 0.42, 0.03]} /></Part>
          <Part color={palette.strap} position={[side * 0.15, 1.1, 0]} rotation={[0, 0, side * -0.18]}><boxGeometry args={[0.075, 0.03, 0.42]} /></Part>
        </group>
      ))}

      {/* arms: shoulder, sleeve, rolled cuff, forearm and mitten hand */}
      {([-1, 1] as const).map((side) => (
        <group key={side} position={[side * 0.27, 1.04, 0]} rotation={[0, 0, side * 0.13]}>
          <Part color={palette.shirt} position={[0, -0.02, 0]} scale={[1, 0.9, 1]}><dodecahedronGeometry args={[0.105, 0]} /></Part>
          <Part color={palette.shirt} position={[0, -0.17, 0]}><cylinderGeometry args={[0.09, 0.1, 0.3, 7]} /></Part>
          <Part color={palette.shirt} position={[0, -0.33, 0]}><cylinderGeometry args={[0.112, 0.105, 0.07, 7]} /></Part>
          <Part color={palette.skin} position={[0, -0.42, 0]}><cylinderGeometry args={[0.06, 0.055, 0.13, 6]} /></Part>
          <Part color={palette.skin} position={[side * 0.005, -0.52, 0.01]} scale={[0.8, 1.05, 0.95]}><dodecahedronGeometry args={[0.075, 0]} /></Part>
        </group>
      ))}

      {/* neck and head */}
      <Part color={palette.skinShade} position={[0, 1.16, 0]}><cylinderGeometry args={[0.07, 0.08, 0.16, 6]} /></Part>
      <mesh geometry={head} material={material(palette.skin)} position={[0, HEAD_Y, 0]} castShadow receiveShadow />
      {([-1, 1] as const).map((side) => (
        <Part key={side} color={palette.skinShade} position={[side * 0.39, HEAD_Y - 0.07, -0.02]} rotation={[0, side * 0.25, 0]}><RoundedBox args={[0.09, 0.17, 0.13, 1, 0.03]} /></Part>
      ))}

      {/* face: block eyes, slanted brows and a short mouth */}
      {([-1, 1] as const).map((side) => (
        <group key={side}>
          <Part color={palette.eye} position={[side * 0.135, HEAD_Y, 0.352]}><boxGeometry args={[0.07, 0.13, 0.012]} /></Part>
          <Part color={palette.eye} position={[side * 0.145, HEAD_Y + 0.115, 0.352]} rotation={[0, 0, side * -0.18]}><boxGeometry args={[0.12, 0.035, 0.012]} /></Part>
        </group>
      ))}
      <Part color={palette.eye} position={[0, HEAD_Y - 0.14, 0.351]}><boxGeometry args={[0.1, 0.035, 0.01]} /></Part>

      <mesh geometry={hair} material={material(palette.hair)} position={[0, HEAD_Y, 0]} castShadow receiveShadow />
    </group>
  );
}

/** Chamfered head with a slightly narrower jaw; the front stays flat for the face. */
function createHeadGeometry() {
  const geometry = new RoundedBoxGeometry(0.8, 0.74, 0.7, 1, 0.1);
  const position = geometry.getAttribute("position");
  for (let index = 0; index < position.count; index += 1) {
    const y = position.getY(index);
    if (y < 0) position.setX(index, position.getX(index) * (1 - 0.16 * (-y / 0.37)));
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Octagonal body whose width and depth change at each ring: [y, halfWidth, halfDepth]. */
function createTaperedPrism(sides: number, rings: Array<[number, number, number]>) {
  const vertices: number[] = [];
  const indices: number[] = [];
  for (const [y, width, depth] of rings) {
    for (let side = 0; side < sides; side += 1) {
      const angle = (side + 0.5) / sides * Math.PI * 2;
      vertices.push(Math.sin(angle) * width, y, Math.cos(angle) * depth);
    }
  }
  for (let ring = 0; ring < rings.length - 1; ring += 1) {
    for (let side = 0; side < sides; side += 1) {
      const current = ring * sides + side;
      const next = ring * sides + (side + 1) % sides;
      indices.push(current, next, current + sides, next, next + sides, current + sides);
    }
  }
  const bottom = vertices.length / 3;
  vertices.push(0, rings[0][0], 0);
  const top = bottom + 1;
  vertices.push(0, rings[rings.length - 1][0], 0);
  const topStart = (rings.length - 1) * sides;
  for (let side = 0; side < sides; side += 1) {
    const next = (side + 1) % sides;
    indices.push(bottom, next, side, top, topStart + side, topStart + next);
  }
  return finish(vertices, indices);
}

type HairShape = {
  /** Hairline height at 0°, 45°, 90°, 135° and 180° from the front, relative to the head center. */
  edge: [number, number, number, number, number];
  /** How far the broad fringe tips drop below the front hairline. */
  tips: number;
  top: number;
  scale: number;
  /** Outward (+) or inward (−) change of the hair below the head center, per unit of height. */
  flare: number;
  /** Alternating outward bumps that make curls or soft volume. */
  bumps: number;
  rings: number;
  around: number;
  part?: boolean;
};

const hairShapes: Record<AvatarHairStyle, HairShape> = {
  short: { edge: [0.2, 0.13, 0, -0.2, -0.3], tips: 0.05, top: 0.47, scale: 1, flare: -0.3, bumps: 0, rings: 5, around: 16 },
  mash: { edge: [0.14, 0.12, -0.02, -0.12, -0.16], tips: 0.025, top: 0.5, scale: 1.04, flare: -0.15, bumps: 0, rings: 5, around: 20 },
  center: { edge: [0.3, 0.02, -0.08, -0.22, -0.3], tips: 0, top: 0.47, scale: 1.01, flare: -0.25, bumps: 0, rings: 5, around: 20, part: true },
  bob: { edge: [0.17, -0.2, -0.28, -0.3, -0.3], tips: 0.04, top: 0.48, scale: 1.03, flare: 0.08, bumps: 0, rings: 6, around: 24 },
  semiLong: { edge: [0.18, -0.22, -0.42, -0.55, -0.6], tips: 0.05, top: 0.48, scale: 1.02, flare: -0.12, bumps: 0, rings: 7, around: 24 },
  long: { edge: [0.18, -0.25, -0.46, -0.82, -0.95], tips: 0.05, top: 0.48, scale: 1.02, flare: -0.28, bumps: 0, rings: 9, around: 24 },
  curly: { edge: [0.2, 0.1, -0.06, -0.22, -0.28], tips: 0.06, top: 0.53, scale: 1.05, flare: -0.2, bumps: 0.13, rings: 5, around: 20 },
  fluffy: { edge: [0.19, 0.06, -0.1, -0.26, -0.32], tips: 0.04, top: 0.54, scale: 1.08, flare: -0.1, bumps: 0.05, rings: 6, around: 20 },
};

/**
 * One faceted hair volume: a boxy dome that covers the crown, a fringe with a few
 * broad tips, and temples, sides and back that fall to each style's length.
 * The open edge folds back inward so the hair reads as a solid mass, not a thin shell.
 */
function createHairGeometry(style: AvatarHairStyle) {
  const shape = hairShapes[style];
  const { around, top } = shape;
  const halfWidth = 0.465 * shape.scale;
  const halfDepth = 0.43 * shape.scale;
  const steps = Array.from({ length: shape.rings }, (_, index) => 0.18 + 0.82 * index / (shape.rings - 1));
  const superellipse = (angle: number, power: number): [number, number] => {
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    return [Math.sign(sin) * Math.abs(sin) ** (2 / power), Math.sign(cos) * Math.abs(cos) ** (2 / power)];
  };
  // Deterministic jitter breaks the dome into uneven, hand-modeled facets.
  const jitter = (a: number, b: number) => {
    const value = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
    return value - Math.floor(value) - 0.5;
  };
  const edge = (index: number, angle: number) => {
    // Smoothly blend the five hairline keys by the angle from the front.
    const fromFront = Math.acos(Math.cos(angle)) / (Math.PI / 4);
    const key = Math.min(3, Math.floor(fromFront));
    const blend = (1 - Math.cos((fromFront - key) * Math.PI)) / 2;
    const line = shape.edge[key] + (shape.edge[key + 1] - shape.edge[key]) * blend;
    const fringeTip = fromFront < 1.1 && index % 2 === 0 ? shape.tips : 0;
    return line - fringeTip;
  };
  const radial = (y: number) => y >= 0 ? (1 - (y / top) ** 4) ** 0.25 : Math.max(0.72, 1 + shape.flare * -y);

  const vertices: number[] = [0.02, top + 0.02, -0.02];
  const ring = (step: number) => 1 + step * around;
  steps.forEach((step, stepIndex) => {
    for (let index = 0; index < around; index += 1) {
      const angle = index / around * Math.PI * 2;
      // Long falls keep their upper rings close together so the crown still follows the dome.
      const span = top - edge(index, angle);
      let y = top - span * (span > 0.7 ? step ** 1.7 : step);
      const [sx, sz] = superellipse(angle, 4);
      // Sparse raised vertices form separate clumps rather than continuous ridges.
      const bump = shape.bumps * (index % 2 === 0 && stepIndex % 2 === 1 ? 1 : -0.2);
      let r = radial(y) * (1 + jitter(index, stepIndex) * 0.06 + bump);
      // A shallow centre parting runs from the crown to the front hairline.
      if (shape.part && index === 0 && stepIndex < 3) {
        y -= 0.035;
        r *= 0.97;
      }
      vertices.push(sx * halfWidth * r, y + (stepIndex === 0 ? 0 : jitter(stepIndex, index) * 0.025), sz * halfDepth * r);
    }
  });
  // Inner rim: the edge folds inward toward the scalp to give the hair thickness.
  const last = ring(steps.length - 1);
  for (let index = 0; index < around; index += 1) {
    const base = (last + index) * 3;
    vertices.push(vertices[base] * 0.84, vertices[base + 1] + 0.04, vertices[base + 2] * 0.84);
  }

  const indices: number[] = [];
  for (let index = 0; index < around; index += 1) indices.push(0, ring(0) + index, ring(0) + (index + 1) % around);
  for (let step = 0; step < steps.length; step += 1) {
    const current = ring(step);
    const below = ring(step + 1);
    for (let index = 0; index < around; index += 1) {
      const next = (index + 1) % around;
      indices.push(current + index, below + index, current + next, current + next, below + index, below + next);
    }
  }
  return finish(vertices, indices);
}

function finish(vertices: number[], indices: number[]) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
