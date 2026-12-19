// Round 9t (z9p-s4, 231.94 min, "walked into fire while fighting Ghast"). mc.findFortress's leg ended at a dead end on the
// lava sea's shore, a wedge between a lava stream and the sea, in the sight of a ghast 33 off over the sea that fired every
// 3 s for 36 s. The search stood there for the model's decision (twice: 3 hits, the fires under the bot), and between
// programs the step aside (8w, ghastDodge.ts) went 3 across the ghast's line and back in the same few cells of the shore,
// the ghast aiming afresh at each, each burst's fire left there, until no cell aside was clear of fire and it stood with
// the shield where it was; the burning did the rest. The owner's rule for ghasts stays: no cover, no standing, keep moving.
// What this adds is the way on when the bot has none ahead under a ghast's fire: on foot out of the ghast's sight (a ghast
// shoots only at a target it sees, and lets it go after 3 s unseen), to the nearest ground by the walk that the ghast's
// eyes do not see, clear of fire, 3 from lava, beside no drop, the way there through no fire and by no lava; with none in
// reach, back along the way the bot came as far as is clear. Not a cover to wait behind: the reaction ends there and the
// program goes on.
//
// Round 24b2 (docs/phases/24b2.md; z24e, snap-0fa94fb2, 135.5 min, "burned to death" at a soul sand valley's lava lake): the
// model's mc.wait(8000) on a basalt shelf at the lava's level, a ghast in the lake firing every 3 s with its eyes under the lava;
// 12b's wait found nowhere out of its sight ("waited where it stands"), and its bursts pushed the bot about the shelf until the
// fifth pushed it into the lava. With nowhere out of the ghast's sight, 12b's wait first steps the bot off a stand whose burst's
// push carries it over a deadly edge (lava, or a drop the health does not outlive: fightEdge.ts pushCarriesOver from the ghast's
// eyes through the stand, 10v's and 11n's reading), to the nearest stand within LEE_REACH by the walk where it does not (on the
// shelf: behind a pillar of basalt), then waits (rimWaitKnobs). A like step is ghast_away's answer to a ghast's shot heard
// through the lava (ghastDodge.ts lavaShotKnobs.lee) where nothing out of its sight is in reach: off the fireball's line too
// (LEE_OFF_LINE; the drill's first measurement: every shot so answered missed the bot, every one not answered hit it, and a hit
// on a stand whose push read clear slid the bot along a pillar back to the rim), from any stand; its fireball is not seen, so no
// hit back.
import type { Bot } from "mineflayer";
import { goals, type Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { floorGivesWay, lastGhastShot, resistanceOf, type GhastShot } from "./blastFloor";
import type { ActionContext } from "./context";
import { PUSH_KEEP, pushCarriesOver, unsafeDrop } from "./fightEdge";
import { nearestOnLine } from "./fireball";
import { bodyBox, cellClearOfFire, feetIn, firesInBox, walkToCell, type FireLookup } from "./fireWayOut";
import { noteGhastDodge } from "./ghastPin";
import { deepestDropBeside, FORBIDDEN, roundPos, runGoal } from "./nav";

/** A ghast's eyes over its feet (1.21: a ghast 4 high, its eyes at 2.6). */
export const GHAST_EYE = 2.6;
/** The fireball starts this far out from the ghast along its look. */
const MUZZLE = 4;
/** Ground out of sight is looked for within this walk (blocks: 1 a step across, 1.4 a diagonal, 0.5 more a step up). */
export const AWAY_REACH = 32;
/** No lava within this (Chebyshev, at the feet and down to 5 under) of the cell walked to: the step aside's rule (8w). */
const LAVA_CLEAR = 3;
/**
 * Nor lava this near (Chebyshev) at the cell's feet or up to 6 over them: lava runs down to it (9t's drills: the bursts at
 * the dead end let the lava stream two north of it out, and it ran down into the dip the bot had walked to, out of the
 * ghast's sight 14 off, twice).
 */
const LAVA_UPHILL = 8;
/** The way's cells: no lava within this of the feet, at the feet and the level under them. */
const WAY_LAVA = 1;
/** The deepest drop beside the cell walked to: a step down (the step aside's). */
const AWAY_DROP = 2;
/** A cell with fire beside it on the way costs this much more (the body's half width clips a fire beside). */
const FIRE_BESIDE_COST = 3;
const EYE = 1.62;
/**
 * The ghast drifts (it floats about at random): ground counts out of its sight only when hidden from its eyes and from
 * them DRIFT across either way and DRIFT up or down too (8w's ghast drill on this round's first version: walks of 2 to 7
 * to ground just hidden from a ghast 11 to 20 off, seen again at its next drift).
 */
const DRIFT = 2;
const DRIFTS: ReadonlyArray<[number, number, number]> = [[0, 0, 0], [DRIFT, 0, 0], [-DRIFT, 0, 0], [0, 0, DRIFT], [0, 0, -DRIFT], [0, DRIFT, 0], [0, -DRIFT, 0]];
/** A fireball's line: the bot this far across it is off it (blastFloor.ts OFF_LINE). */
const OFF_LINE = 2.5;
/** The bot's walking speed for the time to get off a fireball's line (a walk, 4.3 a second; the path's turns slow it). */
const WALK_SPEED = 3.5;

/** Whether `from` (a ghast's eyes) sees `to` past the blocks' shapes (the game's line of sight: collision shapes, no fluids). */
export function seesFrom(lookup: FireLookup, from: Vec3Like, to: Vec3Like): boolean {
  const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  const length = Math.hypot(d.x, d.y, d.z);
  if (length < 1e-6) return true;
  // The cells the segment passes, in order (Amanatides and Woo), each a solid one tested against its shapes.
  let x = Math.floor(from.x);
  let y = Math.floor(from.y);
  let z = Math.floor(from.z);
  const end = { x: Math.floor(to.x), y: Math.floor(to.y), z: Math.floor(to.z) };
  const step = { x: Math.sign(d.x), y: Math.sign(d.y), z: Math.sign(d.z) };
  const tDelta = { x: step.x ? Math.abs(1 / d.x) : Infinity, y: step.y ? Math.abs(1 / d.y) : Infinity, z: step.z ? Math.abs(1 / d.z) : Infinity };
  const next = (p: number, s: number, v: number): number => (s > 0 ? Math.floor(p) + 1 - p : p - Math.floor(p)) * Math.abs(1 / v);
  const tMax = { x: step.x ? next(from.x, step.x, d.x) : Infinity, y: step.y ? next(from.y, step.y, d.y) : Infinity, z: step.z ? next(from.z, step.z, d.z) : Infinity };
  for (let i = 0; i < 512; i++) {
    if (blocksSegment(lookup, x, y, z, from, d)) return false;
    if (x === end.x && y === end.y && z === end.z) return true;
    if (tMax.x <= tMax.y && tMax.x <= tMax.z) {
      if (tMax.x > 1) return true;
      x += step.x;
      tMax.x += tDelta.x;
    } else if (tMax.y <= tMax.z) {
      if (tMax.y > 1) return true;
      y += step.y;
      tMax.y += tDelta.y;
    } else {
      if (tMax.z > 1) return true;
      z += step.z;
      tMax.z += tDelta.z;
    }
  }
  return true;
}

/** Whether the solid block in (x, y, z) stands in the segment from `from` along `d` (t 0 to 1), by its shapes (a full cube with none). */
function blocksSegment(lookup: FireLookup, x: number, y: number, z: number, from: Vec3Like, d: Vec3Like): boolean {
  const b = lookup(new Vec3(x, y, z));
  if (!b || b.boundingBox !== "block") return false;
  const shapes = b.shapes && b.shapes.length > 0 ? b.shapes : [[0, 0, 0, 1, 1, 1]];
  for (const s of shapes) {
    let t0 = 0;
    let t1 = 1;
    const axes: Array<[number, number, number, number]> = [
      [from.x - x, d.x, s[0], s[3]],
      [from.y - y, d.y, s[1], s[4]],
      [from.z - z, d.z, s[2], s[5]]
    ];
    let hit = true;
    for (const [o, v, lo, hi] of axes) {
      if (Math.abs(v) < 1e-9) {
        if (o < lo || o > hi) hit = false;
        continue;
      }
      const a = (lo - o) / v;
      const b2 = (hi - o) / v;
      t0 = Math.max(t0, Math.min(a, b2));
      t1 = Math.min(t1, Math.max(a, b2));
    }
    if (hit && t0 <= t1) return true;
  }
  return false;
}

/** Whether a ghast's eyes see a body standing in `cell` (its feet at `feetY`): its eyes, its head's top or its middle. */
export function seenInCell(lookup: FireLookup, eyes: Vec3Like, cell: Vec3Like, feetY: number): boolean {
  const at = (h: number): Vec3Like => ({ x: cell.x + 0.5, y: feetY + h, z: cell.z + 0.5 });
  return seesFrom(lookup, eyes, at(EYE)) || seesFrom(lookup, eyes, at(1.75)) || seesFrom(lookup, eyes, at(0.9));
}

/** Whether the ghast's eyes, where they are or drifted by DRIFT any way, see a body standing in `cell`. */
export function seenAsItDrifts(lookup: FireLookup, eyes: Vec3Like, cell: Vec3Like, feetY: number): boolean {
  return DRIFTS.some(([dx, dy, dz]) => seenInCell(lookup, { x: eyes.x + dx, y: eyes.y + dy, z: eyes.z + dz }, cell, feetY));
}

/** The ghast's eyes for a shot: the ghast charging, else the ghast whose eyes lie nearest the fireball's line behind it, else 4 behind the fireball. */
export function ghastEyesFor(bot: Bot, shot: Pick<GhastShot, "ghast" | "from" | "dir" | "origin">): Vec3 {
  if (shot.ghast?.position) return shot.ghast.position.offset(0, GHAST_EYE, 0);
  const start = shot.origin ?? shot.from;
  const back = shot.dir.scaled(-1);
  let best: { eyes: Vec3; off: number } | null = null;
  for (const e of Object.values(bot.entities)) {
    if (e.name !== "ghast" || !e.position || e.position.distanceTo(start) > 80) continue;
    const eyes = e.position.offset(0, GHAST_EYE, 0);
    const near = nearestOnLine(start, back, eyes);
    if (near.along < -2 || near.distance > 6) continue;
    if (!best || near.distance < best.off) best = { eyes, off: near.distance };
  }
  // The fireball starts MUZZLE out from the ghast's middle, half a block over it (the eyes 0.1 over that).
  return best?.eyes ?? start.minus(shot.dir.scaled(MUZZLE)).offset(0, 0.1, 0);
}

const FIRES = new Set(["fire", "soul_fire"]);

/** A cell a body stands in: room at the feet and the head, no fire or lava there, a block under it that is not magma. */
function standable(lookup: FireLookup, c: Vec3): boolean {
  const at = lookup(c);
  const head = lookup(c.offset(0, 1, 0));
  const floor = lookup(c.offset(0, -1, 0));
  const burns = (n: string): boolean => n === "lava" || FIRES.has(n);
  return !!at && !!head && !!floor && at.boundingBox === "empty" && !burns(at.name) && head.boundingBox === "empty" && !burns(head.name) && floor.boundingBox === "block" && floor.name !== "magma_block";
}

function open(lookup: FireLookup, c: Vec3): boolean {
  const b = lookup(c);
  return !!b && b.boundingBox === "empty" && b.name !== "lava" && !FIRES.has(b.name);
}

/** Lava within `across` (Chebyshev) of the cell at its feet's level or up to 6 over it (lava that can run down to it). */
export function lavaUphill(lookup: FireLookup, cell: Vec3, across = LAVA_UPHILL): boolean {
  for (let dy = 0; dy <= 6; dy++) {
    for (let dx = -across; dx <= across; dx++) {
      for (let dz = -across; dz <= across; dz++) if (lookup(cell.offset(dx, dy, dz))?.name === "lava") return true;
    }
  }
  return false;
}

/** Lava within `across` (Chebyshev) of the cell, at its feet and down to `down` under its floor. */
export function lavaWithin(lookup: FireLookup, cell: Vec3, across: number, down = 5): boolean {
  for (let dx = -across; dx <= across; dx++) {
    for (let dz = -across; dz <= across; dz++) {
      for (let dy = 0; dy >= -down; dy--) if (lookup(cell.offset(dx, dy, dz))?.name === "lava") return true;
    }
  }
  return false;
}

export interface AwayCell {
  cell: Vec3;
  /** The walk's cost to it (blocks). */
  cost: number;
  /** The cells of the walk, from the first step to the cell. */
  path: Vec3[];
}

export interface AwayRules {
  /** The health: no cell beside a drop it does not outlive. */
  health: number;
  /** Whether the cell's floor holds a burst (blastFloor.ts floorGivesWay); all hold when not given. */
  holds?: (cell: Vec3) => boolean;
  reach?: number;
}

/**
 * The nearest ground by the walk from `here` (the feet) that the ghast's `eyes` do not see, nor see as it drifts 2 any
 * way (seenAsItDrifts): a standing cell clear of fire
 * (none in it or beside it), no lava within 3, none within 8 at or over its feet (lava that runs down to it), beside no
 * drop deeper than a step down (nor one the health does not outlive), its floor holding a burst; the walk there over standing cells (a block up, three down), none with fire in it
 * or lava beside, a cell with fire beside it dearer. Null with none within `reach`. Pure but for the lookups.
 */
export function outOfSightCell(lookup: FireLookup, here: Vec3Like, eyes: Vec3Like, rules: AwayRules): AwayCell | null {
  const reach = rules.reach ?? AWAY_REACH;
  const start = new Vec3(Math.floor(here.x), Math.floor(here.y + 0.2), Math.floor(here.z));
  const key = (c: Vec3): string => `${c.x},${c.y},${c.z}`;
  const cost = new Map<string, number>([[key(start), 0]]);
  const parent = new Map<string, Vec3 | null>([[key(start), null]]);
  const done = new Set<string>();
  const queue: Array<{ c: Vec3; cost: number }> = [{ c: start, cost: 0 }];
  const drop = Math.min(AWAY_DROP, unsafeDrop(rules.health) - 1);
  while (queue.length > 0) {
    let bi = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].cost < queue[bi].cost) bi = i;
    const { c, cost: k } = queue.splice(bi, 1)[0];
    const ck = key(c);
    if (done.has(ck)) continue;
    done.add(ck);
    if (k > 0 && standable(lookup, c) && cellClearOfFire(lookup, c) && !lavaWithin(lookup, c, LAVA_CLEAR) && deepestDropBeside(lookup as never, c) <= drop && (rules.holds?.(c) ?? true) && !seenAsItDrifts(lookup, eyes, c, feetIn(lookup, c)) && !lavaUphill(lookup, c)) {
      const path: Vec3[] = [];
      for (let p: Vec3 | null = c; p && key(p) !== key(start); p = parent.get(key(p)) ?? null) path.unshift(p);
      return { cell: c, cost: k, path };
    }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      for (const dy of [0, 1, -1, -2, -3]) {
        const n = c.offset(dx, dy, dz);
        if (!standable(lookup, n) || lavaWithin(lookup, n, WAY_LAVA, 1)) continue;
        // Up: room over the head where it stands; down: the column stepped over open from the feet's level.
        if (dy === 1 && !open(lookup, c.offset(0, 2, 0))) continue;
        if (dy < 0 && !(open(lookup, new Vec3(n.x, c.y, n.z)) && open(lookup, new Vec3(n.x, c.y + 1, n.z)))) continue;
        // A diagonal on the level only, past two open cells.
        if (dx !== 0 && dz !== 0 && (dy !== 0 || !open(lookup, c.offset(dx, 0, 0)) || !open(lookup, c.offset(0, 0, dz)) || !open(lookup, c.offset(dx, 1, 0)) || !open(lookup, c.offset(0, 1, dz)))) continue;
        const step = (dx !== 0 && dz !== 0 ? 1.41 : 1) + (dy === 1 ? 0.5 : 0) + (cellClearOfFire(lookup, n) ? 0 : FIRE_BESIDE_COST);
        const nk = k + step;
        if (nk > reach) continue;
        const kk = key(n);
        if (done.has(kk) || (cost.get(kk) ?? Infinity) <= nk) continue;
        cost.set(kk, nk);
        parent.set(kk, c);
        queue.push({ c: n, cost: nk });
      }
    }
  }
  return null;
}

/**
 * Back along the way the bot came (the reflexes' trail, the latest last): the farthest point within `reach` across that
 * is a standing cell clear of fire, no lava within 3, beside no drop deeper than a step down (10v: and `accept` holds);
 * null with none.
 */
export function backAlongTrail(lookup: FireLookup, here: Vec3Like, trail: readonly Vec3Like[], health: number, reach = 16, accept: (c: Vec3) => boolean = () => true): Vec3 | null {
  const drop = Math.min(AWAY_DROP, unsafeDrop(health) - 1);
  let best: { c: Vec3; d: number } | null = null;
  for (const p of trail.slice(-120)) {
    const c = new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
    const d = Math.hypot(c.x + 0.5 - here.x, c.z + 0.5 - here.z);
    if (d < 6 || d > reach || (best && d <= best.d)) continue;
    if (standable(lookup, c) && cellClearOfFire(lookup, c) && !lavaWithin(lookup, c, LAVA_CLEAR) && !lavaUphill(lookup, c) && deepestDropBeside(lookup as never, c) <= drop && accept(c)) best = { c, d };
  }
  return best?.c ?? null;
}

/** 11n: the trail's points this near the feet (across) are not read for fire (the bot may stand by one: its first steps away). */
const FIRE_START_OPEN = 1.5;

/**
 * 11n: the way back as far as it is clear of fire now (8w, the owner's word: once out of the fire, never back in): the trail
 * from its end (where the bot is) back to the first point a body would stand in with fire in it or beside it
 * (fireWayOut.ts cellClearOfFire); the points within FIRE_START_OPEN of `here` not read. The whole trail with none. Pure but
 * for the lookups.
 */
export function trailClearOfFire<T extends Vec3Like>(lookup: FireLookup, trail: readonly T[], here: Vec3Like): T[] {
  for (let i = trail.length - 1; i >= 0; i--) {
    const p = trail[i];
    if (Math.hypot(p.x - here.x, p.z - here.z) <= FIRE_START_OPEN) continue;
    if (!cellClearOfFire(lookup, new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z)))) return trail.slice(i + 1);
  }
  return trail.slice();
}

/**
 * 11n: the usual walking rules with every cell a body would stand in (or hold its head in) with fire in it or beside it
 * (cellClearOfFire) shut; the cells within 1 of `from` (the bot may stand by a fire: its first step away) shut only where
 * the body itself would be in a fire (no margin). A copy: the usual rules are not changed. For the way back
 * (walkOutOfGhastSight's `fireClear`): the plugin's own rules pass a fire by putting it out (nav.ts FIRE_PUNCH_COST) and a
 * body passes beside one.
 */
export function fireClearMovements(usual: Movements, lookup: FireLookup, from: Vec3Like): Movements {
  type Step = (block: { position?: Vec3 }) => number;
  const m = Object.assign(Object.create(Object.getPrototypeOf(usual)) as Movements, usual);
  const fx = Math.floor(from.x);
  const fz = Math.floor(from.z);
  const shut: Step = (block) => {
    const p = block.position;
    if (!p) return 0;
    if (Math.abs(p.x - fx) <= 1 && Math.abs(p.z - fz) <= 1) return bodyInFire(lookup, p) ? FORBIDDEN : 0;
    return cellClearOfFire(lookup, p) ? 0 : FORBIDDEN;
  };
  const steps = (usual as unknown as { exclusionAreasStep: Step[] }).exclusionAreasStep ?? [];
  (m as unknown as { exclusionAreasStep: Step[] }).exclusionAreasStep = [...steps, shut];
  return m;
}

/** 11n: whether a body standing in `cell` would be in a fire (its own box, no margin). */
function bodyInFire(lookup: FireLookup, cell: Vec3): boolean {
  const isFire = (x: number, y: number, z: number): boolean => FIRES.has(lookup(new Vec3(x, y, z))?.name ?? "");
  return firesInBox(isFire, bodyBox({ x: cell.x + 0.5, y: feetIn(lookup, cell), z: cell.z + 0.5 })).length > 0;
}

/** Whether walking the path from `here` takes the body OFF_LINE across the fireball's line before its burst (`eta` s). */
export function pathLeavesLine(here: Vec3Like, path: readonly Vec3[], shot: Pick<GhastShot, "from" | "dir" | "eta">): boolean {
  const within = Math.max(0, shot.eta - 0.3) * WALK_SPEED;
  let walked = 0;
  let last = { x: here.x, z: here.z };
  for (const c of path) {
    const p = { x: c.x + 0.5, z: c.z + 0.5 };
    walked += Math.hypot(p.x - last.x, p.z - last.z);
    if (walked > within) return false;
    if (nearestOnLine(shot.from, shot.dir, new Vec3(p.x, c.y + 0.9, p.z)).distance >= OFF_LINE) return true;
    last = p;
  }
  return false;
}

/** The ghast's line of sight to the bot where it stands (its eyes, its head's top or its middle). */
export function ghastSeesBot(bot: Bot, eyes: Vec3Like): boolean {
  const lookup: FireLookup = (p) => bot.blockAt(p);
  const p = bot.entity.position;
  return seenInCell(lookup, eyes, p.floored(), p.y);
}

/**
 * 24b2 (docs/phases/24b2.md; rimWaitKnobs; ghastDodge.ts lavaShotKnobs.lee): 12b's wait, with nowhere out of the ghast's sight,
 * first steps the bot off a stand whose burst's push carries it over a deadly edge; on/off measured in ghastSearch24b.itest.ts
 * (`rim`). Off: the line (waited where it stands).
 */
export const rimWaitKnobs = { step: true };

/** 24b2: the stand stepped to is looked for this far by the walk (24b's recommendation: the cells within 4). */
export const LEE_REACH = 4;
/** 24b2: each step of the walk to it, at most. */
const LEE_STEP_MS = 2500;
/**
 * 24b2: a lee stand for a shot heard through the lava lies this far off its fireball's line at least (the cell's middle at the
 * body's middle's height): the ball's half width 0.5 and the body's 0.3 with a margin for the walk's stop (the drill's first
 * measurement: the steps of 0.9 to 3.6 so answered, none hit).
 */
export const LEE_OFF_LINE = 1.5;

/** 24b2: a shot's line for the lee off it (the sound's place and its way to the bot's middle). */
export interface LeeLine {
  from: Vec3;
  dir: Vec3;
}

/** 24b2: whether the body standing in `cell` stands off the shot's line (LEE_OFF_LINE): behind its start, or that far across. Pure. */
export function offTheLine(line: LeeLine, cell: Vec3): boolean {
  const near = nearestOnLine(line.from, line.dir, cell.offset(0.5, 0.9, 0.5));
  return near.distance >= LEE_OFF_LINE;
}

/**
 * 24b2: whether a ghast's burst by a body standing at `feet` pushes it over a deadly edge within PUSH_KEEP: the push from the
 * ghast's `eyes` through the feet (fightEdge.ts pushCarriesOver: lava or fire at the feet's or the floor's level, a drop the health
 * does not outlive), 11n's reading of the way back's stand (ghastDodge.ts backStandClear). Pure but for the lookup.
 */
export function burstPushesOver(lookup: FireLookup, feet: Vec3Like, eyes: Vec3Like, health: number): boolean {
  return pushCarriesOver(lookup as never, feet, { x: feet.x - eyes.x, z: feet.z - eyes.z }, health, PUSH_KEEP);
}

/**
 * 24b2: the nearest stand within LEE_REACH by the walk from `here` (the feet) where a ghast's burst from its `eyes` pushes the
 * bot over no deadly edge (burstPushesOver) and its floor holds a burst (`holds`, blastFloor.ts floorGivesWay): a standing cell
 * clear of fire, beside no drop deeper than a step down, with `line` off the shot's line (offTheLine); the walk there over
 * standing cells (a block up, three down; a diagonal on the level past two open cells), none with lava or fire in it. Lava
 * beside the way and the stand is no bar here (z24e's shelf: every cell of it within 3 of the lava; a pillar of basalt holds the
 * push). Null when none is in reach. Pure but for the lookup.
 */
export function pushClearCell(lookup: FireLookup, here: Vec3Like, eyes: Vec3Like, rules: AwayRules & { line?: LeeLine }): AwayCell | null {
  const reach = rules.reach ?? LEE_REACH;
  const start = new Vec3(Math.floor(here.x), Math.floor(here.y + 0.2), Math.floor(here.z));
  const key = (c: Vec3): string => `${c.x},${c.y},${c.z}`;
  const cost = new Map<string, number>([[key(start), 0]]);
  const parent = new Map<string, Vec3 | null>([[key(start), null]]);
  const done = new Set<string>();
  const queue: Array<{ c: Vec3; cost: number }> = [{ c: start, cost: 0 }];
  const drop = Math.min(AWAY_DROP, unsafeDrop(rules.health) - 1);
  while (queue.length > 0) {
    let bi = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].cost < queue[bi].cost) bi = i;
    const { c, cost: k } = queue.splice(bi, 1)[0];
    const ck = key(c);
    if (done.has(ck)) continue;
    done.add(ck);
    if (k > 0 && standable(lookup, c) && cellClearOfFire(lookup, c) && deepestDropBeside(lookup as never, c) <= drop && (rules.holds?.(c) ?? true) && (!rules.line || offTheLine(rules.line, c)) && !burstPushesOver(lookup, { x: c.x + 0.5, y: feetIn(lookup, c), z: c.z + 0.5 }, eyes, rules.health)) {
      const path: Vec3[] = [];
      for (let p: Vec3 | null = c; p && key(p) !== key(start); p = parent.get(key(p)) ?? null) path.unshift(p);
      return { cell: c, cost: k, path };
    }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      for (const dy of [0, 1, -1, -2, -3]) {
        const n = c.offset(dx, dy, dz);
        if (!standable(lookup, n)) continue;
        if (dy === 1 && !open(lookup, c.offset(0, 2, 0))) continue;
        if (dy < 0 && !(open(lookup, new Vec3(n.x, c.y, n.z)) && open(lookup, new Vec3(n.x, c.y + 1, n.z)))) continue;
        if (dx !== 0 && dz !== 0 && (dy !== 0 || !open(lookup, c.offset(dx, 0, 0)) || !open(lookup, c.offset(0, 0, dz)) || !open(lookup, c.offset(dx, 1, 0)) || !open(lookup, c.offset(0, 1, dz)))) continue;
        const nk = k + (dx !== 0 && dz !== 0 ? 1.41 : 1) + (dy === 1 ? 0.5 : 0);
        if (nk > reach) continue;
        const kk = key(n);
        if (done.has(kk) || (cost.get(kk) ?? Infinity) <= nk) continue;
        cost.set(kk, nk);
        parent.set(kk, c);
        queue.push({ c: n, cost: nk });
      }
    }
  }
  return null;
}

/**
 * 24b2: off a stand whose burst's push from the ghast's `eyes` carries the bot over a deadly edge (burstPushesOver), to the nearest
 * one within LEE_REACH where it does not (pushClearCell), each cell of the way walked to at its middle and at rest (fireWayOut.ts
 * walkToCell, precise), as 22c's walk out past the lava. With `line` (a shot heard through the lava, on its way to the bot): from
 * any stand, to one off its line too. Its words; null when the stand reads clear already and no line is given (nothing done).
 */
export async function stepOffTheRim(ctx: ActionContext, eyes: Vec3Like, line?: LeeLine): Promise<string | null> {
  const { bot } = ctx;
  const lookup: FireLookup = (p) => bot.blockAt(p);
  const p = bot.entity.position;
  if (!bot.entity.onGround) return null;
  const over = burstPushesOver(lookup, p, eyes, bot.health);
  if (!over && !line) return null;
  const resistance = resistanceOf(bot);
  const holds = (c: Vec3): boolean => floorGivesWay((q) => bot.blockAt(q), resistance, c.offset(0.5, 0, 0.5), bot.health) === null;
  const lee = pushClearCell(lookup, p, eyes, { health: bot.health, holds, ...(line ? { line } : {}) });
  const said = over ? `its burst's push carries the bot over a deadly edge within ${PUSH_KEEP} where it stands` : "on its fireball's line";
  if (!lee) return `${said}, and no stand within ${LEE_REACH} ${line ? "off its line " : ""}where it does not`;
  const from = p.clone();
  for (const cell of lee.path) {
    const r = await walkToCell(ctx, cell, { ms: LEE_STEP_MS, sprint: false, precise: true, done: (atCell) => atCell });
    if (r !== "done") {
      const at = roundPos(bot.entity.position);
      return `${said}: the step to (${lee.cell.x}, ${lee.cell.y}, ${lee.cell.z}) stopped at (${at.x}, ${at.y}, ${at.z}) (${r})`;
    }
  }
  const at = roundPos(bot.entity.position);
  const moved = Math.round(bot.entity.position.distanceTo(from) * 10) / 10;
  return `${said}: stepped ${moved} to (${at.x}, ${at.y}, ${at.z}), ${line ? "off its line, " : ""}where ${over ? "it does not" : "its burst's push carries the bot over no deadly edge"}`;
}

/**
 * Out of the ghast's sight on foot (or back along the way the bot came, with no such ground in reach): the walk by the
 * pathfinder to the cell outOfSightCell gives, then the reaction ends (no wait there). `first`, when given, is a walk off
 * the fireball's line to do before (the step aside), for a way out of sight that does not leave the line before the
 * burst. Null when there is nowhere to go (the caller's rule stands then).
 */
export async function walkOutOfGhastSight(ctx: ActionContext, eyes: Vec3, options: { trail?: readonly Vec3Like[]; shot?: GhastShot | null; first?: (path: Vec3[]) => Promise<unknown>; backAccept?: (c: Vec3) => boolean; fireClear?: boolean; lee?: LeeLine } = {}): Promise<string | null> {
  const { bot } = ctx;
  const lookup: FireLookup = (p) => bot.blockAt(p);
  const resistance = resistanceOf(bot);
  const from = bot.entity.position.clone();
  const holds = (c: Vec3): boolean => floorGivesWay((p) => bot.blockAt(p), resistance, c.offset(0.5, 0, 0.5), bot.health) === null;
  const found = outOfSightCell(lookup, from, eyes, { health: bot.health, holds });
  // 24b2 (`lee`: a shot heard through the lava, its line; ghastDodge.ts lavaShotKnobs.lee): nothing out of its sight in reach, off
  // its line to a stand whose burst's push carries the bot over no deadly edge first, within LEE_REACH (its burst comes some 1.5 s
  // after the sound: the way back's point, 6 to 16 off, is not reached before it).
  if (!found && options.lee) {
    const lee = await stepOffTheRim(ctx, eyes, options.lee);
    if (lee && !/, and no stand within \d+ /.test(lee)) return `nowhere out of its sight: ${lee}`;
  }
  let goal: Vec3 | null = found?.cell ?? null;
  let what = "out of its sight";
  // 11n: with `fireClear` (ghast_away's), the way back only as far along the trail as it is clear of fire, and walked by
  // rules that shut the cells by a fire (fireClearMovements).
  const back = !goal && options.trail;
  if (back) {
    const trail = options.fireClear ? trailClearOfFire(lookup, options.trail as readonly Vec3Like[], from) : (options.trail as readonly Vec3Like[]);
    goal = backAlongTrail(lookup, from, trail, bot.health, undefined, options.backAccept);
    what = "back along the way it came";
  }
  if (!goal) return null;
  if (options.first && options.shot && found && !pathLeavesLine(from, found.path, options.shot)) await options.first(found.path);
  const cost = found?.cost ?? goal.distanceTo(from.floored());
  const usual = bot.pathfinder.movements;
  if (back && options.fireClear) bot.pathfinder.setMovements(fireClearMovements(usual, lookup, from));
  try {
    await runGoal(ctx, new goals.GoalBlock(goal.x, goal.y, goal.z), Math.min(14000, 3000 + cost * 450), `out of the ghast's sight`);
  } catch (error) {
    if (ctx.signal.aborted) throw error;
  } finally {
    if (back && options.fireClear) bot.pathfinder.setMovements(usual);
  }
  const at = roundPos(bot.entity.position);
  const walked = Math.round(bot.entity.position.distanceTo(from) * 10) / 10;
  const seen = ghastSeesBot(bot, eyes);
  return `${what}: walked ${walked} to (${at.x}, ${at.y}, ${at.z}) for (${goal.x}, ${goal.y}, ${goal.z}), ${Math.round(cost)} by the walk; ${seen ? "still in its sight" : "out of its sight"}`;
}

/** The last ghast's shot at the bot within `withinMs` (blastFloor.ts notes each), with the ghast's eyes; null with none. */
export function ghastFiringLately(bot: Bot, withinMs: number, now = Date.now()): { shot: GhastShot; eyes: Vec3; at: number } | null {
  const last = lastGhastShot(bot);
  if (!last || now - last.t > withinMs) return null;
  return { shot: last.shot, eyes: last.eyes ?? ghastEyesFor(bot, last.shot), at: last.t };
}

/** 12b: a ghast's shot at the bot this recent is "firing" for the model's wait (9t's findFortress decision: 5 s). */
const WAIT_FIRING_MS = 5000;
/** 12b: the walks out of a ghast's sight one wait makes at most (the ghast drifts and finds the bot again). */
const WAIT_WALKS = 3;
/** 12b: how often a wait looks for a ghast's new fire at the bot. */
const WAIT_WATCH_MS = 100;

/**
 * 12b (z11e-s1, 8.6 s before the death: the model's mc.wait(12000) "to recover from fire damage" where a ghast 40 off had just
 * hit the bot, in its sight; 2.7 s on its next fireball hit there and its burst set fire at the feet again): the model's wait
 * with a ghast firing at the bot in its sight walks out of its sight first (9t's walk, as findFortress does before the model's
 * decision; its way back by the fire rules of 11n), then waits there for the rest of the time; again (up to WAIT_WALKS) when
 * the ghast fires at the bot in its sight while it waits. No refusal (the owner: "no lock"): with nowhere out of its sight
 * in reach it waits where it is, and says so (a "ghast_wait" event in the program's result). `inner` is the wait itself (a
 * context cut by a new shot). What was done, or null.
 */
export async function waitOutOfGhastSight(ctx: ActionContext, ms: number, inner: (ctx: ActionContext, ms: number) => Promise<void>): Promise<string | null> {
  const { bot } = ctx;
  const deadline = Date.now() + ms;
  const notes: string[] = [];
  let handled = 0;
  let walks = 0;
  const firingNow = (): { eyes: Vec3; at: number } | null => {
    if (walks >= WAIT_WALKS || !bot.entity?.position) return null;
    const f = ghastFiringLately(bot, WAIT_FIRING_MS);
    return f && f.at > handled && ghastSeesBot(bot, f.eyes) ? f : null;
  };
  for (;;) {
    const f = firingNow();
    if (f) {
      walks += 1;
      // A dodge from the ghast as ghast_away's (ghastPin.ts counts them for "no way out").
      noteGhastDodge(bot);
      const off = Math.round(f.eyes.distanceTo(bot.entity.position));
      const ago = Math.round((Date.now() - f.at) / 100) / 10;
      const away = await walkOutOfGhastSight(ctx, f.eyes, { fireClear: true });
      // 24b2 (rimWaitKnobs.step; z24e): nowhere out of its sight, off a stand whose burst's push carries the bot over a deadly
      // edge first (stepOffTheRim), then the wait.
      const rim = !away && rimWaitKnobs.step ? await stepOffTheRim(ctx, f.eyes) : null;
      // Shots seen during the walk are its own.
      handled = Date.now();
      const stood = rim === null ? "waited where it stands" : / stepped [\d.]+ to /.test(rim) ? `${rim}; waited there` : `waited where it stands (${rim})`;
      const note = `a ghast ${off} off firing at the bot in its sight (${ago} s ago): ${away ? `first ${away}` : `nowhere out of its sight in reach: ${stood}`}`;
      notes.push(note);
      // In the program's events at once (a wait cut by a reflex after it says it too).
      ctx.report?.({ type: "reflex", name: "ghast_wait", detail: note });
    }
    const left = deadline - Date.now();
    if (left <= 0) break;
    const cut = new AbortController();
    const passOn = (): void => cut.abort(ctx.signal.reason);
    ctx.signal.addEventListener("abort", passOn, { once: true });
    const watch = setInterval(() => {
      if (firingNow()) cut.abort("a ghast's fire");
    }, WAIT_WATCH_MS);
    try {
      await inner({ ...ctx, signal: cut.signal }, left);
    } catch (error) {
      if (ctx.signal.aborted || !cut.signal.aborted) throw error;
    } finally {
      clearInterval(watch);
      ctx.signal.removeEventListener("abort", passOn);
    }
    if (!cut.signal.aborted) break;
  }
  return notes.length > 0 ? notes.join("; ") : null;
}
