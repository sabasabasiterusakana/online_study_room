"use client";

import { useEffect, useMemo } from "react";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

function BeveledBlock({
  size,
  position,
  color,
  radius = 0.035,
  rotation,
}: {
  size: [number, number, number];
  position: [number, number, number];
  color: string;
  radius?: number;
  rotation?: [number, number, number];
}) {
  const geometry = useMemo(() => new RoundedBoxGeometry(size[0], size[1], size[2], 1, radius), [size[0], size[1], size[2], radius]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} position={position} rotation={rotation} castShadow receiveShadow>
      <meshStandardMaterial color={color} roughness={0.94} flatShading />
    </mesh>
  );
}

/** Standalone reference study: a light, beveled block character with no downloaded assets. */
export function AvatarReferenceModel() {
  const fringeGeometry = useSweptFringeGeometry();
  useEffect(() => () => fringeGeometry.dispose(), [fringeGeometry]);
  return (
    <group position={[0, -0.02, 0]}>
      {/* trousers and shoes */}
      <BeveledBlock size={[0.5, 0.2, 0.34]} position={[0, 0.52, 0]} color="#80604b" radius={0.045} />
      {([-1, 1] as const).map((side) => (
        <group key={side}>
          <BeveledBlock size={[0.205, 0.43, 0.25]} position={[side * 0.135, 0.285, 0]} color="#80604b" radius={0.035} rotation={[0, 0, side * -0.035]} />
          <BeveledBlock size={[0.24, 0.13, 0.36]} position={[side * 0.14, 0.075, 0.085]} color="#f4f0e5" radius={0.04} />
        </group>
      ))}

      {/* oversized, softly tapered sweatshirt body */}
      <BeveledBlock size={[0.57, 0.61, 0.39]} position={[0, 0.91, 0]} color="#d987a0" radius={0.055} />
      {/* simple collar and lower hem */}
      <BeveledBlock size={[0.21, 0.075, 0.035]} position={[0, 1.205, 0.198]} color="#efb3c1" radius={0.025} />
      <BeveledBlock size={[0.53, 0.055, 0.035]} position={[0, 0.625, 0.198]} color="#c97891" radius={0.018} />

      {/* short sleeves, cuffs and mitten-like hands */}
      {([-1, 1] as const).map((side) => (
        <group key={side}>
          <BeveledBlock size={[0.2, 0.39, 0.29]} position={[side * 0.355, 0.905, 0]} color="#d987a0" radius={0.055} rotation={[0, 0, side * -0.12]} />
          <BeveledBlock size={[0.205, 0.09, 0.3]} position={[side * 0.39, 0.695, 0.008]} color="#efb3c1" radius={0.025} rotation={[0, 0, side * -0.12]} />
          <BeveledBlock size={[0.145, 0.17, 0.17]} position={[side * 0.405, 0.565, 0.012]} color="#e7b99b" radius={0.045} rotation={[0, 0, side * 0.06]} />
        </group>
      ))}

      {/* neck and large, chamfered head */}
      <BeveledBlock size={[0.2, 0.2, 0.19]} position={[0, 1.245, 0]} color="#e7b99b" radius={0.035} />
      <BeveledBlock size={[0.72, 0.73, 0.59]} position={[0, 1.63, 0]} color="#f0c6a8" radius={0.075} />
      {/* ears sit flush to the head silhouette */}
      {([-1, 1] as const).map((side) => (
        <BeveledBlock key={side} size={[0.12, 0.2, 0.15]} position={[side * 0.39, 1.59, 0.005]} color="#e7b99b" radius={0.035} />
      ))}

      {/* face: tiny inset-looking eyes and restrained expression */}
      {([-1, 1] as const).map((side) => (
        <group key={side}>
          <BeveledBlock size={[0.045, 0.105, 0.025]} position={[side * 0.13, 1.66, 0.302]} color="#354039" radius={0.012} />
          <BeveledBlock size={[0.09, 0.026, 0.022]} position={[side * 0.13, 1.755, 0.298]} color="#574a40" radius={0.01} rotation={[0, 0, side * -0.06]} />
        </group>
      ))}
      <BeveledBlock size={[0.075, 0.024, 0.018]} position={[0, 1.48, 0.302]} color="#986c5a" radius={0.009} />

      {/* One continuous low-poly hair shell: crown, swept fringe, temples, and nape. */}
      <LowPolyHairCap />
      <mesh geometry={fringeGeometry} position={[0, 1.63, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#dfb968" roughness={0.96} flatShading side={2} />
      </mesh>
    </group>
  );
}

function LowPolyHairCap() {
  const geometry = useMemo(createLowPolyHairCapGeometry, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
      <mesh geometry={geometry} position={[0, 1.63, 0]} castShadow>
      <meshStandardMaterial vertexColors roughness={0.96} flatShading side={2} />
    </mesh>
  );
}

function createLowPolyHairCapGeometry() {
  const segments = 20;
  const vertices: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const rings = [0.24, 0.48, 0.72, 0.9, 1];
  const baseColor = [0.65, 0.42, 0.125];
  const addVertex = (x: number, y: number, z: number, angle: number, ring: number) => {
    vertices.push(x, y, z);
    // Broad, restrained facets suggest a swept direction without adding separate locks.
    const sweep = Math.sin(angle + 0.65) * 0.055;
    const backShade = Math.cos(angle) < -0.1 ? -0.045 : 0;
    const lowerShade = ring > 0.72 ? -0.035 : 0;
    const light = 1 + sweep + backShade + lowerShade;
    colors.push(baseColor[0] * light, baseColor[1] * light, baseColor[2] * light);
  };
  const crownY = 0.49;
  const edgeY = (angle: number) => {
    const front = Math.max(0, Math.cos(angle));
    const back = Math.max(0, -Math.cos(angle));
    const side = Math.abs(Math.sin(angle));
    // A high, open forehead; compact temples; and a fuller nape are part of one silhouette.
    const sweptFringe = Math.exp(-Math.pow((angle + 0.48) / 0.42, 2));
    const smallPart = Math.exp(-Math.pow((angle - 0.18) / 0.3, 2));
    // The front edge sweeps diagonally across the forehead instead of making a straight band.
    const diagonalSweep = Math.sin(angle) * front * 0.055;
    const boundary = 0.2 - front * 0.018 - side * 0.11 - back * 0.3 - sweptFringe * 0.025 + smallPart * 0.016 + diagonalSweep;
    return front > 0 ? Math.max(0.17, boundary) : boundary;
  };
  for (const radius of rings) {
    for (let index = 0; index < segments; index += 1) {
      const angle = index / segments * Math.PI * 2;
      const boundary = edgeY(angle);
      const dome = Math.sqrt(Math.max(0, 1 - radius ** 4));
      const y = boundary + (crownY - boundary) * dome;
      // Slightly asymmetrical depth gives a side-swept top while staying inside a soft silhouette.
      const flow = Math.sin(angle + 0.65) * 0.018 * radius;
      addVertex(Math.sin(angle) * 0.4 * radius + flow, y, Math.cos(angle) * 0.37 * radius, angle, radius);
    }
  }
  const crown = vertices.length / 3;
  addVertex(-0.015, crownY + 0.018, -0.012, 0, 0);
  for (let index = 0; index < segments; index += 1) {
    const next = (index + 1) % segments;
    indices.push(crown, index, next);
  }
  for (let ring = 0; ring < rings.length - 1; ring += 1) {
    const offset = ring * segments;
    const nextOffset = (ring + 1) * segments;
    for (let index = 0; index < segments; index += 1) {
      const next = (index + 1) % segments;
      indices.push(offset + index, nextOffset + index, offset + next, offset + next, nextOffset + index, nextOffset + next);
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

function useSweptFringeGeometry() {
  return useMemo(() => {
    // A single broad, curved fringe panel follows a side-swept hairline.
    // Its face sits just in front of the shell, so it reads as hair rather than a raised bar.
    const outline: Array<[number, number, number]> = [
      [-0.325, 0.405, 0.326], [-0.295, 0.48, 0.33], [-0.19, 0.49, 0.35],
      [-0.065, 0.435, 0.375], [0.055, 0.34, 0.39], [0.045, 0.245, 0.37],
      [-0.065, 0.22, 0.378], [-0.17, 0.255, 0.35], [-0.275, 0.31, 0.335],
    ];
    const vertices: number[] = [];
    const indices: number[] = [];
    const centerIndex = outline.length;
    for (const [x, y, z] of outline) vertices.push(x, y, z);
    vertices.push(-0.16, 0.365, 0.407);
    for (let index = 0; index < outline.length; index += 1) {
      const next = (index + 1) % outline.length;
      indices.push(centerIndex, index, next);
    }
    const backOffset = vertices.length / 3;
    for (const [x, y, z] of outline) vertices.push(x, y, z - 0.045);
    for (let index = 0; index < outline.length; index += 1) {
      const next = (index + 1) % outline.length;
      indices.push(index, backOffset + index, next, next, backOffset + index, backOffset + next);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }, []);
}
