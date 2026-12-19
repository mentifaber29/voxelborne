// 25d (docs/phases/25d.md): z25f's lava sea in the Nether (fixture 25d-z25f-sea: regionSite.ts, read offline from a copy of the
// run's world run-01.world (snap-dfcd9f95) DIM-1/region/r.-1.-3.mca as the run left it at 480 min; x -332 to -226, y 25 to 85,
// z -1500 to -1415). A netherrack cliff at z -1426 to -1415 and, north of it, a lava sea whose top is y 31, some 90 wide along
// x -244, with a few basalt pillars standing in it (their tops at y 31 round (-244, -1482), one whole from the lava to the roof at
// (-246 to -245, -1482)). At 423.6 min the walk back to the known fortress (goTo (-400, 65, -1800)) stood on the cliff's edge at
// (-244, 66, -1426) with 83 netherrack and 91 cobblestone, before its straight leg bridged 32 north over the sea.
// "walk" is the place as it was then: the run's own blocks taken out again (read off the trace and the region):
//   - the bridges at y 65: x -244 from z -1427 to -1480 (32 of netherrack, 21 and 1 of cobblestone) and z -1480 from x -243 to
//     -225 (19 of netherrack, the model's goTo (-225, -1480) at 426.3; 9 left after the ghast's bursts);
//   - the staircase of spruce planks at (-246 to -244, 49 to 65, -1482 to -1481) (459.9 to 462.3 min) and the cobblestone at
//     (-242, 32, -1483);
//   - the model's bridge at y 31 along z -1483 from x -249 to -279 (432.2 to 433.6 min: cobblestone, netherrack, one basalt) and its basalt at
//     (-241 to -239, 31, -1481) (438.0): lava again;
//   - the basalt pillar at (-246 to -245, -1482), whose middle the bot dug out for blocks (434 to 460 min): whole again from y 32
//     to 85 (its ends are the world's: -246 from 32 to 49 and from 82, -245 from 68; the middle between is a reading, not a record);
//   - fire (the ghast's, later): air.
import { Vec3 } from "vec3";
import type { SiteFixture } from "./fixtures/dumpSite";
import { mapSite } from "./fall12s";
import { readSite } from "./siteFixture";

export const SEA25D_SITE = "25d-z25f-sea";
export type Moment25d = "walk";

/** The cliff's edge the leg bridged from: "bridging 32 over lava from (-244, 66, -1426) along (0, -1)". */
export const SHORE25D = { x: -243.5, y: 66, z: -1425.5 };
/** The walk's goal: the model's mc.goTo({x:-400,y:65,z:-1800},{timeoutMs:450000,fortress:true}) toward the fortress near (-588, -2791). */
export const AIM25D = { x: -400, y: 65, z: -1800 };
/** The pillar's top the line's crossing ended at: (-244, 66, -1479), no floor and basalt at y 31 under it, 34 down. */
export const ISLET25D = { x: -244, y: 66, z: -1479 };
/** The netherrack and cobblestone carried at 423.6 min (its state record). */
export const KIT25D = { netherrack: 83, cobblestone: 91 };

const RUN_BLOCKS = new Set(["minecraft:cobblestone", "minecraft:netherrack", "minecraft:spruce_planks", "minecraft:spruce_log", "minecraft:basalt[axis=y]"]);

/** The fixture's state at `p` as the run had it at `moment` (the file's head). */
export function sea25dState(moment: Moment25d, p: Vec3, state: string): string {
  void moment;
  if (/^minecraft:fire/.test(state)) return "minecraft:air";
  // The pillar whole: (-245, 32 to 67, -1482) and (-246, 50 to 81, -1482).
  if (p.z === -1482 && ((p.x === -245 && p.y >= 32 && p.y <= 67) || (p.x === -246 && p.y >= 50 && p.y <= 81))) return "minecraft:basalt[axis=y]";
  if (state === "minecraft:spruce_planks" || state === "minecraft:spruce_log") return "minecraft:air";
  // The bridges at y 65.
  if (p.y === 65 && ((p.x === -244 && p.z >= -1480 && p.z <= -1427) || (p.z === -1480 && p.x >= -243 && p.x <= -225)) && RUN_BLOCKS.has(state)) return "minecraft:air";
  if (p.x === -242 && p.y === 32 && p.z === -1483 && state === "minecraft:cobblestone") return "minecraft:air";
  // The model's bridge and basalt at the lava's top.
  if (p.y === 31 && p.z === -1483 && p.x >= -279 && p.x <= -249 && (RUN_BLOCKS.has(state) || state.startsWith("minecraft:basalt"))) return "minecraft:lava[level=0]";
  if (p.y === 31 && p.z === -1481 && p.x >= -241 && p.x <= -239 && state === "minecraft:basalt[axis=y]") return "minecraft:lava[level=0]";
  return state;
}

const cache = new Map<Moment25d, SiteFixture>();

/** The place at `moment` as a fixture of the same box. */
export function sea25dSite(moment: Moment25d = "walk"): SiteFixture {
  let site = cache.get(moment);
  if (!site) {
    site = mapSite(readSite(SEA25D_SITE), `${SEA25D_SITE}-${moment}`, (p, s) => sea25dState(moment, p, s));
    cache.set(moment, site);
  }
  return site;
}

/** A block that falls when nothing holds it up, and what holds none up (cave14t.ts's). */
const FALLS = /^minecraft:(gravel|sand|red_sand|suspicious_gravel|suspicious_sand)\b/;
const HOLDS_NOTHING = /^minecraft:(water|air|cave_air|lava)\b/;
let laying: SiteFixture | null = null;

/**
 * The place for laying with commands (14t's forLaying): the gravel the world generated on the lava sea's top under the cliff
 * (46 cells at y 32 and 33, x -249 to -236, z -1424 to -1415, lava under them) as netherrack. Laid by commands the lava set
 * round it updates it and it falls through the sea to the box's floor, pass after pass (the first drill: 406 to 634 cells
 * a pass, all of them that gravel at y 25). South of the shore and 33 under it: not on the walk's way.
 */
export function sea25dLaying(): SiteFixture {
  if (laying) return laying;
  const site = sea25dSite("walk");
  const look = new Map<string, string>();
  for (const [y, z, runs] of site.rows) for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) look.set(`${site.kept.x0 + dx + k},${y},${z}`, site.palette[i]);
  laying = mapSite(site, `${SEA25D_SITE}-walk-laying`, (p, s) => (FALLS.test(s) && HOLDS_NOTHING.test(look.get(`${p.x},${p.y - 1},${p.z}`) ?? "") ? "minecraft:netherrack" : s));
  return laying;
}

/** The shore's cell, as a Vec3 (for the lookups). */
export const shore25dCell = (): Vec3 => new Vec3(SHORE25D.x, SHORE25D.y, SHORE25D.z).floored();
