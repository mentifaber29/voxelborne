// Round 29f, the death of z29f (snap-6eb85cfd, 2026-12-13, 327.5 min, "tried to swim in lava to escape Wither Skeleton",
// docs/phases/29f.md): on a fortress bridge 31 over the lava sea, burning at health 11.7, `flee_group` from a wither skeleton 1
// off, four blazes about. The bridge's walkway (three wide) has a railing one high on each side and the open drop beyond it. The
// flight's refuge (pickRefuge: the cell safest soonest of the away search's) was the east railing's top, (324, 60, -915): one
// block wide over the drop, about 0.6 farther from the group than the walkway's cell beside it. The leg ran there with the
// wither skeleton on its heels; its first blow knocked the bot to the railing's outer edge, where the step guard held every
// step (the next one would miss its landing), and its second carried the bot over: 31.5 into the lava. On the walkway beside
// it the railing stops the same push (fightEdge.ts pushCarriesOver: a block at the feet's level ends it).
//
// The owner's rule (10v, 10z: no stand where a blow's push carries the bot over a deadly edge, with a mob at hand) was read by
// nothing in the group's flight's pick: a refuge is a stand the pursuer reaches with the bot. So, with a pursuer that strikes
// at hand (any kind but a shooter) within FLEE_RIM_NEAR, a refuge where a push from some side carries the bot over a deadly
// edge (rimCell: PUSH_KEEP along each of the eight ways, by the bot's health) is passed over while the pick has one that is
// not (the next best in pickRefuge's own order, FLEE_RIM_TRIES at most); none such, the pick as before. Nothing else of the
// flight changes: not its start, its away search, its legs' walk, the walls, the pillar or the fight.
import type { Vec3 } from "vec3";
import { pushCarriesOver } from "./fightEdge";

type BlockLookup = (p: Vec3) => { name: string; boundingBox: string } | null;
type Cell = { x: number; y: number; z: number };

/** 29f: the switch (the server test's arm). On: the refuge pick passes over rim cells with a pursuer at hand; off (FLEE29F=off): the line (ee6e7341). */
export const fleeRimKnobs = { on: (process.env.FLEE29F ?? "on").trim().toLowerCase() !== "off" };

/** 29f: a pursuer of the group (not a shooter) this near counts: it reaches the refuge with the bot (fleeAway.ts AWAY_KEEP). */
export const FLEE_RIM_NEAR = 8;
/** 29f: at most this many refuges passed over in one pick (a railing's run of cells; then the pick as before). */
export const FLEE_RIM_TRIES = 16;

/** The eight ways across a blow's push may go at a refuge (the pursuer may come at it from any side). */
const WAYS: ReadonlyArray<{ x: number; z: number }> = [
  { x: 1, z: 0 },
  { x: -1, z: 0 },
  { x: 0, z: 1 },
  { x: 0, z: -1 },
  { x: 1, z: 1 },
  { x: 1, z: -1 },
  { x: -1, z: 1 },
  { x: -1, z: -1 }
];

/**
 * 29f (pure): whether a blow's push from some side carries a body standing in the middle of `cell` (its feet's block) over a
 * deadly edge: fightEdge.ts pushCarriesOver (PUSH_KEEP across, a block at the feet's level stops it, a drop the health does not
 * outlive or lava is deadly) along any of the eight ways.
 */
export function rimCell(blockAt: BlockLookup, cell: Cell, health: number): boolean {
  const feet = { x: cell.x + 0.5, y: cell.y, z: cell.z + 0.5 };
  return WAYS.some((way) => pushCarriesOver(blockAt, feet, way, health));
}

/** 29f (pure): whether the group holds a pursuer that strikes at hand (not a shooter) within FLEE_RIM_NEAR. */
export function rimPursuer(group: ReadonlyArray<{ distance: number; kind: string }>): boolean {
  return group.some((e) => e.kind !== "projectile" && e.distance <= FLEE_RIM_NEAR);
}

/**
 * 29f (pure): the refuge off the rim. `first`, the pick as before; `pickWith(passed)`, the same pick with the cells "x,y,z" of
 * `passed` ruled out too; `rim`, rimCell's reading. While the pick is a rim cell, the next one (FLEE_RIM_TRIES at most); the
 * first that is not is the refuge. None such (no pick left, or all tried on the rim): `first`, as before. `passed`: the rim
 * cells passed over (empty when `first` stands).
 */
export function offTheRimPick<T extends Cell>(first: T | null, pickWith: (passed: ReadonlySet<string>) => T | null, rim: (c: Cell) => boolean, tries = FLEE_RIM_TRIES): { refuge: T | null; passed: T[] } {
  if (!first || !rim(first)) return { refuge: first, passed: [] };
  const passed: T[] = [first];
  const keys = new Set<string>([`${first.x},${first.y},${first.z}`]);
  for (let i = 0; i < tries; i++) {
    const next = pickWith(keys);
    if (!next) break;
    if (!rim(next)) return { refuge: next, passed };
    passed.push(next);
    keys.add(`${next.x},${next.y},${next.z}`);
  }
  return { refuge: first, passed: [] };
}
