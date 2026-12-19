// 20b (docs/phases/20b.md): z20b-s2's lava sea in the Nether (fixture 20b-z20b-s2-sea: server 2's region files as the death left
// them, read offline from a copy of world.z20b-s2-death; x 740 to 764, y 16 to 42, z 712 to 900) at the two moments of the case,
// for flammableFloor20b.test.ts to plan on and crust20b.itest.ts to lay:
//   "walk"   104.3 min: the pearl hunt's walk back to its portal (751, 35, 1118), 664 off, on the gravel spit's end (752, 33, 732)
//            with 138 netherrack, before its straight legs bridged 32, 32, 32 and 28 south over the sea (x 752, y 32, z 733 to
//            856): the bridge is air, and the cell under its end, (752, 31, 856), lava (escape_lava set its netherrack at 108.12).
//   "crust"  107.6 min: on that bridge's end (752.4, 33, 856.6) with 14 netherrack and 48 spruce planks, before the model's
//            mc.place('spruce_planks', (751, 32, 856)): the bridge as it is, (752, 31, 856) lava (no fire is left in the box).
// The bridge and that one cell are all the run set in the box: every other block over the sea's top (y 31) is the world's.
import { Vec3 } from "vec3";
import type { SiteFixture } from "./fixtures/dumpSite";
import { mapSite } from "./fall12s";
import { readSite } from "./siteFixture";

export const SEA_SITE = "20b-z20b-s2-sea";
export type Moment = "walk" | "crust";

/** The pearl hunt's bridge south over the sea: netherrack at (752, 32, z) for these z (four legs: 32, 32, 32 and 28 of 32). */
export const BRIDGE = { x: 752, y: 32, z0: 733, z1: 856 };
/** The cell under the bridge's end that escape_lava filled at 108.12 min (lava before). */
export const ESCAPE_BLOCK = { x: 752, y: 31, z: 856 };
/** The walk's shore: "bridging 32 over lava from (752, 33, 732) along (0, 1)", the gravel spit's end. */
export const SHORE = { x: 752.5, y: 33, z: 732.5 };
/** The pearl hunt's portal: "back to the portal at (751, 35, 1118), 664 blocks off". */
export const PORTAL = { x: 751, y: 35, z: 1118 };
/** The bot on the bridge's end when the model's first mc.place began (its observe after it: (752.4, 33, 856.6)). */
export const CRUST_AT = { x: 752.4, y: 33, z: 856.6 };
/** Where the model's mc.nearestLand was asked (106.93 min, after firm_ground left the bot at (752.5, 33, 856.5)): "{x:751,y:21,z:855}, distance 1". */
export const LAND_ASKED_AT = { x: 752.5, y: 33, z: 856.5 };
/** The model's two blocks: spruce planks west of the bridge's end, the first placed (ok), the second refused for its face. */
export const PLANK_1 = { x: 751, y: 32, z: 856 };
export const PLANK_2 = { x: 750, y: 32, z: 856 };

const onBridge = (p: Vec3): boolean => p.x === BRIDGE.x && p.y === BRIDGE.y && p.z >= BRIDGE.z0 && p.z <= BRIDGE.z1;

/** The fixture's state at `p` as the run had it at `moment`. */
export function seaState(moment: Moment, p: Vec3, state: string): string {
  if (p.x === ESCAPE_BLOCK.x && p.y === ESCAPE_BLOCK.y && p.z === ESCAPE_BLOCK.z) return "minecraft:lava[level=0]";
  if (moment === "walk" && onBridge(p)) return "minecraft:air";
  return state;
}

const cache = new Map<Moment, SiteFixture>();

/** The place at `moment` as a fixture of the same box. */
export function seaSite(moment: Moment): SiteFixture {
  let site = cache.get(moment);
  if (!site) {
    site = mapSite(readSite(SEA_SITE), `${SEA_SITE}-${moment}`, (p, s) => seaState(moment, p, s));
    cache.set(moment, site);
  }
  return site;
}

/** The pearl hunt's portal walk from the shore, as a Vec3 (for the lookups). */
export const shoreCell = (): Vec3 => new Vec3(SHORE.x, SHORE.y, SHORE.z).floored();
