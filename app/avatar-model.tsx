"use client";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial, type Group } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  normalizeAvatarAppearance,
  type AvatarAppearance,
  type AvatarFaceShape,
  type AvatarFringeStyle,
  type AvatarHairStyle,
  type AvatarOutfitStyle,
} from "@manabi/study-core";

type AvatarModelProps = {
  appearance?: AvatarAppearance | null;
  sitting?: boolean;
  walking?: boolean;
  accessory?: string | null;
};

/**
 * The low-poly figure is modeled about 2.05 units tall (see D-019).
 * This scale keeps the old standing height (about 1.7), so room seats,
 * desks and the character-maker camera need no changes.
 */
const AVATAR_SCALE = 0.83;

export function AvatarModel({ appearance, sitting = false, walking = false, accessory }: AvatarModelProps) {
  const look = normalizeAvatarAppearance(appearance);
  const overlapsPurchasedAccessory = (look.accessoryStyle === "glasses" && accessory === "avatar-round-glasses")
    || ((look.accessoryStyle === "beanie" || look.accessoryStyle === "cap" || look.accessoryStyle === "headband") && accessory === "avatar-leaf-cap")
    || (look.accessoryStyle === "hairpin" && accessory === "avatar-sun-pin");
  return <group scale={AVATAR_SCALE}>
    <LowPolyAvatar look={look} sitting={sitting} walking={walking} accessory={overlapsPurchasedAccessory ? null : accessory} />
  </group>;
}

const fixedColors = {
  eye: "#2e2f33",
  mouth: "#5a3a33",
  strap: "#5d3c2c",
  trousers: "#5180b3",
  cuff: "#46719f",
  shoe: "#6a4532",
  undershirt: "#f3f1ec",
} as const;

const HEAD_Y = 1.56;
const SIDES = [-1, 1] as const;

/**
 * Unscaled low-poly avatar. `look` is used as given, so the reference preview
 * can show colors outside the saved palette; the app goes through AvatarModel.
 */
export function LowPolyAvatar({ look, sitting = false, walking = false, accessory }: { look: AvatarAppearance; sitting?: boolean; walking?: boolean; accessory?: string | null }) {
  const torso = useDisposable(() => createTaperedPrism(8, [[-0.23, 0.25, 0.17], [0, 0.27, 0.19], [0.17, 0.29, 0.2], [0.23, 0.22, 0.16]]), []);
  const skinShade = shade(look.skinTone, 0.92);
  return <group>
    {sitting ? <SittingLegs skin={look.skinTone} /> : <StandingLegs skin={look.skinTone} walking={walking} />}
    <Part color={fixedColors.trousers} position={[0, 0.58, 0]} scale={[1, 1, 0.74]}><cylinderGeometry args={[0.26, 0.27, 0.12, 8, 1, false, Math.PI / 8]} /></Part>

    <mesh geometry={torso} material={material(look.shirtColor)} position={[0, 0.88, 0]} castShadow receiveShadow />
    <OutfitDetails style={look.outfitStyle} color={look.shirtColor} skinShade={skinShade} />
    {SIDES.map((side) => <Arm key={side} side={side} sitting={sitting} walking={walking} outfit={look.outfitStyle} color={look.shirtColor} skin={look.skinTone} />)}

    <Part color={skinShade} position={[0, 1.16, 0]}><cylinderGeometry args={[0.07, 0.08, 0.16, 6]} /></Part>
    <group position={[0, HEAD_Y, 0]}>
      <Head look={look} skinShade={skinShade} />
      <Hair style={look.hairStyle} fringe={look.fringeStyle} color={look.hairColor} />
      {!(accessory && ["avatar-ink-beret","avatar-straw-hat","avatar-acorn-cap","avatar-cat-ears","avatar-headphones"].includes(accessory)
        && ["cap","beanie","headband"].includes(look.accessoryStyle)) && <StyleAccessory look={look} />}
      <PurchasedAccessory kind={accessory} hairStyle={look.hairStyle} />
    </group>
  </group>;
}

function useLimbSwing(walking: boolean, amplitude: number, rest = 0) {
  const limb = useRef<Group>(null);
  useEffect(() => { if (limb.current && !walking) limb.current.rotation.x = rest; }, [walking, rest]);
  useFrame(({ clock }) => {
    if (walking && limb.current) limb.current.rotation.x = Math.sin(clock.elapsedTime * 11) * amplitude;
  });
  return limb;
}

function StandingLegs({ skin, walking }: { skin: string; walking: boolean }) {
  const left = useLimbSwing(walking, -0.36);
  const right = useLimbSwing(walking, 0.36);
  return <>
    {SIDES.map((side) => <group key={side} ref={side === -1 ? left : right} position={[side * 0.135, 0.58, 0]} rotation={[0, side * 0.12, 0]}><group position={[0, -0.58, 0]}>
      <Part color={fixedColors.shoe} position={[0, 0.06, 0.04]}><RoundedBox args={[0.2, 0.12, 0.3, 1, 0.04]} /></Part>
      <Part color={skin} position={[0, 0.15, 0]}><cylinderGeometry args={[0.07, 0.075, 0.08, 6]} /></Part>
      <Part color={fixedColors.cuff} position={[0, 0.215, 0]}><cylinderGeometry args={[0.135, 0.13, 0.1, 8, 1, false, Math.PI / 8]} /></Part>
      <Part color={fixedColors.trousers} position={[0, 0.41, 0]} rotation={[0, 0, side * -0.05]}><cylinderGeometry args={[0.13, 0.12, 0.32, 8, 1, false, Math.PI / 8]} /></Part>
    </group></group>)}
  </>;
}

/** Thighs rest level on the seat (about 0.39 after scaling); shins drop straight to the floor. */
function SittingLegs({ skin }: { skin: string }) {
  return <>
    {SIDES.map((side) => <group key={side} position={[side * 0.135, 0.6, 0]}>
      <Part color={fixedColors.trousers} position={[0, 0, 0.2]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.13, 0.13, 0.44, 8, 1, false, Math.PI / 8]} /></Part>
      <group position={[0, 0, 0.42]}>
        <Part color={fixedColors.trousers} position={[0, -0.17, 0]}><cylinderGeometry args={[0.125, 0.12, 0.34, 8, 1, false, Math.PI / 8]} /></Part>
        <Part color={fixedColors.cuff} position={[0, -0.38, 0]}><cylinderGeometry args={[0.135, 0.13, 0.1, 8, 1, false, Math.PI / 8]} /></Part>
        <Part color={skin} position={[0, -0.45, 0]}><cylinderGeometry args={[0.07, 0.075, 0.06, 6]} /></Part>
        <Part color={fixedColors.shoe} position={[0, -0.54, 0.05]}><RoundedBox args={[0.2, 0.12, 0.3, 1, 0.04]} /></Part>
      </group>
    </group>)}
  </>;
}

const sleeveKind: Record<AvatarOutfitStyle, "short" | "rolled" | "long"> = { tee: "short", hoodie: "long", sweater: "long", shirt: "rolled", vest: "rolled" };

function Arm({ side, sitting, walking, outfit, color, skin }: { side: -1 | 1; sitting: boolean; walking: boolean; outfit: AvatarOutfitStyle; color: string; skin: string }) {
  const kind = sleeveKind[outfit];
  // A vest is worn over a plain shirt, so its sleeves stay light.
  const sleeve = outfit === "vest" ? fixedColors.undershirt : color;
  const trim = shade(sleeve, kind === "rolled" ? 1.04 : 0.88);
  // Seated arms swing forward from the shoulder so the hands rest toward the desk.
  const rotation: [number, number, number] = sitting ? [-0.75, 0, side * 0.06] : [0, 0, side * 0.13];
  const swing = useLimbSwing(walking && !sitting, -side * 0.24, rotation[0]);
  return <group ref={swing} position={[side * 0.27, 1.04, 0]} rotation={rotation}>
    <Part color={sleeve} position={[0, -0.02, 0]} scale={[1, 0.9, 1]}><dodecahedronGeometry args={[0.105, 0]} /></Part>
    {kind === "short" && <>
      <Part color={sleeve} position={[0, -0.1, 0]}><cylinderGeometry args={[0.09, 0.1, 0.16, 7]} /></Part>
      <Part color={trim} position={[0, -0.185, 0]}><cylinderGeometry args={[0.104, 0.104, 0.03, 7]} /></Part>
      <Part color={skin} position={[0, -0.33, 0]}><cylinderGeometry args={[0.062, 0.055, 0.28, 6]} /></Part>
    </>}
    {kind === "rolled" && <>
      <Part color={sleeve} position={[0, -0.17, 0]}><cylinderGeometry args={[0.09, 0.1, 0.3, 7]} /></Part>
      <Part color={trim} position={[0, -0.33, 0]}><cylinderGeometry args={[0.112, 0.105, 0.07, 7]} /></Part>
      <Part color={skin} position={[0, -0.42, 0]}><cylinderGeometry args={[0.06, 0.055, 0.13, 6]} /></Part>
    </>}
    {kind === "long" && <>
      <Part color={sleeve} position={[0, -0.21, 0]}><cylinderGeometry args={[0.09, 0.095, 0.38, 7]} /></Part>
      <Part color={trim} position={[0, -0.42, 0]}><cylinderGeometry args={[0.092, 0.09, 0.06, 7]} /></Part>
    </>}
    <Part color={skin} position={[side * 0.005, -0.52, 0.01]} scale={[0.8, 1.05, 0.95]}><dodecahedronGeometry args={[0.075, 0]} /></Part>
  </group>;
}

function OutfitDetails({ style, color, skinShade }: { style: AvatarOutfitStyle; color: string; skinShade: string }) {
  const neckRing = <Part color={shade(color, 0.86)} position={[0, 1.115, 0]}><cylinderGeometry args={[0.105, 0.115, 0.035, 8]} /></Part>;
  if (style === "tee") return neckRing;
  if (style === "hoodie") return <>
    <Part color={shade(color, 0.88)} position={[0, 1.1, -0.2]} rotation={[0.35, 0, 0]}><RoundedBox args={[0.4, 0.2, 0.16, 1, 0.05]} /></Part>
    <Part color={shade(color, 0.9)} position={[0, 0.74, 0.19]}><boxGeometry args={[0.3, 0.12, 0.025]} /></Part>
    {SIDES.map((side) => <Part key={side} color={shade(color, 0.7)} position={[side * 0.05, 0.99, 0.2]}><boxGeometry args={[0.014, 0.13, 0.014]} /></Part>)}
    {neckRing}
  </>;
  if (style === "sweater") return <>
    <Part color={shade(color, 0.86)} position={[0, 0.675, 0]} scale={[1, 1, 0.7]}><cylinderGeometry args={[0.265, 0.265, 0.055, 8, 1, false, Math.PI / 8]} /></Part>
    {neckRing}
  </>;
  if (style === "shirt") return <>
    <ShirtCollar collar={shade(color, 1.08)} skinShade={skinShade} />
    {/* suspenders front and back, joined by a waistband */}
    <Part color={fixedColors.strap} position={[0, 0.665, 0]} scale={[1, 1, 0.76]}><cylinderGeometry args={[0.262, 0.262, 0.05, 8, 1, false, Math.PI / 8]} /></Part>
    {SIDES.map((side) => <group key={side}>
      <Part color={fixedColors.strap} position={[side * 0.13, 0.87, 0.2]} rotation={[0.04, 0, side * 0.05]}><boxGeometry args={[0.07, 0.42, 0.03]} /></Part>
      <Part color={fixedColors.strap} position={[side * 0.11, 0.87, -0.2]} rotation={[-0.04, 0, side * -0.14]}><boxGeometry args={[0.07, 0.42, 0.03]} /></Part>
      <Part color={fixedColors.strap} position={[side * 0.15, 1.1, 0]} rotation={[0, 0, side * -0.18]}><boxGeometry args={[0.075, 0.03, 0.42]} /></Part>
    </group>)}
  </>;
  // vest: the shirt underneath shows at the neck and down the front opening
  return <>
    <ShirtCollar collar={fixedColors.undershirt} skinShade={skinShade} />
    <Part color={fixedColors.undershirt} position={[0, 0.99, 0.195]}><boxGeometry args={[0.12, 0.2, 0.02]} /></Part>
    <Part color={shade(color, 0.72)} position={[0, 0.8, 0.198]}><boxGeometry args={[0.014, 0.26, 0.016]} /></Part>
  </>;
}

function ShirtCollar({ collar, skinShade }: { collar: string; skinShade: string }) {
  return <>
    <mesh position={[0, 1.06, 0.205]} material={material(skinShade)}><coneGeometry args={[0.065, 0.13, 3]} /></mesh>
    {SIDES.map((side) => <Part key={side} color={collar} position={[side * 0.065, 1.07, 0.2]} rotation={[0.3, 0, side * 0.55]}><boxGeometry args={[0.11, 0.06, 0.025]} /></Part>)}
  </>;
}

const faceShapes: Record<AvatarFaceShape, { size: [number, number, number]; radius: number; jaw: number }> = {
  soft: { size: [0.8, 0.74, 0.7], radius: 0.1, jaw: 0.16 },
  round: { size: [0.8, 0.74, 0.7], radius: 0.15, jaw: 0.1 },
  square: { size: [0.8, 0.72, 0.7], radius: 0.06, jaw: 0.04 },
  long: { size: [0.76, 0.8, 0.68], radius: 0.1, jaw: 0.2 },
};

const eyeSizes = { round: [0.07, 0.13], calm: [0.09, 0.075], narrow: [0.11, 0.04] } as const;

function Head({ look, skinShade }: { look: AvatarAppearance; skinShade: string }) {
  const face = faceShapes[look.faceShape];
  const head = useDisposable(() => createHeadGeometry(face.size, face.radius, face.jaw), [look.faceShape]);
  const front = face.size[2] / 2;
  const [eyeWidth, eyeHeight] = eyeSizes[look.eyeStyle];
  // soft and straight brows stay calm; "angled" lowers the inner ends for a determined look.
  const browTilt = look.browStyle === "soft" ? -0.15 : look.browStyle === "angled" ? 0.2 : 0;
  return <>
    <mesh geometry={head} material={material(look.skinTone)} castShadow receiveShadow />
    {SIDES.map((side) => <Part key={side} color={skinShade} position={[side * (face.size[0] / 2 - 0.01), -0.07, -0.02]} rotation={[0, side * 0.25, 0]}><RoundedBox args={[0.09, 0.17, 0.13, 1, 0.03]} /></Part>)}
    {SIDES.map((side) => <group key={side}>
      <Part color={fixedColors.eye} position={[side * 0.135, 0, front + 0.002]}><boxGeometry args={[eyeWidth, eyeHeight, 0.012]} /></Part>
      {look.browStyle !== "none" && <Part color={fixedColors.eye} position={[side * 0.145, 0.115, front + 0.002]} rotation={[0, 0, side * browTilt]}><boxGeometry args={[look.browStyle === "soft" ? 0.11 : 0.12, look.browStyle === "soft" ? 0.03 : 0.035, 0.012]} /></Part>}
    </group>)}
    {look.mouthStyle === "line" && <Part color={fixedColors.mouth} position={[0, -0.14, front + 0.001]}><boxGeometry args={[0.1, 0.035, 0.01]} /></Part>}
    {look.mouthStyle === "open" && <Part color="#7a4438" position={[0, -0.145, front + 0.001]}><boxGeometry args={[0.08, 0.065, 0.01]} /></Part>}
    {look.mouthStyle === "smile" && <>
      <Part color={fixedColors.mouth} position={[0, -0.155, front + 0.001]}><boxGeometry args={[0.08, 0.03, 0.01]} /></Part>
      {SIDES.map((side) => <Part key={side} color={fixedColors.mouth} position={[side * 0.052, -0.135, front + 0.001]}><boxGeometry args={[0.03, 0.035, 0.01]} /></Part>)}
    </>}
  </>;
}

function Hair({ style, fringe, color }: { style: AvatarHairStyle; fringe: AvatarFringeStyle; color: string }) {
  const geometry = useDisposable(() => createHairGeometry(hairShapeFor(style, fringe)), [style, fringe]);
  return <mesh geometry={geometry} material={material(color)} castShadow receiveShadow />;
}

/**
 * Hats and bands reuse the hair's boxy outline, slightly enlarged and taller,
 * so the hair corners never poke through them for any style.
 */
function StyleAccessory({ look }: { look: AvatarAppearance }) {
  const shape = hairShapes[look.hairStyle];
  const fit = shape.scale * (1 + shape.bumps * 0.6) * 1.08;
  const fabric = shade(look.shirtColor, 0.9);
  const front = faceShapes[look.faceShape].size[2] / 2;
  const hatShape = (edge: HairShape["edge"], lift: number): HairShape => ({ edge, tips: 0, top: shape.top + lift, scale: fit, flare: 0, bumps: 0, rings: 4, around: 16 });
  switch (look.accessoryStyle) {
    case "glasses":
      return <group position={[0, 0, front + 0.02]}>
        {SIDES.map((side) => <group key={side}>
          <Part color="#51463f" position={[side * 0.135, 0, 0]} rotation={[0, 0, Math.PI / 4]}><torusGeometry args={[0.078, 0.012, 4, 4]} /></Part>
          <Part color="#51463f" position={[side * 0.4, 0.04, -0.17]}><boxGeometry args={[0.014, 0.014, 0.34]} /></Part>
        </group>)}
        <Part color="#51463f" position={[0, 0.02, 0]}><boxGeometry args={[0.16, 0.014, 0.014]} /></Part>
      </group>;
    case "beanie":
      return <ShapedShell shape={hatShape([0.22, 0.18, 0.1, 0.05, 0.03], 0.1)} color={fabric} />;
    case "cap":
      return <group>
        <ShapedShell shape={hatShape([0.24, 0.22, 0.16, 0.13, 0.12], 0.05)} color={fabric} />
        <Part color={shade(fabric, 0.9)} position={[0, 0.25, 0.43 * fit + 0.1]} rotation={[-0.12, 0, 0]}><RoundedBox args={[0.5, 0.035, 0.26, 1, 0.015]} /></Part>
      </group>;
    case "headband":
      return <ShapedBand shape={shape} y={0.26} height={0.07} grow={fit / shape.scale} color={fabric} />;
    case "hairpin":
      // Pinned to the side hair, which every style keeps above the ear.
      return <group position={[0.47 * shape.scale, 0.2, 0.14]} rotation={[0.3, 0, 0]}>
        {[0, 1].map((pin) => <Part key={pin} color={pin ? "#d1ad66" : "#ad8791"} position={[0, pin * 0.05, 0]}><boxGeometry args={[0.022, 0.032, 0.14]} /></Part>)}
      </group>;
    default:
      return null;
  }
}

function ShapedShell({ shape, color }: { shape: HairShape; color: string }) {
  const geometry = useDisposable(() => createHairGeometry(shape), [JSON.stringify(shape)]);
  return <mesh geometry={geometry} material={material(color)} castShadow receiveShadow />;
}

/** An open band that follows the hair outline at height `y`. */
function ShapedBand({ shape, y, height, grow, color }: { shape: HairShape; y: number; height: number; grow: number; color: string }) {
  const geometry = useDisposable(() => createBandGeometry(shape, y, height, grow), [shape, y, height, grow]);
  return <mesh geometry={geometry} material={material(color)} castShadow receiveShadow />;
}

function PurchasedAccessory({ kind, hairStyle }: { kind?: string | null; hairStyle: AvatarHairStyle }) {
  const shape = hairShapes[hairStyle];
  const fit = shape.scale * (1 + shape.bumps * 0.6);
  if (kind === "avatar-ink-beret" || kind === "avatar-straw-hat" || kind === "avatar-acorn-cap") {
    const straw = kind === "avatar-straw-hat", beret = kind === "avatar-ink-beret";
    const shell: HairShape = { ...shape, scale: fit * (beret ? 1.22 : 1.12), edge: [0.24,0.2,0.18,0.16,0.16], top: shape.top + 0.1, tips: 0, bumps: 0 };
    return <group>
      <ShapedShell shape={shell} color={straw ? "#d3ae6b" : beret ? "#44556a" : "#98714e"} />
      {straw ? <><Part color="#ddbe82" position={[0,0.25,0]} scale={[1,1,0.89]}><cylinderGeometry args={[0.73*fit,0.72*fit,0.047,16]} /></Part>
        <ShapedBand shape={shell} y={0.26} height={0.07} grow={1.015} color="#73835b" /></>
      : <Part color={beret ? "#394759" : "#6b513e"} position={[0,shell.top+0.04,0]} rotation={[0,0,-0.21]}><cylinderGeometry args={[0.038,0.05,beret ? 0.09 : 0.16,6]} /></Part>}
    </group>;
  }
  if (kind === "avatar-cat-ears") return <>{SIDES.map(side => <group key={side} position={[side*0.31*fit,shape.top,0]} rotation={[0,0,-side*0.19]}>
    <Part color="#615750"><coneGeometry args={[0.2,0.35,4,1,false,Math.PI/4]} /></Part>
    <Part color="#cb9c87" position={[0,-0.035,0.1]}><coneGeometry args={[0.105,0.18,3]} /></Part>
  </group>)}</>;
  if (kind === "avatar-headphones") return <group>
    <Part color="#404e46" position={[0,0.08,0]} scale={[1, (shape.top+0.03)/(0.52*fit),0.8]}><torusGeometry args={[0.52*fit,0.045,6,18,Math.PI]} /></Part>
    {SIDES.map(side => <Part key={side} color="#65816e" position={[side*0.51*fit,0.07,0]} scale={[0.075,0.18,0.14]}><sphereGeometry args={[1,8,6]} /></Part>)}
  </group>;
  if (kind && ["avatar-cherry-clip","avatar-pencil-clip","avatar-blue-bow","avatar-daisy","avatar-crystal"].includes(kind)) {
    return <group position={[-0.35*fit,0.24,0.34*fit]} rotation={[0,-0.5,0.14]}>
      {kind === "avatar-cherry-clip" && SIDES.map(side => <group key={side}>
        <Part color="#678355" position={[side*0.042,0.04,0]} rotation={[0,0,side*0.45]}><boxGeometry args={[0.02,0.15,0.02]} /></Part>
        <Part color="#b54d4a" position={[side*0.077,-0.038,0.03]}><icosahedronGeometry args={[0.071,1]} /></Part></group>)}
      {kind === "avatar-pencil-clip" && <group rotation={[0,0,-0.95]}>
        <Part color="#d8aa4a"><cylinderGeometry args={[0.045,0.045,0.3,6]} /></Part>
        <Part color="#715848" position={[0,0.19,0]}><coneGeometry args={[0.045,0.09,6]} /></Part>
        <Part color="#cc8b83" position={[0,-0.18,0]}><cylinderGeometry args={[0.045,0.045,0.06,6]} /></Part></group>}
      {kind === "avatar-blue-bow" && <>{SIDES.map(side => <Part key={side} color="#83b4c2" position={[side*0.09,0,0]} rotation={[0,0,side*Math.PI/2]}><coneGeometry args={[0.095,0.18,4]} /></Part>)}<Part color="#537f97"><octahedronGeometry args={[0.055]} /></Part></>}
      {kind === "avatar-daisy" && <>{Array.from({length:6},(_,i) => <Part key={i} color="#f2ecce" position={[Math.cos(i*Math.PI/3)*0.08,Math.sin(i*Math.PI/3)*0.08,0]}><icosahedronGeometry args={[0.064,0]} /></Part>)}<Part color="#d1a249" position={[0,0,0.04]}><icosahedronGeometry args={[0.055,0]} /></Part></>}
      {kind === "avatar-crystal" && SIDES.map(side => <Part key={side} color={side===1 ? "#649d9a" : "#98c6c1"} position={[side*0.05,0,0]} rotation={[0,0,-side*0.32]} scale={[0.07,side===1 ? 0.18 : 0.12,0.06]}><octahedronGeometry /></Part>)}
    </group>;
  }
  if (kind === "avatar-leaf-cap") return <Part color="#789768" position={[0, shape.top + 0.1, 0]} rotation={[0, 0, -0.25]}><coneGeometry args={[0.13, 0.26, 5]} /></Part>;
  if (kind === "avatar-round-glasses") return <group position={[0, 0, 0.37]}>
    {SIDES.map((side) => <Part key={side} color="#775d42" position={[side * 0.135, 0, 0]}><torusGeometry args={[0.075, 0.013, 4, 8]} /></Part>)}
    <Part color="#775d42" position={[0, 0.01, 0]}><boxGeometry args={[0.13, 0.014, 0.014]} /></Part>
  </group>;
  if (kind === "avatar-sun-pin") return <Part color="#dfb85e" position={[-0.37 * shape.scale, 0.27, 0.26 * shape.scale]}><dodecahedronGeometry args={[0.08, 0]} /></Part>;
  return null;
}

// --- shared building blocks -------------------------------------------------

type Vec3 = [number, number, number];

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

function shade(hex: string, factor: number) {
  const value = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number) => Math.min(255, Math.max(0, Math.round(((value >> shift) & 255) * factor))).toString(16).padStart(2, "0");
  return `#${channel(16)}${channel(8)}${channel(0)}`;
}

function Part({ children, color, position, rotation, scale }: { children: ReactNode; color: string; position?: Vec3; rotation?: Vec3; scale?: Vec3 }) {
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

/** Chamfered head with a narrower jaw; the front stays flat for the face. */
function createHeadGeometry([width, height, depth]: Vec3, radius: number, jaw: number) {
  const geometry = new RoundedBoxGeometry(width, height, depth, 1, radius);
  const position = geometry.getAttribute("position");
  for (let index = 0; index < position.count; index += 1) {
    const y = position.getY(index);
    if (y < 0) position.setX(index, position.getX(index) * (1 - jaw * (-y / (height / 2))));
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
  /** Lowers the fringe on one side and lifts it on the other. */
  sweep?: number;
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

/** Applies the fringe choice to a hairstyle's front hairline. */
function hairShapeFor(style: AvatarHairStyle, fringe: AvatarFringeStyle): HairShape {
  const shape = hairShapes[style];
  const edge = [...shape.edge] as HairShape["edge"];
  if (fringe === "straight") return { ...shape, edge: [Math.min(edge[0], 0.15), ...edge.slice(1)] as HairShape["edge"], tips: 0 };
  if (fringe === "split") return { ...shape, edge: [Math.max(edge[0], 0.3), ...edge.slice(1)] as HairShape["edge"], tips: 0, part: true };
  if (fringe === "side") return { ...shape, sweep: 0.14 };
  if (fringe === "none") return { ...shape, edge: [0.34, Math.max(edge[1], 0.16), ...edge.slice(2)] as HairShape["edge"], tips: 0 };
  return shape;
}

function superellipse(angle: number, power: number): [number, number] {
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  return [Math.sign(sin) * Math.abs(sin) ** (2 / power), Math.sign(cos) * Math.abs(cos) ** (2 / power)];
}

/** Horizontal size of a hair outline at height y, as a share of its widest ring. */
function outlineRadius(shape: HairShape, y: number) {
  return y >= 0 ? (1 - Math.min(1, (y / shape.top) ** 4)) ** 0.25 : Math.max(0.72, 1 + shape.flare * -y);
}

function createBandGeometry(shape: HairShape, y: number, height: number, grow: number) {
  const around = 16;
  const vertices: number[] = [];
  for (const ringY of [y + height / 2, y - height / 2]) {
    const r = outlineRadius(shape, ringY) * shape.scale * grow;
    for (let index = 0; index < around; index += 1) {
      const [sx, sz] = superellipse(index / around * Math.PI * 2, 4);
      vertices.push(sx * 0.465 * r, ringY, sz * 0.43 * r);
    }
  }
  const indices: number[] = [];
  for (let index = 0; index < around; index += 1) {
    const next = (index + 1) % around;
    indices.push(index, around + index, next, next, around + index, around + next);
  }
  return finish(vertices, indices);
}

/**
 * One faceted hair volume: a boxy dome that covers the crown, a fringe with a few
 * broad tips, and temples, sides and back that fall to each style's length.
 * The open edge folds back inward so the hair reads as a solid mass, not a thin shell.
 */
function createHairGeometry(shape: HairShape) {
  const { around, top } = shape;
  const halfWidth = 0.465 * shape.scale;
  const halfDepth = 0.43 * shape.scale;
  const steps = Array.from({ length: shape.rings }, (_, index) => 0.18 + 0.82 * index / (shape.rings - 1));
  // Deterministic jitter breaks the dome into uneven, hand-modeled facets.
  const jitter = (a: number, b: number) => {
    const value = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
    return value - Math.floor(value) - 0.5;
  };
  const sweep = shape.sweep ?? 0;
  const edge = (index: number, angle: number) => {
    // Smoothly blend the five hairline keys by the angle from the front.
    const fromFront = Math.acos(Math.cos(angle)) / (Math.PI / 4);
    const key = Math.min(3, Math.floor(fromFront));
    const blend = (1 - Math.cos((fromFront - key) * Math.PI)) / 2;
    const line = shape.edge[key] + (shape.edge[key + 1] - shape.edge[key]) * blend;
    const swept = sweep * Math.sin(angle) * Math.max(0, Math.cos(angle));
    const tipSide = sweep === 0 || Math.sin(angle) > 0;
    const fringeTip = fromFront < 1.1 && index % 2 === 0 && tipSide ? shape.tips : 0;
    return line - swept - fringeTip;
  };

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
      let r = outlineRadius(shape, y) * (1 + jitter(index, stepIndex) * 0.06 + bump);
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
