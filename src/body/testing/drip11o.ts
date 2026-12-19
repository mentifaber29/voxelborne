// 11o: the place of z11b-s4's 38 min on a boat's top (fixture 11o-z11b-s4-drip, dumpSite.ts on server 4 after the run, its
// death world) as it was before the walk that took the boat: the cells the run dug, set and poured into after 5226 s put
// back as the trace has them (boatTop11o.itest.ts lays it, boatTop11o.test.ts reads it).
import type { SiteFixture } from "./fixtures/dumpSite";
import { siteCells } from "./siteFixture";

/**
 * The cells the run changed in the 38 min after the walk (the trace's mc.mine, mc.place and mc.useOn results, free_head's
 * dig, the digDown's), as they were before it (read from the observations of 5215 to 5300 s and the model's own reads):
 * stone and dripstone dug, the stalactites mined, cobblestone set into the water, doors, the water poured. Water over the
 * cave's water (y 63 and up, round the hold's spot) is all the model's pours: air then.
 */
const BEFORE: Array<[number, number, number, string]> = [
  ...([
    [15862, 64, -1212], // free_head's dig at the head
    [15862, 63, -1213], [15862, 64, -1213], [15863, 63, -1212], [15863, 63, -1213], [15863, 64, -1213], [15862, 62, -1213],
    [15861, 64, -1212], [15861, 65, -1212], [15861, 63, -1213], [15861, 64, -1213], [15860, 63, -1213], [15860, 64, -1213],
    [15862, 66, -1212], [15862, 67, -1212], [15863, 64, -1211], [15862, 66, -1211], [15862, 67, -1211], [15862, 68, -1211], [15862, 69, -1211]
  ] as Array<[number, number, number]>).map(([x, y, z]) => [x, y, z, "minecraft:stone"] as [number, number, number, string]),
  [15862, 65, -1211, "minecraft:dripstone_block"],
  [15862, 65, -1212, "minecraft:dripstone_block"],
  [15863, 65, -1211, "minecraft:dripstone_block"],
  [15862, 64, -1211, "minecraft:pointed_dripstone[thickness=tip,vertical_direction=down,waterlogged=false]"],
  [15860, 64, -1209, "minecraft:pointed_dripstone[thickness=tip,vertical_direction=down,waterlogged=false]"],
  [15859, 64, -1208, "minecraft:pointed_dripstone[thickness=tip,vertical_direction=down,waterlogged=false]"],
  [15859, 65, -1208, "minecraft:pointed_dripstone[thickness=frustum,vertical_direction=down,waterlogged=false]"],
  // The cobblestone set into the cave's water.
  [15861, 62, -1212, "minecraft:water[level=0]"],
  [15862, 62, -1212, "minecraft:water[level=0]"],
  [15860, 62, -1212, "minecraft:water[level=0]"]
];

export function beforeTheWalk(site: SiteFixture): SiteFixture {
  const cells = siteCells(site);
  const fixed = new Map(BEFORE.map(([x, y, z, s]) => [`${x},${y},${z}`, s]));
  const state = new Map<string, string>();
  for (const { p, state: s } of cells) {
    const k = `${p.x},${p.y},${p.z}`;
    let v = fixed.get(k) ?? s;
    // The model's water over the cave's water, its cobblestone and doors over it: air before.
    if (!fixed.has(k) && p.y >= 63 && p.x >= 15858 && p.x <= 15865 && p.z >= -1215 && p.z <= -1208 && /minecraft:(water|cobblestone|acacia_door)/.test(v)) v = "minecraft:air";
    state.set(k, v);
  }
  const K = site.kept;
  const palette: string[] = [];
  const index = new Map<string, number>();
  const rows: SiteFixture["rows"] = [];
  for (let y = K.y0; y <= K.y1; y++) {
    for (let z = K.z0; z <= K.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      let last = -1;
      for (let x = K.x0; x <= K.x1; x++) {
        const s = state.get(`${x},${y},${z}`) ?? "minecraft:air";
        let i = index.get(s);
        if (i === undefined) {
          i = palette.length;
          palette.push(s);
          index.set(s, i);
        }
        if (i === last) runs[runs.length - 1][1]++;
        else runs.push([x - K.x0, 1, i]);
        last = i;
      }
      rows.push([y, z, runs]);
    }
  }
  return { ...site, from: `${site.from}; before the walk (11o)`, palette, rows };
}

