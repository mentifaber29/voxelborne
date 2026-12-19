// 12z: z11x-s2's lava sea in the Nether (fixture 12z-z11x-s2-lava: server 2's region file as the death left it) at the two
// moments of the strand, for strand12z.test.ts to plan on and strand12z.itest.ts to lay:
//   "walk"       9440.9 s (-3332.9 s before the death): the bot on its first bridge at (-1941, 48, -2388) with 35
//                netherrack, before the pearl hunt's walk built the bridge of 27 north;
//   "bridgeEnd"  9500.5 s (-3273.4 s): at that bridge's end over the lava with 8, before the model's
//                collect("netherrack", 32) mined 4 of it.
// What the run built after 9440.9 s lies in LATER (the bridge north, then the model's blocks by hand: netherrack, a
// crafting table, a furnace, planks, wool, a nether wart block), and nothing else of the place: those cells are air at
// both moments but for the lava (a fall at (-1946, 46..50, -2401)); the bridge of 27 is set again for "bridgeEnd".
import { Vec3 } from "vec3";
import type { SiteFixture } from "./fixtures/dumpSite";
import { mapSite } from "./fall12s";
import { readSite } from "./siteFixture";

export const STRAND_SITE = "12z-z11x-s2-lava";
export type Moment = "walk" | "bridgeEnd";

/** Every block the run set after 9440.9 s lies in this box (and the lava fall through it is the world's). */
export const LATER = { x0: -1952, x1: -1939, y0: 47, y1: 60, z0: -2420, z1: -2389 };
/** The pearl hunt's bridge of 27 north from the first bridge: (-1941, 47, z) for these z ("across: 27 placed, at (-1940.5, 48.0, -2414.5)"). */
export const BRIDGE27 = { x: -1941, y: 47, z0: -2415, z1: -2389 };
/** The bot at the walk's start: on the first bridge (y 47 from x -1963 to -1931 at z -2388), its shore "(-1941, 48, -2388)". */
export const WALK_START = { x: -1940.5, y: 48, z: -2387.5 };
/** The bot at the bridge's end when the model's collect began (its observe: (-1940.4, 48, -2414.3)). */
export const BRIDGE_END = { x: -1940.4, y: 48, z: -2414.3 };
/** The pearl hunt's walk: "fortress_search: [warped forest] walk to -1941,42,-2447". */
export const FOREST_GOAL = { x: -1941, y: 42, z: -2447 };
/** Land west of the first bridge (its tower at x -1963 stands on it; netherrack to y 40..42 from x -1964 on). */
export const LAND = { x: -1970, z: -2387 };

const inBox = (p: Vec3, b: typeof LATER): boolean => p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1 && p.z >= b.z0 && p.z <= b.z1;

/** The fixture's state at `p` as the run had it at `moment`. */
export function strandState(moment: Moment, p: Vec3, state: string): string {
  if (moment === "bridgeEnd" && p.x === BRIDGE27.x && p.y === BRIDGE27.y && p.z >= BRIDGE27.z0 && p.z <= BRIDGE27.z1) return "minecraft:netherrack";
  if (inBox(p, LATER) && !/^minecraft:lava/.test(state)) return "minecraft:air";
  return state;
}

const cache = new Map<Moment, SiteFixture>();

/** The place at `moment` as a fixture of the same box. */
export function strandSite(moment: Moment): SiteFixture {
  let site = cache.get(moment);
  if (!site) {
    site = mapSite(readSite(STRAND_SITE), `${STRAND_SITE}-${moment}`, (p, s) => strandState(moment, p, s));
    cache.set(moment, site);
  }
  return site;
}
