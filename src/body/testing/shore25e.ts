// 25e (docs/phases/25e.md): z25f's Nether round the lava sea north of its cliff (fixture 25e-z25f-shore: regionSite.ts, read
// offline from a copy of the run's run-01.world DIM-1/region/r.-1.-3.mca (snap-dfcd9f95, seed 3723088119378524628) as the run
// left it; x -445 to -226, y 25 to 92, z -1505 to -1360). The netherrack cliff at z -1426 to -1415 that the straight line to the
// fortress ran onto at 423.6 min, the lava sea north and west of it (its top y 31, some 90 across), and the land round it: the
// shore south of the sea at y 65 to 75 and the slope down to y 57 on its west side, the way the run walked round it after its
// fall (462.97 to 465.06 min: WAY25E). A bastion remnant's edge lies in the box's north (x -391 to -352, z -1505 to -1495).
// The place as it was before the bot's crossings: the run's own blocks taken out again, by round 25d's reading of the same
// place (its testing/sea25d.ts, not on this round's base: its rules copied here):
//   - the bridges at y 65 along x -244 (z -1480 to -1427) and along z -1480 (x -243 to -225): air;
//   - the staircase of spruce planks at (-246 to -244, 49 to 65, -1482 to -1481): air; the cobblestone at (-242, 32, -1483): air;
//   - the model's bridge at the lava's top along z -1483 (x -279 to -249) and its basalt laid across its axis (25e: every basalt
//     at y 31 whose axis is not y, the run's own: (-243, 31, -1489 to -1484), (-242, 31, -1480), (-268, 31, -1483), (-241 to
//     -239, 31, -1481)): lava again;
//   - the basalt pillar at (-246 to -245, -1482) whose middle the bot dug out for blocks: whole again ((-245, 32 to 67),
//     (-246, 50 to 81));
//   - fire: air.
import { Vec3 } from "vec3";
import type { SiteFixture } from "./fixtures/dumpSite";
import { mapSite } from "./fall12s";
import { readSite } from "./siteFixture";

export const SHORE25E_SITE = "25e-z25f-shore";

/** The cliff's edge the run's straight line stood on before it bridged north (25d's SHORE25D). */
export const CLIFF25E = { x: -243.5, y: 66, z: -1425.5 };
/** The walk's goal: the far end of the way round, where the run's walk came at 465.06 min (its state). */
export const GOAL25E = { x: -425, y: 57, z: -1485 };
/**
 * The run's way round the sea from the cliff (its states every 5 s, 462.97 to 465.06 min, whole blocks): the recording walk's
 * waypoints (the trail is the cells the bot's own walk stands on between them, recorded in the test).
 */
export const WAY25E: ReadonlyArray<{ x: number; y: number; z: number }> = [
  { x: -236, y: 70, z: -1419 },
  { x: -238, y: 68, z: -1408 },
  { x: -240, y: 66, z: -1402 },
  { x: -255, y: 66, z: -1399 },
  { x: -267, y: 65, z: -1397 },
  { x: -271, y: 70, z: -1394 },
  { x: -282, y: 73, z: -1386 },
  { x: -307, y: 73, z: -1389 },
  { x: -325, y: 73, z: -1397 },
  { x: -334, y: 73, z: -1375 },
  { x: -345, y: 73, z: -1374 },
  { x: -365, y: 74, z: -1390 },
  { x: -380, y: 74, z: -1401 },
  { x: -407, y: 74, z: -1402 },
  { x: -424, y: 75, z: -1400 },
  { x: -417, y: 75, z: -1408 },
  { x: -410, y: 74, z: -1432 },
  { x: -409, y: 57, z: -1446 },
  { x: -420, y: 57, z: -1463 },
  { x: -425, y: 57, z: -1485 }
];
/** The netherrack and cobblestone carried at 423.6 min (25d's KIT25D, the run's state record). */
export const KIT25E = { netherrack: 83, cobblestone: 91 };

const RUN_BLOCKS = new Set(["minecraft:cobblestone", "minecraft:netherrack", "minecraft:spruce_planks", "minecraft:spruce_log", "minecraft:basalt[axis=y]"]);

/** The fixture's state at `p` before the run's crossings (the file's head). */
export function shore25eState(p: Vec3, state: string): string {
  if (/^minecraft:fire/.test(state)) return "minecraft:air";
  if (p.z === -1482 && ((p.x === -245 && p.y >= 32 && p.y <= 67) || (p.x === -246 && p.y >= 50 && p.y <= 81))) return "minecraft:basalt[axis=y]";
  if (state === "minecraft:spruce_planks" || state === "minecraft:spruce_log") return "minecraft:air";
  if (p.y === 65 && ((p.x === -244 && p.z >= -1480 && p.z <= -1427) || (p.z === -1480 && p.x >= -243 && p.x <= -225)) && RUN_BLOCKS.has(state)) return "minecraft:air";
  if (p.x === -242 && p.y === 32 && p.z === -1483 && state === "minecraft:cobblestone") return "minecraft:air";
  if (p.y === 31 && p.z === -1483 && p.x >= -279 && p.x <= -249 && (RUN_BLOCKS.has(state) || state.startsWith("minecraft:basalt"))) return "minecraft:lava[level=0]";
  if (p.y === 31 && /^minecraft:basalt\[axis=[xz]\]/.test(state)) return "minecraft:lava[level=0]";
  if (p.y === 31 && p.z === -1481 && p.x >= -241 && p.x <= -239 && state.startsWith("minecraft:basalt")) return "minecraft:lava[level=0]";
  return state;
}

/** A block that falls when nothing holds it up, and what holds none up (cave14t.ts's, 25d's). */
const FALLS = /^minecraft:(gravel|sand|red_sand|suspicious_gravel|suspicious_sand)\b/;
const HOLDS_NOTHING = /^minecraft:(water|air|cave_air|lava)\b/;
let laying: SiteFixture | null = null;

/**
 * The place for laying with commands (25d's sea25dLaying): the place before the crossings, with the gravel the world generated
 * over lava or air (on the sea's top under the cliff) and on the box's floor as netherrack: laid by commands it falls through,
 * pass after pass. Under the sea's top and off the way.
 */
export function shore25eLaying(): SiteFixture {
  if (laying) return laying;
  const site = mapSite(readSite(SHORE25E_SITE), `${SHORE25E_SITE}-before`, shore25eState);
  const look = new Map<string, string>();
  for (const [y, z, runs] of site.rows) for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) look.set(`${site.kept.x0 + dx + k},${y},${z}`, site.palette[i]);
  // On the box's floor the cell under is the test world's (lava under the sea, in the first drill: the gravel of the sea's bed at
  // y 25 fell into it pass after pass): netherrack as well.
  laying = mapSite(site, `${SHORE25E_SITE}-laying`, (p, s) => (FALLS.test(s) && (p.y === site.kept.y0 || HOLDS_NOTHING.test(look.get(`${p.x},${p.y - 1},${p.z}`) ?? "")) ? "minecraft:netherrack" : s));
  return laying;
}
