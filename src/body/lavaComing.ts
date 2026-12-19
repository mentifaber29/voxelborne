// Round flow1 (docs/phases/flow1.md), the death of tobyclara1 run 21 (2026-12-11, the line 94a8e02d, a cloud VM, 69 min, "Toby
// burned to death" at (14, 41, 32) in the Nether, a minute after it came through its portal in full iron and a golden helmet).
// Its Nether was new: a lava spring at (24, 91, 51) began to run 1.4 s after the bot arrived (the recording's block changes),
// fell 39 blocks in 20 s and spread over the floor below, cell by cell every half second, toward where the bot went. The
// model's goTo after firm_ground walked it toward the front; the lava guard let every key go at (7.48, 41, 49.19) with the
// front one cell ahead at head height ("would touch the lava at 7,42,50 in 4 ticks"), the body stood still, and 0.5 s and 1 s
// later the lava ran into its head's cell and then its feet's. escape_lava came only then (the reflexes' one answer to lava
// was the body in it): 4.5 s in it, 20 to 3.7, then 11 s of fire with no water in the Nether, dead.
//
// The owner's word (2026-12-11, after the round's look at the recording): fix it. A player who sees lava run toward them
// steps back from it before it is there. So: lava that has just appeared (a block update from another block to lava, within
// FRESH_MS) and can still run into a cell of the body within COMING_STEPS cells of its run (down where it can, else sideways,
// never up; its level says how far it still runs: 7 cells from a source in the Nether, 3 in the Overworld, a falling column
// anew where it lands) is stepped away from at once: a walk of at most STAND_RING to the stand its run reaches last, on a full
// floor with no lava, fire or magma at it. Not for the bot's own lava (a bucket poured or filled within POUR_MS and POUR_NEAR:
// the cast, the obsidian, a program's mc.useOn; the lava that runs then is the work's), nor while a cast or the obsidian runs.
// Lava that has stood still since before FRESH_MS never counts (a pool, a stable flow beside a walk: the walks' own rules).
// The guard (lavaGuard.ts) is untouched: it still holds every move into lava, and this step's walk too.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { callsInFlight } from "./calls";
import { throwIfAborted, type ActionContext } from "./context";
import { walkToCell } from "./fireWayOut";

/** flow1: the step back from lava that runs toward the body (LAVA_COMING=off: none, as before the round, for measuring). */
export const lavaComingKnobs = {
  step: (process.env.LAVA_COMING ?? "on").trim().toLowerCase() !== "off"
};

/** Lava that appeared within this long is running (a front, a fall); older lava is a pool or a flow that stands. */
export const FRESH_MS = 3000;
/** The most cells of its run a fresh lava cell may be from a cell of the body to count: 2 s in the Nether, 6 s in the Overworld. */
export const COMING_STEPS = 4;
/** Fresh lava further than this from the body is not kept. */
export const KEEP_NEAR = 10;
/** The bot's own bucket work: lava within POUR_NEAR of where a bucket was poured or filled within POUR_MS is the work's. */
export const POUR_MS = 30000;
export const POUR_NEAR = 8;
/** How far the step looks for its stand (cells, each way). */
export const STAND_RING = 3;
/** The run's distance a stand is weighed by, capped: further is as good. */
export const FAR_ENOUGH = 8;
/** The program's calls whose own work lets lava run near the body. */
export const LAVA_WORK = new Set(["castPortal", "obsidian"]);

export interface CellRead {
  name: string;
  boundingBox?: string;
  /** The fluid's level (0 a source, 1 to 7 flowing, 8 or more falling), for lava. */
  level?: number;
}
export type Reader = (x: number, y: number, z: number) => CellRead | null;

export interface FreshLava {
  x: number;
  y: number;
  z: number;
  t: number;
}

export interface Pour {
  x: number;
  y: number;
  z: number;
  t: number;
}

const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
const SIDES: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Whether lava runs into the cell (empty of collision: air, a plant, a fluid); an unread cell is not. */
export function runsInto(c: CellRead | null): boolean {
  return !!c && (c.boundingBox ?? "empty") === "empty";
}

/**
 * How many cells a lava cell of `level` still runs sideways: a source the dimension's whole run (7 in the Nether, 3 in the
 * Overworld: each cell 1 less, or 2), a flowing cell what its level leaves, a falling column the whole run again where it lands.
 */
export function runLeft(level: number, nether: boolean): number {
  const drop = nether ? 1 : 2;
  const full = nether ? 7 : 3;
  if (!Number.isFinite(level) || level <= 0 || level >= 8) return full;
  return Math.max(0, Math.floor((7 - level) / drop));
}

/** The cells the body's box (0.6 wide, feet at `pos`) is in: the feet's level and the head's. */
export function bodyCells(pos: Vec3Like, width = 0.6): Vec3Like[] {
  const h = width / 2;
  const feet = Math.floor(pos.y + 0.2);
  const out: Vec3Like[] = [];
  for (let x = Math.floor(pos.x - h); x <= Math.floor(pos.x + h); x++) {
    for (let z = Math.floor(pos.z - h); z <= Math.floor(pos.z + h); z++) {
      out.push({ x, y: feet, z }, { x, y: feet + 1, z });
    }
  }
  return out;
}

/**
 * Whether lava in the cell runs sideways: where the cell under it does not take it (a floor, or a source of lava). Lava over an
 * open cell only falls (the game's flowing fluid spreads to the sides only where it cannot go down, but for a pool's sources).
 */
function spreads(read: Reader, x: number, y: number, z: number): boolean {
  const under = read(x, y - 1, z);
  return !runsInto(under) || (under?.name === "lava" && (under.level ?? 0) === 0);
}

/**
 * The cells of its run from the lava at `from` (of `level`) to one of `targets`, at most `maxSteps`: a step down where the cell
 * under takes it (the run whole again where it lands), else a step sideways while its run lasts (into a cell lava runs into),
 * never up; null when none is reached so.
 */
export function stepsToCells(read: Reader, from: Vec3Like, level: number, targets: ReadonlyArray<Vec3Like>, maxSteps: number, nether: boolean): number | null {
  const goal = new Set(targets.map((c) => key(c.x, c.y, c.z)));
  if (goal.has(key(from.x, from.y, from.z))) return 0;
  const full = runLeft(0, nether);
  // Breadth first by steps; a cell is visited again only with more of the run left.
  const best = new Map<string, number>();
  let frontier: Array<{ x: number; y: number; z: number; left: number }> = [{ x: from.x, y: from.y, z: from.z, left: runLeft(level, nether) }];
  best.set(key(from.x, from.y, from.z), frontier[0].left);
  for (let steps = 1; steps <= maxSteps && frontier.length > 0; steps++) {
    const next: typeof frontier = [];
    const visit = (x: number, y: number, z: number, left: number): boolean => {
      const k = key(x, y, z);
      if (goal.has(k)) return true;
      if ((best.get(k) ?? -1) >= left) return false;
      if (!runsInto(read(x, y, z))) return false;
      best.set(k, left);
      next.push({ x, y, z, left });
      return false;
    };
    for (const c of frontier) {
      if (visit(c.x, c.y - 1, c.z, full)) return steps;
      if (c.left <= 0 || !spreads(read, c.x, c.y, c.z)) continue;
      for (const [dx, dz] of SIDES) if (visit(c.x + dx, c.y, c.z + dz, c.left - 1)) return steps;
    }
    frontier = next;
  }
  return null;
}

export interface Coming {
  /** The fresh lava cell whose run reaches the body first, and in how many cells. */
  at: Vec3Like;
  steps: number;
  /** Every fresh lava cell that counts, for the stand. */
  cells: Vec3Like[];
  why: string;
}

/**
 * flow1's decision: fresh lava (appeared within FRESH_MS of `now`, still lava) whose run reaches a cell of the body at `pos`
 * within COMING_STEPS, none of it the bot's own (within POUR_NEAR of a pour or fill within POUR_MS); the nearest by its run.
 */
export function lavaComing(read: Reader, pos: Vec3Like, fresh: ReadonlyArray<FreshLava>, pours: ReadonlyArray<Pour>, now: number, nether: boolean, width = 0.6): Coming | null {
  const body = bodyCells(pos, width);
  const counted: Vec3Like[] = [];
  let first: { at: Vec3Like; steps: number; age: number } | null = null;
  const seen = new Set<string>();
  for (const f of fresh) {
    if (now - f.t > FRESH_MS) continue;
    const k = key(f.x, f.y, f.z);
    if (seen.has(k)) continue;
    seen.add(k);
    if (pours.some((p) => now - p.t <= POUR_MS && Math.max(Math.abs(p.x - f.x), Math.abs(p.y - f.y), Math.abs(p.z - f.z)) <= POUR_NEAR)) continue;
    const c = read(f.x, f.y, f.z);
    if (c?.name !== "lava") continue;
    const steps = stepsToCells(read, f, c.level ?? 0, body, COMING_STEPS, nether);
    if (steps === null) continue;
    counted.push({ x: f.x, y: f.y, z: f.z });
    if (!first || steps < first.steps) first = { at: { x: f.x, y: f.y, z: f.z }, steps, age: now - f.t };
  }
  if (!first) return null;
  const a = first.at;
  const why = `lava running toward the bot: at (${a.x}, ${a.y}, ${a.z}), ${first.steps === 0 ? "in a cell of the body" : `${first.steps} cell${first.steps === 1 ? "" : "s"} of its run off`}, there for ${(first.age / 1000).toFixed(1)} s`;
  return { at: a, steps: first.steps, cells: counted, why };
}

/**
 * The lava's run from all of `lava` at once, as stepsToCells walks it, up to FAR_ENOUGH - 1 cells: each cell it reaches and the
 * fewest cells of the run it needs (a cell reached again with more of the run left is walked on from again).
 */
export function runField(read: Reader, lava: ReadonlyArray<Vec3Like>, nether: boolean): Map<string, number> {
  const full = runLeft(0, nether);
  const steps = new Map<string, number>();
  const left = new Map<string, number>();
  let frontier: Array<{ x: number; y: number; z: number; left: number }> = [];
  for (const l of lava) {
    const k = key(l.x, l.y, l.z);
    const run = runLeft(read(l.x, l.y, l.z)?.level ?? 0, nether);
    steps.set(k, 0);
    if ((left.get(k) ?? -1) >= run) continue;
    left.set(k, run);
    frontier.push({ x: l.x, y: l.y, z: l.z, left: run });
  }
  for (let n = 1; n < FAR_ENOUGH && frontier.length > 0; n++) {
    const next: typeof frontier = [];
    const visit = (x: number, y: number, z: number, run: number): void => {
      const k = key(x, y, z);
      if ((left.get(k) ?? -1) >= run) return;
      if (!runsInto(read(x, y, z))) return;
      left.set(k, run);
      if (!steps.has(k)) steps.set(k, n);
      next.push({ x, y, z, left: run });
    };
    for (const c of frontier) {
      visit(c.x, c.y - 1, c.z, full);
      if (c.left <= 0 || !spreads(read, c.x, c.y, c.z)) continue;
      for (const [dx, dz] of SIDES) visit(c.x + dx, c.y, c.z + dz, c.left - 1);
    }
    frontier = next;
  }
  return steps;
}

/** The fewest cells of the lava's run (a runField) to any of `cells`; FAR_ENOUGH when it reaches none within it. */
export function runDistance(field: ReadonlyMap<string, number>, cells: ReadonlyArray<Vec3Like>): number {
  let least = FAR_ENOUGH;
  for (const c of cells) least = Math.min(least, field.get(key(c.x, c.y, c.z)) ?? FAR_ENOUGH);
  return least;
}

const BAD_FLOOR = /^(lava|magma_block|campfire|soul_campfire|pointed_dripstone|cactus|powder_snow)$/;
const BAD_IN = /^(lava|fire|soul_fire|cactus|sweet_berry_bush|wither_rose|powder_snow|cobweb|water)$/;

/**
 * Where to step to: a stand within STAND_RING (its level, one up or one down) on a full floor that is no lava or hot block, the
 * body's two cells open and clear of lava and fire, the way to it straight with no lava at the feet's or the head's level; the
 * one the lava's run reaches last (FAR_ENOUGH and further alike), then the nearest. Only one the run reaches later than the
 * body's cells now; null when there is none.
 */
export function standAway(read: Reader, pos: Vec3Like, lava: ReadonlyArray<Vec3Like>, nether: boolean): { cell: Vec3; run: number } | null {
  const fx = Math.floor(pos.x);
  const fy = Math.floor(pos.y + 0.2);
  const fz = Math.floor(pos.z);
  const field = runField(read, lava, nether);
  const now = runDistance(field, bodyCells(pos));
  const open = (c: CellRead | null): boolean => runsInto(c) && !BAD_IN.test(c?.name ?? "");
  let best: { cell: Vec3; run: number; d: number } | null = null;
  for (let dx = -STAND_RING; dx <= STAND_RING; dx++) {
    for (let dz = -STAND_RING; dz <= STAND_RING; dz++) {
      if (dx === 0 && dz === 0) continue;
      for (const dy of [0, 1, -1]) {
        const x = fx + dx;
        const y = fy + dy;
        const z = fz + dz;
        const floor = read(x, y - 1, z);
        if (!floor || floor.boundingBox !== "block" || BAD_FLOOR.test(floor.name)) continue;
        if (!open(read(x, y, z)) || !open(read(x, y + 1, z))) continue;
        if (dy === 1 && !open(read(fx, fy + 2, fz))) continue;
        if (!wayClear(read, pos, { x, y, z })) continue;
        const run = runDistance(field, [{ x, y, z }, { x, y: y + 1, z }]);
        if (run <= now) continue;
        const d = Math.hypot(x + 0.5 - pos.x, z + 0.5 - pos.z) + Math.abs(dy) * 0.5;
        if (!best || run > best.run || (run === best.run && d < best.d)) best = { cell: new Vec3(x, y, z), run, d };
      }
    }
  }
  return best ? { cell: best.cell, run: best.run } : null;
}

/** No lava at the feet's or the head's level along the straight way from `pos` to the middle of `cell` (sampled every 0.25). */
function wayClear(read: Reader, pos: Vec3Like, cell: Vec3Like): boolean {
  const fy = Math.floor(pos.y + 0.2);
  const tx = cell.x + 0.5;
  const tz = cell.z + 0.5;
  const n = Math.max(1, Math.ceil(Math.hypot(tx - pos.x, tz - pos.z) / 0.25));
  for (let i = 1; i <= n; i++) {
    const x = Math.floor(pos.x + ((tx - pos.x) * i) / n);
    const z = Math.floor(pos.z + ((tz - pos.z) * i) / n);
    for (const y of [Math.min(fy, cell.y), Math.max(fy, cell.y) + 1]) if (read(x, y, z)?.name === "lava") return false;
  }
  return true;
}

// ---- the body ------------------------------------------------------------------------------------------------------

interface State {
  fresh: FreshLava[];
  pours: Pour[];
}
const states = new WeakMap<Bot, State>();

function stateOf(bot: Bot): State {
  let s = states.get(bot);
  if (!s) states.set(bot, (s = { fresh: [], pours: [] }));
  return s;
}

/** The body's reader of cells (name, collision, the lava's level). */
export function readerOf(bot: Pick<Bot, "blockAt">): Reader {
  return (x, y, z) => {
    const b = bot.blockAt(new Vec3(x, y, z));
    if (!b) return null;
    const raw = b.name === "lava" ? Number((b.getProperties?.() as { level?: unknown } | undefined)?.level ?? b.metadata ?? 0) : undefined;
    return { name: b.name, boundingBox: b.boundingBox, level: raw };
  };
}

/** Whether the bot is in the Nether now (lava runs 7 cells there, every half second). */
export function inNether(bot: Bot): boolean {
  return String(bot.game?.dimension ?? "").includes("nether");
}

/** The fresh lava near the bot and its own bucket work, from now on (once per bot; the reflexes start it). */
export function watchLavaComing(bot: Bot): void {
  const marked = bot as Bot & { __lavaComing?: boolean };
  if (marked.__lavaComing || typeof bot.on !== "function") return;
  marked.__lavaComing = true;
  const s = stateOf(bot);
  bot.on("blockUpdate", (old: { name?: string } | null, now: { name?: string; position?: Vec3 } | null) => {
    if (!old || old.name === "lava" || now?.name !== "lava" || !now.position || !bot.entity?.position) return;
    const p = now.position;
    if (p.distanceTo(bot.entity.position) > KEEP_NEAR) return;
    const t = Date.now();
    s.fresh = s.fresh.filter((f) => t - f.t <= FRESH_MS);
    s.fresh.push({ x: p.x, y: p.y, z: p.z, t });
  });
  // A bucket poured (lava_bucket to bucket) or filled (bucket to lava_bucket): the lava that runs near it then is the work's.
  const onSlot = (_slot: number, was: { name?: string } | null, is: { name?: string } | null): void => {
    const a = was?.name;
    const b = is?.name;
    if (!((a === "lava_bucket" && b === "bucket") || (a === "bucket" && b === "lava_bucket")) || !bot.entity?.position) return;
    const t = Date.now();
    const p = bot.entity.position.floored();
    s.pours = s.pours.filter((q) => t - q.t <= POUR_MS);
    s.pours.push({ x: p.x, y: p.y, z: p.z, t });
  };
  (bot.inventory as unknown as { on?: (event: string, f: typeof onSlot) => void } | undefined)?.on?.("updateSlot", onSlot);
  const forget = (): void => {
    s.fresh = [];
  };
  bot.on("death", forget);
  bot.on("respawn", forget);
}

/** flow1's read for the reflexes' tick: lava running toward the body now, or null (the knob, the cast's work). */
export function lavaComingNow(bot: Bot): Coming | null {
  if (!lavaComingKnobs.step || !bot.entity?.position) return null;
  const s = states.get(bot);
  if (!s || s.fresh.length === 0) return null;
  const now = Date.now();
  s.fresh = s.fresh.filter((f) => now - f.t <= FRESH_MS);
  if (s.fresh.length === 0) return null;
  if (callsInFlight(bot).some((c) => LAVA_WORK.has(c))) return null;
  return lavaComing(readerOf(bot), bot.entity.position, s.fresh, s.pours, now, inNether(bot), bot.entity.width || 0.6);
}

/** The reaction: a walk to the stand the lava's run reaches last; its outcome for the model. */
export async function stepFromLava(ctx: ActionContext, coming: Coming): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  const s = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const at = (c: Vec3Like): string => `(${c.x}, ${c.y}, ${c.z})`;
  const nether = inNether(bot);
  const read = readerOf(bot);
  const stand = standAway(read, bot.entity.position, coming.cells, nether);
  if (!stand) return `no stand within ${STAND_RING} that the lava's run reaches later (from ${at(coming.at)}): stood, ${s()} s`;
  throwIfAborted(ctx);
  const walked = await walkToCell(ctx, stand.cell, { ms: 3000, sprint: true, edgeStops: true, done: (atCell) => atCell });
  const left = runDistance(runField(readerOf(bot), coming.cells, nether), bodyCells(bot.entity.position, bot.entity.width || 0.6));
  const run = left >= FAR_ENOUGH ? `${FAR_ENOUGH} or more` : String(left);
  return `away from the lava running in from ${at(coming.at)}: a step to ${at(stand.cell)} (${walked}) in ${s()} s; its run to the body now ${run} cells`;
}
