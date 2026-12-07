import { studyCosmetics } from "@manabi/study-core";

/** Approved concept B: one silhouette definition for portraits and 3D models. */
export type PetSpecies = "sprout" | "cloud" | "ember";
export type PetPart = { points: number[][]; color: string; layer?: "detail" | "body" };
export const petPalette = {
  sprout: { body: "#b4cb86", shade: "#839e60", accent: "#5e7d4c" },
  cloud: { body: "#fbf8eb", shade: "#d7e2d9", accent: "#a8bfb1" },
  ember: { body: "#e8a06d", shade: "#ce7954", accent: "#f4ce83" },
};
export function petStage(level: number) { return level >= 10 ? 2 : level >= 5 ? 1 : 0; }
export function petDecorationName(decoration?: string | null) {
  return studyCosmetics.find(item => item.category === "pet" && item.id === decoration)?.name ?? "";
}

/** Large outline cues survive the small room view; shared by SVG and 3D. */
export function petAccessoryParts(species: PetSpecies, decoration?: string | null): PetPart[] {
  const parts: PetPart[] = [];
  const add = (points: number[][], color: string) => parts.push({ points, color, layer: "detail" });
  if (decoration === "pet-coral-scarf") {
    const width = species === "cloud" ? 46 : 38;
    add([[-width,30],[width,30],[width,40],[20,45],[0,50],[-22,44],[-width,40]],"#b65b43");
    add([[-width,30],[width,30],[22,39],[0,44],[-23,38]],"#e39976");
    add([[27,35],[48,33],[56,47],[40,44],[33,49]],"#cb7157");
    add([[27,31],[39,31],[43,37],[36,43],[26,39]],"#f1bc92");
  }
  if (decoration === "pet-golden-sprout") {
    add([[17,-29],[22,-31],[31,-80],[26,-82]],"#9f7136");
    add([[27,-62],[6,-65],[-5,-84],[16,-84],[29,-71]],"#c69b42");
    add([[29,-71],[16,-84],[-5,-84],[12,-73]],"#f3d47f");
    add([[28,-70],[31,-90],[52,-103],[57,-85],[45,-73]],"#dfb64e");
    add([[28,-70],[52,-103],[42,-82]],"#fae3a1");
  }
  if (decoration === "pet-flower-crown") {
    const y = species === "ember" ? -21 : -29;
    add([[-42,y+8],[-28,y-1],[0,y-9],[28,y-1],[42,y+8],[38,y+15],[0,y+1],[-38,y+15]],"#69804c");
    for (const [index,x] of [-29,0,29].entries()) {
      const cy = y + (index===1 ? -5 : 5);
      const outline = Array.from({length:20},(_,i)=>{
        const a=i*Math.PI/10-Math.PI/2,r=i%4===0 || i%4===3 ? 13 : 9;
        return [x+Math.cos(a)*r,cy+Math.sin(a)*r];
      });
      add(outline,index===1 ? "#f5d995" : "#dd937b");
      add(Array.from({length:8},(_,i)=>[x+Math.cos(i*Math.PI/4)*4.5,cy+Math.sin(i*Math.PI/4)*4.5]),"#996832");
    }
  }
  const neck = species === "cloud" ? 28 : 34;
  const head = species === "cloud" ? -33 : -25;
  const patch = (points: number[][], color: string, y: number) => add(points.map(([px,py]) => [px,py+y]),color);
  const disk = (x: number, y: number, r: number, color: string) =>
    add(Array.from({length:10},(_,i) => [x+r*Math.cos(i*Math.PI/5), y+r*Math.sin(i*Math.PI/5)]),color);
  switch (decoration) {
    case "pet-bowtie":
      patch([[-23,-7],[0,-1],[23,-7],[23,10],[0,4],[-23,10]],"#476178",neck);
      patch([[-5,-4],[5,-4],[6,6],[-5,6]],"#87a6ad",neck);
      break;
    case "pet-kerchief":
      patch([[-31,-5],[32,-5],[15,2],[0,19],[-18,3]],"#d3a448",neck);
      patch([[-24,-4],[26,-4],[5,2],[-13,0]],"#f3d38a",neck);
      break;
    case "pet-bell":
      patch([[-33,-6],[32,-6],[28,1],[-29,1]],"#a2584e",neck);
      disk(0,neck+6,9,"#dfb452"); patch([[-6,6],[6,6],[3,9],[-3,9]],"#926f3e",neck);
      break;
    case "pet-satchel":
      add([[-29,-6],[-25,-10],[31,31],[26,35]],"#866448");
      patch([[10,-7],[36,-8],[38,12],[12,14]],"#a77b50",neck);
      patch([[10,-7],[36,-8],[34,1],[15,4]],"#d0a16b",neck);
      break;
    case "pet-medal":
      patch([[-18,-6],[-8,-6],[0,3],[8,-6],[18,-6],[1,13]],"#688a94",neck);
      add(Array.from({length:10},(_,i)=>{const a=i*Math.PI/5-Math.PI/2,r=i%2 ? 5 : 11;return [r*Math.cos(a),neck+10+r*Math.sin(a)];}),"#ddad4a");
      break;
    case "pet-paper-hat":
      patch([[-40,7],[0,-25],[39,7]],"#7092ac",head);
      patch([[-39,7],[-25,-13],[0,2],[25,-13],[38,7],[0,15]],"#aac5ce",head);
      break;
    case "pet-berry":
      disk(-27,head,7,"#b05a65"); disk(-19,head+5,7,"#9a4655"); disk(-13,head-2,7,"#c86e69");
      patch([[-23,-4],[-33,-18],[-18,-13],[-14,-4]],"#668455",head);
      break;
    case "pet-sailor":
      patch([[-32,-8],[-18,-5],[0,3],[18,-5],[32,-8],[24,5],[0,15],[-25,5]],"#496b83",neck);
      patch([[-28,-3],[0,8],[28,-3],[25,1],[0,12],[-25,1]],"#f0e6d2",neck);
      break;
    case "pet-crown":
      patch([[-24,4],[-29,-19],[-12,-10],[0,-27],[12,-10],[28,-19],[23,4]],"#dbad50",head);
      patch([[-24,0],[24,0],[22,7],[-22,7]],"#b38644",head); disk(0,head-7,4,"#578777");
      break;
    case "pet-butterfly":
      patch([[19,-4],[6,-20],[4,-8],[10,-1],[6,6],[13,9],[20,1]],"#ab86af",head);
      patch([[20,-4],[30,-21],[38,-17],[35,-5],[28,-1],[33,7],[25,9],[20,1]],"#c6a5c4",head);
      patch([[17,-8],[22,-8],[22,5],[18,6]],"#786475",head);
      break;
  }
  return parts;
}
export function petParts(species: PetSpecies, level: number): PetPart[] {
  const stage = petStage(level), p = petPalette[species];
  const parts: PetPart[] = [];
  const add = (points: number[][], color: string, layer?: "detail" | "body") => parts.push({ points, color, layer });
  if (species === "sprout") {
    add([[0,-22],[-24,-27],[-35,-44],[-14,-43],[0,-31]],p.accent);
    add([[0,-25],[9,-46],[31,-51],[27,-32],[0,-21]],p.shade);
    if(stage>0) add([[1,-27],[-6,-51],[1,-66],[10,-49]],"#9ab775");
    add([[-31,-16],[-17,-28],[18,-28],[34,-12],[35,28],[20,46],[-20,46],[-35,29]],p.body,"body");
    add([[-22,44],[-10,44],[-9,52],[-24,52]],p.shade);
    add([[10,44],[22,44],[24,52],[9,52]],p.shade);
  } else if(species === "cloud") {
    add([[-43,5],[-43,-8],[-32,-20],[-19,-20],[-15,-34],[0,-42],[17,-35],[23,-21],[36,-19],[45,-5],[43,24],[29,37],[-29,37],[-43,24]],p.body,"body");
    if(stage>0) add([[-28,-18],[-36,-30],[-33,-41],[-24,-43],[-17,-32],[-16,-20]],p.shade);
    if(stage===2) add([[-13,-24],[-6,-35],[0,-24],[7,-34],[13,-24]],"#d8bd76","detail");
  } else {
    add([[-32,3],[-20,-17],[-14,-37],[1,-23],[15,-61],[29,-43],[34,-20],[31,-4],[40,17],[30,38],[8,47],[-18,43],[-35,29]],p.body,"body");
    add([[-17,27],[-12,10],[0,0],[7,-13],[17,8],[20,27],[11,39],[-7,40]],p.accent,"detail");
    add([[-22,43],[-10,44],[-9,52],[-24,52]],p.shade);
    add([[10,44],[22,43],[24,52],[9,52]],p.shade);
    if(stage>0) add([[-32,-5],[-42,-16],[-34,-30],[-31,-20],[-24,-20]],p.shade);
    if(stage===2) add([[9,-35],[16,-52],[25,-42],[23,-29]],"#f6d69b","detail");
  }
  return parts;
}
