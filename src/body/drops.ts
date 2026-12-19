// Drops on purpose with a full water bucket (4j): off the edge of a tower, a pillar or a bridge,
// the fall reflex catching the fall (4g), instead of digging down or a long way round. One drop at a
// time, each with the bucket full again before the next is looked for: the pathfinder's search has
// no state for "the water is back", so a drop is a step of its own, taken before the pathfinder
// plans the rest of the way from the landing.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { guarded, sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { pickTool } from "./blocks";
import { equipUnlocked } from "./items";
import { LANDING_CLEAR_SECONDS, breathClouds, inCloud, stepDeeperIn } from "./breath";
import { islandY, outOfDragonReach, perchedDragonNear } from "./dragon";
import { catchable, dimensionRefusal, fallBreakerOf, predictFallFrom, type FallPrediction } from "./fallBreak";
import { expectStepOff, onNarrowPerch, stopNavigation } from "./nav";
import { standingCell } from "./pillar";

/** Shorter drops are no fall worth the water: the pathfinder walks down those itself (it drops up to 4). */
export const MIN_DROP = 5;
/**
 * The highest planned drop. 4g's arena caught every fall up to 119 blocks (10 of 10 at 80 and at 119,
 * 5 of 5 at 248), and up to about 115 the landing block is within reach in at least one tick by the
 * arithmetic; 60 keeps well inside that, and covers the End's highest pillar tops (104) above the
 * island's ground (60 to 70).
 */
export const MAX_DROP = 60;

export interface Drop {
  /** The way off the edge, and the cell beside the bot's it steps into. */
  dir: Vec3;
  edge: Vec3;
  prediction: FallPrediction;
  height: number;
}

/** Whether the bot can drop on purpose now: a full water bucket, the fall reflex running, water that stays (not the Nether). */
export function canDrop(bot: Bot): boolean {
  if (!fallBreakerOf(bot)) return false;
  if (dimensionRefusal(String(bot.game?.dimension ?? ""))) return false;
  return bot.inventory.slots.some((item, i) => i >= 9 && item?.name === "water_bucket");
}

const DIRS = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];

/** Ground this far below a cell beside the landing, or more, is no edge to slip off. */
const EDGE_DEPTH = 4;

/**
 * A landing well on the ground, not at an edge: ground under the feet's own column, and under every
 * cell round it within 4 below (4k: in g2 a goTo dropped from its pillar on the arrival platform onto
 * the platform's last row, half over the void, with the water caught, and the bot slipped off into
 * the void moments later).
 */
function landsInside(bot: Bot, feet: Vec3): boolean {
  const cell = feet.floored();
  const solid = (p: Vec3): boolean => bot.blockAt(p)?.boundingBox === "block";
  if (!solid(cell.offset(0, -1, 0))) return false;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if (dx === 0 && dz === 0) continue;
      let ground = false;
      for (let dy = 0; dy <= EDGE_DEPTH && !ground; dy++) ground = solid(cell.offset(dx, -dy, dz));
      if (!ground) return false;
    }
  }
  return true;
}

/**
 * The drops off the edges of the cell the bot stands on that the fall reflex would catch, 5 to 60
 * blocks, by the bot's own physics for a step off at walking speed: onto ground it can put the water
 * on or against a block beside; never into the void, lava or water, never into the air beside a
 * solid block at the feet or the head. Ordered by `score`, lower first, those `accept` lets through.
 */
export function findDrops(bot: Bot, score: (d: Drop) => number, accept: (d: Drop) => boolean = () => true): Drop[] {
  return dropsFrom(bot, standingCell(bot) ?? bot.entity.position.floored(), score, accept);
}

/** findDrops's drops off the edges of the cell `feet` (12f: a cell across a pillar's top as well as the bot's own). */
function dropsFrom(bot: Bot, feet: Vec3, score: (d: Drop) => number, accept: (d: Drop) => boolean): Drop[] {
  const empty = (p: Vec3): boolean => {
    const b = bot.blockAt(p);
    return !!b && b.boundingBox === "empty" && b.name !== "water" && b.name !== "lava";
  };
  const out: Drop[] = [];
  for (const dir of DIRS) {
    const edge = feet.plus(dir);
    if (!empty(edge) || !empty(edge.offset(0, 1, 0)) || !empty(edge.offset(0, -1, 0))) continue;
    // Where the box leaves the block: the middle 0.8 past the cell's own middle, moving at a walk.
    const start = new Vec3(feet.x + 0.5 + dir.x * 0.85, feet.y, feet.z + 0.5 + dir.z * 0.85);
    const prediction = predictFallFrom(bot, start, new Vec3(dir.x * 0.12, 0, dir.z * 0.12), 120);
    const height = prediction.distance;
    if (height < MIN_DROP || height > MAX_DROP) continue;
    if (!catchable(bot, prediction)) continue;
    if (!landsInside(bot, prediction.feet)) continue;
    const drop = { dir, edge, prediction, height };
    if (accept(drop)) out.push(drop);
  }
  return out.sort((a, b) => score(a) - score(b));
}

/**
 * Steps off the edge and lets the fall reflex catch the fall, as a planned drop (the program is not
 * cut); then waits until it has landed and the water is back in the bucket. Returns the reflex's
 * account, or why there was none.
 */
export async function takeDrop(ctx: ActionContext, drop: Drop): Promise<string> {
  const { bot } = ctx;
  const fall = fallBreakerOf(bot);
  if (!fall) return "no fall reflex running to catch it";
  const reportsBefore = fall.reportsTotal;
  bot.clearControlStates();
  await bot.look(Math.atan2(-drop.dir.x, -drop.dir.z), 0, true);
  fall.expectDrop(5000);
  // 6b: the step guard lets this step off the edge go (nav.ts, keepStepsOnTheirLanding).
  expectStepOff(bot, 3000);
  // Off the edge is below the top: not merely off the ground (a jump, or a step down the program was
  // taking when the reflex came, leaves the ground too).
  const topY = bot.entity.position.y;
  try {
    bot.setControlState("forward", true);
    let off: boolean | null;
    try {
      off = await waitFor(ctx, () => bot.entity.position.y < topY - 0.6, 2500, 25);
    } finally {
      bot.setControlState("forward", false);
    }
    if (!off) return `did not get off the edge (now at ${rounded(bot.entity.position)})`;
    // The fall reflex's report, or the landing without one (a fall it did not take).
    await waitFor(ctx, () => fall.reportsTotal > reportsBefore || (bot.entity.onGround && bot.entity.position.y < topY - 1.5), 10000, 50);
    await fall.settled();
    if (fall.reportsTotal <= reportsBefore) return `stepped off the edge, but the fall reflex did not take the fall (now at ${rounded(bot.entity.position)})`;
    return fall.reports[fall.reports.length - 1].detail;
  } finally {
    // Whatever came of it, a later fall is no planned one.
    fall.expectDrop(0);
  }
}

/** A cell beside the one the bot stands on, level or a block up or down, that it can stand in. */
function walkableBeside(bot: Bot): boolean {
  const feet = standingCell(bot) ?? bot.entity.position.floored();
  const empty = (q: Vec3): boolean => bot.blockAt(q)?.boundingBox === "empty";
  const solid = (q: Vec3): boolean => bot.blockAt(q)?.boundingBox === "block";
  return DIRS.some((d) => [0, 1, -1].some((dy) => {
    const c = feet.plus(d).offset(0, dy, 0);
    return empty(c) && empty(c.offset(0, 1, 0)) && solid(c.offset(0, -1, 0)) && (dy !== 1 || empty(feet.offset(0, 2, 0)));
  }));
}

function rounded(p: Vec3Like): string {
  return `(${Math.round(p.x * 10) / 10}, ${Math.round(p.y * 10) / 10}, ${Math.round(p.z * 10) / 10})`;
}

// ---- 12f: the way down off a pillar is the water drop, however high (the owner's word, 2026-11-27) ---------------------
// g3f-fix-1: on the tallest pillar's top at 102 to 104, a few blocks in from its edge, leave_height found "no open edge at
// hand with a landing inside the island" (findDrops looks off the bot's own cell only); the model dug the pillar down
// (mc.pillar(-30), mc.digDown(60): obsidian, 9.4 s a block with a diamond pickaxe) into a shaft at 88, and the dragon
// struck it there through the blocks again and again (20 to 13), its pushes up out of the shaft and the falls back into it
// (31 and 38) caught by the clutch.

/**
 * 25c (docs/phases/25c.md; DROP_ACROSS_NO_DEEPER=off: the line): `acrossNoDeeper`: the walk across a top to its edge
 * (findDropsAcross, for leave_height, mc.smashCrystal's way down and a goTo's drop) takes no step into a breath cloud's
 * room from out of it, nor within it nearer its middle (breath.ts stepDeeperIn: the rule the pathfinder keeps since 22d2).
 * z25c at 502.8 min: leave_height, on pillar 2's top 2 from the middle of a fireball's cloud over its stand, walked for the
 * edge nearest by steps, east past the cloud's middle (1.7 to 2.2 from it at its hurts, pushed back from it at each), sneaking:
 * four hits in 4 s, dead there with a full water bucket. On the saved world's place an edge round the far side of the
 * cloud lay as near, 4 cells (breathTop25c.test.ts).
 */
export const dropKnobs = {
  acrossNoDeeper: (process.env.DROP_ACROSS_NO_DEEPER ?? "on").trim().toLowerCase() !== "off"
};

/** 12f: how far across a top the walk to its edge goes (the pillars are 7 to 11 wide). */
export const ACROSS_STEPS = 12;
/** 12f: inside a pillar, how far sideways the dig out to its edge goes. */
export const DIG_OUT_MAX = 4;
/**
 * The pillars' tops are 76 to 104 (the game's own, in every world), the island's ground 55 to 70 (mcagent-eval's): up from
 * here on one the drop is the way down. 21g: on another island moved with its perch (dragon.ts islandY), as its ground is.
 */
const PILLAR_UP_Y = 72;
const PILLARS_WITHIN = 55;

export interface DropAcross {
  drop: Drop;
  /** The cells walked over to the cell the drop is taken from, the last that cell. */
  path: Vec3[];
}

/** A cell of a top to walk on: feet and head open (no water or lava), a block under it (not iron bars). */
function walkable(bot: Bot, cell: Vec3): boolean {
  const open = (p: Vec3): boolean => {
    const b = bot.blockAt(p);
    return !!b && b.boundingBox === "empty" && b.name !== "water" && b.name !== "lava";
  };
  const under = bot.blockAt(cell.offset(0, -1, 0));
  return open(cell) && open(cell.offset(0, 1, 0)) && !!under && under.boundingBox === "block" && under.name !== "iron_bars";
}

/**
 * 12f: the drops off the edges of the top the bot stands on, from the cells nearest it first (level steps only, up to
 * ACROSS_STEPS): those of the nearest cells that have any, ordered by `score`, each with the walk there. The bot's own
 * cell is findDrops's. Empty when none.
 */
export function findDropsAcross(bot: Bot, score: (d: Drop) => number, accept: (d: Drop) => boolean = () => true, maxSteps = ACROSS_STEPS): DropAcross[] {
  const start = standingCell(bot) ?? bot.entity.position.floored();
  const seen = new Set<string>([start.toString()]);
  // 25c (dropKnobs.acrossNoDeeper): never deeper into the breath on the way.
  const clouds = dropKnobs.acrossNoDeeper ? breathClouds(bot) : [];
  let frontier: Array<{ cell: Vec3; path: Vec3[] }> = [{ cell: start, path: [] }];
  for (let step = 1; step <= maxSteps && frontier.length > 0; step++) {
    const next: Array<{ cell: Vec3; path: Vec3[] }> = [];
    const found: DropAcross[] = [];
    for (const f of frontier) {
      for (const dir of DIRS) {
        const cell = f.cell.plus(dir);
        if (seen.has(cell.toString()) || !walkable(bot, cell)) continue;
        if (clouds.length > 0 && stepDeeperIn(clouds, f.cell, cell)) continue;
        seen.add(cell.toString());
        const path = [...f.path, cell];
        for (const drop of dropsFrom(bot, cell, score, accept)) found.push({ drop, path });
        next.push({ cell, path });
      }
    }
    if (found.length > 0) return found.sort((a, b) => score(a.drop) - score(b.drop));
    frontier = next;
  }
  return [];
}

/** 12f: over the cells of a top, sneaking (never off its edge on the way), each to its middle. False when it did not get there. */
async function walkAcross(ctx: ActionContext, path: Vec3[]): Promise<boolean> {
  const { bot } = ctx;
  stopNavigation(bot);
  bot.clearControlStates();
  try {
    for (const [i, cell] of path.entries()) {
      const target = { x: cell.x + 0.5, z: cell.z + 0.5 };
      const until = Date.now() + 2500;
      for (;;) {
        throwIfAborted(ctx);
        const p = bot.entity.position;
        const off = Math.hypot(target.x - p.x, target.z - p.z);
        if (Math.floor(p.x) === cell.x && Math.floor(p.z) === cell.z && off < (i === path.length - 1 ? 0.2 : 0.4)) break;
        if (Date.now() > until) return false;
        await bot.look(Math.atan2(-(target.x - p.x), -(target.z - p.z)), 0, true);
        bot.setControlState("sneak", true);
        bot.setControlState("forward", true);
        await sleep(ctx, 50);
      }
    }
    return true;
  } finally {
    bot.setControlState("forward", false);
    bot.setControlState("sneak", false);
  }
}

/** 12f: the walk across the top to the drop's cell, then the drop from there (the same way off when it is still there). */
export async function takeDropAcross(ctx: ActionContext, choice: DropAcross, score: (d: Drop) => number, accept: (d: Drop) => boolean = () => true): Promise<{ walked: number; account: string }> {
  const { bot } = ctx;
  if (!(await walkAcross(ctx, choice.path))) return { walked: 0, account: `the walk of ${choice.path.length} across the top to its edge did not get there (now at ${rounded(bot.entity.position)})` };
  await waitFor(ctx, () => bot.entity.onGround, 1000, 25);
  const here = dropsFrom(bot, standingCell(bot) ?? bot.entity.position.floored(), score, accept);
  const drop = here.find((d) => d.dir.equals(choice.drop.dir)) ?? here[0];
  if (!drop) return { walked: choice.path.length, account: `walked ${choice.path.length} across the top, but no drop from there (now at ${rounded(bot.entity.position)})` };
  return { walked: choice.path.length, account: await takeDrop(ctx, drop) };
}

/**
 * 12f: up on one of the End's pillars (its obsidian under the feet, or beside them inside it), high over the island: the
 * way down is the water drop off its edge, never down through it.
 */
export function onPillarUp(bot: Bot): boolean {
  if (normalizeDimension(bot.game?.dimension) !== "the_end" || !bot.entity) return false;
  const p = bot.entity.position;
  if (p.y < islandY(bot, PILLAR_UP_Y) || Math.hypot(p.x, p.z) > PILLARS_WITHIN) return false;
  const feet = standingCell(bot) ?? p.floored();
  if (bot.blockAt(feet.offset(0, -1, 0))?.name === "obsidian") return true;
  return DIRS.some((d) => bot.blockAt(feet.plus(d))?.name === "obsidian");
}

/**
 * 12f: inside a pillar (no cell beside the feet to step to), out sideways to its edge: the direction with the fewest
 * blocks to the open (feet and head), each block dug with the best pickaxe carried and a step in after each; at most
 * DIG_OUT_MAX. Says what it did.
 */
async function digOutSideways(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const feet = standingCell(bot) ?? bot.entity.position.floored();
  const open = (p: Vec3): boolean => bot.blockAt(p)?.boundingBox === "empty";
  let best: { dir: Vec3; blocks: number } | null = null;
  for (const dir of DIRS) {
    for (let k = 1; k <= DIG_OUT_MAX + 1; k++) {
      const c = feet.plus(dir.scaled(k));
      if (open(c) && open(c.offset(0, 1, 0))) {
        if (!best || k - 1 < best.blocks) best = { dir, blocks: k - 1 };
        break;
      }
      const b = bot.blockAt(c);
      if (!b || b.name === "bedrock" || b.name === "lava" || b.name === "water") break;
    }
  }
  if (!best) return `no side out of the pillar within ${DIG_OUT_MAX} blocks`;
  stopNavigation(bot);
  for (let k = 1; k <= best.blocks; k++) {
    const c = feet.plus(best.dir.scaled(k));
    for (const cell of [c.offset(0, 1, 0), c]) {
      const block = bot.blockAt(cell);
      if (!block || block.boundingBox !== "block") continue;
      const tool = pickTool(bot, block, true);
      if (tool) await equipUnlocked(ctx, tool);
      await guarded(ctx, bot.dig(block, true), { timeoutMs: 20000, cancel: () => bot.stopDigging(), what: `digging the ${block.name} out sideways` });
    }
    if (!(await walkAcross(ctx, [c]))) return `dug ${k} out sideways, the step in did not take`;
  }
  return `dug ${best.blocks} out sideways to the pillar's edge`;
}

/**
 * 12f (the owner's word, 2026-11-27: he has a water bucket and is to come down with it as he normally does, however high
 * the obsidian tower): the way down off a top with a full water bucket. A drop the water clutch catches off the bot's own
 * cell; else the walk across the top to the nearest edge whose drop the clutch catches onto the island, and the drop
 * there; inside a pillar (`digOut`), out sideways to its edge first. Never dug down through it. `accept` as findDrops's (a
 * caller's landing rule). Null without a full bucket; else the account (a drop taken says "water placed").
 */
export async function dropOffTop(ctx: ActionContext, accept: (d: Drop) => boolean = () => true, options: { digOut?: boolean } = {}): Promise<string | null> {
  const { bot } = ctx;
  if (!canDrop(bot)) return null;
  const score = (d: Drop): number => d.height;
  const atHand = findDrops(bot, score, accept)[0];
  if (atHand) return takeDrop(ctx, atHand);
  let out = "";
  const feet = standingCell(bot) ?? bot.entity.position.floored();
  if (options.digOut !== false && !DIRS.some((d) => walkable(bot, feet.plus(d)))) {
    out = `${await digOutSideways(ctx)}; `;
    const now = findDrops(bot, score, accept)[0];
    if (now) return `${out}${await takeDrop(ctx, now)}`;
  }
  const across = findDropsAcross(bot, score, accept)[0];
  if (!across) return `${out}no edge of the top within ${ACROSS_STEPS} steps with a drop the water clutch catches onto the island`;
  const { walked, account } = await takeDropAcross(ctx, across, score, accept);
  return `${out}${walked > 0 ? `walked ${walked} across the top to its edge, then ` : ""}${account}`;
}

/**
 * A goTo's drop, when one saves real time: the bot on a narrow perch (a tower, a pillar's top, a
 * bridge: falls on two sides), the goal at least 5 blocks below its feet or (without a y) away from
 * the perch, a full water bucket, and a drop the reflex catches that lands nearer the goal. Coming
 * down a tower of n blocks by digging takes about a second a block (`pillar(-20)` 15 to 25 s); a
 * drop takes about two. Returns the drop's account, or null when no drop is taken.
 */
export async function dropTowards(ctx: ActionContext, target: { x: number; y?: number | null; z: number }, range = 1): Promise<string | null> {
  const { bot } = ctx;
  // 12f: up on one of the End's pillars, however wide its top (or inside it): the drop off its edge (dropOffTop).
  const pillarUp = onPillarUp(bot);
  if (!canDrop(bot) || !(onNarrowPerch(bot) || pillarUp)) return null;
  const p = bot.entity.position;
  const flat = (q: Vec3Like): number => Math.hypot(target.x - q.x, target.z - q.z);
  const hasY = typeof target.y === "number";
  // Already there (a goTo into range of something to shoot from up here): no drop.
  if (hasY ? Math.hypot(flat(p), (target.y as number) - p.y) <= range : flat(p) <= range) return null;
  if (hasY && (target.y as number) > p.y - MIN_DROP) return null;
  if (!hasY && flat(p) < 2) return null;
  // Without a y, only from a top with nothing to walk onto: a ledge beside higher ground is walked
  // off, not dropped from (4k: from its pillar beside the island's edge, a goTo dropped back down
  // onto the arrival platform instead of stepping onto the island). A pillar's top is no ledge.
  if (!hasY && !pillarUp && walkableBeside(bot)) return null;
  const clouds = breathClouds(bot);
  const dragon = perchedDragonNear(bot);
  const score = (d: Drop): number => flat(d.prediction.feet) + (hasY ? Math.abs((target.y as number) - d.prediction.feet.y) : 0);
  // Not past the goal's own height: a landing far below it is a climb back up. Never into the
  // dragon's breath: the pathfinder's own steps avoid it (a step in a cloud costs more), and the
  // drop is taken before the pathfinder plans.
  const accept = (d: Drop): boolean =>
    (!hasY || d.prediction.feet.y >= (target.y as number) - 2) &&
    flat(d.prediction.feet) <= flat(p) + 1 &&
    clouds.every((c) => !inCloud(c, d.prediction.feet, LANDING_CLEAR_SECONDS)) &&
    // Nor into the reach of the sitting dragon's head and neck, as the breath reflex's drop (4k).
    (!dragon || outOfDragonReach(dragon, d.prediction.feet));
  const drops = findDrops(bot, score, accept);
  if (drops.length > 0) return takeDrop(ctx, drops[0]);
  if (!pillarUp) return null;
  const account = await dropOffTop(ctx, accept);
  return account && !account.startsWith("no edge of the top") ? account : null;
}
