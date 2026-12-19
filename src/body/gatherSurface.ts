// Round gf1 (docs/phases/gf1.md): mc.gatherFood keeps to the surface; its walks do not go down into caves. The owner's word of
// 2026-12-07 (translated): "Also make sure the bot doesn't walk into caves in the gatherFood skill. Every time it comes upon a
// cave entrance it walks in without a second thought and goes deep down ... a bot in gatherFood should simply stay at the
// surface and not go deep into caves." Beside it his standing rules: food is gathered at the surface, early, in one go (the
// head of gatherFood.ts); caves only in full gear, and only as the mining opens them (bareCave.ts, caves.ts).
//
// The cases, all a leg of the call (gatherFood.ts walkLeg) whose end had no height:
// - z22a (snap-69573e66, test server 1, 100.0 to 101.3 min): from (971, 81, 173) a leg south to the column (971, 213) (legEnd's
//   fallback: no open ground in sight that way near the feet's height, so the column at any height); the plugin took a cell of
//   that column deep under its top as the leg's end, walked down a cave mouth to (972, 34, 212), 51 under the column's top
//   (85), and the call's next step climbed 50 s back up.
// - z21c (snap-4cf14b9f, 100.15 to 103.67 min): from (981, 68, 986) a leg south to the column (981, 1026) under a mountain (its
//   top 118): in by a cave mouth 7 blocks off, through the cave under the mountain, stuck by pointed dripstone at
//   (986, 50, 1031), then a climb of 3 minutes up through 66 blocks of rock.
// - z21e (snap-4cf14b9f, 7.9 min): the same, 28 down under a hill, and a climb of 35 s.
//
// The rule (surfaceKnobs.on; GATHER_SURFACE=off: the line):
// - A cell is below the surface (belowSurfaceTest) when it lies under cover, SURFACE_ROOF (3) or more full blocks that are no
//   tree parts over its head in its column (bareCave.ts's roof, caves.ts TREE: under a tree, a ledge or a house's roof it is
//   not), or lower than OUTSIDE_FROM_Y (56), where a cell under the open sky is a ravine's or a pit's (caves.ts).
// - The leg's end with no open ground in sight that way: the column's top with its height (surfaceEnd), within LEG_RISE of
//   the feet as the line's column was (its top within 24); none else, and the heading is left for another.
// - The call's walks from the surface (a leg; to prey, its fight; to a plant; to food lying; away from a hostile; the chickens'
//   last hunt at the call's end) under keepToSurface: no step into a cell below the surface that is open now (a cave's, a
//   ravine's, a tunnel's) nor any under y 56 (the plugin's step rule, laid as blocks.ts withNoWaterSteps lays one), and a plan
//   that still goes there (the landing of a drop, which the plugin does not weigh) refused before a step of it (nav.ts
//   withWalkVeto). A stair the walk digs through solid rock above y 56, and one the call dug before (its climb's, watchOwnDigs),
//   is the bot's own, not a cave: allowed (6n's below-ground test: up out of a sealed cell at the foot of a block of rock 11
//   high by its own stair, then down it again to the chickens at the block's foot). A walk that begins below the surface is
//   the line's.
// - Prey, plants and food lying below the surface are not chosen: in sight down a cave mouth, not followed in.
// Not touched: the climb up at a step's start (gatherFood.ts climbUp: its own rules, 6t's and 21e's), the fetches of stone, logs
// and coal for the cooking (collect's), and the reflexes' walks (the step rule lets them be while a reaction runs). No
// model-facing text: the refusal's words go to the trace's notes only.
import type { Bot } from "mineflayer";
import type { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { ROOF_SOLID } from "./bareCave";
import { OUTSIDE_FROM_Y, TREE } from "./caves";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { walkVetoOf, withWalkVeto, type WalkVeto } from "./nav";
import { reactingOf } from "./reacting";

/** gf1: the call's walks kept to the surface (the head of this file). GATHER_SURFACE=off: the line. */
export const surfaceKnobs = { on: (process.env.GATHER_SURFACE ?? "on").trim().toLowerCase() !== "off" };

/** Full blocks (no tree parts) over a cell's head that make it under cover: bareCave.ts's roof of a cave. */
export const SURFACE_ROOF = ROOF_SOLID;
/** A leg's end with no ground in sight that way: its column's top at most this far over or under the feet (the line's band). */
export const LEG_RISE = 24;
/** A column's roof is looked for from this far over the walk's start down (a cell higher up counts as open). */
export const SCAN_UP = 64;

export type SurfaceLookup = (x: number, y: number, z: number) => { name: string; boundingBox: string } | null | undefined;
/** Whether a cell (a body's feet, or a block of the way) lies below the surface. */
export type BelowTest = (x: number, y: number, z: number) => boolean;

/** A block that roofs a cave: a full block's box, and no tree part (caves.ts TREE: leaves, logs, mushrooms, snow blocks ...). */
export function roofBlock(b: { name: string; boundingBox: string } | null | undefined): boolean {
  return !!b && b.boundingBox === "block" && !TREE.test(b.name);
}

/** The height of the `roof`-th roofing block (roofBlock) of a column from `top` down to `bottom`, or -Infinity: pure. */
export function roofLine(lookup: SurfaceLookup, x: number, z: number, top: number, bottom: number, roof = SURFACE_ROOF): number {
  let found = 0;
  for (let y = top; y >= bottom; y--) if (roofBlock(lookup(x, y, z)) && ++found >= roof) return y;
  return -Infinity;
}

/**
 * Whether a cell lies below the surface (the head of this file): lower than OUTSIDE_FROM_Y, or SURFACE_ROOF roofing blocks or
 * more over its head (at y + 2 and up) in its column, each column read once from `top` down (pure on the lookup).
 */
export function belowSurfaceTest(lookup: SurfaceLookup, top: number): BelowTest {
  // Keyed by a number (the plugin asks the step rule some 60 times a node it weighs): x and z within the world's border.
  const lines = new Map<number, number>();
  return (x, y, z) => {
    if (y < OUTSIDE_FROM_Y) return true;
    const key = (x + 33554432) * 67108864 + (z + 33554432);
    let line = lines.get(key);
    if (line === undefined) {
      line = roofLine(lookup, x, z, top, OUTSIDE_FROM_Y);
      lines.set(key, line);
    }
    return line >= y + 2;
  };
}

/** A cell's key in a set (watchOwnDigs). */
export function cellKey(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}

/**
 * Whether a cell of a walk goes below the surface (keepToSurface): lower than OUTSIDE_FROM_Y whatever it holds, or below the
 * surface by belowSurfaceTest and open when the walk first looked at it (air, plants, water: a cave's, a ravine's, a tunnel's
 * that is there) and not dug by the bot itself (`own`: the call's own digs, its climb's stair). A block above OUTSIDE_FROM_Y
 * that the walk digs through, or that the call dug, is the bot's own stair, not a cave (6n's below-ground test: up out of a
 * sealed cell at the foot of a block of rock 11 high by its own stair, and down it again to the chickens at the block's
 * foot). Each cell is judged once, as the roof lines are: the plugin plans again after every block it digs (its
 * blockUpdate), and the cell it has just opened stays its own. Pure on the lookup.
 */
export function walkBelowTest(lookup: SurfaceLookup, top: number, own?: ReadonlySet<string>): BelowTest {
  const below = belowSurfaceTest(lookup, top);
  const open = new Map<number, Map<number, boolean>>();
  return (x, y, z) => {
    if (y < OUTSIDE_FROM_Y) return true;
    if (!below(x, y, z)) return false;
    const key = (x + 33554432) * 67108864 + (z + 33554432);
    let column = open.get(key);
    if (!column) {
      column = new Map();
      open.set(key, column);
    }
    let was = column.get(y);
    if (was === undefined) {
      was = lookup(x, y, z)?.boundingBox !== "block" && !own?.has(cellKey(x, y, z));
      column.set(y, was);
    }
    return was;
  };
}

const ownDigs = new WeakMap<Bot, Set<string>>();

/**
 * gf1: the cells the bot digs from now on (mineflayer's diggingCompleted) kept as its own for the walks under keepToSurface,
 * until the returned stop: mc.gatherFood holds it for the call, so the stair of its climb (6n) is no cave to its later walks.
 * The listener is put back at each physics tick when gone, as fallLog.ts's is (13b): mineflayer-pathfinder's reset while it
 * digs takes every diggingCompleted listener away (removeAllListeners with a second argument, which is no filter). A dig that
 * completes is told to the listeners there were at its emit, this one among them, so none is missed.
 */
export function watchOwnDigs(bot: Bot): () => void {
  const cells = new Set<string>();
  const dug = (block: { position?: Vec3 } | null): void => {
    if (block?.position) cells.add(cellKey(block.position.x, block.position.y, block.position.z));
  };
  const listen = (): void => {
    if (!bot.listeners("diggingCompleted").includes(dug as never)) bot.on("diggingCompleted", dug);
  };
  ownDigs.set(bot, cells);
  listen();
  bot.on("physicsTick", listen);
  return () => {
    bot.removeListener("physicsTick", listen);
    bot.removeListener("diggingCompleted", dug);
    if (ownDigs.get(bot) === cells) ownDigs.delete(bot);
  };
}

/** The first cell of a planned way (its moves' feet) below the surface, the walk's own start cell not counted; null: it keeps to the surface. Pure. */
export function wayBelow(path: ReadonlyArray<Vec3Like>, below: BelowTest, start?: Vec3Like): Vec3Like | null {
  for (const p of path) {
    const c = { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
    if (start && c.x === start.x && c.y === start.y && c.z === start.z) continue;
    if (below(c.x, c.y, c.z)) return c;
  }
  return null;
}

/**
 * The leg's end at a column with no open ground in sight that way (gatherFood.ts legEnd): the cell over the column's top, its
 * height given, when that top is dry (no water, lava or sea plants) and within LEG_RISE of the feet; null else. Pure.
 */
export function surfaceEnd(x: number, z: number, top: { y: number; name: string } | null, feetY: number): Vec3Like | null {
  if (!top || /water|lava|kelp|seagrass|bubble_column/.test(top.name)) return null;
  if (Math.abs(top.y + 1 - feetY) > LEG_RISE) return null;
  return { x, y: top.y + 1, z };
}

/** The bot's world as the test reads it (the state's name, its type's box), from what the client has; null unloaded. */
export function surfaceLookupOf(bot: Bot): SurfaceLookup {
  const types = bot.registry.blocksByStateId as unknown as Record<number, { name: string; boundingBox: string } | undefined>;
  const world = bot.world as unknown as { getBlockStateId(p: Vec3Like): number | null | undefined };
  const at = { x: 0, y: 0, z: 0 };
  return (x, y, z) => {
    at.x = x;
    at.y = y;
    at.z = z;
    const id = world.getBlockStateId(at);
    if (id === undefined || id === null) return null;
    return types[id] ?? null;
  };
}

/** A test of the bot's world, its columns read from SCAN_UP over `from` (the bot's feet by default). */
export function belowSurfaceOf(bot: Bot, from: Vec3Like = bot.entity.position): BelowTest {
  return belowSurfaceTest(surfaceLookupOf(bot), Math.floor(from.y) + SCAN_UP);
}

/** The feet's cell of a body at a position (on a slab or a path block, the cell it stands in). */
export function feetCell(p: Vec3Like): Vec3Like {
  return { x: Math.floor(p.x), y: Math.floor(p.y + 0.05), z: Math.floor(p.z) };
}

/** Whether the rule holds for the bot now: the knob on and in the overworld (the Nether's every cell is under its roof). */
export function surfaceRuleOn(bot: Bot): boolean {
  return surfaceKnobs.on && !!bot.entity && normalizeDimension(bot.game?.dimension) === "overworld";
}

type StepRule = (block: { position?: Vec3 }) => number;

/**
 * gf1: `work` (a walk of the call's) kept to the surface: from a start at the surface, no step of the plugin's into a cell
 * below it (walkBelowTest: open under cover and not the call's own dig, or under y 56; the step rule, Infinity: no such move;
 * not while a reaction runs, whose walks are the reflexes' own), and every plan of the walk judged (nav.ts withWalkVeto, after
 * a judge the context has already): one with such a cell is refused before a step of it, "unreachable" with where. A start
 * below the surface (by the cover alone), the rule off or out of the overworld: `work` as before. `say` gets the refusal's
 * line for the trace.
 */
export async function keepToSurface<T>(ctx: ActionContext, work: (ctx: ActionContext) => Promise<T>, say?: (line: string) => void): Promise<T> {
  const { bot } = ctx;
  if (!surfaceRuleOn(bot)) return work(ctx);
  const steps = (bot.pathfinder?.movements as unknown as { exclusionAreasStep?: StepRule[] } | undefined)?.exclusionAreasStep;
  if (!steps) return work(ctx);
  const start = feetCell(bot.entity.position);
  if (belowSurfaceOf(bot, start)(start.x, start.y, start.z)) return work(ctx);
  const below = walkBelowTest(surfaceLookupOf(bot), start.y + SCAN_UP, ownDigs.get(bot));
  const rule: StepRule = (block) => (block.position && reactingOf(bot) === null && below(block.position.x, block.position.y, block.position.z) ? Infinity : 0);
  const prior = walkVetoOf(ctx);
  const veto: WalkVeto = (path, status, what, from) => {
    const before = prior?.(path, status, what, from);
    if (before) return before;
    const at = wayBelow(path, below, start);
    if (!at) return null;
    const words = `${what}: refused, its way goes below the surface at (${at.x}, ${at.y}, ${at.z}), under cover or down a cave or a ravine: the gathering keeps to the surface`;
    say?.(words);
    return new ActionError("unreachable", words, { belowSurface: at });
  };
  steps.push(rule);
  try {
    return await work(withWalkVeto(ctx, veto));
  } finally {
    const i = steps.indexOf(rule);
    if (i >= 0) steps.splice(i, 1);
  }
}
