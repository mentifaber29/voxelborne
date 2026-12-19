// Round 10b (docs/phases/10b.md): onto a fortress's walkways from the few bricks the bot sees of it. The owner, 2026-11-24,
// after z9x-s6 (line 8914121): the bot met its fortress on entering the Nether (bricks 34 off) and mc.findSpawner,
// called 11 times, found no spawner and the model left for the pearls. The trace and the fortress read from the seed
// (fixture 10b-z9x-fortress): its two blaze spawners stand on thrones at y 70, their floors and the bridges' lanes at 67;
// the bot searched from y 45 to 55 under them, at the foot of the castle's brick mass and under the bridge crossing,
// 300 and more bricks in sight up to y 72, no fortress floor seen from above. Its leads' levels were the median of the
// bricks seen (the columns' and the foundation's: 48), its columns tried 6 and 10 up and down from the feet, its
// stands from 4 under to 8 over that level: at (-2085, 48, -2150) it stood 22 under the west throne's spawner and gave
// the lead up. With nothing drawn within 64 it walked toward the bricks seen at their own height (the columns' feet at
// y 42 to 56) and so off the fortress, down into a basalt delta.
// A player at the foot of a brick column looks up, sees the bridge or the castle over it, and builds up beside the
// column (or digs through the netherrack beside a corridor, or down onto it from above) until on its walkways. So here:
// the walkways' level by the bricks known (their top, less the height of a room's walls), and a walk whose end is an
// open cell on the fortress's bricks at that level or higher, within reach of the bricks seen: the body's own way to
// it, which builds a tower (jump and place, as a player), digs and bridges where no way leads, under the walks' rules
// (no step into lava, none onto a column down to it). The search (spawnerSearch.ts) calls it whenever it is off the
// fortress with its bricks known near, before it looks further for the spawner.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { bridgeAcross, lavaBridgeVerdict } from "./lavaBridge";
import { FORBIDDEN, runGoal } from "./nav";
import { PILLAR_BLOCKS } from "./pillar";

/**
 * Fortresses generate with their lowest piece at y 48 (the structure moved inside 48 to 70): a lane or a corridor's
 * floor puts the feet at 49 or higher. Bricks under that are the supports' columns and the castle's foundations,
 * filled down to the ground.
 */
export const LOWEST_WALKWAY = 49;
/**
 * The walkways stand at most this far under the top of the bricks seen by them: a room's walls and roof 5 to 6 over its
 * floor, a bridge's fences 1 over its lane, its deck's underside (what is seen from below) 2 under it.
 */
export const UNDER_TOP = 6;
/** The bricks known within this of a place (side to side) are its part of the fortress. */
export const PART_NEAR = 24;
/** Bricks are kept in a grid of this many blocks side to side for their tops (the highest in each square). */
const GRID = 4;
/** An open cell on the fortress's bricks within this (side to side) of the bricks a climb is for. */
export const ONTO_RADIUS = 16;

/** A fortress's own floor blocks (no fence: its top is 1.5 high, nothing a player walks on). */
export const FORTRESS_FLOOR_BLOCK = /^(nether_bricks|cracked_nether_bricks|chiseled_nether_bricks|nether_brick_stairs|nether_brick_slab)$/;

/** The highest brick in each square of GRID (pure). */
export function brickTops(bricks: Iterable<Vec3Like>): Map<string, number> {
  const tops = new Map<string, number>();
  for (const b of bricks) {
    const key = `${Math.floor(b.x / GRID)},${Math.floor(b.z / GRID)}`;
    const top = tops.get(key);
    if (top === undefined || b.y > top) tops.set(key, b.y);
  }
  return tops;
}

/** The highest brick known within `near` (side to side) of `at`, or null (pure). */
export function topNear(tops: ReadonlyMap<string, number>, at: { x: number; z: number }, near = PART_NEAR): number | null {
  let best: number | null = null;
  const r = Math.ceil(near / GRID) + 1;
  const gx = Math.floor(at.x / GRID);
  const gz = Math.floor(at.z / GRID);
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      const top = tops.get(`${gx + dx},${gz + dz}`);
      if (top === undefined) continue;
      if (Math.hypot((gx + dx + 0.5) * GRID - at.x, (gz + dz + 0.5) * GRID - at.z) > near + GRID) continue;
      if (best === null || top > best) best = top;
    }
  }
  return best;
}

/**
 * The walkways' level by `at` (the feet's height on them, the lowest it may be): UNDER_TOP under the top of the bricks
 * known within `near`, never under LOWEST_WALKWAY; null when none is known there (pure). From the foot of z9x-s6's
 * castle the bricks in sight reach y 71 and 72 (the rooms' walls), the lanes stand at 67.
 */
export function walkwayLevel(tops: ReadonlyMap<string, number>, at: { x: number; z: number }, near = PART_NEAR): number | null {
  const top = topNear(tops, at, near);
  return top === null ? null : Math.max(LOWEST_WALKWAY, top + 1 - UNDER_TOP);
}

type CellLookup = (p: Vec3) => { name: string; boundingBox: string } | null;

function open(lookup: CellLookup, x: number, y: number, z: number): boolean {
  const b = lookup(new Vec3(x, y, z));
  return !!b && b.boundingBox === "empty" && !/lava|water|fire|portal/.test(b.name);
}

/** Whether the feet at (x, y, z) stand on the fortress's floor: a fortress block under them, the feet's and the head's cells open now (pure on the lookup). */
export function onFortressFloor(lookup: CellLookup, x: number, y: number, z: number): boolean {
  if (y < LOWEST_WALKWAY) return false;
  const floor = lookup(new Vec3(x, y - 1, z));
  if (!floor || !FORTRESS_FLOOR_BLOCK.test(floor.name)) return false;
  return open(lookup, x, y, z) && open(lookup, x, y + 1, z);
}

/** Whether the bot stands on the fortress (its floor under the feet, at LOWEST_WALKWAY or higher). */
export function standsOnFortress(bot: Bot): boolean {
  if (!bot.entity) return false;
  const p = bot.entity.position;
  const lookup: CellLookup = (c) => bot.blockAt(c);
  // The feet's cell (half blocks: a slab's or stair's top puts the feet inside the cell over it).
  const x = Math.floor(p.x);
  const z = Math.floor(p.z);
  const y = Math.floor(p.y + 0.2);
  return onFortressFloor(lookup, x, y, z) || (p.y - Math.floor(p.y) > 0.4 && onFortressFloor(lookup, x, Math.floor(p.y) + 1, z));
}

/** The walk's ends looked for this high over the level (a fortress's upper bridges and roofs). */
const ENDS_OVER = 20;
/** The ends nearest the bot the heuristic weighs (the plugin asks it for every node it weighs). */
const ENDS_WEIGHED = 24;

/**
 * The open cells on the fortress's floor (onFortressFloor), the feet at `level` to ENDS_OVER over it, within `radius` side
 * to side of the anchor, the nearest `from` first (pure on the lookup). The place's shape, read as the pathfinder reads it
 * to plan a way; where to look is the bricks the eyes saw.
 */
export function fortressEnds(lookup: CellLookup, anchor: { x: number; z: number }, level: number, radius: number, from: Vec3Like): Vec3[] {
  const out: Vec3[] = [];
  const ax = Math.floor(anchor.x);
  const az = Math.floor(anchor.z);
  for (let x = ax - radius; x <= ax + radius; x++) {
    for (let z = az - radius; z <= az + radius; z++) {
      if (Math.hypot(x - ax, z - az) > radius) continue;
      for (let y = level; y <= level + ENDS_OVER; y++) if (onFortressFloor(lookup, x, y, z)) out.push(new Vec3(x, y, z));
    }
  }
  const cost = (c: Vec3): number => Math.hypot(c.x + 0.5 - from.x, c.z + 0.5 - from.z) + Math.abs(c.y - from.y);
  return out.sort((a, b) => cost(a) - cost(b));
}

/**
 * The walk's end: one of the open cells on the fortress's floor found by the anchor (fortressEnds), still open on its
 * floor when the plan comes to it. Its heuristic: the way to the nearest of them (side to side and up or down). A
 * heuristic of the height alone was 0 on a tower's top at the level and beside the walkways (the first server rep):
 * the plugin's best node stayed the start, its partial plans were empty, and the walk ended there.
 * x, y and z name the nearest end (the walk's staging reads them; within 24 the walk is planned whole).
 */
export class GoalOntoFortress extends goals.Goal {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  private readonly ends: Set<string>;
  /** The ends nearest the walk's start (ENDS_WEIGHED), the nearest first. */
  readonly weighed: Vec3[];
  constructor(
    private readonly lookup: CellLookup,
    anchor: { x: number; z: number },
    readonly level: number,
    readonly radius: number,
    from: Vec3Like
  ) {
    super();
    const ends = fortressEnds(lookup, anchor, level, radius, from);
    this.ends = new Set(ends.map((e) => `${e.x},${e.y},${e.z}`));
    this.weighed = ends.slice(0, ENDS_WEIGHED);
    const first = ends[0] ?? new Vec3(Math.floor(anchor.x), level, Math.floor(anchor.z));
    this.x = first.x;
    this.y = first.y;
    this.z = first.z;
  }

  /** How many ends there are. */
  get count(): number {
    return this.ends.size;
  }

  heuristic(node: { x: number; y: number; z: number }): number {
    let best = Infinity;
    for (const e of this.weighed) {
      const h = Math.hypot(node.x - e.x, node.z - e.z) + Math.abs(node.y - e.y);
      if (h < best) best = h;
    }
    return best === Infinity ? 0 : best;
  }

  isEnd(node: { x: number; y: number; z: number }): boolean {
    return this.ends.has(`${node.x},${node.y},${node.z}`) && onFortressFloor(this.lookup, node.x, node.y, node.z);
  }
}

/** A gap on the way onto the fortress bridged as a player bridges (edgeGap): at most this many blocks. */
export const EDGE_GAP_MAX = 5;
/** Its far cell this near (side to side, and up or down) one of the walk's ends. */
const EDGE_GAP_NEAR = 4;

/**
 * 10b (z10a-s5, line ec38750, from 88.7 min: the bot at the end of its own lava bridge, 9 long, over a drop of 34 to the
 * lava sea, the fortress's bridge 3 to 5 west of it, every walk "no path ... found no move from here"): the planner places
 * no block over a deadly drop (nav.ts bridgeOverDropCost, 5k: such a gap is the lava bridge's, sneaking), the lava bridge
 * found no gap on its plan, and the plan's best node stayed where the bot stood. A player sneaks to the edge and places
 * the few blocks across. So: a straight gap along x or z from the feet's cell (on firm ground), its cells open at the feet
 * and the head with no floor under them, EDGE_GAP_MAX at most, to a far cell with a floor at the feet's level less 1 within
 * EDGE_GAP_NEAR of one of `ends` (the walk's ends); the shortest of the four ways. Null when none (pure on the lookup).
 */
export function edgeGap(lookup: CellLookup, feet: Vec3, ends: readonly Vec3[]): { dir: Vec3; length: number; far: Vec3 } | null {
  const solid = (c: Vec3): boolean => lookup(c)?.boundingBox === "block";
  if (!solid(feet.offset(0, -1, 0)) || ends.length === 0) return null;
  let best: { dir: Vec3; length: number; far: Vec3; off: number } | null = null;
  for (const dir of [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)]) {
    for (let n = 1; n <= EDGE_GAP_MAX + 1; n++) {
      const cell = feet.plus(dir.scaled(n));
      if (!open(lookup, cell.x, cell.y, cell.z) || !open(lookup, cell.x, cell.y + 1, cell.z)) break;
      if (!solid(cell.offset(0, -1, 0))) continue;
      const length = n - 1;
      if (length === 0) break;
      const off = Math.min(...ends.map((e) => Math.hypot(e.x - cell.x, e.z - cell.z) + Math.abs(e.y - cell.y)));
      if (off <= EDGE_GAP_NEAR && (!best || length + off < best.length + best.off)) best = { dir, length, far: cell, off };
      break;
    }
  }
  return best ? { dir: best.dir, length: best.length, far: best.far } : null;
}

/**
 * The walk onto the fortress's movements (pure on the bot's registry): a copy of `usual` (its rules shared) whose towers
 * and steps are built of what the body builds its pillars of (pillar.ts PILLAR_BLOCKS, soul sand left out), not the
 * plugin's dirt and cobblestone alone (and end stone, nav.ts): z10a-s5 carried 3 cobblestone at its bridge's end (then
 * none) with 80 cobbled deepslate and 36 to 153 netherrack, and no plan of its walks could place a block.
 */
export function accessMovements<M>(bot: Bot, usual: M): M {
  const scaffold = (usual as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks;
  const more = PILLAR_BLOCKS.filter((name) => name !== "soul_sand").map((name) => bot.registry.itemsByName[name]?.id).filter((id): id is number => id !== undefined && !scaffold.includes(id));
  const walking = Object.assign(Object.create(Object.getPrototypeOf(usual)), usual) as M;
  (walking as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [...scaffold, ...more];
  return walking;
}

export interface OntoResult {
  /** Where the bot stands at the end. */
  at: Vec3Like;
  /** The feet's rise (a climb from below), or their drop (from above): end y less start y. */
  rose: number;
  seconds: number;
}

/**
 * Onto the fortress's walkways by `anchor`: a walk (runGoal: the body's way, towers, digs and bridges where none leads)
 * to an open cell on its floor with the feet at `level` or higher, within `radius` of the anchor; no step under `lowest`
 * on the way. Throws the walk's ActionError when it does not get there.
 */
export async function ontoFortress(ctx: ActionContext, anchor: { x: number; z: number }, level: number, options: { radius?: number; timeoutMs?: number; lowest?: number } = {}): Promise<OntoResult> {
  const { bot } = ctx;
  const t0 = Date.now();
  const from = bot.entity.position.clone();
  const goal = new GoalOntoFortress((p) => bot.blockAt(p), anchor, level, options.radius ?? ONTO_RADIUS, from);
  if (goal.count === 0) {
    throw new ActionError("unreachable", `onto the fortress by (${Math.round(anchor.x)}, ${Math.round(anchor.z)}): no open cell on its floor at y ${level} or higher within ${options.radius ?? ONTO_RADIUS} of there`, { position: { x: from.x, y: from.y, z: from.z } });
  }
  const steps = (bot.pathfinder.movements as unknown as { exclusionAreasStep: Array<(block: { position?: Vec3 }) => number> }).exclusionAreasStep;
  const lowest = options.lowest ?? -Infinity;
  const noDeeper = (block: { position?: Vec3 }): number => (block.position && block.position.y < lowest - 1 ? FORBIDDEN : 0);
  steps.push(noDeeper);
  const what = `onto the fortress's walkways by (${Math.round(anchor.x)}, ${Math.round(anchor.z)}) at y ${level} or higher`;
  const usual = bot.pathfinder.movements;
  const walking = accessMovements(bot, usual);
  bot.pathfinder.setMovements(walking);
  const feetNow = (): Vec3 => new Vec3(Math.floor(bot.entity.position.x), Math.floor(bot.entity.position.y + 0.2), Math.floor(bot.entity.position.z));
  try {
    // The gap at the feet straight onto the fortress first, as a player bridges it (after 10j's merge the plugin's goto
    // waits on its search: at z10a-s5's bridge end the walk stood 20 s before it failed and the gap was bridged).
    const first = edgeGap((p) => bot.blockAt(p), feetNow(), goal.weighed);
    if (first && lavaBridgeVerdict(bot, first.length).ok) {
      const shore = feetNow();
      try {
        await bridgeAcross(ctx, { shore, dir: first.dir, length: first.length, span: first.length, far: first.far });
      } catch (error) {
        // Not across: the walk as below (it plans its own way, and tries the gap again where it stops).
        if (!(error instanceof ActionError) || error.code === "aborted" || !bot.entity) throw error;
      }
    }
    if (!standsOnFortress(bot)) {
      try {
        await runGoal(ctx, goal as unknown as goals.Goal, Math.max(5000, (options.timeoutMs ?? 60000) - (Date.now() - t0)), what);
      } catch (error) {
        // A short gap over a drop between the bot and the fortress (edgeGap): across it by the lava bridge's own routine (sneak
        // held, its verdict's conditions: health, blocks, nothing firing at it), then the walk again.
        if (!(error instanceof ActionError) || error.code === "aborted" || !bot.entity) throw error;
        const feet = feetNow();
        const gap = edgeGap((p) => bot.blockAt(p), feet, goal.weighed);
        if (!gap) throw error;
        const verdict = lavaBridgeVerdict(bot, gap.length);
        if (!verdict.ok) throw new ActionError("unreachable", `${error.message}; a gap of ${gap.length} toward the fortress from (${feet.x}, ${feet.y}, ${feet.z}), no bridge now: ${verdict.why}`, { position: { x: feet.x, y: feet.y, z: feet.z } });
        await bridgeAcross(ctx, { shore: feet, dir: gap.dir, length: gap.length, span: gap.length, far: gap.far });
        if (!standsOnFortress(bot)) await runGoal(ctx, goal as unknown as goals.Goal, Math.max(5000, (options.timeoutMs ?? 60000) - (Date.now() - t0)), what);
      }
    }
  } finally {
    const k = steps.indexOf(noDeeper);
    if (k >= 0) steps.splice(k, 1);
    if (bot.pathfinder.movements === walking) bot.pathfinder.setMovements(usual);
  }
  const p = bot.entity.position;
  if (!standsOnFortress(bot)) {
    throw new ActionError("unreachable", `onto the fortress by (${Math.round(anchor.x)}, ${Math.round(anchor.z)}): the walk ended at (${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)}), not on its floor`, { position: { x: p.x, y: p.y, z: p.z } });
  }
  return { at: { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, z: Math.round(p.z * 10) / 10 }, rose: Math.round(p.y - from.y), seconds: Math.round((Date.now() - t0) / 100) / 10 };
}
