// Round 9h (docs/phases/9h.md): off a magma floor on foot, never into lava. z7b-s6 (200.0 min, "burned to death") stood
// in findFortress on the magma of a basalt delta's trench, a lava hole in the floor two cells west of it. off_magma
// (reflexes.ts escapeBurning with fromMagma) took the nearest footing "one up" by the floored feet, diagonally across the
// basalt corner and over the lava hole, held the forward key and the jump: the bot slid along the basalt into the lava
// (19.2 to 10.2, alight for 15 s); "off it" came on the magma's corner with the body's middle over the lava (the block
// under the middle read, not the block holding the body up); findFortress put the bot back on the magma; and off_magma
// jumped 3 s in place against a step whose cell had the lava hole beside it, then stepped up on a carried block. On fire
// with no water in the Nether: dead 14 s after the lava.
// What a player does there: steps off the magma onto ground that holds no lava in it, under it, beside it or on the way
// to it, or, with none such near, puts a block under himself. So, for the magma: the floor the body stands on read from
// the blocks that hold it up (as the game reads it: the block nearest the body's middle among those under its box), the
// level from the real floor (fireWayOut.ts floorUnder), a cell reached on foot (no more than a jump up), no lava in it or
// beside it down to where a step off it would land, and a straight way to it with room (openWay) on which the body's
// middle comes no nearer a lava cell than a margin unless it moves away from one it started by; walked with fireWayOut's
// walk, a way held up for 0.75 s given up for the next cell at once; "off" only at the cell, on the ground, with no magma
// holding the body up. With no such cell (or none walked in 4 s): the caller's step up or sneak, as before.
//
// Round 25b (docs/phases/25b.md): never toward the cube. z25e (snap-dfcd9f95, 209.3 min, "tried to swim in lava to escape Magma
// Cube"; full iron with a golden helmet, a shield, an iron sword, health 19.3) stood on the magma of a basalt delta's lower
// floor, a medium magma cube (4 of 4 health, one blow of the sword) one floor down in a pocket 4 off. off_magma's nearest cell
// clear of lava was the cell beside the cube (half a block from its middle), its way inside the cube's touch for its last two
// blocks and along a lava hole in the floor a body's width east of it. The cube struck 5 times in 3 s (the shield down, as in
// every life-saving reaction), each blow pushing the bot back east off its way, and the fifth put it into the hole: 19.3 to
// 9.3, the pearl out, alight for 15 s with no water in the Nether, dead in the lava below 18 s later. The owner's word
// (2026-12-07, flee first): a way out runs away from the danger, never toward it or through it. So with magmaWayKnobs.clearOfCubes
// a cell whose stand lies within a known medium or big cube's touch and a hop (cubeFight.ts touchRadius, CUBE_HOP) is left out,
// and a way whose body comes into its touch on the way unless it goes further off it from the first step (lavaOnWay's rule for a
// lava cell the body starts beside); the cubes read again at each cell tried. The small ones as 12o (smallCubes.ts): let be.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import type { ActionContext } from "./context";
import { CUBES, cubeSize, touchRadius } from "./cubeFight";
import { type FireLookup, feetIn, floorTop, floorUnder, openWay, standableOutOfFire, walkToCell } from "./fireWayOut";
import { mobKnown } from "./mobKnown";
import { LAVA_COLUMN } from "./nav";

/** 25b (docs/phases/25b.md): `clearOfCubes` keeps the way off the magma out of a known medium or big cube's touch (off: as 9h). */
export const magmaWayKnobs = { clearOfCubes: true };

/** A body's half width (the player's box 0.6 across). */
const HALF = 0.3;
/** Rings a cell off the magma is looked for in. */
const LOOK = 5;
/** The most a cell's floor may stand over the floor the bot stands on: a jump lifts the feet 1.25. */
const MAX_RISE = 1.2;
/** Lava at the feet or the head on the way: the body's middle kept its half width and this much more from it. */
const BODY_MARGIN = HALF + 0.15;
/** A hole in the floor with lava in it on the way: the body's middle kept this far from its edge. */
const HOLE_MARGIN = 0.2;
/** Beside a stand, how far down a step off it is looked at for lava (it lands on the first block, or in the lava). */
const SLIP_DEPTH = 3;
/** The walk's time in all (the reaction's limit is 8 s; the step up after it needs about 2). */
const WALK_MS = 4000;
/** Keys held this long with the body moved under 0.15 across: the way is held up (a jump in place is no way). */
const STALL_MS = 750;
/** Cells tried at most. */
const TRIES = 4;

const isLava = (b: { name: string } | null | undefined): boolean => b?.name === "lava";
const isBlock = (b: { boundingBox: string } | null | undefined): boolean => b?.boundingBox === "block";

export interface Support {
  cell: Vec3;
  name: string;
}

/**
 * The blocks that hold the body up with its feet at `here` (those under its box whose top is the feet's height), the one
 * the game counts as stood on first (the nearest its middle: the supporting block, which a magma block hurts
 * by). Empty in the air.
 */
export function supportsUnder(lookup: FireLookup, here: Vec3Like): Support[] {
  const y = Math.floor(here.y - 1e-3);
  const out: Array<Support & { d: number }> = [];
  for (const x of new Set([Math.floor(here.x - HALF + 1e-6), Math.floor(here.x + HALF - 1e-6)])) {
    for (const z of new Set([Math.floor(here.z - HALF + 1e-6), Math.floor(here.z + HALF - 1e-6)])) {
      const cell = new Vec3(x, y, z);
      const b = lookup(cell);
      if (!isBlock(b) || Math.abs(y + floorTop(b) - here.y) > 0.05) continue;
      out.push({ cell, name: b!.name, d: (x + 0.5 - here.x) ** 2 + (y + 0.5 - here.y) ** 2 + (z + 0.5 - here.z) ** 2 });
    }
  }
  return out.sort((a, b) => a.d - b.d).map(({ cell, name }) => ({ cell, name }));
}

/** Whether the block the body stands on by the game's rule (supportsUnder's first) is magma; null in the air. */
export function standsOnMagmaFloor(lookup: FireLookup, here: Vec3Like): boolean | null {
  const first = supportsUnder(lookup, here)[0];
  return first ? first.name === "magma_block" : null;
}

/** Whether any block holding the body up is magma. */
export function magmaHoldsBody(lookup: FireLookup, here: Vec3Like): boolean {
  return supportsUnder(lookup, here).some((s) => s.name === "magma_block");
}

/** Open columns followed down (lavaUnder), by "x,y,z" of where the look began: the lava ending it, or null. */
export type ColumnMemo = Map<string, Vec3 | null>;

/**
 * 9s: the lava an open column ends in, followed down from (x, y, z) to the first block, at most LAVA_COLUMN (nav.ts, the
 * planner's own depth for a column down to lava): lava is a landing in lava however deep it lies (z9r-s3, 177.6 min: the
 * way off the magma crossed a gap in the shore whose lava lay 3 below the feet, past lavaOnWay's look of 2, to a cell
 * with the lava sea 4 below beside it, past SLIP_DEPTH; the bot dropped into the gap). Null when a block (or water, or
 * the world's end) comes first.
 */
export function lavaUnder(lookup: FireLookup, x: number, y: number, z: number, memo?: ColumnMemo): Vec3 | null {
  const key = `${x},${y},${z}`;
  if (memo?.has(key)) return memo.get(key)!;
  let found: Vec3 | null = null;
  for (let dy = 0; dy < LAVA_COLUMN; dy++) {
    const p = new Vec3(x, y - dy, z);
    const b = lookup(p);
    if (!b || b.name === "water") break;
    if (isLava(b)) {
      found = p;
      break;
    }
    if (isBlock(b)) break;
  }
  memo?.set(key, found);
  return found;
}

/**
 * Lava beside a stand where a step off it could go: in the cell or the eight round it, at the head, the feet or down to
 * where a step off would land (the first block under the feet's level, at most SLIP_DEPTH down; 9s: a column still open
 * there followed down to what ends it, lavaUnder).
 */
export function lavaBesideStand(lookup: FireLookup, cell: Vec3, memo?: ColumnMemo): boolean {
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      let open = true;
      for (let y = cell.y + 1; y >= cell.y - SLIP_DEPTH; y--) {
        const b = lookup(new Vec3(cell.x + dx, y, cell.z + dz));
        if (isLava(b)) return true;
        if (isBlock(b) && y <= cell.y) {
          open = false;
          break;
        }
      }
      if (open && lavaUnder(lookup, cell.x + dx, cell.y - SLIP_DEPTH - 1, cell.z + dz, memo)) return true;
    }
  }
  return false;
}

/** The signed distance across from (x, z) to the column (cx, cz): negative inside it, by how deep. */
function toColumn(x: number, z: number, cx: number, cz: number): number {
  const dx = Math.max(cx - x, x - (cx + 1));
  const dz = Math.max(cz - z, z - (cz + 1));
  if (dx <= 0 && dz <= 0) return Math.max(dx, dz);
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
}

/**
 * Lava on the straight way from `here` (the feet, its floor's level `level`) to the middle of `cell`: in a column the way
 * comes near, lava at the feet or the head (BODY_MARGIN off the body's middle), or in a hole in the floor (HOLE_MARGIN).
 * A lava cell the body starts that near is passed only on a way that takes it further off from the first step (the way
 * off magma by a lava pool starts beside it). 9s: a column still open 2 under the lower level is followed down to what
 * ends it (lavaUnder): lava there is a hole with lava in it as well, however deep. Returns the first such lava cell, or
 * null.
 */
export function lavaOnWay(lookup: FireLookup, here: Vec3Like, cell: Vec3, level: number, memo?: ColumnMemo): Vec3 | null {
  const to = { x: cell.x + 0.5, z: cell.z + 0.5 };
  const low = Math.min(level, cell.y);
  const high = Math.max(level, cell.y);
  const reach = BODY_MARGIN + 1;
  const lavas: Array<{ at: Vec3; margin: number }> = [];
  for (let x = Math.floor(Math.min(here.x, to.x) - reach); x <= Math.floor(Math.max(here.x, to.x) + reach); x++) {
    for (let z = Math.floor(Math.min(here.z, to.z) - reach); z <= Math.floor(Math.max(here.z, to.z) + reach); z++) {
      let open = true;
      for (let y = high + 1; y >= low - 2; y--) {
        const b = lookup(new Vec3(x, y, z));
        if (isLava(b)) {
          lavas.push({ at: new Vec3(x, y, z), margin: y >= low ? BODY_MARGIN : HOLE_MARGIN });
          open = false;
          break;
        }
        // A floor under the feet: what is under it is no way into lava.
        if (isBlock(b) && y < high) {
          open = false;
          break;
        }
      }
      const deep = open ? lavaUnder(lookup, x, low - 3, z, memo) : null;
      if (deep) lavas.push({ at: deep, margin: HOLE_MARGIN });
    }
  }
  if (lavas.length === 0) return null;
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - here.x, to.z - here.z) / 0.1));
  for (const { at, margin } of lavas) {
    const d0 = toColumn(here.x, here.z, at.x, at.z);
    for (let i = 1; i <= steps; i++) {
      const x = here.x + ((to.x - here.x) * i) / steps;
      const z = here.z + ((to.z - here.z) * i) / steps;
      const d = toColumn(x, z, at.x, at.z);
      if (d < margin && d <= d0 + 1e-6) return at;
    }
  }
  return null;
}

/** 25b: a cube the way off the magma keeps clear of: its feet, its height, and how near its middle a stand or the way may come. */
export interface CubeClear {
  x: number;
  y: number;
  z: number;
  height: number;
  /** A stand's middle no nearer than this across (its touch and a hop). */
  stand: number;
  /** The body's middle on the way no nearer than this across (its touch), unless it goes further off from the first step. */
  way: number;
}

/** 25b: a cube's hop past its touch (a medium one leaps about a block at a time, a big one more; a stand kept this far past it). */
const CUBE_HOP = 1;
/** 25b: the cubes read within this of the bot's feet. */
const CUBE_LOOK = 12;
/** 25b: a cube counts where its box and the body's (1.8 high) come within this of each other up or down (a hop up or down). */
const CUBE_BAND = 1;
const BODY_HEIGHT = 1.8;

/** 25b: whether a cube of `c` reaches a body with its feet between `low` and `high` (by height). */
function cubeLevelWith(c: CubeClear, low: number, high: number): boolean {
  return c.y < high + BODY_HEIGHT + CUBE_BAND && c.y + c.height > low - CUBE_BAND;
}

/** 25b: a cube whose touch and hop take in the stand at the middle of `cell` with the feet at `feet`, or null. */
export function cubeAtStand(cubes: ReadonlyArray<CubeClear>, cell: Vec3, feet: number): CubeClear | null {
  for (const c of cubes) {
    if (!cubeLevelWith(c, feet, feet)) continue;
    if (Math.hypot(cell.x + 0.5 - c.x, cell.z + 0.5 - c.z) < c.stand) return c;
  }
  return null;
}

/**
 * 25b: a cube whose touch the body's middle comes into on the straight way from `here` (the feet) to the middle of `cell` (its
 * feet at `feet`), unless the way takes it further off that cube from the first step (a body in the touch at the start may only
 * go away), or null.
 */
export function cubeOnWay(cubes: ReadonlyArray<CubeClear>, here: Vec3Like, cell: Vec3, feet: number): CubeClear | null {
  const to = { x: cell.x + 0.5, z: cell.z + 0.5 };
  const low = Math.min(here.y, feet);
  const high = Math.max(here.y, feet);
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - here.x, to.z - here.z) / 0.1));
  for (const c of cubes) {
    if (!cubeLevelWith(c, low, high)) continue;
    const d0 = Math.hypot(here.x - c.x, here.z - c.z);
    for (let i = 1; i <= steps; i++) {
      const x = here.x + ((to.x - here.x) * i) / steps;
      const z = here.z + ((to.z - here.z) * i) / steps;
      const d = Math.hypot(x - c.x, z - c.z);
      if (d < c.way && d <= d0 + 1e-6) return c;
    }
  }
  return null;
}

/** 25b: the medium and big cubes (cubeFight.ts CUBES, size 2 or more) within CUBE_LOOK of the bot that it knows of (mobKnown.ts). */
export function cubesToClear(bot: Bot, now = Date.now()): CubeClear[] {
  const feet = bot.entity?.position;
  if (!feet) return [];
  const out: CubeClear[] = [];
  for (const e of Object.values(bot.entities) as Entity[]) {
    if (!e?.position || e === bot.entity || !CUBES.has(e.name ?? "")) continue;
    const size = cubeSize(e);
    if (size < 2 || e.position.distanceTo(feet) > CUBE_LOOK || !mobKnown(bot, e, now)) continue;
    const touch = touchRadius(size);
    out.push({ x: e.position.x, y: e.position.y, z: e.position.z, height: 0.52 * size, stand: touch + CUBE_HOP, way: touch });
  }
  return out;
}

export interface MagmaWayOff {
  cell: Vec3;
  ring: number;
  /** The cell's floor over the floor the bot stands on (a jump for more than 0.6). */
  rise: number;
}

/**
 * The cell to step to off the magma from `here` (the feet), or null with none: a stand out of fire and lava over a floor
 * that is a block and not magma (standableOutOfFire), at most a jump up from the real floor under the body, no lava
 * beside it (lavaBesideStand), a straight way with room (openWay) and no lava on it (lavaOnWay); the nearest by the way's
 * length, a level up or down counting half a block. `given` (cells as "(x, y, z)") are left out: ways held up before.
 * 25b: `cubes` (cubesToClear's) too: a stand within one's touch and hop (cubeAtStand), a way into its touch (cubeOnWay).
 * Pure but for the lookups, for the tests.
 */
export function wayOffMagma(lookup: FireLookup, here: Vec3Like, given: Set<string> = new Set(), look = LOOK, cubes: ReadonlyArray<CubeClear> = []): MagmaWayOff | null {
  const floor = floorUnder(lookup, here);
  const level = floor ? floor.level : Math.floor(here.y + 0.2);
  const feetFrom = floor ? floor.top : here.y;
  const fx = Math.floor(here.x);
  const fz = Math.floor(here.z);
  const memo: ColumnMemo = new Map();
  let best: (MagmaWayOff & { cost: number }) | null = null;
  for (let r = 1; r <= look; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        for (let dy = -1; dy <= 1; dy++) {
          const cell = new Vec3(fx + dx, level + dy, fz + dz);
          if (given.has(cell.toString())) continue;
          const cost = Math.hypot(cell.x + 0.5 - here.x, cell.z + 0.5 - here.z) + Math.abs(dy) * 0.5;
          if (best && cost >= best.cost) continue;
          if (!standableOutOfFire(lookup, cell)) continue;
          const feet = feetIn(lookup, cell);
          const rise = feet - feetFrom;
          if (rise > MAX_RISE) continue;
          if (cubes.length > 0 && cubeAtStand(cubes, cell, feet)) continue;
          if (lavaBesideStand(lookup, cell, memo)) continue;
          if (!openWay(lookup, here, cell, level)) continue;
          if (lavaOnWay(lookup, here, cell, level, memo)) continue;
          if (cubes.length > 0 && cubeOnWay(cubes, here, cell, feet)) continue;
          best = { cell, ring: r, rise, cost };
        }
      }
    }
  }
  if (!best) return null;
  const { cell, ring, rise } = best;
  return { cell, ring, rise };
}

/**
 * The walk off the magma: to the cell wayOffMagma gives, by fireWayOut's walk (the look on its middle, no sprint, the jump
 * where the floor ahead rises more than a step), a way held up STALL_MS given up for the next cell at once, at most TRIES
 * cells in WALK_MS. Off only at the cell, on the ground, no magma under the body by the game's rule and not in lava.
 * `inLava` is the caller's (the server's rule, lavaEscape.ts inLavaNow). Every key let go at the end.
 */
export async function stepOffMagma(ctx: ActionContext, inLava: () => boolean): Promise<{ off: boolean; text: string }> {
  const { bot } = ctx;
  const lookup: FireLookup = (p) => bot.blockAt(p);
  const start = Date.now();
  const deadline = start + WALK_MS;
  const given = new Set<string>();
  const told: string[] = [];
  const offNow = (): boolean => bot.entity.onGround && standsOnMagmaFloor(lookup, bot.entity.position) === false && !inLava();
  for (let tries = 0; tries < TRIES && Date.now() < deadline - 300 && !inLava(); tries++) {
    const from = bot.entity.position.clone();
    // 25b: the cubes where they are now, at each cell tried.
    const cubes = magmaWayKnobs.clearOfCubes ? cubesToClear(bot) : [];
    const way = wayOffMagma(lookup, from, given, LOOK, cubes);
    if (!way) {
      if (tries === 0) told.push(`no cell off it clear of lava${cubes.length > 0 ? ` and of the ${cubes.length > 1 ? `${cubes.length} cubes'` : "cube's"} touch` : ""} within 5`);
      break;
    }
    const walked = await walkToCell(ctx, way.cell, {
      ms: deadline - Date.now(),
      sprint: false,
      stallMs: STALL_MS,
      // 9s: a step the guard holds back (it would miss its landing) ends the walk there, the drift held.
      edgeStops: true,
      done: (atCell) => atCell && offNow(),
      stale: () => !standableOutOfFire(lookup, way.cell) || inLava()
    });
    tellWay(bot, { from: roundTo(from), cell: way.cell.toString(), ring: way.ring, rise: Number(way.rise.toFixed(2)), walked, at: roundTo(bot.entity.position) });
    told.push(`the way to ${way.cell} ${walked === "done" ? "walked" : walked === "time" ? "not walked in time" : walked === "edge" ? "held at an edge (the step would miss its landing)" : "held up"}`);
    if (walked === "done") break;
    given.add(way.cell.toString());
  }
  const secs = ((Date.now() - start) / 1000).toFixed(1);
  const off = offNow();
  return { off, text: `${told.join("; ") || "no way"}, ${secs} s` };
}

const roundTo = (p: Vec3): string => `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`;

/** Each way off the magma and how its walk ended, for the trace and the tests (a bot event; nothing in the body listens). */
function tellWay(bot: Bot, data: Record<string, unknown>): void {
  try {
    (bot as unknown as { emit(event: string, data: unknown): void }).emit("magma_way", data);
  } catch {
    // the trace's trouble only
  }
}
