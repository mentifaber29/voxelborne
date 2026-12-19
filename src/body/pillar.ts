import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { guarded, sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { equipUnlocked } from "./items";
import { goals } from "mineflayer-pathfinder";
import { roundPos, runGoal, stopNavigation } from "./nav";
import { mine, pickTool } from "./blocks";
import { DRAGON_PROOF_BLOCKS } from "./dragon";
import { FORTRESS_PILLAR_MAX, fortressInSight, shooterSeeing } from "./climbRule";
import { blockInSight } from "./sight";
import { waterTop } from "./breathing";
import { aim } from "./aim";
import { carriedNow, standInForStone, stoneKeepOf } from "./pickaxePlan";
import { canDrop, dropOffTop, onPillarUp } from "./drops";
import { minYOf } from "./floorDig";
import { voidAllowed, voidUnder } from "./voidDeath";
import { asHelperStep } from "./placed";

/**
 * Blocks a pillar is built of, in the order they are used up: first what the ender dragon cannot
 * break (end stone, which only the End has), since a tower of anything else is cut under the bot
 * when the dragon flies through it (dragon.ts). Then the common stone and earth, and what else a
 * player stands on in the Nether (4m): soul sand and soul soil, which a hand digs and keeps (in 5e's
 * n3 the bot dug 22 soul sand by hand to climb back to its things, and the pillar found "no blocks
 * left to build on"), basalt, the wart blocks and nether bricks. Nothing that falls (sand, gravel),
 * hurts (magma) or is used for something else first (planks, logs, obsidian).
 */
export const PILLAR_BLOCKS = [
  ...DRAGON_PROOF_BLOCKS,
  "cobblestone",
  "cobbled_deepslate",
  "dirt",
  "netherrack",
  "blackstone",
  "stone",
  "soul_soil",
  "soul_sand",
  "basalt",
  "polished_basalt",
  "smooth_basalt",
  "polished_blackstone",
  "nether_bricks",
  "nether_wart_block",
  "warped_wart_block",
  "deepslate",
  "andesite",
  "diorite",
  "granite",
  "tuff",
  "coarse_dirt",
  "rooted_dirt",
  // 14d (z13i-s3, 330 min): the stronghold's stone bricks, full blocks a player builds on as on cobblestone (the dragon
  // breaks both): 27 were carried into the End and the towers counted none ("24 blocks needed ..., 0 carried"). Last, so
  // that every other block goes first as before.
  "stone_bricks",
  "cracked_stone_bricks",
  "mossy_stone_bricks"
];
export const pillarKnobs = {
  /** Off: a pillar is tried from a slab, a stair's low half or a carpet too (the line before w18: three jumps, three refused places). */
  lowBlockRule: true,
  /**
   * chk2: off (PILLAR_CENTRE=off), no step into the middle of the cell before a jump whose head would meet a block over
   * the next column (the line before chk2: from 0.3 off the middle in a hall two high, five jumps that rose 0.2 each).
   */
  centreUnderCeiling: (process.env.PILLAR_CENTRE ?? "on").trim().toLowerCase() !== "off"
};
/** A pillar higher than this in one call is refused: up there one knockback is a deadly fall. */
const MAX_PILLAR = 30;
/** How long one jump-and-place step may take before the pillar is given up. */
const STEP_MS = 2500;

export interface PillarResult {
  from: Vec3Like;
  to: Vec3Like;
  /** Blocks placed under the bot (going up) or dug from under it (going down). */
  placed: number;
  dug: number;
  /** 12f: down off one of the End's pillars it took the water drop off its edge instead of digging: how it went. */
  way?: string;
  /** 12p: blocks over the head dug on the way up (mc.pillar's digCaps). */
  capsDug?: number;
}

/** 12f: a drop off a pillar that was taken (the fall reflex's account of a fall, or a step off the edge). */
export const PILLAR_DROP_TAKEN = /fell \d|stepped off the edge/;

export function pillarBlockCarried(bot: Bot): boolean {
  return pillarBlock(bot) !== null;
}

/** A block a caller wants pillars of first (w2: the build's helper, so its materials stay its own). */
const PREFERRED = new WeakMap<Bot, string>();
export function preferPillarBlock(bot: Bot, name: string | null): void {
  if (name) PREFERRED.set(bot, name);
  else PREFERRED.delete(bot);
}

function pillarBlock(bot: Bot): string | null {
  const preferred = PREFERRED.get(bot);
  const order = preferred ? [preferred, ...PILLAR_BLOCKS] : PILLAR_BLOCKS;
  const chosen = order.find((name) => bot.inventory.items().some((i) => i.name === name)) ?? null;
  // 9f: the stone for the next pickaxes kept back while another of the pillar's blocks is carried (pickaxePlan.ts). 20d2: in
  // the Nether the overworld's stone too, whatever blackstone is carried (cobbleKeepKnobs).
  return preferred && chosen === preferred ? chosen : standInForStone(chosen, carriedNow(bot), order, stoneKeepOf(bot));
}

/**
 * The feet this close under the next cell count as standing in it: on soul sand (0.875 high), a
 * chest or farmland the bot stands in the cell above the block, as on a full block (4m: with
 * 0.05 the pillar took the soul sand's own cell for the feet and placed into it).
 */
const STANDING_ON_TOP = 0.2;
/** w18: the lowest top of a block (in its cell) a pillar goes up from: lower, the feet are in the block's own cell. */
export const PILLAR_FOOT_TOP = 1 - STANDING_ON_TOP;

function feetCell(bot: Bot): Vec3 {
  const p = bot.entity.position;
  return new Vec3(Math.floor(p.x), Math.floor(p.y + STANDING_ON_TOP), Math.floor(p.z));
}

function solid(bot: Bot, p: Vec3): boolean {
  return bot.blockAt(p)?.boundingBox === "block";
}

/**
 * 19h3 (docs/phases/19h3.md, voidDeath.ts, the owner's word of 2026-12-04): whether `block` (the one under the feet) has the
 * void under it and the void is let through now: in the End with none of the means against the crystals, a death allowed
 * there (crystalBook.ts deathAllowed). z19a-s1 at 379.5 min: mc.pillar(-30) dug 14 by hand through the island and stopped at
 * (9, 13, 0), "the end_stone under the feet has no floor under it".
 */
function overTheVoid(bot: Bot, block: Vec3): boolean {
  if (!voidAllowed(bot)) return false;
  return voidUnder((q) => {
    const b = bot.blockAt(new Vec3(q.x, q.y, q.z));
    return b ? { name: b.name, full: b.boundingBox === "block" } : null;
  }, block, minYOf(bot));
}

/** 19h3: the longest wait for the death after the last block over the void is dug (a fall of 320 and the void's blows). */
const VOID_FALL_MS = 15000;

/** Half the bot's width: its box is its position ± 0.3. */
const HALF_WIDTH = 0.3;

/**
 * A player in water deeper than this over its feet does not jump: holding the space bar swims it up
 * (0.4 for a player, as the game has it; the game jumps from the ground
 * only with the water's height over the box's bottom at most that).
 */
export const SWIM_UP_DEPTH = 0.4;

type WaterLookup = (p: Vec3) => Block | null;

/**
 * How deep the water stands over the feet, as the game measures it for the jump: the highest water
 * top among the cells the box (0.6 wide, 1.8 high) touches, less the feet's height; 0 without water.
 */
export function waterOverFeet(blockAt: WaterLookup, p: Vec3Like): number {
  let deepest = 0;
  const xs = new Set([Math.floor(p.x - HALF_WIDTH + 1e-3), Math.floor(p.x + HALF_WIDTH - 1e-3)]);
  const zs = new Set([Math.floor(p.z - HALF_WIDTH + 1e-3), Math.floor(p.z + HALF_WIDTH - 1e-3)]);
  for (let y = Math.floor(p.y + 1e-3); y <= Math.floor(p.y + 1.8 - 1e-3); y++) {
    for (const x of xs) {
      for (const z of zs) {
        const top = waterTop(blockAt, new Vec3(x, y, z));
        if (top !== null) deepest = Math.max(deepest, top - p.y);
      }
    }
  }
  return deepest;
}

/**
 * 6m: why no jump and place under the feet can be made here, the feet in water (null when they are
 * not): a player there swims up instead of jumping, and the block under its feet stays out of reach of
 * a place in the jump. In z1g the pillar placed 5 blocks under the feet at the foot of a waterfall
 * (mineflayer's physics rises in water with jump held, and the server took each place), drifting with
 * the current, and left the bot on a one-block seat inside the falls for 20 minutes.
 */
export function inWaterForPillar(blockAt: WaterLookup, p: Vec3Like): string | null {
  const deep = waterOverFeet(blockAt, p);
  if (deep <= SWIM_UP_DEPTH) return null;
  return `the feet are in water (${deep.toFixed(1)} deep over them): a player there swims up instead of jumping, and cannot place a block under its own feet`;
}

/**
 * w18 (the owner, 2026-11-30, the village's town hall: "build a tower on half slabs"): why no
 * block can be set under feet that stand on a block lower than a full one (null when they do not):
 * a bottom slab, the low half of a stair, a carpet, a bed. That block has the feet's own cell, so
 * the next block goes into the cell above it, and a jump (1.25 up) does not lift the feet over that
 * cell from half a block up. MrBob's build chose the slabs of the hall's platform as the foot of
 * its column, (161, 64, 85): three jumps, three places refused ("cannot place against
 * birch_planks at (161, 63, 85): birch_slab at (161, 64, 85)"), and the same again at the next
 * slab. From soul sand, farmland or a chest (the top within STANDING_ON_TOP of the next cell) the
 * pillar goes up as from a full block.
 */
export function lowBlockUnderFeet(blockAt: (p: Vec3) => Pick<Block, "name" | "boundingBox" | "shapes"> | null, p: Vec3Like): string | null {
  const cell = new Vec3(Math.floor(p.x), Math.floor(p.y + 1e-3), Math.floor(p.z));
  const up = p.y - cell.y;
  if (up < 0.03 || up >= 1 - STANDING_ON_TOP) return null;
  const own = blockAt(cell);
  if (!own || own.boundingBox !== "block") return null;
  // On it, not in it: one of its shapes' tops is where the feet are (a stair's low half too).
  if (!((own.shapes ?? []) as number[][]).some((shape) => Math.abs(shape[4] - up) < 0.05)) return null;
  return `the feet are on ${own.name} at (${cell.x}, ${cell.y}, ${cell.z}), which is lower than a full block: no block can be set under the feet from it (a jump does not clear the cell over it)`;
}

/**
 * chk2 (the owner's word of 2026-12-10: pillaring up has to work as it always did): the first block over a column the
 * box reaches into beside its own, in the cell the head rises into in the jump (feet + 2), or null. The room over its own
 * column is the caller's check. lookAudit8b's pillarUp7h and pillarUp7hKnock, red on the line before the batch of
 * rounds as after it: the bot stood 0.295 off the middle of its cell in a hall two high with only its own column's
 * ceiling dug (7h digs over the head), so its box reached 0.095 into the next column; the head met that column's stone
 * at the jump's start and each jump rose 0.20 ("climbed 0 of 2 (the jump and place under the feet did not take, once
 * (rose 0.20 in 1 s))", five jumps). A player steps into the middle of the block first.
 */
export function ceilingBeside(blockAt: (p: Vec3) => Pick<Block, "boundingBox"> | null, p: Vec3Like, feet: Vec3Like): Vec3 | null {
  for (const x of new Set([Math.floor(p.x - HALF_WIDTH + 1e-3), Math.floor(p.x + HALF_WIDTH - 1e-3)])) {
    for (const z of new Set([Math.floor(p.z - HALF_WIDTH + 1e-3), Math.floor(p.z + HALF_WIDTH - 1e-3)])) {
      if (x === feet.x && z === feet.z) continue;
      const cell = new Vec3(x, feet.y + 2, z);
      if (blockAt(cell)?.boundingBox === "block") return cell;
    }
  }
  return null;
}

/**
 * The cell the bot stands in, told by the block that holds it up: the one under its middle, or,
 * with its middle over the air, the block under its box nearest its middle. Null when nothing
 * under its box holds it (in the air). The middle is over the air at the edge of a block: the
 * pathfinder bridges from there (since 4d it walks out until the side face of the block under it
 * is in sight, the eyes past that face), and a bridging step cut short leaves the bot there. In
 * g1 4e twice, at x .1 of the last block, under a fireball's cloud: the block under its middle
 * was air, so neither the step up nor the dig down found anything to work with, and it stayed.
 */
export function standingCell(bot: Bot): Vec3 | null {
  const p = bot.entity.position;
  const y = Math.floor(p.y + STANDING_ON_TOP);
  const middle = new Vec3(Math.floor(p.x), y, Math.floor(p.z));
  if (solid(bot, middle.offset(0, -1, 0))) return middle;
  let best: Vec3 | null = null;
  let bestDistance = Infinity;
  for (const x of new Set([Math.floor(p.x - HALF_WIDTH + 1e-3), Math.floor(p.x + HALF_WIDTH - 1e-3)])) {
    for (const z of new Set([Math.floor(p.z - HALF_WIDTH + 1e-3), Math.floor(p.z + HALF_WIDTH - 1e-3)])) {
      const cell = new Vec3(x, y, z);
      if (!solid(bot, cell.offset(0, -1, 0))) continue;
      const distance = Math.hypot(x + 0.5 - p.x, z + 0.5 - p.z);
      if (distance < bestDistance) {
        best = cell;
        bestDistance = distance;
      }
    }
  }
  return best;
}

/**
 * What a player at the edge of a block does before it jumps to place under itself or digs under
 * itself: it steps back onto the middle of the block it stands on. Sneaking, which keeps the bot
 * from stepping off any edge. Waits for the ground first (a bot that is still falling from a dig
 * stands nowhere yet). Returns the cell it stands in then, or null in the air.
 */
export async function ontoTheMiddle(ctx: ActionContext): Promise<Vec3 | null> {
  const { bot } = ctx;
  await waitFor(ctx, () => bot.entity.onGround, 1000, 25);
  const cell = standingCell(bot);
  if (!cell) return null;
  const p = bot.entity.position;
  if (Math.floor(p.x) === cell.x && Math.floor(p.z) === cell.z) return cell;
  await sneakToMiddle(ctx, cell, 0.15);
  await waitFor(ctx, () => bot.entity.onGround, 500, 25);
  const q = bot.entity.position;
  return Math.floor(q.x) === cell.x && Math.floor(q.z) === cell.z ? cell : null;
}

/** Sneaking (no step off an edge), toward the middle of `cell` until within `within` of it (1.5 s at most). */
async function sneakToMiddle(ctx: ActionContext, cell: Vec3, within: number): Promise<void> {
  const { bot } = ctx;
  const p = bot.entity.position;
  const target = cell.offset(0.5, 0, 0.5);
  stopNavigation(bot);
  await bot.look(Math.atan2(-(target.x - p.x), -(target.z - p.z)), 0, true);
  bot.setControlState("sneak", true);
  bot.setControlState("forward", true);
  try {
    await waitFor(ctx, () => Math.hypot(bot.entity.position.x - target.x, bot.entity.position.z - target.z) < within, 1500, 10);
  } finally {
    bot.setControlState("forward", false);
    bot.setControlState("sneak", false);
  }
}

/**
 * chk2: under a block beside the head (ceilingBeside), into the middle of the feet's cell, close enough that the box is
 * within its own column once its slide has stopped: null when clear, else the block still in the way.
 */
async function clearOfCeilingBeside(ctx: ActionContext, feet: Vec3): Promise<Vec3 | null> {
  const { bot } = ctx;
  const beside = (): Vec3 | null => ceilingBeside((q) => bot.blockAt(q), bot.entity.position, feet);
  for (let step = 0; step < 2 && beside(); step++) {
    await sneakToMiddle(ctx, feet, 0.08);
    await waitFor(ctx, () => bot.entity.onGround && Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) < 0.005, 500, 10);
  }
  return beside();
}

/**
 * One block up: look straight down, jump, and in the air place a block on the one the bot stood
 * on, then land on it. Not through the pathfinder: its tower goal counts as reached in the jump,
 * and from the edge of a one-wide stair it found no way at all (g1, out of the breath). From the
 * edge of a block it steps onto the block's middle first.
 */
export async function stepUp(ctx: ActionContext): Promise<boolean> {
  return (await stepUpOrWhy(ctx)) === null;
}

/**
 * As stepUp; null when the bot went up, else why not. `tries`: jumps before it gives up. `onRise` (7h): called once in
 * each jump, in the physics tick the feet first rise, a few ticks before the block goes in (a blow at a mob pressed
 * against the bot: its knockback takes its box out of the cell in time).
 */
export async function stepUpOrWhy(ctx: ActionContext, tries = 3, onRise?: () => void): Promise<string | null> {
  const { bot } = ctx;
  if (!pillarBlock(bot)) return "no blocks to step up on";
  const wet = inWaterForPillar((p) => bot.blockAt(p), bot.entity.position);
  if (wet) return wet;
  if (!(await ontoTheMiddle(ctx))) return "nothing under the feet to stand on";
  // A place that reaches the server after the bot has come back down into the cell is refused;
  // a busy machine (runs side by side) makes that likelier, so three tries.
  const misses: string[] = [];
  // w16: the block set under the feet is a helper block (placed.ts): on a building site it is taken down again.
  asHelperStep(bot, true);
  try {
    for (let attempt = 0; attempt < tries; attempt++) {
      const result = await jumpAndPlace(ctx, onRise);
      if (result === "up") return null;
      if (!result.startsWith("missed")) return result;
      misses.push(result.replace(/^missed: ?/, ""));
    }
  } finally {
    asHelperStep(bot, false);
  }
  return `the jump and place under the feet did not take, ${tries === 3 ? "three times" : tries === 1 ? "once" : `${tries} times`} (${misses.join("; ")})`;
}

/** "up", "missed" (try again), or why it cannot be done from here. */
async function jumpAndPlace(ctx: ActionContext, onRise?: () => void): Promise<string> {
  const { bot } = ctx;
  const block = pillarBlock(bot);
  if (!block) return "no blocks to step up on";
  await waitFor(ctx, () => bot.entity.onGround, 1000, 25);
  // Each try: the water may have come over the feet since the last (a current, a stream let in).
  const wet = inWaterForPillar((p) => bot.blockAt(p), bot.entity.position);
  if (wet) return wet;
  // w18: from a slab, a stair's low half or a carpet no jump gets a block under the feet.
  const low = pillarKnobs.lowBlockRule ? lowBlockUnderFeet((p) => bot.blockAt(p), bot.entity.position) : null;
  if (low) return low;
  const feet = feetCell(bot);
  const below = bot.blockAt(feet.offset(0, -1, 0));
  if (!below || below.boundingBox !== "block") return "nothing under the feet to stand on";
  // Room for the head one block higher.
  if (solid(bot, feet.offset(0, 2, 0))) return `${bot.blockAt(feet.offset(0, 2, 0))?.name ?? "a block"} above the head`;
  // chk2: and none over the part of the box beside its own column (off the middle under a ceiling): the middle first.
  if (pillarKnobs.centreUnderCeiling) {
    const beside = await clearOfCeilingBeside(ctx, feet);
    if (beside) return `missed: ${bot.blockAt(beside)?.name ?? "a block"} at (${beside.x}, ${beside.y}, ${beside.z}) over the head beside its cell, after a step to the middle`;
  }
  await equipUnlocked(ctx, block);
  stopNavigation(bot);
  // 8b: straight down before the jump, turned as a player turns it (aim.ts), and held through the jump and the place:
  // the server and a watcher have the bot looking at the block it places on. A forced look had turned it in one tick.
  await aim(bot, null, -Math.PI / 2, { signal: ctx.signal, settle: 0 });
  const startY = bot.entity.position.y;
  // The feet above the cell the block goes into: from soul sand that is above 1.125 up, at the jump's top.
  const clearOf = Math.max(startY + 1.1, feet.y + 1.02);
  let top = startY;
  let forced = 0;
  let placeError = "";
  const onTick = (): void => {
    top = Math.max(top, bot.entity.position.y);
  };
  const onForced = (): void => {
    forced++;
  };
  bot.on("physicsTick", onTick);
  bot.on("forcedMove", onForced);
  bot.setControlState("jump", true);
  try {
    // The place in the physics tick after the feet are above the cell, that tick's position sent to
    // the server first (mineflayer sends it after the tick's handlers), and with the look the bot
    // already has, straight down: no timer between, no look to wait for. Under a shard run's load
    // the jump's window (the feet above the cell, about 5 ticks) went by between a timer's looks,
    // and the place was refused (gaze.itest, three shard runs in a row; 4p).
    const sent = await placeInTheJump(ctx, below, clearOf, startY, onRise);
    throwIfAborted(ctx);
    if (sent === "no rise") return `missed: rose ${(top - startY).toFixed(2)} in 1 s${forced ? `, moved back by the server ${forced} times` : ""}`;
    if (sent !== "sent") placeError = sent;
  } finally {
    bot.setControlState("jump", false);
  }
  try {
    // The server's block, and the bot on it: a block whose update came after the bot was down again
    // has the server put the bot on top of it (a move back); wait for both.
    await waitFor(ctx, () => solid(bot, feet), 1500, 10);
    await waitFor(ctx, () => bot.entity.onGround && (bot.entity.position.y > startY + 0.8 || !solid(bot, feet)), STEP_MS, 10);
    if (solid(bot, feet) && bot.entity.position.y <= startY + 0.8) await waitFor(ctx, () => bot.entity.position.y > startY + 0.8, 1000, 10);
  } finally {
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("forcedMove", onForced);
  }
  // Onto soul sand from a full block it is 0.875 up.
  if (solid(bot, feet) && bot.entity.position.y > startY + 0.8) return "up";
  return `missed: rose ${(top - startY).toFixed(2)}, the block ${solid(bot, feet) ? "there" : "not there"}, the feet ${(bot.entity.position.y - startY).toFixed(2)} up${placeError ? ` (the place: ${placeError.slice(0, 80)})` : ""}${forced ? `, moved back by the server ${forced} times` : ""}`;
}

/**
 * Jumps (the jump control already on) and, in the physics tick after the feet rose above
 * `clearOf`, sends the place on the top of `below`, looking where the bot looks: "sent", "no rise"
 * (not above it within 20 ticks), or why the place was refused.
 */
function placeInTheJump(ctx: ActionContext, below: Block, clearOf: number, startY = -Infinity, onRise?: () => void): Promise<string> {
  const { bot } = ctx;
  return new Promise((resolve) => {
    let above = false;
    let ticks = 0;
    const finish = (outcome: string): void => {
      bot.removeListener("physicsTick", onTick);
      clearTimeout(timer);
      resolve(outcome);
    };
    const onTick = (): void => {
      ticks++;
      if (ctx.signal.aborted) return finish("aborted");
      if (above) {
        // Once: off the ticks before the place (several ticks run at once when mineflayer catches up).
        bot.removeListener("physicsTick", onTick);
        bot.setControlState("jump", false);
        // The hooked place (a player's reach and sight, vanilla.ts) writes the packet before its first
        // wait when the bot is out of the cell, as here.
        const place = (bot as unknown as { _genericPlace(reference: Block, face: Vec3, options: Record<string, unknown>): Promise<void> })._genericPlace;
        place
          .call(bot, below, new Vec3(0, 1, 0), { forceLook: "ignore", swingArm: "right" })
          .then(
            () => finish("sent"),
            (error: unknown) => finish(error instanceof Error ? error.message : String(error))
          );
        return;
      }
      if (onRise && bot.entity.position.y > startY + 0.2) {
        const call = onRise;
        onRise = undefined;
        try {
          call();
        } catch {
          // a blow that could not be made: the place goes on
        }
      }
      if (bot.entity.position.y > clearOf) above = true;
      else if (ticks > 20) finish("no rise");
    };
    // Should the physics stop (no ticks at all).
    const timer = setTimeout(() => finish("no rise"), 3000);
    bot.on("physicsTick", onTick);
  });
}

/**
 * One block down: dig the block under the feet when the one under that is solid, so the drop is
 * one block. From the edge of a block it steps onto the block's middle first.
 */
export async function stepDown(ctx: ActionContext): Promise<boolean> {
  return (await stepDownOrWhy(ctx)) === null;
}

/** As stepDown; null when the bot went down, else why not. */
export async function stepDownOrWhy(ctx: ActionContext, maxDigMs = Infinity): Promise<string | null> {
  const { bot } = ctx;
  if (!(await ontoTheMiddle(ctx))) return "nothing under the feet to stand on";
  const feet = feetCell(bot);
  const under = bot.blockAt(feet.offset(0, -1, 0));
  if (!under || under.boundingBox !== "block") return "nothing under the feet to dig";
  if (under.hardness === null || under.hardness < 0) return `${under.name} under the feet cannot be dug`;
  // 19h3: over the void, in the End with none of the means against the crystals (a death allowed there), dug all the same.
  const intoVoid = !solid(bot, feet.offset(0, -2, 0)) && overTheVoid(bot, under.position);
  if (!solid(bot, feet.offset(0, -2, 0)) && !intoVoid) return `the ${under.name} under the feet has no floor under it`;
  const tool = pickTool(bot, under, true);
  if (tool) await equipUnlocked(ctx, tool);
  // Obsidian takes 9.4 s with a diamond pickaxe: too long to stand in a cloud for (g1 4e).
  if (bot.digTime(under) > maxDigMs) return `the ${under.name} under the feet takes ${(bot.digTime(under) / 1000).toFixed(1)} s to dig`;
  stopNavigation(bot);
  const startY = bot.entity.position.y;
  await bot.lookAt(under.position.offset(0.5, 1, 0.5), true);
  try {
    // Stopped with the action: a dig left going under a reflex that took over goes on digging the floor away.
    await guarded(ctx, bot.dig(under, true), { timeoutMs: bot.digTime(under) + 3000, cancel: () => bot.stopDigging(), what: `digging the ${under.name} under the feet` });
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    return `digging the ${under.name} under the feet failed (${error instanceof Error ? error.message : String(error)})`;
  }
  // 19h3: down into the void: the death waited for (the body cuts the program at it).
  if (intoVoid) {
    await waitFor(ctx, () => !(bot.health > 0), VOID_FALL_MS, 25);
    return !(bot.health > 0) ? null : `dug the ${under.name} over the void, and no death ${VOID_FALL_MS / 1000} s after`;
  }
  await waitFor(ctx, () => bot.entity.onGround && bot.entity.position.y < startY - 0.9, STEP_MS, 25);
  return bot.entity.position.y < startY - 0.9 ? null : "dug under the feet, but did not drop";
}

/**
 * The nearest cell on the bot's own level, over blocks it can walk on, with a solid column two
 * deep under it: where a bot out on a bridge can dig down. The way a player gets down: there is no
 * placing against the underside of the block under the feet (g1: the model did that to get down
 * from a bridge, which the server takes and a player cannot do).
 */
function columnToDigDown(bot: Bot): Vec3 | null {
  const start = standingCell(bot) ?? feetCell(bot);
  const standable = (c: Vec3): boolean => solid(bot, c.offset(0, -1, 0)) && !solid(bot, c) && !solid(bot, c.offset(0, 1, 0));
  const seen = new Set([start.toString()]);
  let frontier = [start];
  for (let step = 0; step <= 12 && frontier.length > 0; step++) {
    const next: Vec3[] = [];
    for (const cell of frontier) {
      if (solid(bot, cell.offset(0, -2, 0)) && standable(cell)) return cell;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = cell.offset(dx, 0, dz);
        if (seen.has(n.toString()) || !standable(n)) continue;
        seen.add(n.toString());
        next.push(n);
      }
    }
    frontier = next;
  }
  return null;
}

export interface PillarOptions {
  /**
   * 12p (z11j-s4: "a block above the head stops the pillar after 0/1/2/4" again and again, then the model's loop of
   * mc.mine and mc.pillar(1), 29 tries): a block over the head is dug as mc.mine digs it, and the pillar goes on. mc.pillar's.
   */
  digCaps?: boolean;
}

/** 12p: blocks dug over the head in one pillar at most (a pillar is 30 high at most). */
export const MAX_CAPS = 30;

/** 12p: blocks that fall when what holds them up is dug. */
const FALLS = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|.*_concrete_powder|anvil|chipped_anvil|damaged_anvil|dragon_egg|pointed_dripstone)$/;

/**
 * 12p: why the pillar does not dig the block over the head (`cap`), null when it may: mc.mine's own rules come after this
 * (lava touching it, water let down the column, the own shelter's wall, a pickaxe first). Here only what mc.mine does not
 * weigh for a dig from straight under it: a block that falls sitting on the cap (dug, it comes down the shaft onto the
 * head: a player in a one-wide shaft does not dig under gravel), and what no player digs.
 */
export function capRefusal(lookup: (p: Vec3) => { name: string; hardness?: number | null } | null, cap: Vec3): string | null {
  const block = lookup(cap);
  if (!block) return "not loaded";
  if (block.hardness === null || block.hardness === undefined || block.hardness < 0) return `${block.name} cannot be dug`;
  const over = lookup(cap.offset(0, 1, 0));
  if (over && FALLS.test(over.name)) return `${over.name} sits on it: dug from under it, it falls onto the head`;
  return null;
}

/**
 * 12p: the block over the head dug, as mc.mine digs it (blocks.ts: its refusals, a pickaxe made first where one can be,
 * the tool that makes it drop; one that drops nothing without a tool is dug all the same unless it is an ore, as the
 * pathfinder digs its way). Throws the pillar's "a block above the head stops the pillar" with the reason when it is not
 * dug.
 */
async function capDug(ctx: ActionContext, cap: Vec3, placed: number): Promise<void> {
  const { bot } = ctx;
  const name = bot.blockAt(cap)?.name ?? "a block";
  const at = `${name} at (${cap.x}, ${cap.y}, ${cap.z})`;
  const stop = (why: string): ActionError => new ActionError("cannot_place", `a block above the head stops the pillar after ${placed}: ${at}: ${why}`, { placed, cap: { name, position: { x: cap.x, y: cap.y, z: cap.z } } });
  const refusal = capRefusal((p) => bot.blockAt(p), cap);
  if (refusal) throw stop(refusal);
  try {
    // The drop falls onto the bot under it (the server's pickup): no walk after it, no wait for it.
    await mine(ctx, cap, { allowNoDrop: !/_ore$|^ancient_debris$/.test(name), pickUp: false });
  } catch (error) {
    if (ctx.signal.aborted || (error instanceof ActionError && error.code === "aborted")) throw error;
    throw stop(`not dug (${error instanceof Error ? error.message.slice(0, 300) : String(error)})`);
  }
  if (solid(bot, cap)) throw stop("still there after the dig");
}

/**
 * A pillar under the bot, `height` blocks, by jumping and placing a block under its feet each
 * time, without the pathfinder; a negative height goes back down by digging the blocks under its
 * feet one at a time (each drop one block). Needs a pillar block for every step up (cobblestone,
 * dirt, netherrack, stone, end stone...). `options.digCaps` (12p): a block over the head is dug first.
 */
export async function pillar(ctx: ActionContext, height: number, options: PillarOptions = {}): Promise<PillarResult> {
  const { bot } = ctx;
  if (!Number.isInteger(height) || height === 0 || Math.abs(height) > MAX_PILLAR) {
    throw new ActionError("invalid_argument", `pillar height must be a whole number from -${MAX_PILLAR} to ${MAX_PILLAR}, not 0, got ${height}`);
  }
  // No pillar up while a shooter sees the bot (5l, climbRule.ts): its top is the most exposed spot
  // there is (run D R475: mc.pillar(8) at a fortress, shot from 29 to 36 blocks, no way down).
  const seen = height > 0 ? shooterSeeing(bot) : null;
  if (seen) {
    throw new ActionError("cannot_place", `no pillar up while a ${seen.name} ${seen.distance} blocks away sees the bot: on top it is the most exposed spot there is; out of its sight first (behind blocks, round a corner)`, { placed: 0, shooter: seen });
  }
  // Near a fortress (its blocks in sight within 24) no higher than 3 (5n, climbRule.ts): the top is a
  // dead end the next walk digs down again, in every blaze's sight; a goTo walks the fortress's ways.
  const fortress = height > FORTRESS_PILLAR_MAX ? fortressInSight(bot, (cell) => blockInSight(bot, cell)) : null;
  if (fortress) {
    throw new ActionError("cannot_place", `no pillar higher than ${FORTRESS_PILLAR_MAX} by a fortress (${fortress.name} ${fortress.distance} blocks away in sight): its top is a dead end in every blaze's sight, and the next walk digs it down again; to get up onto it or to a spot, mc.goTo there (the way follows its stairs and bridges, built only where none leads)`, { placed: 0, fortress });
  }
  // 6m: no pillar up from water (inWaterForPillar): out onto dry land first.
  const wet = height > 0 ? inWaterForPillar((p) => bot.blockAt(p), bot.entity.position) : null;
  if (wet) {
    throw new ActionError("cannot_place", `no pillar up from here: ${wet}; get out of the water onto dry ground first (mc.goTo a dry cell on the bank), then build up from there`, { placed: 0 });
  }
  // w18: nor from a block lower than a full one (lowBlockUnderFeet): from a full block beside it.
  const low = height > 0 && pillarKnobs.lowBlockRule ? lowBlockUnderFeet((p) => bot.blockAt(p), bot.entity.position) : null;
  if (low) {
    throw new ActionError("cannot_place", `no pillar up from here: ${low}; step onto a full block beside it (mc.goTo) and build up from there`, { placed: 0 });
  }
  const from = roundPos(bot.entity.position);
  // 12f (the owner's word, 2026-11-27): down off one of the End's pillars with a full water bucket, the drop off its edge
  // first (across its top, out of it sideways from inside; g3f-fix-1 dug mc.pillar(-30) into a shaft, obsidian 9.4 s a
  // block, the dragon striking through it); with no drop taken (no edge with a landing on the island) it digs down as
  // before, and without water too.
  if (height < 0 && onPillarUp(bot) && canDrop(bot)) {
    const account = (await dropOffTop(ctx)) ?? "";
    if (PILLAR_DROP_TAKEN.test(account)) return { from, to: roundPos(bot.entity.position), placed: 0, dug: 0, way: `the water drop off the pillar's edge, not dug down: ${account}` };
  }
  let placed = 0;
  let dug = 0;
  // Out on a bridge (air under the block under the feet) the way down is back to the tower first.
  // The block under the feet is the one that holds the bot up, also at the edge of a block.
  const standing = standingCell(bot) ?? feetCell(bot);
  // 19h3: not with the void under it where a death is allowed (overTheVoid): dug down from here.
  if (height < 0 && solid(bot, standing.offset(0, -1, 0)) && !solid(bot, standing.offset(0, -2, 0)) && !overTheVoid(bot, standing.offset(0, -1, 0))) {
    const column = columnToDigDown(bot);
    if (!column) throw new ActionError("failed", "no solid column to dig down within 12 blocks on this level: the block under the feet has air under it, and a player cannot place under it from above", { dug });
    await runGoal(ctx, new goals.GoalBlock(column.x, column.y, column.z), 15000, `back to the solid column at (${column.x}, ${column.y}, ${column.z}) to dig down`);
  }
  // 12p: with `digCaps` (mc.pillar's) a block over the head is dug as mc.mine digs it (capDug), then the pillar goes on, as a
  // player digs the block above and climbs on; the dig takes the hand itself, so the steps' hold of it ends for it.
  let capsDug = 0;
  const steps = Math.abs(height);
  for (let i = 0; i < steps; ) {
    let cap: Vec3 | null = null;
    await ctx.hand.run(async () => {
      for (; i < steps; i++) {
        throwIfAborted(ctx);
        if (height > 0) {
          if (!pillarBlock(bot)) throw new ActionError("missing_item", `no blocks left to build on after ${placed}`, { placed });
          const over = (standingCell(bot) ?? feetCell(bot)).offset(0, 2, 0);
          if (solid(bot, over)) {
            if (!options.digCaps) throw new ActionError("cannot_place", `a block above the head stops the pillar after ${placed}`, { placed });
            cap = over;
            return;
          }
          const why = await stepUpOrWhy(ctx);
          if (why) throw new ActionError("failed", `the jump and place under the feet did not work after ${placed} blocks: ${why}`, { placed, ...(capsDug ? { capsDug } : {}) });
          placed += 1;
        } else {
          const why = await stepDownOrWhy(ctx);
          if (why) throw new ActionError("failed", `could not dig down one block after ${dug}: ${why}`, { dug });
          dug += 1;
          // 19h3: dead in the void (a death allowed there): nothing left to dig.
          if (!(bot.health > 0)) return;
        }
        await sleep(ctx, 50);
      }
    });
    if (!cap) break;
    if (capsDug >= MAX_CAPS) throw new ActionError("cannot_place", `a block above the head stops the pillar after ${placed}: ${capsDug} dug over the head already in this pillar`, { placed, capsDug });
    await capDug(ctx, cap, placed);
    capsDug += 1;
  }
  return { from, to: roundPos(bot.entity.position), placed, dug, ...(capsDug ? { capsDug } : {}) };
}
