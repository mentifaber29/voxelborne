// Round 10o2 (docs/phases/10o2.md): an ender pearl out of the lava when nothing else saves the body. The owner, 2026-11-25,
// after z10f-s3 (full iron, health 18, fell 16 into the Nether's lava sea, 16 off the shore, no block within
// reach, 2 pearls carried, dead in 6 s): "Yes, only in mortal danger": in mortal danger with no other way out (in lava,
// nothing else saves it) the body may throw a pearl to safety, also under the 14 pearls an End run keeps (pearlsKept.ts);
// everywhere else the lock stays. escape_lava (lavaEscape.ts) asks for it when its plan has no way but the blind press.
//
// Here, pure: where a pearl thrown from the eyes comes down (the server's flight of a thrown ender pearl), the landings a
// body can stand on (a dry floor, two cells of air over it, no lava at it, not at the rim of a drop into lava or one that
// kills), and the aim at the nearest that a throw reaches, robust to the throw's small spread. 10x: the teleport puts the
// thrower where the pearl was a tick before its hit, so an aim holds only when the body
// comes down on a landing from there too (arrivesOnLanding); since 10x the escape throws first whenever a pearl is
// carried (the owner's word, 2026-11-26, lavaEscape.ts planWays).
//
// Round 14v (docs/phases/14v.md), the owner, 2026-11-30, after z14f-s6: "also, the throw of the ender pearl should always
// land safely; surely the flight path can be calculated easily so that it always lands safely, or not?" It is: gravity,
// drag, the eyes' place, the speed and the
// thrower's motion, all deterministic (pearlFlight), but for one thing, the server's random spread on every throw
// (PEARL_SPREAD: each part of the unit direction plus a triangle of 0.0172, about 0.4 degrees as its deviation, up to about
// a degree, and the speed off by up to 1.7 %). z14f-s6 in the Nether's lava sea: no landing within 16, within 32 only a
// rim's, no aim held, and the first loose aim (the pitch nearest that floor's middle) came down on a landing in about half
// the spread's throws; the run's came down 1.5 off, over the lava beside the ledge, and the body fell back in. The islet's
// floors 4 to 6 off, 2.5 over the eyes, were never aimed at: from in the lava no throw comes down on their tops (it meets a
// side first), but a throw at the side of the step behind them puts the body over them (the teleport's point a tick short
// of the hit), and the line's aim asked for a floor's top. So (`spread`): a throw counts by where the teleport puts the
// body (arrivalCell), a hit on any face,
// also in the aim at a landing; an aim's throw is the middle of the area about the floor's middle (11e's middle of the run
// in pitch and yaw, the body put within AREA_REACH of the landing) unless the floor's middle has the more share; an aim
// holds when every one of SPREAD_DRAWS draws of the server's spread puts the body on a landing. The first landing whose aim
// holds is thrown at, in the order as before; with none, the aim of the most share (no longer the first loose aim); and
// the escape's look within 16, when its aim does not hold, is weighed against the look within 32 (lavaEscape.ts pearlOut).
// Off: the line.
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { isLava, isSolid, SIDES, type CellInfo, type Lookup } from "./lavaFlow";

/** A thrown pearl's speed (blocks a tick): the player's throw (1.5), the thrower's own motion added. */
export const PEARL_SPEED = 1.5;
/** Its gravity and drag a tick (a thrown item in 1.21: gravity 0.03 first, then 0.99 of the speed, then the move). */
export const PEARL_GRAVITY = 0.03;
export const PEARL_DRAG = 0.99;
/** The pearl leaves from the eyes, 0.1 lower (the thrower's eye height less 0.1). */
export const PEARL_FROM_EYES = 0.1;
/** What the landing's teleport costs (1.21: 5, as fall damage; armour does not take it). */
export const PEARL_DAMAGE = 5;
/** How far (blocks, flat) a landing is looked for, and how many ticks a flight is followed (a throw of 32 takes about 30). */
export const PEARL_REACH = 32;
/**
 * 11y: the escape's first look, at once (lavaEscape.ts pearlOut): landings within this across only. z11c-s2r2's aim within 32
 * took 753 ms in the run (bot.blockAt over some 100,000 cells, the physics held meanwhile); its landing was 11.9 off.
 */
export const QUICK_REACH = 16;
const FLIGHT_TICKS = 80;
/** The throw's spread (the server's random, about 0.4 degrees): the aim holds when the hit stays on a landing a little off. */
const SPREAD = (0.6 * Math.PI) / 180;
/** The landings tried in the order of the search (the nearest first), at most. */
const LANDINGS_TRIED = 200;
/** 11e: the fine pitches looked at between two coarse ones (a degree) that hit at or beside the floor: tenths of a degree. */
const BETWEEN_STEPS = 10;
/**
 * 11e: how far (radians, 3 degrees) and in what steps (0.2 degrees) the run of pitches coming down on a landing is followed
 * each way from an aim at a landing at a rim. z10t-s6's trench: the aim at (-581, 53, -1927), 14 off at 6.6 degrees (the
 * hit nearest the floor's middle), held with the spread of 0.6; 0.8 lower it hits the side of the trench's end step and the
 * body is put over the lava; 3 of the server's 8 throws came down 1.4 short there, 2 of them back into the lava
 * (the server's throw is off by up to about a degree, shoot's triangle of 0.0172 a component, and the body bobs).
 */
const RUN_REACH = (3 * Math.PI) / 180;
const RUN_STEP = (0.2 * Math.PI) / 180;

/** 14v: the switch (the server test's line with it off). */
export const pearlAimKnobs: { spread: boolean } = { spread: true };

/**
 * 14v: the server's spread of a thrown pearl (1.21's, with inaccuracy 1, as a player's throw
 * has it): each part of the unit direction plus triangle(0, this), not normalised again, then times
 * PEARL_SPEED, the thrower's motion added after. A part's deviation is this over the square root of 6 (0.0070, about 0.4
 * degrees across the direction), at most this (about a degree); along the direction it is the speed's, up to 1.7 %.
 */
export const PEARL_SPREAD = 0.0172275;
/** 14v: how far (blocks, each way) from a landing the area its aim's middle is looked for in reaches. */
const AREA_REACH = 2;
/** 14v: the draws of the spread an aim is judged by. */
const SPREAD_DRAW_COUNT = 64;

/**
 * 14v: SPREAD_DRAW_COUNT draws of the spread, stratified: each part takes each of its N quantiles of the triangle once (the
 * outermost at 0.875 of its reach: 98.4 % of each part's throws lie within), paired in a fixed shuffle (a seeded xorshift),
 * so an aim is judged the same way twice.
 */
export function spreadDraws(n = SPREAD_DRAW_COUNT): Vec3[] {
  const quantile = (u: number): number => (u < 0.5 ? Math.sqrt(2 * u) - 1 : 1 - Math.sqrt(2 * (1 - u))) * PEARL_SPREAD;
  let seed = 1402;
  const random = (): number => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return ((seed >>> 0) % 1_000_000) / 1_000_000;
  };
  const shuffled = (): number[] => {
    const order = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    return order;
  };
  const [xs, ys, zs] = [shuffled(), shuffled(), shuffled()];
  return Array.from({ length: n }, (_, i) => new Vec3(quantile((xs[i] + 0.5) / n), quantile((ys[i] + 0.5) / n), quantile((zs[i] + 0.5) / n)));
}
const SPREAD_DRAWS = spreadDraws();

/**
 * 11e: the aim moved to the middle of the run of pitches about it whose throws come down on a landing (`lands`), RUN_REACH
 * each way at most, in RUN_STEP; the aim as it was when the middle's own throw does not (or hits nothing).
 */
function middleOfTheRun<T extends { pitch: number; hit: PearlHit }>(aim: T, lands: (pitch: number) => boolean, flight: (pitch: number) => PearlHit | null): T {
  let low = aim.pitch;
  while (low - RUN_STEP >= aim.pitch - RUN_REACH && lands(low - RUN_STEP)) low -= RUN_STEP;
  let high = aim.pitch;
  while (high + RUN_STEP <= aim.pitch + RUN_REACH && lands(high + RUN_STEP)) high += RUN_STEP;
  const pitch = (low + high) / 2;
  if (Math.abs(pitch - aim.pitch) < RUN_STEP / 2) return aim;
  const hit = flight(pitch);
  return hit && lands(pitch) ? { ...aim, pitch, hit } : aim;
}

/** 11e: how far past a floor's middle (across) an aim at it follows a throw: the floor's corner and a block beside it. */
const PAST_THE_FLOOR = 2.5;

/**
 * 11e: the landings an aim tries, in order: the first LANDINGS_TRIED of the search's order (without a rim first, the nearest
 * first), then the landings at a rim not among them, the nearest first, LANDINGS_TRIED more. z10t-s6 in a basalt delta,
 * the body in a lava cell set into its floor, the eyes under the tops of the blocks beside it: 1239 landings within 32,
 * 602 of them without a rim (the delta's floors beside its lava cells all have one); the 200 tried were all without one,
 * none in reach, and every landing a throw reached (east along the trench, 9 to 28 off) was at a rim: "no landing".
 */
export function landingsToTry<T extends { safe: boolean; distance: number }>(sorted: readonly T[]): T[] {
  const first = sorted.slice(0, LANDINGS_TRIED);
  const rims = sorted
    .slice(LANDINGS_TRIED)
    .filter((l) => !l.safe)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, LANDINGS_TRIED);
  return [...first, ...rims];
}

/** 11e: a throw's hit at the floor's block or one beside it (across, a level up or down): the floor's window may be near. */
function nearFloor(hit: PearlHit | null, floor: Vec3): boolean {
  return !!hit && Math.abs(hit.block.x - floor.x) <= 1 && Math.abs(hit.block.z - floor.z) <= 1 && Math.abs(hit.block.y - floor.y) <= 1;
}

const BURNING = new Set(["fire", "soul_fire"]);
const BAD_FLOOR = new Set(["magma_block", "lava", "fire", "soul_fire", "cactus", "campfire", "soul_campfire", "sweet_berry_bush", "powder_snow", "pointed_dripstone"]);

const air = (b: CellInfo | null | undefined): boolean => !!b && b.boundingBox === "empty" && !isLava(b) && !BURNING.has(b.name) && b.name !== "water";

export interface PearlHit {
  /** Where the pearl hit. */
  at: Vec3;
  /**
   * 10x: where the thrower is put: the pearl's place at the start of the tick it hit in (1.21 teleports to the pearl's
   * place a tick before, not to the hit), up to a tick's flight short of `at`; the body falls from there.
   */
  from: Vec3;
  /** The block it hit and which face. */
  block: Vec3;
  face: "top" | "side" | "bottom";
  ticks: number;
}

/** The first collision box on the segment from `a` to `b`: its fraction of the way, the block, the face's normal. */
function firstBox(lookup: Lookup, a: Vec3, b: Vec3): { t: number; block: Vec3; normal: Vec3 } | null {
  const d = b.minus(a);
  let best: { t: number; block: Vec3; normal: Vec3 } | null = null;
  for (let x = Math.floor(Math.min(a.x, b.x)); x <= Math.floor(Math.max(a.x, b.x)); x++) {
    for (let y = Math.floor(Math.min(a.y, b.y)) - 1; y <= Math.floor(Math.max(a.y, b.y)); y++) {
      for (let z = Math.floor(Math.min(a.z, b.z)); z <= Math.floor(Math.max(a.z, b.z)); z++) {
        const cell = new Vec3(x, y, z);
        const block = lookup(cell);
        if (!block || block.boundingBox !== "block") continue;
        for (const s of block.shapes ?? [[0, 0, 0, 1, 1, 1]]) {
          // The slab test: the segment's entry into the box.
          let t0 = 0;
          let t1 = 1;
          let normal: Vec3 | null = null;
          let inside = true;
          for (const [axis, lo, hi] of [
            ["x", x + s[0], x + s[3]],
            ["y", y + s[1], y + s[4]],
            ["z", z + s[2], z + s[5]]
          ] as const) {
            const p = a[axis];
            const v = d[axis];
            if (Math.abs(v) < 1e-12) {
              if (p < lo || p > hi) inside = false;
              continue;
            }
            let ta = (lo - p) / v;
            let tb = (hi - p) / v;
            let n = new Vec3(axis === "x" ? -1 : 0, axis === "y" ? -1 : 0, axis === "z" ? -1 : 0);
            if (ta > tb) {
              [ta, tb] = [tb, ta];
              n = n.scaled(-1);
            }
            if (ta > t0) {
              t0 = ta;
              normal = n;
            }
            t1 = Math.min(t1, tb);
          }
          if (!inside || t0 > t1 || !normal) continue;
          if (!best || t0 < best.t) best = { t: t0, block: cell, normal };
        }
      }
    }
  }
  return best;
}

/**
 * The flight of a pearl thrown from `from` with velocity `v` (blocks a tick), as the server moves it (1.21's thrown
 * projectile: gravity, then drag, then along its velocity to the first collision box; through lava and air alike),
 * to its hit, or null when it hits nothing within FLIGHT_TICKS or falls below `floorY`. 11e: or, with `maxFlat`, once it
 * is further than that across from `from` with no hit (its way across is a straight line, only slowed: it comes back to
 * nothing nearer; an aim at a floor need not follow it past the floor).
 */
export function pearlFlight(lookup: Lookup, from: Vec3Like, v: Vec3Like, floorY = -64, maxFlat = Infinity): PearlHit | null {
  let p = new Vec3(from.x, from.y, from.z);
  let vel = new Vec3(v.x, v.y, v.z);
  for (let tick = 1; tick <= FLIGHT_TICKS; tick++) {
    vel = new Vec3(vel.x, vel.y - PEARL_GRAVITY, vel.z).scaled(PEARL_DRAG);
    const next = p.plus(vel);
    const hit = firstBox(lookup, p, next);
    if (hit) {
      const at = p.plus(vel.scaled(hit.t));
      return { at, from: p.clone(), block: hit.block, face: hit.normal.y > 0 ? "top" : hit.normal.y < 0 ? "bottom" : "side", ticks: tick };
    }
    p = next;
    if (p.y < floorY) return null;
    if (Math.hypot(p.x - from.x, p.z - from.z) > maxFlat) return null;
  }
  return null;
}

/** The direction mineflayer's (yaw, pitch) looks (yaw 0 north, pitch up positive), as the server throws along it. */
export function lookDirection(yaw: number, pitch: number): Vec3 {
  return new Vec3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
}

/**
 * A cell a body lands in from a pearl and stands: its floor a full solid block (not magma, fire, a cactus), the cell
 * and the one over it air (no lava, fire or water), no lava beside them (it runs in at their height). Lava beside the floor's
 * block, under the feet's height, is the shore's own (a lava sea's edge): it does not come up into the cell.
 */
export function pearlLandable(lookup: Lookup, cell: Vec3): boolean {
  const floor = lookup(cell.offset(0, -1, 0));
  if (!isSolid(floor) || !floor || BAD_FLOOR.has(floor.name)) return false;
  // A floor across the whole cell, its top 0.8 up at least (soul sand's 0.875 counts; a slab, a path's edge does not).
  if (floor.shapes && floor.shapes.length > 0 && !floor.shapes.some((s) => s[4] >= 0.8 && s[0] <= 0 && s[3] >= 1 && s[2] <= 0 && s[5] >= 1)) return false;
  if (!air(lookup(cell)) || !air(lookup(cell.offset(0, 1, 0)))) return false;
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const dy of [0, 1]) if ((dx || dz) && isLava(lookup(cell.offset(dx, dy, dz)))) return false;
  return !isLava(lookup(cell.offset(0, 2, 0)));
}

/** The cell beside a landing is a rim when it is open down to lava or for more than 3 (a step off it hurts or burns). */
function rim(lookup: Lookup, cell: Vec3): boolean {
  if (isSolid(lookup(cell))) return false;
  for (let dy = 1; dy <= 4; dy++) {
    const b = lookup(cell.offset(0, -dy, 0));
    if (!b) return true;
    if (isLava(b) || BURNING.has(b.name)) return true;
    if (isSolid(b)) return false;
  }
  return true;
}

/** How far the body may fall from where the teleport puts it onto a landing (the fall's damage under 3 blocks: none). */
const ARRIVAL_DROP = 3;

/**
 * 10x: whether a body put at `from` (the teleport's point, PearlHit.from) comes down on a landing (pearlLandable): its
 * column from there down, through air only, to the first solid block within ARRIVAL_DROP under its feet, the cell over
 * that block a landing. z10n-s1's trench: a throw of 2 ticks to the floor 2.7 off hit it in its 2nd tick, and the body
 * was put where the pearl was after the 1st, over the trench, and fell back into it (2 of 4 throws on the server).
 */
export function arrivesOnLanding(lookup: Lookup, from: Vec3Like): boolean {
  return arrivalCell(lookup, from) !== null;
}

/** 14v: the landing a body put at `from` comes down in (arrivesOnLanding's read), or null where it comes down on none. */
export function arrivalCell(lookup: Lookup, from: Vec3Like): Vec3 | null {
  const x = Math.floor(from.x);
  const z = Math.floor(from.z);
  const top = Math.floor(from.y);
  if (!air(lookup(new Vec3(x, top, z))) || !air(lookup(new Vec3(x, top + 1, z)))) return null;
  for (let y = top - 1; y >= top - 1 - ARRIVAL_DROP; y--) {
    const b = lookup(new Vec3(x, y, z));
    if (isSolid(b)) return pearlLandable(lookup, new Vec3(x, y + 1, z)) ? new Vec3(x, y + 1, z) : null;
    if (!air(b)) return null;
  }
  return null;
}

export interface PearlAim {
  /** The landing cell (feet) and the floor block the pearl comes down on. */
  cell: Vec3;
  yaw: number;
  pitch: number;
  /** Where the aimed throw hits, and its flight's ticks. */
  hit: Vec3;
  /** 10x: where the teleport puts the body (the pearl's place a tick before its hit), over a landing. */
  arrive: Vec3;
  ticks: number;
  /** Flat distance from the thrower. */
  distance: number;
  /** The landing has no rim beside it (a hit a little off still stands on floor). */
  safe: boolean;
  /** The aim holds with the throw's spread (SPREAD off each way comes down on a landing too; 14v: every draw of SPREAD_DRAWS). */
  holds: boolean;
  /** 14v (the knob on): the share of the spread's draws whose throws put the body on a landing. */
  share?: number;
}

/**
 * The aim of a pearl out of the lava: the nearest landing (pearlLandable) the throw from `eyes` reaches, landings without a
 * rim beside first (z10f-s3's lava sea: the cavern's rim at its edge), within PEARL_REACH; the pitch that brings the pearl
 * down on the landing's floor (its top face, 0.2 in from its edges), and holds with the throw's spread (the pitch and the
 * yaw SPREAD off each way come down on a landing too). When no aim holds so, the first that reaches a landing at all (a
 * throw that may miss beats the lava's certain death). `motion` is the thrower's (the server adds it to the pearl's).
 * Null when no landing is reached. 11y: `reach`, the landings looked for within it across (PEARL_REACH by default; the escape's
 * first look at once takes QUICK_REACH, the nearer and fewer: an aim reads every cell of its reach). 14v (pearlAimKnobs.spread):
 * a throw counts by where its teleport puts the body, the aim is the middle of the area about the floor's middle, it holds
 * when every draw of the server's spread lands (`share` 1), and with none that holds the aim of the most share.
 */
export function aimPearl(lookup: Lookup, eyes: Vec3Like, motion: Vec3Like = { x: 0, y: 0, z: 0 }, reach = PEARL_REACH, accept: (cell: Vec3) => boolean = () => true): PearlAim | null {
  // float1 (floatingWayOut.ts): `accept`, the landings a caller takes (off a floating floor: none on another), for the aimed
  // landing and for where every throw of the spread puts the body; by default every landing.
  const arrives = (from: Vec3Like): Vec3 | null => {
    const cell = arrivalCell(lookup, from);
    return cell && accept(cell) ? cell : null;
  };
  const from = new Vec3(eyes.x, eyes.y - PEARL_FROM_EYES, eyes.z);
  const base = new Vec3(Math.floor(eyes.x), Math.floor(eyes.y), Math.floor(eyes.z));
  const found: Array<{ cell: Vec3; distance: number; safe: boolean }> = [];
  for (let dx = -reach; dx <= reach; dx++) {
    for (let dz = -reach; dz <= reach; dz++) {
      const flat = Math.hypot(dx, dz);
      if (flat > reach) continue;
      for (let dy = -3; dy <= 24; dy++) {
        const cell = base.offset(dx, dy, dz);
        if (!pearlLandable(lookup, cell) || !accept(cell)) continue;
        const safe = !SIDES.some((s) => rim(lookup, cell.plus(s)));
        found.push({ cell, distance: Math.hypot(cell.x + 0.5 - from.x, cell.y - from.y, cell.z + 0.5 - from.z), safe });
      }
    }
  }
  found.sort((a, b) => Number(b.safe) - Number(a.safe) || a.distance - b.distance);
  const onLanding = (hit: PearlHit | null): boolean => !!hit && hit.face === "top" && pearlLandable(lookup, hit.block.offset(0, 1, 0)) && arrives(hit.from) !== null;
  const throwFrom = (yaw: number, pitch: number, maxFlat = Infinity): PearlHit | null =>
    pearlFlight(lookup, from, lookDirection(yaw, pitch).scaled(PEARL_SPEED).plus(new Vec3(motion.x, motion.y, motion.z)), Math.min(from.y, base.y - 4) - 8, maxFlat);
  // 14v: the share of the spread's draws (SPREAD_DRAWS) whose throws at (yaw, pitch) put the body on a landing, wherever the
  // pearl hits; and the middle of the area of aims about one at a landing whose throws put the body on landings within
  // AREA_REACH of it (11e's middle of the run: in pitch, in yaw at that pitch, in pitch again, RUN_REACH each way at most),
  // the margin both ways against the spread kept near the landing (z10n's trench: over the flat ground along the throw the
  // run of a low throw is 2 degrees long, its middle 9 blocks further, 5 ticks more in the lava).
  const motionV = new Vec3(motion.x, motion.y, motion.z);
  const lowest = Math.min(from.y, base.y - 4) - 8;
  const shareOf = (yaw: number, pitch: number): number => {
    const d = lookDirection(yaw, pitch);
    let landed = 0;
    for (const t of SPREAD_DRAWS) {
      const hit = pearlFlight(lookup, from, d.plus(t).scaled(PEARL_SPEED).plus(motionV), lowest);
      if (hit && arrives(hit.from)) landed++;
    }
    return landed / SPREAD_DRAWS.length;
  };
  const middleOfTheArea = (yaw: number, pitch: number, cell: Vec3): { yaw: number; pitch: number } => {
    const lands = (y: number, p: number): boolean => {
      const hit = throwFrom(y, p);
      const there = hit ? arrives(hit.from) : null;
      return !!there && Math.max(Math.abs(there.x - cell.x), Math.abs(there.y - cell.y), Math.abs(there.z - cell.z)) <= AREA_REACH;
    };
    const middle = (at: number, ok: (v: number) => boolean): number => {
      let low = at;
      while (low - RUN_STEP >= at - RUN_REACH && ok(low - RUN_STEP)) low -= RUN_STEP;
      let high = at;
      while (high + RUN_STEP <= at + RUN_REACH && ok(high + RUN_STEP)) high += RUN_STEP;
      return (low + high) / 2;
    };
    const p1 = middle(pitch, (p) => lands(yaw, p));
    const y1 = middle(yaw, (y) => lands(y, p1));
    return { yaw: y1, pitch: middle(p1, (p) => lands(y1, p)) };
  };
  let loose: PearlAim | null = null;
  const tried = landingsToTry(found);
  const firstPass = Math.min(LANDINGS_TRIED, found.length);
  for (const [index, landing] of tried.entries()) {
    const floor = landing.cell.offset(0, -1, 0);
    const target = new Vec3(floor.x + 0.5, floor.y + 1, floor.z + 0.5);
    const yaw = Math.atan2(-(target.x - from.x), -(target.z - from.z));
    // 11e: a throw at this floor followed no further across than the blocks beside it (what it hits past them is no hit on
    // the floor nor near it): the same aims, the throws that overshoot cut short.
    const past = Math.hypot(target.x - from.x, target.z - from.z) + PAST_THE_FLOOR;
    let best: { pitch: number; hit: PearlHit; off: number } | null = null;
    // Coarse, then fine about the best: the pitches from 60 down to 60 up.
    const tryPitch = (pitch: number): PearlHit | null => {
      const hit = throwFrom(yaw, pitch, past);
      if (pearlAimKnobs.spread && hit && !(hit.face === "top" && hit.block.equals(floor))) {
        // 14v: a hit elsewhere (the side of a step or a wall beyond, the floor's own side) whose teleport puts the body on
        // this landing counts too, by how far over the floor's middle the body is put.
        const there = arrives(hit.from);
        if (there && there.equals(landing.cell)) {
          const off = Math.hypot(hit.from.x - target.x, hit.from.z - target.z);
          if (!best || off < best.off) best = { pitch, hit, off };
        }
        return hit;
      }
      if (!hit || hit.face !== "top" || !hit.block.equals(floor) || !arrives(hit.from)) return hit;
      const inX = hit.at.x - floor.x;
      const inZ = hit.at.z - floor.z;
      if (Math.min(inX, 1 - inX, inZ, 1 - inZ) < 0.2) return hit;
      const off = Math.hypot(inX - 0.5, inZ - 0.5);
      if (!best || off < best.off) best = { pitch, hit, off };
      return hit;
    };
    const coarse: Array<PearlHit | null> = [];
    for (let deg = -60; deg <= 60; deg += 1) coarse.push(tryPitch((deg * Math.PI) / 180));
    // 11e: a floor whose window of pitches is narrower than the coarse step (a throw from low in a hole that just clears its
    // rim, z10t-s6: 0.3 to 0.8 degrees): looked for between two coarse pitches that hit at or beside the floor's block.
    if (!best) {
      for (let i = 0; i + 1 < coarse.length && !best; i++) {
        if (!nearFloor(coarse[i], floor) && !nearFloor(coarse[i + 1], floor)) continue;
        for (let k = 1; k < BETWEEN_STEPS && !best; k++) tryPitch(((-60 + i + k / BETWEEN_STEPS) * Math.PI) / 180);
      }
    }
    if (best) {
      const coarse = (best as { pitch: number }).pitch;
      for (let k = -8; k <= 8; k++) tryPitch(coarse + (k * 0.125 * Math.PI) / 180);
    }
    if (!best) continue;
    let chosen = best as { pitch: number; hit: PearlHit; off: number };
    if (pearlAimKnobs.spread) {
      // 14v: the middle of the area about the floor's middle (its margin both ways), unless the floor's middle has the more
      // share of the spread's draws landing; the first that holds is thrown at, with none the one of the most share.
      let pick = { yaw, pitch: chosen.pitch, hit: chosen.hit, share: shareOf(yaw, chosen.pitch) };
      const middle = middleOfTheArea(yaw, chosen.pitch, landing.cell);
      if (Math.abs(middle.yaw - yaw) > 1e-9 || Math.abs(middle.pitch - chosen.pitch) > 1e-9) {
        const hit = throwFrom(middle.yaw, middle.pitch);
        if (hit && arrives(hit.from)) {
          const share = shareOf(middle.yaw, middle.pitch);
          if (share >= pick.share) pick = { ...middle, hit, share };
        }
      }
      const cell = arrives(pick.hit.from) ?? landing.cell;
      const safe = !SIDES.some((s) => rim(lookup, cell.plus(s)));
      const aim: PearlAim = { cell, yaw: pick.yaw, pitch: pick.pitch, hit: pick.hit.at, arrive: pick.hit.from, ticks: pick.hit.ticks, distance: Math.hypot(cell.x + 0.5 - from.x, cell.z + 0.5 - from.z), safe, holds: pick.share >= 1, share: pick.share };
      if (aim.holds) return aim;
      if (!loose || pick.share > (loose.share ?? 0)) loose = aim;
      continue;
    }
    // 11e: at a landing at a rim (the second 200), the pitch in the middle of the run of pitches about it that come down
    // on a landing (any), not the one nearest the floor's middle: the margin both ways against the throw's spread and the
    // body's bob in the lava.
    if (index >= firstPass) chosen = middleOfTheRun(chosen, (p) => onLanding(throwFrom(yaw, p)), (p) => throwFrom(yaw, p));
    const holds = [
      [yaw, chosen.pitch + SPREAD],
      [yaw, chosen.pitch - SPREAD],
      [yaw + SPREAD, chosen.pitch],
      [yaw - SPREAD, chosen.pitch]
    ].every(([y, p]) => onLanding(throwFrom(y, p)));
    const cell = index >= firstPass ? chosen.hit.block.offset(0, 1, 0) : landing.cell;
    const aim: PearlAim = { cell, yaw, pitch: chosen.pitch, hit: chosen.hit.at, arrive: chosen.hit.from, ticks: chosen.hit.ticks, distance: Math.hypot(cell.x + 0.5 - from.x, cell.z + 0.5 - from.z), safe: landing.safe, holds };
    if (holds) return aim;
    loose ??= aim;
  }
  return loose;
}
