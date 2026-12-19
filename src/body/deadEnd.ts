// Round 13u, the death of z13a-s1 (2026-11-29, the line df303ec1, server 1, 121.3 min, the Nether, "slain by Wither Skeleton"
// at (462, 53, -3718), docs/phases/13u.md): a golden helmet, iron chestplate, leggings and boots, a shield, an iron sword, 7
// blaze rods. On a fortress bridge (three wide between one-high rims, open air either side) three wither skeletons came at the
// bot from the north; the group's flight ran south, the one way away from them, into the bridge's south stub: 20 blocks to where
// lava runs over its deck, its west rim one wide beside the lava, ending in rock. There the walk slowed (the rim, the lava
// guard), the three came up and struck three times with the shield down (each blow the wither again), and the next leg ran back
// north through them (35 in 8.0 s, timed out); 20 to 9.4 in the flight, the lone one left killed the bot after it. The drill on
// the place (witherBridge13u.itest.ts) went the same way: in at a sprint (5.4 a second against their 3.6), the stub's end at
// 6 s, they 7 behind, at the bot by 8 s, the flight back through them; 2 of 4 dead in 60 s, the others at 3.3 and 4.8.
//
// The owner's rules: the flight first, through the mobs if need be; walls only where the terrain leaves no way out. A stub
// that ends in lava with them at its mouth is such a place: the only way on runs through them, back into the rest of the
// bridge, itself closed (its ends open air). So the flight runs to the stub's far end and the walls go up there (the flight's
// own walls where the terrain leaves no way out: reflexes.ts fleeGroup's, the hold in them, 11m's window at the feet). A
// wither skeleton strikes only at hand, and a two-high wall keeps it off; where a rim's top beside the walls is a floor one
// over the feet it climbs onto them and down into the cell (the drill: in 4 of 4 reps), so there the roof goes over the head
// too (13q's block on a wall's top in a jump, then the roof against it).
// The dead end is read from the group: the cells the bot reaches before any of them (each cell nearer the bot than every one
// of them, a Voronoi split), closed all round (the search ends inside them) and fewer than the pocket's 300. In open ground or
// a corridor with a way on the bot's side the split is never closed.
//
// Round 14j (docs/phases/14j.md), two more deaths of the kind on the line df303ec1 (server 6, 2026-11-29), both on open
// fortresses where 13u's read is not made (it is made once, at the flight's first pick, and only where the bot's whole side is
// closed). z13v-s6 (129.9 min, "slain by Wither Skeleton" at (348, 64, -265)): at a crossing of two bridges, the three west of
// the bot, the flight's first pick (the cell safest soonest, pickRefuge) lay in the crossing's east arm, a dead end ending in
// nether bricks (160 cells on the far side of the bot's spot), while the bridge south led on; the legs ran to the arm's end,
// the three followed, two blows there, the way back through them and on north into the bridge's north arm (230 cells, broken
// off at z -287), the wither on every 2 s: dead. So in the flight from wither skeletons a refuge in a dead end ahead is passed
// over while one with a way on is among the candidates (deadEndAhead: the cells beyond a spot on the way to the refuge, the
// way the group follows, closed all round and fewer than the pocket's 300; reflexes.ts fleeGroup, pickRefuge's `deadEnd`).
// z13n-s6 (108.8 min, at (443, 77, -2039)): on the east one of three bridges, its one way to the rest the crossing's west
// part; the flight's later legs ran into the crossing's east stub and the covered corridor beyond it, both dead ends. And at
// the flight's start the bot stood between them, the nearest south-east (7.3), one north (8.5): 13u's split reads that as "a
// dead end of 37 cells behind the bot" (closed by them on two sides, not by the terrain: the bridge led on past the one to the
// south), the walls at once (not in the run: the blaze in sight kept the read off; in the drill, among four or five at hand,
// blows while they went up and once the bot knocked off the bridge). A dead end has one mouth, the group at it (mouthsOf: the
// ways out of the bot's side where the split cut them, in one place); two or more, the bot is between them, the flight as before.
//
// Round 14o (docs/phases/14o.md), z14e-s5 (snap-d64ef2a1, server 5, 152.5 min, "slain by Wither Skeleton" at (1334, 66, 511)):
// at the north end of a fortress corridor, its stair and a pocket behind the bot, three wither skeletons in front; the group
// read that began the flight named them alone ("3 wither_skeleton (nearest 3.1); weight 3 of 3": it counts a shooter only in
// sight), but the flight's own group is every dangerous mob within its 14 by distance, and a skeleton the bot had heard below
// in the corridor it came from (out of sight, -18.6 s: 6 blocks away) made it "not wither skeletons only": 13u's read and
// 14j's were not made. The flight ran through the three (seven blows, the shield down, 20 to 0). On the run's world copy the
// three alone read as 13u's dead end behind the bot (73 cells: its own stair and a pocket beside it, one mouth, the three at
// it). On the server (witherFlight14o.itest.ts, the copy laid, the skeleton where the run heard it) the flights went to its far
// end where the walls close, (1338, 66, 492), 7.8 from them (14k's pillar wants 8), the walls up, the three killed one by one
// after; the line's ran through them. So those reads are made on the flight's group less the walking shooters that do not see
// the bot (deadEndGroup), as the group read counts them; a skeleton in sight keeps them off as before (13u: no walls with a
// shooter seeing the bot), and a blaze counts as before.
import type { CellLookup } from "./walls";
import { witherThreeKnobs } from "./witherThree";

/**
 * 13u's switches (the server test's arms): `walls`, the dead end read in the flight from wither skeletons, its far end the
 * refuge and the walls there; `roof`, the roof over the walls where a rim beside them lets them climb in (climbFloorBeside).
 * The drill (4 reps an arm, 60 s): the line 4 of 4 dead; the walls without the roof 4 of 4 alive, lowest 11.9 to 18.1; with
 * it 4 of 4 alive, lowest 17.3 to 20 (docs/phases/13u.md section 4).
 */
export const deadEndKnobs = { walls: true, roof: true };

/**
 * 14j's switches (the server test's arms, witherArms14j.itest.ts): `refuge`, in the group's flight from wither skeletons a
 * refuge in a dead end ahead passed over while one with a way on is there (deadEndAhead); `mouths`, 13u's dead end behind the
 * bot read only with one mouth, the group at it (mouthsOf), not where the bot stands between them.
 */
export const deadEndAheadKnobs = { refuge: true, mouths: true };

/**
 * 14o's switch (the server test's arm, witherFlight14o.itest.ts): `out`, a walking shooter of the flight's group that does not
 * see the bot is none of the group 13u's and 14j's reads are made on (deadEndGroup). Off: the line.
 */
export const unseenShooterKnobs = { out: true };

/**
 * 14o: the group 13u's dead end and 14j's dead end ahead are read on (pure): the flight's `group` less the walking shooters
 * (`walkingShooter`, caution.ts WALKING_SHOOTERS) that do not see the bot (`sees`: the group read's sight, a ray from its eyes),
 * with the knob on; the whole group with it off.
 */
export function deadEndGroup<T extends { name: string }>(group: readonly T[], walkingShooter: (name: string) => boolean, sees: (e: T) => boolean): T[] {
  if (!unseenShooterKnobs.out) return [...group];
  return group.filter((e) => !walkingShooter(e.name) || sees(e));
}

/** 14j: at most this many refuges read for a dead end ahead in one pick (each up to three splits of up to the pocket's cells); past them one is taken unread. */
export const DEAD_END_AHEAD_READS = 6;

/** The kinds the dead end's walls are for: those that strike only at hand and follow a flight (z13a-s1's). */
export const DEAD_END_KINDS: ReadonlySet<string> = new Set(["wither_skeleton"]);

export interface Spot {
  x: number;
  y: number;
  z: number;
}

/** reflexes.ts reachableCells' shape (passed in: that module imports this one). */
export type Reach = (lookup: CellLookup, feet: Spot, maxNodes?: number, maxRadius?: number) => Array<Spot & { steps: number; hot?: boolean }> & { enclosed: boolean };

export interface DeadEnd {
  /** The cells on the bot's side of the group. */
  cells: number;
  /** Where the walls go up: of the cells where they can (`cellOk`), not by lava or a drop (badEndCell), the farthest from them. */
  end: Spot & { steps: number; clear: number };
  why: string;
}

/** The cells a mob blocks for the split: a solid stand-in (no cell under it is walked to). */
const BLOCKED = { name: "barrier", boundingBox: "block" };

const AROUND: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const SIDES: ReadonlyArray<readonly [number, number]> = AROUND.slice(0, 4);
const LAVA = /^(lava|fire|soul_fire)$/;

/**
 * Whether `cell` is no place for the walls (pure): lava or fire in a cell round it at the feet's height or under them (the
 * owner's word on lava in a flight or a fight: kept away from; a blow with a wall cell still open pushes the bot into it), or
 * a drop of more than 3 beside it (a rim's top over the open air, z13a-s1's west rim).
 */
export function badEndCell(lookup: CellLookup, cell: Spot): string | null {
  for (const [dx, dz] of AROUND) {
    const x = cell.x + dx;
    const z = cell.z + dz;
    for (const y of [cell.y, cell.y - 1]) if (LAVA.test(lookup(x, y, z)?.name ?? "")) return `${lookup(x, y, z)!.name} beside it at (${x}, ${y}, ${z})`;
    if (Math.abs(dx) + Math.abs(dz) !== 1) continue;
    let floor = false;
    for (let y = cell.y; y >= cell.y - 4 && !floor; y--) floor = lookup(x, y, z)?.boundingBox === "block";
    if (!floor) return `a drop beside it at (${x}, ${cell.y}, ${z})`;
  }
  return null;
}

/**
 * The dead end the bot's side of `group` is (pure): `here` the bot's position, `feet` its cell; null when the cells it
 * reaches before any of them are not closed all round, or `pocket` or more, or none of them takes the walls (`cellOk`).
 */
export function deadEndBehind(lookup: CellLookup, here: Spot, feet: Spot, group: ReadonlyArray<Spot>, reach: Reach, cellOk: (cell: Spot) => boolean, pocket = 300): DeadEnd | null {
  if (group.length === 0) return null;
  const nearer = (x: number, z: number): boolean => {
    const cx = x + 0.5;
    const cz = z + 0.5;
    const toBot = Math.hypot(cx - here.x, cz - here.z);
    return group.every((m) => Math.hypot(cx - m.x, cz - m.z) > toBot);
  };
  const inSide = (x: number, z: number): boolean => (x === feet.x && z === feet.z) || nearer(x, z);
  const side: CellLookup = (x, y, z) => (inSide(x, z) ? lookup(x, y, z) : BLOCKED);
  const cells = reach(side, feet, pocket + 50);
  if (!cells.enclosed || cells.length >= pocket) return null;
  // 14j (z13n-s6): closed by them on two sides (the bot between them), not by the terrain: no dead end.
  if (deadEndAheadKnobs.mouths && mouthsOf(lookup, cells, inSide) > 1) return null;
  let best: (Spot & { steps: number; clear: number }) | null = null;
  for (const c of cells) {
    if (c.hot) continue;
    const clear = Math.min(...group.map((m) => Math.hypot(c.x + 0.5 - m.x, c.z + 0.5 - m.z)));
    if (best && (clear < best.clear || (clear === best.clear && c.steps >= best.steps))) continue;
    if (badEndCell(lookup, c) || !cellOk(c)) continue;
    best = { x: c.x, y: c.y, z: c.z, steps: c.steps, clear: Math.round(clear * 10) / 10 };
  }
  if (!best) return null;
  return { cells: cells.length, end: best, why: `a dead end of ${cells.length} cells behind the bot, the ${group.length === 1 ? "one" : group.length} between it and the way on` };
}

/** A cell the bot could stand in (the flight's search's rule, short): a floor not lava under it, the feet and the head free. */
function standable(lookup: CellLookup, x: number, y: number, z: number): boolean {
  const floor = lookup(x, y - 1, z);
  const free = (b: { name: string; boundingBox: string } | null | undefined): boolean => !!b && b.boundingBox === "empty" && !LAVA.test(b.name);
  return !!floor && floor.boundingBox === "block" && floor.name !== "lava" && free(lookup(x, y, z)) && free(lookup(x, y + 1, z));
}

/**
 * 14j: the mouths of a side of the split (pure): the places where a way out of `cells` (a step up of one, level, or down to
 * three, beside one of them) runs into a column the split stood in for (`inSide` false), those within two of each other one
 * place. One: the group at the mouth of a dead end; two or more: the bot between them.
 */
export function mouthsOf(lookup: CellLookup, cells: ReadonlyArray<Spot>, inSide: (x: number, z: number) => boolean): number {
  const out: Spot[] = [];
  const seen = new Set<string>();
  for (const c of cells) {
    for (const [dx, dz] of SIDES) {
      const x = c.x + dx;
      const z = c.z + dz;
      if (inSide(x, z)) continue;
      for (let y = c.y + 1; y >= c.y - 3; y--) {
        if (!standable(lookup, x, y, z)) continue;
        const key = `${x},${y},${z}`;
        if (!seen.has(key)) {
          seen.add(key);
          out.push({ x, y, z });
        }
        break;
      }
    }
  }
  // The places: those within two across (and three up or down) of each other joined.
  const place = new Array<number>(out.length).fill(-1);
  let places = 0;
  for (let i = 0; i < out.length; i++) {
    if (place[i] >= 0) continue;
    place[i] = places;
    const queue = [i];
    while (queue.length > 0) {
      const a = out[queue.pop()!];
      for (let j = 0; j < out.length; j++) {
        if (place[j] >= 0) continue;
        const b = out[j];
        if (Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z)) <= 2 && Math.abs(a.y - b.y) <= 3) {
          place[j] = places;
          queue.push(j);
        }
      }
    }
    places += 1;
  }
  return places;
}

/** 14j: where on the way from the bot's spot to a refuge its dead end is split off (deadEndAhead): there, halfway, three quarters. */
const AHEAD_SPLITS = [0, 0.5, 0.75];

/**
 * 14j: the dead end a refuge lies in (pure): the cells nearer `refuge` than `from` (the bot's spot now: the group follows the
 * bot's way, so it comes from there), or than a spot further on the way to it (AHEAD_SPLITS: where an arm off the way begins;
 * z13n-s6's crossing, the bot on the bridge 9 short of it: a stub's split from the bot's spot runs on through the crossing to
 * the bridge south of it), closed all round and fewer than `pocket`; those cells, else null (a way on).
 */
export function deadEndAhead(lookup: CellLookup, refuge: Spot, from: { x: number; z: number }, reach: Reach, pocket = 300): Spot[] | null {
  const cx = refuge.x + 0.5;
  const cz = refuge.z + 0.5;
  for (const k of AHEAD_SPLITS) {
    const p = { x: from.x + (cx - from.x) * k, z: from.z + (cz - from.z) * k };
    const side: CellLookup = (x, y, z) => ((x === refuge.x && z === refuge.z) || Math.hypot(x + 0.5 - cx, z + 0.5 - cz) < Math.hypot(x + 0.5 - p.x, z + 0.5 - p.z) ? lookup(x, y, z) : BLOCKED);
    const cells = reach(side, refuge, pocket + 50);
    if (cells.enclosed && cells.length < pocket) return cells;
  }
  return null;
}

/** 14j: what one pick's reader passed over (the flight's event, the drill's notes). */
export interface PassedOver {
  /** The refuges read as in a dead end, with its cells. */
  dead: Array<Spot & { cells: number }>;
  reads: number;
}

/**
 * 14j: one pick's read of the dead ends ahead from `from` (pickRefuge's `deadEnd`): true for a refuge in one. The cells of a
 * dead end found are its answer for every refuge among them; past DEAD_END_AHEAD_READS reads a refuge is taken unread.
 */
export function deadEndAheadReader(lookup: CellLookup, from: { x: number; z: number }, reach: Reach, pocket = 300): ((c: Spot) => boolean) & { passed: PassedOver } {
  const dead = new Set<string>();
  const open = new Set<string>();
  const passed: PassedOver = { dead: [], reads: 0 };
  const read = (c: Spot): boolean => {
    const key = `${c.x},${c.y},${c.z}`;
    if (dead.has(key)) return true;
    if (open.has(key) || passed.reads >= DEAD_END_AHEAD_READS) return false;
    passed.reads += 1;
    const cells = deadEndAhead(lookup, c, from, reach, pocket);
    if (!cells) {
      open.add(key);
      return false;
    }
    for (const d of cells) dead.add(`${d.x},${d.y},${d.z}`);
    dead.add(key);
    passed.dead.push({ x: c.x, y: c.y, z: c.z, cells: cells.length });
    return true;
  };
  return Object.assign(read, { passed });
}

/**
 * Where a mob climbs into the walls round `feet` (pure): a floor one over the feet (solid at the feet's height, two open over
 * it) beyond a side's wall cell or beside it (a rim's top along a bridge): from there a wither skeleton's jump puts it on a
 * two-high wall's top, and down into the cell. Its words, else null.
 */
export function climbFloorBeside(lookup: CellLookup, feet: Spot): string | null {
  const open = (x: number, y: number, z: number): boolean => lookup(x, y, z)?.boundingBox === "empty";
  for (const [dx, dz] of SIDES) {
    for (const k of [-1, 0, 1]) {
      const x = feet.x + 2 * dx + k * dz;
      const z = feet.z + 2 * dz + k * dx;
      if (lookup(x, feet.y, z)?.boundingBox === "block" && open(x, feet.y + 1, z) && open(x, feet.y + 2, z)) return `a floor one over the feet at (${x}, ${feet.y + 1}, ${z}), beside the walls`;
    }
  }
  // 14u (witherThree.ts `roof`, z14g-s1): a floor two over the feet there (a head wall's top level with it): from there a wither
  // skeleton walks over the head wall into the cell over the head and drops onto the bot (the run's blows from over the head, at
  // 67.2 to 67.8 over the feet's 66, then down past it through the side over a drop): the roof against it too.
  if (witherThreeKnobs.roof) {
    for (const [dx, dz] of SIDES) {
      for (const k of [-1, 0, 1]) {
        const x = feet.x + 2 * dx + k * dz;
        const z = feet.z + 2 * dz + k * dx;
        if (lookup(x, feet.y + 1, z)?.boundingBox === "block" && open(x, feet.y + 2, z) && open(x, feet.y + 3, z)) return `a floor two over the feet at (${x}, ${feet.y + 2}, ${z}), beside the walls`;
      }
    }
  }
  return null;
}
