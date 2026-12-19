// The break-off's memory (5n, the owner's note on the walls and the cobblestone heaps): in 5l's runs H
// to M it walled the bot in 30 times, 1 to 9 times a life, four of them at health 16 with no health
// lost in the 10 s before ("health 16/20, 4 shooters in sight"), each a new set of up to 8 blocks a
// few blocks from the last; 33 to 166 of the bot's cobblestone stood round each fortress at the end.
// Now it breaks off on real loss (health falling fast, or low: the low-health branch as before), and
// steps back into the walls of an earlier break-off near by instead of building new ones.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";

/** Health lost this fast (the sum of the drops within FAST_LOSS_MS) is a reason to break off at any health up to 16. */
export const FAST_LOSS = 6;
export const FAST_LOSS_MS = 5000;
/** Drops kept this long. */
const KEEP_MS = 30_000;

const drops = new WeakMap<Bot, Array<{ t: number; d: number }>>();

/** Notes each fall of the bot's health (install once, with the reflexes). */
export function watchHealthLoss(bot: Bot): void {
  if (drops.has(bot)) return;
  const list: Array<{ t: number; d: number }> = [];
  drops.set(bot, list);
  let last = bot.health;
  bot.on("health", () => {
    const now = Date.now();
    // A respawn is no loss: the health jumps up, the next drop counts from there.
    if (bot.health < last - 0.01) list.push({ t: now, d: last - bot.health });
    last = bot.health;
    while (list.length > 0 && now - list[0].t > KEEP_MS) list.shift();
  });
  bot.on("death", () => {
    list.length = 0;
  });
}

/** The sum of the drops within `ms` before `now` (pure, for the tests). */
export function lossWithin(list: ReadonlyArray<{ t: number; d: number }>, ms: number, now: number): number {
  let sum = 0;
  for (const e of list) if (now - e.t <= ms) sum += e.d;
  return Math.round(sum * 10) / 10;
}

/** The health the bot lost in the last `ms`. */
export function healthLost(bot: Bot, ms = FAST_LOSS_MS): number {
  return lossWithin(drops.get(bot) ?? [], ms, Date.now());
}

/**
 * 19c (caveFlight.ts, the owner's "already taken damage several times"): how often the health fell by `least` or more within `ms`
 * before `now` (pure, for the tests). On z19c-s3's place the defend's blows taken with the shield in use came with no blow the
 * server names to the client in some reps (threats.ts recentHits missed the defend's two: the dig-in came at the fourth held flight,
 * 4 health later): the falls count them.
 */
export function hurtsIn(list: ReadonlyArray<{ t: number; d: number }>, ms: number, now: number, least = 1): number {
  return list.filter((e) => now - e.t <= ms && e.d >= least).length;
}

/** 19c: how often the bot's health fell by 1 or more in the last `ms` (hurtsIn). */
export function hurtsWithin(bot: Bot, ms: number): number {
  return hurtsIn(drops.get(bot) ?? [], ms, Date.now());
}

/** A cell an earlier break-off walled the bot in at (its feet). */
export interface WalledCell {
  x: number;
  y: number;
  z: number;
  dimension: string;
  at: number;
}

/** An earlier break-off's cell this near (across, and within 2 up or down) is walked back into. */
export const REUSE_WITHIN = 8;
/** ...when this many of its 8 walls (four sides at the feet and the head) still stand. */
export const REUSE_MIN_WALLS = 4;
const MAX_CELLS = 24;
const cells = new WeakMap<Bot, WalledCell[]>();

export function walledCells(bot: Bot): WalledCell[] {
  let list = cells.get(bot);
  if (!list) cells.set(bot, (list = []));
  return list;
}

function dimensionOf(bot: Bot): string {
  return String(bot.game?.dimension ?? "").replace(/^minecraft:/, "");
}

/** Remembers the cell a break-off walled the bot in at. */
export function noteWalledCell(bot: Bot, feet: { x: number; y: number; z: number }): void {
  const list = walledCells(bot);
  const dimension = dimensionOf(bot);
  const at = list.findIndex((c) => c.x === feet.x && c.y === feet.y && c.z === feet.z && c.dimension === dimension);
  if (at >= 0) list.splice(at, 1);
  list.push({ x: feet.x, y: feet.y, z: feet.z, dimension, at: Date.now() });
  if (list.length > MAX_CELLS) list.splice(0, list.length - MAX_CELLS);
}

type Lookup = (p: Vec3) => { name: string; boundingBox: string } | null;

const SIDES: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DANGER = new Set(["lava", "fire", "soul_fire", "magma_block"]);

/** How many of the 8 wall cells round `cell` (four sides, feet and head) are solid. */
export function wallsStanding(blockAt: Lookup, cell: Vec3): number {
  let n = 0;
  for (const [dx, dz] of SIDES) for (const dy of [0, 1]) if (blockAt(cell.offset(dx, dy, dz))?.boundingBox === "block") n += 1;
  return n;
}

/**
 * The nearest earlier break-off cell to step back into from `feet`: in this dimension, within
 * REUSE_WITHIN across and 2 up or down, its feet and head cells open (no lava or fire in them), a
 * solid floor that is not magma, and REUSE_MIN_WALLS or more of its walls still standing. Null
 * when the bot stands in one already or none is near.
 */
export function reusableCell(list: readonly WalledCell[], blockAt: Lookup, feet: Vec3, dimension: string): { cell: Vec3; walls: number; distance: number } | null {
  let best: { cell: Vec3; walls: number; distance: number } | null = null;
  for (const c of list) {
    if (c.dimension !== dimension) continue;
    const cell = new Vec3(c.x, c.y, c.z);
    if (cell.equals(feet)) return null;
    const across = Math.hypot(cell.x - feet.x, cell.z - feet.z);
    if (across > REUSE_WITHIN || Math.abs(cell.y - feet.y) > 2) continue;
    const body = [blockAt(cell), blockAt(cell.offset(0, 1, 0))];
    if (body.some((b) => !b || b.boundingBox !== "empty" || DANGER.has(b.name))) continue;
    const floor = blockAt(cell.offset(0, -1, 0));
    if (!floor || floor.boundingBox !== "block" || DANGER.has(floor.name)) continue;
    const walls = wallsStanding(blockAt, cell);
    if (walls < REUSE_MIN_WALLS) continue;
    const distance = Math.hypot(across, cell.y - feet.y);
    if (!best || distance < best.distance) best = { cell, walls, distance };
  }
  return best;
}
