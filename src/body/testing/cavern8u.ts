// Round 8u: the place of z5a-s1's death (the line 6f4ef81, server 1, 2026-11-23, 24.75 min) as the fixture
// 8u-z5a-cavern (regionSite.ts, from a copy of server 1's r.17.9.mca and r.17.10.mca saved, a minute after the
// death): x 8888 to 8932, y 24 to 58, z 5104 to 5140. A noise cavern (air) from y 20 to 60 east of x 8903 to 8910 with an
// abandoned mineshaft through it (cave_air, plank bridges at y 39 to 40), the bot's shaft from the surface down to its
// pocket at (8908, 50, 5126) on the cavern's west wall, the iron ore on the cavern's floor at (8913, 29, 5117).
// The capture holds the stair the fatal walk dug (23.01 to 23.26: 14 cobblestone and 4 granite) from the pocket west and
// down into the cavern; the test sets it back to stone (the pocket was closed then: at 22.94 the bot saw 38 stone and 1
// cobblestone and nothing of the cavern), with the cell south of the pocket that opens it to the cavern.
import { Vec3 } from "vec3";
import type { SealLookup } from "../caveSeal";
import { readSite, siteLookup } from "./siteFixture";

export const SITE = "8u-z5a-cavern";
/** The stair the walk of 23.01 dug (air in the capture, stone before it), and the cell south of the pocket. */
export const STAIR: ReadonlyArray<readonly [number, number, number]> = [
  [8905, 50, 5126],
  [8906, 50, 5126],
  [8907, 50, 5126],
  [8906, 51, 5126],
  [8907, 51, 5126],
  [8904, 49, 5126],
  [8905, 49, 5126],
  [8906, 49, 5126],
  [8903, 48, 5126],
  [8904, 48, 5126],
  [8905, 48, 5126],
  [8903, 47, 5125],
  [8903, 47, 5126],
  [8904, 47, 5126],
  [8903, 46, 5125],
  [8903, 46, 5126],
  [8908, 50, 5127]
];
/** The bot at 23.01 ("Position (8908.5, 50, 5126.3)", after the ore of its pocket was mined from above). */
export const POCKET = { x: 8908.5, y: 50, z: 5126.3 };
/** The ore of the fatal mc.mine. */
export const ORE = { x: 8913, y: 29, z: 5117 };
/** The bot at 12.86 (its first visit): on the floor block its mc.digDown laid over the cavern ("every direction is blocked here"). */
export const LEDGE = { x: 8919.5, y: 52, z: 5124.5 };
/** The mobs of the run's view at 23.38 and 23.58: the skeleton #5001 and the spider #5051 in the mineshaft's west end, the creeper #5096. */
export const MOBS: ReadonlyArray<{ type: string; x: number; y: number; z: number }> = [
  { type: "skeleton", x: 8899.5, y: 39, z: 5123.6 },
  { type: "spider", x: 8897.8, y: 40.1, z: 5123.7 },
  { type: "creeper", x: 8901.8, y: 37, z: 5116.5 }
];

/** The fixture's blocks as the cave test reads them, the stair set back (as at 23.01); null outside the box. */
export function cavernLookup(): SealLookup {
  const site = siteLookup(readSite(SITE));
  const back = new Set(STAIR.map(([x, y, z]) => `${x},${y},${z}`));
  const STONE = { name: "stone", boundingBox: "block" };
  return (x, y, z) => (back.has(`${x},${y},${z}`) ? STONE : site(new Vec3(x, y, z)));
}

// The second place (the owner's word of 2026-11-23 on food): z5c-s3 (the line 6f4ef81, server 3, 31.1 min, "shot by
// Skeleton" at (9326, 14, -10611)), an iron chestplate and a shield, no food all the run, 2 minutes at health 1 in the
// cave before the last arrow. The fixture 8u-z5c-cave (from a copy of server 3's r.18.-21.mca saved in the
// death's minute): x 9330 to 9386, y 8 to 34, z -10632 to -10600, a cave of tens of thousands of cells its mc.digDown
// broke into at 16.92 (the cue: 6663 free cells). At 22.50 the bot stood in it at the foot of its stair, and the model's
// loop over the iron in sight walked 27 east through it to (9373, 15, -10620); at 22.74 the next loop (coal) 33 west
// through it to the skeletons. The ores mined then are set back.
export const Z5C_SITE = "8u-z5c-cave";
/** The bot at 22.50 (turn 44's result: "pos" (9347.4, 23, -10617.5)). */
export const Z5C_SPOT = { x: 9347.4, y: 23, z: -10617.5 };
/** The iron ores of turn 45's loop (mined in the run: set back). */
export const Z5C_ORES: ReadonlyArray<readonly [number, number, number]> = [
  [9347, 25, -10618],
  [9373, 15, -10620],
  [9374, 15, -10620]
];
/** Turn 45's program (22.50), as the model wrote it. */
export const Z5C_PROGRAM = 'const b=mc.findBlocks("*iron_ore",{maxDistance:32,count:10});log(b);\nfor(const o of b){try{await mc.mine(o.position);log("mined",o.position);}catch(e){log("skip",o.position,e.code);}}\nreturn {inv:mc.inventory(),pos:mc.observe().position,ore:mc.findBlocks("*iron_ore",{maxDistance:64,count:20})};';
