// 5z: out of lava the way a player gets out, and "out" only when it is out of it.
//
// Before, escape_lava looked for a cell with a floor within 6 (one or two up, as if two up could be
// reached from any lava) and, finding none, pressed forward, jump and sprint the way the bot faced,
// then said "done" at the top of the jump, out of the lava for a moment. Two deaths on 2026-11-19:
// r1 (R025, 717 to 730 s) in its own one-wide shaft at y -56, lava running in at the feet from
// the east: ten "done"s, each at y -54.9 and back in, 20 to 0 health in 7 s with 299 blocks carried;
// n4 (rev5v R070, 816 to 821 s) in a basalt delta's pool one deep: six "done"s pressed against
// a wall two high east (its top the "footing" two up, out of reach from a pool one deep), health 18
// to 0, a footing one up two cells west.
//
// Now the ways, nearest first, each tried once at a spot (a way that failed there is not tried
// again for a while, so the next pass does something else):
// - lavaedge1b, a body on a dry floor that only reaches into lava beside it (its own cell's middle clear by the server's
//   rule): a step aside to that middle first, no jump (the owner's word of 2026-12-13: "he should simply take a step to
//   the side and not throw a pearl right away"); the pearl after it when the step does not get out;
// - 10x, an ender pearl carried: the pearl first, at once (the owner's word, 2026-11-26: "just always throw a pearl at
//   once, that is the safest"), to the nearest landing it reaches (lavaPearl.ts), also under the pearls an End run keeps;
//   with none in reach the ways below;
// - a step: a footing in the ring beside the bot, one up at most (two in lava over the feet);
// - a pillar: pressed against a wall (the lift out of a liquid at a wall), the bot rises over the
//   cell of its feet, places a carried block into the lava there (lava is replaceable) and lands on
//   it, again while the new cells are not out of the lava (three at most, the climb rule);
// - 12s: out to a dry cell within 3, one up at most, the lava's run not reaching it, before any wait for the lava to
//   run dry (outFirst);
// - a step dug into the wall at the head's level, when the lava comes from above (a pillar would
//   climb into it) and a tool digs the wall quickly;
// - the inflow walled off (blocks into the lava cells over and beside the head), then out as the
//   lava under it runs dry (12s: the wait ends at the next hurt);
// - a walk (a swim) to a footing further off, within 6, then to a shore within 16;
// - last, a press away from where the lava comes in.
//
// 17g (docs/phases/17g.md), the owner's word of 2026-12-02: out of lava always the shortest way to the edge and out there; an edge
// level with the lava is walked out over, at one that is not the body builds itself up against its wall (in the jump a block placed
// under itself against the wall); only where neither works (no wall at the edge, an edge it cannot get up) another way. z17c-s3
// (f6d87da5, 125.4 min, the Nether): a magma cube's blows pushed the bot off a basalt ledge one over a lava sea's top into the sea;
// escape_lava's first round was a wall with no face in sight (the sea's lava all round the head, nothing to place against: 0.6 s in
// which the body sank a block and drifted west), then the walk to the nearest footing level with the lava, 3.5 across through the
// sea at 0.7 a second: dead 0.4 short of it. Now (lavaExitKnobs): no wall in still lava (a source at the feet runs dry under no
// wall) nor one none of whose cells has a block to place against; the edge way (edgeSpot: a swim to the nearest lava cell at the
// lava's top beside a wall that rises over it, and the block under the body there in the lift's jump) before a walk that is
// further; at a lip over the lava (the ledge) its wall made first, a block under the lip; from deep in a column of lava the
// pillar's one block at the top; and the climb rule's ground in the lava no lower than its top.
//
// 23a (z23c, snap-bb0c2db4, 164.1 min, the Nether at (2, 31, 177); docs/phases/23a.md): fallen into a pit of the lava sea at 18
// health, the edge way chose the nearest edge, (1, 31, 177) against netherrack, and the swim ended where the line lets it, 0.35
// off the spot's middle on the side it came from (x 1.8): the box, 0.6 wide, reached 0.1 into the column east of the spot, under
// a cobblestone of the bot's own at (2, 33, 177). Its underside held the head at 33, the feet at 31.2; the lift never came over
// the cell ("the jump did not lift it over the cell (rose to 0.20 over its floor)"), dead in the lava. Now the swim ends in the
// spot's column only with the box under open room at the stand's and the head's height (edgeHeadRoom), steered on to the
// middle otherwise (edgeRoomKnobs.headRoom, ENDER23A_ARMS=line: the line).
//
// 24b3 (docs/phases/24b3.md; 24b's drill of z24c's bridge, snap-0fa94fb2, its line rep 5 before the lid): thrown off a lava bridge
// into the lava sea, the body sank to (-72, 27, 195), 4 under the lava's top. The edge way chose the edge at (-72, 31, 192), a block
// under the lip at (-72, 31, 191), twice; its underside was 5.2 and then 5.4 from the eyes, beyond the 4.5 a player reaches (the
// lip's branch lets the jump go and the body sinks as it swims), and the bot died at the foot of it. Now (lipReachKnobs.reach) a lip
// whose underside the eyes do not come within that reach of on the lip's way (lipReach: the swim to the spot's middle at the lava's
// pace, the eyes sinking as they do with the jump let go, for LIP_MS) is no edge to choose; edgeSpot takes the next, and with none the
// next way of 17g's order.
import type { Bot } from "mineflayer";
import { AIM_ALLOWANCE_MS } from "./aim";
import type { Block } from "prismarine-block";
import type { Vec3Like } from "../core/worldState";
import type { Item } from "prismarine-item";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { guarded, sleep, waitFor, type ActionContext } from "./context";
import { equipUnlocked } from "./items";
import { chooseFood, eat } from "./food";
import { runGoal, stopNavigation } from "./nav";
import { PILLAR_BLOCKS } from "./pillar";
import { climbTop, mayStandAt } from "./climbRule";
import { reactionGround } from "./reacting";
import { boxInLava, boxWater, dryCell, isLava, isSolid, lavaInflow, lavaRunLeft, lavaTopsOf, lavaTouchCell, lavaWillReach, SIDES, waterPullsIntoLava, type CellInfo, type Lookup, type WaterPull } from "./lavaFlow";
import { aimPearl, pearlAimKnobs, PEARL_DAMAGE, QUICK_REACH } from "./lavaPearl";
import { PEARLS_KEPT } from "./pearlsKept";
import { BLOCK_INTERACTION_RANGE, faceSight, eyesOf } from "./vanilla";
import { pocketKnobs } from "./portalPocket";

const BURNING = new Set(["fire", "soul_fire"]);
/** A way that failed at a spot is not tried there again for this long. */
const REMEMBER_MS = 20_000;
/** A dig of the step's cells at most this long each (deepslate with an iron pickaxe: 0.75 s). */
const STEP_DIG_MS = 1500;
/** The ring a step reaches, and how far a walk and a shore are looked for. */
const STEP_RING = 1;
const WALK_RING = 6;
const SHORE_RING = 16;
/** 11e: the nearest shores whose ways are looked at for one clear of lava (walkOutOver). */
const SHORE_LOOKED = 64;
/** 12s: the ring a dry cell is gone out to before the wall's wait (outFirst), and how far up it may be. */
const OUT_FIRST_RING = 3;
const OUT_FIRST_UP = 1;
/** How long the wall's wait for the lava under the bot to run dry lasts at most (12s: while the health holds). */
const WALL_DRY_MS = 3500;

/**
 * 17g (docs/phases/17g.md): the round's switches, each on by default; a server test measures the line (off) against the fix (on) on
 * the same server.
 * - stillWall: no wall way in still lava (a source at the feet: walled off, nothing under the bot runs dry) nor one none of whose
 *   cells has a block beside it to place against (z17c-s3: "no face in sight" at four cells of the lava sea, a round of 0.6 s in
 *   which the body sank a block and drifted west);
 * - edge: the edge way (edgeSpot, edgeOut): a swim to the nearest lava cell at the lava's top beside a wall that rises over it, and
 *   there a block placed under the body against the wall in the lift's jump; first where the box meets that wall sooner than any
 *   footing level with the lava (touchAcross, EDGE_EXTRA), else after the walks;
 * - lip: at an edge that overhangs the lava (a block one over its top, lava under it: no wall at the lava's top) the edge way's
 *   wall made first, a block into the lava under the lip against its underside (z17c-s3's ledge: 1.2 from where the body planned
 *   its first way, the walk's footing 2.9);
 * - surface: the climb rule's ground in the lava no lower than the stand just over the lava's top (under a lava sea's top the
 *   ground the rule found was the sea's floor, 5 down at z17c-s3: no block out of it let, a pillar of one included);
 * - topPillar: a pillar from deep in a column of lava (its cells lava from the feet to the lava's top) one block at the top, the
 *   lift carrying the body up the wall to it, where the line placed one a level and waited for the landing on each (the server
 *   test's pool three deep: 2.4 s and 5 health for the line's three).
 */
export const lavaExitKnobs = { stillWall: true, edge: true, lip: true, surface: true, topPillar: true };
/** 23a (docs/phases/23a.md): the edge way's swim ends with the box under open room over the spot (edgeHeadRoom); false: the line. */
export const edgeRoomKnobs = { headRoom: true };
/**
 * 24b3 (docs/phases/24b3.md): `reach` on (the fix): a lip whose underside the eyes do not come within a player's reach of on the
 * lip's way (lipReach) is not chosen; off (the line): chosen by its place alone.
 */
export const lipReachKnobs = { reach: true };
/** 24b3: the body's pace across in the lava, steered (17g's z17c-s3: 3.5 across at 0.7 a second; 24b's line rep 5: 1.7 in 2.5 s). */
export const LAVA_SWIM = 0.7;
/** 24b3: how fast the body sinks in the lava with the jump let go (the game's: the speed halved a tick, 0.02 down: 0.04 a tick). */
export const LIP_SINK = 0.8;
const EYE = 1.62;

/**
 * 24b3 (docs/phases/24b3.md): the least distance from the eyes to the underside of the block over `lip` (its nearest point) while the
 * lip's branch of the edge way runs (edgeOut, LIP_MS): the body steered from `here` (its feet's place) straight to the middle of
 * `spot` at LAVA_SWIM a second, its eyes sinking at LIP_SINK a second (the jump let go) down to the lava's floor under it, read
 * every 0.05 s where the eyes are under the underside (the face turned to them). Infinity: never under it. Pure but for the lookup.
 */
export function lipReach(lookup: Lookup, here: Vec3Like, spot: Vec3, lip: Vec3, ms = LIP_MS): number {
  const underside = lip.y + 1;
  const mid = { x: spot.x + 0.5, z: spot.z + 0.5 };
  const across = Math.hypot(mid.x - here.x, mid.z - here.z);
  /** The highest the feet rest at in the column of (x, z): the top of the first solid block under them. */
  const floorAt = (x: number, z: number, feetY: number): number => {
    for (let y = Math.floor(feetY); y >= Math.floor(feetY) - 16; y--) if (isSolid(lookup(new Vec3(Math.floor(x), y, Math.floor(z))))) return y + 1;
    return -Infinity;
  };
  let best = Infinity;
  for (let i = 0; i * 50 <= ms; i++) {
    const t = (i * 50) / 1000;
    const s = Math.min(across, LAVA_SWIM * t);
    const x = across > 0 ? here.x + ((mid.x - here.x) * s) / across : here.x;
    const z = across > 0 ? here.z + ((mid.z - here.z) * s) / across : here.z;
    const sunk = here.y - LIP_SINK * t;
    const eye = Math.max(sunk, floorAt(x, z, here.y)) + EYE;
    if (eye >= underside - 1e-6) continue;
    const px = Math.max(lip.x, Math.min(lip.x + 1, x));
    const pz = Math.max(lip.z, Math.min(lip.z + 1, z));
    best = Math.min(best, Math.hypot(px - x, underside - eye, pz - z));
  }
  return best;
}

/** 17g (surface): the ground the climb rule counts the escape's building from: no lower than the stand just over the lava's top `top`. */
export function escapeGround(ground: number | null, top: number | null, on = lavaExitKnobs.surface): number | null {
  return on && ground !== null && top !== null ? Math.max(ground, top + 1) : ground;
}
/**
 * 17g: across from the body's middle `here` to where its box (0.6 wide) meets the column of `cell` (0 in it or touching it): where a
 * walk climbs out onto a footing level with the lava (the lift at its floor block), where the build-up presses into its wall.
 */
export function touchAcross(here: Vec3Like, cell: Vec3Like): number {
  const dx = Math.max(cell.x - 0.3 - here.x, 0, here.x - (cell.x + 1.3));
  const dz = Math.max(cell.z - 0.3 - here.z, 0, here.z - (cell.z + 1.3));
  return Math.hypot(dx, dz);
}
/** 17g: what the build-up costs over a walk's step out, as across (a jump's block, about 0.4 s against the step up). */
const EDGE_EXTRA = 0.3;
/** 17g (lip): and the block under a lip before it (the body let sink till the lip's underside is in sight, about 0.6 s). */
const LIP_EXTRA = 0.5;

const open = (b: CellInfo | null | undefined): boolean => Boolean(b) && b!.boundingBox === "empty" && !isLava(b) && !BURNING.has(b!.name);

/** The bot is in lava now, by the server's rule (lavaFlow.boxInLava). */
export function inLavaNow(bot: Bot): boolean {
  if (!bot.entity) return false;
  return boxInLava((p) => bot.blockAt(p), bot.entity.position);
}

/** The cell of the feet in lava: the block the feet are in, a little over the floor counting as on it. */
export function lavaFeet(bot: Bot): Vec3 {
  const p = bot.entity.position;
  return new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
}

/**
 * How far over the cell of the feet a bot in lava gets: one with air over the feet (a jump with the
 * wall's lift), one more for each cell of lava over them (it swims up to the top first; r1 on the final
 * tree, R149, 4,523 s: in the Nether's lava sea, the feet two under its top, the shore three up was
 * not counted and a blind press came first).
 */
export function riseFromLava(lookup: Lookup, feet: Vec3): number {
  let rise = 1;
  while (rise < 4 && isLava(lookup(feet.offset(0, rise, 0)))) rise++;
  return rise;
}

export interface Footing {
  cell: Vec3;
  ring: number;
}

/**
 * Cells to stand in out of the lava (open there and over it, a solid floor that is not magma), the nearest ring first, from
 * one under the feet to `rise` over them. 11e: with `magma`, a magma floor counts too.
 */
export function footingsFromLava(lookup: Lookup, feet: Vec3, rise: number, maxRing: number, minRing = 1, magma = false): Footing[] {
  const out: Footing[] = [];
  for (let ring = minRing; ring <= maxRing; ring++) {
    const found: Footing[] = [];
    for (let dx = -ring; dx <= ring; dx++) {
      for (let dz = -ring; dz <= ring; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
        for (let dy = -1; dy <= rise; dy++) {
          const cell = feet.offset(dx, dy, dz);
          const below = lookup(cell.offset(0, -1, 0));
          if (open(lookup(cell)) && open(lookup(cell.offset(0, 1, 0))) && isSolid(below) && (magma || below?.name !== "magma_block")) found.push({ cell, ring });
        }
      }
    }
    const d = (f: Footing): number => Math.hypot(f.cell.x - feet.x, f.cell.z - feet.z) + Math.abs(f.cell.y - feet.y) * 0.1;
    out.push(...found.sort((a, b) => d(a) - d(b)));
  }
  return out;
}

export interface PillarPlan {
  /** Blocks to place, one a jump. */
  steps: number;
  /** The way pressed into a wall for the lift. */
  push: Vec3;
}

/**
 * A pillar out of the lava from `feet`: room over the head for each step, a wall beside the feet's
 * cell of each step to press against (the lift), a face to place against (the floor, else that wall),
 * and the cells it ends in dry (no lava in them, beside or over them). Null when none gets out within
 * `maxSteps`.
 */
export function pillarPlan(lookup: Lookup, feet: Vec3, maxSteps: number): PillarPlan | null {
  let push: Vec3 | null = null;
  for (let k = 0; k < maxSteps; k++) {
    const at = feet.offset(0, k, 0);
    if (isSolid(lookup(at.offset(0, 2, 0)))) return null;
    // Against a wall at the feet, best one at the head too (it does not climb onto it and away).
    const walls = SIDES.filter((s) => isSolid(lookup(at.plus(s)))).sort((a, b) => Number(isSolid(lookup(at.plus(b).offset(0, 1, 0)))) - Number(isSolid(lookup(at.plus(a).offset(0, 1, 0)))));
    if (walls.length === 0) return null;
    if (k === 0) push = walls[0];
    else if (!walls.some((w) => w.equals(push!))) push = walls[0];
    const top = at.offset(0, 1, 0);
    if (dryCell(lookup, top) && dryCell(lookup, top.offset(0, 1, 0))) return { steps: k + 1, push: push! };
  }
  return null;
}

export interface StepDig {
  /** The way into the wall. */
  dir: Vec3;
  /** The cells to dig, the lower first (some may be open already). */
  dig: Vec3[];
  ms: number;
}

/**
 * A step into the wall at the head's level: beside the feet a solid block to stand on, over it two
 * cells dug (or open) with no lava beside them but the bot's own column's (which falls, not runs to
 * the sides), room over the head to rise. `digMs` says how long a block takes (Infinity: not at all).
 */
export function stepDigPlan(lookup: Lookup, feet: Vec3, digMs: (b: CellInfo, p: Vec3) => number): StepDig | null {
  if (isSolid(lookup(feet.offset(0, 2, 0)))) return null;
  const own = new Set([feet, feet.offset(0, 1, 0), feet.offset(0, 2, 0)].map((c) => c.toString()));
  let best: StepDig | null = null;
  for (const s of SIDES) {
    const floor = lookup(feet.plus(s));
    if (!isSolid(floor) || floor?.name === "magma_block") continue;
    const cells = [feet.plus(s).offset(0, 1, 0), feet.plus(s).offset(0, 2, 0)];
    let ms = 0;
    const dig: Vec3[] = [];
    let ok = true;
    for (const c of cells) {
      const b = lookup(c);
      if (!b || isLava(b) || BURNING.has(b.name)) {
        ok = false;
        break;
      }
      const lavaBeside = [...SIDES, new Vec3(0, 1, 0)].some((d) => {
        const n = c.plus(d);
        return !own.has(n.toString()) && isLava(lookup(n));
      });
      if (lavaBeside) {
        ok = false;
        break;
      }
      if (b.boundingBox === "empty") continue;
      const t = digMs(b, c);
      if (!Number.isFinite(t) || t > STEP_DIG_MS) {
        ok = false;
        break;
      }
      ms += t;
      dig.push(c);
    }
    if (ok && (!best || ms < best.ms)) best = { dir: s, dig, ms };
  }
  return best;
}

/** 17g: whether the lava the body is in is still: a source in the feet's cell, else (none there) in the one under it. */
export function stillLava(lookup: Lookup, feet: Vec3): boolean {
  const b = isLava(lookup(feet)) ? lookup(feet) : lookup(feet.offset(0, -1, 0));
  if (!isLava(b)) return false;
  return Number((b?.getProperties?.() as { level?: number | string } | undefined)?.level ?? b?.metadata ?? 0) === 0;
}

/** 17g: the lava's top over the feet: the highest lava cell of the feet's column, from the feet's cell (else the one under it, the box at its top); null with none. */
export function lavaTopOver(lookup: Lookup, feet: Vec3): number | null {
  let y = isLava(lookup(feet)) ? feet.y : isLava(lookup(feet.offset(0, -1, 0))) ? feet.y - 1 : null;
  if (y === null) return null;
  for (let k = 0; k < 16 && isLava(lookup(new Vec3(feet.x, y + 1, feet.z))); k++) y++;
  return y;
}

/**
 * 17g: whether the body's box (0.6 wide) swims from `here` to `to` (their x and z) in the lava whose top is `top`, every column it
 * crosses one it gets through: open at the top and over it (the swim at the top, the jump held), or lava at the top and under it
 * (under a block at the head's level: the box fits under it at the feet's 0.8 under the top), or a block at the top with the two
 * over it open (a footing level with the lava: out there). A block deeper down is no stop (the lift out of a liquid at a wall carries
 * a body that meets it up its side while there is lava over it).
 */
export function swimClear(lookup: Lookup, here: Vec3Like, to: Vec3Like, top: number): boolean {
  const e = 0.001;
  const dx = to.x - here.x;
  const dz = to.z - here.z;
  const length = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(length / 0.1));
  const seen = new Set<string>();
  const solid = (x: number, y: number, z: number): boolean => isSolid(lookup(new Vec3(x, y, z)));
  for (let i = 0; i <= steps; i++) {
    const px = here.x + (dx * i) / steps;
    const pz = here.z + (dz * i) / steps;
    for (let x = Math.floor(px - 0.3 + e); x <= Math.floor(px + 0.3 - e); x++) {
      for (let z = Math.floor(pz - 0.3 + e); z <= Math.floor(pz + 0.3 - e); z++) {
        const k = `${x},${z}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const atTop = solid(x, top, z);
        const over = solid(x, top + 1, z);
        if (!atTop && !over) continue;
        if (!atTop && isLava(lookup(new Vec3(x, top - 1, z)))) continue;
        if (atTop && !over && !solid(x, top + 2, z)) continue;
        return false;
      }
    }
  }
  return true;
}

export interface EdgeSpot {
  /** The lava cell at the lava's top the block goes into (the body stands on it after, a cell over the lava). */
  spot: Vec3;
  /** The way into the wall from the spot (pressed into for the lift; the block placed against its face). */
  push: Vec3;
  ring: number;
  /** Across from the body's middle to the spot's. */
  length: number;
  /** 17g (lip): the lava cell under an overhang beside the spot a block goes into first (its wall), or null with a wall there. */
  lip: Vec3 | null;
  /** Across to where the box meets the wall (touchAcross), and LIP_EXTRA with a lip: the way's rank against the others. */
  reach: number;
  /** 24b3: with a lip, the least distance from the eyes to its underside on the lip's way (lipReach). */
  lipReach?: number;
}

/**
 * 17g: the nearest lava cell to build up out of at an edge (the owner's word, 2026-12-02: "at the edge, if need be built up there,
 * in the jump a block placed under itself against the wall"), within `maxRing` of the feet, from `minRing`: a cell of the lava's
 * top over the feet (lavaTopOver) with open cells over it (no lava, no fire, nothing solid: the stand and the head's room) dry of
 * lava beside them, and beside it at its level a solid block whose top is no footing (a wall that rises over the lava; at a footing
 * level with the lava the walk gets out), the wall that rises at the head too first; the swim there clear (swimClear). `standTop`:
 * the highest the climb rule lets the feet stand (null: no limit). The nearest across; null when there is none.
 */
export function edgeSpot(lookup: Lookup, feet: Vec3, here: Vec3Like, maxRing: number, standTop: number | null = null, minRing = 0, lips = lavaExitKnobs.lip): EdgeSpot | null {
  const top = lavaTopOver(lookup, feet);
  if (top === null || (standTop !== null && top + 1 > standTop)) return null;
  let best: EdgeSpot | null = null;
  for (let ring = minRing; ring <= maxRing; ring++) {
    if (best && ring - 2.5 > best.reach) break;
    for (let dx = -ring; dx <= ring; dx++) {
      for (let dz = -ring; dz <= ring; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
        const spot = new Vec3(feet.x + dx, top, feet.z + dz);
        if (!isLava(lookup(spot))) continue;
        const stand = spot.offset(0, 1, 0);
        if (!open(lookup(stand)) || !open(lookup(stand.offset(0, 1, 0))) || !dryCell(lookup, stand)) continue;
        // The walls that rise over the lava, the one that rises at the head too first; 17g (lip): else a lip beside the spot.
        const walls = SIDES.filter((s) => {
          const w = spot.plus(s);
          if (!isSolid(lookup(w))) return false;
          return !(open(lookup(w.offset(0, 1, 0))) && open(lookup(w.offset(0, 2, 0))));
        }).sort((a, b) => Number(isSolid(lookup(spot.plus(b).offset(0, 1, 0)))) - Number(isSolid(lookup(spot.plus(a).offset(0, 1, 0)))));
        const options: Array<{ push: Vec3; lip: Vec3 | null; reach: number; lipReach?: number }> = walls.map((w) => ({ push: w, lip: null, reach: touchAcross(here, spot.plus(w)) }));
        if (lips) {
          for (const d of SIDES) {
            const n = spot.plus(d);
            if (!isLava(lookup(n)) || !isSolid(lookup(n.offset(0, 1, 0)))) continue;
            // 24b3 (lipReachKnobs.reach): a lip whose underside the eyes do not come within a player's reach of on its way is none.
            const toLip = lipReach(lookup, here, spot, n);
            if (lipReachKnobs.reach && toLip > BLOCK_INTERACTION_RANGE) continue;
            options.push({ push: d, lip: n, reach: touchAcross(here, n) + LIP_EXTRA, lipReach: toLip });
          }
        }
        if (options.length === 0) continue;
        const pick = options.reduce((a, b) => (b.reach < a.reach - 1e-9 ? b : a));
        if (best && pick.reach >= best.reach) continue;
        const mid = { x: spot.x + 0.5, y: top, z: spot.z + 0.5 };
        if (!swimClear(lookup, here, mid, top)) continue;
        best = { spot, push: pick.push, ring, length: Math.hypot(mid.x - here.x, mid.z - here.z), lip: pick.lip, reach: pick.reach, ...(pick.lipReach !== undefined ? { lipReach: pick.lipReach } : {}) };
      }
    }
  }
  return best;
}

/**
 * 23a (z23c, docs/phases/23a.md): whether the body at `here` rises clear out of the lava to stand over the edge spot `spot`: no
 * solid cell at the stand's height or the head's (spot.y + 1, + 2) in any column its box (0.6 wide) is in. edgeSpot reads them
 * in the spot's column only; a box 0.35 off its middle reaches 0.05 or more into the next. Pure.
 */
export function edgeHeadRoom(lookup: Lookup, here: Vec3Like, spot: Vec3): boolean {
  for (const k of boxColumns(here)) {
    const [x, z] = k.split(",").map(Number);
    if (isSolid(lookup(new Vec3(x, spot.y + 1, z))) || isSolid(lookup(new Vec3(x, spot.y + 2, z)))) return false;
  }
  return true;
}

export type Way =
  | { kind: "aside"; target: Vec3 }
  | { kind: "step"; target: Vec3 }
  | { kind: "pillar"; plan: PillarPlan }
  | { kind: "dig"; plan: StepDig }
  | { kind: "wall"; cells: Vec3[]; /** 22c: the pocket's wall (the feet's too). */ pocket?: true }
  | { kind: "walk"; target: Vec3 }
  | { kind: "shore"; target: Vec3 }
  | { kind: "pearl" }
  | { kind: "edge"; plan: EdgeSpot }
  | { kind: "away"; dir: Vec3 | null };

export interface WayOptions {
  /** A block to pillar and wall off with is carried. */
  blocks: boolean;
  /** How many pillar steps the climb rule leaves. */
  maxPillar: number;
  /** How long a block takes to dig with the fastest tool carried (Infinity: not at all). */
  digMs: (b: CellInfo, p: Vec3) => number;
  /** For how far the lava runs (3 in the overworld, 7 in the Nether). Default the overworld. */
  dimension?: string;
  /** 10o2: ender pearls carried (a throw out when no other way gets out: no footing, no way up, no face to place on). */
  pearls?: number;
  /** 11e: where the body is (its middle; default the middle of `feet`), for the ways' straight lines (walkOutOver). */
  here?: Vec3Like;
  /** 17g: the highest the climb rule lets the feet stand (null or none: no limit), for the edge way's stand. */
  standTop?: number | null;
  /** lavaedge1b: the body's own cell, where a step aside to its middle gets it off the lava (asideCell), or none. */
  aside?: Vec3 | null;
}

/**
 * lavaedge1b (docs/phases/lavaedge1b.md; the owner's word of 2026-12-13 on lavaedge1's open point: "yes, he should simply take
 * a step to the side and not throw a pearl right away"). tobycm1 run 40's stand: the body on its dry floor, its box
 * 0.0004 into a lavafall's cell by a corner; since lavaedge1 escape_lava begins there, and 10x's pearl went first (5 hurt, a
 * pearl gone) where a step of a hundredth would do. A body on the ground whose own cell (lavaFeet's) has its middle clear of
 * lava by the server's rule, a block under that middle to stand on, and no lava running into the cell (lavaRunsIn) steps to that
 * middle first, before the pearl: its box is then 0.2 off every cell beside. The straight way there only moves the box away
 * from each side it reaches into, so it touches nothing on the way. Everything else as 10x has it. LAVA_ASIDE=off: none.
 */
export const lavaAsideKnobs = { step: (process.env.LAVA_ASIDE ?? "on").trim().toLowerCase() !== "off" };

/** lavaedge1b: the cell the body steps aside to the middle of (its own), or null (see lavaAsideKnobs). Pure. */
export function asideCell(lookup: Lookup, pos: Vec3Like, onGround: boolean, dimension: string): Vec3 | null {
  if (!lavaAsideKnobs.step || !onGround) return null;
  const cell = new Vec3(Math.floor(pos.x), Math.floor(pos.y + 0.2), Math.floor(pos.z));
  if (lavaTouchCell(lavaTopsOf(lookup, true), { x: cell.x + 0.5, y: pos.y, z: cell.z + 0.5 }, { server: true }) !== null) return null;
  const floor = lookup(new Vec3(cell.x, Math.floor(pos.y - 0.01), cell.z));
  if (!floor || floor.boundingBox !== "block" || isLava(floor)) return null;
  return lavaRunsIn(lookup, cell, dimension) ? null : cell;
}

/**
 * lavaedge1b: lava that runs into the body's own cell now: over its head, or beside its feet or its head on a floor with a run
 * left (in a world at rest such lava has run already; this is lava let in a moment ago). Not lavaWillReach's estimate, which
 * counts every lava within its run, a lavafall down a hole beside the cell too (run 40's), where nothing runs sideways. Pure.
 */
export function lavaRunsIn(lookup: Lookup, cell: Vec3, dimension: string): boolean {
  if (isLava(lookup(cell.offset(0, 2, 0)))) return true;
  for (const dy of [0, 1]) {
    for (const s of SIDES) {
      const n = cell.offset(s.x, dy, s.z);
      const b = lookup(n);
      if (b && isLava(b) && lavaRunLeft(b, dimension) >= 1 && isSolid(lookup(n.offset(0, -1, 0)))) return true;
    }
  }
  return false;
}

/** 11e: what a straight walk out of the lava goes over (walkOutOver). */
export type WayOver = "clear" | "magma" | "no";

/** 11e: the columns a body's box (0.6 wide) at `here` stands in, as "x,z". */
function boxColumns(here: Vec3Like): Set<string> {
  const out = new Set<string>();
  for (const x of [Math.floor(here.x - 0.3), Math.floor(here.x + 0.3 - 1e-6)]) for (const z of [Math.floor(here.z - 0.3), Math.floor(here.z + 0.3 - 1e-6)]) out.add(`${x},${z}`);
  return out;
}

/** 11e: the body's middle this near a column's edge only grazes it (the box is held by, or slides along, the next one). */
const GRAZE = 0.2;

/**
 * 11e: what the escape's straight walk (goToCell: steered at the cell's middle every tick) from `here` to `cell` goes over,
 * the body every 0.1 along the line, the columns the body stands in at the start left out (the lava it gets out of): "no"
 * with lava or fire in the box's way at the walk's level or the head's, or under the body's middle a floor that is lava,
 * fire or missing (a hole) or a block at the walk's level or the head's (a wall turns the walk along it), the middle more
 * than GRAZE inside that column; else "magma" with magma under the middle on the way or at the cell; else "clear".
 * z10t-s6 (2aefbe7, 193.7 min): out of a lava cell set into a basalt delta's floor, the walk to (-592, 52, -1924), the only
 * footing within 6 (ring 3), went over the magma beside the lava cell, slid along a two-high basalt block and over two
 * more lava cells: 3.5 s more in the lava, dead.
 */
export function walkOutOver(lookup: Lookup, here: Vec3Like, cell: Vec3): WayOver {
  const start = boxColumns(here);
  const to = { x: cell.x + 0.5, z: cell.z + 0.5 };
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - here.x, to.z - here.z) / 0.1));
  const hot = (b: CellInfo | null | undefined): boolean => isLava(b) || BURNING.has(b?.name ?? "");
  const boxSeen = new Set<string>();
  const middleSeen = new Set<string>();
  let magma = false;
  for (let i = 0; i <= steps; i++) {
    const px = here.x + ((to.x - here.x) * i) / steps;
    const pz = here.z + ((to.z - here.z) * i) / steps;
    // Lava or fire the box meets at the walk's level or the head's.
    for (const key of boxColumns({ x: px, y: 0, z: pz })) {
      if (start.has(key) || boxSeen.has(key)) continue;
      boxSeen.add(key);
      const [x, z] = key.split(",").map(Number);
      if (hot(lookup(new Vec3(x, cell.y, z))) || hot(lookup(new Vec3(x, cell.y + 1, z)))) return "no";
    }
    // The column under the body's middle, unless it only grazes it.
    const x = Math.floor(px);
    const z = Math.floor(pz);
    const key = `${x},${z}`;
    if (start.has(key) || middleSeen.has(key)) continue;
    if (Math.min(px - x, x + 1 - px, pz - z, z + 1 - pz) < GRAZE && !(x === cell.x && z === cell.z)) continue;
    middleSeen.add(key);
    for (const y of [cell.y, cell.y + 1]) {
      const b = lookup(new Vec3(x, y, z));
      if (!b || isSolid(b)) return "no";
    }
    const floor = lookup(new Vec3(x, cell.y - 1, z));
    if (!floor || hot(floor) || !isSolid(floor)) return "no";
    if (floor.name === "magma_block") magma = true;
  }
  return magma ? "magma" : "clear";
}

/**
 * 12s: the dry cell to get out to before any wait for the lava to run dry (the wall's): a footing within OUT_FIRST_RING and at
 * most OUT_FIRST_UP over the feet (a step or a jump), `fits` it (the lava's run does not reach it, no water's run carries the
 * body back in); the nearest whose straight way is clear of lava and magma (walkOutOver), else over magma, else the nearest
 * the box meets no block on the way to at the higher of the feet's level and its own (wallOnTheLine): a wade through the lava
 * on the floor with the step up at its end, which walkOutOver, reading a walk at the cell's own level, calls "no". Null when
 * there is none. z11m-s8 (60a725e, 134.5 min, the Nether on arrival, no pearl): a lava fall ran into the bot's cell beside its
 * portal; escape_lava walled off the fall's column beside the head and waited 3.7 s for the lava under the bot to run dry, 18
 * to 9 (the column, cut there, ran over the wall's top into the bot's own column), then walked at 8 and died on the way; a
 * dry ledge one up two north was in none of its ways (the walk after the wall was over the room's floor, 5 east).
 */
export function outFirst(lookup: Lookup, feet: Vec3, here: Vec3Like, fits: (f: Footing) => boolean, over: (f: Footing) => WayOver): Footing | null {
  const near = footingsFromLava(lookup, feet, OUT_FIRST_UP, OUT_FIRST_RING).filter(fits);
  return (
    near.find((f) => over(f) === "clear") ??
    near.find((f) => over(f) === "magma") ??
    near.find((f) => wallOnTheLine(lookup, here, f.cell.offset(0.5, 0, 0.5), Math.max(feet.y, f.cell.y)) === null) ??
    null
  );
}

/** The ways out of the lava from `feet`, in the order they are tried. */
export function planWays(lookup: Lookup, feet: Vec3, options: WayOptions): Way[] {
  const ways: Way[] = [];
  const rise = riseFromLava(lookup, feet);
  // A footing the lava's run will not reach (a source just let in on an open floor runs 3 cells: the
  // cell beside it is lava again 1.5 s later); one it reaches only when there is no other.
  const dimension = options.dimension ?? "overworld";
  const safe = (f: Footing): boolean => !lavaWillReach(lookup, f.cell, dimension);
  // 6z: a footing in water whose run carries a bot standing in it back into the lava (z1m-open-s7: five
  // steps out onto the run's last cell, each back in a second later). With blocks carried the step
  // onto it comes after the pillar (whose block goes into the lava under the feet) and the wall, and
  // the lava it would carry the bot into is covered once out (clearOfTheRun); without, it is a step
  // only when there is no other.
  const pulled = (f: Footing): boolean => waterPullsIntoLava(lookup, f.cell.offset(0.5, 0, 0.5)) !== null;
  // 11e: a step or a walk out only where its straight way goes over no lava, no hole and past no wall (walkOutOver), and over
  // no magma where such a way without it is; a way over magma next; one over lava (a lava lake's) only after those.
  const here = options.here ?? feet.offset(0.5, 0, 0.5);
  const overs = new Map<string, WayOver>();
  const over = (f: Footing): WayOver => {
    const k = f.cell.toString();
    let o = overs.get(k);
    if (o === undefined) overs.set(k, (o = walkOutOver(lookup, here, f.cell)));
    return o;
  };
  const near = footingsFromLava(lookup, feet, rise, STEP_RING);
  // The line's step (before 11e), and the one this takes first.
  const nearAny = near.find((f) => safe(f) && !pulled(f));
  const nearSafe = near.find((f) => safe(f) && !pulled(f) && over(f) === "clear");
  if (nearSafe) ways.push({ kind: "step", target: nearSafe.cell });
  const inflow = lavaInflow(lookup, feet);
  const fromAbove = inflow.some((i) => i.at === "above");
  const pillar = options.blocks && options.maxPillar > 0 ? pillarPlan(lookup, feet, options.maxPillar) : null;
  if (pillar) ways.push({ kind: "pillar", plan: pillar });
  // Walled off where the lava comes in over or beside the head (beside the feet a pillar is quicker):
  // falling lava cut off over the head runs dry under it in about a second (5z's server test: 1.5 s).
  // 12u: lava coming in beside the feet only, with no pillar (no room over the head to rise into) and the lava under the bot
  // flowing, not a source: walled off there, the run's end under the bot runs dry once cut from what feeds it. z11v-s6 (c2b03b4,
  // 83.6 min): in a tunnel two high at the end of the run of its own pour (level 6), rock at the head and round the feet, the only
  // ways a walk and a shore past the rock beside it (pressed into it for the reaction's 8 s, dead from 18); one block into the
  // cell east fed it.
  const feetFlowing = isLava(lookup(feet)) && Number((lookup(feet)?.getProperties?.() as { level?: number | string } | undefined)?.level ?? 0) > 0;
  const atHead = inflow.filter((i) => i.at !== "feet").map((i) => i.cell);
  // 22c (portalPocket.ts, pocketKnobs.wall): in a pocket of one cell under a roof (blocks carried, no pillar, a full block two
  // or three over the feet; every side of the feet a full block, lava or a cell the lava runs into; no step out) with the lava
  // under the bot flowing, the lava beside the feet walled off with that at the head, as 12u walls it with none at the head: a
  // pillar is not quicker there, there is none (z22c: in the portal's cell under the frame's top, the portal gone with the frame
  // block dug, the lava in front of its cells ran in beside the feet and the head; the line walled the cell at the head with a
  // face, and the lava under the bot, fed beside the feet and through the head's cell, never ran dry).
  const roofed = options.blocks && options.maxPillar > 0 && !pillar && [2, 3].some((dy) => isSolid(lookup(feet.offset(0, dy, 0))));
  const pocket =
    pocketKnobs.wall && feetFlowing && roofed && !nearSafe && SIDES.every((d) => isSolid(lookup(feet.plus(d))) || isLava(lookup(feet.plus(d))) || lavaWillReach(lookup, feet.plus(d), dimension));
  const lineWall = pocket ? inflow.map((i) => i.cell) : atHead.length > 0 || pillar || !feetFlowing ? atHead : inflow.map((i) => i.cell);
  // 17g: the lava the body is in still (a source in the feet's cell, else in the one under it with the box at its top).
  const still = stillLava(lookup, feet);
  // 17g (stillWall): no wall in still lava (a source at the feet runs dry under no wall), and only cells a block can be placed into
  // (a solid block beside, over or under them to click: z17c-s3's four cells in the lava sea had none).
  // 22c: the pocket's wall from the bottom up, a cell with no face of its own kept when a cell walled before it gives one (z22c:
  // the lava at the head's height in front of the bot over the lava beside the feet, which feeds the head's cell).
  const faces = [...SIDES, new Vec3(0, 1, 0), new Vec3(0, -1, 0)];
  const faced = (cells: Vec3[]): Vec3[] => {
    const kept: Vec3[] = [];
    for (const c of [...cells].sort((a, b) => a.y - b.y)) if (faces.some((d) => isSolid(lookup(c.plus(d))) || kept.some((k) => k.equals(c.plus(d))))) kept.push(c);
    return kept;
  };
  const wall = !lavaExitKnobs.stillWall ? lineWall : still ? [] : pocket ? faced(lineWall) : lineWall.filter((c) => faces.some((d) => isSolid(lookup(c.plus(d)))));
  const walls = options.blocks && wall.length > 0;
  // 12s: the wall and its wait for the lava under the bot to run dry only after a way out to a dry cell within 3 (one up at
  // most: outFirst), whose target is not tried again further down the list; with no wall to come the order as before. 17g: where the
  // line's wall was to come (its cells before stillWall's filter), outFirst as in 12s.
  const first = options.blocks && lineWall.length > 0 ? outFirst(lookup, feet, here, (f) => safe(f) && !pulled(f), over) : null;
  const firstWay: { kind: "step" | "walk"; target: Vec3 } | null = first && !(nearSafe && first.cell.equals(nearSafe.cell)) ? { kind: first.ring <= STEP_RING ? "step" : "walk", target: first.cell } : null;
  if (firstWay) ways.push(firstWay);
  const far = footingsFromLava(lookup, feet, rise, WALK_RING, STEP_RING + 1);
  const shore = footingsFromLava(lookup, feet, rise, SHORE_RING, WALK_RING + 1);
  // 17g (edge): the shortest way to the edge: in still lava (a pool, a sea; in running lava the ways of 5z, 12s and 12u as they
  // were) a wall spot within 16 to build up at (edgeSpot) first when the box meets its wall sooner than any footing level with the
  // lava a step, a walk or a shore would go to (touchAcross, EDGE_EXTRA), else after the walks (within 6) or after the shore; not
  // first where a step or a pillar here is, and with a pillar here none in the feet's own column.
  const edge = lavaExitKnobs.edge && options.blocks && still ? edgeSpot(lookup, feet, here, SHORE_RING, options.standTop ?? null, pillar ? 1 : 0) : null;
  const level = [...near, ...far, ...shore].filter((f) => safe(f) && !pulled(f)).reduce((m, f) => Math.min(m, touchAcross(here, f.cell)), Infinity);
  const edgeFirst = edge !== null && !nearSafe && !pillar && edge.reach + EDGE_EXTRA < level;
  if (edge && edgeFirst) ways.push({ kind: "edge", plan: edge });
  if (walls) ways.push(pocket ? { kind: "wall", cells: wall, pocket: true } : { kind: "wall", cells: wall });
  // A step dug into the wall: with lava over the head after the wall, as the climb onto it in a column
  // of lava lifts the bot past the step (the lift at a wall goes on while it is in the lava).
  const dig = stepDigPlan(lookup, feet, options.digMs);
  if (dig && fromAbove) ways.push({ kind: "dig", plan: dig });
  const nearPulled = !nearAny && options.blocks ? near.find((f) => safe(f) && pulled(f)) : undefined;
  if (nearPulled) ways.push({ kind: "step", target: nearPulled.cell });
  const farClear = far.find((f) => safe(f) && !pulled(f) && over(f) === "clear");
  if (farClear) ways.push({ kind: "walk", target: farClear.cell });
  else {
    // 11e: no way out clear of lava and magma within the walk's ring: one over magma, a magma floor a footing too (z10t-s6:
    // the magma beside the lava cell, the only way out on foot not over lava; from it the higher floor is a step up).
    const hot = nearSafe ? undefined : footingsFromLava(lookup, feet, rise, WALK_RING, STEP_RING, true).find((f) => safe(f) && !pulled(f) && over(f) === "magma");
    if (hot) ways.push({ kind: hot.ring <= STEP_RING ? "step" : "walk", target: hot.cell });
    // Then the ways as before 11e (over lava or past a wall: a lava lake's, all of whose ways are over its lava).
    if (nearAny && nearAny !== nearSafe) ways.push({ kind: "step", target: nearAny.cell });
    const farSafe = far.find((f) => safe(f) && !pulled(f));
    if (farSafe) ways.push({ kind: "walk", target: farSafe.cell });
    else if (near[0] && !nearPulled) ways.push({ kind: "step", target: near[0].cell });
    else if (far[0]) ways.push({ kind: "walk", target: far[0].cell });
  }
  if (edge && !edgeFirst && edge.ring <= WALK_RING) ways.push({ kind: "edge", plan: edge });
  if (dig && !fromAbove) ways.push({ kind: "dig", plan: dig });
  // 11e: a shore whose way is clear first, then over magma, then the nearest as before.
  const looked = shore.slice(0, SHORE_LOOKED);
  const shoreTo = looked.find((f) => over(f) === "clear") ?? looked.find((f) => over(f) === "magma") ?? shore[0];
  if (shoreTo) ways.push({ kind: "shore", target: shoreTo.cell });
  if (edge && !edgeFirst && edge.ring > WALK_RING) ways.push({ kind: "edge", plan: edge });
  if (firstWay) {
    for (let i = ways.length - 1; i >= 0; i--) {
      const w = ways[i];
      if (w !== firstWay && (w.kind === "step" || w.kind === "walk" || w.kind === "shore") && w.target.equals(firstWay.target)) ways.splice(i, 1);
    }
  }
  // 10x, the owner's word (2026-11-26, changing 10o2's "only when nothing else is"): "A pearl can always be used at once to
  // get out of lava; whether there is a way out or not does not matter: just always throw a pearl at once, that is the
  // safest." With an ender pearl carried the pearl is the first way, before any step, wall, walk or shore; its landing is
  // looked for when it is tried (tryWay, lavaPearl.ts aimPearl), and with none in reach (or the health the landing's 5
  // would take) the ways after it as before. z10n-s1: a step into the trench's next cell, which the lava ran into (2.6 s),
  // then the wall: 18 to 0 in 5 s with 9 pearls carried.
  if ((options.pearls ?? 0) > 0) ways.unshift({ kind: "pearl" });
  // lavaedge1b: a body that only reaches into lava beside it steps aside first, before the pearl (the owner's word).
  if (options.aside) ways.unshift({ kind: "aside", target: options.aside });
  // Away from the lava coming in: the mean of where it comes from, turned round; with lava all round
  // (a lava sea) towards the nearest solid block at the feet's to the head's level within 8 instead.
  const from = inflow.reduce((sum, i) => sum.plus(new Vec3(i.cell.x - feet.x, 0, i.cell.z - feet.z)), new Vec3(0, 0, 0));
  ways.push({ kind: "away", dir: from.x === 0 && from.z === 0 ? nearestSolidWay(lookup, feet) : new Vec3(0 - from.x || 0, 0, 0 - from.z || 0) });
  return ways;
}

/** The way to the nearest solid block at the feet's to the head's level within 8 (the ring nearest first), or null. */
export function nearestSolidWay(lookup: Lookup, feet: Vec3): Vec3 | null {
  for (let ring = 1; ring <= 8; ring++) {
    let best: Vec3 | null = null;
    let bestD = Infinity;
    for (let dx = -ring; dx <= ring; dx++) {
      for (let dz = -ring; dz <= ring; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
        for (const dy of [0, 1, 2]) {
          if (!isSolid(lookup(feet.offset(dx, dy, dz)))) continue;
          const d = Math.hypot(dx, dz);
          if (d < bestD) {
            bestD = d;
            best = new Vec3(dx, 0, dz);
          }
        }
      }
    }
    if (best) return best;
  }
  return null;
}

// ---- the bot ------------------------------------------------------------------------------------

interface Tried {
  cell: string;
  until: number;
  failed: Set<string>;
}
const TRIED = new WeakMap<Bot, Tried>();

function wayKey(w: Way): string {
  if (w.kind === "edge") return `edge:${w.plan.spot}`;
  // 22c (pocketKnobs.wall): a pocket's wall of other cells (the lava come in somewhere else since) is a way of its own.
  if (w.kind === "wall" && w.pocket) return `wall:${w.cells.map(String).sort().join(" ")}`;
  return w.kind === "aside" || w.kind === "step" || w.kind === "walk" || w.kind === "shore" ? `${w.kind}:${w.target}` : w.kind;
}

/** The ways that failed at this spot lately (within a block of it). */
const HOOKED = new WeakSet<Bot>();

/** 6z: where and when the last escape started (the lava cell of the feet) and ended. */
const LAST_ESCAPE = new WeakMap<Bot, { cell: Vec3; at: number }>();
/** A second escape from the same cell within this long is the edge pulling the bot in again (z1m-open-s7: five in 36 s). */
const AGAIN_MS = 30_000;
/** What the escape's ways out take at most: the reaction's limit before burn1 (reflexes.ts, 8 s) less a margin for its line. */
const ESCAPE_MS = 7400;
/**
 * burn1 (docs/phases/burn1.md): the reaction's limit (reflexes.ts): the ways out end by ESCAPE_MS as before, and the fire's answer
 * once out (the bucket, the water stepped into, the meal: 1.6 s of eating) has the rest. With afterLavaKnobs.order off the 8 s of
 * before.
 */
export const ESCAPE_LIMIT_MS = 10_500;
export const escapeLimitMs = (): number => (afterLavaKnobs.order ? ESCAPE_LIMIT_MS : 8000);

/** The last escape forgotten (a server test's next rep at the same place starts afresh, as after a death). */
export function forgetLavaEscapes(bot: Bot): void {
  LAST_ESCAPE.delete(bot);
  TRIED.delete(bot);
}

/** Whether the last escape, ended within AGAIN_MS, started at this cell or one beside it. */
function escapedHereLately(bot: Bot, cell: Vec3): boolean {
  const last = LAST_ESCAPE.get(bot);
  return !!last && Date.now() - last.at < AGAIN_MS && Math.abs(last.cell.x - cell.x) <= 1 && Math.abs(last.cell.y - cell.y) <= 1 && Math.abs(last.cell.z - cell.z) <= 1;
}

function failedHere(bot: Bot, feet: Vec3): Set<string> {
  // A death ends what was tried (the next life at the spot starts afresh).
  if (!HOOKED.has(bot)) {
    HOOKED.add(bot);
    bot.on("death", () => {
      TRIED.delete(bot);
      LAST_ESCAPE.delete(bot);
    });
  }
  const t = TRIED.get(bot);
  if (!t || Date.now() > t.until) return new Set();
  const [x, y, z] = t.cell.split(",").map(Number);
  return Math.abs(x - feet.x) <= 1 && Math.abs(y - feet.y) <= 1 && Math.abs(z - feet.z) <= 1 ? t.failed : new Set();
}

function noteFailed(bot: Bot, feet: Vec3, key: string): void {
  const t = TRIED.get(bot);
  const cell = `${feet.x},${feet.y},${feet.z}`;
  if (!t || Date.now() > t.until) TRIED.set(bot, { cell, until: Date.now() + REMEMBER_MS, failed: new Set([key]) });
  else {
    t.failed.add(key);
    t.until = Date.now() + REMEMBER_MS;
  }
}

function forgetTries(bot: Bot): void {
  TRIED.delete(bot);
}

export function escapeBlock(bot: Bot): string | null {
  for (const name of PILLAR_BLOCKS) if (bot.inventory.items().some((i) => i.name === name)) return name;
  return null;
}

/** The fastest carried tool for a block (life comes first: precious tools too), its time in ms. */
function fastestDig(bot: Bot, block: Block): { item: Item | null; ms: number } {
  if (block.hardness === null || block.hardness < 0) return { item: null, ms: Infinity };
  const effects = bot.entity.effects;
  const time = (item: Item | null): number => block.digTime(item ? item.type : null, false, false, false, [], effects);
  let best: { item: Item | null; ms: number } = { item: null, ms: time(null) };
  for (const item of bot.inventory.items()) {
    const ms = time(item);
    if (ms < best.ms) best = { item, ms };
  }
  return best;
}

function fmt(p: Vec3): string {
  return `(${p.x}, ${p.y}, ${p.z})`;
}

const yawToward = (dir: Vec3): number => Math.atan2(-dir.x, -dir.z);

/** Out of the lava and standing (or in water), for `holdMs` in a row, within `timeoutMs`. */
async function outAndStill(ctx: ActionContext, timeoutMs: number, holdMs = 200): Promise<boolean> {
  const { bot } = ctx;
  const deadline = Date.now() + timeoutMs;
  let since: number | null = null;
  while (Date.now() < deadline) {
    const e = bot.entity as typeof bot.entity & { isInWater?: boolean };
    const ok = !inLavaNow(bot) && (bot.entity.onGround || Boolean(e.isInWater));
    if (ok) {
      since ??= Date.now();
      if (Date.now() - since >= holdMs) return true;
    } else since = null;
    await sleep(ctx, 25);
  }
  return false;
}

/** Swims or steps to the cell, steering at it every tick; true when out of the lava and standing. */
/** lavaedge1b: the step aside's longest walk. */
const ASIDE_MS = 1000;
/** lavaedge1b: the keys let go this far from the middle (a walk's slide after them is about 0.25). */
const ASIDE_LET_GO = 0.25;

/**
 * lavaedge1b: the step aside: forward at the middle of the body's own cell, no jump and no sprint (goToCell jumps while in the
 * lava, an edge's lift), let go within ASIDE_LET_GO of it; out and standing after.
 */
async function stepAside(ctx: ActionContext, cell: Vec3): Promise<boolean> {
  const { bot } = ctx;
  const mx = cell.x + 0.5;
  const mz = cell.z + 0.5;
  try {
    const deadline = Date.now() + ASIDE_MS;
    while (Date.now() < deadline) {
      const p = bot.entity.position;
      if (Math.hypot(mx - p.x, mz - p.z) < ASIDE_LET_GO) break;
      await bot.look(Math.atan2(-(mx - p.x), -(mz - p.z)), 0, true);
      bot.setControlState("forward", true);
      await sleep(ctx, 50);
    }
  } finally {
    bot.clearControlStates();
  }
  return outAndStill(ctx, 400);
}

async function goToCell(ctx: ActionContext, target: Vec3, limitMs: number, sneak = false): Promise<boolean> {
  const { bot } = ctx;
  const aim = target.offset(0.5, 1.2, 0.5);
  try {
    await bot.lookAt(aim, true);
    bot.setControlState("forward", true);
    bot.setControlState("sprint", !sneak);
    if (sneak) bot.setControlState("sneak", true);
    const deadline = Date.now() + limitMs;
    while (Date.now() < deadline) {
      const p = bot.entity.position;
      // Jump while in the lava or short of the cell's height (the lift at its edge); not once over it.
      bot.setControlState("jump", inLavaNow(bot) || p.y < target.y - 0.05);
      const off = Math.hypot(p.x - aim.x, p.z - aim.z);
      bot.setControlState("sprint", !sneak && off > 1.2);
      // In the cell's middle, the box in that cell alone (5z: stopped 0.6 off the middle on an open
      // floor, the box in the cell beside, which the lava ran into a moment later).
      const inCell = Math.floor(p.x) === target.x && Math.floor(p.z) === target.z && Math.abs(p.y - target.y) < 0.6 && off < 0.2;
      if (!inLavaNow(bot) && bot.entity.onGround && inCell) break;
      await bot.lookAt(aim, true);
      await sleep(ctx, 50);
    }
  } finally {
    bot.clearControlStates();
  }
  return outAndStill(ctx, 600);
}

/**
 * One step of the pillar: pressed into the wall `push` with jump held, in the physics tick after the
 * feet are over the cell `feet`, a block placed into it (on the floor's top, else on the wall's side),
 * then down onto it. "up" or why not.
 */
async function liftAndPlace(ctx: ActionContext, feet: Vec3, push: Vec3, block: string, riseTicks = 30, blockMs = 1000): Promise<string> {
  const { bot } = ctx;
  await equipUnlocked(ctx, block);
  const floor = bot.blockAt(feet.offset(0, -1, 0));
  const wall = bot.blockAt(feet.plus(push));
  const reference: { block: Block; face: Vec3 } | null = isSolid(floor) && floor ? { block: floor, face: new Vec3(0, 1, 0) } : isSolid(wall) && wall ? { block: wall, face: push.scaled(-1) } : null;
  if (!reference) return "nothing to place against in the cell of the feet";
  stopNavigation(bot);
  await bot.look(yawToward(push), -Math.PI / 2, true);
  const clearOf = feet.y + 1.02;
  let top = bot.entity.position.y;
  const outcome = await new Promise<string>((resolve) => {
    let ticks = 0;
    let done = false;
    let above = false;
    const finish = (why: string): void => {
      if (done) return;
      done = true;
      bot.removeListener("physicsTick", onTick);
      clearTimeout(timer);
      resolve(why);
    };
    const onTick = (): void => {
      ticks++;
      top = Math.max(top, bot.entity.position.y);
      if (ctx.signal.aborted) return finish("aborted");
      // The tick after the feet came over the cell: that position has gone to the server first
      // (mineflayer sends it after the tick's handlers), as pillar.ts's placeInTheJump.
      if (above) {
        bot.removeListener("physicsTick", onTick);
        bot.setControlState("jump", false);
        const place = (bot as unknown as { _genericPlace(reference: Block, face: Vec3, options: Record<string, unknown>): Promise<void> })._genericPlace;
        place.call(bot, reference.block, reference.face, { forceLook: "ignore", swingArm: "right" }).then(
          () => finish("sent"),
          (error: unknown) => finish(error instanceof Error ? error.message : String(error))
        );
        return;
      }
      if (bot.entity.position.y > clearOf) above = true;
      else if (ticks > riseTicks) finish("no rise");
    };
    const timer = setTimeout(() => finish("no rise"), Math.max(3000, riseTicks * 50 + 1500));
    bot.on("physicsTick", onTick);
    bot.setControlState("forward", true);
    bot.setControlState("jump", true);
  });
  try {
    if (outcome === "aborted") return "aborted";
    if (outcome === "no rise") return `the jump did not lift it over the cell (rose to ${(top - feet.y).toFixed(2)} over its floor)`;
    // 17g: `blockMs` the wait for the block (the edge's and the top pillar's 500: a block that did not take, no wait for a landing on it).
    if ((await waitFor(ctx, () => isSolid(bot.blockAt(feet)), blockMs, 10)) || blockMs >= 1000) await waitFor(ctx, () => bot.entity.onGround && bot.entity.position.y > feet.y + 0.8, 1500, 10);
  } finally {
    bot.clearControlStates();
  }
  if (isSolid(bot.blockAt(feet)) && bot.entity.position.y > feet.y + 0.8) return "up";
  return `the block ${isSolid(bot.blockAt(feet)) ? "is there" : `did not take (${outcome.slice(0, 80)})`}, the feet ${(bot.entity.position.y - feet.y).toFixed(2)} over the floor`;
}

/**
 * 17g (topPillar): the cell a pillar's one block goes into when the column from the feet up is lava to the lava's top and the
 * pillar ends there (its last step's top dry): that top cell, with the wall beside it the plan presses into last; null otherwise
 * (a step over a cell that is no lava, a pillar of one: the line's way).
 */
export function topPillarCell(lookup: Lookup, feet: Vec3, plan: PillarPlan, on = lavaExitKnobs.topPillar): Vec3 | null {
  if (!on || plan.steps < 2) return null;
  const top = feet.offset(0, plan.steps - 1, 0);
  for (let k = 0; k < plan.steps; k++) if (!isLava(lookup(feet.offset(0, k, 0)))) return null;
  if (lavaTopOver(lookup, feet) !== top.y || !isSolid(lookup(top.plus(plan.push)))) return null;
  return top;
}

async function pillarOut(ctx: ActionContext, plan: PillarPlan, block: string): Promise<string> {
  const { bot } = ctx;
  // 17g (topPillar): from deep in a column of lava the one block at its top, the lift carrying the body up the wall to it.
  const start = lavaFeet(bot);
  const top = topPillarCell((p) => bot.blockAt(p), start, plan);
  if (top) {
    const why = await liftAndPlace(ctx, top, plan.push, escapeBlock(bot) ?? block, 30 + 20 * (top.y - start.y), EDGE_BLOCK_MS);
    return why === "up" ? `built up out of ${plan.steps} of lava with one block at its top (${block} into ${fmt(top)} against the wall ${fmt(plan.push)})` : `pillar: one block at the lava's top ${fmt(top)}: ${why}`;
  }
  let placed = 0;
  let push = plan.push;
  for (let i = 0; i < plan.steps; i++) {
    const feet = lavaFeet(bot);
    if (i > 0 && !inLavaNow(bot)) break;
    if (!escapeBlock(bot)) return `pillar: no blocks left after ${placed}`;
    // A later step presses against a wall beside its own cell.
    if (!isSolid(bot.blockAt(feet.plus(push)))) push = SIDES.find((s) => isSolid(bot.blockAt(feet.plus(s)))) ?? push;
    const why = await liftAndPlace(ctx, feet, push, escapeBlock(bot)!);
    if (why !== "up") return `pillar: ${why}${placed ? ` after ${placed}` : ""}`;
    placed += 1;
  }
  return `pillared up ${placed} (${block} into the lava under the feet)`;
}

/** 17g: the swim to the edge spot's column at most this long a block across, and this long more. */
const EDGE_SWIM_MS = 1300;
const EDGE_SWIM_EXTRA_MS = 1500;
/**
 * 17g (lip): the block under the lip at most this long: the body sinks 0.8 a second (its eyes from over the lava's top to under the
 * lip's bottom, 0.7 at z17c-s3's ledge), the place itself about 0.5 s (the server test's).
 */
const LIP_MS = 2500;
/**
 * 17g: the edge's and the top pillar's wait for their block (a block that did not take, the next round at once: the server test's
 * one of four at the deep pool's foot waited 1 s for it and 1.5 s for a landing on it, 3.1 s in the lava, where the next round's
 * pillar of one took 0.6 s).
 */
const EDGE_BLOCK_MS = 500;

/**
 * 17g: the edge way (edgeSpot): the swim to the spot's column, steered at its middle every tick with the jump held (the body rises
 * in the lava as it swims), the block in the hand on the way; there the build-up: pressed into the wall with the jump held (the lift
 * out of a liquid at a wall carries the body up it), in the tick after the feet came over the spot the block placed into it against
 * the wall, then down onto it (liftAndPlace), the rise waited for longer from deeper down. Out on the way (a floor met) is out.
 */
async function edgeOut(ctx: ActionContext, plan: EdgeSpot): Promise<string> {
  const { bot } = ctx;
  const block = escapeBlock(bot);
  if (!block) return "edge: no blocks";
  const mid = plan.spot.offset(0.5, 0, 0.5);
  const t0 = Date.now();
  // 17g (lip): the wall made first: the jump let go (the body sinks till the lip's underside is in sight from under it), steered to
  // the spot, the block into the lava under the lip against its underside (wallOff: a face in sight, else the next tick).
  if (plan.lip && !isSolid(bot.blockAt(plan.lip))) {
    let placed = false;
    let why = "";
    try {
      bot.setControlState("jump", false);
      stopNavigation(bot);
      const deadline = Date.now() + LIP_MS;
      while (!placed && Date.now() < deadline) {
        const p = bot.entity.position;
        bot.setControlState("forward", Math.hypot(p.x - mid.x, p.z - mid.z) > 0.3);
        placed = await wallOff(ctx, plan.lip, escapeBlock(bot) ?? block);
        if (placed) break;
        const sight = faceSight(bot.world, eyesOf(bot), plan.lip.offset(0, 1, 0), new Vec3(0, -1, 0));
        why = "why" in sight ? sight.why : "in sight, the block did not take";
        await bot.lookAt(new Vec3(mid.x, p.y + 1.62, mid.z), true);
        await sleep(ctx, 50);
      }
    } finally {
      bot.setControlState("forward", false);
    }
    if (!placed) return `edge: no block under the lip at ${fmt(plan.lip)} in ${((Date.now() - t0) / 1000).toFixed(1)} s (${why.slice(0, 80)})`;
  }
  try {
    bot.setControlState("jump", true);
    await equipUnlocked(ctx, block);
    stopNavigation(bot);
    const deadline = Date.now() + EDGE_SWIM_EXTRA_MS + EDGE_SWIM_MS * plan.length;
    for (;;) {
      const p = bot.entity.position;
      const off = Math.hypot(p.x - mid.x, p.z - mid.z);
      // 23a (edgeRoomKnobs.headRoom): in the spot's column with the box under open room; else on to its middle (z23c: 0.35 off
      // it, the box reached under the bot's own cobblestone beside the spot and the lift rose 0.20).
      const roomy = !edgeRoomKnobs.headRoom || edgeHeadRoom((c) => bot.blockAt(c), p, plan.spot);
      if (Math.floor(p.x) === plan.spot.x && Math.floor(p.z) === plan.spot.z && off < 0.35 && roomy) break;
      if (!inLavaNow(bot) && bot.entity.onGround) break;
      if (Date.now() > deadline) break;
      await bot.lookAt(new Vec3(mid.x, p.y + 1.62, mid.z), true);
      bot.setControlState("forward", true);
      bot.setControlState("jump", true);
      await sleep(ctx, 50);
    }
  } finally {
    bot.setControlState("forward", false);
  }
  const p = bot.entity.position;
  const swum = `${((Date.now() - t0) / 1000).toFixed(1)} s`;
  if (!inLavaNow(bot) && bot.entity.onGround) {
    bot.clearControlStates();
    return `edge: out on the way to ${fmt(plan.spot)} after ${swum}`;
  }
  if (Math.floor(p.x) !== plan.spot.x || Math.floor(p.z) !== plan.spot.z) {
    // Short of the spot's column: pressed into the wall from where the body is, if a wall is beside it at the lava's top.
    const here = new Vec3(Math.floor(p.x), plan.spot.y, Math.floor(p.z));
    if (!(isLava(bot.blockAt(here)) && isSolid(bot.blockAt(here.plus(plan.push))))) {
      bot.clearControlStates();
      return `edge: the swim to ${fmt(plan.spot)} did not get there in ${swum} (at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;
    }
  }
  const at = new Vec3(Math.floor(p.x), plan.spot.y, Math.floor(p.z));
  // From deeper down the rise takes longer (the lift at the wall about 0.3 a tick, without it 0.04).
  const below = Math.max(0, plan.spot.y - Math.floor(p.y));
  const why = await liftAndPlace(ctx, at, plan.push, escapeBlock(bot) ?? block, 30 + 20 * below, EDGE_BLOCK_MS);
  if (why !== "up") return `edge: swam to ${fmt(at)} in ${swum}, the build-up there: ${why}`;
  return `swam to the edge at ${fmt(at)} in ${swum} and built up out of it (${block} into the lava against the wall ${fmt(plan.push)}${plan.lip ? `, a block under the lip at ${fmt(plan.lip)} its wall` : ""})`;
}

/** Places a block into the lava cell against a solid face beside it in sight. */
export async function wallOff(ctx: ActionContext, cell: Vec3, block: string, open = false): Promise<boolean> {
  const { bot } = ctx;
  // lip1 (runLip.ts), `open`: into a cell with no lava in it too (the air over a lake one lower, a way built out over it).
  if (open ? isSolid(bot.blockAt(cell)) : !isLava(bot.blockAt(cell))) return isSolid(bot.blockAt(cell));
  const eye = eyesOf(bot);
  for (const d of [...SIDES, new Vec3(0, 1, 0), new Vec3(0, -1, 0)]) {
    const ref = bot.blockAt(cell.plus(d));
    if (!ref || !isSolid(ref)) continue;
    const face = d.scaled(-1);
    if (!("sight" in faceSight(bot.world, eye, ref.position, face))) continue;
    await equipUnlocked(ctx, block);
    try {
      await guarded(ctx, bot.placeBlock(ref, face), { timeoutMs: 1500, what: `walling off the lava at ${fmt(cell)}` });
    } catch (error) {
      if (ctx.signal.aborted) throw error;
    }
    if (await waitFor(ctx, () => isSolid(bot.blockAt(cell)), 500, 25)) return true;
  }
  return false;
}

/** 10o2: how long a pearl's flight and the teleport are waited for (a throw of 32 flies about 1.5 s). */
const PEARL_WAIT_MS = 3000;
/**
 * 10o2: the body up at the lava's top and settled before a throw, as a player swims up and throws: jump held (it rises in
 * lava), until the eyes are over the lava and the position changes by under SETTLE a tick for SETTLE_TICKS in a row,
 * SETTLE_MS at most. The server adds the thrower's movement it knows (the last ticks' change of the position) to the
 * pearl's: the body still sinking from its fall throws the pearl off its aim (the server test, sunk to y 29 after the
 * fall of 16: a throw aimed at the shore 19 off came down 8 lower, on the lava sea's bed, and the body with it); and from
 * deep in the lava the shore's top is out of the throw's reach (the next try: no landing from y 29, 28).
 */
const SETTLE = 0.06;
const SETTLE_TICKS = 3;
const SETTLE_MS = 2000;

/**
 * 10x: the settle's looks for a landing with the eyes still in the lava (an aim takes 60 to 280 ms, the most when none is
 * found, and holds the physics meanwhile): at most SETTLE_AIMS, each once the body stands still in height and its eyes
 * are SETTLE_AIM_RISE over where the last look was (the first server test looked every 250 ms: the body never rose, 4.4 s).
 */
const SETTLE_AIMS = 3;
const SETTLE_AIM_RISE = 0.3;
/** Still in height this many ticks (a ceiling holds it; a sink's turn at its bottom lasts a tick or two: no look there). */
const SETTLE_AIM_TICKS = 4;
/** 11y: the looks while rising after the first look at once found no landing (pearlOut), at most. */
const SETTLE_AIMS_EAGER = 4;

/**
 * The body's last change of position a tick, once up and settled (or at SETTLE_MS); the jump key let go after. 10x: with
 * `ready`, also once the body stands still in height with the eyes in the lava (SETTLE_AIMS, SETTLE_AIM_RISE) when
 * `ready` says a throw from here reaches a landing: z10n-s1's trench, the lava falling in over the head and a wart block
 * over it, the eyes never over the lava's top (the 2 s cap, 8 health); a landing 2.7 off from 0.6 up. Not at a sink's
 * turn in a lava sea (still for a tick or two): a look there held the rise up (10o2's sea, sunk to y 27, 10x.md 7).
 */
async function settledMotion(ctx: ActionContext, ready?: (motion: Vec3) => boolean, eager?: { fromY: number }): Promise<Vec3> {
  const { bot } = ctx;
  let last = bot.entity.position.clone();
  let motion = new Vec3(0, 0, 0);
  let still = 0;
  let level = 0;
  let tries = 0;
  // 11y: `eager` (pearlOut after a first look at once found no landing): a look each time the body has risen SETTLE_AIM_RISE
  // over the last one (the first over `fromY`), still or not, at most SETTLE_AIMS_EAGER.
  let triedEyes = eager ? eager.fromY : -Infinity;
  const eyesOut = (): boolean => !isLava(bot.blockAt(bot.entity.position.offset(0, (bot.entity as { eyeHeight?: number }).eyeHeight ?? 1.62, 0)));
  bot.setControlState("jump", true);
  try {
    await new Promise<void>((resolve) => {
      const done = (): void => {
        bot.removeListener("physicsTick", onTick);
        clearTimeout(timer);
        resolve();
      };
      const onTick = (): void => {
        const p = bot.entity.position;
        motion = p.minus(last);
        last = p.clone();
        const small = Math.max(Math.abs(motion.x), Math.abs(motion.y), Math.abs(motion.z)) < SETTLE;
        still = eyesOut() && small ? still + 1 : 0;
        level = Math.abs(motion.y) < 0.01 ? level + 1 : 0;
        if (still >= SETTLE_TICKS || ctx.signal.aborted) return done();
        const looking = eager ? tries < SETTLE_AIMS_EAGER : level >= SETTLE_AIM_TICKS && small && tries < SETTLE_AIMS;
        if (ready && looking && p.y >= triedEyes + SETTLE_AIM_RISE) {
          tries++;
          triedEyes = p.y;
          if (ready(motion)) done();
        }
      };
      const timer = setTimeout(done, SETTLE_MS);
      bot.on("physicsTick", onTick);
    });
  } finally {
    bot.setControlState("jump", false);
  }
  return motion;
}

interface StateColumn {
  getBlockStateId(pos: Vec3): number;
}
const blockClasses = new WeakMap<object, { fromStateId(id: number, biome: number): Block }>();

/**
 * 11y: a lookup of the bot's world by each cell's state id from its column (null where none is loaded), one block made per
 * state (findBlocks.ts's way), the columns kept for the lookup's life; null when the world has no columns to read (a test's
 * stand-in world: bot.blockAt then). What an aim reads of a cell (its name, box and shapes) is the state's.
 */
export function stateLookup(bot: Bot): Lookup | null {
  const world = bot.world as unknown as { getColumn?(x: number, z: number): StateColumn | null | undefined } | undefined;
  const registry = (bot as unknown as { registry?: object }).registry;
  if (!world || typeof world.getColumn !== "function" || !registry) return null;
  let BlockFor = blockClasses.get(registry);
  if (!BlockFor) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      BlockFor = require("prismarine-block")(registry) as { fromStateId(id: number, biome: number): Block };
    } catch {
      return null;
    }
    blockClasses.set(registry, BlockFor);
  }
  const make = BlockFor;
  const byState = new Map<number, Block>();
  const columns = new Map<number, StateColumn | null>();
  const local = new Vec3(0, 0, 0);
  return (c) => {
    const x = Math.floor(c.x);
    const y = Math.floor(c.y);
    const z = Math.floor(c.z);
    const cx = Math.floor(x / 16);
    const cz = Math.floor(z / 16);
    const key = cx * 1e7 + cz + 5e6;
    let column = columns.get(key);
    if (column === undefined) {
      column = world.getColumn!(cx, cz) ?? null;
      columns.set(key, column);
    }
    if (!column) return null;
    const id = column.getBlockStateId(local.set(x - cx * 16, y, z - cz * 16));
    let b = byState.get(id);
    if (!b) {
      b = make.fromStateId(id, 0);
      byState.set(id, b);
    }
    return b;
  };
}

/**
 * 11y: the body's change of position over its next physics tick but one (the first may begin before the jump key's effect),
 * 200 ms at most a tick: the motion the server adds to a pearl thrown now (its thrower's known movement).
 */
async function tickMotion(ctx: ActionContext): Promise<Vec3> {
  const { bot } = ctx;
  let last = bot.entity.position.clone();
  let motion = new Vec3(0, 0, 0);
  for (let tick = 0; tick < 2 && !ctx.signal.aborted; tick++) {
    await new Promise<void>((resolve) => {
      const done = (): void => {
        clearTimeout(timer);
        bot.removeListener("physicsTick", done);
        resolve();
      };
      const timer = setTimeout(done, 200);
      bot.on("physicsTick", done);
    });
    const p = bot.entity.position;
    motion = p.minus(last);
    last = p.clone();
  }
  return motion;
}

/**
 * 10o2: an ender pearl thrown out of the lava to the nearest landing it reaches (lavaPearl.ts aimPearl); since 10x the
 * escape's first way whenever one is carried (planWays; the owner's word, 2026-11-26). The body's own throw, not the
 * program's mc.useItem: the floor of pearls an End run keeps (pearlsKept.ts, use.ts keepPearls) is not asked here, by the
 * owner's word (2026-11-25, 2026-11-26: in lava the pearl at once); everywhere else it holds. Not at health the landing's
 * PEARL_DAMAGE would take (the throw itself would kill). The aim is looked for again from where the body is once the pearl
 * is in the hand (it drifts in the lava).
 */
async function pearlOut(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const pearls = (): number => bot.inventory.items().filter((i) => i.name === "ender_pearl").reduce((n, i) => n + i.count, 0);
  if (pearls() === 0) return "pearl: none carried";
  if (bot.health <= PEARL_DAMAGE) return `pearl: health ${Math.round(bot.health)}, the landing's ${PEARL_DAMAGE} would take it`;
  // 10x: an aim reads some 100,000 cells, most of them several times (a landing's floor, its two cells, the ring round
  // them): each read once an aim (a fresh store each, the lava moves), and without the block's extra infos. On server 1
  // from deep in 10o2's lava sea an aim took about 2 s of the 4 s up to the throw.
  let aimMs = 0;
  // 11y: each cell by its state id from its column, one block made per state (stateLookup): z11c-s2r2's aim within 32 took
  // 753 ms in the run with a block made per cell (bot.blockAt, its light and biome each time) and kept by a string key.
  const fast = stateLookup(bot);
  const aimNow = (motion: Vec3Like, reach?: number): ReturnType<typeof aimPearl> => {
    const t = Date.now();
    const seen = new Map<string, Block | null>();
    const lookup: Lookup =
      fast ??
      ((c) => {
        const k = `${c.x},${c.y},${c.z}`;
        let b = seen.get(k);
        if (b === undefined) {
          b = bot.blockAt(c, false);
          seen.set(k, b);
        }
        return b;
      });
    const p = bot.entity.position;
    const aim = aimPearl(lookup, { x: p.x, y: p.y + ((bot.entity as { eyeHeight?: number }).eyeHeight ?? 1.62), z: p.z }, motion, reach);
    aimMs += Date.now() - t;
    return aim;
  };
  const had = pearls();
  await equipUnlocked(ctx, "ender_pearl");
  stopNavigation(bot);
  bot.clearControlStates();
  const t0 = Date.now();
  // 11y (z11c-s2r2: the settle took its 2 s, the eyes never over the lava sea's top, then 753 ms of aiming; 16 to 8 in the
  // lava meanwhile, and the flight's hurts after: dead as it landed, the landing's 5): the first look at once, from where the
  // body is, with the jump held and the motion of its last tick, the landings within QUICK_REACH first, then within 32; a
  // landing reached (held or a throw that may miss) is thrown at now, the jump held through the throw (the motion the aim took
  // is the one the server adds). Only with none the settle as before (10x's trench: no landing from its floor; 10o2's sea
  // sunk deep: none in reach from there).
  bot.setControlState("jump", true);
  let motion: Vec3 = await tickMotion(ctx);
  const quick = aimNow(motion, QUICK_REACH);
  let aim = quick ?? aimNow(motion);
  // 14v: an aim within 16 that does not hold (not every draw of the throw's spread puts the body on a landing) is weighed
  // against the aim within 32: that one when it holds or more of its draws land.
  if (pearlAimKnobs.spread && quick && !quick.holds) {
    const all = aimNow(motion);
    if (all && (all.holds || (all.share ?? 0) > (quick.share ?? 0))) aim = all;
  }
  const atOnce = aim !== null;
  if (!aim) {
    bot.setControlState("jump", false);
    // Settled first, the aim from where the body is then, with the movement the server knows; 10x: or still with the eyes in
    // the lava where a throw reaches a landing (settledMotion's `ready`), that aim. 11y: a look each time the body has risen
    // 0.3 (z11c's fall sunk the body to y 27 in two of the drill's five: no landing at once, the settle's 2 s cap then), and
    // a landing reached is thrown at, as at once.
    let early: { aim: ReturnType<typeof aimPearl>; at: Vec3 } | null = null;
    motion = await settledMotion(
      ctx,
      (m) => {
        const a = aimNow(m);
        early = { aim: a, at: bot.entity.position.clone() };
        return a !== null;
      },
      { fromY: bot.entity.position.y }
    );
    // The settle's last look from where the body is (within 0.05) is the aim, also when it found none.
    const looked = early as { aim: ReturnType<typeof aimPearl>; at: Vec3 } | null;
    aim = looked && looked.at.distanceTo(bot.entity.position) < 0.05 ? looked.aim : aimNow(motion);
  }
  if (!aim) return `pearl: no landing a throw reaches within 32 (from ${bot.entity.position.y.toFixed(1)}, ${Date.now() - t0} ms up and settling, ${aimMs} ms of it aiming)`;
  const kept = had - 1 < PEARLS_KEPT ? `, ${had - 1} left, under the ${PEARLS_KEPT} an End run keeps: in lava the pearl at once (the owner's word)` : `, ${had - 1} left`;
  const eyes = bot.entity.position.y + 1.62;
  const when = atOnce ? `at once, ${Date.now() - t0} ms in` : `after ${Date.now() - t0} ms settling`;
  const share = aim.share === undefined ? "" : `, ${Math.round(aim.share * 100)} % of the spread's draws land`;
  say(bot, `pearl to ${fmt(aim.cell)} (the body put at ${aim.arrive.x.toFixed(1)}, ${aim.arrive.y.toFixed(1)}, ${aim.arrive.z.toFixed(1)}), ${aim.distance.toFixed(1)} off${aim.safe ? "" : " (at a rim)"}${aim.holds ? "" : " (a throw that may miss)"}${share}, ${aim.ticks} ticks, pitch ${((aim.pitch * 180) / Math.PI).toFixed(1)} from the eyes at y ${eyes.toFixed(2)}, moving ${motion.y.toFixed(2)} a tick ${when} (${aimMs} ms of it aiming)${kept}`);
  const from = bot.entity.position.clone();
  // The teleport: most of the way to where it puts the body (10x: a tick's flight short of the hit; 2.7 off in the trench).
  const way = from.distanceTo(aim.arrive);
  const jump = Math.min(3, Math.max(1, way - 0.5));
  try {
    await bot.look(aim.yaw, aim.pitch, true);
    bot.activateItem();
    await sleep(ctx, 100);
    bot.deactivateItem();
  } finally {
    if (atOnce) bot.setControlState("jump", false);
  }
  const moved = await waitFor(ctx, () => bot.entity.position.distanceTo(from) > jump, PEARL_WAIT_MS, 25);
  const p = bot.entity.position;
  if (!moved) return `pearl: thrown to ${fmt(aim.cell)}, no teleport within ${PEARL_WAIT_MS / 1000} s (at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;
  return `threw an ender pearl out: landed at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)} (aimed at ${fmt(aim.cell)})`;
}

async function digStep(ctx: ActionContext, plan: StepDig, feet: Vec3): Promise<string> {
  const { bot } = ctx;
  for (const c of plan.dig) {
    const b = bot.blockAt(c);
    if (!b || b.boundingBox !== "block") continue;
    const { item, ms } = fastestDig(bot, b);
    if (item) await equipUnlocked(ctx, item.name);
    // On the floor first: in the air (still sinking from a jump, which in lava takes a second) a dig
    // takes five times as long (5z: the first server test's dig gave up at 2 s).
    bot.clearControlStates();
    await waitFor(ctx, () => bot.entity.onGround, 1200, 25);
    const slow = bot.entity.onGround ? 1 : 5;
    try {
      await guarded(ctx, bot.dig(b, true), { timeoutMs: ms * slow + 1500 + AIM_ALLOWANCE_MS, cancel: () => bot.stopDigging(), what: `digging ${b.name} for a step` });
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      return `dig: ${b.name} at ${fmt(c)}: ${error instanceof Error ? error.message : String(error)}`.slice(0, 160);
    }
    if (!(await waitFor(ctx, () => bot.blockAt(c)?.boundingBox !== "block", 1000, 25))) return `dig: ${b.name} at ${fmt(c)} still there`;
  }
  const target = feet.plus(plan.dir).offset(0, 1, 0);
  const ok = await goToCell(ctx, target, 2500);
  return ok ? `dug a step into the wall and climbed onto it at ${fmt(target)}` : `dig: the step at ${fmt(target)} dug, the climb onto it did not take`;
}

/** The ways tried and their outcome, and whether the bot is out. */
export interface EscapeOutcome {
  out: boolean;
  lines: string[];
}

/**
 * The escape_lava reaction (5z). Returns the line for the event: "out of the lava: ..." only when the
 * bot is out of it (by the server's rule) and standing; else "still in the lava: ..." with what was
 * tried, and the next pass tries what was not.
 */
export async function escapeLava(ctx: ActionContext, options: EscapeOptions = {}): Promise<string> {
  const { bot } = ctx;
  stopNavigation(bot);
  const lookup: Lookup = (p) => bot.blockAt(p);
  const start = lavaFeet(bot);
  const until = Date.now() + ESCAPE_MS;
  /** burn1: the fire's answer ends by this (the reaction's limit less a margin for its line). */
  const fireBy = Date.now() + ESCAPE_LIMIT_MS - 400;
  // 6z: out of this lava a moment ago already: the edge pulls the bot in (its lava covered once out).
  const again = escapedHereLately(bot, start);
  const lines: string[] = [];
  let out = false;
  for (let round = 0; round < 3 && !out; round++) {
    // Out of it since (the lava ran dry, a fall out of it): standing is out.
    if (round > 0 && !inLavaNow(bot) && (await outAndStill(ctx, 800))) {
      out = true;
      break;
    }
    // Landed first: the reflex fires as the box touches the lava's top, while a bot that fell in is
    // still over its cell (5z: in the cage trench a step "one up" was planned from the cell over the
    // lava, two up from the floor, and cost 2.6 s in the lava).
    await waitFor(ctx, () => bot.entity.onGround || bot.entity.velocity.y > -0.08, 600, 25);
    const feet = lavaFeet(bot);
    // 17g (surface): the climb rule counts from no lower than the stand just over the lava's top (under a lava sea the ground the
    // rule found is its floor).
    const ground = escapeGround(reactionGround(bot), lavaTopOver(lookup, feet));
    let maxPillar = 3;
    while (maxPillar > 0 && !mayStandAt(ground, feet.y + maxPillar)) maxPillar--;
    const ways = planWays(lookup, feet, {
      blocks: escapeBlock(bot) !== null,
      maxPillar,
      digMs: (_b, p) => {
        const block = bot.blockAt(p);
        return block ? fastestDig(bot, block).ms : Infinity;
      },
      dimension: String(bot.game?.dimension ?? ""),
      pearls: bot.inventory.items().filter((i) => i.name === "ender_pearl").reduce((n, i) => n + i.count, 0),
      here: bot.entity.position.clone(),
      standTop: ground === null ? null : climbTop(ground),
      aside: asideCell(lookup, bot.entity.position, bot.entity.onGround, String(bot.game?.dimension ?? ""))
    });
    const failed = failedHere(bot, feet);
    let way = ways.find((w) => !failed.has(wayKey(w)));
    if (!way) {
      // All failed here: start over (the lava or the bot moved since).
      forgetTries(bot);
      way = ways[0];
    }
    const t0 = Date.now();
    say(bot, `at ${fmt(feet)}, health ${Math.round(bot.health)}: ${describeWay(way)} (of ${ways.map((w) => w.kind).join(", ")})`);
    const line = await tryWay(ctx, way, feet);
    say(bot, `${line} (${((Date.now() - t0) / 1000).toFixed(1)} s), health ${Math.round(bot.health)}`);
    // Out means out and standing (or in water), not out at the top of a jump (5z: r1's ten "done"s).
    out = await outAndStill(ctx, 400);
    lines.push(line);
    // 10x: a pearl that took the body out is no failed way when the lava has it again (the server test's first try: landed
    // at the trench's rim, back in): the next round throws again.
    if (!out && !(way.kind === "pearl" && line.startsWith("threw an ender pearl out"))) noteFailed(bot, feet, wayKey(way));
  }
  if (out) {
    forgetTries(bot);
    // burn1 (Toby's death of 2026-12-11: out at 5 health, burning, and 4.4 s more of this reaction, the walk clear of the edge and
    // a walk to water it never reached, before the meal could begin): low and burning, the fire's answer comes before the walk
    // clear of the edge; where the water's run carries the body, sneak is held through it (the edge holds a sneaking box).
    const first = afterLavaKnobs.order && burningNow(bot) && bot.health <= FIRE_FIRST_AT;
    let burning = first ? await afterLavaFire(ctx, fireBy, options, waterPullsIntoLava(lookup, bot.entity.position) !== null) : "";
    try {
      lines.push(...(await clearOfTheRun(ctx, start, again, until)));
    } finally {
      LAST_ESCAPE.set(bot, { cell: start, at: Date.now() });
    }
    if (!first) burning = afterLavaKnobs.order ? await afterLavaFire(ctx, fireBy, options, false) : await quench(ctx);
    return `out of the lava: ${lines.join("; ")}${burning}`;
  }
  LAST_ESCAPE.set(bot, { cell: start, at: Date.now() });
  const blocks = escapeBlock(bot) ? "" : "; no blocks to pillar or wall off with";
  return `still in the lava at ${fmt(lavaFeet(bot))} (from ${fmt(start)}): ${lines.join("; ")}${blocks}`;
}

/** Said as the bot's "lava_escape" event, a line per way tried (the eval trace writes it). */
function say(bot: Bot, what: string): void {
  (bot as unknown as { emit(event: string, what: string): void }).emit("lava_escape", what);
}

function describeWay(w: Way): string {
  switch (w.kind) {
    case "aside":
      return `step aside to the middle of ${fmt(w.target)}`;
    case "step":
    case "walk":
    case "shore":
      return `${w.kind} to ${fmt(w.target)}`;
    case "pillar":
      return `pillar of ${w.plan.steps}, pressed ${fmt(w.plan.push)}`;
    case "dig":
      return `dig a step ${fmt(w.plan.dir)} (${w.plan.dig.length} blocks, ${Math.round(w.plan.ms)} ms)`;
    case "wall":
      return `wall off ${w.cells.map(fmt).join(", ")}`;
    case "pearl":
      return "throw an ender pearl out";
    case "edge":
      return `swim ${w.plan.length.toFixed(1)} to the edge at ${fmt(w.plan.spot)}${w.plan.lip ? `, a block under the lip at ${fmt(w.plan.lip)}${w.plan.lipReach !== undefined ? ` (its underside ${Number.isFinite(w.plan.lipReach) ? w.plan.lipReach.toFixed(1) : "never over the eyes"} from the eyes at the nearest on the way)` : ""}` : ""} and build up there, pressed ${fmt(w.plan.push)}`;
    case "away":
      return `press ${w.dir ? `away ${fmt(w.dir)}` : "ahead"}`;
  }
}

async function tryWay(ctx: ActionContext, way: Way, feet: Vec3): Promise<string> {
  const { bot } = ctx;
  switch (way.kind) {
    case "aside":
      return (await stepAside(ctx, way.target)) ? `stepped aside to the middle of ${fmt(way.target)}` : `aside: to the middle of ${fmt(way.target)} did not get out`;
    case "step":
      return (await goToCell(ctx, way.target, 2000)) ? `stepped out onto ${fmt(way.target)}` : `step: onto ${fmt(way.target)} did not take`;
    case "walk":
      return (await goToCell(ctx, way.target, 1500 + 1300 * Math.hypot(way.target.x - feet.x, way.target.z - feet.z))) ? `swam out to ${fmt(way.target)}` : `walk: to ${fmt(way.target)} did not get out`;
    case "shore":
      return (await goToCell(ctx, way.target, 6000)) ? `swam to the shore at ${fmt(way.target)}` : `shore: to ${fmt(way.target)} did not get out`;
    case "pillar": {
      const block = escapeBlock(bot);
      if (!block) return "pillar: no blocks";
      return pillarOut(ctx, way.plan, block);
    }
    case "dig":
      return digStep(ctx, way.plan, feet);
    case "wall": {
      const block = escapeBlock(bot);
      if (!block) return "wall: no blocks";
      let walled = 0;
      for (const c of way.cells) if (await wallOff(ctx, c, escapeBlock(bot) ?? block)) walled++;
      if (walled === 0) return `wall: no face in sight to wall off the lava at ${way.cells.map(fmt).join(", ")}`;
      // The lava cut off from where it came runs dry under the bot (1.5 s a cell in the overworld). 12s: waited for only
      // while the health holds: the next hurt ends it (z11m-s8: 3.7 s of it, 18 to 9, the lava under the bot fed on over the
      // wall's top), and the next way comes.
      const h0 = bot.health;
      const t0 = Date.now();
      await waitFor(ctx, () => !inLavaNow(bot) || bot.health < h0, WALL_DRY_MS, 50);
      if (!inLavaNow(bot)) return `walled off the lava coming in (${walled} ${block}) and it ran dry`;
      return bot.health < h0 ? `wall: walled off ${walled}, the lava under the bot not dry at the next hurt (${((Date.now() - t0) / 1000).toFixed(1)} s of the wait)` : `wall: walled off ${walled}, the lava under the bot had not run dry in 3.5 s`;
    }
    case "pearl":
      return pearlOut(ctx);
    case "edge":
      return edgeOut(ctx, way.plan);
    case "away": {
      try {
        if (way.dir) await bot.look(yawToward(way.dir), 0, true);
        bot.setControlState("forward", true);
        bot.setControlState("jump", true);
        bot.setControlState("sprint", true);
        await waitFor(ctx, () => !inLavaNow(bot) && bot.entity.onGround, 1500, 50);
      } finally {
        bot.clearControlStates();
      }
      return `no footing, no way up or into the wall: pressed ${way.dir ? "away from the lava coming in" : "ahead"}`;
    }
  }
}

/** Lava in the ring round the cell, at its level or one under it (the pool's edge it stands at). */
export function lavaBeside(lookup: Lookup, cell: Vec3): boolean {
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const dy of [-1, 0]) if ((dx || dz) && isLava(lookup(cell.offset(dx, dy, dz)))) return true;
  return false;
}

/**
 * 9o: the first solid block the box (0.6 wide) meets on the straight line from `from` to `aim`, at the
 * walk's height `level` (its feet and head there), or null. A walk steers straight at its cell (goToCell):
 * a block the box meets turns it off the line, along the block's face. z9i-s3 (b2dd79b, 145.35 min): out
 * on the obsidian at a cast frame's corner, the line to the footing two cells off passed the frame's side
 * block at the feet by its corner, the middle's cells were all floored, and the box slid along the side's
 * face east over two cells of the lake, 14 health to 0.
 */
export function wallOnTheLine(lookup: Lookup, from: Vec3Like, aim: Vec3Like, level: number): Vec3 | null {
  const e = 0.001;
  const dx = aim.x - from.x;
  const dz = aim.z - from.z;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.1));
  for (let i = 1; i <= steps; i++) {
    const px = from.x + (dx * i) / steps;
    const pz = from.z + (dz * i) / steps;
    for (let x = Math.floor(px - 0.3 + e); x <= Math.floor(px + 0.3 - e); x++) {
      for (let z = Math.floor(pz - 0.3 + e); z <= Math.floor(pz + 0.3 - e); z++) {
        for (const y of [level, level + 1]) {
          const c = new Vec3(x, y, z);
          if (isSolid(lookup(c))) return c;
        }
      }
    }
  }
  return null;
}

/**
 * Where to go on to once out, or null to stay: from a cell the lava will run into (beside a source
 * just let in), or at a pool's edge (a knock-back puts the bot in again: the coordinator's r1 on the
 * line, R106, 3604 to 3622 s, out at the edge each time, a ghast's fireballs and the guard back in,
 * dead), the nearest footing within `ring` clear of both, along a straight line of floored cells with
 * no lava in them (never off a pillar into the pool round it); only clear of the run when no such one
 * is there.
 */
export function clearFooting(lookup: Lookup, feet: Vec3, from: Vec3, dimension: string, ring = 5): { cell: Vec3; ring: number; edge: boolean } | null {
  const run = lavaWillReach(lookup, feet, dimension);
  const edge = lavaBeside(lookup, feet);
  if (!run && !edge) return null;
  const safeLine = (to: Vec3): boolean => {
    const aim = to.offset(0.5, 0, 0.5);
    const steps = Math.ceil(from.distanceTo(aim) / 0.3);
    for (let i = 1; i <= steps; i++) {
      const p = from.plus(aim.minus(from).scaled(i / steps));
      const c = new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
      if (isLava(lookup(c)) || isLava(lookup(c.offset(0, 1, 0)))) return false;
      if (!isSolid(lookup(c.offset(0, -1, 0))) && !isSolid(lookup(c))) return false;
    }
    // 9o: and no block the box meets on the way, which would turn the walk off the line (z9i-s3).
    return wallOnTheLine(lookup, from, aim, Math.max(Math.floor(from.y + 0.2), to.y)) === null;
  };
  // 6z: none in water whose run carries a bot standing there into the lava (z1m-open-s7: "clear" two
  // cells up the run, which carried it back in a second after the walk ended).
  const near = footingsFromLava(lookup, feet, 1, ring).filter((f) => !lavaWillReach(lookup, f.cell, dimension) && safeLine(f.cell) && !waterPullsIntoLava(lookup, f.cell.offset(0.5, 0, 0.5)));
  const best = near.find((f) => !lavaBeside(lookup, f.cell)) ?? (run ? near[0] : undefined);
  return best ? { ...best, edge: !lavaBeside(lookup, best.cell) } : null;
}

/**
 * 6z: the lava to cover out of the lava at its edge (pure): the cell the water's run carries the box
 * into first, the cell escaped from, then the lava beside the box's cells at the feet's level and the
 * one under it (the pool's edge), the nearest first; at most `max`.
 */
export function edgeLava(lookup: Lookup, pos: Vec3Like, from: Vec3 | null, pull: WaterPull | null, max = 6): Vec3[] {
  const feetY = Math.floor(pos.y + 0.2);
  const out: Vec3[] = [];
  const seen = new Set<string>();
  const add = (c: Vec3 | null | undefined): void => {
    if (!c || seen.has(c.toString()) || !isLava(lookup(c))) return;
    seen.add(c.toString());
    out.push(c);
  };
  add(pull?.lava);
  add(from);
  const ring: Vec3[] = [];
  for (let x = Math.floor(pos.x - 0.299) - 1; x <= Math.floor(pos.x + 0.299) + 1; x++) {
    for (let z = Math.floor(pos.z - 0.299) - 1; z <= Math.floor(pos.z + 0.299) + 1; z++) {
      for (const y of [feetY - 1, feetY]) ring.push(new Vec3(x, y, z));
    }
  }
  const d = (c: Vec3): number => Math.hypot(c.x + 0.5 - pos.x, c.z + 0.5 - pos.z) + (feetY - c.y) * 0.01;
  for (const c of ring.sort((a, b) => d(a) - d(b))) add(c);
  return out.slice(0, max);
}

/**
 * Out where the lava will run or at a pool's edge: on to a footing clear of both (clearFooting).
 * 6z: first, where the water's run carries the bot back into the lava, or out of the same lava for the
 * second time within 30 s, the lava at the edge covered with carried blocks, as a player does (sneak
 * held meanwhile: the edge holds the box on the floor against the push); the walk counts only when
 * it got there, and it is to no footing the run carries back in. `until`: the escape's end. Exported for
 * 9o's server test (the walk alone, from a spot on the step-out cell).
 */
export async function clearOfTheRun(ctx: ActionContext, from: Vec3, again: boolean, until: number): Promise<string[]> {
  const { bot } = ctx;
  const lookup: Lookup = (p) => bot.blockAt(p);
  const dimension = String(bot.game?.dimension ?? "");
  const lines: string[] = [];
  const pulledNow = (): WaterPull | null => waterPullsIntoLava(lookup, bot.entity.position);
  try {
    const pull = pulledNow();
    if (pull || again) lines.push(...(await coverEdge(ctx, from, pull, Math.min(until - 1500, Date.now() + 4000))));
    // 6d: water running at the feet by the pool's edge (a pour's, mc.obsidian's) pushes towards the open
    // lava, the lower: sneak held (no step off an edge, pushed or not) until it has run dry, 3 s at most,
    // and the walk on sneaking while it is there (the server test with the pour's water standing: twice
    // a rep back in the lava a moment after the step out). 6z: also while the run still carries the box
    // in (the middle over the lava's cell, the box still in the run's last cell: no water at the feet's
    // cell, z1m-open-s7).
    const wet = (): boolean => [lavaFeet(bot), lavaFeet(bot).offset(0, 1, 0)].some((c) => bot.blockAt(c)?.name === "water");
    let sneak = false;
    if (pulledNow() || (wet() && lavaBeside(lookup, lavaFeet(bot)))) {
      bot.setControlState("sneak", true);
      await waitFor(ctx, () => !wet() && !pulledNow(), Math.max(0, Math.min(3000, until - Date.now() - 2000)), 50);
      sneak = wet() || pulledNow() !== null;
      if (!sneak) bot.setControlState("sneak", false);
    }
    const feet = lavaFeet(bot);
    const run = lavaWillReach(lookup, feet, dimension);
    const clear = clearFooting(lookup, feet, bot.entity.position, dimension, run ? 5 : 3);
    if (!clear) {
      if (run) lines.push("the lava will run where it stands, and no footing clear of it within 5");
      return lines;
    }
    const what = run ? "the lava's run" : "the pool's edge";
    // Up a run a walk makes a quarter of its way on land (6z), sneaking a third of that.
    const inWater = boxWater(lookup, bot.entity.position).length > 0;
    const limit = Math.min((1000 + 800 * clear.ring) * (sneak ? 3 : inWater ? 2 : 1), until - Date.now() - 700);
    if (limit < 600) {
      lines.push(`no time left for the walk clear of ${what} to ${fmt(clear.cell)}`);
      return lines;
    }
    say(bot, `clear of ${what}: to ${fmt(clear.cell)}`);
    const ok = (await goToCell(ctx, clear.cell, limit, sneak)) && inCell(bot, clear.cell);
    if (sneak) bot.setControlState("sneak", true);
    const p = bot.entity.position;
    lines.push(ok ? `then clear of ${what} at ${fmt(clear.cell)}${sneak ? ", sneaking in the water's run" : ""}` : `the walk clear of ${what} to ${fmt(clear.cell)} did not get there (at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}))`);
    // 6z: not there, and the run carries it in now: the lava there covered with the time left.
    const after = ok ? null : pulledNow();
    if (after && until - Date.now() > 900) lines.push(...(await coverEdge(ctx, from, after, until - 300)));
    const still = pulledNow();
    if (still) lines.push(`the water's run still carries it into the lava at ${fmt(still.lava)}`);
    return lines;
  } finally {
    bot.setControlState("sneak", false);
  }
}

/** The bot's middle in the cell (its column, the feet within 0.6 of its floor). */
function inCell(bot: Bot, c: Vec3): boolean {
  const p = bot.entity.position;
  return Math.floor(p.x) === c.x && Math.floor(p.z) === c.z && Math.abs(p.y - c.y) < 0.6;
}

/**
 * 6z: the lava at the edge covered with carried blocks, sneak held (left held: the caller lets go),
 * by `until`: the cells of edgeLava, each against a solid face beside it in sight; a cell one under
 * the feet with none in sight from where the bot stands is gone to, sneaking, until one is (over the
 * edge the side of the floor block beside the lava comes into sight, and the edge holds the box on
 * the floor: bridging's way). z1m-open-s7 died with 104 blocks carried, the lava a block from the feet.
 */
async function coverEdge(ctx: ActionContext, from: Vec3, pull: WaterPull | null, until: number): Promise<string[]> {
  const { bot } = ctx;
  const lookup: Lookup = (p) => bot.blockAt(p);
  const why = pull ? `the water's run carries it into the lava at ${fmt(pull.lava)} (${pull.blocks} blocks on)` : "out of the same lava again";
  say(bot, why);
  const first = escapeBlock(bot);
  if (!first) return [`${why}: no blocks to cover it with`];
  const cells = edgeLava(lookup, bot.entity.position, from, pull);
  if (cells.length === 0) return [];
  bot.setControlState("sneak", true);
  // The run's lava further down it: the run carries the box on to the edge, where sneak holds it.
  if (pull && !besideBox(bot.entity.position, pull.lava)) {
    await waitFor(ctx, () => besideBox(bot.entity.position, pull.lava) || !waterPullsIntoLava(lookup, bot.entity.position), Math.max(0, Math.min(until - Date.now(), 600 + 900 * pull.blocks)), 50);
  }
  const covered: Vec3[] = [];
  const missed: Vec3[] = [];
  for (const cell of cells) {
    if (!isLava(bot.blockAt(cell))) continue;
    // Only at the edge the bot stands at (never back to the lava it walked or swam out of).
    if (!besideBox(bot.entity.position, cell)) continue;
    const block = escapeBlock(bot);
    if (!block || Date.now() > until) {
      missed.push(cell);
      continue;
    }
    let ok = await wallOff(ctx, cell, block);
    if (!ok && cell.y < Math.floor(bot.entity.position.y + 0.2)) {
      await toTheEdge(ctx, cell, Math.min(1200, until - Date.now()));
      const again = escapeBlock(bot);
      if (again) ok = await wallOff(ctx, cell, again);
    }
    (ok ? covered : missed).push(cell);
  }
  if (covered.length === 0 && missed.length === 0) return [];
  const line =
    covered.length > 0
      ? `${why}: the lava at the edge covered (${covered.length} ${first} into ${covered.map(fmt).join(", ")})${missed.length ? `, not ${missed.map(fmt).join(", ")}` : ""}`
      : `${why}: the lava at the edge not covered (no face in sight at ${missed.map(fmt).join(", ")})`;
  say(bot, line);
  return [line];
}

/** The cell in the ring round a column the box at `pos` stands over (a block from it at most), at the feet's level or the one under it. */
function besideBox(pos: Vec3Like, cell: Vec3): boolean {
  const feetY = Math.floor(pos.y + 0.2);
  if (cell.y !== feetY && cell.y !== feetY - 1) return false;
  return cell.x >= Math.floor(pos.x - 0.299) - 1 && cell.x <= Math.floor(pos.x + 0.299) + 1 && cell.z >= Math.floor(pos.z - 0.299) - 1 && cell.z <= Math.floor(pos.z + 0.299) + 1;
}

/** A solid face beside the cell, in sight from the eyes, to place a block into the cell against; or null. */
function faceInto(bot: Bot, cell: Vec3): { ref: Block; face: Vec3 } | null {
  const eye = eyesOf(bot);
  for (const d of [...SIDES, new Vec3(0, 1, 0), new Vec3(0, -1, 0)]) {
    const ref = bot.blockAt(cell.plus(d));
    if (!ref || !isSolid(ref)) continue;
    const face = d.scaled(-1);
    if ("sight" in faceSight(bot.world, eye, ref.position, face)) return { ref, face };
  }
  return null;
}

/** 6z: sneaking towards the cell (level look, forward) until a face to place into it against is in sight, the feet leave the floor, or `ms`. */
export async function toTheEdge(ctx: ActionContext, cell: Vec3, ms: number): Promise<void> {
  const { bot } = ctx;
  if (ms < 150 || faceInto(bot, cell)) return;
  bot.setControlState("sneak", true);
  const t0 = Date.now();
  const from = bot.entity.position.clone();
  let why = "the time";
  try {
    const eye = eyesOf(bot);
    await bot.lookAt(new Vec3(cell.x + 0.5, eye.y, cell.z + 0.5), true);
    // The key only on the floor (the edge holds a sneaking box only there): in the air none, and on
    // again once down; off the floor for 300 ms ends it (the server test: the ground flag gone for a
    // tick in the floor's middle ended the first try).
    let airSince: number | null = null;
    bot.setControlState("forward", bot.entity.onGround);
    await waitFor(
      ctx,
      () => {
        const ground = bot.entity.onGround;
        bot.setControlState("forward", ground);
        airSince = ground ? null : (airSince ?? Date.now());
        if (inLavaNow(bot)) why = "in lava";
        else if (airSince !== null && Date.now() - airSince > 300) why = "off the floor";
        else if (ground && faceInto(bot, cell)) why = "a face in sight";
        else return false;
        return true;
      },
      ms,
      25
    );
  } finally {
    bot.setControlState("forward", false);
    const p = bot.entity.position;
    const c = bot.controlState;
    say(bot, `to the edge for ${fmt(cell)}: ${why} after ${Date.now() - t0} ms, from (${from.x.toFixed(2)}, ${from.z.toFixed(2)}) to (${p.x.toFixed(2)}, ${p.z.toFixed(2)}), yaw ${bot.entity.yaw.toFixed(2)}${c.sneak ? ", sneak" : ""}${c.back ? ", back" : ""}`);
  }
}

// ---- burn1: the fire's answer once out of the lava --------------------------------------------------------------------
//
// Toby on 2026-12-11 (the owner's own world, runs/2026-12-11_agent_Toby.jsonl at 47:52 to 48:02; docs/phases/burn1.md):
// in the lava 3.5 s, out at 5.1 health and food 16, burning, 64 cooked meals carried, no water bucket (its water lay in the world
// for the portal's cast). escape_lava then walked clear of the pool's edge and "to water": a walk of up to 6 s to the nearest water
// block within 12, here the thin end of the cast's run at the lava's lip, across the lava; it never got there, and the reaction
// held the body to its limit, 4.4 s after it was out. eat_burning (17j) could begin only then, at 0.1 health: dead in the meal.
// The owner's word of that day: after the lava the fire put out where it can be (the bucket), else straight into water where the
// body gets into it directly, and where neither is there the meal at once.

/**
 * burn1 (docs/phases/burn1.md): `order` on (the fix): out of the lava and burning, the bucket, else water the body steps into
 * directly (directWater), else the most saturating meal at once, the answer before the walk clear of the edge when the health is at
 * FIRE_FIRST_AT or under; put_out_fire's water is none whose run carries a body into lava, and after the lava it waits for the meal
 * where the water is not at hand directly (reflexes.ts). Off (the line): the walk clear first, then a walk of up to 6 s to the
 * nearest water within 12, no meal in the reaction.
 */
export const afterLavaKnobs = { order: true };
/** burn1: out of the lava at this health or under and burning, the fire's answer comes before the walk clear of the edge (a second of fire is 1 health; a meal takes 1.6 s). */
export const FIRE_FIRST_AT = 8;
/** burn1: water this near across (blocks, from the body to the cell's middle) is stepped into directly. */
export const DIRECT_WATER = 3;
/** burn1: the step into direct water takes this long at most, and the fire is waited for this long once in it. */
const DIRECT_WATER_MS = 2200;
const FIRE_OUT_MS = 600;
/** burn1: a meal is begun only with this much of the reaction left (1.6 s of eating, the hand's swap before it). */
const MEAL_MS = 1900;

export interface EscapeOptions {
  /** burn1: whether the meal is held back now (reflexes.ts: a mob in the sword's reach is fought first, 6a). */
  mealHeld?: () => boolean;
}

/**
 * burn1 (pure): the water a burning body steps into directly from `pos`, or null: a water cell at the feet's level or one under it,
 * its middle within `within` across, open over; none beside lava and none whose run carries a body standing in it into lava
 * (waterPullsIntoLava: the thin end of a run at a lava lip, and every cell up that run); the straight line to it over floored
 * cells with no lava in them and no wall on it. The nearest such.
 */
export function directWater(lookup: Lookup, pos: Vec3Like, within = DIRECT_WATER): Vec3 | null {
  const feetY = Math.floor(pos.y + 0.2);
  const from = new Vec3(pos.x, pos.y, pos.z);
  const found: Array<{ cell: Vec3; off: number }> = [];
  const r = Math.ceil(within);
  for (let x = Math.floor(pos.x) - r; x <= Math.floor(pos.x) + r; x++) {
    for (let z = Math.floor(pos.z) - r; z <= Math.floor(pos.z) + r; z++) {
      for (const y of [feetY, feetY - 1]) {
        const cell = new Vec3(x, y, z);
        const off = Math.hypot(x + 0.5 - pos.x, z + 0.5 - pos.z);
        if (off > within || lookup(cell)?.name !== "water") continue;
        // Open over: the body's cells over the water (the head's too where the water is at the feet's level).
        const over = [cell.offset(0, 1, 0), cell.offset(0, 2, 0)].slice(0, y === feetY ? 1 : 2).map((c) => lookup(c));
        if (over.some((b) => !b || isSolid(b) || isLava(b))) continue;
        if (lavaBeside(lookup, cell) || waterPullsIntoLava(lookup, cell.offset(0.5, 0, 0.5))) continue;
        found.push({ cell, off });
      }
    }
  }
  const lineClear = (to: Vec3): boolean => {
    const aim = new Vec3(to.x + 0.5, from.y, to.z + 0.5);
    const steps = Math.max(1, Math.ceil(Math.hypot(aim.x - from.x, aim.z - from.z) / 0.3));
    for (let i = 1; i <= steps; i++) {
      const p = from.plus(aim.minus(from).scaled(i / steps));
      const c = new Vec3(Math.floor(p.x), feetY, Math.floor(p.z));
      if (isLava(lookup(c)) || isLava(lookup(c.offset(0, 1, 0)))) return false;
      const under = lookup(c.offset(0, -1, 0));
      // A floor under the way, or the water itself (the step down into a pool one lower).
      if (!isSolid(under) && under?.name !== "water" && lookup(c)?.name !== "water") return false;
      if (isLava(under)) return false;
    }
    return wallOnTheLine(lookup, from, aim, feetY) === null;
  };
  return found.sort((a, b) => a.off - b.off || b.cell.y - a.cell.y).find((f) => lineClear(f.cell))?.cell ?? null;
}

/** burn1: what a burning body out of the lava has. */
export interface AfterLava {
  burning: boolean;
  /** A water bucket carried where water stays (not the Nether). */
  bucket: boolean;
  /** Water to step into directly (directWater). */
  water: boolean;
  health: number;
  /** The hunger bar. */
  food: number;
  /** A safe food carried. */
  hasFood: boolean;
}

/**
 * burn1 (pure; the owner's word of 2026-12-11): the fire's answers out of the lava, in the order they are tried, each only where
 * the one before did not put the fire out: the bucket poured at the feet, the water stepped into directly, the meal (hurt, the bar
 * under 20, food carried: a full bar with saturation heals 2 a second against the fire's 1). None when it does not burn.
 */
export function afterLavaOrder(s: AfterLava): Array<"pour" | "water" | "meal"> {
  if (!s.burning) return [];
  const order: Array<"pour" | "water" | "meal"> = [];
  if (s.bucket) order.push("pour");
  if (s.water) order.push("water");
  if (s.health < 20 && s.food < 20 && s.hasFood) order.push("meal");
  return order;
}

/** burn1: straight into the water cell (the look at it, forward), until the fire is out, the box is in it, or `ms`; whether the fire went out. */
async function intoWater(ctx: ActionContext, cell: Vec3, ms: number): Promise<boolean> {
  const { bot } = ctx;
  if (ms < 300) return false;
  const aim = new Vec3(cell.x + 0.5, bot.entity.position.y + 1.2, cell.z + 0.5);
  try {
    await bot.lookAt(aim, true);
    bot.setControlState("forward", true);
    bot.setControlState("sprint", true);
    await waitFor(
      ctx,
      () => {
        const p = bot.entity.position;
        return !burningNow(bot) || inLavaNow(bot) || (Math.floor(p.x) === cell.x && Math.floor(p.z) === cell.z && Math.hypot(p.x - aim.x, p.z - aim.z) < 0.25);
      },
      ms,
      25
    );
  } finally {
    bot.setControlState("forward", false);
    bot.setControlState("sprint", false);
  }
  if (inLavaNow(bot)) return false;
  return !burningNow(bot) || (await waitFor(ctx, () => !burningNow(bot), FIRE_OUT_MS, 25)) === true;
}

/**
 * burn1: still burning out of the lava: afterLavaOrder's answers, by `endBy` (the reaction's end). `sneak`: held through it (the
 * water's run carries the body: the edge holds a sneaking box while it eats). Returns what to add to the escape's line.
 */
async function afterLavaFire(ctx: ActionContext, endBy: number, options: EscapeOptions, sneak: boolean): Promise<string> {
  const { bot } = ctx;
  if (!burningNow(bot)) return "";
  const lookup: Lookup = (p) => bot.blockAt(p);
  const water = directWater(lookup, bot.entity.position);
  const food = chooseFood(bot, false, "saturation");
  const order = afterLavaOrder({ burning: true, bucket: mayPourWater(bot), water: water !== null, health: bot.health, food: bot.food, hasFood: food !== null });
  const tried: string[] = [];
  if (sneak) bot.setControlState("sneak", true);
  try {
    for (const answer of order) {
      if (!burningNow(bot)) break;
      if (answer === "pour") {
        // 6d: a water bucket carried puts it out where the bot stands (a player's way; 15 s of fire are 15 health).
        const poured = await pourOutFire(ctx);
        if (poured) return `; ${poured}`;
        tried.push("the water bucket could not be poured here");
      } else if (answer === "water" && water) {
        if (await intoWater(ctx, water, Math.min(DIRECT_WATER_MS, endBy - Date.now() - FIRE_OUT_MS))) return `; the fire out in the water at ${fmt(water)}`;
        tried.push(`the water at ${fmt(water)} did not put it out`);
      } else if (answer === "meal" && food) {
        if (options.mealHeld?.()) {
          tried.push("a mob in reach: no meal");
          continue;
        }
        if (endBy - Date.now() < MEAL_MS) {
          tried.push("no time left for the meal");
          continue;
        }
        const why = tried.length > 0 ? tried.join(", ") : order.includes("pour") || order.includes("water") ? "" : "no water bucket and no water to step into";
        try {
          const r = await eat(ctx, food);
          return `; still burning at health ${Math.round(bot.health)}/20${why ? ` (${why})` : ""}: ate ${r.ate}, hunger bar now ${r.food}/20`;
        } catch (error) {
          if (ctx.signal.aborted) throw error;
          tried.push("the meal did not happen");
        }
      }
    }
  } finally {
    if (sneak) bot.setControlState("sneak", false);
  }
  if (!burningNow(bot)) return "";
  return `; still burning${tried.length > 0 ? ` (${tried.join(", ")})` : order.length === 0 ? " (no water bucket, no water to step into, no meal to eat)" : ""}`;
}

/** The line before burn1 (afterLavaKnobs.order off): the carried water bucket, else a walk to water within 12. Returns what to add to the line. */
async function quench(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  if (!burningNow(bot)) return "";
  // 6d: a water bucket carried puts it out where the bot stands (a player's way; 15 s of fire are 15 health).
  if (mayPourWater(bot)) {
    const poured = await pourOutFire(ctx);
    if (poured) return `; ${poured}`;
  }
  const waterId = bot.registry.blocksByName.water?.id;
  const water = waterId === undefined ? null : bot.findBlock({ matching: waterId, maxDistance: 12 });
  if (water) {
    await runGoal(ctx, new goals.GoalBlock(water.position.x, water.position.y, water.position.z), 6000, "reach water").catch(() => undefined);
    return "; still burning: to water";
  }
  return "; still burning";
}

// ---- 6d: on fire out of the lava and the fire ------------------------------------------------------
//
// A touch of lava sets a player alight for 15 s, 1 a second, armour or not: bare,
// with a touch's 4, that is 19 of 20. The coordinator's p1 on 5m2 (R275, 27.7 and 29.9 min): two
// walks past a lava fall, each one touch shorter than the reflexes' tick, then the fire alone, no
// reflex at all (escape_lava is for the lava, out_of_fire for standing in fire); burned to death the
// second time. A player puts the fire out with water: a water bucket emptied at the feet (in the
// Nether water does not stay), else water close by.

function burningNow(bot: Bot): boolean {
  const flags = (bot.entity?.metadata as unknown[] | undefined)?.[0];
  return typeof flags === "number" && (flags & 0x01) !== 0;
}

function hasFireResistance(bot: Bot): boolean {
  const id = bot.registry.effectsByName?.FireResistance?.id;
  const effects = bot.entity?.effects as unknown as Record<number, unknown> | undefined;
  return id !== undefined && !!effects?.[id];
}

/** A water bucket carried and water that stays here (not the Nether). */
function mayPourWater(bot: Bot): boolean {
  return !/nether/.test(String(bot.game?.dimension ?? "")) && bot.inventory.items().some((i) => i.name === "water_bucket");
}

/** Water within `within` to walk into (a source or a flow at the feet's level or a block under), or null. */
function waterClose(bot: Bot, within: number): Vec3 | null {
  const id = bot.registry.blocksByName.water?.id;
  if (id === undefined) return null;
  const feet = bot.entity.position.floored();
  const lookup: Lookup = (p) => bot.blockAt(p);
  // burn1: none whose run carries a body standing in it into lava (the thin end of a run at a lava lip: Toby's nearest water).
  const found = bot
    .findBlocks({ matching: id, maxDistance: within, count: 32 })
    .filter((p) => Math.abs(p.y - feet.y) <= 1 && isOpenOver(bot, p) && !(afterLavaKnobs.order && waterPullsIntoLava(lookup, p.offset(0.5, 0, 0.5))));
  return found.sort((a, b) => a.distanceTo(feet) - b.distanceTo(feet))[0] ?? null;
}

function isOpenOver(bot: Bot, p: Vec3): boolean {
  const over = bot.blockAt(p.offset(0, 1, 0));
  return !!over && over.boundingBox === "empty" && !isLava(over);
}

const QUENCH_AGAIN_MS = 10_000;
const lastQuench = new WeakMap<Bot, number>();

/**
 * Why to put out the fire now, or null: alight out of the lava and out of fire (those have their own
 * reflexes), no fire resistance, and a water bucket carried (not in the Nether) or water within 6;
 * not again within 10 s of the last try.
 */
export function burningWithWaterAtHand(bot: Bot): string | null {
  return fireWaterAtHand(bot)?.why ?? null;
}

/**
 * burn1: burningWithWaterAtHand's words, and whether the water is at hand directly: the bucket, or water the body steps into
 * (directWater); water further off (within 6) is a walk, which after the lava waits for the meal (reflexes.ts).
 */
export function fireWaterAtHand(bot: Bot): { why: string; direct: boolean } | null {
  if (!bot.entity || !burningNow(bot) || inLavaNow(bot) || hasFireResistance(bot)) return null;
  if (Date.now() < (lastQuench.get(bot) ?? 0)) return null;
  const feet = bot.entity.position.floored();
  if ([feet, feet.offset(0, 1, 0)].some((c) => BURNING.has(bot.blockAt(c)?.name ?? ""))) return null;
  if (mayPourWater(bot)) return { why: `on fire at health ${Math.round(bot.health)}/20, a water bucket carried`, direct: true };
  const water = waterClose(bot, 6);
  if (!water) return null;
  const direct = directWater((p) => bot.blockAt(p), bot.entity.position) !== null;
  return { why: `on fire at health ${Math.round(bot.health)}/20, water ${Math.round(water.distanceTo(feet))} off`, direct };
}

/** The reaction: the fire out with the bucket at the feet (and the water back), else into water close by. */
export async function putOutFire(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  // Not again for a while only when this one did not put it out (the server test: a fire 8 s after
  // one put out was left for the rest of the 10 s).
  lastQuench.set(bot, Date.now() + QUENCH_AGAIN_MS);
  stopNavigation(bot);
  if (mayPourWater(bot)) {
    const poured = await pourOutFire(ctx);
    if (poured && !burningNow(bot)) lastQuench.delete(bot);
    if (poured) return poured;
  }
  const water = waterClose(bot, 6);
  if (!water) return burningNow(bot) ? "still burning: no water to put it out" : "the fire went out";
  await runGoal(ctx, new goals.GoalBlock(water.x, water.y, water.z), 5000, "into the water").catch((error: unknown) => {
    if (ctx.signal.aborted) throw error;
  });
  await waitFor(ctx, () => !burningNow(bot), 1000, 50);
  if (!burningNow(bot)) lastQuench.delete(bot);
  return burningNow(bot) ? `walked to the water at ${fmt(water)}, still burning` : `the fire out in the water at ${fmt(water)}`;
}

/** Water poured at the feet against the floor's top, the fire out in it, the water taken back. A line, or null when it could not pour. */
async function pourOutFire(ctx: ActionContext): Promise<string | null> {
  const { bot } = ctx;
  const feet = bot.entity.position.floored();
  const floor = bot.blockAt(feet.offset(0, -1, 0));
  const here = bot.blockAt(feet);
  if (!floor || !isSolid(floor) || !here || here.boundingBox !== "empty" || isLava(here)) return null;
  let poured = false;
  await ctx.hand.run(async () => {
    await equipUnlocked(ctx, "water_bucket");
    stopNavigation(bot);
    bot.clearControlStates();
    // The floor's top face under the feet, in sight from the eyes (looked at straight down).
    await bot.lookAt(new Vec3(bot.entity.position.x, feet.y + 0.001, bot.entity.position.z), true);
    const cursor = bot.blockAtCursor(5) as (Block & { face?: number }) | null;
    if (!cursor || !cursor.position.equals(floor.position) || cursor.face !== 1) return;
    bot.activateItem();
    poured = true;
  });
  if (!poured) return null;
  await waitFor(ctx, () => bot.blockAt(feet)?.name === "water", 1000, 25);
  const out = await waitFor(ctx, () => !burningNow(bot), 1500, 50);
  // The water back into the bucket (a source in the feet's cell).
  let back = false;
  if (bot.blockAt(feet)?.name === "water") {
    const { useOn } = await import("./use");
    back = await useOn(ctx, "bucket", feet).then(
      () => true,
      () => false
    );
  }
  return `${out ? "the fire put out with the water bucket at the feet" : "water poured at the feet, still burning"}${back ? ", the water taken back" : ", the water left"}`;
}
