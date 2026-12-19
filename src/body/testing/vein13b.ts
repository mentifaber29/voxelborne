// 13b: z12b-s8's strip mine at y 16 (fixture 13b-z12b-s8-vein: server 8's region file as the death left it) put back to
// the moment before the shaft pair at z 17946: the place for veinFloor13b.itest.ts to lay, and for the unit tests to read.
import { Vec3 } from "vec3";
import type { SiteFixture } from "./fixtures/dumpSite";
import { mapSite } from "./fall12s";

/** The strip mine's stand where the shaft pair at z 17946 was dug (the main tunnel's last cell, the bot facing north). */
export const STAND = new Vec3(4855, 16, 17946);
/** The cell the bot stood on when it fell (in the east shaft, over the cave): stone in the world as it generated. */
export const FLOOR = new Vec3(4857, 16, 17946);
/** The iron vein the east shaft showed: 2 by 2 by 2 (the trace: "mined iron_ore at (4856, 17, 17945) and 6 more"). */
export const ORES: readonly Vec3[] = [4856, 4857].flatMap((x) => [17, 18].flatMap((y) => [17944, 17945].map((z) => new Vec3(x, y, z))));

/**
 * The cells the run changed from the shaft pair at z 17946 on, as the world generated them (read on server 9, where no
 * run had been: the same seed): the vein's eight ores, the shafts' cells, the cells over the east shaft and beside it the
 * digs took, the floor that went; and below, after the fall, the creeper's crater, a block of dirt set and a dig in the
 * flight. The lava and water that run in the cave are as the death left them (they ran there long before the fall).
 */
export const PUT_BACK: ReadonlyArray<[number, number, number, string]> = [
  ...ORES.map((p): [number, number, number, string] => [p.x, p.y, p.z, "minecraft:iron_ore"]),
  ...[4851, 4852, 4853, 4854, 4856, 4857, 4858, 4859].map((x): [number, number, number, string] => [x, 17, 17946, "minecraft:stone"]),
  ...[4855, 4856, 4857, 4858].map((x): [number, number, number, string] => [x, 18, 17946, "minecraft:stone"]),
  [4857, 18, 17947, "minecraft:stone"],
  [4857, 17, 17947, "minecraft:stone"],
  [4857, 16, 17947, "minecraft:stone"],
  [4857, 16, 17946, "minecraft:stone"],
  ...(
    [
      [4859, -5, 17961], [4859, -4, 17961], [4861, -4, 17962], [4861, -3, 17960], [4863, -3, 17960], [4860, -3, 17961], [4863, -3, 17961],
      [4859, -3, 17962], [4862, -3, 17962], [4861, -3, 17963], [4862, -3, 17963], [4860, -3, 17964], [4861, -2, 17960], [4859, -2, 17961],
      [4860, -2, 17961], [4861, -2, 17961], [4863, -2, 17961], [4859, -2, 17962], [4862, -2, 17962], [4862, -2, 17963], [4859, -1, 17962],
      [4860, -1, 17962], [4867, 1, 17964]
    ] as Array<[number, number, number]>
  ).map(([x, y, z]): [number, number, number, string] => [x, y, z, "minecraft:deepslate[axis=y]"]),
  [4855, 0, 17959, "minecraft:air"]
];

/** The place before the shaft pair: the death's box with PUT_BACK's cells as the world generated them. */
export function beforeTheShafts(site: SiteFixture): SiteFixture {
  const back = new Map(PUT_BACK.map(([x, y, z, s]) => [`${x},${y},${z}`, s]));
  return mapSite(site, `${site.name}-before`, (p, s) => back.get(`${p.x},${p.y},${p.z}`) ?? s);
}

/**
 * The cells dug after the vein's line (-22.3 s) and before the fall: the column south of the bot's cell and the floor it
 * stood on (the stone pickaxe's four uses from the line to the fall, the trace's hotbar; the vein's own digs leave them).
 */
export const AFTER_THE_VEIN: readonly Vec3[] = [new Vec3(4857, 18, 17947), new Vec3(4857, 17, 17947), new Vec3(4857, 16, 17947), FLOOR];

/** The place at the vein's line: the death's box, the cells dug after it (AFTER_THE_VEIN) and below after the fall put back. */
export function afterTheVein(site: SiteFixture): SiteFixture {
  const back = new Map(PUT_BACK.filter(([x, y, z]) => y < 16 || AFTER_THE_VEIN.some((c) => c.x === x && c.y === y && c.z === z)).map(([x, y, z, s]) => [`${x},${y},${z}`, s]));
  for (const c of AFTER_THE_VEIN) back.set(`${c.x},${c.y},${c.z}`, "minecraft:stone");
  return mapSite(site, `${site.name}-vein`, (p, s) => back.get(`${p.x},${p.y},${p.z}`) ?? s);
}
