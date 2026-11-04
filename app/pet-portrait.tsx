import { petParts, petStage, petAccessoryParts, petDecorationName, type PetSpecies } from "@/lib/pet-visual";

export default function PetPortrait({ level, species = "sprout", decoration = null }: { level: number; species?: PetSpecies; decoration?: string | null }) {
  const stage = petStage(level), name = { sprout: "まめ", cloud: "くも", ember: "ぽか" }[species];
  return <svg className="pet-portrait" viewBox={decoration === "pet-golden-sprout" ? "-75 -115 150 185" : "-75 -85 150 155"} role="img" aria-label={`${name}、${["はじめの姿", "成長した姿", "大きく成長した姿"][stage]}${petDecorationName(decoration) ? `、${petDecorationName(decoration)}を装着` : ""}`}>
    <ellipse cx="0" cy="58" rx="37" ry="5" fill="#dce0d0" />
    <g transform={stage === 0 ? "translate(0 7) scale(.9)" : undefined}>
      {petParts(species, level).map((part, index) => <polygon key={index} points={part.points.map(point => point.join(",")).join(" ")} fill={part.color} />)}
      <path d={species === "cloud" ? "M-43 5L-31 12L-28 26L28 26L43 13L43 24L29 37L-29 37L-43 24Z" : "M-31 -12L-22 -5L-22 29L-9 45L-20 44L-34 29Z"} fill={species === "cloud" ? "#d7e2d9" : species === "sprout" ? "#839e60" : "#ce7954"} />
      <g fill="#354738"><rect x="-15" y="7" width="5" height="8" rx="2.5" /><rect x="10" y="7" width="5" height="8" rx="2.5" /></g>
      <path d="M-4 22L0 25L4 22" fill="none" stroke="#59634b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {stage === 2 && species === "sprout" && <g transform="translate(1 -65)"><g fill="#f1d69b">{[0,72,144,216,288].map(angle => <ellipse key={angle} cy="-5" rx="3.5" ry="5.5" transform={`rotate(${angle})`} />)}</g><circle r="3.5" fill="#b48145" /></g>}
      {petAccessoryParts(species,decoration).map((part,index) => <polygon key={`accessory-${index}`} points={part.points.map(point=>point.join(",")).join(" ")} fill={part.color} />)}
    </g>
  </svg>;
}
