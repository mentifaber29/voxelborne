// Round 7c (the death of z1n-s6, 2026-11-22): the block a flight puts into a narrow passage behind it, between the
// bot and the group that follows it. Bare, in a cave below its own mc.digDown stair, the group flight ran 16 blocks up
// the way it had come and stood there while the skeletons came up behind it and shot it from 2 to 4 blocks below. A
// player runs up his stair and puts a block into it behind him: the arrows' line is cut, and the pursuit (no mob
// digs). sealPlan and rayClear are pure, for the tests: the world through a cell lookup, the walk through the group
// flight's own search (reflexes.ts reachableCells), passed in; faceToPlaceOn reads the bot's world.

import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { place } from "./blocks";
import { WALKING_SHOOTERS } from "./caution";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import type { StallWatch } from "./flightStall";
import { stopNavigation, walkVetoOf, withWalkVeto } from "./nav";
import { nearbyEntities, type EntityInfo } from "./observe";
import { eyesOf, faceSight } from "./vanilla";

export type CellLookup = (x: number, y: number, z: number) => { name: string; boundingBox: string } | null | undefined;
export interface Cell {
  x: number;
  y: number;
  z: number;
}
/** A point (an entity's feet, an eye). */
export type Point = Cell;
export type Reach = (lookup: CellLookup, feet: Cell) => ReadonlyArray<Cell & { steps: number }> & { enclosed: boolean };

/** What a placed block may go into: air, and what it replaces (water, grass and the like). Never lava or fire. */
const FILLABLE = new Set(["air", "cave_air", "void_air", "water", "short_grass", "grass", "tall_grass", "fern", "large_fern", "dead_bush", "seagrass", "tall_seagrass", "vine"]);
/**
 * The heights of the passage's cell a seal fills, from its feet: the head alone (in a stair the arrows' line from
 * below runs through it), the feet, both, the head and the step's room above it (a stair's third block), all three.
 * Fewest blocks first: a player puts one or two.
 */
const FILLS: ReadonlyArray<ReadonlyArray<number>> = [[1], [0], [0, 1], [1, 2], [0, 1, 2]];
/** The cells behind the bot looked at: the first two of the way back to the nearest of them. */
const SEAL_DEPTH = 2;
/** A mob's eyes (a skeleton's, a zombie's: 1.74), and the parts of the bot an arrow must not reach: legs, chest, eyes. */
export const MOB_EYES = 1.74;
const BOT_POINTS = [0.25, 0.9, 1.6];
/** The bot's box and a mob's (half widths, heights), with a little room. */
const BOT_HALF = 0.3;
const BOT_HEIGHT = 1.8;
const MOB_HALF = 0.4;
const MOB_HEIGHT = 2;
/** The cells beyond the seal whose eyes are checked: within this across of it (a skeleton that comes up to it). */
const FAR_SIDE = 4.5;

const key = (c: Cell): string => `${c.x},${c.y},${c.z}`;
const SOLID = { name: "stone", boundingBox: "block" } as const;

export interface SealMember extends Point {
  /** A walking shooter (its eyes are watched besides the cells beyond the seal). */
  shooter: boolean;
}

export interface SealPlan {
  /** The cells to fill, lowest first. */
  cells: Cell[];
  /** The passage's cell they are in (its feet). */
  column: Cell;
  /** How many steps back from the bot it is (1: the cell it just left). */
  back: number;
}

/**
 * Whether nothing solid lies on the line from `from` to `to` (a walk through the cells it crosses; `solid` counts as
 * blocks too). A block's real shape is not looked at: a slab or a fence is a full block here.
 */
export function rayClear(lookup: CellLookup, solid: ReadonlySet<string>, from: Point, to: Point): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  let x = Math.floor(from.x);
  let y = Math.floor(from.y);
  let z = Math.floor(from.z);
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  const sz = Math.sign(dz);
  const next = (p: number, cell: number, s: number, d: number): number => (s > 0 ? (cell + 1 - p) / d : s < 0 ? (cell - p) / d : Infinity);
  let tx = next(from.x, x, sx, dx);
  let ty = next(from.y, y, sy, dy);
  let tz = next(from.z, z, sz, dz);
  const ddx = sx !== 0 ? Math.abs(1 / dx) : Infinity;
  const ddy = sy !== 0 ? Math.abs(1 / dy) : Infinity;
  const ddz = sz !== 0 ? Math.abs(1 / dz) : Infinity;
  for (let i = 0; i < 400; i++) {
    const t = Math.min(tx, ty, tz);
    if (t > 1) return true;
    if (t === tx) {
      x += sx;
      tx += ddx;
    } else if (t === ty) {
      y += sy;
      ty += ddy;
    } else {
      z += sz;
      tz += ddz;
    }
    if (solid.has(`${x},${y},${z}`) || lookup(x, y, z)?.boundingBox === "block") return false;
  }
  return true;
}

function boxHits(p: Point, half: number, height: number, c: Cell): boolean {
  return p.x + half > c.x && p.x - half < c.x + 1 && p.z + half > c.z && p.z - half < c.z + 1 && p.y + height > c.y && p.y < c.y + 1;
}

/** The cell of the walk an entity stands in: its own, else one next to it (a mob mid-step or mid-jump). */
export function cellOf<T extends Cell>(cells: ReadonlyMap<string, T>, p: Point): T | undefined {
  const fx = Math.floor(p.x);
  const fy = Math.floor(p.y + 0.05);
  const fz = Math.floor(p.z);
  for (const dy of [0, -1, 1, -2]) {
    const own = cells.get(`${fx},${fy + dy},${fz}`);
    if (own) return own;
  }
  for (const dy of [0, -1, 1, -2]) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = cells.get(`${fx + dx},${fy + dy},${fz + dz}`);
      if (c && Math.abs(c.x + 0.5 - p.x) <= 1 && Math.abs(c.z + 0.5 - p.z) <= 1) return c;
    }
  }
  return undefined;
}

/** The cell the bot stands in: its feet's, or the first one under it with a floor (mid-jump). */
function standingCell(lookup: CellLookup, p: Point): Cell {
  const c = { x: Math.floor(p.x), y: Math.floor(p.y + 0.05), z: Math.floor(p.z) };
  for (let k = 0; k <= 2; k++) {
    if (lookup(c.x, c.y - k - 1, c.z)?.boundingBox === "block") return { x: c.x, y: c.y - k, z: c.z };
  }
  return c;
}

const fillable = (lookup: CellLookup, c: Cell): boolean => {
  const b = lookup(c.x, c.y, c.z);
  return !!b && b.boundingBox === "empty" && FILLABLE.has(b.name);
};

/**
 * Where to seal the passage behind the bot (7c, pure): the cells to fill, or null. The way back from the bot to the
 * nearest of the group it can walk to (the flight's search; mobs no obstacle), its first two cells: one of them in a
 * narrow passage (a one-wide stair or tunnel: its only ways are on and back), filled with as few blocks as do it (one,
 * two, three of its column), where
 *  - none of the group can walk to the bot any more;
 *  - the bot is not shut in (its side not a closed pocket of fewer than `pocket` cells: that is the walls' case, only
 *    where there is no way out);
 *  - no eyes of the group's shooters, nor of a cell beyond the seal within 4.5 of it (one that comes up to it), see
 *    the bot's legs, chest or eyes;
 *  - neither the bot nor a mob (`mobs`, all near) is in a cell to fill.
 * Null when they cannot walk to it already, the nearest is at its back (no cell between), or no such passage is behind it.
 */
export function sealPlan(lookup: CellLookup, reach: Reach, bot: Point, group: ReadonlyArray<SealMember>, mobs: ReadonlyArray<Point>, pocket: number): SealPlan | null {
  const feet = standingCell(lookup, bot);
  const before = reach(lookup, feet);
  const byKey = new Map(before.map((c) => [key(c), c] as const));
  let target: (Cell & { steps: number }) | undefined;
  for (const m of group) {
    const c = cellOf(byKey, m);
    if (c && (!target || c.steps < target.steps)) target = c;
  }
  if (!target || target.steps < 2) return null;
  // The way back from it to the bot: at each cell one a step nearer next to it (the search's moves: a step up of 1,
  // a drop of up to 3).
  const path: Array<Cell & { steps: number }> = [target];
  for (let c = target; c.steps > 0; ) {
    let prev: (Cell & { steps: number }) | undefined;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (let dy = -1; dy <= 3 && !prev; dy++) {
        const p = byKey.get(`${c.x + dx},${c.y + dy},${c.z + dz}`);
        if (p && p.steps === c.steps - 1) prev = p;
      }
      if (prev) break;
    }
    if (!prev) return null;
    path.unshift(prev);
    c = prev;
  }
  const targets = BOT_POINTS.map((dy) => ({ x: bot.x, y: bot.y + dy, z: bot.z }));
  const shooters = group.filter((m) => m.shooter).map((m) => ({ x: m.x, y: m.y + MOB_EYES, z: m.z }));
  for (let back = 1; back <= Math.min(SEAL_DEPTH, path.length - 2); back++) {
    const column = path[back];
    // Narrow: no way from this cell but on and back (in a cave or a two-wide tunnel there are others round it).
    let ways = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (let dy = -3; dy <= 1; dy++) {
        if (byKey.has(`${column.x + dx},${column.y + dy},${column.z + dz}`)) {
          ways += 1;
          break;
        }
      }
    }
    if (ways > 2) continue;
    for (const fill of FILLS) {
      const cells = fill.map((dy) => ({ x: column.x, y: column.y + dy, z: column.z }));
      if (!cells.every((c) => fillable(lookup, c))) continue;
      if (cells.some((c) => boxHits(bot, BOT_HALF, BOT_HEIGHT, c) || mobs.some((m) => boxHits(m, MOB_HALF, MOB_HEIGHT, c)))) continue;
      const solid = new Set(cells.map(key));
      const sealed: CellLookup = (x, y, z) => (solid.has(`${x},${y},${z}`) ? SOLID : lookup(x, y, z));
      const after = reach(sealed, feet);
      if (after.enclosed && after.length < pocket) continue;
      const afterKeys = new Map(after.map((c) => [key(c), c] as const));
      if (group.some((m) => cellOf(afterKeys, m))) continue;
      const beyond = before
        .filter((c) => !afterKeys.has(key(c)) && Math.hypot(c.x - column.x, c.z - column.z) <= FAR_SIDE && Math.abs(c.y - column.y) <= 4)
        .filter((c) => !solid.has(key(c)) && !solid.has(`${c.x},${c.y + 1},${c.z}`))
        .map((c) => ({ x: c.x + 0.5, y: c.y + MOB_EYES, z: c.z + 0.5 }));
      if ([...shooters, ...beyond].some((eye) => targets.some((t) => rayClear(lookup, solid, eye, t)))) continue;
      return { cells, column: { x: column.x, y: column.y, z: column.z }, back };
    }
  }
  return null;
}

const LIQUID = new Set(["water", "lava", "bubble_column"]);

/** Whether the bot can put a block into `cell` from where it stands: a solid block beside it whose face towards it the eyes see within reach (as mc.place clicks; no walk to it). */
export function faceToPlaceOn(bot: Bot, cell: Cell): boolean {
  const c = new Vec3(cell.x, cell.y, cell.z);
  const eye = eyesOf(bot);
  for (const d of [new Vec3(0, -1, 0), new Vec3(0, 1, 0), new Vec3(-1, 0, 0), new Vec3(1, 0, 0), new Vec3(0, 0, -1), new Vec3(0, 0, 1)]) {
    const n = bot.blockAt(c.plus(d));
    if (!n || n.boundingBox !== "block" || LIQUID.has(n.name)) continue;
    if ("sight" in faceSight(bot.world, eye, n.position, d.scaled(-1))) return true;
  }
  return false;
}

// ---- 7j: the seal for every flight's legs ------------------------------------------------------------------------
// The death of z1r-s8 (2026-11-22, 16.3 min, the line 76c3b14): bare, poisoned by a bogged's arrows, at the foot of its
// own mc.digDown stair in a cave with a bogged and a creeper. The creeper's flight (the plain `flee`, before the group's
// read) ran up the stair along the trail for its 10 s with the bogged following 3 to 5 steps behind and shooting from
// below, 14 to 3; 7c's seal was only in the group's flight. Every flight's legs look for it now: the group's
// (fleeGroup), the plain one (the trail's retreat, the open flight's legs, the legs by direction), and so the creeper's
// run, the low-health flight and the climb's flight, which are that one.

/** A flight tries a seal at most this often, with at least this many blocks carried, looked for this often (once in each new cell). */
export const SEAL_TRIES = 2;
export const SEAL_BLOCKS = 3;
export const SEAL_LOOK_MS = 200;
/** The group looked at for a seal: within this of the bot (the flight's FLEE_DISTANCE + 4). */
export const SEAL_GROUP_WITHIN = 20;

export interface SealWatchDeps {
  /** The flight's own walk search (reflexes.ts reachableCells), for sealPlan. */
  reach: Reach;
  /** A closed pocket of fewer cells than this shuts the bot in (reflexes.ts FLIGHT_POCKET). */
  pocket: number;
  /** The blocks a seal is made of, the first carried used (pillar.ts PILLAR_BLOCKS). */
  blocks: ReadonlyArray<string>;
  /** The mobs the seal is to shut off: the flight's own, within SEAL_GROUP_WITHIN. A walking shooter among them or no seal. */
  group: () => EntityInfo[];
  /** 10m: the kinds besides the walking shooters a seal is put in against (a wave's zombies: zombieWave.ts), when given. */
  also?: ReadonlySet<string>;
}

/**
 * The seal behind one flight (7c's, shared in 7j): `wanted` once in each new cell, `place` when it is. At most
 * SEAL_TRIES tries and one seal in a flight; `cells` the blocks of the one placed, `note` what the flight says of it.
 */
export class SealWatch {
  cells: Vec3[] | null = null;
  note = "";
  private tries = 0;
  private looked = "";
  private from = 0;

  constructor(
    private readonly bot: Bot,
    private readonly deps: SealWatchDeps
  ) {}

  private carried(): number {
    return this.bot.inventory.items().filter((i) => this.deps.blocks.includes(i.name)).reduce((n, i) => n + i.count, 0);
  }

  /** The seal to place now, or null: a walking shooter of the group within 20 (10m: or one of `also`'s kinds), a narrow passage behind (sealPlan), a face to place against in sight. */
  wanted(): SealPlan | null {
    const bot = this.bot;
    if (this.cells || this.tries >= SEAL_TRIES || !bot.entity || this.carried() < SEAL_BLOCKS) return null;
    const p = bot.entity.position;
    const here = `${Math.floor(p.x)},${Math.floor(p.y + 0.05)},${Math.floor(p.z)}`;
    if (here === this.looked) return null;
    this.looked = here;
    const near = this.deps.group().filter((e) => e.distance <= SEAL_GROUP_WITHIN);
    if (!near.some((e) => WALKING_SHOOTERS.has(e.name) || this.deps.also?.has(e.name))) return null;
    const at = (e: EntityInfo): Vec3 => bot.entities[e.id]?.position ?? new Vec3(e.position.x, e.position.y, e.position.z);
    const mobs = nearbyEntities(bot, { maxDistance: 8 }).filter((e) => e.kind !== "item" && e.kind !== "other").map(at);
    const plan = sealPlan(this.lookup(), this.deps.reach, p, near.map((e) => ({ x: at(e).x, y: at(e).y, z: at(e).z, shooter: WALKING_SHOOTERS.has(e.name) })), mobs, this.deps.pocket);
    if (!plan || !plan.cells.some((c) => faceToPlaceOn(bot, c))) return null;
    this.from = near.length;
    return plan;
  }

  /**
   * 10m3 (stairHeel.ts): whether a seal could still go in against a mob of `name`: none placed yet, a try left, the blocks
   * carried, and the kind one it is put in against (a walking shooter, or one of `also`'s).
   */
  open(name: string): boolean {
    return !this.cells && this.tries < SEAL_TRIES && this.carried() >= SEAL_BLOCKS && (WALKING_SHOOTERS.has(name) || !!this.deps.also?.has(name));
  }

  /**
   * Of `list`, those the seal placed shuts off (7j): the bot's walk does not reach them and no line from their eyes
   * reaches its legs, chest or eyes. None before a seal.
   */
  shutOff<T extends EntityInfo>(list: ReadonlyArray<T>): T[] {
    const bot = this.bot;
    if (!this.cells || !bot.entity || list.length === 0) return [];
    const lookup = this.lookup();
    const p = bot.entity.position;
    const reach = this.deps.reach(lookup, standingCell(lookup, p));
    const cells = new Map(reach.map((c) => [key(c), c] as const));
    const none = new Set<string>();
    const targets = BOT_POINTS.map((dy) => ({ x: p.x, y: p.y + dy, z: p.z }));
    return list.filter((e) => {
      const at = bot.entities[e.id]?.position ?? e.position;
      if (cellOf(cells, at)) return false;
      const eye = { x: at.x, y: at.y + MOB_EYES, z: at.z };
      return !targets.some((t) => rayClear(lookup, none, eye, t));
    });
  }

  /** `list` without those the seal shuts off (the flight's threats after a seal). */
  notShutOff<T extends EntityInfo>(list: ReadonlyArray<T>): T[] {
    const shut = new Set(this.shutOff(list).map((e) => e.id));
    return list.filter((e) => !shut.has(e.id));
  }

  private lookup(): CellLookup {
    const bot = this.bot;
    return (x, y, z) => {
      const id = bot.world.getBlockStateId(new Vec3(x, y, z));
      return id === undefined || id === null ? null : (bot.registry.blocksByStateId[id] as { name: string; boundingBox: string } | undefined);
    };
  }

  /** The plan's blocks put in from where the bot stands (no walk to them); says what it did. */
  async place(ctx: ActionContext, plan: SealPlan): Promise<string> {
    const bot = this.bot;
    this.tries += 1;
    const block = this.deps.blocks.find((name) => bot.inventory.items().some((i) => i.name === name));
    const where = `(${plan.column.x}, ${plan.column.y}, ${plan.column.z})`;
    if (!block) return (this.note = `no block to seal the passage behind it at ${where}`);
    stopNavigation(bot);
    let left = plan.cells.map((c) => new Vec3(c.x, c.y, c.z));
    const put: Vec3[] = [];
    let why = "";
    while (left.length > 0) {
      const next = left.find((c) => faceToPlaceOn(bot, c));
      if (!next) {
        why = "no face to place against in sight";
        break;
      }
      try {
        await place(ctx, block, next);
        put.push(next);
        left = left.filter((c) => !c.equals(next));
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        why = error instanceof Error ? error.message : String(error);
        break;
      }
    }
    if (left.length > 0) return (this.note = `${put.length} of ${plan.cells.length} ${block} into the passage behind it at ${where}, not sealed: ${why}`);
    this.cells = put;
    noteFlightSeal(bot, { cells: put.map((c) => ({ x: c.x, y: c.y, z: c.z })), block, at: Date.now(), shut: this.from });
    return (this.note = `sealed the passage behind it at ${where} with ${put.length} ${block} between it and ${this.from} of them: their way and their line to it cut; dig it open to go back that way only once they are gone`);
  }
}

/** 9p: a seal a flight put in, kept for mc.stripMine's resume (its tunnel's end at or beyond a fresh one is where the bot ran from). */
export interface FlightSeal {
  cells: Cell[];
  block: string;
  at: number;
  /** How many of the group it was put in against. */
  shut: number;
}

/** The seals kept a bot: the newest few. */
const FLIGHT_SEALS_KEPT = 8;
const flightSealsOf = new WeakMap<Bot, FlightSeal[]>();

function noteFlightSeal(bot: Bot, seal: FlightSeal): void {
  let list = flightSealsOf.get(bot);
  if (!list) flightSealsOf.set(bot, (list = []));
  list.push(seal);
  if (list.length > FLIGHT_SEALS_KEPT) list.splice(0, list.length - FLIGHT_SEALS_KEPT);
}

/** The flights' seals put in within `withinMs`, those with a block of theirs still in place (dug back by the tidy-up once safe, or by the program: none). */
export function flightSealsStanding(bot: Bot, withinMs: number): FlightSeal[] {
  const now = Date.now();
  return (flightSealsOf.get(bot) ?? []).filter((s) => now - s.at <= withinMs && s.cells.some((c) => bot.blockAt(new Vec3(c.x, c.y, c.z))?.name === s.block));
}

/** 10m3 (docs/phases/10m3.md, stairHeel.ts): a moment's stop in a leg for the zombie at the heels: `act` what is done (the blow); then the leg is walked again. */
export interface HeelStop {
  act: (ctx: ActionContext) => Promise<string>;
}

/**
 * A flight's leg with the seal looked for once in each new cell (7j): `walk` runs the leg under the signal it is given;
 * when a seal is wanted the leg is cut, the blocks go in and the leg is walked again (a moment's stop, not the flight's
 * end). 7s: with a `stall` watch (flightStall.ts) a leg that stands still with a mob at hand is cut and fails "stuck",
 * for the flight to take another way. Without either, the leg alone.
 * 10m3 (stairHeel.ts): `heel`, looked at each tick: a stop for the zombie at the heels (the leg cut, its `act`, then the leg
 * walked again).
 */
export async function legWithSeal(ctx: ActionContext, seal: SealWatch | null, walk: (ctx: ActionContext) => Promise<void>, stall: StallWatch | null = null, what = "a leg", heel: (() => HeelStop | null) | null = null): Promise<void> {
  if (!seal && !stall && !heel) return walk(ctx);
  stall?.leg(what);
  for (;;) {
    const leg = new AbortController();
    const onAbort = (): void => leg.abort(ctx.signal.reason);
    if (ctx.signal.aborted) leg.abort(ctx.signal.reason);
    ctx.signal.addEventListener("abort", onAbort, { once: true });
    let plan = null as SealPlan | null;
    let stood = null as string | null;
    let stop = null as HeelStop | null;
    let look = 0;
    const lookout = setInterval(() => {
      if (plan || stood || stop) return;
      stood = stall?.check() ?? null;
      if (stood) {
        leg.abort(`stood still: ${stood}`);
        return;
      }
      stop = heel?.() ?? null;
      if (stop) {
        leg.abort("the zombie at the heels");
        return;
      }
      if (!seal || Date.now() - look < SEAL_LOOK_MS) return;
      look = Date.now();
      plan = seal.wanted();
      if (plan) leg.abort("a seal behind");
    }, 50);
    try {
      // 17e (caveFlight.ts): a judge of the walks bound to the flight's context (withWalkVeto: the cave lock) judges the leg's too.
      const legCtx: ActionContext = { ...ctx, signal: leg.signal };
      const veto = walkVetoOf(ctx);
      await walk(veto ? withWalkVeto(legCtx, veto) : legCtx);
      return;
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      if (stood) throw new ActionError("stuck", `${what}: stood still with a mob at hand (${stood})`);
      if (!plan && !stop) throw error;
    } finally {
      clearInterval(lookout);
      ctx.signal.removeEventListener("abort", onAbort);
    }
    if (stop) {
      await stop.act(ctx);
      stall?.leg(what);
      continue;
    }
    await seal!.place(ctx, plan!);
    stall?.leg(what);
  }
}
