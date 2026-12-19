// Round 20e (docs/phases/20e.md): z20a-s1's place as at 348.28 min, from the fixture 20e-z20a-s1-webs (read offline from a copy of
// the death world's region file r.7.31.mca), for the server test (webSpawner20e.itest.ts) and the offline plans
// (webCut20e.test.ts).
import { Vec3 } from "vec3";
import type { SiteFixture } from "./fixtures/dumpSite";
import { readSite, siteLookup } from "./siteFixture";
import { withCells } from "./stair16o";

export const SITE20E = "20e-z20a-s1-webs";
/** The cave spider spawner. */
export const SPAWNER = { x: 3752, y: -7, z: 16285 };
/** The clutch drop's dirt (348.36: "dirt placed on the floor at (3754, -8, 16272)", the block in the cell over it). */
export const CLUTCH_DIRT = { x: 3754, y: -7, z: 16272 };
/**
 * The seven cobwebs the walk cut (348.37 to 348.61), put back in the middle lane x 3752 of the spider corridor (x 3751 to 3753,
 * y -7 and -6, z 16277 to 16286), along the bot's way down it: two before 16279 (the first two cuts, 348.37 and 348.39, before
 * the first bite at 16278.5), two at 16279 to 16280 (348.42, 348.44), one at 16281 (348.48), two at 16281 to 16282 (348.59,
 * 348.61, the bot at 16282.4 at 348.63). The corridor's 30 left in the death world are the mineshaft's own (60 % of its cells).
 */
export const CUT_WEBS = [
  { x: 3752, y: -7, z: 16277 },
  { x: 3752, y: -6, z: 16278 },
  { x: 3752, y: -7, z: 16279 },
  { x: 3752, y: -6, z: 16280 },
  { x: 3752, y: -7, z: 16281 },
  { x: 3752, y: -6, z: 16281 },
  { x: 3752, y: -7, z: 16282 }
];

/** The place as at 348.28 min: the dirt out, the seven webs back (a copy). */
export function atTheStart(death: SiteFixture = readSite(SITE20E)): SiteFixture {
  return withCells(death, [{ ...CLUTCH_DIRT, state: "minecraft:air" }, ...CUT_WEBS.map((c) => ({ ...c, state: "minecraft:cobweb" }))]);
}

/**
 * 20e4 (docs/phases/20e4.md): the corridors' cells round the spawner: the spider corridor (x 3751 to 3753, y -7 and -6, z to
 * 16286, on its planks at y -8) and the rail corridor (y -6 and -5 over its planks at y -7, z 16287 to 16289).
 */
export function inCorridor20e4(x: number, y: number, z: number): boolean {
  return (x >= 3751 && x <= 3753 && (y === -7 || y === -6) && z <= 16286) || (x <= 3756 && (y === -6 || y === -5) && z >= 16287 && z <= 16289);
}

/** 20e4: the box filled with stone round the spawner (every cave cell in it but the corridors'). */
export const ROCK_BOX = { x0: 3747, x1: 3757, y0: -9, y1: -4, z0: 16280, z1: 16290 };
/** 20e4: the spawner's open sides on the place (the west and south cells of its corridor's lanes) and the planks under it. */
export const OPEN_SIDES = [
  { x: 3751, y: -7, z: 16285 },
  { x: 3752, y: -7, z: 16286 },
  { x: 3752, y: -8, z: 16285 }
];

/**
 * 20e4: z20a-s1's place with every side of the spawner webbed (the case "else torches"): the cave round it filled with stone in
 * ROCK_BOX but the corridors (a corridor in the rock, a room a torch can light), and a web in each of OPEN_SIDES, so that every
 * face of the spawner has a web before it. On the place as it is two faces (west, south) have none and the planks under it
 * hang over the cave.
 */
export function webbedAll(start: SiteFixture = atTheStart()): SiteFixture {
  const look = siteLookup(start);
  const cells: Array<{ x: number; y: number; z: number; state: string }> = [];
  const B = ROCK_BOX;
  for (let x = B.x0; x <= B.x1; x++)
    for (let y = B.y0; y <= B.y1; y++)
      for (let z = B.z0; z <= B.z1; z++) {
        const b = look(new Vec3(x, y, z));
        if (b && (b.name === "air" || b.name === "cave_air") && !inCorridor20e4(x, y, z)) cells.push({ x, y, z, state: "minecraft:stone" });
      }
  return withCells(start, [...cells, ...OPEN_SIDES.map((c) => ({ ...c, state: "minecraft:cobweb" }))]);
}
