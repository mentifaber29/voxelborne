// Round 7k: the seal of a cave's opening, for a bare bot (no armour to speak of and no shield). The coordinator's
// decision under the owner's "caution by gear" (2026-11-22, to be confirmed by the owner; docs/phases/7k.md): that
// night 8 of 12 whole runs died bare in caves, 10 to 18 minutes in. When the model's own mining (mc.digDown, mc.mine,
// mc.collect, a goTo through the rock) opens a cave and hostiles are in sight in it, the body puts carried blocks into
// the opening, as a player does: the cells between its own stair or tunnel and the cave (caves.ts's caveCue runs it).
//
// The plan (openingSealPlan, pure): the open cells round a stand (a cube CUBE each way) as a graph, joined face to face
// as a mob walks and an arrow flies; the bot's own way back (its trail of the last minutes: the air trail's points,
// airPocket.ts) kept open; on the far side the cave's cells (open space, not a passage; not under the open sky up high;
// SINK_FROM or more from the stand; or holding a mob); between them the fewest cells whose filling parts the two (a minimum vertex cut,
// by max-flow), each a cell a block may go into within a player's reach of the stand's eyes, no mob in it. The stand:
// where the bot stands, or a step or up to STAND_BACK back along its way (out of the cave, into its own stair or
// tunnel), whichever needs the fewest blocks.
// The action (sealOpening): back to that stand, the cut planned again from there (the mobs move), then each cell filled
// against a face the eyes see from the stand (mc.place's rule: no walk, no lean), lowest first; a cell with nothing to
// place against gets a support first (a block beside it on the cave's side, under it first).
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { airTrailOf } from "./airPocket";
import { place } from "./blocks";
import { throwIfAborted, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { runGoal, stopNavigation } from "./nav";
import { eyesOf, faceSight } from "./vanilla";

export interface Cell {
  x: number;
  y: number;
  z: number;
}
export type SealLookup = (x: number, y: number, z: number) => { name: string; boundingBox: string } | null | undefined;

/** The graph's cube round the stand, each way. */
export const CUBE = 6;
/** Open cells this far (or more) from the stand, in open space (ROOMY of the 26 round them open), are the cave's side the seal parts the bot from. */
export const SINK_FROM = 3;
export const ROOMY = 10;
/** A cell is filled only within this of the stand's eyes (its middle): mc.place's reach with room. */
export const SEAL_REACH = 4;
/** Stands looked at: where the bot stands and up to this many steps back along its way, within STAND_NEAR. */
export const STAND_BACK = 3;
const STAND_NEAR = 4.5;
/** Blocks a seal takes at most (and supports besides). */
export const MAX_SEAL = 8;
const MAX_SUPPORTS = 3;
/** Hostiles within this of the bot are the ones the seal is for (as caves.ts's shooters' reach). */
export const SEAL_MOBS_NEAR = 24;
const EYE = 1.62;
const MOB_HALF = 0.35;
const MOB_HEIGHT = 2;
const BOT_HALF = 0.3;
const BOT_HEIGHT = 1.8;
const INF = 1e9;

/** What a placed block may go into (blocks.ts's REPLACEABLE without the liquids and fire: those are left alone). */
const FILLABLE = new Set(["air", "cave_air", "void_air", "short_grass", "grass", "tall_grass", "fern", "large_fern", "dead_bush", "vine", "glow_lichen", "hanging_roots", "leaf_litter", "short_dry_grass", "tall_dry_grass", "bush"]);
/** Plain blocks a seal is made of (as digDown's fillers), the most carried first. */
export const SEAL_BLOCKS = ["cobblestone", "cobbled_deepslate", "dirt", "stone", "deepslate", "andesite", "diorite", "granite", "tuff", "netherrack", "blackstone"];
const LIQUID = new Set(["water", "lava", "bubble_column"]);

const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
const open = (lookup: SealLookup, x: number, y: number, z: number): boolean => lookup(x, y, z)?.boundingBox === "empty";
const solidAt = (lookup: SealLookup, x: number, y: number, z: number): boolean => lookup(x, y, z)?.boundingBox === "block";
const FACES: ReadonlyArray<readonly [number, number, number]> = [[0, -1, 0], [0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];

function boxHits(p: Vec3Like, half: number, height: number, c: Cell): boolean {
  return p.x + half > c.x && p.x - half < c.x + 1 && p.z + half > c.z && p.z - half < c.z + 1 && p.y + height > c.y && p.y < c.y + 1;
}

/** A cell the bot can stand in: a solid floor, the feet and the head open. */
function standable(lookup: SealLookup, c: Cell): boolean {
  return solidAt(lookup, c.x, c.y - 1, c.z) && open(lookup, c.x, c.y, c.z) && open(lookup, c.x, c.y + 1, c.z);
}

/** The standing cell of a point of the trail: its own, or one or two under it (mid-step or mid-fall). */
function standOf(lookup: SealLookup, p: Vec3Like): Cell | null {
  const x = Math.floor(p.x);
  const z = Math.floor(p.z);
  const y = Math.floor(p.y + 0.2);
  for (let k = 0; k <= 2; k++) if (standable(lookup, { x, y: y - k, z })) return { x, y: y - k, z };
  return null;
}

/** The distinct stands of the way, newest first, the bot's own first (pure). */
export function wayStands(lookup: SealLookup, trail: readonly Vec3Like[], bot: Cell): Cell[] {
  const out: Cell[] = [bot];
  const seen = new Set([key(bot.x, bot.y, bot.z)]);
  for (let i = trail.length - 1; i >= 0; i--) {
    const s = standOf(lookup, trail[i]);
    if (!s) continue;
    const k = key(s.x, s.y, s.z);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

/** The cells a way's stands keep open: each one's feet, head and the room over the head (a stair's third block), where open. */
export function keptCells(lookup: SealLookup, stands: readonly Cell[]): Set<string> {
  const kept = new Set<string>();
  for (const s of stands) for (let dy = 0; dy <= 2; dy++) if (open(lookup, s.x, s.y + dy, s.z)) kept.add(key(s.x, s.y + dy, s.z));
  return kept;
}

/**
 * The fewest cells to fill at `stand` that part it (and the `kept` cells, its way back) from the cave's cells near it
 * (pure): a minimum vertex cut by max-flow on the open cells of the cube round it. [] when nothing open joins them
 * within the cube; null when more than `maxCells` would be needed, or a way that cannot be filled joins them (a mob at
 * hand, water or lava in the opening, a cell beyond reach).
 */
export function sealCut(lookup: SealLookup, stand: Cell, kept: ReadonlySet<string>, mobs: readonly Vec3Like[], maxCells: number, outside?: (x: number, y: number, z: number) => boolean): Cell[] | null {
  // The cube's cells (and one round it) read once: open or not, and the names of the open ones.
  const W = 2 * CUBE + 3;
  const at = (x: number, y: number, z: number): number => (x - stand.x + CUBE + 1) * W * W + (y - stand.y + CUBE + 1) * W + (z - stand.z + CUBE + 1);
  const grid = new Uint8Array(W * W * W);
  const names = new Map<number, string>();
  for (let dx = -CUBE - 1; dx <= CUBE + 1; dx++) {
    for (let dy = -CUBE - 1; dy <= CUBE + 1; dy++) {
      for (let dz = -CUBE - 1; dz <= CUBE + 1; dz++) {
        const b = lookup(stand.x + dx, stand.y + dy, stand.z + dz);
        if (b?.boundingBox !== "empty") continue;
        const i = at(stand.x + dx, stand.y + dy, stand.z + dz);
        grid[i] = 1;
        names.set(i, b.name);
      }
    }
  }
  /** A cell in open space, not in a passage: ROOMY or more of the 26 round it open (a stair, a tunnel or a shaft has fewer). */
  const roomy = (c: Cell): boolean => {
    let n = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) if ((dx || dy || dz) && grid[at(c.x + dx, c.y + dy, c.z + dz)]) n++;
    return n >= ROOMY;
  };
  const ids = new Map<string, number>();
  const cells: Cell[] = [];
  for (let dx = -CUBE; dx <= CUBE; dx++) {
    for (let dy = -CUBE; dy <= CUBE; dy++) {
      for (let dz = -CUBE; dz <= CUBE; dz++) {
        const x = stand.x + dx;
        const y = stand.y + dy;
        const z = stand.z + dz;
        if (!grid[at(x, y, z)]) continue;
        ids.set(key(x, y, z), cells.length);
        cells.push({ x, y, z });
      }
    }
  }
  const n = cells.length;
  const SRC = 2 * n;
  const SNK = 2 * n + 1;
  const head = new Int32Array(2 * n + 2).fill(-1);
  const to: number[] = [];
  const cap: number[] = [];
  const next: number[] = [];
  const edge = (u: number, v: number, c: number): void => {
    to.push(v);
    cap.push(c);
    next.push(head[u]);
    head[u] = to.length - 1;
    to.push(u);
    cap.push(0);
    next.push(head[v]);
    head[v] = to.length - 1;
  };
  const eye = { x: stand.x + 0.5, y: stand.y + EYE, z: stand.z + 0.5 };
  const own = new Set([key(stand.x, stand.y, stand.z), key(stand.x, stand.y + 1, stand.z)]);
  for (let i = 0; i < n; i++) {
    const c = cells[i];
    const k = key(c.x, c.y, c.z);
    const keep = kept.has(k) || own.has(k);
    const mob = mobs.some((m) => boxHits(m, MOB_HALF, MOB_HEIGHT, c));
    const name = names.get(at(c.x, c.y, c.z)) ?? "";
    const reach = Math.hypot(c.x + 0.5 - eye.x, c.y + 0.5 - eye.y, c.z + 0.5 - eye.z) <= SEAL_REACH;
    edge(2 * i, 2 * i + 1, keep || mob || !FILLABLE.has(name) || !reach ? INF : 1);
    if (keep) edge(SRC, 2 * i, INF);
    const far = Math.max(Math.abs(c.x - stand.x), Math.abs(c.y - stand.y), Math.abs(c.z - stand.z)) >= SINK_FROM;
    if (!keep && (mob || (far && !outside?.(c.x, c.y, c.z) && roomy(c)))) edge(2 * i + 1, SNK, INF);
    for (const [fx, fy, fz] of FACES) {
      const j = ids.get(key(c.x + fx, c.y + fy, c.z + fz));
      if (j !== undefined) edge(2 * i + 1, 2 * j, INF);
    }
  }
  const total = 2 * n + 2;
  const via = new Int32Array(total);
  let flow = 0;
  for (;;) {
    via.fill(-1);
    via[SRC] = -2;
    const queue = [SRC];
    for (let q = 0; q < queue.length && via[SNK] === -1; q++) {
      const u = queue[q];
      for (let e = head[u]; e !== -1; e = next[e]) {
        if (cap[e] <= 0 || via[to[e]] !== -1) continue;
        via[to[e]] = e;
        queue.push(to[e]);
      }
    }
    if (via[SNK] === -1) break;
    let f = INF;
    for (let v = SNK; v !== SRC; v = to[via[v] ^ 1]) f = Math.min(f, cap[via[v]]);
    if (f >= INF) return null;
    for (let v = SNK; v !== SRC; v = to[via[v] ^ 1]) {
      cap[via[v]] -= f;
      cap[via[v] ^ 1] += f;
    }
    flow += f;
    if (flow > maxCells) return null;
  }
  // The cut: the cells whose way in is reached from the bot's side in what is left, and whose way out is not.
  const reached = new Uint8Array(total);
  reached[SRC] = 1;
  const queue = [SRC];
  for (let q = 0; q < queue.length; q++) {
    for (let e = head[queue[q]]; e !== -1; e = next[e]) {
      if (cap[e] <= 0 || reached[to[e]]) continue;
      reached[to[e]] = 1;
      queue.push(to[e]);
    }
  }
  const cut: Cell[] = [];
  for (let i = 0; i < n; i++) if (reached[2 * i] && !reached[2 * i + 1]) cut.push(cells[i]);
  return cut.sort((a, b) => a.y - b.y || Math.hypot(a.x - stand.x, a.z - stand.z) - Math.hypot(b.x - stand.x, b.z - stand.z));
}

export interface SealPlan {
  /** Where the bot stands to seal: its own cell, or one a few steps back along its way. */
  stand: Cell;
  /** Steps back along the way (0: where it stands). */
  back: number;
  /** The cells to fill, lowest first ([]: nothing open joins the stand to the cave near it). */
  cells: Cell[];
  /** The way back the seal keeps open (keys "x,y,z"). */
  kept: Set<string>;
}

export interface SealInput {
  lookup: SealLookup;
  /** The bot's standing cell. */
  bot: Cell;
  /** The way it came, oldest first (points of its trail; its own place may be last). */
  trail: readonly Vec3Like[];
  /** The hostiles' feet. */
  mobs: readonly Vec3Like[];
  /** A cell under the open sky up high (the surface a stair came from): never the cave's side. */
  outside?: (x: number, y: number, z: number) => boolean;
  /** Blocks at most (the carried ones, MAX_SEAL). */
  maxCells?: number;
}

/** The seal to make: the stand that needs the fewest blocks (ties: the nearer), or why there is none (pure). */
export function openingSealPlan(input: SealInput): SealPlan | { why: string } {
  const { lookup, bot } = input;
  const max = Math.min(MAX_SEAL, input.maxCells ?? MAX_SEAL);
  const stands = wayStands(lookup, input.trail, bot);
  if (stands.length < 2) return { why: "no way back known to keep open" };
  let best: SealPlan | null = null;
  for (let back = 0; back <= STAND_BACK && back < stands.length - 1; back++) {
    const stand = stands[back];
    if (Math.hypot(stand.x - bot.x, stand.y - bot.y, stand.z - bot.z) > STAND_NEAR) break;
    const kept = keptCells(lookup, stands.slice(back));
    const cut = sealCut(lookup, stand, kept, input.mobs, max, input.outside);
    if (cut === null) continue;
    if (cut.length === 0 && back === 0) return { stand, back, cells: [], kept };
    if (cut.length === 0) continue;
    if (!best || cut.length < best.cells.length) best = { stand, back, cells: cut, kept };
  }
  return best ?? { why: `the opening needs more than ${max} blocks, or a mob, water or lava is in it` };
}

// ---- the body ---------------------------------------------------------------------------------------------

export interface SealOutcome {
  /** The block used, and the cells filled (the cut's and their supports). */
  block: string | null;
  placed: Cell[];
  /** The cut's cells still open. */
  left: Cell[];
  /** Where it stood to seal, and how many steps back along its way that was. */
  stand?: Cell;
  back?: number;
  /** Why nothing (or not all) was done. */
  why?: string;
}

function lookupOf(bot: Bot): SealLookup {
  return (x, y, z) => {
    const b = bot.blockAt(new Vec3(x, y, z));
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
}

/** A lookup read once per cell (for one plan: the cube is read for each stand looked at). */
function once(lookup: SealLookup): SealLookup {
  const seen = new Map<string, ReturnType<SealLookup>>();
  return (x, y, z) => {
    const k = key(x, y, z);
    if (!seen.has(k)) seen.set(k, lookup(x, y, z));
    return seen.get(k);
  };
}

/** The most carried of the plain blocks, and how many. */
function sealBlock(bot: Bot): { name: string; count: number } | null {
  const counts = new Map<string, number>();
  for (const i of bot.inventory.items()) if (SEAL_BLOCKS.includes(i.name)) counts.set(i.name, (counts.get(i.name) ?? 0) + i.count);
  const [name, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
  return name ? { name, count: count ?? 0 } : null;
}

/** A solid face beside the cell that the eyes see now, within reach (as mc.place picks one). */
function faceSeen(bot: Bot, c: Cell): boolean {
  const eye = eyesOf(bot);
  for (const [fx, fy, fz] of FACES) {
    const n = bot.blockAt(new Vec3(c.x + fx, c.y + fy, c.z + fz));
    if (!n || n.boundingBox !== "block" || LIQUID.has(n.name)) continue;
    if ("sight" in faceSight(bot.world, eye, n.position, { x: -fx, y: -fy, z: -fz })) return true;
  }
  return false;
}

/**
 * Onto the middle of the stand, sneaking (no step off an edge): a bot 0.2 off it reaches with its box into the cell
 * beside it, and a block cannot go where the placer's own box is (the first server run: the opening's two middle
 * cells were left open, the bot's box 0.1 into them).
 */
async function ontoMiddle(ctx: ActionContext, stand: Cell): Promise<void> {
  const { bot } = ctx;
  const target = { x: stand.x + 0.5, z: stand.z + 0.5 };
  const off = (): number => Math.hypot(bot.entity.position.x - target.x, bot.entity.position.z - target.z);
  if (off() < 0.15) return;
  stopNavigation(bot);
  const p = bot.entity.position;
  await bot.look(Math.atan2(-(target.x - p.x), -(target.z - p.z)), 0, true);
  bot.setControlState("sneak", true);
  bot.setControlState("forward", true);
  try {
    await waitFor(ctx, () => off() < 0.15, 1500, 10);
  } finally {
    bot.setControlState("forward", false);
    bot.setControlState("sneak", false);
  }
  await waitFor(ctx, () => bot.entity.onGround, 500, 25);
}

/**
 * Seals the opening between the bot's way and the cave beside it with carried blocks (see the file's head): `mobs` the
 * hostiles' feet now, `outside` the surface's cells. Throws only aborted.
 */
export async function sealOpening(ctx: ActionContext, options: { mobs: () => Vec3Like[]; outside?: (x: number, y: number, z: number) => boolean }): Promise<SealOutcome> {
  const { bot } = ctx;
  throwIfAborted(ctx);
  const carried = sealBlock(bot);
  if (!carried) return { block: null, placed: [], left: [], why: "no plain blocks carried (cobblestone, dirt) to seal it with" };
  const lookup = lookupOf(bot);
  const feet = (): Cell => {
    const p = bot.entity.position;
    return standOf(lookup, p) ?? { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
  };
  const trail = airTrailOf(bot).filter((p) => Date.now() - p.t <= 180_000);
  const plan = openingSealPlan({ lookup: once(lookup), bot: feet(), trail, mobs: options.mobs(), outside: options.outside, maxCells: carried.count });
  if ("why" in plan) return { block: carried.name, placed: [], left: [], why: plan.why };
  if (plan.cells.length === 0) return { block: carried.name, placed: [], left: [], stand: plan.stand, back: 0, why: "nothing open joins its way to the cave near it" };
  if (plan.back > 0) {
    try {
      await runGoal(ctx, new goals.GoalBlock(plan.stand.x, plan.stand.y, plan.stand.z), 6000, `back ${plan.back} along the way to seal the cave`);
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted") throw error;
      return { block: carried.name, placed: [], left: plan.cells, stand: plan.stand, back: plan.back, why: `could not step back to ${key(plan.stand.x, plan.stand.y, plan.stand.z)}: ${error.message.slice(0, 80)}` };
    }
  }
  // Planned again from where it stands now (the mobs move), the way back as first planned; onto the stand's middle first.
  await ontoMiddle(ctx, plan.stand).catch((error: unknown) => {
    if (error instanceof ActionError && error.code === "aborted") throw error;
  });
  const here = feet();
  const again = here.x === plan.stand.x && here.y === plan.stand.y && here.z === plan.stand.z ? sealCut(once(lookup), here, plan.kept, options.mobs(), Math.min(MAX_SEAL, carried.count), options.outside) : plan.cells;
  const todo = (again ?? plan.cells).slice();
  const placed: Cell[] = [];
  const failed: Cell[] = [];
  let supports = 0;
  const own = (c: Cell): boolean => boxHits(bot.entity.position, BOT_HALF, BOT_HEIGHT, c);
  const free = (c: Cell): boolean => {
    const b = lookup(c.x, c.y, c.z);
    return !!b && b.boundingBox === "empty" && FILLABLE.has(b.name) && !own(c) && !options.mobs().some((m) => boxHits(m, MOB_HALF, MOB_HEIGHT, c));
  };
  const put = async (c: Cell): Promise<boolean> => {
    try {
      await place(ctx, carried.name, c);
      placed.push(c);
      return true;
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted") throw error;
      return false;
    }
  };
  for (let round = 0; round < 3 * MAX_SEAL && todo.length > 0; round++) {
    throwIfAborted(ctx);
    for (let i = todo.length - 1; i >= 0; i--) if (!open(lookup, todo[i].x, todo[i].y, todo[i].z)) todo.splice(i, 1);
    if (todo.length === 0) break;
    const next = todo.find((c) => free(c) && faceSeen(bot, c));
    if (next) {
      todo.splice(todo.indexOf(next), 1);
      if (!(await put(next))) failed.push(next);
      continue;
    }
    // Nothing to place against: a support beside a cell still open (under it first), on the cave's side, not the way back.
    let support: Cell | null = null;
    for (const c of todo) {
      for (const [fx, fy, fz] of FACES) {
        const s = { x: c.x + fx, y: c.y + fy, z: c.z + fz };
        if (plan.kept.has(key(s.x, s.y, s.z)) || todo.some((t) => t.x === s.x && t.y === s.y && t.z === s.z) || !free(s) || !faceSeen(bot, s)) continue;
        support = s;
        break;
      }
      if (support) break;
    }
    if (!support || supports >= MAX_SUPPORTS || !(await put(support))) break;
    supports++;
  }
  const left = [...todo, ...failed].filter((c) => open(lookup, c.x, c.y, c.z));
  return { block: carried.name, placed, left, stand: plan.stand, back: plan.back, ...(left.length > 0 ? { why: `${left.length} of the opening's cells left open (nothing to place against in sight, or a mob in the way)` } : {}) };
}
