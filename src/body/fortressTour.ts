// Round 14f (docs/phases/14f.md): the fortress walked from inside, corridor by corridor, for its spawner. The owner,
// 2026-11-29, watching z13q-s7 (line df303ec1, server 7): "he has been searching for the spawner in the fortress for ages
// ... he keeps running in circles for minutes, always back and forth, builds some towers or other, back again, forward again
// ... once he has entered the fortress he simply has to walk every corridor from inside, quite strictly (and not all the time
// on the roof where he is running around right now), and simply search all the nodes of the fortress, remember where he has
// already been and then not go there any more", and later the same day: "don't visit strands already visited again, except
// to get somewhere else ... when a corridor is blocked with lava or the like, just build past it".
// The case: z13q-s7 was on the fortress's walkways at 152.1 min and called mc.findSpawner from 150.6 min; its first
// spawner came into sight at 186.4 min, 36 minutes on. The pie chart's leads were right (at 160.9 min "at the lead
// (here)" 15 under the spawner (-2261, 77, -2066), at 178.7 min 19 under the one at (-2293, 71, -2116)); the search
// looked from the lead's column at levels 6 and 10 up and down, gave the lead up, followed the next, came back: 223
// lines of "toward the ground the readings leave" and "at the lead", the walks over the castle's roofs at y 72 to 77
// (its corridors at 67 under them), towers onto the walkways it stood on already. The spawner at 77 is the throne of a
// bridge at 74 in the netherrack, reached from the castle's corridor at 74 by its stairs from 67; the one at 71 is the
// throne of the west bridge, behind 16 cells of lava flowing on the east-west crossing.
// So here, once the bot stands on the fortress: the fortress's floor as the bot sees it (the cells over its floor
// blocks with room for the body, the ones whose tops the eyes saw), a graph of the steps between them, every cell the
// bot passed within VISIT_RADIUS remembered as walked, and the walk to the nearest cell not walked yet by the way along
// the floors (stickily: the part being walked is walked to its end), leg by leg through the corridors. A roof (a cell
// with a corridor's or a room's floor under it) and a bridge's wall top are no goal and cost more on the way. A part the
// floors do not lead to (behind lava on a crossing, up a stair not seen yet, over a gap) is gone to by the body's own
// walk, which digs, builds and bridges by its rules (the lava bridge's verdict, the lava guard; lava over a lane's floor it
// builds past a level over it: lavaLane14f.itest.ts); one not reached is left for the others and tried again later, twice at
// most. Nothing
// walked is a goal again; the way to an unwalked part may pass over it. By a brick of the fortress seen with no floor of it
// known by it, the floor nearest it is a goal too (the castle's corridors behind their walls: z13q-s7's castle joins its
// bridges by no floor). Where nothing is left, the search goes on as before (spawnerSearch.ts).
// The knobs (tourKnobs): `on` (off: the line's search), `order` ("nearest" or "depth": the strand being walked first),
// `infer` (the floors by the bricks seen), `noTowers` (no tower in the tour's walks), `shotsOnly` (while the tour walks, and
// between its calls, the shield goes up for a shot in flight at the bot or a bow drawn, not for a blaze's burst due: z13q-s7
// at 172.1 to 173.8 min stood at (-2267, 69, -2122), its walk stuck, the guard beside it raising the shield to every burst
// due of the blaze 11 to 13 off, the rim watch's ranges 32 and 40).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { FORTRESS_FLOOR_BLOCK, onFortressFloor } from "./fortressAccess";

export type TourOrder = "nearest" | "depth";

export const tourKnobs = {
  /** The tour in mc.findSpawner once the bot stands on the fortress (false: the line's search alone). */
  on: true,
  /** "nearest": the unwalked cell nearest by the way along the floors; "depth": the strand being walked to its end first. */
  order: "nearest" as TourOrder,
  /** While the tour walks (and TOUR_RECENT_MS after): the shield for a shot in flight or a bow drawn only, no blaze's burst due. */
  shotsOnly: true,
  /** By a brick seen with no floor known by it, the floor nearest it a goal too (inferNear): the parts seen only from outside. */
  infer: true,
  /** No tower in the tour's walks (spawnerSearch.ts tourWalk): a part only a tower gets to is left to the search after it. */
  noTowers: true,
  /**
   * The pie chart's ground first: a goal's cost the more steps (this many a block) the further it lies from the ground the
   * readings leave (0: off). Every goal stays a goal; the order only (fortressAccess10b's z9x foot start: the tour walked the
   * castle's lower floors, 1,552 cells, for 5 minutes before the lanes at 67 where the readings pointed and the line found the
   * throne in 30 to 48 s).
   */
  toward: 0.5
};

type Lookup = (p: Vec3) => { name: string; boundingBox: string } | null;

/** A cell of the fortress's floor: the feet's cell over a floor block of it, with its flags. */
export interface TourCell {
  x: number;
  y: number;
  z: number;
  /** A corridor's or a room's floor ROOF_UNDER_MIN to ROOF_UNDER_MAX under it: its roof, no goal. */
  roof: boolean;
  /** A bridge's or a room's wall top: a floor one lower beside it, nothing to stand on at the other side. */
  rim: boolean;
  /** Not seen itself: the floor by a brick of the fortress seen (a wall's corridor, a deck's lane: inferNear). */
  inferred?: boolean;
}

export interface TourFail {
  t: number;
  n: number;
}

export interface Tour {
  cells: Map<string, TourCell>;
  /** The cells walked (passed within VISIT_RADIUS). */
  visited: Set<string>;
  /** Goals the walk did not reach (the cells round them too), when and how often. */
  failed: Map<string, TourFail>;
  /** Leg ends not reached (the cells round them): no way along the floors through them for RETRY_MS (when). */
  blocked: Map<string, number>;
  /** The goal being walked to (its key), kept while it is still a goal and about as near as the best (STICK). */
  target: string | null;
  /** Legs walked along the floors, walks to parts they do not lead to. */
  legs: number;
  reaches: number;
  /** When the tour last found nothing left to walk (0 while parts are left). */
  doneAt: number;
  /** The bins (INFER_BIN) of bricks seen already looked by for a floor (inferNear). */
  inferredBins: Set<string>;
  /** When the search last went from a pocket of the floor onto the walkways (spawnerSearch.ts), 0 never. */
  pocketAt: number;
}

export function newTour(): Tour {
  return { cells: new Map(), visited: new Set(), failed: new Map(), blocked: new Map(), target: null, legs: 0, reaches: 0, doneAt: 0, inferredBins: new Set(), pocketAt: 0 };
}

export const cellKey = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/**
 * A cell passed within this side to side is walked (a corridor's 3 wide walked down its middle), from VISIT_DOWN under the feet
 * to VISIT_UP over them: a stair's step up is not (its next step is seen only from on it, the eyes over its top).
 */
export const VISIT_RADIUS = 3;
export const VISIT_DOWN = 2;
export const VISIT_UP = 0;
/** A floor this far under a cell (its feet to theirs) makes the cell a roof: a corridor's 5, a room's 6 to 8. */
export const ROOF_UNDER_MIN = 4;
export const ROOF_UNDER_MAX = 9;
/** ... when that floor is a corridor's or a room's: a straight run of this many floor cells through it (a bridge's arch under its deck is 5 across and curved along). */
export const ROOF_FLOOR_RUN = 6;
/** The goal kept while its way is at most this much longer than the best one's. */
export const STICK = 10;
/** A leg along the floors: at most this many steps, as long as the way stays about straight (STRAIGHT of the steps). */
export const LEG_STEPS = 16;
const STRAIGHT = 0.75;
/** A goal not reached: tried again after RETRY_MS once the other parts are walked, MAX_FAILS times at most; the cells within FAIL_NEAR of it with it. */
export const RETRY_MS = 120_000;
export const MAX_FAILS = 2;
export const FAIL_NEAR = 2;
/** Steps cost (doubled to integers): a step 2, up a step 1 more, onto a roof or a wall top 6. */
const STEP = 2;
const UP = 1;
const OFF_WAY = 6;

function open(lookup: Lookup, x: number, y: number, z: number): boolean {
  const b = lookup(new Vec3(x, y, z));
  return !!b && b.boundingBox === "empty" && !/lava|water|fire|portal/.test(b.name);
}

/** The straight run of floor cells (onFortressFloor) at y through (x, z) along x or along z, the longer, up to `cap`. */
export function floorRun(lookup: Lookup, x: number, y: number, z: number, cap = ROOF_FLOOR_RUN): number {
  let best = 0;
  for (const [ax, az] of [
    [1, 0],
    [0, 1]
  ]) {
    let n = 1;
    for (const s of [1, -1]) {
      for (let k = 1; n < cap && k < cap; k++) {
        if (!onFortressFloor(lookup, x + ax * s * k, y, z + az * s * k)) break;
        n++;
      }
    }
    best = Math.max(best, n);
    if (best >= cap) break;
  }
  return best;
}

/** A ceiling of the fortress's own over the head: one of its blocks 2 to CEILING_OVER over the feet (an upper floor's, no roof). */
export const CEILING_OVER = 6;
const FORTRESS_BLOCK = /nether_brick/;


/**
 * A roof (pure on the lookup): no ceiling of the fortress's own over the head (CEILING_OVER), and a corridor's or a room's floor
 * (a run of ROOF_FLOOR_RUN) ROOF_UNDER_MIN to ROOF_UNDER_MAX under the feet or under a cell beside them (the castle's top
 * over a wall between two corridors).
 */
export function roofCell(lookup: Lookup, x: number, y: number, z: number): boolean {
  for (let dy = 2; dy <= CEILING_OVER; dy++) {
    const b = lookup(new Vec3(x, y + dy, z));
    if (b && FORTRESS_BLOCK.test(b.name)) return false;
  }
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dy = ROOF_UNDER_MIN; dy <= ROOF_UNDER_MAX; dy++) {
        if (onFortressFloor(lookup, x + dx, y - dy, z + dz) && floorRun(lookup, x + dx, y - dy, z + dz) >= ROOF_FLOOR_RUN) return true;
      }
    }
  }
  return false;
}

/** Whether anything to stand on is at (x, y - 1 .. y + 1, z). */
function anyFloor(lookup: Lookup, x: number, y: number, z: number): boolean {
  return onFortressFloor(lookup, x, y - 1, z) || onFortressFloor(lookup, x, y, z) || onFortressFloor(lookup, x, y + 1, z) || standable(lookup, x, y, z);
}

function standable(lookup: Lookup, x: number, y: number, z: number): boolean {
  const floor = lookup(new Vec3(x, y - 1, z));
  return !!floor && floor.boundingBox === "block" && open(lookup, x, y, z) && open(lookup, x, y + 1, z);
}

/** A wall top (pure on the lookup): beside it a floor one lower, at the other side nothing to stand on (the drop off a bridge). */
export function rimCell(lookup: Lookup, x: number, y: number, z: number): boolean {
  for (const [dx, dz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ]) {
    if (!onFortressFloor(lookup, x + dx, y - 1, z + dz)) continue;
    if (!anyFloor(lookup, x - dx, y, z - dz)) return true;
  }
  return false;
}

/** A cell into the tour (the feet at y), its flags read once; false when it is no floor cell or known already. */
export function noteFloor(tour: Tour, lookup: Lookup, x: number, y: number, z: number): boolean {
  const k = cellKey(x, y, z);
  if (tour.cells.has(k) || !onFortressFloor(lookup, x, y, z)) return false;
  tour.cells.set(k, { x, y, z, roof: roofCell(lookup, x, y, z), rim: rimCell(lookup, x, y, z) });
  return true;
}

/** Bricks seen are looked by for a floor once per bin of this many blocks each way. */
export const INFER_BIN = 4;
/** ... within this side to side of the brick, from INFER_DOWN under it to INFER_UP over it (a wall's corridor floor, a deck's lane). */
export const INFER_NEAR = 4;
const INFER_DOWN = 5;
const INFER_UP = 2;

/**
 * A brick of the fortress seen with no floor of it known by it (no cell within INFER_NEAR): the floor cell nearest it (the
 * corridor behind a wall, the lane over a deck seen from under it), read as the walk reads the place (fortressAccess.ts
 * ontoFortress's ends, 10b: a few bricks seen mean walkways by them), into the tour as inferred. Once per INFER_BIN bin.
 * True when one came in.
 */
export function inferNear(tour: Tour, lookup: Lookup, b: { x: number; y: number; z: number }): boolean {
  const bin = `${Math.floor(b.x / INFER_BIN)},${Math.floor(b.y / INFER_BIN)},${Math.floor(b.z / INFER_BIN)}`;
  if (tour.inferredBins.has(bin)) return false;
  tour.inferredBins.add(bin);
  let best: { x: number; y: number; z: number; d: number } | null = null;
  for (let dx = -INFER_NEAR; dx <= INFER_NEAR; dx++) {
    for (let dz = -INFER_NEAR; dz <= INFER_NEAR; dz++) {
      for (let dy = -INFER_DOWN; dy <= INFER_UP; dy++) {
        const x = b.x + dx;
        const y = b.y + dy;
        const z = b.z + dz;
        if (tour.cells.has(cellKey(x, y, z))) return false;
        const d = Math.abs(dx) + Math.abs(dz) + Math.abs(dy);
        if (best && d >= best.d) continue;
        if (onFortressFloor(lookup, x, y, z)) best = { x, y, z, d };
      }
    }
  }
  if (!best || !noteFloor(tour, lookup, best.x, best.y, best.z)) return false;
  tour.cells.get(cellKey(best.x, best.y, best.z))!.inferred = true;
  return true;
}

/**
 * The fortress's blocks among the blocks seen (their names): the floor blocks whose tops the eyes are above, their cells into
 * the tour; with `infer`, by every one seen with no floor known by it, the floor nearest it (inferNear). Returns how many came in.
 */
export function noteSeen(tour: Tour, lookup: Lookup, seen: Iterable<{ x: number; y: number; z: number; name: string }>, eyeY: number, infer = tourKnobs.infer): number {
  let n = 0;
  const bricks: Array<{ x: number; y: number; z: number }> = [];
  for (const b of seen) {
    if (infer && FORTRESS_BLOCK.test(b.name)) bricks.push(b);
    if (eyeY <= b.y + 1 || !FORTRESS_FLOOR_BLOCK.test(b.name)) continue;
    if (noteFloor(tour, lookup, b.x, b.y + 1, b.z)) n++;
  }
  for (const b of bricks) if (inferNear(tour, lookup, b)) n++;
  return n;
}

/** The cells within VISIT_RADIUS of the feet walked; returns how many were new. */
export function markVisited(tour: Tour, feet: Vec3Like): number {
  const fx = Math.floor(feet.x);
  const fy = Math.floor(feet.y + 0.2);
  const fz = Math.floor(feet.z);
  let n = 0;
  for (let dx = -VISIT_RADIUS; dx <= VISIT_RADIUS; dx++) {
    for (let dz = -VISIT_RADIUS; dz <= VISIT_RADIUS; dz++) {
      if (dx * dx + dz * dz > VISIT_RADIUS * VISIT_RADIUS + 1) continue;
      for (let dy = -VISIT_DOWN; dy <= VISIT_UP; dy++) {
        const k = cellKey(fx + dx, fy + dy, fz + dz);
        if (tour.cells.has(k) && !tour.visited.has(k)) {
          tour.visited.add(k);
          n++;
        }
      }
    }
  }
  return n;
}

/** Whether a cell is a goal: not walked, no roof, no wall top, not failed (MAX_FAILS, or once within RETRY_MS unless `retry`). */
function isGoal(tour: Tour, k: string, c: TourCell, now: number, retry: boolean): boolean {
  if (tour.visited.has(k) || c.roof || c.rim) return false;
  const f = tour.failed.get(k);
  if (!f) return true;
  if (f.n >= MAX_FAILS) return false;
  return retry || now - f.t >= RETRY_MS;
}

/** The goals left: cells not walked that may be walked to (pure). */
export function goalsLeft(tour: Tour, now = Date.now()): number {
  let n = 0;
  for (const [k, c] of tour.cells) if (isGoal(tour, k, c, now, false)) n++;
  return n;
}

/** The tour's floor known, walked and left, for the result line. */
export function tourSummary(tour: Tour, now = Date.now()): { cells: number; walked: number; left: number; roofs: number } {
  let cells = 0;
  let walked = 0;
  let roofs = 0;
  for (const [k, c] of tour.cells) {
    if (c.roof || c.rim) {
      if (c.roof) roofs++;
      continue;
    }
    cells++;
    if (tour.visited.has(k)) walked++;
  }
  return { cells, walked, left: goalsLeft(tour, now), roofs };
}

const NEIGHBOURS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
];

/** The known cell the feet stand on or nearest them (within 2 side to side, 2 up or down), or null. */
export function startCell(tour: Tour, feet: Vec3Like): TourCell | null {
  const fx = Math.floor(feet.x);
  const fy = Math.floor(feet.y + 0.2);
  const fz = Math.floor(feet.z);
  let best: TourCell | null = null;
  let bestD = Infinity;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      for (let dy = -2; dy <= 2; dy++) {
        const c = tour.cells.get(cellKey(fx + dx, fy + dy, fz + dz));
        if (!c) continue;
        const d = Math.abs(dx) + Math.abs(dz) + Math.abs(dy) * 2;
        if (d < bestD) {
          best = c;
          bestD = d;
        }
      }
    }
  }
  return best;
}

/** The ways along the known floor from a cell: the cost (doubled) to every cell it leads to, and each one's way back (pure). */
export function waysFrom(tour: Tour, start: TourCell, now = Date.now()): { cost: Map<string, number>; prev: Map<string, string> } {
  const cost = new Map<string, number>();
  const prev = new Map<string, string>();
  // A queue in buckets of cost (the costs are small integers).
  const buckets: string[][] = [];
  const startKey = cellKey(start.x, start.y, start.z);
  cost.set(startKey, 0);
  buckets[0] = [startKey];
  for (let d = 0; d < buckets.length; d++) {
    const bucket = buckets[d];
    if (!bucket) continue;
    for (let i = 0; i < bucket.length; i++) {
      const k = bucket[i];
      if (cost.get(k) !== d) continue;
      const c = tour.cells.get(k)!;
      for (const [dx, dz] of NEIGHBOURS) {
        // Up one, level, or down to three.
        for (let dy = 1; dy >= -3; dy--) {
          const nk = cellKey(c.x + dx, c.y + dy, c.z + dz);
          const n = tour.cells.get(nk);
          if (!n) continue;
          const blocked = tour.blocked.get(nk);
          if (blocked !== undefined && now - blocked < RETRY_MS) break;
          const step = d + (n.roof || n.rim ? OFF_WAY : STEP) + (dy > 0 ? UP : 0);
          const was = cost.get(nk);
          if (was !== undefined && was <= step) break;
          cost.set(nk, step);
          prev.set(nk, k);
          (buckets[step] ??= []).push(nk);
          break;
        }
      }
    }
  }
  return { cost, prev };
}

export interface TourPlan {
  target: TourCell;
  /** The way along the floors from the start cell to the target, the start first; null when the floors do not lead there. */
  path: TourCell[] | null;
  /** Its cost in steps (the straight distance when there is no way). */
  steps: number;
  left: number;
  /** The floors do not lead to the target: the path leads to the cell of them from which it is reached across. */
  across?: boolean;
}

/** The unwalked strand of a goal: the goals joined to it by steps (pure). */
function strandOf(tour: Tour, from: string, goal: (k: string) => boolean): Set<string> {
  const out = new Set<string>([from]);
  const queue = [from];
  while (queue.length) {
    const k = queue.pop()!;
    const c = tour.cells.get(k)!;
    for (const [dx, dz] of NEIGHBOURS) {
      for (let dy = -1; dy <= 1; dy++) {
        const nk = cellKey(c.x + dx, c.y + dy, c.z + dz);
        if (out.has(nk) || !tour.cells.has(nk) || !goal(nk)) continue;
        out.add(nk);
        queue.push(nk);
      }
    }
  }
  return out;
}

/**
 * The next goal (pure): from the cell under the feet, the goals the floors lead to by cost (the nearest; "depth": those in
 * the strand of the goal walked to so far first), the goal walked to so far kept while it is about as near (STICK); with
 * none the floors lead to, the one nearest by the way along them to a cell of them and across from there (up or down
 * counted twice, the way across REACH_WEIGHT times); with none left but failed ones not tried MAX_FAILS times, those. Null
 * when nothing is left.
 */
export function planTour(tour: Tour, feet: Vec3Like, now = Date.now(), order: TourOrder = tourKnobs.order, toward: { x: number; z: number } | null = null): TourPlan | null {
  // The pie chart's ground (`toward`, spawnerSearch.ts): a goal's cost the more the further it lies from it, in steps.
  const pull = (c: TourCell): number => (toward ? Math.max(0, Math.hypot(c.x + 0.5 - toward.x, c.z + 0.5 - toward.z) - TOWARD_NEAR) * tourKnobs.toward : 0);
  for (const retry of [false, true]) {
    const goal = (k: string): boolean => isGoal(tour, k, tour.cells.get(k)!, now, retry);
    const left = [...tour.cells.keys()].filter(goal);
    if (left.length === 0) continue;
    const start = startCell(tour, feet);
    const ways = start ? waysFrom(tour, start, now) : null;
    const reachable = ways ? left.filter((k) => ways.cost.has(k)) : [];
    if (reachable.length > 0 && ways && start) {
      let pool = reachable;
      // "depth": the strand of goals at the goal walked to so far (it, or those within 2 of it once it is walked).
      const last = order === "depth" && tour.target ? tour.cells.get(tour.target) : undefined;
      if (last) {
        const strand = new Set<string>();
        for (let dx = -2; dx <= 2; dx++) {
          for (let dz = -2; dz <= 2; dz++) {
            for (let dy = -2; dy <= 2; dy++) {
              const k = cellKey(last.x + dx, last.y + dy, last.z + dz);
              if (!strand.has(k) && tour.cells.has(k) && goal(k)) for (const s of strandOf(tour, k, goal)) strand.add(s);
            }
          }
        }
        const inStrand = reachable.filter((k) => strand.has(k));
        if (inStrand.length) pool = inStrand;
      }
      let best = pool[0];
      const weigh = (k: string): number => ways.cost.get(k)! + pull(tour.cells.get(k)!) * STEP;
      for (const k of pool) if (weigh(k) < weigh(best)) best = k;
      if (tour.target && tour.target !== best && goal(tour.target) && ways.cost.has(tour.target) && weigh(tour.target) <= weigh(best) + STICK * STEP) best = tour.target;
      const path: TourCell[] = [];
      for (let k: string | undefined = best; k !== undefined; k = ways.prev.get(k)) path.unshift(tour.cells.get(k)!);
      return { target: tour.cells.get(best)!, path, steps: Math.round(ways.cost.get(best)! / STEP), left: left.length };
    }
    // None the floors lead to: the one nearest by the floors' way to the floor cell nearest it and from there in a straight
    // line (REACH_WEIGHT times: a dig, a tower or a bridge is slower than a walk), of the REACH_GOALS nearest in a straight
    // line; a leg along the floors to that cell first, the way across from it.
    const straight = (a: Vec3Like, c: TourCell): number => Math.hypot(c.x + 0.5 - a.x, c.z + 0.5 - a.z) + Math.abs(c.y - a.y) * 2;
    const goals = left
      .map((k) => tour.cells.get(k)!)
      .map((c) => ({ c, d: straight(feet, c) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, REACH_GOALS);
    let best: { c: TourCell; via: string | null; cost: number } | null = null;
    for (const g of goals) {
      const pulled = pull(g.c);
      if (!best || g.d * REACH_WEIGHT + pulled < best.cost) best = { c: g.c, via: null, cost: g.d * REACH_WEIGHT + pulled };
      if (!ways) continue;
      for (const [rk, rc] of ways.cost) {
        const r = tour.cells.get(rk)!;
        const cost = rc / STEP + straight({ x: r.x + 0.5, y: r.y, z: r.z + 0.5 }, g.c) * REACH_WEIGHT + pulled;
        if (cost < best.cost) best = { c: g.c, via: rk, cost };
      }
    }
    if (!best) return null;
    let path: TourCell[] | null = null;
    if (best.via && ways) {
      path = [];
      for (let k: string | undefined = best.via; k !== undefined; k = ways.prev.get(k)) path.unshift(tour.cells.get(k)!);
      // At it already (within 2 steps): the way across from here.
      if (path.length <= 3) path = null;
    }
    return { target: best.c, path, steps: Math.round(best.cost), left: left.length, ...(path ? { across: true } : {}) };
  }
  return null;
}

/** 14f: the pie chart's ground pulls no goal within this of it (side to side). */
export const TOWARD_NEAR = 8;

/** 14f: a part the floors do not lead to: the reach across weighed this many times its straight length against the walk to its start. */
export const REACH_WEIGHT = 3;
/** ... of the goals this near in a straight line. */
const REACH_GOALS = 200;

/** The leg's end on a way: the furthest cell of it within LEG_STEPS whose straight distance from the start is STRAIGHT of its steps or more (pure). */
export function legEnd(path: readonly TourCell[]): { cell: TourCell; steps: number } {
  const from = path[0];
  let end = Math.min(1, path.length - 1);
  for (let i = 1; i < path.length && i <= LEG_STEPS; i++) {
    const c = path[i];
    const d = Math.hypot(c.x - from.x, c.z - from.z, c.y - from.y);
    if (d >= STRAIGHT * i) end = i;
  }
  return { cell: path[end], steps: end };
}

/**
 * A leg that reaches its goal, on along the goals beyond it: the cells on in the way's last direction (a step up or down each
 * at most) while they are known goals, up to LEG_STEPS in all (pure): a corridor walked in long legs, not stop and go.
 */
export function extendLeg(tour: Tour, path: readonly TourCell[], leg: { cell: TourCell; steps: number }): { cell: TourCell; steps: number } {
  if (path.length < 2 || leg.steps !== path.length - 1) return leg;
  const a = path[path.length - 2];
  const b = path[path.length - 1];
  const dx = Math.sign(b.x - a.x);
  const dz = Math.sign(b.z - a.z);
  if (Math.abs(dx) + Math.abs(dz) !== 1) return leg;
  let cur = b;
  let steps = leg.steps;
  while (steps < LEG_STEPS) {
    let next: TourCell | undefined;
    for (const dy of [0, 1, -1]) {
      next = tour.cells.get(cellKey(cur.x + dx, cur.y + dy, cur.z + dz));
      if (next) break;
    }
    if (!next || next.roof || next.rim || tour.visited.has(cellKey(next.x, next.y, next.z)) || tour.failed.has(cellKey(next.x, next.y, next.z))) break;
    cur = next;
    steps++;
  }
  return { cell: cur, steps };
}

/**
 * A goal not reached: it and the cells within FAIL_NEAR of it (side to side, 2 up or down) failed once more; `block`, a leg's
 * end: no way along the floors through them either for RETRY_MS.
 */
export function failGoal(tour: Tour, at: Vec3Like, now = Date.now(), block = false): void {
  const x0 = Math.floor(at.x);
  const y0 = Math.floor(at.y);
  const z0 = Math.floor(at.z);
  for (let dx = -FAIL_NEAR; dx <= FAIL_NEAR; dx++) {
    for (let dz = -FAIL_NEAR; dz <= FAIL_NEAR; dz++) {
      for (let dy = -2; dy <= 2; dy++) {
        const k = cellKey(x0 + dx, y0 + dy, z0 + dz);
        if (!tour.cells.has(k)) continue;
        const f = tour.failed.get(k);
        tour.failed.set(k, { t: now, n: (f?.n ?? 0) + 1 });
        if (block) tour.blocked.set(k, now);
      }
    }
  }
  if (tour.target && tour.failed.has(tour.target)) tour.target = null;
}

/** 14f: while the tour walks (shotsOnly): the shield's trigger without a blaze's burst due. Set by the search. */
const touring = new WeakMap<Bot, number>();
/** Between the tour's calls (the model's turn) the same, this long after its last walk. */
export const TOUR_RECENT_MS = 20_000;

export function setTouring(bot: Bot, on: boolean): void {
  if (on) touring.set(bot, Number.POSITIVE_INFINITY);
  else if (touring.has(bot)) touring.set(bot, Date.now());
}

/** Whether a tour walk has the body now (for the drill's count of the search's own towers). */
export function touringNow(bot: Bot): boolean {
  return touring.get(bot) === Number.POSITIVE_INFINITY;
}

/** Whether the shield's burst-due trigger is off for the tour now (tourKnobs.shotsOnly; walking, or within TOUR_RECENT_MS of it). */
export function tourShotsOnly(bot: Bot, now = Date.now()): boolean {
  if (!tourKnobs.shotsOnly) return false;
  const since = touring.get(bot);
  if (since === undefined) return false;
  return since === Number.POSITIVE_INFINITY || now - since <= TOUR_RECENT_MS;
}
