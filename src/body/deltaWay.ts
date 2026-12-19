import type { Vec3Like } from "../core/worldState";

// ---- 12o: the fortress search out of a basalt delta (z11j-s4) -------------------------------------------------------
// z11j-s4 arrived in a basalt delta full of magma cubes and searched it for 80 minutes: the search's legs went on through
// the delta (the model's way at its decisions "the least searched", west and north-west again and again), the cubes and
// the magma floors cut it every few minutes, and it went out of the Nether twice to come back into the same delta. The
// third time it walked east out of the delta and found the fortress 6 minutes later. A player leaves a delta: its floors
// (basalt, blackstone, magma) and its cubes are the delta's, the fortresses stand in the open caverns beyond. In a delta
// (most floors in sight basalt or blackstone, a magma cube about) the search's legs turn toward the ground beyond it seen
// from here (the floors far off that are not the delta's), and the model's decisions are told so.

/** A delta's own floors (the search's floors: magma is none, BAD_FLOOR). */
export const DELTA_FLOORS: ReadonlySet<string> = new Set(["basalt", "polished_basalt", "smooth_basalt", "blackstone"]);
/** Floors of the ground beyond a delta: the wastes', the valleys', the forests' (and a fortress's). */
export const BEYOND_FLOORS: ReadonlySet<string> = new Set(["netherrack", "nether_gold_ore", "nether_quartz_ore", "soul_sand", "soul_soil", "crimson_nylium", "warped_nylium", "gravel", "nether_bricks"]);

/** At least this many floors in sight to tell a delta, and this share of them basalt or blackstone. */
export const DELTA_FLOORS_LEAST = 40;
export const DELTA_SHARE = 0.6;
/** With no magma cube about, this share: a delta for sure. */
export const DELTA_SHARE_SURE = 0.8;
/** The ground beyond is read from floors this far out at least (a floor at the feet says nothing of the way). */
export const BEYOND_FROM = 24;
/** A way out holds this much of the ground beyond far off (2 a floor at a fortress's height, 1 another; openWayCounts's weights). */
export const BEYOND_WAY = 8;
/** The lava sea's shore and the bedrock floor are no way out (fortressSearch.ts LOWEST_VANTAGE). */
const LOWEST = 36;
const GOOD = { low: 50, high: 96 };

export interface DeltaReading {
  /** Floors in sight (8 or more out) and the share of them the delta's own. */
  floors: number;
  share: number;
  /** In a delta: the share and a magma cube about (or a share of DELTA_SHARE_SURE). */
  inDelta: boolean;
  /** Each compass way's ground beyond the delta far off (index 0 north, clockwise). */
  beyond: number[];
  /** The ways out (BEYOND_WAY or more beyond far off), the most first; empty when no end of the delta is in sight. */
  outWays: number[];
}

/** What the floors in sight say of a delta about `here`, with `cubes` magma cubes about (any size). Pure. */
export function readDelta(floors: ReadonlyArray<Vec3Like & { floor: string }>, here: Vec3Like, cubes: number): DeltaReading {
  let all = 0;
  let own = 0;
  const beyond = new Array<number>(8).fill(0);
  for (const f of floors) {
    const dx = f.x + 0.5 - here.x;
    const dz = f.z + 0.5 - here.z;
    const flat = Math.hypot(dx, dz);
    if (flat < 8) continue;
    all += 1;
    if (DELTA_FLOORS.has(f.floor)) own += 1;
    if (flat < BEYOND_FROM || f.y < LOWEST || !BEYOND_FLOORS.has(f.floor)) continue;
    const angle = (Math.atan2(dx, -dz) * 180) / Math.PI;
    beyond[((Math.round(angle / 45) % 8) + 8) % 8] += f.y >= GOOD.low && f.y <= GOOD.high ? 2 : 1;
  }
  const share = all > 0 ? own / all : 0;
  const inDelta = all >= DELTA_FLOORS_LEAST && (share >= DELTA_SHARE_SURE || (share >= DELTA_SHARE && cubes > 0));
  const outWays = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => beyond[i] >= BEYOND_WAY).sort((a, b) => beyond[b] - beyond[a] || a - b);
  return { floors: all, share, inDelta, beyond, outWays };
}

const COMPASS_NAMES = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

/** The decision's line for the model in a delta (null out of one). Pure. */
export function deltaLine(d: DeltaReading, cubes: number): string | null {
  if (!d.inDelta) return null;
  const out = d.outWays.length > 0 ? `the ground beyond it is seen to the ${d.outWays.slice(0, 3).map((i) => `${COMPASS_NAMES[i]} (${d.beyond[i]})`).join(", ")}: choose a way out of it` : "no end of it is in sight from here: keep to the open, the leg's way, and look out from high up";
  return `A basalt delta here (${Math.round(d.share * 100)} % of the floors in sight basalt or blackstone${cubes > 0 ? `, ${cubes} magma cube${cubes === 1 ? "" : "s"} about` : ""}): its cubes and magma floors cut the search again and again, and fortresses stand in the open caverns beyond it. Leave it on foot: ${out}.`;
}
